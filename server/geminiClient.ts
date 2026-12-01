import { createHash } from 'crypto';
import { GoogleGenAI } from '@google/genai';
import { getServerConfig, logStructured } from './config.ts';

interface CacheEntry {
  value: string;
  createdAt: number;
}

const MAX_CACHE_ENTRIES = 64;
export const CACHE_TTL_MS = 60_000;
const REQUEST_TIMEOUT_MS = 18_000;

/**
 * Determines whether a Gemini error represents a quota exhaustion or invalid client
 * request that should fail immediately without retrying.
 */
export function isNonRetryableGeminiError(err: unknown): boolean {
  if (!err || typeof err !== 'object') {
    return false;
  }
  const maybe = err as {
    name?: string;
    message?: string;
    status?: number;
    statusCode?: number;
    code?: number | string;
  };
  const status = maybe.status ?? maybe.statusCode;
  if (
    typeof status === 'number' &&
    (status === 400 || status === 401 || status === 403 || status === 404 || status === 429)
  ) {
    return true;
  }
  if (maybe.name === 'ZodError' || maybe.name === 'SyntaxError') {
    return true;
  }
  const msg = (maybe.message ?? '').toUpperCase();
  return (
    msg.includes('DAILY_AI_QUOTA_REACHED') ||
    msg.includes('AGENT_RUN_CALL_CAP_REACHED') ||
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('INVALID_ARGUMENT') ||
    msg.includes('PERMISSION_DENIED') ||
    msg.includes('UNAUTHENTICATED') ||
    msg.includes('API_KEY_INVALID') ||
    msg.includes('QUOTA') ||
    msg.includes('RATE LIMIT')
  );
}

class GeminiServiceManager {
  private cache = new Map<string, CacheEntry>();
  private dailyCount = 0;
  private currentDayKey = new Date().toISOString().slice(0, 10);

  private resetIfNewDay(): void {
    const today = new Date().toISOString().slice(0, 10);
    if (today !== this.currentDayKey) {
      this.currentDayKey = today;
      this.dailyCount = 0;
    }
  }

  getDailyUsage(): { used: number; limit: number } {
    this.resetIfNewDay();
    return {
      used: this.dailyCount,
      limit: getServerConfig().maxDailyAiCalls,
    };
  }

  isConfigured(): boolean {
    return getServerConfig().geminiApiKey.length > 0;
  }

  getClient(): GoogleGenAI | null {
    const cfg = getServerConfig();
    if (!cfg.geminiApiKey) return null;
    return new GoogleGenAI({
      apiKey: cfg.geminiApiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'resqai-server',
        },
      },
    });
  }

  hashKey(namespace: string, payload: unknown): string {
    return createHash('sha256')
      .update(namespace)
      .update(':')
      .update(JSON.stringify(payload))
      .digest('hex');
  }

  hashImageKey(namespace: string, imageBytes: Buffer, mimeType: string, model: string): string {
    return createHash('sha256')
      .update(namespace)
      .update('\0')
      .update(mimeType)
      .update('\0')
      .update(model)
      .update('\0')
      .update(imageBytes)
      .digest('hex');
  }

  getCached(key: string): string | null {
    const entry = this.cache.get(key);
    if (!entry) return null;
    if (Date.now() - entry.createdAt >= CACHE_TTL_MS) {
      this.cache.delete(key);
      return null;
    }
    // Refresh LRU order
    this.cache.delete(key);
    this.cache.set(key, entry);
    return entry.value;
  }

  setCached(key: string, value: string): void {
    const now = Date.now();
    for (const [k, v] of this.cache.entries()) {
      if (now - v.createdAt >= CACHE_TTL_MS) {
        this.cache.delete(k);
      }
    }
    if (this.cache.size >= MAX_CACHE_ENTRIES) {
      const oldestKey = this.cache.keys().next().value;
      if (oldestKey !== undefined) {
        this.cache.delete(oldestKey);
      }
    }
    this.cache.set(key, { value, createdAt: now });
  }

  clearCache(): void {
    this.cache.clear();
  }

  consumeQuotaOrThrow(): void {
    this.resetIfNewDay();
    const limit = getServerConfig().maxDailyAiCalls;
    if (this.dailyCount >= limit) {
      throw new Error('DAILY_AI_QUOTA_REACHED');
    }
    this.dailyCount += 1;
  }

  async withTimeoutAndRetry<T>(
    operationName: string,
    fn: (signal: AbortSignal) => Promise<T>,
    options: { timeoutMs?: number; maxAttempts?: number } = {},
  ): Promise<T> {
    const timeoutMs = options.timeoutMs ?? REQUEST_TIMEOUT_MS;
    const maxAttempts = options.maxAttempts ?? 2;
    let lastError: unknown;

    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      this.consumeQuotaOrThrow();
      const controller = new AbortController();
      let timer: ReturnType<typeof setTimeout> | undefined;

      try {
        const abortPromise = new Promise<never>((_, reject) => {
          controller.signal.addEventListener(
            'abort',
            () => {
              const reason = controller.signal.reason;
              reject(reason instanceof Error ? reason : new Error('GEMINI_TIMEOUT'));
            },
            { once: true },
          );
        });

        timer = setTimeout(() => {
          controller.abort(new Error('GEMINI_TIMEOUT'));
        }, timeoutMs);

        const result = await Promise.race([fn(controller.signal), abortPromise]);
        return result;
      } catch (err) {
        lastError = err;
        if (isNonRetryableGeminiError(err) || attempt === maxAttempts - 1) {
          throw err;
        }
        logStructured('WARNING', 'gemini_call_retry', {
          operation: operationName,
          attempt: attempt + 1,
          errorType: err instanceof Error ? err.message : 'unknown_error',
        });
      } finally {
        if (timer !== undefined) {
          clearTimeout(timer);
        }
      }
    }
    throw lastError;
  }
}

export const geminiService = new GeminiServiceManager();
