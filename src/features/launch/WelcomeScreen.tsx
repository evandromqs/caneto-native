import { useEffect, useState } from 'react';
import { Animated, Easing, Image, StatusBar, StyleSheet, Text, View } from 'react-native';
import { Avatar } from '../../ui/Avatar';
import { createThemedStyles } from '../../ui/theme';

type WelcomeScreenProps = {
  dark: boolean;
  /** Nome a exibir; enquanto o perfil não chega usa o começo do e-mail. */
  name: string;
  avatarUrl?: string | null;
  /** Primeiro acesso desta conta neste aparelho. */
  firstTime?: boolean;
  /** Etapa atual do carregamento, só para o texto de apoio. */
  step: string;
};

/**
 * Tela mostrada ao entrar ou trocar de conta, enquanto listas, perfil,
 * compras e amigos são carregados. Evita que a tela inicial apareça vazia e
 * os dados "pulem" depois.
 */
export function WelcomeScreen({ dark, name, avatarUrl, firstTime = false, step }: WelcomeScreenProps) {
  const [fade] = useState(() => new Animated.Value(0));
  const [lift] = useState(() => new Animated.Value(16));
  const [bar] = useState(() => new Animated.Value(0));

  useEffect(() => {
    Animated.parallel([
      Animated.timing(fade, { toValue: 1, duration: 380, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
      Animated.spring(lift, { toValue: 0, damping: 16, stiffness: 140, useNativeDriver: true }),
    ]).start();
    const loop = Animated.loop(Animated.timing(bar, { toValue: 1, duration: 1100, easing: Easing.inOut(Easing.cubic), useNativeDriver: true }));
    loop.start();
    return () => loop.stop();
  }, [bar, fade, lift]);

  const firstName = name.trim().split(/\s+/)[0] || 'por aqui';
  const translateX = bar.interpolate({ inputRange: [0, 1], outputRange: [-120, 220] });

  return <View style={styles.root} accessibilityLiveRegion="polite">
    <StatusBar barStyle={dark ? 'light-content' : 'dark-content'} />
    <Animated.View style={[styles.content, { opacity: fade, transform: [{ translateY: lift }] }]}>
      <View style={styles.brandRow}>
        <Image source={require('../../../assets/logo.webp')} style={styles.logo} resizeMode="contain" />
        <Text style={styles.brand}>Caneto<Text style={styles.tm}>™</Text></Text>
      </View>
      <Avatar name={name || 'Caneto'} url={avatarUrl} size={88} />
      <View style={styles.copy}>
        <Text style={styles.hello}>{firstTime ? 'Boas-vindas,' : 'Bem-vindo de volta,'}</Text>
        <Text style={styles.name} numberOfLines={1}>{firstName}!</Text>
        <Text style={styles.step}>{step}</Text>
      </View>
      <View style={styles.track} accessibilityRole="progressbar" accessibilityLabel={step}>
        <Animated.View style={[styles.fill, { transform: [{ translateX }] }]} />
      </View>
    </Animated.View>
  </View>;
}

const styles = createThemedStyles(theme => StyleSheet.create({
  root: { flex: 1, backgroundColor: theme.background, alignItems: 'center', justifyContent: 'center', padding: 24 },
  content: { width: '100%', maxWidth: 360, alignItems: 'center', gap: 24 },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  logo: { width: 32, height: 32 },
  brand: { color: theme.ink, fontFamily: theme.font.extrabold, fontSize: 22, letterSpacing: -0.5 },
  tm: { color: theme.blueText, fontSize: 11, fontFamily: theme.font.bold },
  copy: { alignItems: 'center', gap: 4 },
  hello: { color: theme.muted, fontFamily: theme.font.semibold, fontSize: 16 },
  name: { color: theme.ink, fontFamily: theme.font.extrabold, fontSize: 30, letterSpacing: -0.5, maxWidth: 320 },
  step: { color: theme.subtle, fontFamily: theme.font.regular, fontSize: 14, marginTop: 8, textAlign: 'center' },
  track: { width: 200, height: 6, borderRadius: 3, overflow: 'hidden', backgroundColor: theme.blueSoft },
  fill: { width: 100, height: 6, borderRadius: 3, backgroundColor: theme.blue },
}));

