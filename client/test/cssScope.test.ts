import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

const app = readFileSync(resolve(__dirname, '../src/styles.css'), 'utf8');
const consoleCss = readFileSync(resolve(__dirname, '../src/console/console.css'), 'utf8');

afterEach(() => { document.head.innerHTML = ''; document.body.innerHTML = ''; });

describe('customer theme does not leak into the reviewer console', () => {
  it('console badges and .sub lines keep their own look', () => {
    const style = document.createElement('style');
    style.textContent = app + '\n' + consoleCss;
    document.head.appendChild(style);
    document.body.innerHTML = '<div class="console"><span class="badge">IN_REVIEW</span><p class="sub">x</p></div>';
    const badge = getComputedStyle(document.querySelector('.badge')!);
    expect(badge.width).not.toBe('96px');
    expect(badge.height).not.toBe('96px');
    expect(getComputedStyle(document.querySelector('.sub')!).textAlign).not.toBe('center');
  });
});
