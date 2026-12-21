import { useEffect, useState, type ReactNode } from 'react';
import { AppModal, ModalBubble } from './AppModal';
import { Keyboard, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { createThemedStyles, theme } from './theme';
import { triggerHaptic } from '../core/device/haptics';
import { playSound } from '../core/device/sounds';

type Props = {
  visible: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  headerIcon?: ReactNode;
  hideCloseButton?: boolean;
  centerTitle?: boolean;
  testID?: string;
  /** Quando false, tocar fora da janela não a fecha (útil em fluxos com várias etapas). */
  dismissOnBackdrop?: boolean;
};

/** No Android edge-to-edge a janela não encolhe com o teclado; medimos a altura dele. */
function useAndroidKeyboardHeight(active: boolean): number {
  const [height, setHeight] = useState(0);
  useEffect(() => {
    if (Platform.OS !== 'android' || !active) { setHeight(0); return; }
    const show = Keyboard.addListener('keyboardDidShow', event => setHeight(event.endCoordinates.height));
    const hide = Keyboard.addListener('keyboardDidHide', () => setHeight(0));
    return () => { show.remove(); hide.remove(); };
  }, [active]);
  return height;
}

export function ModalSheet({ visible, title, subtitle, onClose, children, footer, headerIcon, hideCloseButton = false, centerTitle = false, testID, dismissOnBackdrop = true }: Props) {
  const keyboardHeight = useAndroidKeyboardHeight(visible);
  return <AppModal visible={visible} onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
    <SafeAreaView style={[styles.overlay, keyboardHeight > 0 && { paddingBottom: keyboardHeight + 12 }]} edges={['top', 'bottom', 'left', 'right']}>
      <Pressable style={StyleSheet.absoluteFill} onPress={dismissOnBackdrop ? onClose : undefined} accessibilityRole="button" accessibilityLabel="Fechar janela" />
      <KeyboardAvoidingView style={styles.keyboardArea} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ModalBubble style={styles.sheet}><View style={styles.sheetInner} accessibilityViewIsModal accessibilityLabel={title} testID={testID}>
          <View style={[styles.header, centerTitle && { justifyContent: 'center' }]}>
            {!!headerIcon && <View style={styles.headerIcon}>{headerIcon}</View>}
            <View style={[!centerTitle && styles.heading, { flex: 1, alignItems: centerTitle ? 'center' : 'flex-start' }]}>
              <Text style={[styles.title, centerTitle && { textAlign: 'center' }]}>{title}</Text>
              {!!subtitle && <Text style={[styles.subtitle, centerTitle && { textAlign: 'center' }]}>{subtitle}</Text>}
            </View>
            {!hideCloseButton && (
              <Pressable onPress={() => { void triggerHaptic('selection'); void playSound('tap'); onClose(); }} style={styles.close} accessibilityRole="button" accessibilityLabel="Fechar janela"><Ionicons name="close" size={22} color={theme.muted} /></Pressable>
            )}
          </View>
          <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>{children}</ScrollView>
          {!!footer && <View style={styles.footer}>{footer}</View>}
        </View></ModalBubble>
      </KeyboardAvoidingView>
    </SafeAreaView>
  </AppModal>;
}

const styles = createThemedStyles(theme => StyleSheet.create({
  overlay: { flex: 1, backgroundColor: theme.dialog.backdrop, justifyContent: 'center', paddingHorizontal: theme.dialog.horizontalMargin, paddingVertical: 12 },
  keyboardArea: { width: '100%', maxWidth: theme.dialog.maxWidth, alignSelf: 'center', maxHeight: '100%' },
  sheet: { maxHeight: '100%' },
  sheetInner: { backgroundColor: theme.surface, borderRadius: theme.radius.xxl, maxHeight: '100%', overflow: 'hidden', borderWidth: 1, borderColor: theme.border },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 18, paddingVertical: 14, borderBottomWidth: 1, borderColor: theme.border },
  headerIcon: { width: 42, height: 42, borderRadius: 15, marginRight: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.blueSoft, borderWidth: 1, borderColor: theme.border },
  heading: { flex: 1, paddingRight: 8 },
  title: { color: theme.ink, fontFamily: theme.font.bold, fontSize: Math.round(20 * theme.fontScale), lineHeight: Math.round(28 * theme.fontScale) },
  subtitle: { color: theme.muted, fontFamily: theme.font.regular, fontSize: Math.round(14 * theme.fontScale), lineHeight: Math.round(21 * theme.fontScale) },
  close: { width: theme.touchTarget, height: theme.touchTarget, borderRadius: theme.radius.lg, alignItems: 'center', justifyContent: 'center' },
  body: { padding: 18, paddingBottom: 20 },
  footer: { borderTopWidth: 1, borderTopColor: theme.border, padding: 16 },
}));
