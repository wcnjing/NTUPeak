import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';
import { useCamera, type Camera } from '../src/scan/useCamera.ts';

class FakeTrack extends EventTarget {
  readyState: 'live' | 'ended' = 'live';
  muted = false;
  stop = vi.fn(() => { this.readyState = 'ended'; });
  end() { this.readyState = 'ended'; this.dispatchEvent(new Event('ended')); }
}
function fakeStream(track: FakeTrack) {
  return { getTracks: () => [track], getVideoTracks: () => [track] } as unknown as MediaStream;
}

let tracks: FakeTrack[];
let getUserMedia: ReturnType<typeof vi.fn>;
let cam: Camera;
function Harness() {
  cam = useCamera('environment');
  return <video ref={cam.videoRef} />;
}
const flush = () => act(async () => { for (let i = 0; i < 5; i++) await Promise.resolve(); });

beforeEach(() => {
  tracks = [];
  getUserMedia = vi.fn(async () => { const tr = new FakeTrack(); tracks.push(tr); return fakeStream(tr); });
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia } });
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
  vi.spyOn(HTMLVideoElement.prototype, 'videoWidth', 'get').mockReturnValue(1280);
  vi.spyOn(HTMLVideoElement.prototype, 'videoHeight', 'get').mockReturnValue(720);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  Reflect.deleteProperty(navigator, 'mediaDevices');
});

describe('useCamera', () => {
  it('opens the camera at 1920×1080 ideal and reports the resolution', async () => {
    render(<Harness />);
    await flush();
    expect(cam.state).toBe('ready');
    expect(cam.resolution).toBe('1280x720');
    expect(getUserMedia).toHaveBeenCalledWith(expect.objectContaining({
      video: expect.objectContaining({ width: { ideal: 1920 }, height: { ideal: 1080 } }),
    }));
  });

  it('an ended track reopens the camera', async () => {
    render(<Harness />);
    await flush();
    act(() => { tracks[0].end(); });
    expect(cam.state).toBe('starting'); // synchronously: nothing may analyse the dead track
    await flush();
    expect(getUserMedia).toHaveBeenCalledTimes(2);
    expect(cam.state).toBe('ready');
    expect(tracks[1].readyState).toBe('live');
  });

  it('returning to the page with a muted or ended track reopens the camera', async () => {
    render(<Harness />);
    await flush();
    tracks[0].muted = true; // iOS mutes the camera while the page is in the background
    const vis = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
    act(() => { document.dispatchEvent(new Event('visibilitychange')); });
    expect(cam.state).toBe('starting');
    await flush();
    expect(getUserMedia).toHaveBeenCalledTimes(2);
    expect(tracks[0].stop).toHaveBeenCalled(); // old stream released
    expect(cam.state).toBe('ready');
    act(() => { document.dispatchEvent(new Event('visibilitychange')); }); // healthy track: no reopen
    await flush();
    expect(getUserMedia).toHaveBeenCalledTimes(2);
    vis.mockRestore();
  });

  it('denied permission → denied; stops tracks on unmount', async () => {
    const { unmount } = render(<Harness />);
    await flush();
    unmount();
    expect(tracks[0].stop).toHaveBeenCalled();
    getUserMedia.mockRejectedValueOnce(Object.assign(new Error('no'), { name: 'NotAllowedError' }));
    render(<Harness />);
    await flush();
    expect(cam.state).toBe('denied');
  });
});
