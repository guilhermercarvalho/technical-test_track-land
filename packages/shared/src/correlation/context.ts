import { AsyncLocalStorage } from 'node:async_hooks';

export interface CorrelationContext {
  correlationId: string;
  causationId?: string;
}

export const CorrelationStore = new AsyncLocalStorage<CorrelationContext>();

export function currentCorrelationId(): string | undefined {
  return CorrelationStore.getStore()?.correlationId;
}

export function currentCausationId(): string | undefined {
  return CorrelationStore.getStore()?.causationId;
}

export function withCorrelation<T>(
  correlationId: string,
  fn: () => T,
  causationId?: string,
): T {
  return CorrelationStore.run({ correlationId, causationId }, fn);
}
