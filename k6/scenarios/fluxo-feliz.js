// Fluxo feliz: login → cria OS (perfil FROTA_LEVE) → aguarda ALOCADA.
// Mantém 6 iterações (< limite de 8/min por usuário) para validar o fluxo
// sem colidir com o rate limit — cenário de 429 é o `rate-limit.js`.
import http from 'k6/http';
import { check } from 'k6';
import {
  clienteLogin,
  criarOrdem,
  waitForOsStatus,
  PERFIL_FROTA_LEVE,
} from '../lib/helpers.js';

export const options = {
  vus: 2,
  iterations: 6,
  thresholds: {
    http_req_duration: ['p(95)<1500'],
    http_req_failed: ['rate<0.05'],
    checks: ['rate>0.99'],
  },
};

export default function () {
  const baseUrl = __ENV.OS_BASE_URL || 'http://localhost:3000';
  const token = clienteLogin(http, baseUrl, 'cliente1');

  const created = criarOrdem(http, baseUrl, token, PERFIL_FROTA_LEVE);
  check(created, { 'POST /ordens -> 201': (r) => r.status === 201 });

  const id = created.json('id');
  if (!id) return;

  const resultado = waitForOsStatus(http, baseUrl, token, id, ['ALOCADA']);
  check(resultado, {
    'OS converge para ALOCADA': (r) => r.ok === true,
    'OS possui dispositivos reservados': (r) =>
      Array.isArray(r.body?.dispositivosReservados) &&
      r.body.dispositivosReservados.length > 0,
  });
}
