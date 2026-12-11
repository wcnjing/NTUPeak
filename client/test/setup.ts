import { beforeEach } from 'vitest';

// Most tests match English copy exactly, so they run in English-only mode; bilingual tests switch to 'km'.
beforeEach(() => { sessionStorage.setItem('ntupeak.lang', 'en'); });
