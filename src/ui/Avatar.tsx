import { useEffect, useState } from 'react';
import { Image, StyleSheet, Text, View, type ViewStyle } from 'react-native';
import { createThemedStyles, theme } from './theme';

export type AvatarKind = { kind: 'image'; uri: string } | { kind: 'emoji'; emoji: string } | { kind: 'initial'; letter: string };

/**
 * Interpreta o avatar_url salvo pelo web app e pelo app:
 * - foto: URL http(s) ou data URI;
 * - emoji: "emoji:🛒" ou só o emoji (perfis antigos);
 * - qualquer outro texto (caminho de arquivo, valor quebrado) cai na inicial do nome.
 */
export function parseAvatar(url: string | null | undefined, name: string): AvatarKind {
  const value = (url ?? '').trim();
  const letter = (name.trim().charAt(0) || '?').toUpperCase();
  if (/^(https?:|data:image\/)/i.test(value)) return { kind: 'image', uri: value };
  const emoji = value.replace(/^emoji:/, '').trim();
  // Emoji costuma ter até ~11 unidades UTF-16 (com modificadores/ZWJ) e nenhuma letra ou número ASCII.
  if (emoji && emoji.length <= 16 && !/[A-Za-z0-9/._-]/.test(emoji)) return { kind: 'emoji', emoji };
  return { kind: 'initial', letter };
}

export function Avatar({ name, url, size = theme.layout.avatar, online, style }: { name: string; url?: string | null; size?: number; online?: boolean; style?: ViewStyle }) {
  const parsed = parseAvatar(url, name);
  const [failed, setFailed] = useState(false);
  useEffect(() => { setFailed(false); }, [url]);
  const shown: AvatarKind = parsed.kind === 'image' && failed ? { kind: 'initial', letter: (name.trim().charAt(0) || '?').toUpperCase() } : parsed;
  const radius = size / 2;
  return <View style={[{ width: size, height: size }, style]} accessibilityRole="image" accessibilityLabel={`Foto de ${name}`}>
    <View style={[styles.circle, shown.kind === 'emoji' && styles.emojiCircle, { width: size, height: size, borderRadius: radius }]}>
      {shown.kind === 'image'
        ? <Image source={{ uri: shown.uri }} style={{ width: size, height: size }} resizeMode="cover" onError={() => setFailed(true)} />
        : shown.kind === 'emoji'
          ? <Text style={[styles.emoji, { fontSize: Math.round(size * 0.52), lineHeight: Math.round(size * 0.7) }]} allowFontScaling={false}>{shown.emoji}</Text>
          : <Text style={[styles.initial, { fontSize: Math.round(size * 0.4) }]} allowFontScaling={false}>{shown.letter}</Text>}
    </View>
    {online && <View style={[styles.onlineDot, { width: Math.max(10, size * 0.27), height: Math.max(10, size * 0.27), borderRadius: size }]} accessibilityLabel="Online agora" />}
  </View>;
}

const styles = createThemedStyles(theme => StyleSheet.create({
  circle: { backgroundColor: theme.blue, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  emojiCircle: { backgroundColor: theme.blueSoft, borderWidth: 1, borderColor: theme.border },
  emoji: { textAlign: 'center', includeFontPadding: false },
  initial: { color: '#FFFFFF', fontFamily: theme.font.bold, includeFontPadding: false },
  onlineDot: { position: 'absolute', right: -1, bottom: -1, borderWidth: 2, borderColor: theme.surface, backgroundColor: theme.success },
}));
