import { OrdemServicoException, StatusInvalidoException } from '@domain/exceptions/ordem-servico.exception';
import { ResourceNotFoundException } from '@domain/exceptions/resource-not-found.exception';
import { ArgumentsHost, Catch, ExceptionFilter, HttpStatus } from '@nestjs/common';

@Catch(OrdemServicoException)
export class DomainExceptionFilter implements ExceptionFilter {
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

    response.status(status).json({
      statusCode: status,
      message: exception.message,
      error: exception.name,
      code: exception.code,
    });
  }
}
