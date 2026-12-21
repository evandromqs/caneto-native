/**
 * Baixa a página pública da nota (NFC-e) direto do celular.
 * A SEFAZ bloqueia o servidor (firewall recusa IP de datacenter e clientes Node),
 * mas aceita o aparelho do usuário. O HTML é enviado depois ao backend para leitura.
 */
const MAX_BYTES = 2 * 1024 * 1024;

function isAllowedSefazUrl(value: string): boolean {
  try {
    const url = new URL(value);
    const host = url.hostname.toLowerCase();
    return url.protocol === 'https:' && host.endsWith('.gov.br')
      && (host.includes('sefaz') || host.includes('sefa.') || host.includes('fazenda'))
      && !url.username && !url.password;
  } catch {
    return false;
  }
}

export async function fetchNfceHtmlOnDevice(url: string | undefined): Promise<string | null> {
  if (!url || !isAllowedSefazUrl(url)) return null;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    const response = await fetch(url, {
      method: 'GET',
      headers: {
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'pt-BR,pt;q=0.9',
      },
      signal: controller.signal,
    }).finally(() => clearTimeout(timer));
    // Redirecionamentos são seguidos pelo aparelho; confere que ainda estamos na SEFAZ.
    if (!response.ok || (response.url && !isAllowedSefazUrl(response.url))) return null;
    const html = await response.text();
    if (!html || html.length > MAX_BYTES) return null;
    if (/request rejected|the requested url was rejected/i.test(html.slice(0, 2000))) return null;
    return html;
  } catch {
    return null;
  }
}
