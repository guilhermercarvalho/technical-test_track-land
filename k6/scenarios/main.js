// Spec 6 — cenários canônicos (K1–K7 corrigidos)
// Modo functional (default): prova os fluxos ponta-a-ponta.
// Modo load (MODE=load): tráfego paralelo previsível com F1+E1, métricas p/ Prometheus.
import http from 'k6/http';
import { check, group, sleep } from 'k6';
import { Counter } from 'k6/metrics';

// 4xx intencionais (E1/E3/E4/E5/E6, 409 de teardown) não contam como falha de transporte
http.setResponseCallback(http.expectedStatuses(200, 201, 204, 400, 401, 403, 404, 409, 429));

// Anti-skip-silencioso: cada grupo incrementa ao CONCLUIR (após os pontos de
// `return` antecipado); threshold `count==10` falha o run se algum grupo pulou.
const grupos = new Counter('grupos_executados');

import {
  BASE_OS,
  BASE_ESTOQUE,
  PERFIL_FROTA_LEVE,
  PERFIL_FROTA_PESADA,
  errorRate,
  generateValidUUID,
  gerarNumeroSerie,
  precheckHealth,
  login,
  criarDispositivo,
  deletarDispositivo,
  listarDispositivos,
  listarOS,
  waitForDeviceStatus,
  criarOS,
  getOS,
  waitForStatus,
  cancelarOS,
  deletarOS,
  authHeaders,
  jsonHeaders,
} from '../lib/helpers.js';

const ITERATIONS = Number(__ENV.ITERATIONS || 1);
const IS_LOAD = __ENV.MODE === 'load';

export const options = IS_LOAD
  ? {
      scenarios: {
        load: {
          executor: 'constant-vus',
          vus: Number(__ENV.VUS || 10),
          duration: __ENV.DURATION || '2m',
          exec: 'loadFlow',
        },
      },
      thresholds: {
        errors: ['rate==0'],
        checks: ['rate==1'],
        http_req_failed: ['rate==0'],
        http_req_duration: ['p(95)<1500'],
      },
    }
  : {
      scenarios: {
        main: {
          executor: 'per-vu-iterations',
          vus: 1,
          iterations: ITERATIONS,
          exec: 'functionalFlow',
        },
      },
      // setup pode aguardar até ~70s a expiração do blockDuration do throttler
      setupTimeout: '2m',
      teardownTimeout: '2m',
      thresholds: {
        // Aceite estrito: qualquer check falho OU grupo pulado silenciosamente
        // (ex.: criarOS 429 → return) derruba o exit code.
        errors: ['rate==0'],
        checks: ['rate==1'],
        // Anti-skip-silencioso: todos os 10 grupos devem executar até o fim
        // (um criarOS 429 com `return` antecipado derruba o exit code).
        grupos_executados: ['count==10'],
        http_req_failed: ['rate==0'],
        http_req_duration: ['p(95)<1500'],
      },
    };

export function setup() {
  console.log(`[setup] BASE_OS=${BASE_OS} BASE_ESTOQUE=${BASE_ESTOQUE}`);
  // K7: falha rápido com mensagem acionável
  precheckHealth();

  const adminToken = login(BASE_OS, __ENV.ADMIN_USER || 'admin', __ENV.ADMIN_PASS || 'admin');
  if (!adminToken) throw new Error('[setup] token admin indisponível');
  const tokenCliente1 = login(BASE_OS, 'cliente1', '123456');
  const tokenCliente2 = login(BASE_OS, 'cliente2', '123456');
  if (!tokenCliente1 || !tokenCliente2) throw new Error('[setup] tokens de cliente indisponíveis');

  // O burst do E6 da execução anterior arma o blockDuration (60s) do throttler
  // na rota de criação. Sonda com payload inválido (400, sem efeito) até a
  // janela expirar — caso contrário os primeiros grupos tomam 429 e pulam.
  for (let i = 0; i < 14; i++) {
    const probe = http.post(
      `${BASE_OS}/ordens-servico`,
      JSON.stringify({ veiculoId: 'probe-throttler', perfilMonitoramentoId: PERFIL_FROTA_LEVE }),
      jsonHeaders(adminToken),
    );
    if (probe.status !== 429) break;
    console.log(`[setup] aguardando expiração do bloqueio do throttler (${i + 1})...`);
    sleep(5);
  }

  // Isolamento: remove resíduos DISPONIVEIS de execuções anteriores.
  // Garante que F1 reserve exatamente [gps, temp, chip] e que NÃO haja
  // SENSOR_PRESSAO livre (F4 depende da falta dele — Spec 6 §6.2).
  purgarDisponiveis(adminToken);

  // K1: estoque inicial para FROTA_LEVE — SEM SENSOR_PRESSAO (F4 depende da falta dele)
  const gps = criarDispositivo(adminToken, 'GPS', gerarNumeroSerie('GPS'));
  const temp = criarDispositivo(adminToken, 'SENSOR_TEMPERATURA', gerarNumeroSerie('TEMP'));
  const chip = criarDispositivo(adminToken, 'CHIP_COMUNICACAO', gerarNumeroSerie('CHIP'));
  if (!gps || !temp || !chip) throw new Error('[setup] falha ao criar dispositivos iniciais');

  return {
    adminToken,
    tokenCliente1,
    tokenCliente2,
    veiculoId: generateValidUUID(),
    createdOS: [],
    createdDevices: [gps.id, temp.id, chip.id],
    gpsId: gps.id,
    tempId: temp.id,
    chipId: chip.id,
  };
}

function track(res, expected) {
  check(res, { [`status ${expected}`]: (r) => r.status === expected });
}

/** Remove dispositivos DISPONIVEIS residuais (isolamento p/ F1/F4 determinísticos). */
function purgarDisponiveis(adminToken, filtrosExtra = {}) {
  // Filtro por status evita paginação esconder resíduos
  const residuais = listarDispositivos(adminToken, { status: 'DISPONIVEL', limit: 200, ...filtrosExtra });
  let removidos = 0;
  for (const dev of residuais) {
    if (deletarDispositivo(adminToken, dev.id)) removidos++;
  }
  return removidos;
}

export function functionalFlow(data) {
  let osPendenteId = null;

  // F1 – feliz: CRIADA → ALOCADA (≤30s)
  group('F1 – fluxo feliz', () => {
    const os = criarOS(data.tokenCliente1, generateValidUUID(), PERFIL_FROTA_LEVE);
    if (!os) return;
    data.createdOS.push(os.id);
    check(waitForStatus(data.tokenCliente1, os.id, 'ALOCADA', 30), {
      'F1: OS ALOCADA ≤30s': (v) => v === true,
    });

    // E2 – cancela ALOCADA → estoque libera (Spec 6 §6.2: dispositivo volta DISPONIVEL)
    group('E2 – cancela ALOCADA', () => {
      const res = cancelarOS(data.tokenCliente1, os.id);
      track(res, 200);
      check(waitForStatus(data.tokenCliente1, os.id, 'CANCELADA', 10), {
        'E2: CANCELADA ≤10s': (v) => v === true,
      });
      const liberados = [data.gpsId, data.tempId, data.chipId].every((id) =>
        waitForDeviceStatus(data.adminToken, id, 'DISPONIVEL', 15),
      );
      check(liberados, { 'E2: dispositivos liberados ≤15s': (v) => v === true });
      grupos.add(1);
    });
    grupos.add(1);
  });

  // F2 – perfil desconhecido → PENDENTE_ESTOQUE(PERFIL_NAO_MAPEADO) ≤20s (K2)
  group('F2 – pendência de estoque', () => {
    const os = criarOS(data.tokenCliente1, generateValidUUID(), generateValidUUID());
    if (!os) return;
    data.createdOS.push(os.id);
    osPendenteId = os.id;
    check(waitForStatus(data.tokenCliente1, os.id, 'PENDENTE_ESTOQUE', 20), {
      'F2: PENDENTE_ESTOQUE ≤20s': (v) => v === true,
    });
    grupos.add(1);
  });

  // F3 – cancela pendente → CANCELADA ≤10s
  group('F3 – cancela pendente', () => {
    if (!osPendenteId) return;
    const res = cancelarOS(data.tokenCliente1, osPendenteId);
    track(res, 200);
    if (res.status === 200) {
      check(waitForStatus(data.tokenCliente1, osPendenteId, 'CANCELADA', 10), {
        'F3: CANCELADA ≤10s': (v) => v === true,
      });
    }
    grupos.add(1);
  });

  // E1 – validação
  group('E1 – payload inválido', () => {
    const res = http.post(
      `${BASE_OS}/ordens-servico`,
      JSON.stringify({ veiculoId: 'uuid-invalido', perfilMonitoramentoId: PERFIL_FROTA_LEVE }),
      jsonHeaders(data.tokenCliente1),
    );
    track(res, 400);
    grupos.add(1);
  });

  // E3 – RBAC
  group('E3 – cliente em rota admin', () => {
    const res = http.post(
      `${BASE_ESTOQUE}/dispositivos`,
      JSON.stringify({ tipo: 'GPS', numeroSerie: `UNAUTH-${Date.now()}` }),
      jsonHeaders(data.tokenCliente1),
    );
    track(res, 403);
    grupos.add(1);
  });

  // E5 – token inválido
  group('E5 – token inválido', () => {
    const res = http.get(`${BASE_OS}/ordens-servico`, {
      headers: { Authorization: 'Bearer token-invalido' },
    });
    track(res, 401);
    grupos.add(1);
  });

  // F4 – realocação: FROTA_PESADA sem SENSOR_PRESSAO → reabastece → reverificação → ALOCADA (K1/K2)
  // R28: delay canônico de reverificação é 60s (Spec 4 §4.7) ⇒ timeout 90s aqui.
  group('F4 – realocação após reabastecimento', () => {
    // Re-purga no instante do POST: liberações tardias do teardown anterior
    // podem trazer SENSOR_PRESSAO de volta DISPONIVEL entre setup e aqui.
    // SOMENTE SENSOR_PRESSAO: o GPS DISPONIVEL é necessário para a realocação.
    purgarDisponiveis(data.adminToken, { tipos: 'SENSOR_PRESSAO' });

    // Garante estoque de GPS: reservas de execuções anteriores expiram só em
    // +30min e podem não ter sido liberadas — sem GPS a reverificação falha.
    const gpsLivres = listarDispositivos(data.adminToken, { status: 'DISPONIVEL', tipos: 'GPS', limit: 200 });
    if (gpsLivres.length === 0) {
      const gpsNovo = criarDispositivo(data.adminToken, 'GPS', gerarNumeroSerie('GPS'));
      if (!gpsNovo) return;
    }

    const os = criarOS(data.tokenCliente1, generateValidUUID(), PERFIL_FROTA_PESADA);
    if (!os) return;
    data.createdOS.push(os.id);

    const pendente = waitForStatus(data.tokenCliente1, os.id, 'PENDENTE_ESTOQUE', 20);
    check(pendente, { 'F4: PENDENTE_ESTOQUE sem SENSOR_PRESSAO': (v) => v === true });
    if (!pendente) return;

    const novo = criarDispositivo(data.adminToken, 'SENSOR_PRESSAO', gerarNumeroSerie('PRESS'));
    if (!novo) return;
    data.createdDevices.push(novo.id);

    check(waitForStatus(data.tokenCliente1, os.id, 'ALOCADA', 90), {
      'F4: ALOCADA após reverificação ≤90s': (v) => v === true,
    });
    grupos.add(1);
  });

  // E4 – cross-client (não exige ALOCADA; só o 403 importa)
  group('E4 – cross-client', () => {
    const os = criarOS(data.tokenCliente1, generateValidUUID(), PERFIL_FROTA_LEVE);
    if (!os) return;
    data.createdOS.push(os.id);
    const res = cancelarOS(data.tokenCliente2, os.id);
    track(res, 403);
    grupos.add(1);
  });

  // E6 – rate limit: limite da rota é 8/min (Spec 4 §4.5)
  group('E6 – rate limit', () => {
    let got429 = false;
    for (let i = 0; i < 15; i++) {
      const res = http.post(
        `${BASE_OS}/ordens-servico`,
        JSON.stringify({ veiculoId: data.veiculoId, perfilMonitoramentoId: PERFIL_FROTA_LEVE }),
        jsonHeaders(data.tokenCliente1),
      );
      if (res.status === 429) {
        got429 = true;
        break;
      }
      if (res.status === 201) data.createdOS.push(res.json().id);
    }
    check(got429, { 'E6: ≥1 429': (v) => v === true });
    grupos.add(1);
  });
}

/** Modo load (§6.4): apenas F1+E1, sem polling longo */
export function loadFlow() {
  const token = login(BASE_OS, 'cliente1', '123456');
  if (!token) return;
  const res = criarOS(token, generateValidUUID(), PERFIL_FROTA_LEVE);
  if (res) {
    http.del(`${BASE_OS}/ordens-servico/${res.id}`, null, {
      headers: { Authorization: `Bearer ${login(BASE_OS, 'admin', 'admin')}` },
    });
  }
  http.post(
    `${BASE_OS}/ordens-servico`,
    JSON.stringify({ veiculoId: 'invalido-load', perfilMonitoramentoId: PERFIL_FROTA_LEVE }),
    jsonHeaders(token),
  );
}

export function teardown(data) {
  console.log('[teardown] limpando recursos...');
  // ⭐ k6 passa o retorno do setup() POR VALOR (serializado) para iterações e
  // teardown: mutações em data.createdOS/createdDevices durante o fluxo são
  // invisíveis aqui. Teardown é, portanto, dirigido pelo ESTADO DO SERVIDOR.
  const ATIVOS = ['CRIADA', 'ALOCADA', 'PENDENTE_ESTOQUE'];

  const cancelarAtivas = () => {
    for (const st of ATIVOS) {
      for (const os of listarOS(data.tokenCliente1, st)) {
        const res = cancelarOS(data.tokenCliente1, os.id);
        if (res.status !== 200) {
          console.error(`[teardown] cancelamento ${os.id} (${st}) -> ${res.status} ${res.body}`);
        }
      }
    }
  };

  // 1. Cancela todas as OS ativas do cliente de teste (libera reservas assíncronamente)
  cancelarAtivas();
  // 2. Espera liberação assíncrona das reservas (Spec 6 §6.3)
  sleep(5);
  // 3. Segunda passagem: transições assíncronas podem ter reescrito o status
  //    após a 1ª tentativa (corrida consumer x teardown)
  cancelarAtivas();
  sleep(8); // liberações assíncronas (os.cancelada → estoque) precisam assentar

  // 4. DELETE dispositivos: tudo que resta no catálogo é artefato de teste.
  const devs = listarDispositivos(data.adminToken, { limit: 200 });
  let deletados = 0;
  for (const dev of devs) {
    if (deletarDispositivo(data.adminToken, dev.id)) deletados++;
  }
  console.log(`[teardown] ${deletados} dispositivo(s) removido(s).`);

  // 5. DELETE OS finais (admin, 204) — mantém a tabela limpa entre execuções
  for (const st of [...ATIVOS, 'CANCELADA']) {
    for (const os of listarOS(data.tokenCliente1, st)) {
      deletarOS(data.adminToken, os.id);
    }
  }
  console.log('[teardown] concluído.');
}
