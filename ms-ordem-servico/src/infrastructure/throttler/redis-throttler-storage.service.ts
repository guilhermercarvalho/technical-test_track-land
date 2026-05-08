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
    const currentCount = await this.redis.incr(key);
    if (currentCount === 1) {
      // ttl e blockDuration em milissegundos, convertidos para segundos
      await this.redis.expire(key, Math.ceil(ttl / 1000));
    }
    const timeToExpire = await this.redis.ttl(key); // em segundos

    const isBlocked = currentCount > limit;

    return {
      totalHits: currentCount,
      timeToExpire,            // segundos restantes para o TTL
      isBlocked,               // indica se o limite foi excedido
      timeToBlockExpire: isBlocked ? timeToExpire : 0, // tempo restante do bloqueio
    };
  }
}
