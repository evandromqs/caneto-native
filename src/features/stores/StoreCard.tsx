import { memo } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { createThemedStyles, theme } from '../../ui/theme';
import { formatBRL, formatFreshnessLabel, formatProductName } from './analytics';
import type { CatalogLite, Store } from './model';

export type StoreMatch = { entry: CatalogLite; cheapest: boolean };
export type StoreComparison = { matched: number; total: number; estimated: number; best: boolean };

type Props = {
  store: Store;
  selected?: boolean;
  picker?: boolean;
  favorite?: boolean;
  match?: StoreMatch;
  comparison?: StoreComparison;
  onPress: (store: Store) => void;
  onToggleFavorite?: (store: Store) => void;
  onAddMatch?: (store: Store, entry: CatalogLite) => void;
};

/** Cartão de loja: sempre 3 faixas (cabeçalho, endereço, rodapé de informações) para as alturas ficarem parecidas. */
export const StoreCard = memo(function StoreCard({ store, selected = false, picker = false, favorite = false, match, comparison, onPress, onToggleFavorite, onAddMatch }: Props) {
  const rating = store.rating != null && store.rating > 0 ? store.rating : null;
  const status = store.isOpenNow === true ? 'open' : store.isOpenNow === false ? 'closed' : null;
  const count = store.catalogCount ?? 0;
  const chips = !picker;
  return <Pressable onPress={() => onPress(store)} style={[styles.card, picker && styles.cardCompact, selected && styles.cardSelected]} accessibilityRole="button" accessibilityState={{ selected }} accessibilityLabel={`${store.name}. Ver detalhes`}>
    <View style={styles.header}>
      {store.thumbnailUrl
        ? <Image source={{ uri: store.thumbnailUrl }} style={[styles.thumb, picker && styles.thumbCompact]} />
        : <View style={[styles.thumb, styles.thumbFallback, picker && styles.thumbCompact]}><Ionicons name="storefront-outline" size={picker ? 18 : 22} color="#FFFFFF" /></View>}
      <View style={styles.titleBox}>
        <Text style={styles.name} numberOfLines={picker ? 2 : 1}>{store.name}</Text>
        <Text style={styles.meta} numberOfLines={1}>
          <Text style={styles.category}>{store.categoryLabel}</Text>
          {rating != null && <Text style={styles.rating}>{`  ★ ${rating.toFixed(1)}`}</Text>}
          {!!store.distance && <Text>{`  ·  ${store.distance}`}</Text>}
        </Text>
      </View>
      {onToggleFavorite
        ? <Pressable onPress={() => onToggleFavorite(store)} style={[styles.fav, favorite && styles.favActive]} hitSlop={4} accessibilityRole="button" accessibilityState={{ selected: favorite }} accessibilityLabel={favorite ? `Remover ${store.name} dos favoritos` : `Salvar ${store.name} nos favoritos`}>
          <Ionicons name={favorite ? 'star' : 'star-outline'} size={20} color={favorite ? '#FFFFFF' : theme.ink} />
        </Pressable>
        : <Ionicons name={selected ? 'checkmark-circle' : 'chevron-forward'} size={22} color={theme.blueText} />}
    </View>

    <View style={styles.addressRow}>
      <Ionicons name="location-outline" size={15} color={theme.blueText} />
      <Text style={[styles.address, !store.address && styles.addressEmpty]} numberOfLines={1}>{store.address || 'Endereço não informado'}</Text>
    </View>

    {chips && <View style={styles.chips}>
      {status && <View style={[styles.chip, status === 'open' ? styles.chipOpen : styles.chipClosed]}><View style={[styles.dot, status === 'open' ? styles.dotOpen : styles.dotClosed]} /><Text style={[styles.chipText, status === 'open' && styles.chipTextOpen]}>{status === 'open' ? 'Aberto agora' : 'Fechado'}</Text></View>}
      {count > 0 && <View style={styles.chip}><Ionicons name="pricetags-outline" size={13} color={theme.ink} /><Text style={styles.chipText}>{count} {count === 1 ? 'produto' : 'produtos'}</Text></View>}
      {!!store.lastUpdatedAt && <View style={styles.chip}><Ionicons name="time-outline" size={13} color={theme.ink} /><Text style={styles.chipText}>{formatFreshnessLabel(store.lastUpdatedAt)}</Text></View>}
      {!!store.confirmedCount && <View style={[styles.chip, styles.chipTrust]}><Ionicons name="shield-checkmark-outline" size={13} color={theme.blueText} /><Text style={[styles.chipText, styles.chipTextTrust]}>Nota fiscal verificada</Text></View>}
      {count === 0 && !status && !store.lastUpdatedAt && <Text style={styles.noData}>Ainda sem preços cadastrados</Text>}
    </View>}

    {chips && !!match && <View style={styles.match}>
      <View style={styles.matchBody}>
        <Text style={styles.matchName} numberOfLines={1}>{formatProductName(match.entry.name)}</Text>
        <Text style={styles.matchPrice}>{formatBRL(match.entry.price)} / {match.entry.unit || 'un'}{match.cheapest ? '  ·  Menor preço' : ''}</Text>
      </View>
      {!!onAddMatch && <Pressable onPress={() => onAddMatch(store, match.entry)} style={styles.matchAdd} accessibilityRole="button" accessibilityLabel={`Adicionar ${match.entry.name} a uma lista`}><Ionicons name="add" size={18} color="#FFFFFF" /><Text style={styles.matchAddText}>Adicionar</Text></Pressable>}
    </View>}

    {chips && !!comparison && comparison.matched > 0 && <View style={[styles.compare, comparison.best && styles.compareBest]}>
      <Ionicons name={comparison.best ? 'trophy-outline' : 'list-outline'} size={16} color={comparison.best ? theme.successText : theme.blueText} />
      <Text style={styles.compareText} numberOfLines={2}>
        {comparison.best ? 'Melhor opção · ' : ''}Tem {comparison.matched} de {comparison.total} itens da sua lista, cerca de {formatBRL(comparison.estimated)}
      </Text>
    </View>}
  </Pressable>;
});

const styles = createThemedStyles(theme => StyleSheet.create({
  card: { padding: theme.layout.cardPadding - 2, borderRadius: theme.layout.cardRadius, borderWidth: 1, borderColor: theme.border, backgroundColor: theme.surface, gap: 10 },
  cardCompact: { padding: 12, borderRadius: 14, gap: 6 },
  cardSelected: { borderColor: theme.blue, backgroundColor: theme.blueSoft },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  thumb: { width: 48, height: 48, borderRadius: 14, backgroundColor: theme.surfaceMuted },
  thumbCompact: { width: 40, height: 40, borderRadius: 12 },
  thumbFallback: { backgroundColor: theme.blue, alignItems: 'center', justifyContent: 'center' },
  titleBox: { flex: 1, minWidth: 0, gap: 2 },
  name: { color: theme.ink, fontFamily: theme.font.bold, fontSize: 15, lineHeight: 20 },
  meta: { color: theme.muted, fontFamily: theme.font.regular, fontSize: 12 },
  category: { color: theme.blueText, fontFamily: theme.font.semibold },
  rating: { color: theme.warning, fontFamily: theme.font.semibold },
  fav: { width: 44, height: 44, borderRadius: 12, borderWidth: 1, borderColor: theme.borderStrong, backgroundColor: theme.surfaceMuted, alignItems: 'center', justifyContent: 'center' },
  favActive: { backgroundColor: theme.blue, borderColor: theme.blue },
  addressRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  address: { flex: 1, color: theme.ink, fontFamily: theme.font.regular, fontSize: 13 },
  addressEmpty: { color: theme.muted },
  chips: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6, paddingTop: 8, borderTopWidth: 1, borderTopColor: theme.border },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 5, minHeight: 26, paddingHorizontal: 9, borderRadius: 13, backgroundColor: theme.surfaceMuted, borderWidth: 1, borderColor: theme.border },
  chipOpen: { backgroundColor: theme.successSoft, borderColor: theme.success },
  chipClosed: { backgroundColor: theme.surfaceMuted },
  chipTrust: { backgroundColor: theme.blueSoft, borderColor: theme.blue },
  chipText: { color: theme.ink, fontFamily: theme.font.semibold, fontSize: 12 },
  chipTextOpen: { color: theme.successText },
  chipTextTrust: { color: theme.blueText },
  dot: { width: 7, height: 7, borderRadius: 4 },
  dotOpen: { backgroundColor: theme.success },
  dotClosed: { backgroundColor: theme.subtle },
  noData: { color: theme.muted, fontFamily: theme.font.regular, fontSize: 12 },
  match: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10, borderRadius: 12, backgroundColor: theme.blueSoft, borderWidth: 1, borderColor: theme.blue },
  matchBody: { flex: 1, minWidth: 0 },
  matchName: { color: theme.ink, fontFamily: theme.font.bold, fontSize: 14 },
  matchPrice: { color: theme.blueText, fontFamily: theme.font.bold, fontSize: 13 },
  matchAdd: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 44, paddingHorizontal: 12, borderRadius: 12, backgroundColor: theme.blue },
  matchAddText: { color: '#FFFFFF', fontFamily: theme.font.bold, fontSize: 13 },
  compare: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 10, borderRadius: 12, backgroundColor: theme.surfaceMuted, borderWidth: 1, borderColor: theme.border },
  compareBest: { backgroundColor: theme.successSoft, borderColor: theme.success },
  compareText: { flex: 1, color: theme.ink, fontFamily: theme.font.semibold, fontSize: 12, lineHeight: 17 },
}));
