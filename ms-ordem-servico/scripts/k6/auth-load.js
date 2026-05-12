import { check } from 'k6';
import { getToken } from './common.js';

export const options = {
  vus: __ENV.VUS || 5,
  duration: '1m',
  thresholds: {
    errors: ['rate<0.1'],
  },
};

export default function () {
  const token = getToken();
  check(token, { 'token obtido': (t) => t !== null });
}
