import { ArgumentsHost, Catch, HttpStatus } from '@nestjs/common';
import { DomainExceptionFilterBase } from '@trackland/shared/http/domain-exception.filter';
import { OrdemServicoException, StatusInvalidoException } from '@domain/exceptions/ordem-servico.exception';
import { ResourceNotFoundException } from '@domain/exceptions/resource-not-found.exception';

@Catch(OrdemServicoException)
export class DomainExceptionFilter extends DomainExceptionFilterBase<OrdemServicoException> {
  catch(exception: OrdemServicoException, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse();
    let status = HttpStatus.UNPROCESSABLE_ENTITY; // 422 default

    if (exception instanceof StatusInvalidoException) {
      status = HttpStatus.CONFLICT; // 409
    } else if (exception instanceof ResourceNotFoundException) {
      status = HttpStatus.NOT_FOUND; // 404
    } else if (exception.code === 'RESOURCE_NOT_FOUND') {
      status = HttpStatus.NOT_FOUND;
    }

    this.send(response, status, exception);
  }
}
