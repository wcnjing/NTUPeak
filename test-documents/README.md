# Test documents

Synthetic **SPECIMEN** ID cards and passport pages for testing the scan flow. All people are fictional; issuing state is `UTO` (ICAO's fictional specimen code). These are not replicas of any real document.

```bash
node test-documents/generate.mjs
```

Needs Node and Google Chrome (or set `CHROME_PATH`). Writes to `out/`:

| File | Use |
|---|---|
| `test-documents.pdf` | Print at **100% / actual size** (no "fit to page"). Cut out; glue ID front and back together. |
| `png/*.png` | ~300 dpi image per side, for automated OCR tests and on-screen testing |
| `manifest.json` | Ground truth: what OCR should read, expected rules outcome |
| `watchlist-seed.json` | Mock watchlist entries (includes persona 04) |

| # | Document | Scenario | Expected |
|---|---|---|---|
| 01 | ID | Clean adult | APPROVE |
| 02 | ID | Age 16 | REJECT |
| 03 | ID | Expired 2025 | REJECT |
| 04 | ID | Watchlist hit | REVIEW |
| 05 | ID | Front name ≠ MRZ name | REVIEW |
| 06 | ID | Front DOB ≠ MRZ DOB | REVIEW |
| 07 | ID | Bad document-number check digit | REVIEW |
| 08 | Passport | Clean adult | APPROVE |
| 09 | Passport | Age 17 | REJECT |

Ages are relative to December 2026.

**Real IDs:** only teammates' own, with consent, for local OCR tuning, kept in `local-real-ids/` (git-ignored). Never commit or upload them.
