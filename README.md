# budgetoverblik
## Skattetjek

Fanen "Skattetjek" (`skat/`) læser forskudsopgørelse og lønsedler i browseren (pdf.js og Tesseract i `vendor/ocr/`), fjerner CPR-numre og sender kun teksten til funktionen `supabase/functions/skattetjek`. Udrulles særskilt i Supabase (migration og funktion, `verify_jwt` slået til). Test: `node --test tests/*.test.mjs`.
