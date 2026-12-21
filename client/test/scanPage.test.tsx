import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import {
  SCANNER_PRESETS, type QualityMetrics, type ScanCheck, type ScanResponse, type ScannerConfig, type ScannerSettingsResponse,
} from '@ntupeak/shared';
import { createMockApi, type MockApi } from '../src/api/mock.ts';
import { ApiProvider } from '../src/apply/ApiContext.tsx';
import { ApplyRoutes } from '../src/apply/ApplyRoutes.tsx';
import { saveSession, loadSession } from '../src/api/session.ts';
import { loadScanResults } from '../src/apply/scanResults.ts';
import { t } from '../src/i18n/t.ts';
import { ScanPage } from '../src/scan/ScanPage.tsx';
import { useCamera, type Camera, type CameraState } from '../src/scan/useCamera.ts';
import { measureQuality } from '../src/scan/quality.ts';
import { textReadable } from '../src/scan/previewOcr.ts';

vi.mock('../src/scan/useCamera.ts', () => ({ useCamera: vi.fn() }));
vi.mock('../src/scan/quality.ts', () => ({ measureQuality: vi.fn() }));
vi.mock('../src/scan/previewOcr.ts', () => ({ textReadable: vi.fn(async () => true), warmTextReader: vi.fn() }));

const PASS: QualityMetrics = { luminance: 128, glareRatio: 0, blurVariance: 500, cardInFrame: true };
const DARK: QualityMetrics = { ...PASS, luminance: 20 };
const GLARE: QualityMetrics = { ...PASS, glareRatio: 0.2 };

const FRAME = { width: 640, height: 360, data: new Uint8ClampedArray(640 * 360 * 4) } as unknown as ImageData;
const BLOB = new Blob(['jpeg'], { type: 'image/jpeg' });

const RESPONSE: ScanResponse = {
  attemptNo: 1, attemptsLeft: 2, merged: {}, lowConfidence: [], sideStatus: 'OK', rescanReason: null,
};

let cam: Camera;
function setCamera(state: CameraState, frame: ImageData | null = FRAME) {
  cam = {
    videoRef: { current: null },
    state,
    resolution: state === 'ready' ? '1920x1080' : null,
    grabFrame: vi.fn(() => (state === 'ready' ? frame : null)),
    capture: vi.fn(async () => BLOB),
  };
}
const setQuality = (m: QualityMetrics) => vi.mocked(measureQuality).mockReturnValue(m);

function apiWith(config: Partial<ScannerConfig> = {}, forcedFault: ScanCheck | null = null): MockApi {
  const api = createMockApi();
  api.scannerSettings = vi.fn(async () => ({
    config: { version: 7, ...SCANNER_PRESETS.RECOMMENDED, timeoutSeconds: 5, ...config }, forcedFault,
  }));
  api.scan = vi.fn(async () => RESPONSE);
  vi.spyOn(api, 'reportScanSession');
  return api;
}

function renderScan(api: MockApi, props: { lastResponse?: ScanResponse; side?: 'front' | 'back' | 'page' } = {}) {
  const { side = 'front', ...rest } = props;
  const onResult = vi.fn();
  const view = render(
    <StrictMode>
      <MemoryRouter>
        <ApiProvider api={api}>
          <ScanPage side={side} onResult={onResult} {...rest} />
        </ApiProvider>
      </MemoryRouter>
    </StrictMode>,
  );
  return { onResult, ...view };
}

const advance = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const settle = () => advance(0);
const dialog = () => screen.queryByRole('dialog');

beforeEach(() => {
  vi.useFakeTimers();
  vi.mocked(useCamera).mockImplementation(() => cam);
  setCamera('ready');
  setQuality(PASS);
  vi.mocked(textReadable).mockReset().mockResolvedValue(true);
});
afterEach(() => {
  cleanup();
  sessionStorage.clear();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.mocked(measureQuality).mockReset();
});

describe('ScanPage', () => {
  it('shows coaching message for tooDark', async () => {
    setQuality(DARK);
    renderScan(apiWith());
    await settle();
    expect(screen.getByText(t('scan.title.front'))).toBeTruthy();
    expect(screen.queryByText(t('coach.tooDark'))).toBeNull();
    await advance(1000);
    expect(screen.getByText(t('coach.tooDark'))).toBeTruthy();
  });

  it('alternating pass/fail frames keep the frame state and pill steady', async () => {
    let n = 0;
    vi.mocked(measureQuality).mockImplementation(() => (n++ % 2 ? PASS : GLARE));
    const { container } = renderScan(apiWith());
    await settle();
    const seen = new Set<string>();
    for (let i = 0; i < 20; i++) {
      await advance(200);
      seen.add(`${container.querySelector('.cam')!.getAttribute('data-state')}|${screen.getByRole('status').textContent}`);
    }
    expect([...seen]).toEqual([`looking|${t('scan.looking')}`]);
  });

  it('auto-captures and uploads once when passing', async () => {
    const api = apiWith();
    const { onResult } = renderScan(api);
    await settle();
    await advance(1400);
    expect(api.scan).toHaveBeenCalledTimes(1);
    expect(api.scan).toHaveBeenCalledWith('front', BLOB, PASS);
    expect(api.reports).toHaveLength(1);
    expect(api.reports[0]).toMatchObject({
      side: 'front', action: 'SUCCESS', captureMode: 'AUTO', sessionNo: 1, configVersion: 7, cameraResolution: '1920x1080',
    });
    expect(onResult).toHaveBeenCalledWith(RESPONSE, BLOB);
    await advance(5000);
    expect(api.scan).toHaveBeenCalledTimes(1);
    expect(api.reports).toHaveLength(1);
  });

  it('snaps only once the text on the still reads: the read still is what gets uploaded', async () => {
    const api = apiWith({ timeoutSeconds: 30 });
    const stills = [new Blob(['still-1']), new Blob(['still-2'])];
    vi.mocked(cam.capture).mockImplementationOnce(async () => stills[0]).mockImplementationOnce(async () => stills[1]);
    vi.mocked(textReadable).mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    const { container } = renderScan(api);
    await settle();
    await advance(1400); // hold done → first still can't be read
    expect(textReadable).toHaveBeenCalledWith(stills[0], 'front');
    expect(api.scan).not.toHaveBeenCalled();
    expect(api.reports).toHaveLength(0);
    expect(screen.getByText(t('coach.text'))).toBeTruthy();
    await advance(1400); // a new hold → second still reads
    expect(textReadable).toHaveBeenCalledTimes(2);
    expect(api.scan).toHaveBeenCalledTimes(1);
    expect(api.scan).toHaveBeenCalledWith('front', stills[1], PASS);
    expect(api.reports).toHaveLength(1);
    expect(api.reports[0]).toMatchObject({ action: 'SUCCESS', captureMode: 'AUTO' });
    expect(container.querySelector('.cam')?.getAttribute('data-state')).toBe('done');
  });

  it('uploads the straightened live photo when that is the image OCR read', async () => {
    const api = apiWith();
    const corrected = new Blob(['straightened']);
    vi.mocked(textReadable).mockResolvedValueOnce(corrected);
    renderScan(api);
    await settle();
    await advance(1400);
    expect(cam.capture).toHaveBeenCalledWith(expect.any(Function));
    expect(vi.mocked(api.scan).mock.calls[0][1]).toBe(corrected);
  });

  it.each(['back', 'page'] as const)('the %s still is cropped to the card guide before it is read', async (side) => {
    const api = apiWith();
    renderScan(api, { side });
    await settle();
    await advance(1400);
    expect(cam.capture).toHaveBeenCalledWith(expect.any(Function));
    expect(textReadable).toHaveBeenCalledWith(BLOB, side);
  });

  it('shows "Reading the text…" while the read is pending', async () => {
    const api = apiWith({ timeoutSeconds: 30 });
    let finish: (ok: boolean) => void = () => {};
    vi.mocked(textReadable).mockImplementationOnce(() => new Promise((r) => { finish = r; }));
    const { container } = renderScan(api, { lastResponse: { ...RESPONSE, attemptNo: 2, attemptsLeft: 1, sideStatus: 'NEEDS_RESCAN' } });
    await settle();
    await advance(1400);
    expect(screen.getByText(t('scan.reading'))).toBeTruthy();
    expect(container.querySelector('.cam')?.getAttribute('data-state')).toBe('reading');
    await act(async () => { finish(true); });
    await settle();
    expect(api.scan).toHaveBeenCalledTimes(1);
  });

  it('times out as TEXT_UNREADABLE when the card is clear but the text never reads', async () => {
    const api = apiWith();
    vi.mocked(textReadable).mockResolvedValue(false);
    renderScan(api);
    await settle();
    await advance(5600);
    expect(api.scan).not.toHaveBeenCalled();
    expect(api.reports).toHaveLength(1);
    expect(api.reports[0]).toMatchObject({ action: 'TIMEOUT', timeoutReason: 'TEXT_UNREADABLE' });
    expect(dialog()?.textContent).toContain(t('timeout.TEXT_UNREADABLE'));
  });

  it('captures anyway when the text reader cannot load', async () => {
    const api = apiWith();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.mocked(textReadable).mockRejectedValue(new Error('CDN unreachable'));
    renderScan(api);
    await settle();
    await advance(1400);
    expect(api.scan).toHaveBeenCalledTimes(1);
    expect(api.reports[0]).toMatchObject({ action: 'SUCCESS', captureMode: 'AUTO' });
  });

  it('falls back to server OCR if the browser reader never settles', async () => {
    const api = apiWith({ timeoutSeconds: 25 });
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.mocked(textReadable).mockImplementationOnce(() => new Promise(() => {}));
    renderScan(api);
    await settle();
    await advance(12_000);
    expect(api.scan).toHaveBeenCalledTimes(1);
    expect(api.reports[0]).toMatchObject({ action: 'SUCCESS', captureMode: 'AUTO' });
  });

  it('can upload a clear photo while camera OCR is pending', async () => {
    const api = apiWith({ timeoutSeconds: 25 });
    let finish: (ok: boolean) => void = () => {};
    vi.mocked(textReadable).mockImplementationOnce(() => new Promise((r) => { finish = r; }));
    const { container } = renderScan(api, { lastResponse: { ...RESPONSE, attemptNo: 2, attemptsLeft: 1, sideStatus: 'NEEDS_RESCAN' } });
    await settle();
    await advance(1400);
    const input = container.querySelector('input[type=file]');
    expect(input).not.toBeNull();
    const file = new File(['specimen'], 'front.png', { type: 'image/png' });
    fireEvent.change(input!, { target: { files: [file] } });
    await settle();
    await act(async () => { finish(true); });
    expect(api.scan).toHaveBeenCalledTimes(1);
    expect(vi.mocked(api.scan).mock.calls[0][1]).toBe(file);
    expect(api.reports[0]).toMatchObject({ action: 'SUCCESS', captureMode: 'UPLOAD' });
  });

  it('no photo upload before 2 failed tries', async () => {
    setQuality(GLARE);
    const { container } = renderScan(apiWith());
    await settle();
    expect(container.querySelector('input[type=file]')).toBeNull();
    await advance(5200); // 1st time-out
    expect(dialog()).not.toBeNull();
    expect(container.querySelector('input[type=file]')).toBeNull();
  });

  it('after 2 time-outs the sheet and the scan screen offer "Choose a photo"', async () => {
    setQuality(GLARE);
    const api = apiWith();
    const { container } = renderScan(api);
    await settle();
    await advance(5200);
    fireEvent.click(screen.getByRole('button', { name: t('common.tryAgain') }));
    await settle();
    await advance(5400); // 2nd time-out
    expect(dialog()?.textContent).toContain(t('scan.choosePhoto'));
    expect(within(dialog()!).getByRole('button', { name: t('help.need') })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: t('common.tryAgain') }));
    await settle();
    const input = container.querySelector('input[type=file]');
    expect(input).not.toBeNull();
    const file = new File(['specimen'], 'front.png', { type: 'image/png' });
    fireEvent.change(input!, { target: { files: [file] } });
    await settle();
    expect(vi.mocked(api.scan).mock.calls[0][1]).toBe(file);
    expect(api.reports.at(-1)).toMatchObject({ action: 'SUCCESS', captureMode: 'UPLOAD' });
  });

  it('demo "skip to upload" acts as 2 failed tries: offers "Choose a photo" and upload works', async () => {
    setQuality(GLARE);
    const api = apiWith();
    const { container } = renderScan(api);
    await settle();
    expect(container.querySelector('input[type=file]')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Demo: skip to upload' }));
    await settle();
    expect(screen.queryByRole('button', { name: 'Demo: skip to upload' })).toBeNull();
    const input = container.querySelector('input[type=file]');
    expect(input).not.toBeNull();
    const file = new File(['specimen'], 'front.png', { type: 'image/png' });
    fireEvent.change(input!, { target: { files: [file] } });
    await settle();
    expect(vi.mocked(api.scan).mock.calls[0][1]).toBe(file);
    expect(api.reports.at(-1)).toMatchObject({ action: 'SUCCESS', captureMode: 'UPLOAD' });
  });

  it('the time-out sheet offers "Need help?" only after 2 failed tries', async () => {
    setQuality(GLARE);
    renderScan(apiWith());
    await settle();
    await advance(5200);
    expect(within(dialog()!).queryByRole('button', { name: t('help.need') })).toBeNull();
  });

  it('"Need help?" on the time-out sheet asks staff to call, then returns to the sheet', async () => {
    setQuality(GLARE);
    renderScan(apiWith(), { lastResponse: { ...RESPONSE, attemptNo: 1, attemptsLeft: 2, sideStatus: 'NEEDS_RESCAN' } });
    await settle();
    await advance(5200);
    fireEvent.click(within(dialog()!).getByRole('button', { name: t('help.need') }));
    expect(dialog()?.textContent).toContain(t('help.title'));
    fireEvent.click(screen.getByRole('button', { name: t('help.call') }));
    expect(dialog()?.textContent).toContain(t('help.calling'));
    fireEvent.click(screen.getByRole('button', { name: t('common.close') }));
    expect(dialog()?.textContent).toContain(t('timeout.GLARE'));
  });

  it('a scan sent back for rescan counts as a failed try', async () => {
    setQuality(GLARE);
    const { container } = renderScan(apiWith(), { lastResponse: { ...RESPONSE, attemptNo: 1, attemptsLeft: 2, sideStatus: 'NEEDS_RESCAN' } });
    await settle();
    expect(container.querySelector('input[type=file]')).toBeNull();
    await advance(5200); // 1 rescan + 1 time-out = 2
    expect(dialog()?.textContent).toContain(t('scan.choosePhoto'));
  });

  it('denied camera shows upload fallback', async () => {
    setCamera('denied');
    const api = apiWith();
    const { onResult, container } = renderScan(api);
    await settle();
    expect(screen.getByText(t('scan.cameraDenied'))).toBeTruthy();
    const input = container.querySelector('input[type=file]') as HTMLInputElement;
    expect(input.getAttribute('accept')).toBe('image/*');
    expect(input.getAttribute('capture')).toBe('environment');
    await advance(30_000);
    expect(api.reports).toHaveLength(0); // nothing chosen yet → no report
    const file = new File(['png'], 'card.png', { type: 'image/png' });
    fireEvent.change(input, { target: { files: [file] } });
    await settle();
    expect(api.scan).toHaveBeenCalledTimes(1);
    expect(vi.mocked(api.scan).mock.calls[0][1]).toBe(file);
    expect(api.reports).toHaveLength(1);
    expect(api.reports[0]).toMatchObject({ action: 'SUCCESS', captureMode: 'UPLOAD', framesAnalysed: 0 });
    expect(onResult).toHaveBeenCalledWith(RESPONSE, file);
  });

  it('upload error offers retry and keeps attempts', async () => {
    const api = apiWith();
    vi.mocked(api.scan).mockRejectedValueOnce(new Error('network down'));
    const { onResult } = renderScan(api);
    await settle();
    expect(screen.getByText(t('scan.attempt', { n: 1 }))).toBeTruthy();
    await advance(1400);
    expect(api.scan).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('alert').textContent).toContain(t('scan.sendFailed'));
    expect(screen.getByText(t('scan.attempt', { n: 1 }))).toBeTruthy(); // a failed upload is not an attempt
    expect(onResult).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: t('scan.sendAgain') }));
    await settle();
    expect(api.scan).toHaveBeenCalledTimes(2);
    expect(vi.mocked(api.scan).mock.calls[1][1]).toBe(BLOB); // same captured image
    expect(cam.capture).toHaveBeenCalledTimes(1);
    expect(api.reports).toHaveLength(1);
    expect(onResult).toHaveBeenCalledWith(RESPONSE, BLOB);
    expect(screen.getByText(t('scan.attempt', { n: 2 }))).toBeTruthy();
  });

  it('shows attempt count from last response', async () => {
    renderScan(apiWith(), { lastResponse: { ...RESPONSE, attemptNo: 2, attemptsLeft: 1, sideStatus: 'NEEDS_RESCAN' } });
    await settle();
    expect(screen.getByText(t('scan.attempt', { n: 3 }))).toBeTruthy();
  });

  it('timeout shows reason sheet and reports TIMEOUT', async () => {
    setQuality(GLARE);
    const api = apiWith();
    renderScan(api);
    await settle();
    await advance(4800);
    expect(dialog()).toBeNull();
    await advance(400);
    expect(dialog()?.textContent).toContain(t('timeout.GLARE'));
    expect(api.reports).toHaveLength(1);
    expect(api.reports[0]).toMatchObject({ action: 'TIMEOUT', timeoutReason: 'GLARE', captureMode: null, sessionNo: 1 });
    expect(api.scan).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: t('scan.manual') })).toBeNull(); // 1 timeout < 2
    fireEvent.click(screen.getByRole('button', { name: t('common.tryAgain') }));
    await settle();
    expect(dialog()).toBeNull();
    await advance(5400);
    expect(api.reports).toHaveLength(2);
    expect(api.reports[1]).toMatchObject({ action: 'TIMEOUT', sessionNo: 2 });
  });

  it('times out on time when no frames arrive', async () => {
    setCamera('ready', null); // grabFrame() keeps returning null
    const api = apiWith({ timerStart: 'CAMERA_OPEN' });
    renderScan(api);
    await settle();
    await advance(5200);
    expect(api.reports).toHaveLength(1);
    expect(api.reports[0]).toMatchObject({ action: 'TIMEOUT', timeoutReason: 'NOT_IN_FRAME' });
    expect(measureQuality).not.toHaveBeenCalled();
  });

  it('legacy settings show bare timeout message', async () => {
    setQuality(GLARE);
    const api = apiWith({ ...SCANNER_PRESETS.LEGACY_STYLE });
    renderScan(api);
    await settle();
    await advance(15_200);
    expect(dialog()?.textContent).toContain(t('timeout.legacy'));
    expect(dialog()?.textContent).not.toContain(t('timeout.GLARE'));
    expect(api.reports[0]).toMatchObject({ action: 'TIMEOUT', timeoutReason: 'GLARE' }); // still diagnosed
  });

  it('manual photo appears after 2 timeouts and reports MANUAL', async () => {
    setQuality(GLARE);
    const api = apiWith();
    renderScan(api);
    await settle();
    await advance(5200);
    expect(screen.queryByRole('button', { name: t('scan.manual') })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: t('common.tryAgain') }));
    await settle(); // the new session waits for freshly fetched settings
    await advance(5400);
    expect(api.reports).toHaveLength(2);
    expect(screen.getByRole('button', { name: t('scan.manual') })).toBeTruthy(); // on the sheet
    fireEvent.click(screen.getByRole('button', { name: t('common.tryAgain') }));
    await settle();
    expect(dialog()).toBeNull();
    await advance(1000);
    fireEvent.click(screen.getByRole('button', { name: t('scan.manual') })); // and on the scan screen
    await settle();
    expect(api.reports).toHaveLength(3);
    expect(api.reports[2]).toMatchObject({ action: 'SUCCESS', captureMode: 'MANUAL', sessionNo: 3 });
    expect(api.scan).toHaveBeenCalledTimes(1);
    expect(api.scan).toHaveBeenCalledWith('front', BLOB, GLARE);
  });

  it('manual photo from the timeout sheet reports MANUAL', async () => {
    setQuality(GLARE);
    const api = apiWith({ manualCaptureAfterTimeouts: 1 });
    renderScan(api);
    await settle();
    await advance(5200);
    fireEvent.click(screen.getByRole('button', { name: t('scan.manual') }));
    await settle();
    expect(api.reports).toHaveLength(2);
    expect(api.reports[1]).toMatchObject({ action: 'SUCCESS', captureMode: 'MANUAL', sessionNo: 2 });
    expect(api.scan).toHaveBeenCalledTimes(1);
  });

  it('manual photo never appears when setting is null', async () => {
    setQuality(GLARE);
    const api = apiWith({ manualCaptureAfterTimeouts: null });
    renderScan(api);
    await settle();
    for (let i = 0; i < 3; i++) {
      await advance(5400);
      expect(dialog()).toBeTruthy();
      expect(screen.queryByRole('button', { name: t('scan.manual') })).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: t('common.tryAgain') }));
      await settle();
    }
    expect(api.reports).toHaveLength(3);
    expect(screen.queryByRole('button', { name: t('scan.manual') })).toBeNull();
  });

  it('forced fault leads to timeout with that reason', async () => {
    setQuality(PASS);
    const api = apiWith({}, 'BLUR');
    renderScan(api);
    await settle();
    await advance(1000);
    expect(screen.getByText(t('coach.blur'))).toBeTruthy(); // coaching follows the fault, not the passing frame
    await advance(4400);
    expect(api.scan).not.toHaveBeenCalled();
    expect(dialog()?.textContent).toContain(t('timeout.BLUR'));
    expect(api.reports[0]).toMatchObject({ action: 'TIMEOUT', timeoutReason: 'BLUR', forcedFault: 'BLUR' });
  });

  it('each new session fetches settings again: a used-up forced fault and a new preset apply after Try again', async () => {
    setQuality(PASS);
    const api = apiWith();
    // What the server returns right now: GLARE forced once under Legacy, then the admin applies Recommended.
    let server: ScannerSettingsResponse = {
      config: { ...SCANNER_PRESETS.LEGACY_STYLE, version: 7, timeoutSeconds: 5 }, forcedFault: 'GLARE',
    };
    api.scannerSettings = vi.fn(async () => server);
    renderScan(api);
    await settle();
    server = { config: { ...SCANNER_PRESETS.RECOMMENDED, version: 8, timeoutSeconds: 5 }, forcedFault: null };
    await advance(5400);
    expect(api.reports).toHaveLength(1);
    expect(api.reports[0]).toMatchObject({ action: 'TIMEOUT', forcedFault: 'GLARE', configVersion: 7 });
    expect(dialog()?.textContent).toContain(t('timeout.legacy'));
    const calls = vi.mocked(api.scannerSettings).mock.calls.length;
    fireEvent.click(screen.getByRole('button', { name: t('common.tryAgain') }));
    await settle();
    expect(api.scannerSettings).toHaveBeenCalledTimes(calls + 1);
    await advance(1400);
    expect(api.reports).toHaveLength(2);
    expect(api.reports[1]).toMatchObject({ action: 'SUCCESS', captureMode: 'AUTO', forcedFault: null, configVersion: 8, sessionNo: 2 });
    expect(api.scan).toHaveBeenCalledTimes(1);
  });

  it('a session after the camera comes back also uses freshly fetched settings; fetch failure falls back', async () => {
    setQuality(GLARE);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const api = apiWith();
    let offline = false;
    api.scannerSettings = vi.fn(async () => {
      if (offline) throw new Error('offline');
      return { config: { ...SCANNER_PRESETS.RECOMMENDED, version: 7, timeoutSeconds: 5 }, forcedFault: null };
    });
    renderScan(api);
    await settle();
    await advance(1000);
    offline = true;
    const calls = vi.mocked(api.scannerSettings).mock.calls.length;
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    act(() => { document.dispatchEvent(new Event('visibilitychange')); });
    visibility.mockReturnValue('visible');
    act(() => { document.dispatchEvent(new Event('visibilitychange')); });
    await settle();
    expect(api.scannerSettings).toHaveBeenCalledTimes(calls + 1);
    await advance(25_400);
    expect(api.reports).toHaveLength(2);
    expect(api.reports[0]).toMatchObject({ action: 'CANCELLED', configVersion: 7 });
    expect(api.reports[1]).toMatchObject({ action: 'TIMEOUT', configVersion: 0 });
    expect(warn).toHaveBeenCalled();
  });

  it('leaving mid-session reports cancelled once', async () => {
    setQuality(GLARE);
    const api = apiWith();
    const { unmount } = renderScan(api);
    await settle();
    await advance(1000);
    window.dispatchEvent(new Event('pagehide'));
    unmount();
    expect(api.reports).toHaveLength(1);
    expect(api.reports[0]).toMatchObject({ action: 'CANCELLED', captureMode: null, timeoutReason: null });
    expect(api.reportScanSession).toHaveBeenCalledWith(expect.objectContaining({ action: 'CANCELLED' }), { keepalive: true });
  });

  it('app switch cancels the session and a new one starts on return', async () => {
    setQuality(GLARE);
    const api = apiWith();
    renderScan(api);
    await settle();
    await advance(1000);
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    act(() => { document.dispatchEvent(new Event('visibilitychange')); });
    expect(api.reports).toHaveLength(1);
    expect(api.reportScanSession).toHaveBeenLastCalledWith(expect.objectContaining({ action: 'CANCELLED' }), { keepalive: true });
    await advance(30_000);
    expect(api.reports).toHaveLength(1); // no timer running while away
    visibility.mockReturnValue('visible');
    act(() => { document.dispatchEvent(new Event('visibilitychange')); });
    await settle(); // the new session waits for freshly fetched settings
    await advance(5400);
    expect(api.reports).toHaveLength(2);
    expect(api.reports[1]).toMatchObject({ action: 'TIMEOUT', sessionNo: 1 });
  });

  it('double tap on take photo yourself reports and uploads once', async () => {
    setQuality(GLARE);
    const api = apiWith({ manualCaptureAfterTimeouts: 1 });
    renderScan(api);
    await settle();
    await advance(5200);
    fireEvent.click(screen.getByRole('button', { name: t('common.tryAgain') }));
    await advance(400);
    const btn = screen.getByRole('button', { name: t('scan.manual') });
    fireEvent.click(btn);
    fireEvent.click(btn);
    await settle();
    expect(api.reports.filter((r) => r.captureMode === 'MANUAL')).toHaveLength(1);
    expect(api.scan).toHaveBeenCalledTimes(1);
  });

  it('no session runs on a dead camera track; a new one starts when it is ready again', async () => {
    setQuality(GLARE);
    const api = apiWith();
    const { rerender } = renderScan(api);
    const tree = () => (
      <StrictMode><MemoryRouter><ApiProvider api={api}><ScanPage side="front" onResult={vi.fn()} /></ApiProvider></MemoryRouter></StrictMode>
    );
    await settle();
    await advance(1000);
    setCamera('starting'); // track ended → useCamera reopening the stream
    rerender(tree());
    await settle();
    expect(api.reports).toHaveLength(1);
    expect(api.reports[0]).toMatchObject({ action: 'CANCELLED' });
    vi.mocked(measureQuality).mockClear();
    await advance(30_000);
    expect(measureQuality).not.toHaveBeenCalled(); // nothing analysed while the camera restarts
    expect(api.reports).toHaveLength(1);
    setCamera('ready');
    rerender(tree());
    await settle();
    await advance(5400);
    expect(api.reports).toHaveLength(2);
    expect(api.reports[1]).toMatchObject({ action: 'TIMEOUT', timeoutReason: 'GLARE' });
  });

  it('no report when the camera never became ready', async () => {
    setCamera('starting');
    const api = apiWith();
    const { unmount } = renderScan(api);
    await settle();
    await advance(30_000);
    window.dispatchEvent(new Event('pagehide'));
    unmount();
    expect(api.reports).toHaveLength(0);
  });

  it('settings failure falls back to recommended', async () => {
    setQuality(GLARE);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const api = apiWith();
    api.scannerSettings = vi.fn(async () => { throw new Error('offline'); });
    renderScan(api);
    await settle();
    await advance(24_000);
    expect(dialog()).toBeNull(); // RECOMMENDED: 25 s
    await advance(1400);
    expect(dialog()?.textContent).toContain(t('timeout.GLARE')); // RECOMMENDED shows the reason
    expect(api.reports[0]).toMatchObject({ action: 'TIMEOUT', configVersion: 0 });
    expect(warn).toHaveBeenCalled();
  });

  it('report failure does not block upload', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const api = apiWith();
    vi.mocked(api.reportScanSession).mockRejectedValue(new Error('500'));
    const { onResult } = renderScan(api);
    await settle();
    await advance(1400);
    expect(api.scan).toHaveBeenCalledTimes(1);
    expect(onResult).toHaveBeenCalledWith(RESPONSE, BLOB);
    expect(warn).toHaveBeenCalled();
  });

  it('scan step stores the result and shows a rescan on the confirm step', async () => {
    setCamera('denied');
    saveSession({ id: 'app-1', token: 'tok', reference: 'ACC-1', step: 'docType', docType: 'ID_CARD' });
    const api = apiWith();
    const rescan: ScanResponse = { ...RESPONSE, sideStatus: 'NEEDS_RESCAN', lowConfidence: ['documentNumber'], rescanReason: 'MRZ_NOT_FOUND' };
    vi.mocked(api.scan).mockResolvedValue(rescan);
    const createObjectURL = vi.fn(() => 'blob:card');
    const original = URL.createObjectURL;
    URL.createObjectURL = createObjectURL; // jsdom has no object URLs
    function Probe() { return <pre data-testid="state">{JSON.stringify(useLocation().state)}</pre>; }
    const { container } = render(
      <MemoryRouter initialEntries={['/apply/scan/back']}>
        <ApiProvider api={api}>
          <Routes>
            <Route path="/apply/confirm" element={<Probe />} />
            <Route path="/apply/*" element={<ApplyRoutes />} />
          </Routes>
        </ApiProvider>
      </MemoryRouter>,
    );
    await settle();
    expect(screen.getByRole('heading', { name: new RegExp(t('scan.title.back')) })).toBeTruthy();
    expect(loadSession()?.step).toBe('scanBack'); // resumable
    const file = new File(['png'], 'card.png', { type: 'image/png' });
    fireEvent.change(container.querySelector('input[type=file]')!, { target: { files: [file] } });
    await settle();
    expect(JSON.parse(screen.getByTestId('state').textContent!)).toEqual({ side: 'back' }); // no blob URL in history
    expect(createObjectURL).toHaveBeenCalledWith(file);
    expect(loadScanResults('app-1')).toEqual({ back: { response: rescan, confirmed: false } });
    URL.createObjectURL = original;
  });
});

describe('ScanPage voice guide', () => {
  let spoken: string[];
  beforeEach(() => {
    spoken = [];
    sessionStorage.setItem('ntupeak.lang', 'en');
    vi.stubGlobal('SpeechSynthesisUtterance', class { lang = ''; voice: unknown = null; constructor(public text: string) {} });
    vi.stubGlobal('speechSynthesis', { getVoices: () => [], cancel: vi.fn(), speak: (u: { text: string }) => spoken.push(u.text) });
  });
  afterEach(() => { vi.unstubAllGlobals(); });

  it('says each coaching hint once as it appears', async () => {
    setQuality(DARK);
    renderScan(apiWith({ timeoutSeconds: 30 }));
    await settle();
    await advance(3000);
    expect(spoken).toEqual([t('scan.looking'), t('coach.tooDark')]);
  });

  it('says "Got it" when the photo is taken', async () => {
    renderScan(apiWith());
    await settle();
    await advance(1400);
    expect(spoken.at(-1)).toBe(t('scan.gotIt'));
  });

  it('says the timeout reason', async () => {
    setQuality(GLARE);
    renderScan(apiWith());
    await settle();
    await advance(5200);
    expect(dialog()).toBeTruthy();
    expect(spoken.at(-1)).toBe(`${t('timeout.title.GLARE')}. ${t('timeout.GLARE')}`);
  });

  it('the voice button mutes it, and the choice is kept', async () => {
    setQuality(DARK);
    renderScan(apiWith({ timeoutSeconds: 30 }));
    await settle();
    const btn = screen.getByRole('button', { name: t('voice.toggle') });
    expect(btn.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(btn);
    expect(btn.getAttribute('aria-pressed')).toBe('false');
    await advance(3000);
    expect(spoken).toEqual([t('scan.looking')]);
    expect(sessionStorage.getItem('ntupeak.voice')).toBe('off');
  });
});
