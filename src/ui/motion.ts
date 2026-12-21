import { useEffect, useState } from 'react';
import { AccessibilityInfo, Easing } from 'react-native';

/** Padrão de animação dos modais ("bolha": escala + fade). */
export const MODAL_ENTER_MS = 220;
export const MODAL_EXIT_MS = 160;
export const MODAL_REDUCED_MS = 100;
/** Tempo extra que o Presence mantém o diálogo montado depois de fechar. */
export const MODAL_EXIT_GRACE_MS = 40;

/** Abre devagar e acelera de leve (ease-in suave). */
export const MODAL_ENTER_EASING = Easing.bezier(0.32, 0, 0.2, 1);
/** Fecha desacelerando (ease-out). */
export const MODAL_EXIT_EASING = Easing.out(Easing.cubic);

export const MODAL_SCALE_FROM = 0.92;
export const MODAL_SCALE_FROM_FULLSCREEN = 0.96;

/** Respeita "Remover animações" do sistema: nesse caso só há um fade curto. */
export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    let active = true;
    void AccessibilityInfo.isReduceMotionEnabled().then(value => { if (active) setReduced(value); }).catch(() => undefined);
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduced);
    return () => { active = false; subscription.remove(); };
  }, []);
  return reduced;
}
