import { check } from 'k6';
import { getToken, criarOS, waitForStatus, cancelarOS } from './common.js';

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

  // Tenta alocação por um curto período; se não conseguir, espera pendência
  const alocada = waitForStatus(osId, token, 'ALOCADA', 5, 2);
  if (!alocada) {
    const pendente = waitForStatus(osId, token, 'PENDENTE_ESTOQUE', 10, 1);
    check(null, { 'OS ficou pendente': () => pendente });
    if (pendente) {
      cancelarOS(osId, token);
    }
  }
}
