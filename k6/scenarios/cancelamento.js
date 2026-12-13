// Cancelamento: cria OS → aguarda ALOCADA → cancela → aguarda CANCELADA.
import http from 'k6/http';
import { check } from 'k6';
import {
  clienteLogin,
  authHeaders,
  criarOrdem,
  waitForOsStatus,
  PERFIL_FROTA_LEVE,
} from '../lib/helpers.js';

export const options = {
  vus: 2,
  iterations: 6,
  thresholds: {
    checks: ['rate>0.99'],
  },
};

export default function () {
  const baseUrl = __ENV.OS_BASE_URL || 'http://localhost:3000';
  const token = clienteLogin(http, baseUrl, 'cliente3');

  const created = criarOrdem(http, baseUrl, token, PERFIL_FROTA_LEVE);
  check(created, { 'POST /ordens -> 201': (r) => r.status === 201 });

  const id = created.json('id');
  if (!id) return;

  waitForOsStatus(http, baseUrl, token, id, ['ALOCADA']);

  const cancelado = http.post(`${baseUrl}/v1/ordens/${id}/cancelar`, '', {
    headers: authHeaders(token),
  });
  check(cancelado, {
    'POST /ordens/:id/cancelar -> 200': (r) =>
      r.status === 200 || r.status === 201,
  });

  const resultado = waitForOsStatus(http, baseUrl, token, id, ['CANCELADA']);
  check(resultado, {
    'OS converge para CANCELADA': (r) => r.ok === true,
  });
}
