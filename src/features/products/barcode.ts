import { CANETO_API } from '../../core/api';
import { suggestCategory } from '../../core/categories';

export type BarcodeProduct = {
  name: string;
  brand?: string;
  ean: string;
  categoryId: string;
  image?: string;
  quantity?: string;
};

// A Open Food Facts pede um User-Agent que identifique o app.
const OFF_USER_AGENT = 'CanetoApp-Android/1.0 (https://caneto.online)';
const OFF_FIELDS = 'code,product_name,product_name_pt,brands,quantity,image_front_small_url,image_small_url,image_url';
const TIMEOUT_MS = 8000;

/** Mantém só os dígitos de um código lido pela câmera ou digitado. */
export const cleanBarcode = (raw: string) => raw.replace(/\D/g, '');

export const isProductBarcode = (code: string) => /^\d{8,14}$/.test(code);

/**
 * Variações do mesmo código: o leitor do Android entrega UPC-A com 12 dígitos,
 * mas a Open Food Facts guarda o produto com 13 (zero à esquerda), e vice-versa.
 */
export function barcodeVariants(code: string): string[] {
  const variants = [code];
  if (code.length === 12) variants.push(`0${code}`);
  if (code.length === 13 && code.startsWith('0')) variants.push(code.slice(1));
  if (code.length === 14 && code.startsWith('0')) variants.push(code.slice(1));
  return variants;
}

async function fetchJson(url: string, headers: Record<string, string> = {}): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(url, { headers: { Accept: 'application/json', ...headers }, signal: controller.signal });
    if (!response.ok) return null;
    return await response.json();
  } finally {
    clearTimeout(timer);
  }
}

type OffProduct = {
  code?: string;
  product_name?: string;
  product_name_pt?: string;
  brands?: string | string[];
  quantity?: string;
  image_front_small_url?: string;
  image_small_url?: string;
  image_url?: string;
};

function fromOpenFoodFacts(product: OffProduct, code: string): BarcodeProduct | null {
  const rawName = (product.product_name_pt || product.product_name || '').trim();
  const brandRaw = Array.isArray(product.brands) ? product.brands.join(', ') : product.brands;
  const brand = brandRaw?.split(',')[0]?.trim() || undefined;
  if (!rawName && !brand) return null;
  const name = rawName
    ? brand && !rawName.toLowerCase().includes(brand.toLowerCase()) ? `${rawName} (${brand})` : rawName
    : `Produto ${brand}`;
  const image = [product.image_front_small_url, product.image_small_url, product.image_url].find(url => !!url && url.startsWith('http'));
  return { name, brand, ean: product.code || code, categoryId: suggestCategory(name), image, quantity: product.quantity || undefined };
}

/** Consulta direta na Open Food Facts, do próprio celular. */
async function lookupOpenFoodFacts(code: string): Promise<BarcodeProduct | null> {
  for (const variant of barcodeVariants(code)) {
    try {
      const body = await fetchJson(
        `https://world.openfoodfacts.org/api/v2/product/${variant}.json?fields=${OFF_FIELDS}`,
        { 'User-Agent': OFF_USER_AGENT },
      ) as { status?: number; product?: OffProduct } | null;
      if (body?.status === 1 && body.product) {
        const product = fromOpenFoodFacts(body.product, code);
        if (product) return { ...product, ean: code };
      }
    } catch { /* tenta a próxima variação */ }
  }
  return null;
}

/** Rota do Caneto (mesma base do web app), usada quando a Open Food Facts não responde. */
async function lookupCanetoApi(code: string): Promise<BarcodeProduct | null> {
  try {
    const body = await fetchJson(`${CANETO_API}/api/products/scan?ean=${encodeURIComponent(code)}`) as
      { found?: boolean; product?: { name?: string; brand?: string; ean?: string; categoryId?: string; image?: string; quantity?: string } } | null;
    const product = body?.product;
    if (!body?.found || !product?.name?.trim()) return null;
    return {
      name: product.name.trim(),
      brand: product.brand || undefined,
      ean: code,
      categoryId: product.categoryId || suggestCategory(product.name),
      image: product.image && product.image.startsWith('http') ? product.image : undefined,
      quantity: product.quantity || undefined,
    };
  } catch {
    return null;
  }
}

/** Dados do produto pelo código de barras (EAN/UPC). Null = não encontrado em nenhuma base. */
export async function lookupProductByBarcode(raw: string): Promise<BarcodeProduct | null> {
  const code = cleanBarcode(raw);
  if (!isProductBarcode(code)) return null;
  return (await lookupOpenFoodFacts(code)) ?? (await lookupCanetoApi(code));
}
