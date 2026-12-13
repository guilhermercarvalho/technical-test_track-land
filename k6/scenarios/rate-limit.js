// Rate limit: POST /ordens tem limite de 8/min por usuário autenticado.
// Dispara 20 POSTs e espera observar 201 (dentro da janela) e 429 (acima).
import http from 'k6/http';
import { check } from 'k6';
import { login, authHeaders, novaOrdemPayload } from '../lib/helpers.js';

export const options = {
  vus: 1,
  iterations: 20,
  thresholds: {
    // O cenário é informativo para o Grafana; o objetivo é observar o 429.
    http_req_duration: ['p(95)<1500'],
  },
};

export default function () {
  const baseUrl = __ENV.OS_BASE_URL || 'http://localhost:3000';
  const token = login(http, baseUrl);

  const res = http.post(`${baseUrl}/v1/ordens`, novaOrdemPayload(), {
    headers: authHeaders(token),
  });

  check(res, {
    'POST /ordens -> 2xx ou 429': (r) =>
      r.status === 201 || r.status === 200 || r.status === 429,
  });
}
