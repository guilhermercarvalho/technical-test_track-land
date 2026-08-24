import { DomainException } from '../exceptions/estoque.exception';

export class Especificacoes {
  private constructor(private readonly value: Record<string, any>) {}

  static criar(value: Record<string, any>): Especificacoes {
    if (typeof value !== 'object' || value === null) {
      throw new DomainException('Especificações deve ser um objeto');
    }
    // Converte para objeto imutável
    const frozen = Object.freeze({ ...value });
    return new Especificacoes(frozen);
  }

  getValue(): Readonly<Record<string, any>> {
    return this.value;
  }

  get<T = any>(key: string): T | undefined {
    return this.value[key] as T;
  }
}
