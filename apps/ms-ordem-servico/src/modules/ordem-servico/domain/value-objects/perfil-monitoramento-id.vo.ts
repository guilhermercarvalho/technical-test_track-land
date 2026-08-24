import { ValueObject } from "./value-object.base";

export class PerfilMonitoramentoId extends ValueObject<string> {
  constructor(value: string) {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)) {
      throw new Error('PerfilMonitoramentoId deve ser um UUID válido');
    }
    super(value);
  }
}
