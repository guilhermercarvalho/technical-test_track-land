import { Injectable } from '@nestjs/common';
import { ThrottlerStorage } from '@nestjs/throttler';
import Redis from 'ioredis';

interface ThrottlerStorageRecord {
  totalHits: number;
  timeToExpire: number;
  isBlocked: boolean;
  timeToBlockExpire: number;
}

@Injectable()
export class RedisThrottlerStorage implements ThrottlerStorage {
  private readonly redis: Redis;

  private readonly BLOCK_KEY_PREFIX = 'throttler:block:';

  constructor() {
    this.redis = new Redis({
      host: process.env.REDIS_HOST || 'redis',
      port: Number(process.env.REDIS_PORT) || 6379,
    });
  }

  async increment(
    key: string,
    ttl: number,
    limit: number,
    blockDuration: number,
    throttlerName: string,
  ): Promise<ThrottlerStorageRecord> {
    const blockKey = `${this.BLOCK_KEY_PREFIX}${key}`;

    // Verifica se existe bloqueio ativo
    const blockTtl = await this.redis.ttl(blockKey);
    if (blockTtl > 0) {
      // Bloqueio ativo, não incrementa e retorna bloqueado
      return {
        totalHits: limit + 1, // fictício, apenas para indicar limite excedido
        timeToExpire: 0,
        isBlocked: true,
        timeToBlockExpire: blockTtl,
      };
    }

    // Não existe bloqueio, incrementa contador
    const currentCount = await this.redis.incr(key);
    if (currentCount === 1) {
      // Define TTL da janela de contagem (ms -> seg)
      await this.redis.expire(key, Math.ceil(ttl / 1000));
    }
    const timeToExpire = await this.redis.ttl(key); // segundos restantes da janela

    const isBlocked = currentCount > limit;
    if (isBlocked) {
      // Cria chave de bloqueio com duração blockDuration (ms -> seg)
      await this.redis.setex(blockKey, Math.ceil(blockDuration / 1000), '1');
    }

    return {
      totalHits: currentCount,
      timeToExpire,
      isBlocked,
      timeToBlockExpire: isBlocked ? Math.ceil(blockDuration / 1000) : 0,
    };
  }
}
