import { describe, it, expect } from 'vitest';
import { ALL_EVENT_TYPES, ALL_TIMEOUT_REASONS, SCAN_CHECK_PRIORITY, SCANNER_PRESETS } from '../src/index.ts';

describe('scanner shared types', () => {
  it('exposes new audit event types and timeout reasons', () => {
    expect(ALL_EVENT_TYPES).toContain('SCAN_SESSION_ENDED');
    expect(ALL_EVENT_TYPES).toContain('SCANNER_CONFIG_CHANGED');
    expect(ALL_TIMEOUT_REASONS).toEqual([...SCAN_CHECK_PRIORITY, 'UNSTEADY', 'TEXT_UNREADABLE']);
    expect(SCANNER_PRESETS.RECOMMENDED.timeoutSeconds).toBe(25);
  });
});
