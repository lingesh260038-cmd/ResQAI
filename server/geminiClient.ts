import {createHash} from 'crypto';
import {GoogleGenAI} from '@google/genai';
import {getServerConfig, logStructured} from './config.ts';

interface CacheEntry {
  value: string;
  createdAt: number;
}

const MAX_CACHE_ENTRIES = 64;
const REQUEST_TIMEOUT_MS = 18_000;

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

  getDailyUsage(): {used: number; limit: number} {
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
          'User-Agent': 'aistudio-build',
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

  getCached(key: string): string | null {
    const entry = this.cache.get(key);
    if (!entry) return null;
    // Refresh LRU order
    this.cache.delete(key);
    this.cache.set(key, entry);
    return entry.value;
  }

  setCached(key: string, value: string): void {
    if (this.cache.size >= MAX_CACHE_ENTRIES) {
      const oldestKey = this.cache.keys().next().value;
      if (oldestKey !== undefined) {
        this.cache.delete(oldestKey);
      }
    }
    this.cache.set(key, {value, createdAt: Date.now()});
  }

  consumeQuotaOrThrow(): void {
    this.resetIfNewDay();
    const limit = getServerConfig().maxDailyAiCalls;
    if (this.dailyCount >= limit) {
      throw new Error('DAILY_AI_QUOTA_REACHED');
    }
    this.dailyCount += 1;
  }

  async withTimeoutAndRetry<T>(operationName: string, fn: () => Promise<T>): Promise<T> {
    let lastError: unknown;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const result = await Promise.race([
          fn(),
          new Promise<never>((_, reject) => {
            setTimeout(() => reject(new Error('GEMINI_TIMEOUT')), REQUEST_TIMEOUT_MS);
          }),
        ]);
        return result;
      } catch (err) {
        lastError = err;
        logStructured('WARNING', 'gemini_call_retry', {
          operation: operationName,
          attempt: attempt + 1,
          errorType: err instanceof Error ? err.message : 'unknown_error',
        });
      }
    }
    throw lastError;
  }
}

export const geminiService = new GeminiServiceManager();
