import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { t } from '../src/i18n/t.ts';
import { TopBar } from '../src/ui/TopBar.tsx';

afterEach(() => { cleanup(); sessionStorage.clear(); });

describe('top-bar help', () => {
  it.each([1, 2, 3, 4] as const)('step %i has "Need help?", which opens "Talk to our staff"', (progress) => {
    render(<TopBar progress={progress} />);
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: t('help.need') }));
    expect(screen.getByRole('dialog').textContent).toContain(t('help.body'));
  });

  it('"Call me now" confirms, and Close shuts the sheet', () => {
    render(<TopBar progress={2} dark />);
    fireEvent.click(screen.getByRole('button', { name: t('help.need') }));
    fireEvent.click(screen.getByRole('button', { name: t('help.call') }));
    expect(screen.getByRole('dialog').textContent).toContain(t('help.calling'));
    fireEvent.click(screen.getByRole('button', { name: t('common.close') }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
