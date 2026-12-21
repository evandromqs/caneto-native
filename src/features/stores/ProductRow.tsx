import { memo } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { CanetoIcon } from '../../ui/CanetoIcon';
import { createThemedStyles, theme } from '../../ui/theme';
import { formatBRL, formatProductName, isPriceOutdated } from './analytics';

export type CatalogRow = {
  key: string;
  name: string;
  price: number;
  unit: string;
  categoryId: string;
  /** 'nota' = confirmado por nota fiscal; 'estimado' = valor informado; 'lista' = item salvo numa lista sua. */
  origin: 'nota' | 'estimado' | 'lista';
  observedAt: number;
  ean?: string | null;
  quantity?: number;
  photoUrl?: string;
};

const originLabel = (row: CatalogRow) => row.origin === 'nota' ? 'Confirmado por nota' : row.origin === 'lista' ? 'Da sua lista' : 'Valor estimado';
const shortDate = (timestamp: number) => timestamp > 0 ? new Date(timestamp).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }) : '';

export const ProductRow = memo(function ProductRow({ row, marked, onOpen, onToggle, onPhotoError }: {
  row: CatalogRow;
  marked: boolean;
  onOpen: (row: CatalogRow) => void;
  onToggle: (row: CatalogRow) => void;
  onPhotoError: (row: CatalogRow) => void;
}) {
  const outdated = row.origin !== 'lista' && isPriceOutdated(row.categoryId, row.observedAt);
  const name = formatProductName(row.name);
  return <Pressable style={[styles.row, marked && styles.rowMarked]} onPress={() => onOpen(row)} accessibilityRole="button" accessibilityLabel={`${name}, ${formatBRL(row.price)}. Ver detalhes`}>
    {row.photoUrl
      ? <Image source={{ uri: row.photoUrl }} style={styles.photo} onError={() => onPhotoError(row)} />
      : <View style={styles.icon}><CanetoIcon name={row.categoryId} size={24} color={theme.blueText} /></View>}
    <View style={styles.body}>
      <Text style={styles.name} numberOfLines={2}>{name}</Text>
      <Text style={[styles.meta, row.origin === 'nota' && styles.metaConfirmed]} numberOfLines={1}>
        {row.origin === 'nota' ? '✓ ' : ''}{originLabel(row)}{shortDate(row.observedAt) ? ` · ${shortDate(row.observedAt)}` : ''}{row.origin === 'lista' && row.quantity ? ` · ${row.quantity} ${row.unit}` : ''}
      </Text>
      {outdated && <Text style={styles.warn} numberOfLines={1}>Preço antigo, pode ter mudado</Text>}
    </View>
    <View style={styles.priceBox}>
      <Text style={styles.price}>{formatBRL(row.price)}</Text>
      <Text style={styles.unit}>/ {row.unit || 'un'}</Text>
    </View>
    <Pressable style={[styles.toggle, marked && styles.toggleActive]} onPress={() => onToggle(row)} hitSlop={4} accessibilityRole="checkbox" accessibilityState={{ checked: marked }} accessibilityLabel={marked ? `Remover ${name} da seleção` : `Selecionar ${name}`}>
      <Ionicons name={marked ? 'checkmark' : 'add'} size={20} color={marked ? '#FFFFFF' : theme.ink} />
    </Pressable>
  </Pressable>;
});

const styles = createThemedStyles(theme => StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: theme.layout.rowPadding, minHeight: 68, borderWidth: 1, borderColor: theme.border, borderRadius: theme.layout.rowRadius, backgroundColor: theme.surface },
  rowMarked: { borderColor: theme.blue, backgroundColor: theme.blueSoft },
  photo: { width: 44, height: 44, borderRadius: 10, backgroundColor: theme.surfaceMuted },
  icon: { width: 44, height: 44, borderRadius: 10, backgroundColor: theme.surfaceMuted, alignItems: 'center', justifyContent: 'center' },
  body: { flex: 1, minWidth: 0, gap: 2 },
  name: { color: theme.ink, fontFamily: theme.font.bold, fontSize: 14, lineHeight: 19 },
  meta: { color: theme.muted, fontFamily: theme.font.semibold, fontSize: 12 },
  metaConfirmed: { color: theme.blueText },
  warn: { color: theme.warning, fontFamily: theme.font.semibold, fontSize: 12 },
  priceBox: { alignItems: 'flex-end', minWidth: 64 },
  price: { color: theme.blueText, fontFamily: theme.font.bold, fontSize: 14 },
  unit: { color: theme.muted, fontFamily: theme.font.regular, fontSize: 12 },
  toggle: { width: 44, height: 44, borderRadius: 12, borderWidth: 1, borderColor: theme.borderStrong, backgroundColor: theme.surfaceMuted, alignItems: 'center', justifyContent: 'center' },
  toggleActive: { backgroundColor: theme.blue, borderColor: theme.blue },
}));
