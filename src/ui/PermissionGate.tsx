import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { AppState, Linking } from 'react-native';
import { useCameraPermissions } from 'expo-camera';
import { ConfirmModal } from './ConfirmModal';

/** Abre a tela de permissões do Caneto nas configurações do sistema. */
export function openAppSettings() {
  void Linking.openSettings().catch(() => undefined);
}

/**
 * Fluxo único de permissão da câmera: pede só no momento de uso e, se o usuário
 * negou (ou o sistema não pergunta mais), explica e leva direto às configurações.
 *
 * `ensureCamera(motivo)` devolve true quando a câmera pode ser usada.
 * Renderize `gate` uma vez no componente que usa o hook.
 */
export function useCameraGate(): {
  granted: boolean;
  blocked: boolean;
  request: () => Promise<boolean>;
  ensureCamera: (reason: string) => Promise<boolean>;
  gate: ReactNode;
} {
  const [permission, requestPermission, getPermission] = useCameraPermissions();
  const [blockedReason, setBlockedReason] = useState<string | null>(null);

  // Ao voltar das configurações do sistema, relê a permissão.
  useEffect(() => {
    const sub = AppState.addEventListener('change', state => { if (state === 'active') void getPermission(); });
    return () => sub.remove();
  }, [getPermission]);
  const granted = !!permission?.granted;
  const blocked = !!permission && !permission.granted && !permission.canAskAgain;

  const request = useCallback(async () => {
    if (granted) return true;
    if (blocked) { openAppSettings(); return false; }
    const next = await requestPermission();
    return next.granted;
  }, [granted, blocked, requestPermission]);

  const ensureCamera = useCallback(async (reason: string) => {
    if (granted) return true;
    if (!blocked) {
      const next = await requestPermission();
      if (next.granted) return true;
    }
    setBlockedReason(reason);
    return false;
  }, [granted, blocked, requestPermission]);

  const gate = (
    <ConfirmModal
      visible={blockedReason !== null}
      title="Câmera desativada"
      message={`${blockedReason ?? ''} Ative a câmera nas permissões do Caneto para continuar.`}
      confirmLabel="Abrir ajustes"
      cancelLabel="Agora não"
      onConfirm={() => { setBlockedReason(null); openAppSettings(); }}
      onCancel={() => setBlockedReason(null)}
    />
  );

  return { granted, blocked, request, ensureCamera, gate };
}
