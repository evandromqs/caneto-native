import { useEffect } from 'react';
import { Animated, Easing, StyleSheet, View, type DimensionValue, type ViewStyle } from 'react-native';
import { createThemedStyles, isDarkTheme, theme } from './theme';

/**
 * Pulso único compartilhado por todos os blocos de skeleton, para que a tela
 * inteira "respire" no mesmo ritmo em vez de cada bloco piscar sozinho.
 */
const pulse = new Animated.Value(0);
let pulseUsers = 0;
let pulseLoop: Animated.CompositeAnimation | null = null;

function usePulse() {
  useEffect(() => {
    pulseUsers += 1;
    if (!pulseLoop) {
      pulseLoop = Animated.loop(Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 700, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0, duration: 700, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      ]));
      pulseLoop.start();
    }
    return () => {
      pulseUsers -= 1;
      if (pulseUsers <= 0 && pulseLoop) {
        pulseLoop.stop();
        pulseLoop = null;
        pulse.setValue(0);
      }
    };
  }, []);
  return pulse.interpolate({ inputRange: [0, 1], outputRange: [0.45, 1] });
}

export function SkeletonBlock({ width = '100%', height = 14, radius = 8, style }: { width?: DimensionValue; height?: number; radius?: number; style?: ViewStyle }) {
  const opacity = usePulse();
  return <Animated.View style={[styles.block, { width, height, borderRadius: radius, opacity }, style]} />;
}

/** Card de lista (tela Listas). */
export function SkeletonListCard() {
  return <View style={styles.card} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
    <View style={styles.row}>
      <SkeletonBlock width={44} height={44} radius={12} />
      <View style={styles.flex}>
        <SkeletonBlock width="62%" height={16} />
        <SkeletonBlock width="40%" height={12} style={styles.gapTop} />
      </View>
      <SkeletonBlock width={28} height={28} radius={10} />
    </View>
    <SkeletonBlock height={6} radius={3} />
    <View style={styles.row}>
      <SkeletonBlock width="30%" height={12} />
      <View style={styles.flex} />
      <SkeletonBlock width="24%" height={12} />
    </View>
  </View>;
}

/** Linha de pessoa (Social: amigos, solicitações e ranking). */
export function SkeletonPersonRow() {
  return <View style={styles.personRow} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
    <SkeletonBlock width={theme.layout.avatar} height={theme.layout.avatar} radius={theme.layout.avatar / 2} />
    <View style={styles.flex}>
      <SkeletonBlock width="55%" height={14} />
      <SkeletonBlock width="35%" height={11} style={styles.gapTop} />
    </View>
  </View>;
}

/** Card de seção com título e algumas linhas (Social, Ajustes). */
export function SkeletonSection({ rows = 3, row = 'person' }: { rows?: number; row?: 'person' | 'line' }) {
  return <View style={styles.card} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
    <SkeletonBlock width="48%" height={15} />
    {Array.from({ length: rows }, (_, index) => row === 'person'
      ? <SkeletonPersonRow key={index} />
      : <SkeletonBlock key={index} width={index % 2 ? '70%' : '90%'} height={12} />)}
  </View>;
}

/** Card de local/produto (Locais e catálogo). */
export function SkeletonStoreCard() {
  return <View style={styles.card} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
    <View style={styles.row}>
      <SkeletonBlock width={48} height={48} radius={12} />
      <View style={styles.flex}>
        <SkeletonBlock width="58%" height={15} />
        <SkeletonBlock width="80%" height={11} style={styles.gapTop} />
      </View>
    </View>
  </View>;
}

export function SkeletonGroup({ count = 3, children }: { count?: number; children: (index: number) => React.ReactNode }) {
  return <View style={styles.group} accessibilityRole="progressbar" accessibilityLabel="Carregando">{Array.from({ length: count }, (_, index) => children(index))}</View>;
}

const styles = createThemedStyles(theme => StyleSheet.create({
  block: { backgroundColor: isDarkTheme() ? theme.borderStrong : '#E2E8F0' },
  card: { backgroundColor: theme.surface, borderWidth: 1, borderColor: theme.border, borderRadius: theme.layout.cardRadius, padding: theme.layout.cardPadding, gap: 12 },
  personRow: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: theme.layout.rowPadding, borderRadius: theme.layout.rowRadius, borderWidth: 1, borderColor: theme.border, backgroundColor: theme.background },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  flex: { flex: 1, minWidth: 0 },
  gapTop: { marginTop: 6 },
  group: { gap: theme.layout.sectionGap },
}));
