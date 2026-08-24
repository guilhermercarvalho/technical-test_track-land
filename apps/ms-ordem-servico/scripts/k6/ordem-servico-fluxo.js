import http from 'k6/http';
import { check, sleep, group } from 'k6';
import { Rate, Trend } from 'k6/metrics';

const errorRate = new Rate('errors');
const alocacaoDuracao = new Trend('alocacao_duracao', true);

const BASE_URL = __ENV.BASE_URL || 'http://localhost:3000';
const USERNAME = __ENV.USERNAME || 'cliente1';
const PASSWORD = __ENV.PASSWORD || '123456';
const VUS = __ENV.VUS || 5;
const TIMEOUT_ALOCACAO = __ENV.TIMEOUT_ALOCACAO || 60; // segundos

export const options = {
  vus: VUS,
  duration: '2m',
  thresholds: {
    errors: ['rate<0.1'],
    http_req_duration: ['p(95)<2000'],
  },
};

function getToken() {
  const res = http.post(`${BASE_URL}/auth/login`, JSON.stringify({
    username: USERNAME,
    password: PASSWORD,
  }), { headers: { 'Content-Type': 'application/json' } });

  const ok = check(res, { 'login ok': (r) => r.status === 200 });
  if (!ok) {
    errorRate.add(1);
    return null;
  }
  return res.json().access_token;
}

function criarOS(token) {
  const body = {
    veiculoId: generateUUID(),
    perfilMonitoramentoId: generateUUID(),
  };
  const res = http.post(`${BASE_URL}/ordens-servico`, JSON.stringify(body), {
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}`,
    },
  });
  const ok = check(res, { 'OS criada': (r) => r.status === 201 });
  if (!ok) {
    errorRate.add(1);
    return null;
  }
  return res.json().id;
}

function generateUUID() {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = Math.random() * 16 | 0;
    return (c === 'x' ? r : (r & 0x3 | 0x8)).toString(16);
  });
}

function waitForStatus(osId, token, expectedStatus, maxAttempts = 30, pollInterval = 2) {
  for (let i = 0; i < maxAttempts; i++) {
    const res = http.get(`${BASE_URL}/ordens-servico?status=${expectedStatus}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.status === 200) {
      const ordens = res.json();
      if (ordens.some(o => o.id === osId)) {
        return true;
      }
    }
    sleep(pollInterval);
  }
  return false;
}

function cancelarOS(osId, token) {
  const res = http.patch(`${BASE_URL}/ordens-servico/${osId}/decisao`, JSON.stringify({
    decisao: 'CANCELAR',
  }), {
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}`,
    },
  });
  return check(res, { 'cancelamento OK': (r) => r.status === 200 });
}

export default function () {
  const token = getToken();
  if (!token) return;

  group('fluxo criacao OS', () => {
    const osId = criarOS(token);
    if (!osId) return;

    const start = Date.now();
    const sucesso = waitForStatus(osId, token, 'ALOCADA', Math.floor(TIMEOUT_ALOCACAO / 2), 2);
    const duracao = (Date.now() - start) / 1000;

    check(null, { 'OS atingiu ALOCADA': () => sucesso });
    if (sucesso) {
      alocacaoDuracao.add(duracao);
    } else {
      // Se não alocou, tenta status PENDENTE_ESTOQUE
      const pendente = waitForStatus(osId, token, 'PENDENTE_ESTOQUE', 10, 1);
      check(null, { 'OS ficou pendente': () => pendente });
      if (pendente) {
        // Teste extra: cancelar a OS pendente
        const cancelada = cancelarOS(osId, token);
        check(null, { 'OS cancelada com sucesso': () => cancelada });
      }
    }
  });

  sleep(1);
}
