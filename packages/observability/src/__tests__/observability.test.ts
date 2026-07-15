import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { createLogger } from '../logger';
import { EnvValidationError, validateEnv } from '../env';

describe('createLogger', () => {
  it('emits structured JSON lines with service and level', () => {
    const lines: string[] = [];
    const logger = createLogger({ service: 'api', sink: (l) => lines.push(l) });
    logger.info('started', { port: 4001 });

    expect(lines).toHaveLength(1);
    const parsed = JSON.parse(lines[0]!) as Record<string, unknown>;
    expect(parsed.level).toBe('info');
    expect(parsed.service).toBe('api');
    expect(parsed.msg).toBe('started');
    expect(parsed.port).toBe(4001);
    expect(typeof parsed.ts).toBe('string');
  });

  it('filters events below the configured level', () => {
    const lines: string[] = [];
    const logger = createLogger({ service: 'api', level: 'warn', sink: (l) => lines.push(l) });
    logger.debug('hidden');
    logger.info('hidden');
    logger.warn('shown');
    logger.error('shown');
    expect(lines).toHaveLength(2);
  });
});

describe('validateEnv', () => {
  const schema = z.object({
    PORT: z.coerce.number().int().min(1).max(65535).default(4001),
    LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
  });

  it('applies defaults for missing optional variables', () => {
    const env = validateEnv(schema, {});
    expect(env).toEqual({ PORT: 4001, LOG_LEVEL: 'info' });
  });

  it('coerces and accepts valid values', () => {
    const env = validateEnv(schema, { PORT: '8080', LOG_LEVEL: 'debug' });
    expect(env).toEqual({ PORT: 8080, LOG_LEVEL: 'debug' });
  });

  it('throws a readable error for invalid values', () => {
    expect(() => validateEnv(schema, { PORT: 'not-a-port' })).toThrow(EnvValidationError);
    expect(() => validateEnv(schema, { PORT: 'not-a-port' })).toThrow(/PORT/);
  });
});
