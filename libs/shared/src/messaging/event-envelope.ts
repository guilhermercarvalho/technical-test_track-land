import { IsArray, IsIn, IsOptional, IsString, IsUUID, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';
import { randomUUID } from 'crypto';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';

/**
 * Envelope padrão de eventos (Spec 3 §3.5).
 * Todos os eventos publicados carregam metadados de idempotência/versionamento.
 */
export interface EventEnvelope<T> {
  eventId: string;
  eventType: string;
  eventVersion: 1;
  occurredAt: string;
  data: T;
}

export function createEnvelope<T>(eventType: string, data: T): EventEnvelope<T> {
  return {
    eventId: randomUUID(),
    eventType,
    eventVersion: 1,
    occurredAt: new Date().toISOString(),
    data,
  };
}

/** Schemas `data` por evento (Spec 3 §3.5) */

export class OsCriadaData {
  @IsUUID() ordemServicoId!: string;
  @IsUUID() clienteId!: string;
  @IsUUID() veiculoId!: string;
  @IsUUID() perfilMonitoramentoId!: string;
}

export class OsCanceladaData {
  @IsUUID() ordemServicoId!: string;
  @IsOptional() @IsString() motivo?: string;
}

export class DispositivoResumido {
  @IsString() numeroSerie!: string;
  @IsString() tipo!: string;
}

export class EstoqueReservadoData {
  @IsUUID() ordemServicoId!: string;
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => DispositivoResumido)
  dispositivosReservados!: DispositivoResumido[];
}

export const MOTIVOS_INDISPONIVEL = ['ESTOQUE_INSUFICIENTE', 'PERFIL_NAO_MAPEADO'] as const;
export type MotivoIndisponivel = (typeof MOTIVOS_INDISPONIVEL)[number];

export class EstoqueIndisponivelData {
  @IsUUID() ordemServicoId!: string;
  @IsArray() @IsString({ each: true }) dispositivosFaltantes!: string[];
  /** ⭐ C3: formaliza perfil desconhecido como resposta de negócio */
  @IsIn(MOTIVOS_INDISPONIVEL) motivo!: MotivoIndisponivel;
}

export class EstoqueDisponivelData {
  @IsOptional() @IsUUID() ordemServicoId?: string;
  @IsArray() @IsString({ each: true }) dispositivosDisponiveis!: string[];
}

const DATA_SCHEMAS: Record<string, new () => any> = {
  'os.criada': OsCriadaData,
  'os.cancelada': OsCanceladaData,
  'estoque.reservado': EstoqueReservadoData,
  'estoque.indisponivel': EstoqueIndisponivelData,
  'estoque.disponivel': EstoqueDisponivelData,
};

/**
 * Valida o envelope e o payload `data` conforme a routing key.
 *
 * Consumers usam `whitelist: true` mas SEM `forbidNonWhitelisted`
 * (evita quebrar produtor por campo novo — lição M6 da auditoria).
 *
 * @returns instância tipada de `data` já transformada
 * @throws Error com descrição legível em caso de envelope/schema inválido
 */
export async function validateEnvelope(raw: unknown, eventType: string): Promise<any> {
  const plain = raw as Record<string, unknown>;
  if (
    !plain ||
    typeof plain !== 'object' ||
    typeof plain.eventId !== 'string' ||
    typeof plain.occurredAt !== 'string' ||
    plain.eventVersion !== 1 ||
    typeof plain.eventType !== 'string' ||
    plain.eventType !== eventType ||
    typeof plain.data !== 'object'
  ) {
    throw new Error(
      `Envelope inválido para ${eventType}: esperado EventEnvelope v1 com eventId/occurredAt/eventType/data`,
    );
  }

  const DataCls = DATA_SCHEMAS[eventType];
  if (!DataCls) {
    throw new Error(`Sem schema registrado para evento ${eventType}`);
  }

  const instance = plainToInstance(DataCls, plain.data, {
    enableImplicitConversion: false,
  });
  const errors = validateSync(instance, { whitelist: true });
  if (errors.length > 0) {
    throw new Error(
      `Schema inválido (${eventType}): ${errors.map((e) => e.toString()).join('; ')}`,
    );
  }
  return instance;
}
