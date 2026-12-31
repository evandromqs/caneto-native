import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { AppModal, ModalBubble } from './AppModal';
import { createThemedStyles, theme } from './theme';
import { triggerHaptic } from '../core/device/haptics';

/**
 * Avisos e escolhas no design do Caneto. Use `appAlert` no lugar de `Alert.alert`
 * (mesma assinatura): o pop-up do sistema não segue o tema nem a fonte do app.
 */

export type AppDialogButton = {
  text?: string;
  style?: 'default' | 'cancel' | 'destructive';
  onPress?: () => void | Promise<void>;
};

export type AppDialogTone = 'info' | 'success' | 'error' | 'danger' | 'choice';

type Dialog = {
  id: number;
  title: string;
  message?: string;
  buttons: AppDialogButton[];
  tone: AppDialogTone;
  cancelable: boolean;
};

let queue: Dialog[] = [];
let nextId = 1;
const listeners = new Set<(dialogs: Dialog[]) => void>();
const emit = () => listeners.forEach(listener => listener(queue));

const ERROR_TITLE = /não foi possível|erro|bloquead|indisponível|falh|preencha|crie uma lista/i;
const SUCCESS_TITLE = /enviad|aceita|excluída|pronto|salv|concluíd/i;

function inferTone(title: string, buttons: AppDialogButton[]): AppDialogTone {
  if (buttons.some(button => button.style === 'destructive')) return 'danger';
  if (buttons.length > 1) return 'choice';
  if (ERROR_TITLE.test(title)) return 'error';
  if (SUCCESS_TITLE.test(title)) return 'success';
  return 'info';
}

/** Mostra um aviso no estilo do app. Sem botões, mostra só "Entendi". */
export function appAlert(title: string, message?: string, buttons?: AppDialogButton[], options?: { cancelable?: boolean; tone?: AppDialogTone }) {
  const list = buttons?.length ? buttons : [{ text: 'Entendi' }];
  const tone = options?.tone ?? inferTone(title, buttons ?? []);
  queue = [...queue, { id: nextId++, title, message, buttons: list, tone, cancelable: options?.cancelable ?? true }];
  emit();
  void triggerHaptic(tone === 'error' || tone === 'danger' ? 'warning' : tone === 'success' ? 'success' : 'selection');
}

function dismiss(id: number) {
  queue = queue.filter(dialog => dialog.id !== id);
  emit();
}

const TONE_ICON: Record<AppDialogTone, keyof typeof Ionicons.glyphMap> = {
  info: 'information-circle-outline',
  success: 'checkmark-circle-outline',
  error: 'alert-circle-outline',
  danger: 'trash-outline',
  choice: 'options-outline',
};

/** Montado uma vez na raiz do app. */
export function AppDialogHost() {
  const [dialogs, setDialogs] = useState<Dialog[]>(queue);
  // Mantém o último diálogo na tela durante a animação de saída.
  const [shown, setShown] = useState<Dialog | null>(queue[0] ?? null);
  useEffect(() => {
    listeners.add(setDialogs);
    return () => { listeners.delete(setDialogs); };
  }, []);
  const current = dialogs[0] ?? null;
  useEffect(() => { if (current) setShown(current); }, [current]);

  const visible = !!current;
  const dialog = current ?? shown;
  if (!dialog) return null;

  const press = (button: AppDialogButton) => {
    dismiss(dialog.id);
    if (button.onPress) {
      // Deixa o diálogo começar a fechar antes de abrir câmera, galeria ou outra janela.
      setTimeout(() => { void Promise.resolve(button.onPress?.()).catch(() => undefined); }, 60);
    }
  };
  const cancelButton = dialog.buttons.find(button => button.style === 'cancel');
  const onBackdrop = () => {
    if (!dialog.cancelable) return;
    if (cancelButton) press(cancelButton);
    else if (dialog.buttons.length === 1) press(dialog.buttons[0]);
    else dismiss(dialog.id);
  };

  // Ação principal em cima, "Cancelar" sempre por último.
  const ordered = [...dialog.buttons.filter(button => button.style !== 'cancel'), ...dialog.buttons.filter(button => button.style === 'cancel')];
  const singleOk = dialog.buttons.length === 1 && !dialog.buttons[0].style;
  const iconColor = dialog.tone === 'danger' || dialog.tone === 'error' ? theme.danger : dialog.tone === 'success' ? theme.success : theme.blueLight;
  const iconBackground = dialog.tone === 'danger' || dialog.tone === 'error' ? styles.iconDanger : dialog.tone === 'success' ? styles.iconSuccess : styles.iconPrimary;

  return <AppModal visible={visible} onRequestClose={onBackdrop} statusBarTranslucent navigationBarTranslucent>
    <SafeAreaView style={styles.overlay} edges={['top', 'bottom', 'left', 'right']}>
      <Pressable style={StyleSheet.absoluteFill} onPress={onBackdrop} accessibilityRole="button" accessibilityLabel="Fechar aviso" />
      <ModalBubble style={styles.card}>
        <View accessibilityViewIsModal accessibilityLiveRegion="polite" accessibilityLabel={dialog.title}>
          <View style={[styles.icon, iconBackground]}><Ionicons name={TONE_ICON[dialog.tone]} size={26} color={iconColor} /></View>
          <Text style={styles.title}>{dialog.title}</Text>
          {!!dialog.message && <Text style={styles.message}>{dialog.message}</Text>}
          <View style={styles.actions}>
            {ordered.map((button, index) => {
              const isCancel = button.style === 'cancel';
              const isDanger = button.style === 'destructive';
              const isPrimary = !isCancel && !isDanger && (singleOk || index === 0);
              return <Pressable
                key={`${button.text}-${index}`}
                onPress={() => press(button)}
                style={({ pressed }) => [styles.button, isDanger ? styles.dangerButton : isPrimary ? styles.primaryButton : styles.secondaryButton, pressed && styles.pressed]}
                accessibilityRole="button"
                accessibilityLabel={button.text || 'OK'}
              >
                <Text style={isDanger || isPrimary ? styles.buttonTextLight : styles.buttonText}>{button.text || 'OK'}</Text>
              </Pressable>;
            })}
          </View>
        </View>
      </ModalBubble>
    </SafeAreaView>
  </AppModal>;
}

const styles = createThemedStyles(theme => StyleSheet.create({
  overlay: { flex: 1, backgroundColor: theme.dialog.backdrop, justifyContent: 'center', paddingHorizontal: 24 },
  card: { width: '100%', maxWidth: 400, alignSelf: 'center', backgroundColor: theme.surface, borderRadius: theme.radius.xxl, borderWidth: 1, borderColor: theme.border, padding: 22, alignItems: 'stretch' },
  icon: { width: 52, height: 52, borderRadius: 16, alignSelf: 'center', alignItems: 'center', justifyContent: 'center', marginBottom: 12 },
  iconPrimary: { backgroundColor: theme.blueSoft },
  iconDanger: { backgroundColor: theme.dangerSoft },
  iconSuccess: { backgroundColor: theme.successSoft },
  title: { color: theme.ink, fontFamily: theme.font.bold, fontSize: Math.round(18 * theme.fontScale), lineHeight: Math.round(25 * theme.fontScale), textAlign: 'center' },
  message: { color: theme.muted, fontFamily: theme.font.regular, fontSize: Math.round(14 * theme.fontScale), lineHeight: Math.round(21 * theme.fontScale), textAlign: 'center', marginTop: 6 },
  actions: { gap: 8, marginTop: 18 },
  button: { minHeight: theme.touchTarget, borderRadius: theme.radius.lg, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  primaryButton: { backgroundColor: theme.blue },
  dangerButton: { backgroundColor: theme.danger },
  secondaryButton: { backgroundColor: theme.surfaceMuted, borderWidth: 1, borderColor: theme.borderStrong },
  buttonText: { color: theme.ink, fontFamily: theme.font.bold, fontSize: Math.round(14 * theme.fontScale) },
  buttonTextLight: { color: '#FFFFFF', fontFamily: theme.font.bold, fontSize: Math.round(14 * theme.fontScale) },
  pressed: { opacity: 0.78 },
}));
