import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
 import { AppModal, ModalBubble, Presence } from '../../ui/AppModal';
import { ActivityIndicator, FlatList, Image, Linking, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ConfirmModal } from '../../ui/ConfirmModal';
import { AppButton, SegmentedTabs } from '../../ui/primitives';
import { createThemedStyles, theme } from '../../ui/theme';
import { CanetoIcon } from '../../ui/CanetoIcon';
import { SkeletonGroup, SkeletonStoreCard } from '../../ui/Skeleton';
import { categoryFor } from '../../core/categories';
import { getErrorMessage } from '../../ui/error';
import type { Item } from '../../data';
import { normalizeStoreText, type Store, type StorePrice } from './model';
import { loadStoreDetails, loadStorePrices, PRICE_PAGE_LIMIT } from './repository';
import { buildCatalogStats, formatBRL, formatFreshnessLabel, formatProductName } from './analytics';
import { productPhotoKey, readCachedProductPhotos, resolveProductPhoto, writeCachedProductPhotos } from './productPhotos';
import { ProductRow, type CatalogRow } from './ProductRow';

export type CatalogProductInput = { name: string; categoryId: string; price?: number; unit?: string; photoUrl?: string; ean?: string };
export type AvailableListOption = { id: string; name: string; itemCount?: number };

type Section = 'catalog' | 'info' | 'data';
type PriceFilter = 'all' | 'confirmed' | 'estimated';
type DialogProps = {
  store: Store;
  localItems?: Item[];
  favorite?: boolean;
  initialPick?: CatalogProductInput;
  onToggleFavorite?: (store: Store) => void;
  onClose: () => void;
  onSelect?: (store: Store) => void | Promise<void>;
  onAddProduct?: (product: CatalogProductInput) => void | Promise<void>;
  availableLists?: AvailableListOption[];
  onImportItems?: (store: Store, items: CatalogProductInput[], targetListId?: string | 'new', newListName?: string) => void | Promise<void>;
  onCreateListInStore?: (store: Store) => void | Promise<void>;
};

export function StoreDetailsModal(props: Omit<DialogProps, 'store'> & { visible: boolean; store: Store | null }) {
  const { visible, store, ...rest } = props;
  return <Presence visible={!!(visible && store)}>{store ? <StoreDetailsDialog key={store.id} store={store} {...rest} /> : null}</Presence>;
}

const SECTIONS = [{ value: 'catalog', label: 'Produtos' }, { value: 'info', label: 'Detalhes' }, { value: 'data', label: 'Dados' }] as const;
const toInput = (row: CatalogRow): CatalogProductInput => ({ name: formatProductName(row.name), categoryId: row.categoryId, price: row.price, unit: row.unit, photoUrl: row.photoUrl, ean: row.ean ?? undefined });

function StoreDetailsDialog({ store, localItems = [], favorite = false, initialPick, onToggleFavorite, onClose, onSelect, onAddProduct, availableLists = [], onImportItems, onCreateListInStore }: DialogProps) {
  const insets = useSafeAreaInsets();
  const [details, setDetails] = useState<Store>(store);
  const [prices, setPrices] = useState<StorePrice[]>([]);
  const [section, setSection] = useState<Section>('catalog');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [photos, setPhotos] = useState<Record<string, string>>(readCachedProductPhotos);
  const [draft, setDraft] = useState<CatalogProductInput[]>(() => initialPick ? [initialPick] : []);
  const [preview, setPreview] = useState<CatalogRow | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [newListName, setNewListName] = useState(`Compras · ${store.name}`);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<PriceFilter>('all');
  const [showHours, setShowHours] = useState(false);
  const photoRequested = useRef(new Set<string>());
  const current = details;

  useEffect(() => {
    let active = true;
    Promise.allSettled([loadStoreDetails(store), loadStorePrices(store.id)]).then(([detailResult, priceResult]) => {
      if (!active) return;
      if (detailResult.status === 'fulfilled') setDetails(previous => ({ ...previous, ...detailResult.value, catalog: previous.catalog }));
      if (priceResult.status === 'fulfilled') setPrices(priceResult.value);
      if (detailResult.status === 'rejected' && priceResult.status === 'rejected') setMessage('Não foi possível carregar os detalhes agora. Confira a conexão.');
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [store]);

  const rows = useMemo<CatalogRow[]>(() => {
    const result: CatalogRow[] = [];
    const seen = new Set<string>();
    for (const item of localItems) {
      const key = normalizeStoreText(item.name);
      if (item.price == null || item.price <= 0 || seen.has(key)) continue;
      seen.add(key);
      result.push({ key: `l:${item.id}`, name: item.name, price: item.price, unit: item.unit, categoryId: item.category_id, origin: 'lista', observedAt: item.updated_at, ean: item.ean, quantity: item.quantity, photoUrl: item.photo_url ?? undefined });
    }
    for (const price of prices) {
      const key = normalizeStoreText(price.product_name);
      const dedupe = price.ean?.trim() || price.canonical_name || key;
      if (seen.has(key) || seen.has(dedupe)) continue;
      seen.add(key); seen.add(dedupe);
      result.push({ key: `r:${price.id}`, name: price.product_name, price: price.price, unit: price.unit, categoryId: price.category_id, origin: price.price_type === 'confirmed' ? 'nota' : 'estimado', observedAt: price.observed_at, ean: price.ean, photoUrl: photos[productPhotoKey({ ean: price.ean, name: price.product_name, canonicalName: price.canonical_name })] || undefined });
    }
    return result;
  }, [localItems, prices, photos]);

  const counts = useMemo(() => ({ all: rows.length, confirmed: rows.filter(row => row.origin === 'nota').length, estimated: rows.filter(row => row.origin !== 'nota').length }), [rows]);
  const filtered = useMemo(() => {
    const needle = normalizeStoreText(query);
    return rows.filter(row => {
      if (filter === 'confirmed' && row.origin !== 'nota') return false;
      if (filter === 'estimated' && row.origin === 'nota') return false;
      return !needle || normalizeStoreText(row.name).includes(needle) || (!!row.ean && row.ean.includes(needle));
    });
  }, [rows, query, filter]);
  const stats = useMemo(() => buildCatalogStats(rows.map(row => ({ price: row.price, confirmed: row.origin === 'nota', categoryId: row.categoryId, observedAt: row.observedAt }))), [rows]);

  // Busca a foto dos primeiros produtos visíveis; cada produto é pedido uma única vez.
  useEffect(() => {
    if (section !== 'catalog') return;
    const missing = filtered.filter(row => row.origin !== 'lista' && !row.photoUrl && !photoRequested.current.has(productPhotoKey(row))).slice(0, 12);
    if (!missing.length) return;
    missing.forEach(row => photoRequested.current.add(productPhotoKey(row)));
    void Promise.allSettled(missing.map(row => resolveProductPhoto(row))).then(results => {
      setPhotos(previous => {
        const next = { ...previous };
        results.forEach((result, index) => { next[productPhotoKey(missing[index])] = result.status === 'fulfilled' ? result.value : ''; });
        writeCachedProductPhotos(next);
        return next;
      });
    });
  }, [section, filtered]);

  const draftKeys = useMemo(() => new Set(draft.map(entry => normalizeStoreText(entry.name))), [draft]);
  const toggleRow = useCallback((row: CatalogRow) => {
    const input = toInput(row);
    const key = normalizeStoreText(input.name);
    setDraft(previous => previous.some(entry => normalizeStoreText(entry.name) === key) ? previous.filter(entry => normalizeStoreText(entry.name) !== key) : [...previous, input]);
  }, []);
  const openRow = useCallback((row: CatalogRow) => setPreview(row), []);
  const photoFailed = useCallback((row: CatalogRow) => setPhotos(previous => ({ ...previous, [productPhotoKey(row)]: '' })), []);

  const requestClose = () => { if (draft.length > 0) setConfirmLeave(true); else onClose(); };
  const handleBack = () => {
    if (importOpen) setImportOpen(false);
    else if (preview) setPreview(null);
    else requestClose();
  };
  const runImport = async (target: string | 'new') => {
    if (!onImportItems || !draft.length) return;
    setBusy(true);
    try {
      await onImportItems(current, draft, target, newListName);
      setDraft([]); setImportOpen(false); onClose();
    } catch (error) {
      setMessage(getErrorMessage(error));
    } finally { setBusy(false); }
  };
  const startImport = () => {
    if (onImportItems) setImportOpen(true);
    else if (onAddProduct) {
      void Promise.all(draft.map(entry => onAddProduct(entry)))
        .then(() => { setDraft([]); onClose(); })
        .catch(error => setMessage(getErrorMessage(error)));
    }
  };
  const addFromPreview = (row: CatalogRow) => {
    const input = toInput(row);
    setPreview(null);
    if (onAddProduct) { void Promise.resolve(onAddProduct(input)); return; }
    setDraft(previous => previous.some(entry => normalizeStoreText(entry.name) === normalizeStoreText(input.name)) ? previous : [...previous, input]);
    if (onImportItems) setImportOpen(true);
  };
  const runAction = async (action: () => void | Promise<void>) => {
    setBusy(true); setMessage('');
    try { await action(); } catch (error) { setMessage(getErrorMessage(error)); } finally { setBusy(false); }
  };

  const mapUrl = current.googleMapsUrl || (current.lat != null && current.lon != null ? `https://www.google.com/maps/search/?api=1&query=${current.lat},${current.lon}` : '');
  const heroPhoto = current.photos?.[0] || current.thumbnailUrl;
  const subtitle = [current.categoryLabel, current.distance && !/não dispon/i.test(current.distance) ? current.distance : '', stats.lastUpdated > 0 ? formatFreshnessLabel(stats.lastUpdated) : ''].filter(Boolean).join(' · ');
  const openState = current.isOpenNow === true ? 'Aberto agora' : current.isOpenNow === false ? 'Fechado no momento' : 'Horário não informado';
  const footerPad = Math.max(insets.bottom, 12);

  const listHeader = <View style={styles.filters}>
    <View style={styles.searchBox}>
      <Ionicons name="search-outline" size={18} color={theme.muted} />
      <TextInput style={styles.searchInput} value={query} onChangeText={setQuery} placeholder="Buscar produto neste catálogo" placeholderTextColor={theme.placeholder} returnKeyType="search" accessibilityLabel="Buscar produto neste catálogo" />
      {!!query && <Pressable onPress={() => setQuery('')} style={styles.clear} accessibilityRole="button" accessibilityLabel="Limpar busca"><Ionicons name="close" size={18} color={theme.muted} /></Pressable>}
    </View>
    <View style={styles.chipRow} accessibilityRole="radiogroup">
      {([['all', 'Todos', counts.all], ['confirmed', 'Confirmados', counts.confirmed], ['estimated', 'Estimados', counts.estimated]] as const).map(([value, label, count]) =>
        <Pressable key={value} onPress={() => setFilter(value)} style={[styles.filterChip, filter === value && styles.filterChipActive]} accessibilityRole="radio" accessibilityState={{ selected: filter === value }}>
          <Text style={[styles.filterText, filter === value && styles.filterTextActive]}>{label} ({count})</Text>
        </Pressable>)}
    </View>
  </View>;

  return <AppModal fullscreen visible onRequestClose={handleBack} statusBarTranslucent navigationBarTranslucent>
    <ModalBubble style={[styles.root, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        {heroPhoto ? <Image source={{ uri: heroPhoto }} style={styles.headerThumb} /> : <View style={[styles.headerThumb, styles.headerThumbFallback]}><Ionicons name="storefront-outline" size={22} color="#FFFFFF" /></View>}
        <View style={styles.headerCopy}>
          <Text style={styles.title} numberOfLines={2}>{current.name}</Text>
          {!!subtitle && <Text style={styles.subtitle} numberOfLines={1}>{subtitle}</Text>}
        </View>
        {current.rating != null && current.rating > 0 && <View style={styles.rating}><Ionicons name="star" size={12} color="#FFFFFF" /><Text style={styles.ratingText}>{current.rating.toFixed(1)}</Text></View>}
        {!!onToggleFavorite && <Pressable onPress={() => onToggleFavorite(current)} style={[styles.headerButton, favorite && styles.headerButtonActive]} accessibilityRole="button" accessibilityState={{ selected: favorite }} accessibilityLabel={favorite ? 'Remover dos favoritos' : 'Salvar nos favoritos'}><Ionicons name={favorite ? 'star' : 'star-outline'} size={20} color={favorite ? theme.blue : '#FFFFFF'} /></Pressable>}
        <Pressable onPress={requestClose} style={styles.headerButton} accessibilityRole="button" accessibilityLabel="Fechar"><Ionicons name="close" size={22} color="#FFFFFF" /></Pressable>
      </View>

      <View style={styles.tabs}>
        <SegmentedTabs options={SECTIONS.map(option => ({ value: option.value, label: option.value === 'catalog' && rows.length ? `${option.label} (${rows.length})` : option.label }))} selected={section} onChange={setSection} />
      </View>

      {section === 'catalog' && <FlatList
        data={filtered}
        keyExtractor={row => row.key}
        renderItem={({ item }) => <ProductRow row={item} marked={draftKeys.has(normalizeStoreText(formatProductName(item.name)))} onOpen={openRow} onToggle={toggleRow} onPhotoError={photoFailed} />}
        ListHeaderComponent={listHeader}
        ListEmptyComponent={loading
          ? <SkeletonGroup count={3}>{index => <SkeletonStoreCard key={index} />}</SkeletonGroup>
          : <View style={styles.empty}><Ionicons name="pricetags-outline" size={30} color={theme.muted} /><Text style={styles.emptyTitle}>{rows.length ? 'Nenhum produto para este filtro' : 'Nenhum produto cadastrado'}</Text><Text style={styles.emptyText}>{rows.length ? 'Limpe a busca ou troque o filtro.' : 'Escaneie uma nota fiscal ou etiqueta nesta loja e os preços aparecem aqui.'}</Text></View>}
        ListFooterComponent={prices.length >= PRICE_PAGE_LIMIT ? <Text style={styles.footnote}>Mostrando os {PRICE_PAGE_LIMIT} preços mais recentes desta loja.</Text> : undefined}
        contentContainerStyle={styles.listContent}
        ItemSeparatorComponent={Separator}
        keyboardShouldPersistTaps="handled"
        initialNumToRender={10}
        windowSize={7}
        removeClippedSubviews
      />}

      {section === 'info' && <ScrollView contentContainerStyle={styles.pane} showsVerticalScrollIndicator={false}>
        {!!heroPhoto && <Image source={{ uri: heroPhoto }} style={styles.hero} resizeMode="cover" />}
        <View style={styles.card}>
          <Pressable style={styles.statusRow} disabled={!current.weekdayText?.length} onPress={() => setShowHours(value => !value)} accessibilityRole="button" accessibilityState={{ expanded: showHours }}>
            <View style={[styles.statusChip, current.isOpenNow === true && styles.statusChipOpen]}>
              <View style={[styles.statusDot, current.isOpenNow === true && styles.statusDotOpen]} />
              <Text style={[styles.statusText, current.isOpenNow === true && styles.statusTextOpen]}>{openState}</Text>
            </View>
            {!!current.weekdayText?.length && <View style={styles.hoursToggle}><Text style={styles.hoursToggleText}>{showHours ? 'Ocultar horários' : 'Ver horários'}</Text><Ionicons name={showHours ? 'chevron-up' : 'chevron-down'} size={16} color={theme.blueText} /></View>}
          </Pressable>
          {showHours && current.weekdayText?.map(day => <Text key={day} style={styles.hours}>{day}</Text>)}
          <View style={styles.divider} />
          <View style={styles.line}><Ionicons name="location-outline" size={18} color={theme.blueText} /><Text style={styles.lineText}>{current.address || 'Endereço não informado'}</Text></View>
          {current.rating != null && current.rating > 0 && <View style={styles.line}><Ionicons name="star" size={18} color={theme.warning} /><Text style={styles.lineText}>{current.rating.toFixed(1)}{current.reviewsCount ? ` · ${current.reviewsCount} avaliações` : ''}</Text></View>}
          {!!mapUrl && <AppButton label="Ver rota no mapa" variant="secondary" icon={<Ionicons name="navigate-outline" size={18} color={theme.ink} />} onPress={() => void Linking.openURL(mapUrl)} />}
        </View>
        <View style={styles.card}>
          <View style={styles.cardTitleRow}><Ionicons name="shield-checkmark-outline" size={18} color={theme.blueText} /><Text style={styles.cardTitle}>Resumo de preços neste local</Text></View>
          <View style={styles.tiles}>
            <View style={[styles.tile, styles.tileBlue]}><Text style={styles.tileLabel}>Confirmado por nota</Text><Text style={styles.tileValue}>{stats.confirmed} <Text style={styles.tileSub}>({stats.confirmedPct}%)</Text></Text></View>
            <View style={styles.tile}><Text style={styles.tileLabel}>Valor estimado</Text><Text style={styles.tileValue}>{stats.estimated} <Text style={styles.tileSub}>({stats.total ? 100 - stats.confirmedPct : 0}%)</Text></Text></View>
          </View>
        </View>
        {(!!current.phoneNumber || !!current.website) && <View style={styles.card}>
          {!!current.phoneNumber && <Pressable style={styles.linkRow} onPress={() => void Linking.openURL(`tel:${current.phoneNumber!.replace(/[^\d+]/g, '')}`)} accessibilityRole="link" accessibilityLabel={`Ligar para ${current.phoneNumber}`}><Ionicons name="call-outline" size={18} color={theme.blueText} /><Text style={styles.linkText}>{current.phoneNumber}</Text></Pressable>}
          {!!current.website && <Pressable style={styles.linkRow} onPress={() => void Linking.openURL(current.website!)} accessibilityRole="link" accessibilityLabel="Abrir site oficial"><Ionicons name="globe-outline" size={18} color={theme.blueText} /><Text style={styles.linkText} numberOfLines={1}>Visitar site oficial</Text></Pressable>}
        </View>}
      </ScrollView>}

      {section === 'data' && <ScrollView contentContainerStyle={styles.pane} showsVerticalScrollIndicator={false}>
        {stats.total === 0
          ? <View style={styles.empty}><Ionicons name="bar-chart-outline" size={30} color={theme.muted} /><Text style={styles.emptyTitle}>Ainda sem dados suficientes</Text><Text style={styles.emptyText}>Os gráficos aparecem quando houver preços cadastrados nesta loja.</Text></View>
          : <>
            <View style={styles.tiles}>
              <View style={[styles.tile, styles.tileBlue]}><Text style={styles.tileLabel}>Média por item</Text><Text style={styles.tileValue}>{formatBRL(stats.avg)}</Text></View>
              <View style={styles.tile}><Text style={styles.tileLabel}>Menor valor</Text><Text style={styles.tileValue}>{formatBRL(stats.min)}</Text></View>
              <View style={styles.tile}><Text style={styles.tileLabel}>Maior valor</Text><Text style={styles.tileValue}>{formatBRL(stats.max)}</Text></View>
            </View>
            <View style={styles.card}>
              <View style={styles.cardTitleRow}><Ionicons name="shield-checkmark-outline" size={18} color={theme.blueText} /><Text style={styles.cardTitle}>Origem dos valores</Text></View>
              <View style={styles.bar} accessibilityLabel={`${stats.confirmedPct}% confirmado por nota`}>{stats.confirmed > 0 && <View style={[styles.barFill, { flex: stats.confirmed }]} />}{stats.estimated > 0 && <View style={[styles.barFillSoft, { flex: stats.estimated }]} />}</View>
              <View style={styles.legend}><View style={[styles.legendDot, { backgroundColor: theme.blue }]} /><Text style={styles.legendText}>Confirmado por nota: {stats.confirmed} ({stats.confirmedPct}%)</Text></View>
              <View style={styles.legend}><View style={[styles.legendDot, { backgroundColor: theme.blueLight, opacity: 0.45 }]} /><Text style={styles.legendText}>Valor estimado: {stats.estimated}</Text></View>
            </View>
            <View style={styles.card}>
              <View style={styles.cardTitleRow}><Ionicons name="bar-chart-outline" size={18} color={theme.blueText} /><Text style={styles.cardTitle}>Produtos por setor</Text></View>
              {stats.byCategory.map(entry => <View key={entry.id} style={styles.metric}>
                <View style={styles.metricHead}><CanetoIcon name={entry.id} size={18} color={theme.blueText} /><Text style={styles.metricName} numberOfLines={1}>{categoryFor(entry.id).name}</Text><Text style={styles.metricValue}>{entry.count} · média {formatBRL(entry.avg)}</Text></View>
                <View style={styles.bar}><View style={[styles.barFill, { width: `${Math.max(6, Math.round((entry.count / stats.byCategory[0].count) * 100))}%` }]} /></View>
              </View>)}
            </View>
            <View style={styles.card}>
              <View style={styles.cardTitleRow}><Ionicons name="pricetag-outline" size={18} color={theme.blueText} /><Text style={styles.cardTitle}>Faixas de valor</Text></View>
              {stats.tiers.map(tier => <View key={tier.label} style={styles.metric}>
                <View style={styles.metricHead}><Text style={styles.metricName}>{tier.label}</Text><Text style={styles.metricValue}>{tier.count} ({stats.total ? Math.round((tier.count / stats.total) * 100) : 0}%)</Text></View>
                <View style={styles.bar}><View style={[styles.barFill, { width: tier.count ? `${Math.max(6, Math.round((tier.count / Math.max(1, ...stats.tiers.map(t => t.count))) * 100))}%` : '0%' }]} /></View>
              </View>)}
            </View>
          </>}
      </ScrollView>}

      {!!message && <Text style={styles.error} accessibilityRole="alert">{message}</Text>}
      <View style={[styles.footer, { paddingBottom: footerPad }]}>
        {draft.length > 0
          ? <View style={styles.draftBar}>
            <View style={styles.draftInfo}><Text style={styles.draftCount}>{draft.length} {draft.length === 1 ? 'item marcado' : 'itens marcados'}</Text><Text style={styles.draftStore} numberOfLines={1}>{current.name}</Text></View>
            <AppButton label="Importar" icon={<Ionicons name="download-outline" size={18} color="#FFFFFF" />} onPress={startImport} style={styles.draftButton} />
          </View>
          : onSelect
            ? <AppButton label={busy ? 'Selecionando...' : 'Selecionar este local'} loading={busy} icon={<Ionicons name="checkmark" size={20} color="#FFFFFF" />} onPress={() => void runAction(() => onSelect(current))} />
            : onCreateListInStore
              ? <AppButton label="Criar lista neste local" loading={busy} icon={<Ionicons name="add" size={20} color="#FFFFFF" />} onPress={() => void runAction(async () => { await onCreateListInStore(current); onClose(); })} />
              : <AppButton label="Fechar" variant="secondary" onPress={onClose} />}
      </View>

      {!!preview && <View style={styles.overlay}>
        <Pressable style={StyleSheet.absoluteFill} onPress={() => setPreview(null)} accessibilityRole="button" accessibilityLabel="Fechar pré-visualização" />
        <View style={styles.sheet}>
          <View style={styles.previewBody}>
            <View style={styles.previewMedia}>{preview.photoUrl ? <Image source={{ uri: preview.photoUrl }} style={styles.previewPhoto} resizeMode="contain" /> : <CanetoIcon name={preview.categoryId} size={46} color={theme.blueText} />}</View>
            <Text style={styles.previewCategory}>{categoryFor(preview.categoryId).name}</Text>
            <Text style={styles.previewTitle}>{formatProductName(preview.name)}</Text>
            <Text style={styles.previewPrice}>{formatBRL(preview.price)} / {preview.unit || 'un'}</Text>
            <Text style={styles.previewSub}>{preview.origin === 'nota' ? 'Confirmado por nota fiscal' : preview.origin === 'lista' ? 'Salvo numa lista sua' : 'Valor estimado'}{preview.observedAt > 0 ? ` · ${new Date(preview.observedAt).toLocaleDateString('pt-BR')}` : ''}</Text>
            {!!preview.ean && <Text style={styles.previewEan}>EAN: {preview.ean}</Text>}
          </View>
          <View style={styles.sheetFooter}>
            <AppButton label="Adicionar à lista" icon={<Ionicons name="add-circle-outline" size={18} color="#FFFFFF" />} onPress={() => addFromPreview(preview)} />
            <AppButton label="Fechar" variant="secondary" onPress={() => setPreview(null)} />
          </View>
        </View>
      </View>}

      {importOpen && <View style={styles.overlay}>
        <Pressable style={StyleSheet.absoluteFill} onPress={() => setImportOpen(false)} accessibilityRole="button" accessibilityLabel="Fechar importação" />
        <View style={styles.sheet}>
          <View style={styles.importHeader}><Text style={styles.importTitle}>Importar {draft.length} {draft.length === 1 ? 'item' : 'itens'}</Text><Text style={styles.importSubtitle}>Escolha uma lista salva ou crie uma nova para {current.name}</Text></View>
          <ScrollView style={styles.importScroll} contentContainerStyle={styles.importBody} keyboardShouldPersistTaps="handled">
            <Text style={styles.importLabel}>Criar nova lista</Text>
            <TextInput style={styles.importInput} value={newListName} onChangeText={setNewListName} placeholder="Nome da nova lista" placeholderTextColor={theme.placeholder} maxLength={80} accessibilityLabel="Nome da nova lista" />
            <AppButton label={busy ? 'Importando...' : 'Criar nova lista e importar'} loading={busy} icon={<Ionicons name="add" size={18} color="#FFFFFF" />} onPress={() => void runImport('new')} />
            {availableLists.length > 0 && <>
              <Text style={[styles.importLabel, styles.importLabelSpaced]}>Ou importar para uma lista salva</Text>
              {availableLists.map(target => <Pressable key={target.id} style={styles.importRow} disabled={busy} onPress={() => void runImport(target.id)} accessibilityRole="button">
                <Ionicons name="list-outline" size={18} color={theme.blueText} />
                <View style={styles.importRowCopy}><Text style={styles.importRowName} numberOfLines={1}>{target.name}</Text>{target.itemCount != null && <Text style={styles.importRowCount}>{target.itemCount} {target.itemCount === 1 ? 'item' : 'itens'}</Text>}</View>
                <Ionicons name="chevron-forward" size={18} color={theme.muted} />
              </Pressable>)}
            </>}
          </ScrollView>
          <View style={styles.sheetFooter}><AppButton label="Cancelar" variant="secondary" disabled={busy} onPress={() => setImportOpen(false)} /></View>
        </View>
      </View>}

      {loading && section !== 'catalog' && <ActivityIndicator style={styles.loader} color={theme.blueLight} />}
    </ModalBubble>
    <ConfirmModal
      visible={confirmLeave}
      title="Sair sem importar os itens marcados?"
      message={`Você marcou ${draft.length} ${draft.length === 1 ? 'item' : 'itens'} em ${current.name}.`}
      confirmLabel="Sair sem importar"
      cancelLabel="Continuar aqui"
      danger
      onCancel={() => setConfirmLeave(false)}
      onConfirm={() => { setConfirmLeave(false); setDraft([]); onClose(); }}
    />
  </AppModal>;
}

const Separator = () => <View style={styles.separator} />;

const styles = createThemedStyles(theme => StyleSheet.create({
  root: { flex: 1, backgroundColor: theme.background },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: theme.layout.screenPadding, paddingVertical: 12, backgroundColor: theme.blue },
  headerThumb: { width: 44, height: 44, borderRadius: 14, borderWidth: 1, borderColor: 'rgba(255,255,255,0.35)', backgroundColor: 'rgba(255,255,255,0.15)' },
  headerThumbFallback: { alignItems: 'center', justifyContent: 'center' },
  headerCopy: { flex: 1, minWidth: 0, gap: 2 },
  title: { color: '#FFFFFF', fontFamily: theme.font.bold, fontSize: 16, lineHeight: 21 },
  subtitle: { color: 'rgba(255,255,255,0.92)', fontFamily: theme.font.semibold, fontSize: 12 },
  rating: { flexDirection: 'row', alignItems: 'center', gap: 4, height: 26, paddingHorizontal: 8, borderRadius: 13, backgroundColor: 'rgba(255,255,255,0.2)' },
  ratingText: { color: '#FFFFFF', fontFamily: theme.font.bold, fontSize: 12 },
  headerButton: { width: 44, height: 44, borderRadius: 14, borderWidth: 1, borderColor: 'rgba(255,255,255,0.3)', backgroundColor: theme.blueDark, alignItems: 'center', justifyContent: 'center' },
  headerButtonActive: { backgroundColor: '#FFFFFF', borderColor: '#FFFFFF' },
  tabs: { paddingHorizontal: theme.layout.screenPadding, paddingTop: 12, paddingBottom: 4 },
  filters: { gap: 10, paddingBottom: 12 },
  searchBox: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: theme.layout.searchHeight, paddingHorizontal: 14, borderRadius: theme.layout.searchRadius, borderWidth: 1, borderColor: theme.borderStrong, backgroundColor: theme.surfaceMuted },
  searchInput: { flex: 1, color: theme.ink, fontFamily: theme.font.semibold, fontSize: 14, paddingVertical: 8 },
  clear: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  chipRow: { flexDirection: 'row', gap: 8 },
  filterChip: { flex: 1, minHeight: 40, borderRadius: 12, borderWidth: 1, borderColor: theme.border, backgroundColor: theme.surfaceMuted, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  filterChipActive: { backgroundColor: theme.blue, borderColor: theme.blue },
  filterText: { color: theme.ink, fontFamily: theme.font.semibold, fontSize: 12 },
  filterTextActive: { color: '#FFFFFF' },
  listContent: { paddingHorizontal: theme.layout.screenPadding, paddingTop: 10, paddingBottom: 16 },
  separator: { height: 8 },
  footnote: { textAlign: 'center', color: theme.muted, fontFamily: theme.font.regular, fontSize: 12, paddingTop: 14 },
  empty: { alignItems: 'center', gap: 8, padding: 24, borderRadius: theme.layout.cardRadius, borderWidth: 1, borderColor: theme.border, backgroundColor: theme.surface },
  emptyTitle: { color: theme.ink, fontFamily: theme.font.bold, fontSize: 15, textAlign: 'center' },
  emptyText: { color: theme.muted, fontFamily: theme.font.regular, fontSize: 13, lineHeight: 19, textAlign: 'center' },
  pane: { padding: theme.layout.screenPadding, paddingTop: 12, gap: theme.layout.sectionGap },
  hero: { width: '100%', height: 160, borderRadius: theme.layout.cardRadius, backgroundColor: theme.surfaceMuted },
  card: { gap: 12, padding: theme.layout.cardPadding, borderRadius: theme.layout.cardRadius, borderWidth: 1, borderColor: theme.border, backgroundColor: theme.surface },
  cardTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  cardTitle: { flex: 1, color: theme.ink, fontFamily: theme.font.bold, fontSize: 15 },
  statusRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, minHeight: 44 },
  statusChip: { flexDirection: 'row', alignItems: 'center', gap: 7, minHeight: 32, paddingHorizontal: 12, borderRadius: 16, borderWidth: 1, borderColor: theme.border, backgroundColor: theme.surfaceMuted },
  statusChipOpen: { backgroundColor: theme.successSoft, borderColor: theme.success },
  statusDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: theme.subtle },
  statusDotOpen: { backgroundColor: theme.success },
  statusText: { color: theme.ink, fontFamily: theme.font.bold, fontSize: 13 },
  statusTextOpen: { color: theme.successText },
  hoursToggle: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  hoursToggleText: { color: theme.blueText, fontFamily: theme.font.semibold, fontSize: 13 },
  hours: { color: theme.ink, fontFamily: theme.font.regular, fontSize: 13, lineHeight: 20 },
  divider: { height: 1, backgroundColor: theme.border },
  line: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  lineText: { flex: 1, color: theme.ink, fontFamily: theme.font.semibold, fontSize: 14, lineHeight: 20 },
  linkRow: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 },
  linkText: { flex: 1, color: theme.blueText, fontFamily: theme.font.bold, fontSize: 14 },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  tile: { flexGrow: 1, flexBasis: '45%', gap: 4, padding: 12, borderRadius: 14, borderWidth: 1, borderColor: theme.border, backgroundColor: theme.surfaceMuted },
  tileBlue: { backgroundColor: theme.blueSoft, borderColor: theme.blue },
  tileLabel: { color: theme.muted, fontFamily: theme.font.semibold, fontSize: 12 },
  tileValue: { color: theme.ink, fontFamily: theme.font.bold, fontSize: 17 },
  tileSub: { color: theme.muted, fontFamily: theme.font.regular, fontSize: 13 },
  bar: { flexDirection: 'row', height: 10, borderRadius: 5, overflow: 'hidden', backgroundColor: theme.surfaceMuted },
  barFill: { height: '100%', borderRadius: 5, backgroundColor: theme.blue },
  barFillSoft: { height: '100%', backgroundColor: theme.blueLight, opacity: 0.45 },
  legend: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  legendDot: { width: 10, height: 10, borderRadius: 5 },
  legendText: { color: theme.ink, fontFamily: theme.font.semibold, fontSize: 13 },
  metric: { gap: 6 },
  metricHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  metricName: { flex: 1, color: theme.ink, fontFamily: theme.font.bold, fontSize: 13 },
  metricValue: { color: theme.muted, fontFamily: theme.font.semibold, fontSize: 12 },
  error: { color: theme.danger, fontFamily: theme.font.semibold, fontSize: 13, paddingHorizontal: theme.layout.screenPadding, paddingVertical: 8, backgroundColor: theme.dangerSoft },
  footer: { paddingHorizontal: theme.layout.screenPadding, paddingTop: 12, borderTopWidth: 1, borderTopColor: theme.border, backgroundColor: theme.surface },
  draftBar: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  draftInfo: { flex: 1, minWidth: 0 },
  draftCount: { color: theme.ink, fontFamily: theme.font.bold, fontSize: 14 },
  draftStore: { color: theme.muted, fontFamily: theme.font.regular, fontSize: 12 },
  draftButton: { paddingHorizontal: 18 },
  loader: { position: 'absolute', top: 160, alignSelf: 'center' },
  overlay: { ...StyleSheet.absoluteFill, backgroundColor: theme.dialog.backdrop, justifyContent: 'center', paddingHorizontal: theme.dialog.horizontalMargin, zIndex: 30 },
  sheet: { width: '100%', maxWidth: theme.dialog.maxWidth, maxHeight: '86%', alignSelf: 'center', overflow: 'hidden', backgroundColor: theme.surface, borderRadius: theme.radius.xxl, borderWidth: 1, borderColor: theme.border },
  sheetFooter: { gap: 8, padding: 14, borderTopWidth: 1, borderTopColor: theme.border },
  previewBody: { alignItems: 'center', gap: 6, padding: 18 },
  previewMedia: { width: 112, height: 112, borderRadius: 18, borderWidth: 1, borderColor: theme.border, backgroundColor: theme.surfaceMuted, alignItems: 'center', justifyContent: 'center', overflow: 'hidden', marginBottom: 6 },
  previewPhoto: { width: '100%', height: '100%' },
  previewCategory: { color: theme.blueText, fontFamily: theme.font.bold, fontSize: 12 },
  previewTitle: { color: theme.ink, fontFamily: theme.font.bold, fontSize: 17, lineHeight: 22, textAlign: 'center' },
  previewPrice: { color: theme.blueText, fontFamily: theme.font.bold, fontSize: 19 },
  previewSub: { color: theme.muted, fontFamily: theme.font.regular, fontSize: 12, textAlign: 'center' },
  previewEan: { color: theme.muted, fontFamily: theme.font.regular, fontSize: 12 },
  importHeader: { alignItems: 'center', gap: 3, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 10, borderBottomWidth: 1, borderBottomColor: theme.border },
  importTitle: { color: theme.ink, fontFamily: theme.font.bold, fontSize: 17, textAlign: 'center' },
  importSubtitle: { color: theme.muted, fontFamily: theme.font.regular, fontSize: 12, textAlign: 'center' },
  importScroll: { maxHeight: 340 },
  importBody: { gap: 10, padding: 14 },
  importLabel: { color: theme.ink, fontFamily: theme.font.bold, fontSize: 13 },
  importLabelSpaced: { marginTop: 8 },
  importInput: { minHeight: 48, paddingHorizontal: 12, borderRadius: 12, borderWidth: 1, borderColor: theme.borderStrong, backgroundColor: theme.background, color: theme.ink, fontFamily: theme.font.semibold, fontSize: 14 },
  importRow: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 56, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: theme.border, backgroundColor: theme.surfaceMuted },
  importRowCopy: { flex: 1, minWidth: 0 },
  importRowName: { color: theme.ink, fontFamily: theme.font.bold, fontSize: 14 },
  importRowCount: { color: theme.muted, fontFamily: theme.font.regular, fontSize: 12 },
}));

