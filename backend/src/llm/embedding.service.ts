import { Injectable, Logger } from '@nestjs/common';
import OpenAI from 'openai';
import { createHash } from 'node:crypto';

const DEFAULT_DIMENSIONS = 1536;

@Injectable()
export class EmbeddingService {
  private readonly logger = new Logger(EmbeddingService.name);
  private readonly client: OpenAI | null;
  private readonly model: string;
  private readonly timeoutMs: number;
  private readonly cache = new Map<string, number[]>();
  private readonly cacheLimit = 256;
  private readonly fallbackCooldownMs: number;
  private fallbackUntil = 0;

  constructor() {
    const apiKey = process.env.OPENAI_API_KEY;
    this.model = process.env.OPENAI_EMBEDDING_MODEL ?? 'text-embedding-3-small';
    this.timeoutMs = Number(process.env.OPENAI_EMBEDDING_TIMEOUT_MS ?? 2500);
    this.fallbackCooldownMs = Number(
      process.env.OPENAI_EMBEDDING_FALLBACK_COOLDOWN_MS ?? 60000,
    );
    this.client = apiKey ? new OpenAI({ apiKey }) : null;
  }

  getRuntimeMetadata() {
    const usingRemote = Boolean(this.client) && Date.now() >= this.fallbackUntil;
    return {
      provider: usingRemote ? 'openai' : 'deterministic_fallback',
      model: usingRemote ? this.model : null,
      fallbackActive: !usingRemote,
    };
  }

  async embedText(text: string): Promise<number[]> {
    const normalized = text.trim();
    if (!normalized) {
      return this.zeroVector();
    }

    const cached = this.cache.get(normalized);
    if (cached) {
      return cached;
    }

    if (!this.client || Date.now() < this.fallbackUntil) {
      return this.remember(normalized, this.embedDeterministically(normalized));
    }

    try {
      const response = await this.withTimeout(
        this.client.embeddings.create({
          model: this.model,
          input: normalized,
        }),
      );

      return this.remember(normalized, response.data[0]?.embedding ?? this.zeroVector());
    } catch (error) {
      this.fallbackUntil = Date.now() + this.fallbackCooldownMs;
      this.logger.warn(
        `OpenAI embedding failed, falling back to deterministic embedding: ${
          error instanceof Error ? error.message : 'unknown error'
        }`,
      );
      return this.remember(normalized, this.embedDeterministically(normalized));
    }
  }

  private embedDeterministically(text: string): number[] {
    const vector = new Array<number>(DEFAULT_DIMENSIONS).fill(0);
    const windowSize = 64;

    for (let index = 0; index < DEFAULT_DIMENSIONS; index += windowSize) {
      const seed = `${index}:${text}`;
      const hash = createHash('sha512').update(seed).digest();

      for (let offset = 0; offset < windowSize && index + offset < DEFAULT_DIMENSIONS; offset += 1) {
        const value = hash[offset % hash.length] ?? 0;
        vector[index + offset] = value / 255 - 0.5;
      }
    }

    const norm = Math.sqrt(vector.reduce((sum, value) => sum + value * value, 0)) || 1;
    return vector.map((value) => Number((value / norm).toFixed(8)));
  }

  private zeroVector() {
    return new Array<number>(DEFAULT_DIMENSIONS).fill(0);
  }

  private remember(text: string, embedding: number[]) {
    this.cache.delete(text);
    this.cache.set(text, embedding);

    if (this.cache.size > this.cacheLimit) {
      const oldestKey = this.cache.keys().next().value;
      if (oldestKey) {
        this.cache.delete(oldestKey);
      }
    }

    return embedding;
  }

  private withTimeout<T>(promise: Promise<T>) {
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        reject(new Error(`embedding timeout after ${this.timeoutMs}ms`));
      }, this.timeoutMs);

      promise
        .then((value) => {
          clearTimeout(timer);
          resolve(value);
        })
        .catch((error) => {
          clearTimeout(timer);
          reject(error);
        });
    });
  }
}
