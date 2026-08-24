import { ArgumentsHost, Catch, HttpStatus } from '@nestjs/common';
import { DomainExceptionFilterBase } from '@trackland/shared/http/domain-exception.filter';
import {
  DispositivoIndisponivelException,
  DispositivoNaoEncontradoException,
  DomainException,
  InvalidStateTransitionException,
  NumeroSerieDuplicadoException,
  ReservaExpiradaException,
} from '../../domain/exceptions/estoque.exception';

@Catch(DomainException)
export class DomainExceptionFilter extends DomainExceptionFilterBase<DomainException> {
  catch(exception: DomainException, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse();

    let status = HttpStatus.UNPROCESSABLE_ENTITY;
    if (exception instanceof DispositivoNaoEncontradoException) {
      status = HttpStatus.NOT_FOUND;
    } else if (exception instanceof DispositivoIndisponivelException) {
      status = HttpStatus.CONFLICT;
    } else if (exception instanceof ReservaExpiradaException) {
      status = HttpStatus.GONE;
    } else if (exception instanceof InvalidStateTransitionException) {
      status = HttpStatus.CONFLICT;
    } else if (exception instanceof NumeroSerieDuplicadoException) {
      status = HttpStatus.CONFLICT; // Spec 5 §5.8: 409 para serial duplicado
    }

    this.send(response, status, exception);
  }
}
