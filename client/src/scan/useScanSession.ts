import { useCallback, useEffect, useRef, useState } from 'react';
import {
  SCANNER_PRESETS,
  type CaptureMode, type QualityMetrics, type ScanCheck, type ScannerSettingsResponse, type ScanSessionReport,
  type Side, type TimeoutReason,
} from '@ntupeak/shared';
import { useApi } from '../apply/ApiContext.tsx';
import { coachingKeyFor, firstFailingCheck, type CoachingKey } from './coaching';
import { createCoachingView, type ScanVisual } from './coachingDisplay';
import { textReadable } from './previewOcr';
import { measureQuality, type Rect } from './quality';
import { createScanSession, type ScanSession } from './scanSession';
import type { Camera } from './useCamera.ts';

/** Analysis tick (~5 fps). */
export const TICK_MS = 200;
/** The thin "time running out" line only shows in the last 10 s. */
const END_BAR_MS = 10_000;

/** Used when GET scanner-settings fails: never block scanning (Review Focus 8). */
export const FALLBACK_SETTINGS: ScannerSettingsResponse = {
  config: { ...SCANNER_PRESETS.RECOMMENDED, version: 0 }, forcedFault: null,
};

export interface ScanView {
  visual: ScanVisual;
  coachKey: CoachingKey | null;
  /** Share of the last 10 s still left (1 → 0), or null when the end bar is hidden. */
  endFraction: number | null;
}

/** How long "Move closer so the text is sharp" stays up after a failed text read. */
export const TEXT_HINT_MS = 2000;
const TEXT_READ_LIMIT_MS = 8_000;

const LOOKING: ScanView = { visual: 'looking', coachKey: null, endFraction: null };

interface Running {
  session: ScanSession; view: ReturnType<typeof createCoachingView>; settings: ScannerSettingsResponse;
  /** Until when the failed-read hint shows (ms), 0 when none. */
  textHintUntil: number;
}

export type ReadText = (image: Blob, side: Side) => Promise<boolean | Blob>;

/**
 * Scan-session lifecycle for one side: settings fetch (with fallback), one session at a time while
 * the camera is ready, the ~5 fps analysis loop, timeout handling and exactly one report per session.
 *
 * Settings are fetched again before every session the scanner starts (first open, Try again, camera
 * back, tab visible again): a preset applied in the console or a forced fault used up on the server
 * takes effect from the next scan attempt, without leaving the screen. Each fetch result is used by
 * at most one started session; a failed fetch falls back to Recommended v0 and never blocks.
 *
 * Loop: a 200 ms interval (not requestAnimationFrame, which browsers pause in background tabs) is the
 * clock. Every tick calls `session.onFrame`, even with no frame: when `grabFrame()` returns null the
 * tick counts as NOT_IN_FRAME, so the timer still runs out on time once it has started (and a
 * CAMERA_OPEN timer always does). measureQuality is synchronous, so analysis can't lag behind a tick.
 */
export function useScanSession({ side, camera, guideFor, onCaptured, readText = textReadable }: {
  side: Side;
  camera: Camera;
  /** Guide box in the analysed frame's pixels. */
  guideFor: (frameW: number, frameH: number) => Rect;
  /** Called once after an AUTO capture (session already reported), with the still whose text was read. */
  onCaptured: (quality: QualityMetrics | null, image: Blob) => void;
  /**
   * Auto-capture gate: once the picture has passed for the whole hold, a still is grabbed and only
   * captured if this says its text can be read. If the reader itself fails (e.g. the OCR engine can't
   * load or respond in time), the still is captured anyway — the server reads it, so scanning is never blocked by it.
   */
  readText?: ReadText;
}) {
  const api = useApi();
  // `gen` asks for a fresh fetch; `fetched` is the newest result and the request it answers.
  const [gen, setGen] = useState(0);
  const [fetched, setFetched] = useState<{ gen: number; value: ScannerSettingsResponse } | null>(null);
  const settings = fetched?.value ?? null;
  const usedGen = useRef(-1); // the fetch a started session already used
  const [timeoutsBySide, setTimeoutsBySide] = useState<Partial<Record<Side, number>>>({});
  const [timedOut, setTimedOut] = useState<{ reason: TimeoutReason | null } | null>(null);
  const [stopped, setStopped] = useState(false); // a SUCCESS ended scanning; retry() resumes
  const [running, setRunning] = useState(false);
  const [restart, setRestart] = useState(0);
  const [view, setView] = useState<ScanView>(LOOKING);

  const timeouts = timeoutsBySide[side] ?? 0;
  const runningRef = useRef<Running | null>(null);
  const lastQuality = useRef<QualityMetrics | null>(null);
  // Latest values for the interval/unmount callbacks.
  const latest = useRef({ api, side, camera, guideFor, onCaptured, readText, settings, timeouts });
  latest.current = { api, side, camera, guideFor, onCaptured, readText, settings, timeouts };

  useEffect(() => {
    let live = true;
    api.scannerSettings().then(
      (s) => { if (live) setFetched({ gen, value: s }); },
      (e: unknown) => {
        console.warn('scanner settings unavailable, using Recommended', e);
        if (live) setFetched({ gen, value: FALLBACK_SETTINGS });
      },
    );
    return () => { live = false; };
  }, [api, gen]);

  const report = useCallback((r: ScanSessionReport, keepalive = false) => {
    const { api: a } = latest.current;
    (keepalive ? a.reportScanSession(r, { keepalive: true }) : a.reportScanSession(r))
      .catch((e: unknown) => console.warn('scan session report failed', e));
  }, []);

  const open = useCallback((): Running => {
    const { side: s, settings: st, timeouts: n } = latest.current;
    const cfg = st ?? FALLBACK_SETTINGS;
    lastQuality.current = null;
    return {
      session: createScanSession({
        side: s, config: cfg.config, forcedFault: cfg.forcedFault, sessionNo: n + 1, openedAtMs: Date.now(),
      }),
      view: createCoachingView(),
      settings: cfg,
      textHintUntil: 0,
    };
  }, []);

  /** Ends the running session as CANCELLED (keepalive report). No-op when nothing is running. */
  const cancel = useCallback(() => {
    const cur = runningRef.current;
    runningRef.current = null;
    if (!cur || cur.session.ended) return;
    report(cur.session.finish('CANCELLED', null, Date.now(), latest.current.camera.resolution), true);
  }, [report]);

  // Start a session whenever the camera is ready and nothing blocks it, using settings fetched for it:
  // if the newest fetch was already used by an earlier session, ask for a new one and start once it lands.
  const cameraReady = camera.state === 'ready';
  useEffect(() => {
    if (!cameraReady || timedOut || stopped || runningRef.current) return;
    if (!fetched || fetched.gen !== gen) return; // a fetch is in flight
    if (usedGen.current === gen) { setGen(gen + 1); return; }
    usedGen.current = gen;
    runningRef.current = open();
    setView(LOOKING);
    setRunning(true);
  }, [cameraReady, fetched, gen, timedOut, stopped, restart, open]);

  // Camera lost mid-session (track ended, stream reopening): end the session; a new one starts when
  // the camera is ready again, so nothing is analysed on a dead track.
  useEffect(() => {
    if (cameraReady || !runningRef.current) return;
    cancel();
    setRunning(false);
  }, [cameraReady, cancel]);

  // Analysis loop.
  useEffect(() => {
    if (!running) return;
    const tick = () => {
      const cur = runningRef.current;
      if (!cur || cur.session.ended) return;
      const { camera: cam, guideFor: guide } = latest.current;
      const st = cur.settings;
      const now = Date.now();
      const frame = cam.grabFrame();
      let check: ScanCheck | null = 'NOT_IN_FRAME';
      if (frame) {
        const q = measureQuality(frame, guide(frame.width, frame.height));
        lastQuality.current = q;
        check = firstFailingCheck(q);
      }
      const outcome = cur.session.onFrame(check, now);
      if (outcome === 'READ') void readStill(cur, lastQuality.current);
      if (outcome === 'TIMEOUT') {
        runningRef.current = null;
        const r = cur.session.finish('TIMEOUT', null, now, cam.resolution);
        report(r);
        setRunning(false);
        setTimeoutsBySide((m) => ({ ...m, [r.side]: (m[r.side] ?? 0) + 1 }));
        setTimedOut({ reason: st.config.showTimeoutReason ? r.timeoutReason : null });
        setView(LOOKING);
        return;
      }
      // Coaching follows what the session counts (a forced fault overrides the live frame).
      const effective = st.forcedFault ?? check;
      // Corner colour and pill come from the debounced view, never straight from one frame.
      const stable = cur.view.update(effective === null ? null : coachingKeyFor(effective), now);
      let visual: ScanVisual = stable.visual;
      let coachKey: CoachingKey | null = stable.coachKey;
      if (cur.session.reading) { visual = 'reading'; coachKey = null; }
      else if (now < cur.textHintUntil) { visual = 'adjust'; coachKey = 'coach.text'; }
      const deadline = cur.session.deadlineMs;
      const left = deadline === null ? null : deadline - now;
      const next: ScanView = {
        visual,
        coachKey,
        endFraction: left !== null && left <= END_BAR_MS ? Math.max(0, left / END_BAR_MS) : null,
      };
      setView((v) => (v.visual === next.visual && v.coachKey === next.coachKey && v.endFraction === next.endFraction ? v : next));
    };
    /** Grabs a still and reads its text; captures that still if it reads, else scanning goes on. */
    const readStill = async (cur: Running, quality: QualityMetrics | null) => {
      const { camera: cam, side: s, guideFor: guide, readText: read } = latest.current;
      const stillCurrent = () => runningRef.current === cur && !cur.session.ended;
      let image: Blob;
      try {
        image = await cam.capture(guide); // cropped to the card: the reader looks for the MRZ at the card's foot
      } catch {
        if (stillCurrent()) cur.session.textUnreadable();
        return;
      }
      let ok: boolean | Blob;
      let readTimer: ReturnType<typeof setTimeout> | undefined;
      try {
        const deadline = new Promise<never>((_, reject) => {
          readTimer = setTimeout(() => reject(new Error('text reader timed out')), TEXT_READ_LIMIT_MS);
        });
        ok = await Promise.race([read(image, s), deadline]);
      } catch (e) {
        if (stillCurrent()) console.warn('text reader unavailable, capturing without the text check', e);
        ok = true;
      } finally {
        clearTimeout(readTimer);
      }
      if (!stillCurrent()) return; // timed out, cancelled or left while reading
      if (!ok) {
        cur.session.textUnreadable();
        cur.textHintUntil = Date.now() + TEXT_HINT_MS;
        return;
      }
      cur.session.textRead();
      runningRef.current = null;
      report(cur.session.finish('SUCCESS', 'AUTO', Date.now(), cam.resolution));
      setRunning(false);
      setStopped(true);
      setView({ visual: 'done', coachKey: null, endFraction: null });
      latest.current.onCaptured(quality, ok === true ? image : ok);
    };
    const id = setInterval(tick, TICK_MS);
    return () => clearInterval(id);
  }, [running, report]);

  // Leaving: unmount, page hide or app switch (tab hidden) while a session runs → one CANCELLED report
  // (keepalive). Coming back (bfcache restore / tab visible again) starts a fresh session.
  useEffect(() => {
    const onHide = () => { if (runningRef.current) { cancel(); setRunning(false); } };
    const onShow = (e: PageTransitionEvent) => { if (e.persisted) setRestart((n) => n + 1); };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') onHide(); else setRestart((n) => n + 1);
    };
    window.addEventListener('pagehide', onHide);
    window.addEventListener('pageshow', onShow);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('pagehide', onHide);
      window.removeEventListener('pageshow', onShow);
      document.removeEventListener('visibilitychange', onVisibility);
      cancel();
    };
  }, [cancel]);

  /**
   * Ends scanning with a SUCCESS report for a manual photo or an upload. Finishes the running session,
   * or — from the timeout sheet or the camera-denied fallback — a fresh one that ends at once
   * (UPLOAD: framesAnalysed 0, no camera resolution). Returns the newest quality measurement.
   */
  const finishSuccess = useCallback((mode: Exclude<CaptureMode, 'AUTO'>): QualityMetrics | null => {
    const cur = runningRef.current && !runningRef.current.session.ended ? runningRef.current : open();
    runningRef.current = null;
    const { camera: cam, guideFor: guide } = latest.current;
    if (mode === 'MANUAL') {
      const frame = cam.grabFrame();
      if (frame) lastQuality.current = measureQuality(frame, guide(frame.width, frame.height));
    }
    report(cur.session.finish('SUCCESS', mode, Date.now(), mode === 'UPLOAD' ? null : cam.resolution));
    setRunning(false);
    setStopped(true);
    setTimedOut(null);
    setView({ visual: 'done', coachKey: null, endFraction: null });
    return mode === 'MANUAL' ? lastQuality.current : null;
  }, [open, report]);

  /** Closes the timeout sheet / resumes after a failed capture: a new session starts. */
  const retry = useCallback(() => {
    setTimedOut(null);
    setStopped(false);
    setView(LOOKING);
    setRestart((n) => n + 1);
  }, []);

  const manualAfter = settings?.config.manualCaptureAfterTimeouts ?? null;
  return {
    settings,
    view,
    timedOut,
    timeouts,
    manualAvailable: manualAfter !== null && timeouts >= manualAfter,
    finishSuccess,
    retry,
  };
}
