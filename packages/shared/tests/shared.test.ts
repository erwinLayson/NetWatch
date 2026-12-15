import { describe, expect, it } from 'vitest';
import { normalizeMacAddress, loginSchema } from '../src/index.js';

describe('shared utilities and schemas', () => {
  it('normalizes MAC addresses across formats', () => {
    expect(normalizeMacAddress('00-eb-d8-ba-3f-96')).toBe('00:EB:D8:BA:3F:96');
    expect(normalizeMacAddress('00eb.d8ba.3f96')).toBe('00:EB:D8:BA:3F:96');
    expect(normalizeMacAddress('FF:FF:FF:FF:FF:FF')).toBeNull();
    expect(normalizeMacAddress('00:00:00:00:00:00')).toBeNull();
    expect(normalizeMacAddress('invalid')).toBeNull();
  });

  it('validates login payloads', () => {
    expect(loginSchema.safeParse({ email: 'admin@netwatch.local', password: 'secret123' }).success).toBe(true);
    expect(loginSchema.safeParse({ email: 'not-an-email', password: '123' }).success).toBe(false);
  });
});
