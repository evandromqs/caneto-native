import { useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { supabase } from '../../supabase';

/**
 * Presença ao vivo numa lista. Usa o mesmo canal e o mesmo formato do web app
 * (`presence-list-<id>`, chave = userId), para que o app e o PWA vejam um ao outro.
 */
export type ListCollaborator = {
  userId: string;
  username: string;
  displayName: string;
  avatarUrl?: string;
  editingItemId?: string;
  onlineAt: number;
};

export type PresenceIdentity = {
  userId: string;
  username?: string | null;
  displayName?: string | null;
  avatarUrl?: string | null;
};

/** Mesmo agrupamento do web app (lib/list-presence.ts): um registro por pessoa, mesmo com vários aparelhos. */
export function collectListCollaborators(state: Record<string, unknown[]>): ListCollaborator[] {
  const active = new Map<string, ListCollaborator>();
  for (const presences of Object.values(state)) {
    for (const raw of presences) {
      if (!raw || typeof raw !== 'object') continue;
      const person = raw as Record<string, unknown>;
      if (typeof person.userId !== 'string' || !person.userId) continue;
      const previous = active.get(person.userId);
      active.set(person.userId, {
        userId: person.userId,
        username: typeof person.username === 'string' && person.username ? person.username : previous?.username || 'usuario',
        displayName: typeof person.displayName === 'string' && person.displayName ? person.displayName : previous?.displayName || 'Usuário',
        avatarUrl: typeof person.avatarUrl === 'string' && person.avatarUrl ? person.avatarUrl : previous?.avatarUrl,
        editingItemId: typeof person.editingItemId === 'string' && person.editingItemId ? person.editingItemId : previous?.editingItemId,
        onlineAt: typeof person.onlineAt === 'number' ? person.onlineAt : previous?.onlineAt || Date.now(),
      });
    }
  }
  return [...active.values()];
}

// Fotos em base64 muito grandes passam do limite de mensagem do Realtime.
const MAX_AVATAR_LENGTH = 24_000;

export function useListPresence(listId: string | null | undefined, me: PresenceIdentity | null, editingItemId: string | null): ListCollaborator[] {
  const [people, setPeople] = useState<ListCollaborator[]>([]);
  const channelRef = useRef<RealtimeChannel | null>(null);
  const readyRef = useRef(false);
  const payloadRef = useRef<Record<string, unknown> | null>(null);

  const userId = me?.userId ?? '';
  const displayName = (me?.displayName || '').trim() || 'Usuário';
  const username = (me?.username || '').trim() || displayName.toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 20) || 'usuario';
  const avatar = me?.avatarUrl && me.avatarUrl.length <= MAX_AVATAR_LENGTH ? me.avatarUrl : undefined;

  payloadRef.current = userId ? {
    userId, username, displayName, avatarBg: 'bg-blue-600', avatarUrl: avatar,
    editingItemId: editingItemId || null,
  } : null;

  useEffect(() => {
    if (!listId || !userId) { setPeople([]); return; }
    const channel = supabase.channel(`presence-list-${listId}`, {
      config: { presence: { key: userId }, broadcast: { self: false } },
    });
    channelRef.current = channel;
    readyRef.current = false;
    const track = () => {
      if (!readyRef.current || !payloadRef.current) return;
      if (AppState.currentState !== 'active') { void channel.untrack(); return; }
      void channel.track({ ...payloadRef.current, onlineAt: Date.now() });
    };
    channel
      .on('presence', { event: 'sync' }, () => setPeople(collectListCollaborators(channel.presenceState())))
      .subscribe(status => {
        readyRef.current = status === 'SUBSCRIBED';
        if (readyRef.current) track();
      });
    const appState = AppState.addEventListener('change', track);
    return () => {
      appState.remove();
      readyRef.current = false;
      channelRef.current = null;
      void channel.untrack();
      void supabase.removeChannel(channel);
      setPeople([]);
    };
  }, [listId, userId]);

  // Atualiza o que a pessoa está editando e o nome/foto sem reabrir o canal.
  useEffect(() => {
    const channel = channelRef.current;
    if (!channel || !readyRef.current || !payloadRef.current || AppState.currentState !== 'active') return;
    void channel.track({ ...payloadRef.current, onlineAt: Date.now() });
  }, [editingItemId, displayName, username, avatar]);

  return people;
}
