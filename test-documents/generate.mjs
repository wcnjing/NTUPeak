#!/usr/bin/env node
// Generates synthetic SPECIMEN test documents (ID cards + passport pages) with
// ICAO 9303-format MRZ lines, for testing the eKYC scan flow.
//
// These are deliberately NOT replicas of any real government document:
// generic layout, issuing state "UTO" (ICAO's fictional specimen state),
// "SPECIMEN" watermarks, silhouette photos, fictional people.
//
// Usage:  node test-documents/generate.mjs
// Output: test-documents/out/  (HTML, print-ready PDF, one PNG per side, manifest.json)

import { writeFileSync, mkdirSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = join(HERE, "out");
const PNG_DIR = join(OUT, "png");
mkdirSync(PNG_DIR, { recursive: true });

// ---------------------------------------------------------------- MRZ helpers

const charValue = (c) => {
  if (c >= "0" && c <= "9") return c.charCodeAt(0) - 48;
  if (c >= "A" && c <= "Z") return c.charCodeAt(0) - 55;
  if (c === "<") return 0;
  throw new Error(`Invalid MRZ char: ${c}`);
};

export const checkDigit = (s) =>
  String([...s].reduce((sum, c, i) => sum + charValue(c) * [7, 3, 1][i % 3], 0) % 10);

const pad = (s, n) => {
  if (s.length > n) throw new Error(`MRZ field too long: ${s}`);
  return s + "<".repeat(n - s.length);
};

const yymmdd = (iso) => iso.slice(2, 4) + iso.slice(5, 7) + iso.slice(8, 10);

const mrzName = (surname, given, width) => {
  const clean = (x) => x.toUpperCase().replace(/[^A-Z ]/g, "").trim().replace(/ +/g, "<");
  let name = `${clean(surname)}<<${clean(given)}`;
  if (name.length > width) name = name.slice(0, width); // ICAO truncation
  return pad(name, width);
};

/** TD1: ID-card size, 3 lines x 30 chars. */
function td1(p) {
  const docNum = pad(p.documentNumber, 9);
  const docCd = p.badCheckDigit ? String((Number(checkDigit(docNum)) + 1) % 10) : checkDigit(docNum);
  const opt1 = pad("", 15);
  const line1 = `I<${p.issuingState}${docNum}${docCd}${opt1}`;

  const dob = yymmdd(p.dateOfBirth);
  const exp = yymmdd(p.expiryDate);
  const opt2 = pad("", 11);
  const composite = checkDigit(
    line1.slice(5, 30) + dob + checkDigit(dob) + exp + checkDigit(exp) + opt2,
  );
  const line2 = `${dob}${checkDigit(dob)}${p.sex}${exp}${checkDigit(exp)}${p.nationality}${opt2}${composite}`;
  const line3 = mrzName(p.mrzSurname, p.mrzGiven, 30);
  return [line1, line2, line3];
}

/** TD3: passport size, 2 lines x 44 chars. */
function td3(p) {
  const line1 = `P<${p.issuingState}${mrzName(p.mrzSurname, p.mrzGiven, 39)}`;
  const docNum = pad(p.documentNumber, 9);
  const docCd = p.badCheckDigit ? String((Number(checkDigit(docNum)) + 1) % 10) : checkDigit(docNum);
  const dob = yymmdd(p.dateOfBirth);
  const exp = yymmdd(p.expiryDate);
  const personal = pad("", 14);
  const personalCd = "<"; // ICAO: filler when personal number is empty
  const composite = checkDigit(
    docNum + docCd + dob + checkDigit(dob) + exp + checkDigit(exp) + personal + personalCd,
  );
  const line2 = `${docNum}${docCd}${p.nationality}${dob}${checkDigit(dob)}${p.sex}${exp}${checkDigit(exp)}${personal}${personalCd}${composite}`;
  return [line1, line2];
}

// ---------------------------------------------------------------- personas
// All people are fictional. Dates chosen relative to the project date (Dec 2026).

const STATE = "UTO";
const personas = [
  {
    id: "01-clean-id",
    type: "ID_CARD",
    scenario: "Clean adult applicant — should auto-approve",
    expectedOutcome: "APPROVE",
    surnameLatin: "SOK", givenLatin: "DARA", nameKhmer: "សុខ ដារ៉ា",
    mrzSurname: "SOK", mrzGiven: "DARA",
    dateOfBirth: "1999-03-14", expiryDate: "2031-06-30", sex: "M",
    documentNumber: "UT1000001",
  },
  {
    id: "02-underage-id",
    type: "ID_CARD",
    scenario: "Applicant is 16 — under-age rule",
    expectedOutcome: "REJECT",
    surnameLatin: "CHAN", givenLatin: "SREYPOV", nameKhmer: "ចាន់ ស្រីពៅ",
    mrzSurname: "CHAN", mrzGiven: "SREYPOV",
    dateOfBirth: "2010-08-02", expiryDate: "2032-01-15", sex: "F",
    documentNumber: "UT1000002",
  },
  {
    id: "03-expired-id",
    type: "ID_CARD",
    scenario: "Document expired in 2025",
    expectedOutcome: "REJECT",
    surnameLatin: "KIM", givenLatin: "VANNA", nameKhmer: "គីម វណ្ណា",
    mrzSurname: "KIM", mrzGiven: "VANNA",
    dateOfBirth: "1994-11-20", expiryDate: "2025-05-01", sex: "F",
    documentNumber: "UT1000003",
  },
  {
    id: "04-watchlist-id",
    type: "ID_CARD",
    scenario: "Name + DOB match the mock watchlist",
    expectedOutcome: "REVIEW",
    surnameLatin: "LY", givenLatin: "BUNTHOEUN", nameKhmer: "លី ប៊ុនធឿន",
    mrzSurname: "LY", mrzGiven: "BUNTHOEUN",
    dateOfBirth: "1990-02-09", expiryDate: "2030-09-12", sex: "M",
    documentNumber: "UT1000004",
    watchlist: true,
  },
  {
    id: "05-name-mismatch-id",
    type: "ID_CARD",
    scenario: "Printed name on front (SOK DARO) differs from MRZ (SOK DARA)",
    expectedOutcome: "REVIEW",
    surnameLatin: "SOK", givenLatin: "DARO", nameKhmer: "សុខ ដារ៉ូ",
    mrzSurname: "SOK", mrzGiven: "DARA",
    dateOfBirth: "1998-07-21", expiryDate: "2031-03-03", sex: "M",
    documentNumber: "UT1000005",
  },
  {
    id: "06-dob-mismatch-id",
    type: "ID_CARD",
    scenario: "DOB on front (1997-05-10) differs from MRZ on back (1997-05-19)",
    expectedOutcome: "REVIEW",
    surnameLatin: "HENG", givenLatin: "RATHA", nameKhmer: "ហេង រដ្ឋា",
    mrzSurname: "HENG", mrzGiven: "RATHA",
    dateOfBirth: "1997-05-19", frontDateOfBirth: "1997-05-10",
    expiryDate: "2030-12-01", sex: "M",
    documentNumber: "UT1000006",
  },
  {
    id: "07-bad-checkdigit-id",
    type: "ID_CARD",
    scenario: "Document-number check digit is wrong — MRZ check failed rule",
    expectedOutcome: "REVIEW",
    surnameLatin: "MEAS", givenLatin: "SOPHAL", nameKhmer: "មាស សុផល",
    mrzSurname: "MEAS", mrzGiven: "SOPHAL",
    dateOfBirth: "2001-01-30", expiryDate: "2033-04-18", sex: "F",
    documentNumber: "UT1000007",
    badCheckDigit: true,
  },
  {
    id: "08-clean-passport",
    type: "PASSPORT",
    scenario: "Clean adult passport — should auto-approve",
    expectedOutcome: "APPROVE",
    surnameLatin: "PICH", givenLatin: "SOPHEA", nameKhmer: "ពេជ្រ សុភា",
    mrzSurname: "PICH", mrzGiven: "SOPHEA",
    dateOfBirth: "1996-10-05", expiryDate: "2034-02-27", sex: "F",
    documentNumber: "UP2000008",
  },
  {
    id: "09-underage-passport",
    type: "PASSPORT",
    scenario: "Passport holder is 17 — under-age rule",
    expectedOutcome: "REJECT",
    surnameLatin: "NHEM", givenLatin: "VISAL", nameKhmer: "ញឹម វិសាល",
    mrzSurname: "NHEM", mrzGiven: "VISAL",
    dateOfBirth: "2009-12-25", expiryDate: "2031-08-08", sex: "M",
    documentNumber: "UP2000009",
  },
].map((p) => ({ ...p, issuingState: STATE, nationality: STATE }));

// ---------------------------------------------------------------- rendering

const fmtDate = (iso) => {
  const [y, m, d] = iso.split("-");
  const mon = ["JAN","FEB","MAR","APR","MAY","JUN","JUL","AUG","SEP","OCT","NOV","DEC"][Number(m) - 1];
  return `${d} ${mon} ${y}`;
};

const silhouette = `
<svg viewBox="0 0 100 125" class="photo" aria-hidden="true">
  <rect width="100" height="125" fill="#cfd8e3"/>
  <circle cx="50" cy="45" r="22" fill="#8a9bb0"/>
  <path d="M10 125 C10 88 30 76 50 76 C70 76 90 88 90 125 Z" fill="#8a9bb0"/>
  <text x="50" y="118" text-anchor="middle" font-size="9" font-family="Helvetica" fill="#fff" font-weight="700">NO PHOTO</text>
</svg>`;

const field = (label, value, cls = "") =>
  `<div class="field ${cls}"><div class="label">${label}</div><div class="value">${value}</div></div>`;

const banner = `<div class="banner">SPECIMEN · TEST DOCUMENT · NOT VALID FOR IDENTIFICATION</div>`;
const watermark = `<div class="watermark">SPECIMEN</div>`;

function idFront(p) {
  return `
<section class="card id front" data-id="${p.id}-front">
  ${banner}
  <div class="title">TEST NATIONAL IDENTITY CARD <span class="kh">· អត្តសញ្ញាណប័ណ្ណសាកល្បង</span></div>
  <div class="body">
    ${silhouette}
    <div class="fields">
      ${field("ឈ្មោះ / Name (Khmer)", `<span class="kh big">${p.nameKhmer}</span>`)}
      ${field("Name", `${p.surnameLatin} ${p.givenLatin}`, "big")}
      <div class="row">
        ${field("Date of birth", fmtDate(p.frontDateOfBirth ?? p.dateOfBirth))}
        ${field("Sex", p.sex)}
      </div>
      <div class="row">
        ${field("ID No.", p.documentNumber)}
        ${field("Expiry", fmtDate(p.expiryDate))}
      </div>
    </div>
  </div>
  ${watermark}
</section>`;
}

function idBack(p) {
  const mrz = td1(p);
  return `
<section class="card id back" data-id="${p.id}-back">
  ${banner}
  <div class="back-info">
    ${field("Address", "No. 1, Test Street, Specimen District")}
    ${field("Issued by", "Specimen Issuing Authority (UTO)")}
  </div>
  ${watermark}
  <div class="mrz">${mrz.map((l) => `<div>${l.replaceAll("<", "&lt;")}</div>`).join("")}</div>
</section>`;
}

function passportPage(p) {
  const mrz = td3(p);
  return `
<section class="card passport" data-id="${p.id}-page">
  ${banner}
  <div class="title">TEST PASSPORT · <span class="kh">លិខិតឆ្លងដែនសាកល្បង</span> <span class="ptype">Type P · Code UTO</span></div>
  <div class="body">
    ${silhouette}
    <div class="fields">
      ${field("Surname", p.surnameLatin, "big")}
      ${field("Given names", p.givenLatin, "big")}
      ${field("ឈ្មោះ (Khmer)", `<span class="kh">${p.nameKhmer}</span>`)}
      <div class="row">
        ${field("Nationality", "UTOPIAN (TEST)")}
        ${field("Sex", p.sex)}
      </div>
      <div class="row">
        ${field("Date of birth", fmtDate(p.dateOfBirth))}
        ${field("Passport No.", p.documentNumber)}
      </div>
      <div class="row">
        ${field("Date of expiry", fmtDate(p.expiryDate))}
        ${field("Authority", "SPECIMEN")}
      </div>
    </div>
  </div>
  ${watermark}
  <div class="mrz">${mrz.map((l) => `<div>${l.replaceAll("<", "&lt;")}</div>`).join("")}</div>
</section>`;
}

const CSS = `
@page { size: A4; margin: 10mm; }
* { box-sizing: border-box; margin: 0; padding: 0; }
body { font-family: "Helvetica Neue", Helvetica, Arial, sans-serif; color: #1b2433; background: #fff; }
.kh { font-family: "Khmer Sangam MN", "Khmer MN", "Noto Sans Khmer", sans-serif; }
.card { position: relative; overflow: hidden; border-radius: 3.2mm; border: 0.3mm solid #8795a8;
        background: linear-gradient(135deg, #eef4fb 0%, #e3ecf6 55%, #f3efe6 100%); }
.card.id { width: 85.6mm; height: 54mm; }
.card.passport { width: 125mm; height: 88mm; border-radius: 1.5mm; }
.banner { background: #b3261e; color: #fff; font-size: 2.1mm; font-weight: 700; letter-spacing: 0.15mm;
          text-align: center; padding: 0.6mm 0; }
.title { font-size: 2.6mm; font-weight: 700; padding: 1.2mm 2.5mm 0.6mm; color: #23406b; }
.title .ptype { float: right; font-weight: 400; color: #4b5b70; }
.body { display: flex; gap: 2.5mm; padding: 0.8mm 2.5mm; }
.photo { width: 20mm; height: 25mm; flex: none; border: 0.2mm solid #8795a8; }
.passport .photo { width: 30mm; height: 37.5mm; }
.fields { flex: 1; display: flex; flex-direction: column; gap: 0.9mm; }
.row { display: flex; gap: 3mm; }
.row .field { flex: 1; }
.label { font-size: 1.7mm; text-transform: uppercase; color: #5b6b80; letter-spacing: 0.1mm; }
.value { font-size: 2.9mm; font-weight: 600; }
.passport .value { font-size: 3.4mm; }
.big .value, .value .big { font-size: 3.4mm; font-weight: 700; }
.passport .big .value { font-size: 4mm; }
.back-info { padding: 2.5mm; display: flex; flex-direction: column; gap: 1.5mm; }
.watermark { position: absolute; top: 45%; left: 50%; transform: translate(-50%, -50%) rotate(-18deg);
             font-size: 11mm; font-weight: 900; color: rgba(179, 38, 30, 0.13); letter-spacing: 1.5mm;
             pointer-events: none; white-space: nowrap; }
.passport .watermark { font-size: 16mm; }
.mrz { position: absolute; left: 0; right: 0; bottom: 0; background: #fff; padding: 1.2mm 2mm 1.4mm;
       font-family: "OCR-B", "OCRB", "Courier New", Courier, monospace; font-weight: 700;
       font-size: 3.05mm; letter-spacing: 0.32mm; line-height: 1.25; white-space: pre; color: #000; }
.passport .mrz { font-size: 3.35mm; letter-spacing: 0.33mm; padding: 1.5mm 2.5mm 2mm; }
/* print sheet */
.sheet { padding: 0; }
.entry { break-inside: avoid; margin-bottom: 6mm; }
.entry h2 { font-size: 3.2mm; margin-bottom: 1.5mm; }
.entry p { font-size: 2.6mm; color: #4b5b70; margin-bottom: 2mm; }
.sides { display: flex; gap: 5mm; flex-wrap: wrap; }
`;

const page = (title, content) => `<!doctype html>
<html><head><meta charset="utf-8"><title>${title}</title><style>${CSS}</style></head>
<body>${content}</body></html>`;

const sidesOf = (p) =>
  p.type === "ID_CARD"
    ? [["front", idFront(p)], ["back", idBack(p)]]
    : [["page", passportPage(p)]];

// Print sheet: every document at real physical size.
const sheet = page(
  "Specimen test documents",
  `<div class="sheet">${personas
    .map(
      (p) => `<div class="entry"><h2>${p.id} — expected: ${p.expectedOutcome}</h2><p>${p.scenario}</p>
      <div class="sides">${sidesOf(p).map(([, html]) => html).join("")}</div></div>`,
    )
    .join("")}</div>`,
);
writeFileSync(join(OUT, "test-documents.html"), sheet);

// ---------------------------------------------------------------- Chrome rendering

const CHROME_CANDIDATES = [
  process.env.CHROME_PATH,
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
].filter(Boolean);
const chrome = CHROME_CANDIDATES.find((c) => existsSync(c));

if (!chrome) {
  console.warn("Chrome not found (set CHROME_PATH). Wrote HTML only.");
} else {
  const run = (args) => execFileSync(chrome, ["--headless=new", "--disable-gpu", "--hide-scrollbars", ...args], { stdio: "ignore" });

  run([`--print-to-pdf=${join(OUT, "test-documents.pdf")}`, "--no-pdf-header-footer", `file://${join(OUT, "test-documents.html")}`]);

  // One PNG per side at ~300 dpi (device scale factor 3.2 on 96-dpi CSS px).
  const MM = 96 / 25.4;
  for (const p of personas) {
    for (const [side, html] of sidesOf(p)) {
      const [wmm, hmm] = p.type === "ID_CARD" ? [85.6, 54] : [125, 88];
      const file = join(OUT, `.tmp-${p.id}-${side}.html`);
      writeFileSync(file, page(`${p.id}-${side}`, html));
      run([
        `--screenshot=${join(PNG_DIR, `${p.id}-${side}.png`)}`,
        `--window-size=${Math.ceil(wmm * MM)},${Math.ceil(hmm * MM)}`,
        "--force-device-scale-factor=3.2",
        `file://${file}`,
      ]);
      execFileSync("rm", [file]);
    }
  }
}

// ---------------------------------------------------------------- manifest
// Ground truth for tests: what the OCR *should* read off each document.

const manifest = personas.map((p) => ({
  id: p.id,
  type: p.type,
  scenario: p.scenario,
  expectedOutcome: p.expectedOutcome,
  printed: {
    nameLatin: `${p.surnameLatin} ${p.givenLatin}`,
    nameKhmer: p.nameKhmer,
    dateOfBirth: p.frontDateOfBirth ?? p.dateOfBirth,
  },
  mrzFields: {
    surname: p.mrzSurname, givenNames: p.mrzGiven, documentNumber: p.documentNumber,
    dateOfBirth: p.dateOfBirth, expiryDate: p.expiryDate, sex: p.sex,
    nationality: p.nationality, issuingState: p.issuingState,
  },
  mrz: p.type === "ID_CARD" ? td1(p) : td3(p),
  deliberatelyBadCheckDigit: Boolean(p.badCheckDigit),
  onWatchlist: Boolean(p.watchlist),
  files: sidesOf(p).map(([side]) => `png/${p.id}-${side}.png`),
}));
writeFileSync(join(OUT, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");

// Mock watchlist seed (used later by the server's seed script).
const watchlist = [
  ...personas.filter((p) => p.watchlist).map((p) => ({
    fullName: `${p.mrzSurname} ${p.mrzGiven}`, dateOfBirth: p.dateOfBirth, reason: "Mock sanctions list (test)",
  })),
  { fullName: "TEST PERSON ALPHA", dateOfBirth: "1980-01-01", reason: "Mock PEP list (test)" },
  { fullName: "TEST PERSON BRAVO", dateOfBirth: "1975-06-15", reason: "Mock sanctions list (test)" },
];
writeFileSync(join(OUT, "watchlist-seed.json"), JSON.stringify(watchlist, null, 2) + "\n");

console.log(`Generated ${personas.length} documents in ${OUT}`);
