import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import type { Coordinates } from './model';

export function useDeviceLocation(enabled = true) {
  const [coords, setCoords] = useState<Coordinates | null>(null);
  const [status, setStatus] = useState<'pending' | 'granted' | 'denied'>('pending');
  const [canAskAgain, setCanAskAgain] = useState(true);
  const [message, setMessage] = useState('');
  const [attempt, setAttempt] = useState(0);
  const subscription = useRef<{ remove: () => void } | null>(null);

  const retry = useCallback(() => setAttempt(value => value + 1), []);

  // Ao voltar das configurações do sistema com a localização negada, tenta de novo.
  useEffect(() => {
    if (!enabled || status !== 'denied') return undefined;
    const sub = AppState.addEventListener('change', state => { if (state === 'active') retry(); });
    return () => sub.remove();
  }, [enabled, status, retry]);

  useEffect(() => {
    if (!enabled) return undefined;
    let active = true;
    void (async () => {
      const Location = await import('expo-location');
      const permission = await Location.requestForegroundPermissionsAsync();
      if (!active) return;
      if (permission.status !== 'granted') {
        setStatus('denied');
        setCanAskAgain(permission.canAskAgain);
        setMessage('Ative a localização para ver lojas próximas e marcar a fachada.');
        return;
      }
      setStatus('granted');
      setMessage('');
      const current = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      if (active) setCoords({ lat: current.coords.latitude, lng: current.coords.longitude });
      const watcher = await Location.watchPositionAsync(
        { accuracy: Location.Accuracy.Balanced, distanceInterval: 30 },
        position => { if (active) setCoords({ lat: position.coords.latitude, lng: position.coords.longitude }); },
      );
      if (!active) { watcher.remove(); return; }
      subscription.current = watcher;
    })().catch(error => {
      if (active) setMessage(error instanceof Error ? error.message : 'Não foi possível obter o GPS.');
    });
    return () => {
      active = false;
      subscription.current?.remove();
      subscription.current = null;
    };
  }, [enabled, attempt]);

  return { coords, status, message, canAskAgain, retry };
}
