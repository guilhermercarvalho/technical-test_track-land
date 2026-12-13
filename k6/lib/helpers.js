// Utilitários compartilhados dos cenários k6.
// Os IDs de demonstração devem coincidir com o seed do ms-estoque
// (apps/ms-estoque/src/estoque/estoque.seeder.ts).
import { sleep } from 'k6';

export const DEMO_CLIENTE_ID = '11111111-1111-4111-8111-111111111111';
export const DEMO_VEICULO_ID = '22222222-2222-4222-8222-222222222222';
export const PERFIL_FROTA_LEVE = '33333333-3333-4333-8333-333333333333';
export const PERFIL_FROTA_PESADA = '44444444-4444-4444-8444-444444444444';

const tokenCache = new Map();

export function login(http, baseUrl, username, password) {
  const user = username || __ENV.ADMIN_USER || 'dev';
  const pass = password || __ENV.ADMIN_PASS || 'dev-pass';
  const cacheKey = `${baseUrl}:${user}`;
  if (tokenCache.has(cacheKey)) return tokenCache.get(cacheKey);

  const res = http.post(
    `${baseUrl}/v1/auth/login`,
    JSON.stringify({ username: user, password: pass }),
    { headers: { 'Content-Type': 'application/json' } },
  );
  if (res.status !== 201 && res.status !== 200) {
    throw new Error(`login de '${user}' falhou (${res.status}): ${res.body}`);
  }
  const token = res.json().accessToken;
  tokenCache.set(cacheKey, token);
  return token;
}

/** Usuários cliente semeados pelo ms-ordem-servico (bucket próprio de rate limit). */
export function clienteLogin(http, baseUrl, cliente = 'cliente1') {
  return login(http, baseUrl, cliente, __ENV.DEMO_PASSWORD || 'dev-pass');
}

export function authHeaders(token) {
  return {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
  };
}

export function novaOrdemPayload(perfilMonitoramentoId = PERFIL_FROTA_LEVE) {
  return JSON.stringify({
    clienteId: DEMO_CLIENTE_ID,
    veiculoId: DEMO_VEICULO_ID,
    perfilMonitoramentoId,
  });
}

export function criarOrdem(http, baseUrl, token, perfil) {
  return http.post(`${baseUrl}/v1/ordens`, novaOrdemPayload(perfil), {
    headers: authHeaders(token),
  });
}

export function getOrdem(http, baseUrl, token, id) {
  return http.get(`${baseUrl}/v1/ordens/${id}`, {
    headers: authHeaders(token),
  });
}

/**
 * Polling curto até a OS atingir um dos status esperados.
 * Retorna { ok, status, body } — `ok=false` em timeout.
 */
export function waitForOsStatus(
  http,
  baseUrl,
  token,
  id,
  statuses,
  timeoutMs = 15000,
) {
  const deadline = Date.now() + timeoutMs;
  let lastStatus = 'desconhecido';
  let lastBody = '';
  while (Date.now() < deadline) {
    const res = getOrdem(http, baseUrl, token, id);
    if (res.status === 200) {
      const body = res.json();
      lastStatus = body.status;
      lastBody = body;
      if (statuses.includes(body.status)) {
        return { ok: true, status: body.status, body };
      }
    }
    sleep(0.5);
  }
  return { ok: false, status: lastStatus, body: lastBody };
}
