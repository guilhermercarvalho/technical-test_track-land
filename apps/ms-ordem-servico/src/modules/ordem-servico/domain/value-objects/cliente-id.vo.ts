import { ValueObject } from './value-object.base';

export class ClienteId extends ValueObject<string> {
  constructor(value: string) {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)) {
      throw new Error('ClienteId deve ser um UUID válido');
    }
    super(value);
  }
}
