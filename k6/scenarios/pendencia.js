// Pendência: perfil FROTA_PESADA exige SENSOR_PRESSAO (não semeado)
// → OS deve convergir para PENDENTE.
import http from 'k6/http';
import { check } from 'k6';
import {
  clienteLogin,
  criarOrdem,
  waitForOsStatus,
  PERFIL_FROTA_PESADA,
} from '../lib/helpers.js';

export const options = {
  vus: 1,
  iterations: 5,
  thresholds: {
    checks: ['rate>0.99'],
  },
};

export default function () {
  const baseUrl = __ENV.OS_BASE_URL || 'http://localhost:3000';
  const token = clienteLogin(http, baseUrl, 'cliente2');

  const created = criarOrdem(http, baseUrl, token, PERFIL_FROTA_PESADA);
  check(created, { 'POST /ordens -> 201': (r) => r.status === 201 });

  const id = created.json('id');
  if (!id) return;

  const resultado = waitForOsStatus(
    http,
    baseUrl,
    token,
    id,
    ['PENDENTE'],
    20000,
  );
  check(resultado, {
    'OS converge para PENDENTE': (r) => r.ok === true,
  });
}
