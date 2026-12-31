import { supabase } from '../../supabase';
import { patchLists, type List } from '../../data';
import { CANETO_API } from '../../core/api';
import { currentSyncUserId, syncWrite } from '../../core/sync/outbox';
import { readListCache } from '../../core/sync/listCache';
import { categoryLabel, normalizeStoreText, type CatalogLite, type Coordinates, type Store, type StoreCategory, type StorePrice } from './model';
import { compareStores, formatDistance } from './analytics';

const API_ORIGIN = CANETO_API;
/** Quantas linhas recentes de preço varrer para montar o catálogo (antes: 200). */
const PRICE_SCAN_LIMIT = 1500;
/** Quantos preços carregar ao abrir uma loja (antes: 60). */
export const PRICE_PAGE_LIMIT = 300;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type PlaceResponse = { stores?: unknown[]; store?: unknown; error?: string };
type CommunityRow = { id: string; name: string; category: string; latitude: number; longitude: number };

function categoryOf(value: unknown): StoreCategory {
  const valid: StoreCategory[] = ['supermarket', 'wholesale', 'bakery', 'pharmacy', 'butcher', 'produce', 'beverages', 'petshop', 'convenience', 'other'];
  return typeof value === 'string' && valid.includes(value as StoreCategory) ? value as StoreCategory : 'other';
}

function absolutePhoto(value: unknown): string | undefined {
  if (typeof value !== 'string' || !value) return undefined;
  if (value.startsWith('/api/places/photo?')) return `${API_ORIGIN}${value}`;
  return value.startsWith('https://') ? value : undefined;
}

function parsePlace(value: unknown): Store | null {
  if (!value || typeof value !== 'object') return null;
  const row = value as Record<string, unknown>;
  if (typeof row.id !== 'string' || typeof row.name !== 'string' || !row.name.trim()) return null;
  const category = categoryOf(row.category);
  const photos = Array.isArray(row.photos) ? row.photos.map(absolutePhoto).filter((photo): photo is string => !!photo) : [];
  const rating = typeof row.rating === 'number' && row.rating >= 0 && row.rating <= 5 ? row.rating : undefined;
  return {
    id: row.id, placeId: typeof row.placeId === 'string' ? row.placeId : row.id,
    name: row.name, category, categoryLabel: typeof row.categoryLabel === 'string' ? row.categoryLabel : categoryLabel(category),
    address: typeof row.address === 'string' ? row.address : '', distance: typeof row.distance === 'string' ? row.distance : undefined,
    rating, reviewsCount: typeof row.reviewsCount === 'number' ? row.reviewsCount : undefined,
    openStatus: typeof row.openStatus === 'string' ? row.openStatus : undefined,
    isOpenNow: typeof row.isOpenNow === 'boolean' ? row.isOpenNow : undefined,
    thumbnailUrl: absolutePhoto(row.thumbnailUrl) ?? photos[0], photos,
    lat: typeof row.lat === 'number' ? row.lat : undefined, lon: typeof row.lon === 'number' ? row.lon : undefined,
    phoneNumber: typeof row.phoneNumber === 'string' ? row.phoneNumber : undefined,
    website: typeof row.website === 'string' ? row.website : undefined,
    googleMapsUrl: typeof row.googleMapsUrl === 'string' ? row.googleMapsUrl : undefined,
    weekdayText: Array.isArray(row.weekdayText) ? row.weekdayText.filter((v): v is string => typeof v === 'string') : undefined,
    source: 'google',
  };
}

async function getJson(url: string): Promise<PlaceResponse> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);
  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) throw new Error('A busca de locais está indisponível. Tente novamente.');
    return await response.json() as PlaceResponse;
  } finally { clearTimeout(timeout); }
}

function communityStore(row: CommunityRow, coords?: Coordinates): Store {
  const category = categoryOf(row.category);
  const distanceKm = coords ? haversine(coords.lat, coords.lng, row.latitude, row.longitude) : null;
  return { id: `community-${row.id}`, name: row.name, category, categoryLabel: categoryLabel(category), address: '',
    distance: distanceKm === null ? undefined : distanceKm < 1 ? `${Math.round(distanceKm * 1000)} m` : `${distanceKm.toFixed(1)} km`,
    lat: row.latitude, lon: row.longitude, source: 'community' };
}

function haversine(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const p = Math.PI / 180;
  const a = Math.sin((lat2 - lat1) * p / 2) ** 2 + Math.cos(lat1 * p) * Math.cos(lat2 * p) * Math.sin((lon2 - lon1) * p / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/**
 * Lojas por perto para vincular à lista: supermercados e atacadistas juntos, sem repetir.
 * A busca padrão do servidor é por "supermercado" e deixava atacadistas (como o Atacadão) de fora.
 */
export async function searchNearbyStores(coords: Coordinates): Promise<Store[]> {
  const results = await Promise.allSettled([searchStores('', 'all', coords), searchStores('', 'wholesale', coords)]);
  const ok = results.filter((result): result is PromiseFulfilledResult<Store[]> => result.status === 'fulfilled');
  if (!ok.length) throw (results[0] as PromiseRejectedResult).reason;
  return [...new Map(ok.flatMap(result => result.value).map(store => [store.id, store])).values()];
}

export async function searchStores(query = '', category: StoreCategory = 'all', coords?: Coordinates, catalogOnly = false): Promise<Store[]> {
  const q = query.trim().slice(0, 160);
  const params = new URLSearchParams();
  if (q) {
    params.set('q', q);
  } else if (category !== 'all') {
    params.set('category', category);
  } else if (!coords) {
    params.set('q', 'supermercado');
  }
  if (coords) {
    params.set('lat', String(coords.lat));
    params.set('lng', String(coords.lng));
  }

  let communityQuery = supabase.from('store_submissions')
    .select('id,name,category,latitude,longitude')
    .eq('status', 'approved');
  if (q) communityQuery = communityQuery.ilike('name', `%${q.replace(/[%_]/g, '')}%`);
  else if (category !== 'all') communityQuery = communityQuery.eq('category', category);

  const [places, community] = await Promise.allSettled([
    getJson(`${API_ORIGIN}/api/places?${params}`),
    communityQuery.order('created_at', { ascending: false }).limit(80),
  ]);
  const remote = places.status === 'fulfilled' && Array.isArray(places.value.stores)
    ? places.value.stores.map(parsePlace).filter((store): store is Store => !!store) : [];
  const rows = community.status === 'fulfilled' && !community.value.error ? (community.value.data ?? []) as CommunityRow[] : [];
  const submitted = rows.map(row => communityStore(row, coords));
  if (places.status === 'rejected' && (community.status === 'rejected' || community.value.error)) {
    throw new Error('Não foi possível carregar os locais. Verifique a conexão e tente novamente.');
  }
  const filteredRemote = category === 'all' ? remote : remote.filter(store => store.category === category);
  const filteredSubmitted = submitted.filter(store => {
    if (q) {
      const value = normalizeStoreText(`${store.name} ${store.address} ${store.categoryLabel}`);
      return value.includes(normalizeStoreText(q));
    }
    return category === 'all' || store.category === category;
  });
  const matches = [...new Map([...filteredRemote, ...filteredSubmitted].map(store => [store.id, store])).values()];
  if (!catalogOnly) return matches;

  // Preços recentes: com busca, filtra no servidor por loja OU produto, para a loja
  // com preço antigo não sumir quando há muitas lojas no catálogo.
  let priceQuery = supabase.from('store_prices')
    .select('store_id,store_name,product_name,canonical_name,category_id,price,unit,price_type,observed_at,ean')
    .order('observed_at', { ascending: false })
    .limit(PRICE_SCAN_LIMIT);
  const safe = q.replace(/[%_,()*\\]/g, ' ').replace(/\s+/g, ' ').trim();
  if (safe) priceQuery = priceQuery.or(`store_name.ilike.%${safe}%,product_name.ilike.%${safe}%,canonical_name.ilike.%${safe}%`);
  const { data: priced, error: priceError } = await priceQuery;
  if (priceError) throw priceError;

  type PricedRow = { store_id?: string | null; store_name?: string | null; product_name?: string | null; canonical_name?: string | null; category_id?: string | null; price?: number | string | null; unit?: string | null; price_type?: string | null; observed_at?: number | string | null; ean?: string | null };
  const grouped = new Map<string, { name: string; catalog: Map<string, CatalogLite> }>();
  for (const row of (priced ?? []) as PricedRow[]) {
    const sid = row.store_id?.trim();
    const sname = row.store_name?.trim();
    const price = Number(row.price);
    const productName = row.product_name?.trim();
    if (!sid || !sname || !productName || !(price > 0)) continue;
    const group = grouped.get(sid) ?? { name: sname, catalog: new Map<string, CatalogLite>() };
    const key = row.ean?.trim() || row.canonical_name?.trim() || normalizeStoreText(productName);
    if (!group.catalog.has(key)) {
      group.catalog.set(key, {
        key, name: productName, price, unit: row.unit || 'un', categoryId: row.category_id || 'mercearia',
        confirmed: row.price_type === 'confirmed', observedAt: Number(row.observed_at) || 0, ean: row.ean ?? null,
      });
    }
    grouped.set(sid, group);
  }

  const matchById = new Map<string, Store>();
  for (const store of matches) {
    matchById.set(store.id, store);
    matchById.set(store.id.replace(/^community-/, ''), store);
  }
  const result = new Map<string, Store>();
  for (const [sid, group] of grouped) {
    const catalog = [...group.catalog.values()].slice(0, 300);
    const stats = {
      catalog,
      catalogCount: catalog.length,
      confirmedCount: catalog.filter(entry => entry.confirmed).length,
      lastUpdatedAt: catalog.reduce((max, entry) => Math.max(max, entry.observedAt), 0),
    };
    const existing = matchById.get(sid);
    if (existing) { result.set(existing.id, { ...existing, ...stats }); continue; }
    const isCommunityUuid = UUID.test(sid);
    if (q || category === 'all' || !isCommunityUuid) {
      result.set(sid, {
        id: sid, placeId: isCommunityUuid ? undefined : sid, name: group.name,
        category: 'other', categoryLabel: 'Loja', address: '', source: isCommunityUuid ? 'community' : 'google', ...stats,
      });
    }
  }

  const rows2 = [...result.values()].map(store => {
    if (!coords || store.lat == null || store.lon == null) return store;
    const distanceKm = haversine(coords.lat, coords.lng, store.lat, store.lon);
    return { ...store, distanceKm, distance: store.distance ?? formatDistance(distanceKm) };
  });
  return rows2.sort(compareStores);
}

export async function loadStoreDetails(store: Store): Promise<Store> {
  if (store.source !== 'google' || !store.placeId) return store;
  const data = await getJson(`${API_ORIGIN}/api/places?placeId=${encodeURIComponent(store.placeId)}`);
  return parsePlace(data.store) ?? store;
}

export async function loadStorePrices(storeId: string): Promise<StorePrice[]> {
  const { data, error } = await supabase.from('store_prices')
    .select('id,ean,product_name,canonical_name,category_id,price,unit,price_type,observed_at,updated_at')
    .in('store_id', [...new Set([storeId, storeId.replace(/^community-/, '')])])
    .order('observed_at', { ascending: false }).limit(PRICE_PAGE_LIMIT);
  if (error) throw error;
  return (data ?? []).map(row => ({ ...row, price: Number(row.price) })) as StorePrice[];
}

export async function linkStoreToList(listId: string, store: Store | null): Promise<void> {
  const now = Date.now();
  const payload = {
    store_id: store?.id ?? null, store_name: store?.name ?? null, store_address: store?.address || null, updated_at: now,
  };
  const userId = currentSyncUserId();
  const cached = userId ? readListCache<List>(userId)?.find(list => list.id === listId) : undefined;
  const isOwner = !cached || cached.user_id === userId;
  if (!isOwner) {
    // Só o dono pode alterar a linha da lista (RLS). Membro editor usa a RPC
    // set_list_store, que confere o acesso de edição no servidor.
    const { data, error } = await supabase.rpc('set_list_store', {
      p_list_id: listId, p_store_id: payload.store_id ?? '', p_store_name: payload.store_name ?? '', p_store_address: payload.store_address ?? '',
    });
    if (error) {
      if (/set_list_store|PGRST202|function/i.test(`${error.code ?? ''} ${error.message ?? ''}`)) {
        throw new Error('Só o dono da lista pode vincular o local por enquanto. Peça para quem criou a lista vincular.');
      }
      throw new Error(error.message);
    }
    if (data !== true) throw new Error('Você não tem permissão para alterar o local desta lista.');
  }
  patchLists(lists => lists.map(list => list.id === listId ? {
    ...list, ...payload, updated_at: now,
    domain: list.domain ? { ...list.domain, storeId: store?.id, storeName: store?.name, storeAddress: store?.address, updatedAt: now } : list.domain,
  } : list));
  if (isOwner) await syncWrite({ table: 'lists', action: 'update', entityId: listId, match: { id: listId }, payload });
}
