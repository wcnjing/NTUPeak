import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { createMockApi } from '../src/api/mock.ts';
import { saveSession } from '../src/api/session.ts';
import { ApiProvider } from '../src/apply/ApiContext.tsx';
import { ApplyRoutes } from '../src/apply/ApplyRoutes.tsx';
import { t } from '../src/i18n/t.ts';

// Real useCamera with a fake getUserMedia: a retake must still show the live stream.
const track = Object.assign(new EventTarget(), { readyState: 'live', muted: false, stop: vi.fn() });
const stream = { getTracks: () => [track], getVideoTracks: () => [track] } as unknown as MediaStream;
const flush = () => act(async () => { for (let i = 0; i < 6; i++) await Promise.resolve(); });

beforeEach(() => {
  saveSession({ id: 'a', token: 't', reference: 'R', step: 'selfie', docType: 'ID_CARD' });
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia: vi.fn(async () => stream) } });
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
  vi.spyOn(HTMLVideoElement.prototype, 'videoWidth', 'get').mockReturnValue(1280);
  vi.spyOn(HTMLVideoElement.prototype, 'videoHeight', 'get').mockReturnValue(720);
  URL.createObjectURL = vi.fn(() => 'blob:s');
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => { cleanup(); sessionStorage.clear(); vi.restoreAllMocks(); Reflect.deleteProperty(navigator, 'mediaDevices'); });

describe('selfie retake', () => {
  it('keeps the live stream attached after retake', async () => {
    const { container } = render(
      <MemoryRouter initialEntries={['/apply/selfie']}>
        <ApiProvider api={createMockApi()}><Routes><Route path="/apply/*" element={<ApplyRoutes />} /></Routes></ApiProvider>
      </MemoryRouter>,
    );
    await flush();
    const video = container.querySelector('video') as HTMLVideoElement;
    expect(video.srcObject).toBe(stream);
    // jsdom has no canvas: fake a ready frame and a 2d context whose canvas yields a blob
    vi.spyOn(HTMLMediaElement.prototype, 'readyState', 'get').mockReturnValue(4);
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
      this.toBlob = (cb: BlobCallback) => cb(new Blob(['x']));
      return { drawImage: vi.fn(), canvas: this } as never;
    });
    fireEvent.click(screen.getByRole('button', { name: t('selfie.take') }));
    await flush();
    fireEvent.click(await screen.findByRole('button', { name: t('selfie.retake') }));
    const after = container.querySelector('video') as HTMLVideoElement;
    expect(after).toBe(video);
    expect(after.srcObject).toBe(stream);
    expect(after.closest('[hidden]')).toBeNull();
  });
});
