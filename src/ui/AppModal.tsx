import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Animated, Modal, type ModalProps, type StyleProp, type ViewProps, type ViewStyle } from 'react-native';
import {
  MODAL_ENTER_EASING, MODAL_ENTER_MS, MODAL_EXIT_EASING, MODAL_EXIT_GRACE_MS, MODAL_EXIT_MS, MODAL_REDUCED_MS,
  MODAL_SCALE_FROM, MODAL_SCALE_FROM_FULLSCREEN, useReducedMotion,
} from './motion';

/**
 * ÚNICA forma de abrir um modal no app (não importe `Modal` de react-native).
 * Entrada: bolha com ease-in suave. Saída: ease-out. O fundo faz só fade; a escala vai no cartão
 * (use `ModalBubble` ou `useModalBubbleStyle` no conteúdo).
 */

const PresenceContext = createContext(true);
const BubbleContext = createContext<{ progress: Animated.Value; fullscreen: boolean; reduced: boolean } | null>(null);

type Props = Omit<ModalProps, 'animationType' | 'transparent' | 'visible'> & {
  visible: boolean;
  /** Tela cheia: escala inicial menor (0,96) para não "pular" na tela inteira. */
  fullscreen?: boolean;
  children: ReactNode;
};

export function AppModal({ visible, fullscreen = false, children, onRequestClose, ...rest }: Props) {
  const present = useContext(PresenceContext);
  const open = visible && present;
  const reduced = useReducedMotion();
  const progress = useRef(new Animated.Value(0)).current;
  const [mounted, setMounted] = useState(open);
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    if (open) {
      setMounted(true);
      setLeaving(false);
      progress.stopAnimation();
      Animated.timing(progress, { toValue: 1, duration: reduced ? MODAL_REDUCED_MS : MODAL_ENTER_MS, easing: MODAL_ENTER_EASING, useNativeDriver: true }).start();
      return;
    }
    if (!mounted) return;
    setLeaving(true);
    progress.stopAnimation();
    Animated.timing(progress, { toValue: 0, duration: reduced ? MODAL_REDUCED_MS : MODAL_EXIT_MS, easing: MODAL_EXIT_EASING, useNativeDriver: true }).start(({ finished }) => {
      if (finished) { setMounted(false); setLeaving(false); }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, reduced]);

  const context = useMemo(() => ({ progress, fullscreen, reduced }), [progress, fullscreen, reduced]);
  if (!mounted && !open) return null;
  return <Modal {...rest} visible transparent animationType="none" onRequestClose={leaving ? undefined : onRequestClose}>
    <BubbleContext.Provider value={context}>
      <Animated.View style={{ flex: 1, opacity: progress }} pointerEvents={leaving ? 'none' : 'auto'}>{children}</Animated.View>
    </BubbleContext.Provider>
  </Modal>;
}

/** Estilo animado de bolha para o cartão do modal (escala + fade). Fora de um AppModal devolve estilo vazio. */
export function useModalBubbleStyle(): StyleProp<ViewStyle> {
  const context = useContext(BubbleContext);
  return useMemo(() => {
    if (!context) return undefined;
    if (context.reduced) return undefined;
    const from = context.fullscreen ? MODAL_SCALE_FROM_FULLSCREEN : MODAL_SCALE_FROM;
    // O fade já vem do wrapper do AppModal; aqui só a escala (0→1 = de `from` até 1, ao sair o inverso).
    const scale = context.progress.interpolate({ inputRange: [0, 1], outputRange: [from, 1] });
    return { transform: [{ scale }] } as unknown as ViewStyle;
  }, [context]);
}

/** Cartão com a animação de bolha aplicada. */
export function ModalBubble({ style, children, ...rest }: ViewProps & { children: ReactNode }) {
  const bubble = useModalBubbleStyle();
  return <Animated.View {...rest} style={[style, bubble as never]}>{children}</Animated.View>;
}

/**
 * Mantém o diálogo montado durante a saída. Troca `visible ? <Dialog/> : null` por
 * `<Presence visible={visible}><Dialog/></Presence>`, senão o desmonte imediato corta a animação.
 */
export function Presence({ visible, children }: { visible: boolean; children: ReactNode }) {
  const [present, setPresent] = useState(visible);
  const last = useRef<ReactNode>(children);
  if (visible) last.current = children;
  useEffect(() => {
    if (visible) { setPresent(true); return; }
    const timer = setTimeout(() => setPresent(false), MODAL_EXIT_MS + MODAL_EXIT_GRACE_MS);
    return () => clearTimeout(timer);
  }, [visible]);
  if (!visible && !present) return null;
  return <PresenceContext.Provider value={visible}>{visible ? children : last.current}</PresenceContext.Provider>;
}
