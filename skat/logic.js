// Skattetjek: rene regnefunktioner uden DOM, så de kan testes i Node.

// Samme nøgler som i supabase/functions/skattetjek/index.ts
export const FORSKUD_FELTER = [
  ['aar', 'Indkomstår'], ['loen', 'Lønindkomst'], ['anden_indkomst', 'Anden indkomst / B-indkomst'], ['renteudgifter', 'Renteudgifter'],
  ['renteindtaegter', 'Renteindtægter'], ['befordring', 'Befordringsfradrag'], ['befordring_km', 'Km pr. arbejdsdag'], ['fagforening', 'Fagforening'],
  ['akasse', 'A-kasse'], ['pension_fradrag', 'Privat pension (fradrag)'], ['service_fradrag', 'Service-/håndværkerfradrag'], ['gaver', 'Gaver'],
  ['traekprocent', 'Trækprocent'], ['fradrag_md', 'Fradrag pr. måned'], ['skat_i_alt', 'Beregnet skat i alt'],
];
export const LOEN_FELTER = [
  ['periode', 'Måned (ÅÅÅÅ-MM)'], ['brutto', 'Bruttoløn'], ['am_bidrag', 'AM-bidrag'], ['a_skat', 'A-skat'], ['netto', 'Udbetalt'],
  ['traekprocent', 'Trækprocent'], ['fradrag', 'Fradrag'], ['pension_egen', 'Eget pensionsbidrag'], ['pension_firma', 'Firmaets pensionsbidrag'],
  ['atp', 'ATP'], ['aatd_a_indkomst', 'A-indkomst år til dato'], ['aatd_a_skat', 'A-skat år til dato'],
];

// "412.000", "412000", "1.234,50", "38 %" -> tal. Tomt eller ulæseligt -> null
export function tal(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  let s = String(v ?? '').replace(/kr\.?|dkk|%|\s/gi, '');
  if (!s) return null;
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  else if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

const TAX_WORDS = /rente|realkredit|totalkredit|nordea kredit|jyske kredit|boligl[åa]n|\bl[åa]n\b|a-?kasse|fagfor|\b3f\b|\bhk\b|\bida\b|dj[øo]f|dansk metal|pension|\bbsu\b|b[øo]rneopsparing|r[øo]de kors|unicef|kr[æa]ftens|folkekirkens|red barnet|l[æa]ger uden|h[åa]ndv[æa]rk|reng[øo]ring|vinduespud|b[øo]rnebidrag|udbytte|skattestyrelsen|overskydende skat|restskat|sygeforsikring/i;
const SALARY_CATEGORY = 'Løn & indkomst';
const ym = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
const round = (n) => Math.round(n);

// Kun det fra budgettet, der har med skatten at gøre: personens lønindbetalinger og skatterelevante posteringer (egne og fælles).
export function budgetSummary(transactions, person, now = new Date()) {
  const from = new Date(now.getFullYear() - 1, now.getMonth(), 1);
  const share = (t, p) => (t.assignments || []).find((a) => a.person === p)?.amount || 0;
  const loen = {}, groups = new Map();
  for (const t of transactions) {
    const d = t.date instanceof Date ? t.date : new Date(t.date);
    if (!(d >= from)) continue;
    const own = share(t, person), joint = share(t, 'Fælles');
    if (!own && !joint) continue;
    if (t.category === SALARY_CATEGORY && t.amount > 0) {
      if (own) loen[ym(d)] = round((loen[ym(d)] || 0) + own);
      continue;
    }
    if (!TAX_WORDS.test(`${t.desc || ''} ${t.category || ''}`)) continue;
    const tekst = String(t.desc || '').replace(/\d{4,}/g, '…').trim().slice(0, 60);
    const key = tekst.toLowerCase() + (own ? '|egen' : '|faelles');
    const g = groups.get(key) || { tekst, kategori: t.category || '', konto: own ? 'egen' : 'fælles', antal: 0, sum: 0, foerste: ym(d), sidste: ym(d) };
    const m = ym(d);
    g.antal++; g.sum = round(g.sum + (own || joint));
    if (m < g.foerste) g.foerste = m;
    if (m > g.sidste) g.sidste = m;
    groups.set(key, g);
  }
  const posteringer = [...groups.values()].sort((a, b) => Math.abs(b.sum) - Math.abs(a.sum)).slice(0, 60);
  return { loen_udbetalt_pr_maaned: Object.fromEntries(Object.entries(loen).sort()), posteringer };
}

// Sammenligner lønnen i forskudsopgørelsen med lønsedlerne, eller med indbetalingerne hvis der ingen lønsedler er.
export function salaryEstimate(forskud, loensedler, summary, now = new Date()) {
  const ventet = tal(forskud.loen);
  const rows = loensedler.map((l) => ({ p: String(l.periode || ''), brutto: tal(l.brutto), am: tal(l.am_bidrag), pension: tal(l.pension_egen), atp: tal(l.atp), aatd: tal(l.aatd_a_indkomst) }));
  let aar = null, grundlag = '', sikkerhed = '';

  // A-indkomst i en måned: AM-bidraget er 8 % af den. Ellers bruttoløn minus eget pensionsbidrag og ATP.
  const monthly = rows.map((r) => (r.am ? r.am / 0.08 : r.brutto ? r.brutto - (r.pension || 0) - (r.atp || 0) : null)).filter((v) => v > 0);
  const ytd = rows.filter((r) => r.aatd > 0 && /^\d{4}-\d{2}$/.test(r.p)).sort((a, b) => a.p.localeCompare(b.p)).pop();
  if (ytd) {
    aar = ytd.aatd / Number(ytd.p.slice(5)) * 12;
    grundlag = `År til dato på lønsedlen for ${ytd.p}, omregnet til 12 måneder`;
    sikkerhed = 'godt';
  } else if (monthly.length) {
    aar = monthly.reduce((a, b) => a + b, 0) / monthly.length * 12;
    grundlag = `Gennemsnit af ${monthly.length} ${monthly.length === 1 ? 'lønseddel' : 'lønsedler'} gange 12 (uden bonus og feriepenge)`;
    sikkerhed = 'godt';
  } else {
    const thisMonth = ym(now);
    const net = Object.entries(summary.loen_udbetalt_pr_maaned || {}).filter(([m]) => m < thisMonth).slice(-12).map(([, v]) => v);
    const pct = tal(forskud.traekprocent), fradrag = tal(forskud.fradrag_md);
    if (net.length && pct > 0 && pct < 70 && fradrag >= 0) {
      const n = net.reduce((a, b) => a + b, 0) / net.length, t = pct / 100;
      // netto = L - (L - fradrag) * t, hvor L er lønnen efter AM-bidrag
      const L = Math.max(n, (n - fradrag * t) / (1 - t));
      aar = L / 0.92 * 12;
      grundlag = `Skøn ud fra løn udbetalt på kontoen i ${net.length} måneder, trækprocent og fradrag (uden pension og ATP)`;
      sikkerhed = 'løst skøn';
    }
  }
  if (aar == null) return null;
  return { ventet, beregnet: round(aar), forskel: ventet == null ? null : round(aar - ventet), grundlag, sikkerhed };
}
