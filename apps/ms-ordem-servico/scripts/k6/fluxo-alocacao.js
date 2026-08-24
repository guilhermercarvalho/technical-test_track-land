import { check } from 'k6';
import { Trend } from 'k6/metrics';
import { getToken, criarOS, waitForStatus } from './common.js';

const alocacaoDuracao = new Trend('alocacao_duracao', true);

export const options = {
  vus: __ENV.VUS || 5,
  duration: '2m',
  thresholds: {
    errors: ['rate<0.1'],
    http_req_duration: ['p(95)<2000'],
  },
};

export default function () {
  const token = getToken();
  if (!token) return;

  const osId = criarOS(token);
  if (!osId) return;

  const start = Date.now();
  const sucesso = waitForStatus(osId, token, 'ALOCADA', Math.floor((__ENV.TIMEOUT_ALOCACAO || 60) / 2), 2);
  const duracao = (Date.now() - start) / 1000;

  check(null, { 'OS atingiu ALOCADA': () => sucesso });
  if (sucesso) {
    alocacaoDuracao.add(duracao);
  }
}
