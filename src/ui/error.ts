import * as Crypto from 'expo-crypto';

// Mensagens técnicas (rede, Supabase, JSON) trocadas por texto claro em português.
const FRIENDLY: [RegExp, string][] = [
  [/network request failed|failed to fetch|network ?error|ENOTFOUND|ECONN/i, 'Sem conexão com a internet. Confira sua rede e tente de novo.'],
  [/aborted|aborterror|timed out|timeout/i, 'A conexão demorou demais. Tente de novo em instantes.'],
  [/json parse|unexpected token|unexpected end of json|is not valid json/i, 'O servidor respondeu de um jeito inesperado. Tente de novo em instantes.'],
  [/invalid login credentials/i, 'E-mail ou senha incorretos.'],
  [/email not confirmed/i, 'Confirme seu e-mail pelo link que enviamos antes de entrar.'],
  [/user already registered|already been registered/i, 'Já existe uma conta com este e-mail. Tente entrar.'],
  [/password should be at least|weak password/i, 'A senha precisa ter pelo menos 6 caracteres.'],
  [/jwt expired|invalid jwt|refresh token|session (missing|expired|not found)|auth session/i, 'Sua sessão expirou. Entre de novo na sua conta.'],
  [/row-level security|permission denied|not authorized|unauthorized|forbidden|(status|code|http)\s*40[13]\b/i, 'Você não tem permissão para fazer isso.'],
  [/duplicate key|already exists|unique constraint/i, 'Isso já existe. Confira e tente de novo.'],
  [/rate limit|too many requests|(status|code|http)\s*429\b/i, 'Muitas tentativas seguidas. Espere um pouco e tente de novo.'],
  [/(status|code|http)\s*5\d\d\b|internal server error|bad gateway|service unavailable/i, 'O serviço está instável agora. Tente de novo em instantes.'],
];

const GENERIC = 'Algo deu errado. Tente de novo em instantes.';

function friendly(message: string): string {
  const text = message.trim();
  if (!text) return GENERIC;
  for (const [pattern, replacement] of FRIENDLY) if (pattern.test(text)) return replacement;
  // Objetos crus ou mensagens em inglês de bibliotecas não devem aparecer para o usuário.
  if (/^[[{]/.test(text) || text === '[object Object]' || /^(TypeError|Error|SyntaxError|ReferenceError)\b/.test(text)) return GENERIC;
  return text;
}

export function getErrorMessage(error: unknown): string {
  if (!error) return GENERIC;
  if (typeof error === 'string') return friendly(error);
  if (error instanceof Error) return friendly(error.message);
  if (typeof error === 'object') {
    const err = error as Record<string, unknown>;
    if (typeof err.message === 'string' && err.message) return friendly(err.message);
    if (typeof err.error_description === 'string' && err.error_description) return friendly(err.error_description);
    if (typeof err.details === 'string' && err.details) return friendly(err.details);
    if (typeof err.error === 'string' && err.error) return friendly(err.error);
  }
  return GENERIC;
}

export function generateUUID(): string {
  try {
    if (typeof Crypto.randomUUID === 'function') {
      const id = Crypto.randomUUID();
      if (id && typeof id === 'string') return id;
    }
  } catch {
    // fallback to Math.random implementation
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}
