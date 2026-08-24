import { DomainException } from '../exceptions/estoque.exception';

export class NumeroSerie {
  private constructor(private readonly value: string) {}

  static criar(value: string): NumeroSerie {
    if (!/^[A-Za-z0-9]{10,20}$/.test(value)) {
      throw new DomainException('Número de série deve ter entre 10 e 20 caracteres alfanuméricos');
    }
    return new NumeroSerie(value);
  }

  getValue(): string {
    return this.value;
  }
}
