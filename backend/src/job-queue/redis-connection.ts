import { ConnectionOptions } from 'bullmq';

export function createRedisConnection(): ConnectionOptions {
  const redisUrl = process.env.REDIS_URL ?? 'redis://127.0.0.1:6379';
  const url = new URL(redisUrl);

  return {
    host: url.hostname,
    port: Number(url.port || 6379),
    username: url.username || undefined,
    password: url.password || undefined,
    maxRetriesPerRequest: null,
    enableReadyCheck: false,
  };
}
