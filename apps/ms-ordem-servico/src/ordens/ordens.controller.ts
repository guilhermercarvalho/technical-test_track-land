import { createHash } from 'node:crypto';
import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiHeader,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { SkipThrottle, Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import { CurrentUser, JwtAuthGuard, JwtPayload } from '@trackland/shared';
import { OrdensService } from './ordens.service';
import { CriarOrdemServicoDto } from './dto/criar-ordem.dto';
import { ListarOrdensDto } from './dto/listar-ordens.dto';
import { HttpIdempotencyService } from '../idempotency/http-idempotency.service';

@ApiTags('ordens')
@ApiBearerAuth()
@Controller({ path: 'ordens', version: '1' })
@UseGuards(JwtAuthGuard)
export class OrdensController {
  constructor(
    private readonly ordens: OrdensService,
    private readonly idempotency: HttpIdempotencyService,
  ) {}

  @Post()
  // 8 criações/minuto por cliente (tracker = JWT sub no guard compartilhado).
  @Throttle({ default: { ttl: 60_000, limit: 8 } })
  @ApiOperation({ summary: 'Criar uma ordem de serviço' })
  @ApiHeader({
    name: 'Idempotency-Key',
    required: false,
    description:
      'Chave (8-128 chars) para repetir o POST com segurança e receber a mesma resposta',
  })
  @ApiCreatedResponse({
    description: 'OS criada em CRIADA; a alocação ocorre via evento',
  })
  async criar(
    @Body() dto: CriarOrdemServicoDto,
    @CurrentUser() user: JwtPayload,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Res({ passthrough: true }) response: Response,
  ) {
    if (!idempotencyKey) {
      return this.ordens.criar(dto, user);
    }

    this.assertIdempotencyKey(idempotencyKey);
    const requestHash = createHash('sha256')
      .update(JSON.stringify({ user: user.sub, dto }))
      .digest('hex');

    const result = await this.idempotency.execute(
      idempotencyKey,
      requestHash,
      async (manager) => {
        const os = await this.ordens.criarIn(manager, dto, user);
        return { status: 201, body: os as unknown as Record<string, unknown> };
      },
    );

    response.setHeader('Idempotent-Replayed', String(result.replayed));
    return result.body;
  }

  @Post(':id/cancelar')
  @HttpCode(200)
  @SkipThrottle()
  @ApiOperation({ summary: 'Cancelar uma ordem de serviço' })
  @ApiOkResponse({ description: 'OS cancelada e reservas liberadas' })
  cancelar(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.ordens.cancelar(id, user);
  }

  @Get()
  @SkipThrottle()
  @ApiOperation({ summary: 'Listar ordens de serviço (paginado)' })
  listar(@Query() filtro: ListarOrdensDto, @CurrentUser() user: JwtPayload) {
    return this.ordens.listar(filtro, user);
  }

  @Get(':id')
  @SkipThrottle()
  @ApiOperation({ summary: 'Consultar uma ordem de serviço' })
  consultar(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.ordens.consultar(id, user);
  }

  private assertIdempotencyKey(key: string): void {
    if (key.length < 8 || key.length > 128) {
      throw new BadRequestException(
        'Idempotency-Key deve ter entre 8 e 128 caracteres',
      );
    }
  }
}
