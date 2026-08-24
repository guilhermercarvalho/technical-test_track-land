// Spec 6 §6.1 — helpers compartilhados dos cenários k6
import http from 'k6/http';
import { check, sleep } from 'k6';
import { Rate } from 'k6/metrics';

export const errorRate = new Rate('errors');

export const BASE_OS = __ENV.OS_BASE_URL || __ENV.BASE_OS_URL || 'http://localhost:3000';
export const BASE_ESTOQUE = __ENV.ESTOQUE_BASE_URL || __ENV.BASE_ESTOQUE_URL || 'http://localhost:3001';

// Constantes compartilhadas (Spec 6 §6.2)
export const PERFIL_FROTA_LEVE = __ENV.PERFIL_FROTA_LEVE || '33d5ca9c-4ddc-427a-b796-4e52f04abbd7';
export const PERFIL_FROTA_PESADA = __ENV.PERFIL_FROTA_PESADA || '21f03b20-63ad-4364-89af-7692aa013527';

export function generateValidUUID() {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

export function gerarNumeroSerie(prefixo) {
  let serie = `${prefixo}${Date.now()}${Math.floor(Math.random() * 1000)}`;
  if (serie.length > 20) serie = serie.slice(0, 20);
  if (serie.length < 10) serie = serie.padEnd(10, '0');
  return serie;
}

export function authHeaders(token) {
  return { headers: { Authorization: `Bearer ${token}` } };
}

export function jsonHeaders(token) {
  return { headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` } };
}

/** K7: pré-checagem acionável antes de gastar minutos de cenário */
export function precheckHealth() {
  const alvos = [
    ['ms-ordem-servico', `${BASE_OS}/health/ready`],
    ['ms-estoque', `${BASE_ESTOQUE}/health/ready`],
  ];
  for (const [nome, url] of alvos) {
    const res = http.get(url);
    if (res.status !== 200) {
      throw new Error(
        `[setup] ${nome} indisponível em ${url} (status ${res.status}). ` +
          `Suba a stack antes: npm run stack:up`,
      );
    }
  }
}

export function login(baseUrl, username, password) {
  const res = http.post(
    `${baseUrl}/auth/login`,
    JSON.stringify({ username, password }),
    { headers: { 'Content-Type': 'application/json' } },
  );
  const ok = check(res, { [`login ${username} 200`]: (r) => r.status === 200 });
  if (!ok) {
    console.error(`[login] falhou para ${username}: ${res.status} ${res.body}`);
    errorRate.add(1);
    return null;
  }
  let body = null;
  try {
    body = res.json();
  } catch (e) {
    console.error(`[login] corpo não-JSON (status ${res.status}): ${JSON.stringify(res.body)}`);
    errorRate.add(1);
    return null;
  }
  const token = body && (body.access_token || body.accessToken);
  if (!token) {
    console.error(`[login] resposta sem token: ${res.body}`);
    errorRate.add(1);
    return null;
  }
  return token;
}

export function criarDispositivo(adminToken, tipo, numeroSerie) {
  const res = http.post(
    `${BASE_ESTOQUE}/dispositivos`,
    JSON.stringify({ tipo, numeroSerie }),
    jsonHeaders(adminToken),
  );
  const ok = check(res, { [`criar dispositivo ${tipo} ${numeroSerie} 201`]: (r) => r.status === 201 });
  if (!ok) {
    console.error(`[criarDispositivo] ${res.status} ${res.body}`);
    errorRate.add(1);
    return null;
  }
  return res.json();
}

/** K3: agora existe DELETE /dispositivos/:id (admin, 204) */
export function deletarDispositivo(adminToken, dispositivoId) {
  const res = http.del(`${BASE_ESTOQUE}/dispositivos/${dispositivoId}`, null, authHeaders(adminToken));
  if (res.status === 404 || res.status === 409) return true; // já removido / bloqueado RESERVADO
  const ok = check(res, { [`deletar dispositivo ${dispositivoId} 204`]: (r) => r.status === 204 });
  if (!ok) errorRate.add(1);
  return ok;
}

export function criarOS(tokenCliente, veiculoId, perfilMonitoramentoId) {
  const res = http.post(
    `${BASE_OS}/ordens-servico`,
    JSON.stringify({ veiculoId, perfilMonitoramentoId }),
    jsonHeaders(tokenCliente),
  );
  const ok = check(res, { ['criar OS 201']: (r) => r.status === 201 });
  if (!ok) {
    console.error(`[criarOS] ${res.status} ${res.body}`);
    errorRate.add(1);
    return null;
  }
  return res.json();
}

/** K5: consulta direta GET /ordens-servico/:id */
export function getOS(token, osId) {
  const res = http.get(`${BASE_OS}/ordens-servico/${osId}`, authHeaders(token));
  if (res.status !== 200) return null;
  return res.json();
}

/** Lista OSs do próprio cliente, opcionalmente filtradas por status. */
export function listarOS(token, status) {
  const res = http.get(`${BASE_OS}/ordens-servico${status ? `?status=${status}` : ''}`, authHeaders(token));
  if (res.status !== 200) return [];
  const body = res.json();
  return Array.isArray(body) ? body : body.data || body.items || [];
}

export function waitForStatus(token, osId, expectedStatus, timeoutSeg = 30) {
  const start = Date.now();
  while ((Date.now() - start) / 1000 < timeoutSeg) {
    const os = getOS(token, osId);
    if (os && os.status === expectedStatus) return true;
    sleep(1);
  }
  return false;
}

export function cancelarOS(token, osId, decisao = 'CANCELAR') {
  return http.patch(
    `${BASE_OS}/ordens-servico/${osId}/decisao`,
    JSON.stringify({ decisao }),
    jsonHeaders(token),
  );
}

/** K3: DELETE admin de OS (Spec 4 §4.6, 204) */
export function deletarOS(adminToken, osId) {
  const res = http.del(`${BASE_OS}/ordens-servico/${osId}`, null, authHeaders(adminToken));
  if (res.status === 404) return true;
  const ok = check(res, { [`deletar OS ${osId} 204`]: (r) => r.status === 204 });
  if (!ok) {
    console.error(`[deletarOS] ${osId}: ${res.status} ${res.body}`);
    errorRate.add(1);
  }
  return ok;
}

/** Lista dispositivos (admin). Retorna array ou []. */
export function listarDispositivos(adminToken, filtros = {}) {
  const query = Object.entries(filtros)
    .map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
    .join('&');
  const res = http.get(`${BASE_ESTOQUE}/dispositivos${query ? `?${query}` : ''}`, authHeaders(adminToken));
  if (res.status !== 200) return [];
  const body = res.json();
  return Array.isArray(body) ? body : body.data || body.items || [];
}

/** Aguarda dispositivo atingir status esperado (Spec 6 §6.2 E2: volta DISPONIVEL). */
export function waitForDeviceStatus(adminToken, dispositivoId, esperado, timeoutSegundos) {
  const deadline = Date.now() + timeoutSegundos * 1000;
  while (Date.now() < deadline) {
    const res = http.get(`${BASE_ESTOQUE}/dispositivos/${dispositivoId}`, authHeaders(adminToken));
    if (res.status === 200 && res.json().status === esperado) return true;
    sleep(1);
  }
  return false;
}
