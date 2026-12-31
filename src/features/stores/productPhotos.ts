import { lookupProductByBarcode } from '../products/barcode';
import { searchProductSuggestions } from '../products/search';
import { normalizeStoreText } from './model';

const CACHE_KEY = 'caneto.products.photos.v1';
const MAX_ENTRIES = 200;

type PhotoSource = { ean?: string | null; name: string; canonicalName?: string };

export const productPhotoKey = (product: PhotoSource) =>
  (product.ean && /^\d{8,14}$/.test(product.ean.trim()) ? `ean:${product.ean.trim()}` : `name:${product.canonicalName || normalizeStoreText(product.name)}`);

export function readCachedProductPhotos(): Record<string, string> {
  try {
    if (typeof localStorage === 'undefined') return {};
    const raw = localStorage.getItem(CACHE_KEY);
    const parsed = raw ? (JSON.parse(raw) as Record<string, string>) : {};
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function writeCachedProductPhotos(photos: Record<string, string>) {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(CACHE_KEY, JSON.stringify(Object.fromEntries(Object.entries(photos).slice(-MAX_ENTRIES))));
  } catch { /* cache é opcional */ }
}

/** Foto do produto pelo EAN (Open Food Facts) ou, se não houver, pela busca por nome. Vazio = sem foto. */
export async function resolveProductPhoto(product: PhotoSource): Promise<string> {
  const ean = product.ean?.trim();
  if (ean && /^\d{8,14}$/.test(ean)) {
    try {
      const found = await lookupProductByBarcode(ean);
      if (found?.image) return found.image;
    } catch { /* tenta pelo nome */ }
  }
  try {
    const suggestions = await searchProductSuggestions(product.name);
    const match = suggestions.find(item => item.image && item.image.startsWith('http'));
    if (match?.image) return match.image;
  } catch { /* sem foto */ }
  return '';
}
