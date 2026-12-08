import { describe, expect, it } from 'vitest';
import type { ScanCheck, ScannerConfig } from '@ntupeak/shared';
import { createScanSession, timeoutReasonFrom } from '../src/scan/scanSession';

const cfg = (over: Partial<ScannerConfig> = {}): ScannerConfig => ({
  version: 3, timeoutSeconds: 10, timerStart: 'FIRST_DETECT', manualCaptureAfterTimeouts: 2, showTimeoutReason: true, ...over,
});
const mk = (c: ScannerConfig, forcedFault: ScanCheck | null = null) =>
  createScanSession({ side: 'front', config: c, forcedFault, sessionNo: 2, openedAtMs: 1000 });

describe('scanSession', () => {
  it('FIRST_DETECT timer does not run while card not in frame', () => {
    const s = mk(cfg());
    for (let t = 1000; t <= 60000; t += 200) expect(s.onFrame('NOT_IN_FRAME', t)).toBe('WAIT');
    expect(s.onFrame('BLUR', 61000)).toBe('WAIT'); // timer starts here
    expect(s.onFrame('BLUR', 70999)).toBe('WAIT');
    expect(s.onFrame('BLUR', 71000)).toBe('TIMEOUT');
  });

  it('CAMERA_OPEN timer times out with card never shown → NOT_IN_FRAME', () => {
    const s = mk(cfg({ timerStart: 'CAMERA_OPEN' }));
    expect(s.onFrame('NOT_IN_FRAME', 5000)).toBe('WAIT');
    expect(s.onFrame('NOT_IN_FRAME', 11000)).toBe('TIMEOUT');
    const r = s.finish('TIMEOUT', null, 11000, '1280x720');
    expect(r.timeoutReason).toBe('NOT_IN_FRAME');
    expect(r.detectedAfterMs).toBeNull();
    expect(r.durationMs).toBe(10000);
    expect(r.checkFailCounts.NOT_IN_FRAME).toBe(2);
    expect(r.configVersion).toBe(3);
    expect(r.sessionNo).toBe(2);
    expect(r.cameraResolution).toBe('1280x720');
  });

  it('glare-dominated session times out with GLARE', () => {
    const s = mk(cfg({ timerStart: 'CAMERA_OPEN' }));
    s.onFrame('NOT_IN_FRAME', 1000);
    for (let t = 2000; t < 8000; t += 500) s.onFrame('GLARE', t);
    s.onFrame('BLUR', 8500);
    expect(s.onFrame('GLARE', 11000)).toBe('TIMEOUT');
    const r = s.finish('TIMEOUT', null, 11000, null);
    expect(r.timeoutReason).toBe('GLARE');
    expect(r.detectedAfterMs).toBe(1000);
    expect(r.captureMode).toBeNull();
  });

  it('mostly passing but never steady → UNSTEADY', () => {
    const s = mk(cfg({ timerStart: 'CAMERA_OPEN' }));
    let out = 'WAIT';
    for (let i = 0; i < 20 && out === 'WAIT'; i++) {
      // pass frames are broken up every 600 ms so auto-capture never completes
      out = s.onFrame(i % 2 === 1 ? 'BLUR' : null, 1000 + i * 600);
    }
    expect(out).toBe('TIMEOUT');
    expect(s.finish('TIMEOUT', null, 12000, null).timeoutReason).toBe('UNSTEADY');
  });

  it('tie broken by priority', () => {
    expect(timeoutReasonFrom({ NOT_IN_FRAME: 0, TOO_DARK: 0, TOO_BRIGHT: 3, GLARE: 3, BLUR: 3 }, 0, 9)).toBe('TOO_BRIGHT');
    expect(timeoutReasonFrom({ NOT_IN_FRAME: 0, TOO_DARK: 0, TOO_BRIGHT: 0, GLARE: 0, BLUR: 0 }, 0, 0)).toBe('NOT_IN_FRAME');
    expect(timeoutReasonFrom({ NOT_IN_FRAME: 0, TOO_DARK: 0, TOO_BRIGHT: 0, GLARE: 7, BLUR: 0 }, 3, 10)).toBe('UNSTEADY');
    expect(timeoutReasonFrom({ NOT_IN_FRAME: 0, TOO_DARK: 0, TOO_BRIGHT: 0, GLARE: 7, BLUR: 0 }, 2, 9)).toBe('GLARE');
  });

  it('forced fault overrides passing frames', () => {
    const s = mk(cfg({ timerStart: 'CAMERA_OPEN' }), 'TOO_DARK');
    for (let t = 1000; t < 11000; t += 500) expect(s.onFrame(null, t)).toBe('WAIT');
    expect(s.onFrame(null, 11000)).toBe('TIMEOUT');
    const r = s.finish('TIMEOUT', null, 11000, null);
    expect(r.timeoutReason).toBe('TOO_DARK');
    expect(r.forcedFault).toBe('TOO_DARK');
  });

  it('forced NOT_IN_FRAME under FIRST_DETECT still times out (timer starts at camera open)', () => {
    const s = mk(cfg({ timerStart: 'FIRST_DETECT', timeoutSeconds: 10 }), 'NOT_IN_FRAME');
    expect(s.deadlineMs).toBe(11000);
    for (let t = 1000; t < 11000; t += 200) expect(s.onFrame(null, t)).toBe('WAIT');
    expect(s.onFrame(null, 11000)).toBe('TIMEOUT');
    const r = s.finish('TIMEOUT', null, 11000, null);
    expect(r.timeoutReason).toBe('NOT_IN_FRAME');
    expect(r.forcedFault).toBe('NOT_IN_FRAME');
  });

  it('a read asked for on the deadline frame wins over timeout', () => {
    const s = mk(cfg({ timerStart: 'CAMERA_OPEN', timeoutSeconds: 5 }));
    expect(s.onFrame(null, 5000)).toBe('WAIT'); // hold begins
    expect(s.onFrame(null, 6000)).toBe('READ'); // deadline (1000+5000=6000) and hold complete same frame
    expect(s.onFrame(null, 7000)).toBe('WAIT'); // past the deadline, but the read is pending
    s.textRead();
    expect(s.ended).toBe(true);
    const r = s.finish('SUCCESS', 'AUTO', 7000, null);
    expect(r.action).toBe('SUCCESS');
    expect(r.timeoutReason).toBeNull();
    expect(r.captureMode).toBe('AUTO');
  });

  it('frames after end are ignored', () => {
    const s = mk(cfg({ timerStart: 'CAMERA_OPEN' }));
    expect(s.onFrame('BLUR', 20000)).toBe('TIMEOUT');
    expect(s.ended).toBe(true);
    expect(s.onFrame('BLUR', 21000)).toBe('WAIT');
    expect(s.finish('TIMEOUT', null, 21000, null).checkFailCounts.BLUR).toBe(1);
  });

  it('finish twice throws', () => {
    const s = mk(cfg());
    s.finish('CANCELLED', null, 2000, null);
    expect(() => s.finish('CANCELLED', null, 3000, null)).toThrow();
  });

  it('SUCCESS without a capture mode throws', () => {
    const s = mk(cfg());
    expect(() => s.finish('SUCCESS', null, 2000, null)).toThrow(/captureMode/);
    expect(s.finish('SUCCESS', 'MANUAL', 2000, null).captureMode).toBe('MANUAL'); // the failed call did not end the session
  });

  it('exposes the deadline once the timer runs', () => {
    const s = mk(cfg({ timeoutSeconds: 10 }));
    expect(s.deadlineMs).toBeNull(); // FIRST_DETECT: not started
    s.onFrame('NOT_IN_FRAME', 1500);
    expect(s.deadlineMs).toBeNull();
    s.onFrame('GLARE', 2000);
    expect(s.deadlineMs).toBe(12000);
    expect(mk(cfg({ timerStart: 'CAMERA_OPEN', timeoutSeconds: 5 })).deadlineMs).toBe(6000);
  });

  it('report has no timeoutReason on success', () => {
    const s = mk(cfg());
    s.onFrame(null, 1000);
    const r = s.finish('SUCCESS', 'AUTO', 2000, '640x480');
    expect(r.timeoutReason).toBeNull();
    expect(r.captureMode).toBe('AUTO');
    expect(r.detectedAfterMs).toBe(0);
    expect(r.framesAnalysed).toBe(1);
  });

  describe('text read gate', () => {
    it('asks for one read after the hold, then waits while it is pending', () => {
      const s = mk(cfg({ timerStart: 'CAMERA_OPEN', timeoutSeconds: 30 }));
      expect(s.onFrame(null, 1000)).toBe('WAIT');
      expect(s.onFrame(null, 2000)).toBe('READ');
      expect(s.reading).toBe(true);
      expect(s.onFrame(null, 3000)).toBe('WAIT');
      expect(s.onFrame(null, 4000)).toBe('WAIT');
      s.textRead();
      expect(s.reading).toBe(false);
      expect(s.ended).toBe(true);
    });

    it('an unreadable still restarts the hold and keeps scanning', () => {
      const s = mk(cfg({ timerStart: 'CAMERA_OPEN', timeoutSeconds: 30 }));
      s.onFrame(null, 1000);
      expect(s.onFrame(null, 2000)).toBe('READ');
      s.textUnreadable();
      expect(s.ended).toBe(false);
      expect(s.onFrame(null, 2200)).toBe('WAIT'); // new hold starts
      expect(s.onFrame(null, 3200)).toBe('READ');
    });

    it('times out as TEXT_UNREADABLE when the picture passed but the text never read', () => {
      const s = mk(cfg({ timerStart: 'CAMERA_OPEN', timeoutSeconds: 5 }));
      let t = 1000;
      for (; t < 6000; t += 200) {
        if (s.onFrame(null, t) === 'READ') s.textUnreadable();
      }
      expect(s.onFrame(null, 6000)).toBe('TIMEOUT');
      expect(s.finish('TIMEOUT', null, 6000, null).timeoutReason).toBe('TEXT_UNREADABLE');
    });

    it('a read that fails after the deadline times out on the next frame', () => {
      const s = mk(cfg({ timerStart: 'CAMERA_OPEN', timeoutSeconds: 5 }));
      s.onFrame(null, 5000);
      expect(s.onFrame(null, 6000)).toBe('READ');
      expect(s.onFrame(null, 6400)).toBe('WAIT');
      s.textUnreadable();
      expect(s.onFrame(null, 6600)).toBe('TIMEOUT');
    });

    it('textRead / textUnreadable do nothing when no read is pending', () => {
      const s = mk(cfg({ timerStart: 'CAMERA_OPEN' }));
      s.textRead();
      s.textUnreadable();
      expect(s.ended).toBe(false);
      expect(s.onFrame(null, 1000)).toBe('WAIT');
    });
  });
});
