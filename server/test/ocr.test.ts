// Integration tests: real tesseract.js OCR against the generated specimen PNGs.
// Slow — first run may download eng/khm language data (cached afterwards).
import { describe, it, expect, afterAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { ocrDocumentSide, shutdownOcr } from '../src/ocr/ocrSide.js';

const SLOW = 60_000;
const TODAY = new Date('2026-12-08T00:00:00Z');

const png = (name: string) =>
  new Uint8Array(readFileSync(new URL(`../../test-documents/out/png/${name}.png`, import.meta.url)));

/** Minimal PNG encoder for a solid white RGB image. */
function whitePng(width: number, height: number): Uint8Array {
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (buf: Buffer) => {
    let c = 0xffffffff;
    for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const c = Buffer.alloc(4);
    c.writeUInt32BE(crc(body));
    return Buffer.concat([len, body, c]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  const row = Buffer.concat([Buffer.from([0]), Buffer.alloc(width * 3, 0xff)]);
  const raw = Buffer.concat(Array.from({ length: height }, () => row));
  return new Uint8Array(Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]));
}

afterAll(async () => {
  await shutdownOcr();
}, SLOW);

describe('ocrDocumentSide (slow, real OCR)', () => {
  it('reads MRZ from 01-clean-id-back', async () => {
    const { fields } = await ocrDocumentSide(png('01-clean-id-back'), 'ID_CARD', 'back', TODAY);
    expect(fields.documentNumber?.value).toBe('UT1000001');
    expect(fields.documentNumber?.checkDigitValid).toBe(true);
    expect(fields.documentNumber?.source).toBe('MRZ');
  }, SLOW);

  it('reads MRZ from 08-clean-passport-page', async () => {
    const { fields } = await ocrDocumentSide(png('08-clean-passport-page'), 'PASSPORT', 'page', TODAY);
    expect(fields.fullName?.value).toBe('PICH SOPHEA');
  }, SLOW);

  it('detects bad check digit on 07', async () => {
    const { fields } = await ocrDocumentSide(png('07-bad-checkdigit-id-back'), 'ID_CARD', 'back', TODAY);
    expect(fields.documentNumber?.checkDigitValid).toBe(false);
  }, SLOW);

  it('reads printed name on 05 front', async () => {
    const { fields } = await ocrDocumentSide(png('05-name-mismatch-id-front'), 'ID_CARD', 'front', TODAY);
    expect(fields.printedName?.value).toBe('SOK DARO');
    expect(fields.printedName?.source).toBe('VIZ');
  }, SLOW);

  it('reads printed DOB on 06 front', async () => {
    const { fields } = await ocrDocumentSide(png('06-dob-mismatch-id-front'), 'ID_CARD', 'front', TODAY);
    expect(fields.printedDateOfBirth?.value).toBe('1997-05-10');
  }, SLOW);

  it('blank image yields zero-confidence fields', async () => {
    const back = await ocrDocumentSide(whitePng(400, 250), 'ID_CARD', 'back', TODAY);
    for (const name of ['fullName', 'dateOfBirth', 'documentNumber', 'expiryDate', 'sex', 'nationality'] as const) {
      expect(back.fields[name]).toMatchObject({ value: null, confidence: 0, checkDigitValid: null });
    }
    const front = await ocrDocumentSide(whitePng(400, 250), 'ID_CARD', 'front', TODAY);
    for (const name of ['printedName', 'printedNameKhmer', 'printedDateOfBirth'] as const) {
      expect(front.fields[name]).toMatchObject({ value: null, confidence: 0, checkDigitValid: null });
    }
  }, SLOW);
});
