import { normalizeStoreText, type CatalogLite, type Coordinates, type Store } from './model';

const DAY_MS = 24 * 60 * 60 * 1000;
const PERISHABLE = new Set(['hortifruti', 'acougue', 'padaria', 'frios']);

/** Perecíveis valem 14 dias; o restante, 30 (mesma regra do web). */
export function isPriceOutdated(categoryId: string | undefined, timestamp?: number): boolean {
  if (!timestamp || timestamp <= 0) return true;
  return Date.now() - timestamp > (categoryId && PERISHABLE.has(categoryId) ? 14 : 30) * DAY_MS;
}

export function formatFreshnessLabel(timestamp?: number): string {
  if (!timestamp || timestamp <= 0) return 'Recente';
  const hours = Math.max(0, Date.now() - timestamp) / (60 * 60 * 1000);
  if (hours < 24) return 'Atualizado hoje';
  const days = Math.floor(hours / 24);
  if (days === 1) return 'Atualizado ontem';
  if (days < 7) return `Há ${days} dias`;
  if (days < 30) {
    const weeks = Math.max(1, Math.floor(days / 7));
    return weeks === 1 ? 'Há 1 semana' : `Há ${weeks} semanas`;
  }
  return new Date(timestamp).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
}

/** Notas fiscais vêm em CAIXA ALTA; deixa só a primeira letra maiúscula. */
export function formatProductName(raw: string): string {
  const trimmed = (raw || '').trim();
  if (trimmed && trimmed === trimmed.toUpperCase() && trimmed !== trimmed.toLowerCase()) {
    const lower = trimmed.toLowerCase();
    return lower.charAt(0).toUpperCase() + lower.slice(1);
  }
  return trimmed;
}

export const formatBRL = (value: number) => value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

export function haversineKm(a: Coordinates, lat: number, lon: number): number {
  const p = Math.PI / 180;
  const h = Math.sin((lat - a.lat) * p / 2) ** 2 + Math.cos(a.lat * p) * Math.cos(lat * p) * Math.sin((lon - a.lng) * p / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

export function formatDistance(km: number): string {
  return km < 1 ? `${Math.round(km * 1000)} m` : `${km.toFixed(1).replace('.', ',')} km`;
}

function distanceOf(store: Store): number {
  if (store.distanceKm != null) return store.distanceKm;
  const match = store.distance?.match(/([\d.,]+)\s*(km|m)\b/i);
  if (!match) return Number.POSITIVE_INFINITY;
  const value = Number(match[1].replace(',', '.'));
  return Number.isFinite(value) ? (match[2].toLowerCase() === 'km' ? value : value / 1000) : Number.POSITIVE_INFINITY;
}

/** Só a distância: a loja mais perto primeiro; sem distância conhecida, vai para o fim. */
export function compareByDistance(a: Store, b: Store): number {
  return distanceOf(a) - distanceOf(b) || a.name.localeCompare(b.name, 'pt-BR');
}

/** Proximidade (diferença > 1,5 km), depois maior catálogo, depois preço mais recente. */
export function compareStores(a: Store, b: Store): number {
  if (a.distanceKm != null && b.distanceKm != null) {
    if (Math.abs(a.distanceKm - b.distanceKm) > 1.5) return a.distanceKm - b.distanceKm;
  } else if (a.distanceKm != null) return -1;
  else if (b.distanceKm != null) return 1;
  const countDiff = (b.catalogCount ?? 0) - (a.catalogCount ?? 0);
  if (countDiff) return countDiff;
  return (b.lastUpdatedAt ?? 0) - (a.lastUpdatedAt ?? 0);
}

const STOP_WORDS = new Set(['de', 'da', 'do', 'com', 'sem', 'para', 'tipo', 'kg', 'un', 'g', 'ml', 'l']);
const words = (text: string) => normalizeStoreText(text).split(/[^a-z0-9]+/).filter(word => word.length > 1 && !STOP_WORDS.has(word));

/** Menor preço do catálogo que contém todas as palavras do item (ou o contrário). */
export function matchListItem(itemName: string, catalog: CatalogLite[]): CatalogLite | undefined {
  const wanted = words(itemName);
  if (!wanted.length) return undefined;
  let best: CatalogLite | undefined;
  for (const entry of catalog) {
    const have = new Set(words(entry.name));
    const hit = wanted.every(word => have.has(word)) || (have.size > 0 && [...have].every(word => wanted.includes(word)));
    if (hit && (!best || entry.price < best.price)) best = entry;
  }
  return best;
}

export function compareWithList(items: { name: string; quantity: number }[], catalog: CatalogLite[]) {
  let matched = 0;
  let estimated = 0;
  for (const item of items) {
    const hit = matchListItem(item.name, catalog);
    if (hit && hit.price > 0) { matched += 1; estimated += hit.price * (item.quantity || 1); }
  }
  return { matched, total: items.length, estimated };
}

/** Menor preço do produto buscado dentro do catálogo de uma loja. */
export function bestProductMatch(query: string, catalog: CatalogLite[]): CatalogLite | undefined {
  const needle = normalizeStoreText(query);
  if (needle.length < 2) return undefined;
  return catalog.filter(entry => normalizeStoreText(entry.name).includes(needle)).sort((a, b) => a.price - b.price)[0];
}

export type CatalogStats = {
  total: number; confirmed: number; estimated: number; confirmedPct: number;
  avg: number; min: number; max: number; lastUpdated: number;
  byCategory: { id: string; count: number; avg: number }[];
  tiers: { label: string; count: number }[];
};

export function buildCatalogStats(items: { price: number; confirmed: boolean; categoryId: string; observedAt: number }[]): CatalogStats {
  const total = items.length;
  const confirmed = items.filter(item => item.confirmed).length;
  const prices = items.map(item => item.price).filter(price => price > 0);
  const groups = new Map<string, { count: number; sum: number }>();
  for (const item of items) {
    const group = groups.get(item.categoryId || 'mercearia') ?? { count: 0, sum: 0 };
    group.count += 1; group.sum += item.price;
    groups.set(item.categoryId || 'mercearia', group);
  }
  return {
    total, confirmed, estimated: total - confirmed,
    confirmedPct: total ? Math.round((confirmed / total) * 100) : 0,
    avg: prices.length ? prices.reduce((sum, price) => sum + price, 0) / prices.length : 0,
    min: prices.length ? Math.min(...prices) : 0,
    max: prices.length ? Math.max(...prices) : 0,
    lastUpdated: items.reduce((max, item) => Math.max(max, item.observedAt || 0), 0),
    byCategory: [...groups.entries()].map(([id, group]) => ({ id, count: group.count, avg: group.sum / group.count })).sort((a, b) => b.count - a.count),
    tiers: [
      { label: 'Até R$ 10', count: prices.filter(price => price <= 10).length },
      { label: 'R$ 10 a R$ 25', count: prices.filter(price => price > 10 && price <= 25).length },
      { label: 'R$ 25 a R$ 50', count: prices.filter(price => price > 25 && price <= 50).length },
      { label: 'Acima de R$ 50', count: prices.filter(price => price > 50).length },
    ],
  };
}
