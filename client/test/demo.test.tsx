import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import manifest from '../../test-documents/out/manifest.json';
import { DemoPanel } from '../src/demo/DemoPanel.tsx';
import type { DemoApi } from '../src/demo/demoApi.ts';

afterEach(cleanup);

function makeApi(over: Partial<DemoApi> = {}): DemoApi {
  return {
    setScannerFault: vi.fn(async () => {}),
    setFaceBand: vi.fn(async () => {}),
    addWatchlist: vi.fn(async (fullName: string, dateOfBirth: string | null) => ({ id: 7, fullName, dateOfBirth })),
    removeWatchlist: vi.fn(async () => {}),
    reset: vi.fn(async () => {}),
    ...over,
  };
}
function renderPanel(api: DemoApi) {
  render(<MemoryRouter><DemoPanel api={api} /></MemoryRouter>);
  return api;
}

describe('demo panel', () => {
  it('face band buttons post band', async () => {
    const api = renderPanel(makeApi());
    fireEvent.click(screen.getByRole('button', { name: 'Low' }));
    await waitFor(() => expect(api.setFaceBand).toHaveBeenCalledWith('low'));
    expect(await screen.findByText('Last set: Low')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Very low' }));
    await waitFor(() => expect(api.setFaceBand).toHaveBeenCalledWith('veryLow'));
  });

  it('reset requires confirm', async () => {
    const api = renderPanel(makeApi());
    fireEvent.click(screen.getByRole('button', { name: 'Reset demo data' }));
    expect(api.reset).not.toHaveBeenCalled();
    const dialog = screen.getByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(api.reset).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Reset demo data' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Reset' }));
    await waitFor(() => expect(api.reset).toHaveBeenCalledTimes(1));
  });

  it('cheat sheet lists all manifest documents', () => {
    renderPanel(makeApi());
    expect(manifest.length).toBe(9);
    for (const d of manifest) expect(screen.getByText(d.id)).toBeTruthy();
  });

  it('force timeout posts fault and count', async () => {
    const api = renderPanel(makeApi());
    fireEvent.change(screen.getByLabelText('Fault'), { target: { value: 'GLARE' } });
    fireEvent.click(screen.getByRole('button', { name: 'Force timeouts' }));
    await waitFor(() => expect(api.setScannerFault).toHaveBeenCalledWith('GLARE', 2));
    expect(await screen.findByText('Next 2 scans will time out with: Glare')).toBeTruthy();
  });

  it('clear posts null fault', async () => {
    const api = renderPanel(makeApi());
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
    await waitFor(() => expect(api.setScannerFault).toHaveBeenCalledWith(null, 0));
  });

  it('storyline step button injects glare x2 and links to console pages', async () => {
    const api = renderPanel(makeApi());
    const links = screen.getAllByRole('link').map((a) => a.getAttribute('href'));
    expect(links).toContain('/console/scanner');
    expect(links).toContain('/console/diagnostics?includeForced=1'); // storyline sessions are all forced
    expect(screen.getByText(/demo \(forced\) sessions are included/)).toBeTruthy();
    fireEvent.click(screen.getAllByRole('button', { name: 'Inject glare x2' })[0]!);
    await waitFor(() => expect(api.setScannerFault).toHaveBeenCalledWith('GLARE', 2));
  });

  it('shows friendly error when demo disabled', async () => {
    const api = renderPanel(makeApi({ setFaceBand: vi.fn(async () => { throw Object.assign(new Error('x'), { status: 404 }); }) }));
    fireEvent.click(screen.getByRole('button', { name: 'Good' }));
    expect(await screen.findByText('Demo controls are disabled on this server')).toBeTruthy();
  });

  it('adds and removes watchlist entries', async () => {
    const api = renderPanel(makeApi());
    fireEvent.change(screen.getByLabelText('Full name'), { target: { value: 'TEST PERSON' } });
    fireEvent.change(screen.getByLabelText('Date of birth'), { target: { value: '1990-01-02' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add to watchlist' }));
    await waitFor(() => expect(api.addWatchlist).toHaveBeenCalledWith('TEST PERSON', '1990-01-02'));
    fireEvent.click(await screen.findByRole('button', { name: 'Remove TEST PERSON' }));
    await waitFor(() => expect(api.removeWatchlist).toHaveBeenCalledWith(7));
  });
});
