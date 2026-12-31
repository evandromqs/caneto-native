// Miniatura da foto do produto, gravada como data URI JPEG (igual ao web app),
// para aparecer em qualquer aparelho e não depender do cache temporário da câmera.

const MAX_SIDE = 512;
const QUALITY = 0.7;
// Sem o redimensionamento, só aceitamos o base64 original se ele for pequeno.
const MAX_FALLBACK_BASE64 = 350_000;

type Source = { uri?: string | null; base64?: string | null; width?: number; height?: number };

function targetSize(width?: number, height?: number): { width?: number; height?: number } {
  if (!width || !height) return { width: MAX_SIDE };
  if (Math.max(width, height) <= MAX_SIDE) return { width };
  return width >= height ? { width: MAX_SIDE } : { height: MAX_SIDE };
}

/** Gera a miniatura (máx. 512 px) da foto tirada ou escolhida. Vazio = não foi possível. */
export async function makeProductThumbnail(source: Source): Promise<string> {
  if (source.uri) {
    try {
      // Import tardio: um app antigo sem o módulo nativo não quebra, só cai no plano B.
      const { ImageManipulator, SaveFormat } = await import('expo-image-manipulator');
      const context = ImageManipulator.manipulate(source.uri);
      context.resize(targetSize(source.width, source.height));
      const image = await context.renderAsync();
      const result = await image.saveAsync({ format: SaveFormat.JPEG, compress: QUALITY, base64: true });
      if (result.base64) return `data:image/jpeg;base64,${result.base64}`;
    } catch { /* plano B abaixo */ }
  }
  if (source.base64 && source.base64.length <= MAX_FALLBACK_BASE64) return `data:image/jpeg;base64,${source.base64}`;
  return '';
}
