import http from 'k6/http';
import { check } from 'k6';

export const options = {
  vus: 5,               // 5 usuários virtuais
  duration: '30s',      // executa por 30 segundos
};

export default function () {
  const url = __ENV.API_URL || 'http://localhost:3000'; // Ajuste via variável de ambiente se necessário
  const payload = JSON.stringify({
    username: 'cliente1',
    password: '123456',
  });
  const params = {
    headers: { 'Content-Type': 'application/json' },
  };

  const res = http.post(`${url}/auth/login`, payload, params);

  check(res, {
    'login ok': (r) => r.status === 200,
    'resposta contém token': (r) => r.json('access_token') !== undefined,
  });
}
