import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import type { ScanResponse, Side } from '@ntupeak/shared';
import { loadSession } from '../api/session.ts';
import { loadScanResults, saveScanResults, type ScanResults } from './scanResults.ts';

export interface ScanResultsStore {
  /** Results for the current application (read from sessionStorage, so they survive a reload). */
  results: ScanResults;
  /** Object URLs of this tab's captured photos; absent after a reload. */
  images: Partial<Record<Side, string>>;
  /** Stores a side's new result and photo (revoking the photo it replaces); returns the updated results. */
  record(side: Side, response: ScanResponse, image: Blob): ScanResults;
  /** Marks a side confirmed; returns the updated results. */
  markConfirmed(side: Side): ScanResults;
  /** Revokes every photo URL (called when the scan/confirm part of the journey is done). */
  releaseImages(): void;
}

const Ctx = createContext<ScanResultsStore | null>(null);

const appId = () => loadSession()?.id ?? '';

/** Keeps the latest scan result and photo per side between the scan and confirm steps. */
export function ScanResultsProvider({ children }: { children: ReactNode }) {
  const images = useRef<Partial<Record<Side, string>>>({});
  const [, setVersion] = useState(0); // bumped after each change to re-render consumers
  const bump = useCallback(() => setVersion((v) => v + 1), []);

  const releaseImages = useCallback(() => {
    for (const url of Object.values(images.current)) URL.revokeObjectURL(url);
    images.current = {};
    bump();
  }, [bump]);

  useEffect(() => () => {
    for (const url of Object.values(images.current)) URL.revokeObjectURL(url);
    images.current = {};
  }, []);

  const record = useCallback((side: Side, response: ScanResponse, image: Blob) => {
    const old = images.current[side];
    if (old) URL.revokeObjectURL(old);
    images.current = { ...images.current, [side]: URL.createObjectURL(image) };
    const id = appId();
    const next: ScanResults = { ...loadScanResults(id), [side]: { response, confirmed: false } };
    saveScanResults(id, next);
    bump();
    return next;
  }, [bump]);

  const markConfirmed = useCallback((side: Side) => {
    const id = appId();
    const current = loadScanResults(id);
    const r = current[side];
    const next: ScanResults = r ? { ...current, [side]: { ...r, confirmed: true } } : current;
    saveScanResults(id, next);
    bump();
    return next;
  }, [bump]);

  // Re-read on every render, so a new application in the same tab never sees an old one's results.
  const value: ScanResultsStore = {
    results: loadScanResults(appId()), images: { ...images.current }, record, markConfirmed, releaseImages,
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useScanResults(): ScanResultsStore {
  const store = useContext(Ctx);
  if (!store) throw new Error('useScanResults must be used inside <ScanResultsProvider>');
  return store;
}
