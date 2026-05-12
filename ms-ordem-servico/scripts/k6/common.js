import http from 'k6/http';
import { check, sleep } from 'k6';
import { Rate } from 'k6/metrics';

export const errorRate = new Rate('errors');

export const BASE_URL = __ENV.BASE_URL || 'http://localhost:3000';
export const USERNAME = __ENV.USERNAME || 'cliente1';
export const PASSWORD = __ENV.PASSWORD || '123456';

export function getToken() {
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

export function criarOS(token) {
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

export function generateUUID() {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = Math.random() * 16 | 0;
    return (c === 'x' ? r : (r & 0x3 | 0x8)).toString(16);
  });
}

export function waitForStatus(osId, token, expectedStatus, maxAttempts = 30, pollInterval = 2) {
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

export function cancelarOS(osId, token) {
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
