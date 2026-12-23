// Fjerner CPR-numre fra tekst. Bruges af browseren, før noget forlader telefonen, og igen af funktionen.
// Hellere én gang for meget end én gang for lidt: tallene, vi har brug for, er beløb og satser, ikke lange talrækker.

// Tekstgenkendelse læser tit O for 0 og l/I/| for 1 og sætter mellemrum ind mellem cifrene.
const C = '[0-9OoQDlI|!]';
const SEP = '[ \\t]{0,2}[-–—‐‑−=~._/:]?[ \\t]{0,2}';
const DIGITS = { O: '0', o: '0', Q: '0', D: '0', l: '1', I: '1', '|': '1', '!': '1' };
const CPR = new RegExp(`(?<![0-9])((?:${C} ?){5}${C})${SEP}((?:(?:${C}|[Xx*•]) ?){3}(?:${C}|[Xx*•]))(?![0-9]|[.,][0-9])`, 'g');
const LABEL = /((?:c\s?p\s?r|personnummer|person\s?nr)[^\n]{0,20}?)((?:[0-9Xx*•][0-9Xx*•\-– .]{4,}[0-9Xx*•]))/gi;

// Dag 01-31 (+60 for erstatningsnumre) og måned 01-12
function isDate(six) {
  const n = six.replace(/ /g, '').replace(/[^0-9]/g, (c) => DIGITS[c] ?? 'x');
  const d = +n.slice(0, 2), m = +n.slice(2, 4);
  return ((d >= 1 && d <= 31) || (d >= 61 && d <= 91)) && m >= 1 && m <= 12;
}

export const MASK = '[CPR fjernet]';

export function scrubCpr(text) {
  let count = 0;
  const out = String(text ?? '')
    .replace(LABEL, (_, label) => { count++; return label + MASK; })
    .replace(CPR, (all, date) => {
      if (!isDate(date) || !/[0-9]/.test(all)) return all;
      count++;
      return MASK;
    });
  return { text: out, count };
}

// Samme rensning på alle tekster i et objekt (bruges på det, der sendes videre)
export function scrubDeep(v) {
  if (typeof v === 'string') return scrubCpr(v).text;
  if (Array.isArray(v)) return v.map(scrubDeep);
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [scrubCpr(k).text, scrubDeep(x)]));
  return v;
}
