/** Formata um valor em reais no padrão brasileiro (R$ 1.234,56). */
export function formatBRL(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  return safe.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

const PAYMENT_LABELS: Record<string, string> = {
  pix: 'Pix',
  debito: 'Débito',
  credito: 'Crédito',
  dinheiro: 'Dinheiro',
};

/** Nome da forma de pagamento com acentuação correta. */
export function paymentMethodLabel(method: string | null | undefined, fallback = 'Não informado'): string {
  if (!method) return fallback;
  return PAYMENT_LABELS[method] ?? method.charAt(0).toUpperCase() + method.slice(1);
}

/**
 * Converte o valor digitado pelo usuário ("12,50", "1.234,56", "12.50") em número.
 * Retorna null quando o campo está vazio ou não é um valor válido.
 */
export function parseMoneyInput(text: string): number | null {
  const clean = text.replace(/[^\d.,]/g, '');
  if (!/\d/.test(clean)) return null;
  let normalized: string;
  if (clean.includes(',')) {
    // Vírgula é o separador decimal; pontos são separadores de milhar.
    normalized = clean.replace(/\./g, '').replace(',', '.');
  } else if (/^\d+\.\d{1,2}$/.test(clean)) {
    // Teclado com ponto: "12.5" ou "12.50" é decimal.
    normalized = clean;
  } else {
    normalized = clean.replace(/\./g, '');
  }
  const value = Number(normalized);
  return Number.isFinite(value) && value >= 0 ? value : null;
}
