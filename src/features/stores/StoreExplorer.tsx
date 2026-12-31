import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Presence } from '../../ui/AppModal';
import { ActivityIndicator, FlatList, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ModalSheet } from '../../ui/ModalSheet';
import { AppButton, SegmentedTabs } from '../../ui/primitives';
import { createThemedStyles, theme } from '../../ui/theme';
import { SkeletonGroup, SkeletonStoreCard } from '../../ui/Skeleton';
import { getErrorMessage } from '../../ui/error';
import { openAppSettings } from '../../ui/PermissionGate';
import { normalizeStoreText, type CatalogLite, type Coordinates, type Store, type StoreCategory } from './model';
import { linkStoreToList, loadStoreDetails, searchNearbyStores, searchStores } from './repository';
import { bestProductMatch, compareByDistance, compareStores, compareWithList, formatDistance, formatProductName, haversineKm } from './analytics';
import { useFavoriteStores } from './favorites';
import { OsmMap } from './OsmMap';
import { NewStoreModal } from './NewStoreModal';
import { useDeviceLocation } from './useDeviceLocation';
import { StoreCard, type StoreComparison, type StoreMatch } from './StoreCard';
import { StoreDetailsModal, type AvailableListOption, type CatalogProductInput } from './StoreDetailsModal';
import type { Item } from '../../data';

export { StoreDetailsModal } from './StoreDetailsModal';
export type { AvailableListOption, CatalogProductInput } from './StoreDetailsModal';

type ExplorerProps = {
  onSelectStore?: (store: Store) => void | Promise<void>;
  onAddProduct?: (product: CatalogProductInput) => void | Promise<void>;
  availableLists?: AvailableListOption[];
  onImportItems?: (store: Store, items: CatalogProductInput[], targetListId?: string | 'new', newListName?: string) => void | Promise<void>;
  onCreateListInStore?: (store: Store) => void | Promise<void>;
  /** Abre o leitor de nota fiscal (estado vazio). */
  onScanReceipt?: () => void;
  /** Itens da lista aberta, para mostrar quantos cada loja cobre e o total estimado. */
  compareList?: { items: { name: string; quantity: number }[] };
  coordinates?: Coordinates;
  selectedStoreId?: string;
  savedStores?: Store[];
  savedCatalog?: Record<string, Item[]>;
  mode?: 'explore' | 'picker';
};

const STORE_CACHE_PREFIX = 'caneto.stores.cache.v2';
const STORE_DETAILS_CACHE_KEY = 'caneto.stores.details.v2';
const STORE_QUERY_TTL_MS = 1000 * 60 * 5;
/** Espaço que o dock inferior ocupa; o botão flutuante e o fim da lista respeitam isso. */
const DOCK_CLEARANCE = 76;
const storeQueryCache = new Map<string, { at: number; rows: Store[] }>();
const isValidStoreRow = (store: Store) => !!store.name?.trim();
const category: StoreCategory = 'all';
const VIEW_OPTIONS = [{ value: 'all', label: 'Todos' }, { value: 'favorites', label: 'Favoritos' }] as const;

function readCache<T>(key: string, fallback: T): T {
  try {
    if (typeof localStorage === 'undefined') return fallback;
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeCache(key: string, value: unknown) {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(key, JSON.stringify(value));
  } catch { /* cache é opcional */ }
}

/** O catálogo completo fica só em memória; no aparelho vão apenas os dados do cartão. */
const slim = ({ catalog: _catalog, ...rest }: Store): Store => rest;

const readCachedStores = (mode: 'explore' | 'picker'): Store[] => {
  const parsed = readCache<Store[]>(`${STORE_CACHE_PREFIX}.${mode}`, []);
  return Array.isArray(parsed) ? parsed.filter(isValidStoreRow) : [];
};
const writeCachedStores = (mode: 'explore' | 'picker', rows: Store[]) => {
  const clean = rows.filter(isValidStoreRow);
  if (clean.length > 0) writeCache(`${STORE_CACHE_PREFIX}.${mode}`, clean.slice(0, 40).map(slim));
};
const readCachedStoreDetails = (): Record<string, Store> => {
  const parsed = readCache<Record<string, Store>>(STORE_DETAILS_CACHE_KEY, {});
  return parsed && typeof parsed === 'object' ? parsed : {};
};
const writeCachedStoreDetails = (details: Record<string, Store>) => writeCache(STORE_DETAILS_CACHE_KEY, Object.fromEntries(Object.entries(details).slice(-60)));

type Row = { store: Store; match?: StoreMatch; comparison?: StoreComparison };
type Selected = { store: Store; pick?: CatalogProductInput };

export function StoreExplorer({ onSelectStore, onAddProduct, availableLists, onImportItems, onCreateListInStore, onScanReceipt, compareList, coordinates, selectedStoreId, savedStores = [], savedCatalog, mode = 'explore' }: ExplorerProps) {
  const insets = useSafeAreaInsets();
  const device = useDeviceLocation(!coordinates);
  const activeCoordinates = coordinates ?? device.coords ?? undefined;
  const { favorites, favoriteIds, toggle: toggleFavorite } = useFavoriteStores();
  const [query, setQuery] = useState('');
  const [view, setView] = useState<'all' | 'favorites'>('all');
  const [creating, setCreating] = useState(false);
  const [stores, setStores] = useState<Store[]>(() => readCachedStores(mode));
  const [enrichedById, setEnrichedById] = useState<Record<string, Store>>(readCachedStoreDetails);
  const [selected, setSelected] = useState<Selected | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const lat = activeCoordinates?.lat;
  const lng = activeCoordinates?.lng;
  const explore = mode === 'explore';

  useEffect(() => {
    let active = true;
    const latKey = lat != null ? lat.toFixed(3) : '';
    const lngKey = lng != null ? lng.toFixed(3) : '';
    const cacheKey = `${mode}:${category}:${query.trim().toLowerCase()}:${latKey}:${lngKey}`;
    const cachedQuery = storeQueryCache.get(cacheKey);
    if (cachedQuery && Date.now() - cachedQuery.at < STORE_QUERY_TTL_MS && retry === 0) {
      setStores(cachedQuery.rows);
      setLoading(false);
      return;
    }
    const timer = setTimeout(() => {
      setLoading(true); setError('');
      const here = lat != null && lng != null ? { lat, lng } : undefined;
      const request = !explore && !query.trim() && here ? searchNearbyStores(here) : searchStores(query, category, here, explore);
      request.then(rows => {
        if (!active) return;
        const cleanRows = rows.filter(isValidStoreRow);
        setStores(cleanRows);
        storeQueryCache.set(cacheKey, { at: Date.now(), rows: cleanRows });
        if (!query) writeCachedStores(mode, cleanRows);
      })
        .catch(reason => { if (active) setError(getErrorMessage(reason)); })
        .finally(() => { if (active) setLoading(false); });
    }, query ? 350 : 0);
    return () => { active = false; clearTimeout(timer); };
  }, [query, lat, lng, retry, mode, explore]);

  const featured = useMemo(() => {
    const needle = normalizeStoreText(query);
    const here = lat != null && lng != null ? { lat, lng } : undefined;
    const local = explore ? savedStores.filter(store => isValidStoreRow(store) && (!needle || normalizeStoreText(`${store.name} ${store.address}`).includes(needle))) : [];
    const merged = new Map<string, Store>();
    for (const store of [...local, ...stores]) {
      if (!isValidStoreRow(store)) continue;
      const existing = merged.get(store.id);
      const cached = enrichedById[store.id];
      const combined: Store = {
        ...(existing ?? store),
        ...store,
        ...(cached ?? {}),
        thumbnailUrl: store.thumbnailUrl || cached?.thumbnailUrl || existing?.thumbnailUrl,
        photos: store.photos?.length ? store.photos : (cached?.photos ?? existing?.photos),
        address: store.address || cached?.address || existing?.address || '',
        lat: store.lat ?? cached?.lat ?? existing?.lat,
        lon: store.lon ?? cached?.lon ?? existing?.lon,
        rating: store.rating ?? cached?.rating ?? existing?.rating,
        isOpenNow: store.isOpenNow ?? cached?.isOpenNow ?? existing?.isOpenNow,
        catalog: store.catalog ?? existing?.catalog,
        catalogCount: store.catalogCount ?? existing?.catalogCount,
        confirmedCount: store.confirmedCount ?? existing?.confirmedCount,
        lastUpdatedAt: store.lastUpdatedAt ?? existing?.lastUpdatedAt,
        distance: store.distance ?? existing?.distance ?? cached?.distance,
        categoryLabel: store.categoryLabel !== 'Loja' ? store.categoryLabel : (cached?.categoryLabel ?? existing?.categoryLabel ?? store.categoryLabel),
      };
      if (here && combined.lat != null && combined.lon != null && combined.distanceKm == null) {
        combined.distanceKm = haversineKm(here, combined.lat, combined.lon);
        combined.distance = combined.distance || formatDistance(combined.distanceKm);
      }
      if (combined.catalogCount == null) {
        const priced = (savedCatalog?.[combined.id] ?? []).filter(item => item.price != null && item.price > 0);
        if (priced.length) {
          combined.catalogCount = new Set(priced.map(item => normalizeStoreText(item.name))).size;
          combined.lastUpdatedAt = priced.reduce((max, item) => Math.max(max, item.updated_at), 0);
        }
      }
      merged.set(store.id, combined);
    }
    // Ao vincular uma loja, a ordem é só por distância: a mais perto primeiro.
    return [...merged.values()].sort(explore ? compareStores : compareByDistance).slice(0, 80);
  }, [stores, savedStores, savedCatalog, enrichedById, explore, query, lat, lng]);

  const rows = useMemo<Row[]>(() => {
    const needle = normalizeStoreText(query);
    const source = view === 'favorites'
      ? Object.values(favorites).map(favorite => featured.find(store => store.id === favorite.id) ?? favorite).filter(store => !needle || normalizeStoreText(`${store.name} ${store.address}`).includes(needle)).sort(compareStores)
      : featured;
    const items = compareList?.items ?? [];
    const base: Row[] = source.map(store => {
      const catalog: CatalogLite[] = store.catalog ?? [];
      const entry = explore && needle ? bestProductMatch(query, catalog) : undefined;
      const compared = explore && items.length && catalog.length ? compareWithList(items, catalog) : null;
      return { store, match: entry ? { entry, cheapest: false } : undefined, comparison: compared && compared.matched > 0 ? { ...compared, best: false } : undefined };
    });
    const cheapest = base.reduce<number | undefined>((min, row) => row.match && (min === undefined || row.match.entry.price < min) ? row.match.entry.price : min, undefined);
    for (const row of base) if (row.match && cheapest !== undefined && Math.abs(row.match.entry.price - cheapest) < 0.005) row.match.cheapest = true;
    const bestComparison = base.filter(row => row.comparison).sort((a, b) => b.comparison!.matched - a.comparison!.matched || a.comparison!.estimated - b.comparison!.estimated)[0];
    if (bestComparison?.comparison) bestComparison.comparison.best = true;
    return cheapest !== undefined ? [...base.filter(row => row.match).sort((a, b) => a.match!.entry.price - b.match!.entry.price), ...base.filter(row => !row.match)] : base;
  }, [featured, favorites, view, query, compareList, explore]);

  // Lojas já pedidas (ou em andamento) não são pedidas de novo, mesmo que a lista mude no meio da busca.
  const enrichRequested = useRef(new Set<string>());
  const enrichSaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    const missing = featured
      .filter(store => store.source === 'google' && !!store.placeId && !store.thumbnailUrl && !enrichedById[store.id] && !enrichRequested.current.has(store.id))
      .slice(0, 8);
    if (!missing.length) return;
    missing.forEach(store => enrichRequested.current.add(store.id));
    void Promise.allSettled(missing.map(store => loadStoreDetails(store))).then(results => {
      const next: Record<string, Store> = {};
      results.forEach((result, index) => {
        if (result.status === 'fulfilled' && result.value) next[missing[index].id] = slim(result.value);
        else enrichRequested.current.delete(missing[index].id);
      });
      if (Object.keys(next).length === 0) return;
      setEnrichedById(prev => ({ ...prev, ...next }));
    });
  }, [featured, enrichedById]);
  useEffect(() => {
    if (enrichSaveTimer.current) clearTimeout(enrichSaveTimer.current);
    enrichSaveTimer.current = setTimeout(() => writeCachedStoreDetails(enrichedById), 800);
    return () => { if (enrichSaveTimer.current) clearTimeout(enrichSaveTimer.current); };
  }, [enrichedById]);

  const markers = useMemo(() => rows.flatMap(({ store }) => store.lat != null && store.lon != null ? [{ id: store.id, name: store.name, lat: store.lat, lng: store.lon }] : []), [rows]);
  const openStore = useCallback((store: Store) => setSelected({ store }), []);
  const openWithProduct = useCallback((store: Store, entry: CatalogLite) => setSelected({ store, pick: { name: formatProductName(entry.name), categoryId: entry.categoryId, price: entry.price, unit: entry.unit, ean: entry.ean ?? undefined } }), []);
  const selectOnMap = useCallback((id: string) => { const hit = rows.find(row => row.store.id === id); if (hit) setSelected({ store: hit.store }); }, [rows]);

  const searchControl = <View style={[styles.searchBox, !explore && styles.searchBoxPicker]}>
    <Ionicons name="search-outline" size={19} color={theme.muted} />
    <TextInput style={styles.searchInput} placeholder={explore ? 'Buscar loja ou produto' : 'Buscar locais por perto'} placeholderTextColor={theme.placeholder} value={query} onChangeText={setQuery} returnKeyType="search" accessibilityLabel="Buscar locais" />
    {!!query && <Pressable style={styles.clear} onPress={() => setQuery('')} accessibilityRole="button" accessibilityLabel="Limpar busca"><Ionicons name="close" size={18} color={theme.muted} /></Pressable>}
  </View>;

  const title = view === 'favorites' ? 'Favoritos' : query || !activeCoordinates ? 'Locais encontrados' : 'Locais próximos';
  const header = <View>
    {explore && <View style={styles.heading}>
      <Ionicons name="storefront-outline" size={18} color={theme.blueText} />
      <Text style={styles.headingTitle}>{title} ({rows.length})</Text>
      {loading && <ActivityIndicator size="small" color={theme.blueLight} />}
    </View>}
    {explore && <View style={styles.viewTabs}><SegmentedTabs options={VIEW_OPTIONS.map(option => ({ value: option.value, label: option.value === 'favorites' && favoriteIds.size ? `Favoritos (${favoriteIds.size})` : option.label }))} selected={view} onChange={setView} /></View>}
    {!!error && <View style={[styles.notice, styles.noticeError]} accessibilityRole="alert"><Text style={[styles.noticeText, styles.noticeTextError]}>{error}</Text><Pressable onPress={() => setRetry(value => value + 1)} accessibilityRole="button" style={styles.noticeAction}><Text style={styles.retry}>Tentar novamente</Text></Pressable></View>}
  </View>;

  const emptyView = loading
    ? <SkeletonGroup count={explore ? 4 : 3}>{index => <SkeletonStoreCard key={index} />}</SkeletonGroup>
    : error ? null
      : view === 'favorites' ? <View style={styles.empty}><View style={styles.emptyIcon}><Ionicons name="star-outline" size={28} color={theme.blueText} /></View><Text style={styles.emptyTitle}>{query ? `Nenhum favorito para “${query}”` : 'Você ainda não tem favoritos'}</Text><Text style={styles.emptyDescription}>Toque na estrela de uma loja para encontrá-la rápido aqui.</Text></View>
        : <View style={styles.empty}>
          <View style={styles.emptyIcon}><Ionicons name="storefront-outline" size={28} color={theme.blueText} /></View>
          <Text style={styles.emptyTitle}>{query ? `Nenhum local ou produto para “${query}”` : 'Nenhum local com produtos salvos'}</Text>
          <Text style={styles.emptyDescription}>{query ? 'Tente outro nome de loja ou de produto.' : 'Aqui aparecem lojas com preços cadastrados por nota fiscal ou etiqueta. Escaneie sua primeira compra para começar o catálogo.'}</Text>
          {explore && !query && !!onScanReceipt && <AppButton label="Escanear nota fiscal" icon={<Ionicons name="qr-code-outline" size={18} color="#FFFFFF" />} onPress={onScanReceipt} style={styles.emptyAction} />}
        </View>;

  const renderStore = useCallback(({ item }: { item: Row }) => <StoreCard
    store={item.store}
    picker={!explore}
    selected={item.store.id === selectedStoreId}
    favorite={favoriteIds.has(item.store.id)}
    match={item.match}
    comparison={item.comparison}
    onPress={openStore}
    onToggleFavorite={explore ? toggleFavorite : undefined}
    onAddMatch={explore && onImportItems ? openWithProduct : undefined}
  />, [explore, selectedStoreId, favoriteIds, openStore, toggleFavorite, openWithProduct, onImportItems]);

  return <View style={explore ? styles.explorer : styles.pickerExplorer}>
    {explore && <OsmMap user={activeCoordinates} markers={markers} onSelect={selectOnMap} />}
    {explore && !!device.message && <View style={styles.notice}>
      <Text style={styles.noticeText}>{device.message}</Text>
      {device.status === 'denied' && <Pressable onPress={device.canAskAgain ? device.retry : openAppSettings} accessibilityRole="button" style={styles.noticeAction}><Text style={styles.retry}>{device.canAskAgain ? 'Permitir localização' : 'Abrir ajustes'}</Text></Pressable>}
    </View>}
    {explore && searchControl}
    {explore
      ? <FlatList
        data={rows}
        keyExtractor={row => row.store.id}
        renderItem={renderStore}
        ListHeaderComponent={header}
        ListEmptyComponent={emptyView ?? undefined}
        ItemSeparatorComponent={Separator}
        contentContainerStyle={[styles.results, { paddingBottom: Math.max(insets.bottom, 12) + DOCK_CLEARANCE + 76 }]}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        initialNumToRender={6}
        maxToRenderPerBatch={6}
        windowSize={7}
        removeClippedSubviews
      />
      : <ScrollView style={styles.pickerScroll} contentContainerStyle={styles.pickerResults} keyboardShouldPersistTaps="handled" nestedScrollEnabled>
        {header}
        {rows.length ? rows.map(row => <View key={row.store.id}>{renderStore({ item: row })}</View>) : emptyView}
      </ScrollView>}
    {explore && (
      <View style={[styles.floating, { bottom: Math.max(insets.bottom, 12) + DOCK_CLEARANCE }]} pointerEvents="box-none">
        <AppButton label="Novo Local" icon={<Ionicons name="add" size={21} color="#FFFFFF" />} onPress={() => setCreating(true)} style={styles.createStore} />
      </View>
    )}
    {!explore && searchControl}
    <StoreDetailsModal
      key={selected ? `${selected.store.id}:${selected.pick?.name ?? ''}` : 'closed'}
      visible={!!selected}
      store={selected?.store ?? null}
      initialPick={selected?.pick}
      localItems={selected ? savedCatalog?.[selected.store.id] : undefined}
      favorite={selected ? favoriteIds.has(selected.store.id) : false}
      onToggleFavorite={explore ? toggleFavorite : undefined}
      onClose={() => setSelected(null)}
      onSelect={onSelectStore ? async store => { await onSelectStore(store); setSelected(null); } : undefined}
      onAddProduct={onAddProduct}
      availableLists={availableLists}
      onImportItems={onImportItems}
      onCreateListInStore={onCreateListInStore}
    />
    <NewStoreModal visible={creating} onClose={() => setCreating(false)} />
  </View>;
}

const Separator = () => <View style={styles.separator} />;

type StorePickerProps = { visible: boolean; listId: string; onClose: () => void; onLinked?: () => void | Promise<void>; coordinates?: Coordinates; selectedStoreId?: string; selectedStoreName?: string };
export function StorePickerModal(props: StorePickerProps) {
  return <Presence visible={props.visible}><StorePickerDialog key={props.listId} {...props} /></Presence>;
}

function StorePickerDialog({ listId, onClose, onLinked, coordinates, selectedStoreId, selectedStoreName }: StorePickerProps) {
  const [message, setMessage] = useState('');
  return <ModalSheet visible title="Vincular Loja à Lista" onClose={onClose}>
    <View style={styles.pickerBody}>
      {!!message && <Text style={styles.error}>{message}</Text>}
      {selectedStoreId && <View style={styles.linkedBanner}><View style={styles.linkedIcon}><Ionicons name="checkmark" size={22} color={theme.successText} /></View><View style={styles.linkedCopy}><Text style={styles.linkedEyebrow}>LOJA VINCULADA ATUAL</Text>{!!selectedStoreName && <Text style={styles.linkedName} numberOfLines={1}>{selectedStoreName}</Text>}<Text style={styles.linkedText}>Selecione outra loja abaixo para trocar.</Text></View><Pressable style={styles.unlink} onPress={async () => { try { await linkStoreToList(listId, null); await onLinked?.(); onClose(); } catch (error) { setMessage(getErrorMessage(error)); } }} accessibilityRole="button"><Ionicons name="close" size={16} color={theme.danger} /><Text style={styles.unlinkText}>Desvincular</Text></Pressable></View>}
      <StoreExplorer mode="picker" coordinates={coordinates} selectedStoreId={selectedStoreId} onSelectStore={async store => { try { setMessage(''); await linkStoreToList(listId, store); await onLinked?.(); onClose(); } catch (error) { setMessage(getErrorMessage(error)); throw error; } }} />
    </View>
  </ModalSheet>;
}

const styles = createThemedStyles(theme => StyleSheet.create({
  explorer: { flex: 1, minHeight: 340, backgroundColor: theme.background },
  pickerExplorer: { backgroundColor: theme.background, borderRadius: 14, overflow: 'hidden' },
  pickerBody: { marginHorizontal: -6 },
  pickerScroll: { maxHeight: 360 },
  pickerResults: { paddingHorizontal: 4, paddingTop: 4, paddingBottom: 8, gap: 8 },
  floating: { position: 'absolute', alignSelf: 'center', zIndex: 20 },
  createStore: { borderRadius: theme.radius.xxl, paddingHorizontal: 20, elevation: 6 },
  searchBox: { flexDirection: 'row', alignItems: 'center', gap: 10, marginHorizontal: theme.layout.screenPadding, marginTop: theme.layout.sectionGap, borderWidth: 1, borderColor: theme.borderStrong, backgroundColor: theme.surfaceMuted, borderRadius: theme.layout.searchRadius, minHeight: theme.layout.searchHeight, paddingHorizontal: 14 },
  searchBoxPicker: { marginHorizontal: 4, marginTop: 8, marginBottom: 2 },
  searchInput: { flex: 1, color: theme.ink, fontFamily: theme.font.semibold, fontSize: 15, paddingVertical: 8 },
  clear: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  heading: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingTop: 14, paddingBottom: 10 },
  headingTitle: { flex: 1, color: theme.ink, fontFamily: theme.font.bold, fontSize: 15 },
  viewTabs: { paddingBottom: 12 },
  results: { paddingHorizontal: theme.layout.screenPadding },
  separator: { height: theme.layout.sectionGap },
  notice: { marginHorizontal: theme.layout.screenPadding, marginTop: theme.layout.sectionGap, padding: 12, borderRadius: theme.layout.rowRadius, borderWidth: 1, borderColor: theme.border, backgroundColor: theme.surfaceMuted },
  noticeError: { marginHorizontal: 0, marginBottom: 12, borderColor: theme.danger, backgroundColor: theme.dangerSoft },
  noticeText: { fontFamily: theme.font.regular, color: theme.ink, fontSize: 13, lineHeight: 19 },
  noticeTextError: { color: theme.danger },
  noticeAction: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  retry: { fontFamily: theme.font.semibold, color: theme.blueText, fontSize: 13 },
  empty: { alignItems: 'center', padding: 28, gap: 10, borderWidth: 1, borderColor: theme.border, borderRadius: theme.layout.cardRadius, backgroundColor: theme.surface },
  emptyIcon: { width: 56, height: 56, borderRadius: 16, backgroundColor: theme.blueSoft, alignItems: 'center', justifyContent: 'center' },
  emptyTitle: { fontFamily: theme.font.bold, color: theme.ink, fontSize: 16, textAlign: 'center' },
  emptyDescription: { textAlign: 'center', fontFamily: theme.font.regular, color: theme.muted, fontSize: 14, lineHeight: 21 },
  emptyAction: { alignSelf: 'stretch', marginTop: 6 },
  error: { color: theme.danger, fontFamily: theme.font.regular, padding: 8 },
  linkedBanner: { flexDirection: 'row', alignItems: 'center', gap: 9, padding: 12, marginBottom: 7, borderWidth: 1, borderColor: theme.success, borderRadius: 16, backgroundColor: theme.successSoft },
  linkedIcon: { width: 40, height: 40, borderRadius: 12, backgroundColor: theme.surface, alignItems: 'center', justifyContent: 'center' },
  linkedCopy: { flex: 1 },
  linkedEyebrow: { color: theme.successText, fontFamily: theme.font.bold, fontSize: 12 },
  linkedName: { color: theme.ink, fontFamily: theme.font.bold, fontSize: 14 },
  linkedText: { color: theme.ink, fontFamily: theme.font.regular, fontSize: 12 },
  unlink: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 4, minHeight: 44, paddingHorizontal: 10, borderRadius: 11, borderWidth: 1, borderColor: theme.danger, backgroundColor: theme.dangerSoft },
  unlinkText: { color: theme.danger, fontFamily: theme.font.bold, fontSize: 12 },
}));

