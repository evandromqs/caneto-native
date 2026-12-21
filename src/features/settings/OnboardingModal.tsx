import React, { useEffect, useRef, useState } from 'react';
 import { AppModal, ModalBubble } from '../../ui/AppModal';
import {
  AccessibilityInfo,
  ActivityIndicator,
  BackHandler,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '../../supabase';
import { getErrorMessage } from '../../ui/error';
import { createThemedStyles, theme } from '../../ui/theme';
import { triggerHaptic } from '../../core/device/haptics';
import type { SettingsPreferences } from './SettingsScreen';

const TOTAL_STEPS = 3;
type Step = 0 | 1 | 2;

export type OnboardingResult = {
  displayName: string;
  username: string;
  avatarUrl: string;
  visibility: 'public' | 'discrete' | 'private';
  isPhotoPublic: boolean;
  preferences: SettingsPreferences;
};

interface OnboardingModalProps {
  visible: boolean;
  required?: boolean;
  userId: string;
  userEmail?: string | null;
  initialProfile?: {
    displayName?: string | null;
    username?: string | null;
    avatarUrl?: string | null;
    visibility?: 'public' | 'discrete' | 'private';
    isPhotoPublic?: boolean;
  } | null;
  initialPreferences: SettingsPreferences;
  onPreviewPreferences?: (next: SettingsPreferences) => void;
  onComplete: (result: OnboardingResult) => void | Promise<void>;
  onClose: () => void;
}

const slugFromName = (raw: string) => {
  const base = raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 16);
  if (!base) return '';
  return base.length >= 3 ? base : `${base}00`.slice(0, 3);
};

export function OnboardingModal({
  visible,
  required = false,
  userId,
  userEmail,
  initialProfile,
  initialPreferences,
  onPreviewPreferences,
  onComplete,
  onClose,
}: OnboardingModalProps) {
  const [step, setStep] = useState<Step>(0);
  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [prefs, setPrefs] = useState<SettingsPreferences>(initialPreferences);
  const [resolvingUsername, setResolvingUsername] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const checkTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const requestId = useRef(0);

  const resolveUniqueUsername = async (rawName: string): Promise<string> => {
    const base = slugFromName(rawName) || 'usuario';
    try {
      const { data, error: queryError } = await supabase
        .from('profiles')
        .select('username')
        .ilike('username', `${base}%`)
        .neq('id', userId)
        .limit(50);
      if (queryError) throw queryError;
      const taken = new Set(
        ((data ?? []) as { username?: string | null }[])
          .map(row => (row.username ?? '').toLowerCase())
          .filter(Boolean),
      );
      const candidates = [
        base,
        ...Array.from({ length: 9 }, (_, i) => `${base}${i + 1}`),
        `${base}${Math.floor(10 + Math.random() * 89)}`,
      ];
      return candidates.find(candidate => !taken.has(candidate)) ?? `${base}_${Date.now().toString(36).slice(-4)}`;
    } catch {
      // Sem rede: o sufixo aleatório evita colisão; o servidor ainda valida (código 23505).
      return `${base}_${Date.now().toString(36).slice(-4)}`;
    }
  };

  const fallbackName = () =>
    (initialProfile?.displayName?.trim() || userEmail?.split('@')[0]?.trim() || '').slice(0, 40);

  const refreshUsername = (name: string, delay = 0) => {
    if (checkTimer.current) clearTimeout(checkTimer.current);
    const trimmed = name.trim();
    const id = ++requestId.current;
    if (trimmed.length < 2) {
      setUsername('');
      setResolvingUsername(false);
      return;
    }
    setResolvingUsername(true);
    checkTimer.current = setTimeout(() => {
      void resolveUniqueUsername(trimmed).then(resolved => {
        if (id !== requestId.current) return;
        setUsername(resolved);
        setResolvingUsername(false);
      });
    }, delay);
  };

  useEffect(() => {
    if (!visible) return;
    setStep(0);
    setError('');
    setSaving(false);
    setPrefs(initialPreferences);
    const name = initialProfile?.displayName?.trim() || '';
    setDisplayName(name);
    setUsername(initialProfile?.username?.trim() || '');
    if (!initialProfile?.username?.trim()) refreshUsername(name);
    return () => { if (checkTimer.current) clearTimeout(checkTimer.current); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  useEffect(() => {
    if (!visible || Platform.OS !== 'android') return;
    const show = Keyboard.addListener('keyboardDidShow', e => setKeyboardHeight(e.endCoordinates.height));
    const hide = Keyboard.addListener('keyboardDidHide', () => setKeyboardHeight(0));
    return () => { show.remove(); hide.remove(); };
  }, [visible]);

  // Voltar do Android: volta um passo; no primeiro passo fecha (se opcional) ou ignora.
  useEffect(() => {
    if (!visible) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (saving) return true;
      if (step > 0) { setStep(s => (s - 1) as Step); return true; }
      if (!required) { onClose(); return true; }
      return true;
    });
    return () => sub.remove();
  }, [visible, step, saving, required, onClose]);

  useEffect(() => {
    if (visible) AccessibilityInfo.announceForAccessibility(`Passo ${step + 1} de ${TOTAL_STEPS}`);
  }, [visible, step]);

  const updatePref = <K extends keyof SettingsPreferences>(key: K, value: SettingsPreferences[K]) => {
    const next = { ...prefs, [key]: value };
    setPrefs(next);
    onPreviewPreferences?.(next);
  };

  const finish = async (skipped: boolean) => {
    if (saving) return;
    setError('');
    const name = (skipped ? (displayName.trim().length >= 2 ? displayName.trim() : fallbackName()) : displayName.trim()) || 'Usuário';
    setSaving(true);
    try {
      const finalUsername = username || await resolveUniqueUsername(name);
      await onComplete({
        displayName: name,
        username: finalUsername,
        avatarUrl: initialProfile?.avatarUrl || '',
        visibility: initialProfile?.visibility ?? 'discrete',
        isPhotoPublic: initialProfile?.isPhotoPublic !== false,
        preferences: prefs,
      });
    } catch (e) {
      setError(getErrorMessage(e) || 'Não foi possível salvar agora. Verifique a conexão e tente de novo.');
    } finally {
      setSaving(false);
    }
  };

  const handleNext = async () => {
    setError('');
    if (step === 0) {
      if (displayName.trim().length < 2) {
        setError('Informe seu nome (mínimo 2 letras).');
        return;
      }
      Keyboard.dismiss();
      setStep(1);
      return;
    }
    if (step === 1) { setStep(2); return; }
    await finish(false);
  };

  if (!visible) return null;

  const firstName = displayName.trim().split(' ')[0];
  const themeLabel = prefs.theme === 'dark' ? 'Escuro' : prefs.theme === 'light' ? 'Claro' : 'Sistema';
  const checkLabel = prefs.checkboxStyle === 'switch' ? 'Chave' : prefs.checkboxStyle === 'square' ? 'Quadrado' : 'Círculo';
  const nextLabel = saving ? 'Salvando...' : step === 2 ? 'Começar a usar' : 'Continuar';

  return (
    <AppModal
      visible={visible}
      onRequestClose={() => { if (!saving && step === 0 && !required) onClose(); }}
      statusBarTranslucent
      navigationBarTranslucent
    >
      <SafeAreaView style={[styles.overlay, keyboardHeight > 0 && { paddingBottom: keyboardHeight }]} edges={['top', 'bottom', 'left', 'right']}>
        <KeyboardAvoidingView style={styles.keyboard} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ModalBubble style={styles.dialog} accessibilityViewIsModal>
            <View style={styles.topBar}>
              <View
                style={styles.progress}
                accessible
                accessibilityRole="progressbar"
                accessibilityLabel={`Passo ${step + 1} de ${TOTAL_STEPS}`}
              >
                {Array.from({ length: TOTAL_STEPS }, (_, i) => (
                  <View key={i} style={[styles.bar, i <= step && styles.barDone]} />
                ))}
              </View>
              {(!required || step < 2) && (
                <Pressable
                  onPress={() => { void triggerHaptic('selection'); if (required) void finish(true); else onClose(); }}
                  disabled={saving}
                  style={styles.skipBtn}
                  accessibilityRole="button"
                  accessibilityLabel={required ? 'Pular configuração' : 'Fechar'}
                  hitSlop={8}
                >
                  <Text style={styles.skipText}>{required ? 'Pular por agora' : 'Fechar'}</Text>
                </Pressable>
              )}
            </View>

            <ScrollView contentContainerStyle={styles.scrollBody} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
              {step === 0 && (
                <View style={styles.stepBlock}>
                  <View style={styles.headerCenter}>
                    <View style={styles.heroIcon}><Ionicons name="hand-right-outline" size={28} color={theme.blueText} /></View>
                    <Text style={styles.title} accessibilityRole="header">Bem-vindo ao Caneto</Text>
                    <Text style={styles.subtitle}>Suas listas de compras, do planejamento ao caixa. Como podemos chamar você?</Text>
                  </View>
                  <View style={styles.fieldGroup}>
                    <Text style={styles.label}>Seu nome</Text>
                    <TextInput
                      style={styles.input}
                      value={displayName}
                      onChangeText={value => { setDisplayName(value); if (error) setError(''); refreshUsername(value, 300); }}
                      placeholder="Ex: Maria Silva"
                      placeholderTextColor={theme.placeholder}
                      maxLength={40}
                      autoFocus
                      autoComplete="name"
                      textContentType="name"
                      returnKeyType="next"
                      onSubmitEditing={() => void handleNext()}
                      accessibilityLabel="Seu nome"
                    />
                  </View>
                  {(resolvingUsername || !!username) && (
                    <View style={styles.handleRow} accessibilityLiveRegion="polite">
                      {resolvingUsername
                        ? <ActivityIndicator size="small" color={theme.blueText} />
                        : <Ionicons name="at-outline" size={16} color={theme.blueText} />}
                      <Text style={styles.handleText}>
                        {resolvingUsername ? 'Gerando seu identificador...' : `Seu identificador: @${username}`}
                      </Text>
                    </View>
                  )}
                  <Text style={styles.hint}>É assim que amigos encontram você para compartilhar listas. Dá para mudar depois em Ajustes.</Text>
                </View>
              )}

              {step === 1 && (
                <View style={styles.stepBlock}>
                  <View style={styles.headerCenter}>
                    <View style={styles.heroIcon}><Ionicons name="color-palette-outline" size={28} color={theme.blueText} /></View>
                    <Text style={styles.title} accessibilityRole="header">Deixe do seu jeito</Text>
                    <Text style={styles.subtitle}>A mudança aparece na hora. Tudo pode ser ajustado depois.</Text>
                  </View>
                  <ChoiceGroup
                    label="Tema"
                    value={prefs.theme}
                    onChange={v => updatePref('theme', v)}
                    options={[
                      { id: 'light', label: 'Claro', icon: 'sunny-outline' },
                      { id: 'dark', label: 'Escuro', icon: 'moon-outline' },
                      { id: 'system', label: 'Sistema', icon: 'phone-portrait-outline' },
                    ]}
                  />
                  <ChoiceGroup
                    label="Tamanho do texto"
                    value={prefs.fontSize}
                    onChange={v => updatePref('fontSize', v)}
                    options={[
                      { id: 'small', label: 'Pequeno' },
                      { id: 'normal', label: 'Padrão' },
                      { id: 'large', label: 'Grande' },
                    ]}
                  />
                  <ChoiceGroup
                    label="Marcar item comprado"
                    value={prefs.checkboxStyle}
                    onChange={v => updatePref('checkboxStyle', v)}
                    options={[
                      { id: 'circle', label: 'Círculo', icon: 'ellipse-outline' },
                      { id: 'switch', label: 'Chave', icon: 'toggle-outline' },
                      { id: 'square', label: 'Quadrado', icon: 'checkbox-outline' },
                    ]}
                  />
                </View>
              )}

              {step === 2 && (
                <View style={styles.stepBlock}>
                  <View style={styles.headerCenter}>
                    <View style={[styles.heroIcon, styles.heroIconSuccess]}><Ionicons name="checkmark-done" size={30} color={theme.successText} /></View>
                    <Text style={styles.title} accessibilityRole="header">Tudo pronto{firstName ? `, ${firstName}` : ''}!</Text>
                    <Text style={styles.subtitle}>Vamos criar sua primeira lista para você começar.</Text>
                  </View>
                  <View style={styles.tipList}>
                    <Tip icon="add-circle-outline" title="Adicione itens rápido" description="Digite, dite pelo microfone ou escolha uma sugestão." />
                    <Tip icon="barcode-outline" title="Escaneie produtos e notas" description="Pedimos acesso à câmera só quando você usar." />
                    <Tip icon="people-outline" title="Compartilhe com quem compra junto" description="Convide por @identificador ou código da lista." />
                  </View>
                  <View style={styles.summaryCard}>
                    <SummaryRow label="Nome" value={displayName.trim() || fallbackName() || '—'} />
                    <SummaryRow label="Identificador" value={username ? `@${username}` : 'Será gerado ao salvar'} />
                    <SummaryRow label="Tema" value={themeLabel} />
                    <SummaryRow label="Marcação" value={checkLabel} last />
                  </View>
                </View>
              )}
            </ScrollView>

            {!!error && <Text style={styles.errorBanner} accessibilityRole="alert" accessibilityLiveRegion="assertive">{error}</Text>}

            <View style={styles.footer}>
              {step > 0 && (
                <Pressable
                  onPress={() => { void triggerHaptic('selection'); setError(''); setStep(s => (s - 1) as Step); }}
                  disabled={saving}
                  style={styles.backBtn}
                  accessibilityRole="button"
                  accessibilityLabel="Voltar ao passo anterior"
                >
                  <Ionicons name="arrow-back" size={18} color={theme.ink} />
                  <Text style={styles.backText}>Voltar</Text>
                </Pressable>
              )}
              <Pressable
                onPress={() => { void triggerHaptic('selection'); void handleNext(); }}
                disabled={saving}
                style={[styles.nextBtn, saving && { opacity: 0.65 }]}
                accessibilityRole="button"
                accessibilityState={{ disabled: saving, busy: saving }}
                accessibilityLabel={nextLabel}
              >
                {saving
                  ? <ActivityIndicator size="small" color="#FFFFFF" />
                  : <>
                      <Text style={styles.nextText}>{nextLabel}</Text>
                      <Ionicons name={step === 2 ? 'checkmark' : 'arrow-forward'} size={18} color="#FFFFFF" />
                    </>}
              </Pressable>
            </View>
          </ModalBubble>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </AppModal>
  );
}

function ChoiceGroup<T extends string>({ label, value, options, onChange }: {
  label: string;
  value: T;
  options: readonly { id: T; label: string; icon?: keyof typeof Ionicons.glyphMap }[];
  onChange: (value: T) => void;
}) {
  return (
    <View style={styles.fieldGroup} accessibilityRole="radiogroup" accessibilityLabel={label}>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.choiceRow}>
        {options.map(opt => {
          const active = value === opt.id;
          return (
            <Pressable
              key={opt.id}
              onPress={() => { void triggerHaptic('selection'); onChange(opt.id); }}
              style={[styles.choice, active && styles.choiceActive]}
              accessibilityRole="radio"
              accessibilityLabel={opt.label}
              accessibilityState={{ selected: active, checked: active }}
            >
              {opt.icon && <Ionicons name={opt.icon} size={16} color={active ? '#FFFFFF' : theme.muted} />}
              <Text style={[styles.choiceText, active && styles.choiceTextActive]} numberOfLines={1}>{opt.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

function Tip({ icon, title, description }: { icon: keyof typeof Ionicons.glyphMap; title: string; description: string }) {
  return (
    <View style={styles.tipCard} accessible accessibilityLabel={`${title}. ${description}`}>
      <View style={styles.tipIcon}><Ionicons name={icon} size={20} color={theme.blueText} /></View>
      <View style={{ flex: 1 }}>
        <Text style={styles.tipTitle}>{title}</Text>
        <Text style={styles.tipDesc}>{description}</Text>
      </View>
    </View>
  );
}

function SummaryRow({ label, value, last = false }: { label: string; value: string; last?: boolean }) {
  return (
    <View style={[styles.summaryRow, last && styles.summaryRowLast]}>
      <Text style={styles.summaryKey}>{label}</Text>
      <Text style={styles.summaryValue} numberOfLines={1}>{value}</Text>
    </View>
  );
}

const styles = createThemedStyles(theme => {
  const s = (n: number) => Math.round(n * theme.fontScale);
  return StyleSheet.create({
    overlay: { flex: 1, backgroundColor: theme.background },
    keyboard: { flex: 1, width: '100%' },
    dialog: { flex: 1, width: '100%', maxWidth: theme.dialog.maxWidth, alignSelf: 'center', backgroundColor: theme.background },
    topBar: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 18, paddingTop: 12, paddingBottom: 10 },
    progress: { flex: 1, flexDirection: 'row', gap: 6 },
    bar: { flex: 1, height: 5, borderRadius: 3, backgroundColor: theme.borderStrong },
    barDone: { backgroundColor: theme.blue },
    skipBtn: { minHeight: 44, paddingHorizontal: 6, alignItems: 'center', justifyContent: 'center' },
    skipText: { color: theme.muted, fontFamily: theme.font.semibold, fontSize: s(14) },
    scrollBody: { padding: 20, paddingTop: 10, flexGrow: 1 },
    stepBlock: { gap: 18 },
    headerCenter: { alignItems: 'center', gap: 6 },
    heroIcon: { width: 64, height: 64, borderRadius: 20, backgroundColor: theme.blueSoft, alignItems: 'center', justifyContent: 'center', marginBottom: 4 },
    heroIconSuccess: { backgroundColor: theme.successSoft },
    title: { color: theme.ink, fontFamily: theme.font.bold, fontSize: s(22), lineHeight: s(30), textAlign: 'center' },
    subtitle: { color: theme.muted, fontFamily: theme.font.regular, fontSize: s(14), lineHeight: s(21), textAlign: 'center' },
    fieldGroup: { gap: 8 },
    label: { color: theme.ink, fontFamily: theme.font.bold, fontSize: s(14) },
    input: { minHeight: theme.touchTarget, borderWidth: 1.5, borderColor: theme.borderStrong, backgroundColor: theme.surface, color: theme.ink, borderRadius: theme.radius.lg, paddingHorizontal: 14, fontFamily: theme.font.semibold, fontSize: s(16) },
    handleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: theme.blueSoft, borderRadius: theme.radius.lg, paddingHorizontal: 12, paddingVertical: 10 },
    handleText: { color: theme.blueText, fontFamily: theme.font.semibold, fontSize: s(13) },
    hint: { color: theme.muted, fontFamily: theme.font.regular, fontSize: s(13), lineHeight: s(19), textAlign: 'center' },
    choiceRow: { flexDirection: 'row', gap: 8 },
    choice: { flex: 1, minHeight: theme.touchTarget, borderRadius: theme.radius.lg, borderWidth: 1, borderColor: theme.border, backgroundColor: theme.surfaceMuted, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, paddingHorizontal: 8 },
    choiceActive: { backgroundColor: theme.blue, borderColor: theme.blue },
    choiceText: { color: theme.muted, fontFamily: theme.font.semibold, fontSize: s(13) },
    choiceTextActive: { color: '#FFFFFF', fontFamily: theme.font.bold },
    tipList: { gap: 10 },
    tipCard: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: theme.radius.xl, backgroundColor: theme.surface, borderWidth: 1, borderColor: theme.border },
    tipIcon: { width: 40, height: 40, borderRadius: 12, backgroundColor: theme.blueSoft, alignItems: 'center', justifyContent: 'center' },
    tipTitle: { color: theme.ink, fontFamily: theme.font.bold, fontSize: s(14) },
    tipDesc: { color: theme.muted, fontFamily: theme.font.regular, fontSize: s(13), lineHeight: s(18) },
    summaryCard: { borderWidth: 1, borderColor: theme.border, backgroundColor: theme.surface, borderRadius: theme.radius.xl, overflow: 'hidden' },
    summaryRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: theme.border },
    summaryRowLast: { borderBottomWidth: 0 },
    summaryKey: { color: theme.muted, fontFamily: theme.font.semibold, fontSize: s(13) },
    summaryValue: { flexShrink: 1, color: theme.ink, fontFamily: theme.font.bold, fontSize: s(14) },
    errorBanner: { color: theme.danger, fontFamily: theme.font.semibold, fontSize: s(13), textAlign: 'center', paddingHorizontal: 18, paddingBottom: 8 },
    footer: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 14, borderTopWidth: 1, borderTopColor: theme.border, backgroundColor: theme.surface },
    backBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: theme.touchTarget, paddingHorizontal: 16, borderRadius: theme.radius.lg, backgroundColor: theme.surfaceMuted, borderWidth: 1, borderColor: theme.borderStrong },
    backText: { color: theme.ink, fontFamily: theme.font.bold, fontSize: s(15) },
    nextBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: theme.touchTarget, borderRadius: theme.radius.lg, backgroundColor: theme.blue },
    nextText: { color: '#FFFFFF', fontFamily: theme.font.bold, fontSize: s(15) },
  });
});
