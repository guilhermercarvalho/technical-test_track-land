// Carga contínua para demonstração do monitoramento em tempo real.
// 3 VUs = 3 usuários cliente, ~7,5 req/min por usuário (abaixo do limite de 8).
// Cada iteração cria a OS, aguarda alocação e cancela para reciclar estoque.
import http from 'k6/http';
import { check, sleep } from 'k6';
import {
  clienteLogin,
  criarOrdem,
  authHeaders,
  waitForOsStatus,
  PERFIL_FROTA_LEVE,
} from '../lib/helpers.js';

export const options = {
  scenarios: {
    load: {
      executor: 'constant-vus',
      vus: Number(__ENV.VUS || 3),
      duration: __ENV.DURATION || '2m',
    },
  },
  thresholds: {
    http_req_failed: ['rate<0.01'],
    checks: ['rate>0.99'],
    http_req_duration: ['p(95)<500'],
    iterations: ['count>0'],
  },
};

export default function () {
  const baseUrl = __ENV.OS_BASE_URL || 'http://localhost:3000';
  const user = `cliente${(__VU % 3) + 1}`;
  const token = clienteLogin(http, baseUrl, user);

  const created = criarOrdem(http, baseUrl, token, PERFIL_FROTA_LEVE);
  check(created, {
    'POST /ordens -> 201': (r) => r.status === 201,
  });

  const id = created.json('id');
  if (id) {
    const status = waitForOsStatus(
      http,
      baseUrl,
      token,
      id,
      ['ALOCADA', 'PENDENTE'],
      15000,
    );
    check(status, { 'OS convergiu': (r) => r.ok === true });

    if (status.ok) {
      const cancelado = http.post(`${baseUrl}/v1/ordens/${id}/cancelar`, '', {
        headers: authHeaders(token),
      });
      check(cancelado, {
        'POST /ordens/:id/cancelar -> 200': (r) => r.status === 200,
      });
    }
  }

  sleep(Number(__ENV.SLEEP || 8));
}
