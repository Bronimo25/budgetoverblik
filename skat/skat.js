// Skattetjek-fanen. Vises for konti med adgang til økonomien; hver ser kun sine egne tal.
// Bruger sb og transactions fra index.html. Filerne læses i browseren (files.js); kun renset tekst sendes.
import { FORSKUD_FELTER, LOEN_FELTER, budgetSummary, salaryEstimate, tal } from './logic.js';
import { readFile } from './files.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const kr = (n) => new Intl.NumberFormat('da-DK', { maximumFractionDigits: 0 }).format(Math.round(n)) + ' kr.';
const ICON = '<svg class="ni" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 3h9l4 4v14H6z"/><path d="M15 3v4h4M9 14l2 2 4-4"/></svg>';

let person = null, userId = null;
const blank = () => ({ forskud: {}, loensedler: [], satser: null, resultat: null, tjekket: null });
let data = blank();
let picked = { forskud: [], loen: [] }; // { name, text, cpr } pr. fil; holdes kun i hukommelsen
let busy = '';

const CSS = `
  .skat{max-width:820px}
  .skat .rules-card{margin-bottom:1rem}
  .skat h3{font-size:.98rem;margin:0 0 .35rem}
  .skat p{font-size:.87rem;line-height:1.5}
  .skat .muted{color:var(--muted)}
  .skat .row{display:flex;gap:.6rem;flex-wrap:wrap;align-items:center;margin:.75rem 0 0}
  .skat button{min-height:44px}
  .skat button.small{min-height:36px}
  .skat ul.files{list-style:none;margin:.5rem 0 0;padding:0;font-size:.84rem}
  .skat ul.files li{display:flex;justify-content:space-between;gap:.75rem;align-items:center;padding:.35rem 0;border-bottom:1px solid var(--line);overflow-wrap:anywhere}
  .skat pre{white-space:pre-wrap;overflow-wrap:anywhere;max-height:280px;overflow:auto;font:400 .74rem/1.5 'IBM Plex Mono',monospace;background:var(--bg);border:1px solid var(--line);border-radius:10px;padding:.75rem}
  .skat summary{cursor:pointer;font-size:.84rem;padding:.5rem 0}
  .skat .grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(140px,1fr));gap:0 .75rem}
  .skat .grid .modal-field{display:flex;flex-direction:column;justify-content:flex-end}
  .skat .modal-field input{font-size:16px;font-variant-numeric:tabular-nums}
  .skat .fund{border-left:4px solid var(--line);padding:.6rem 0 .6rem .8rem;margin:.75rem 0}
  .skat .fund.ret{border-color:var(--negative)} .skat .fund.tjek{border-color:#d9a000} .skat .fund.ok{border-color:var(--positive)}
  .skat .fund b{display:block;font-size:.9rem}
  .skat .fund p{margin:.25rem 0 0}
  .skat .tag{font-size:.68rem;text-transform:uppercase;letter-spacing:.08em;color:var(--muted)}
  .skat .status{font-size:.86rem;margin:.6rem 0 0;min-height:1.2em}
  .skat .status.err{color:var(--negative)}
  .skat a{color:var(--accent);overflow-wrap:anywhere}`;

function mount() {
  if ($('tab-skat')) return;
  const style = document.createElement('style'); style.id = 'skatStyle'; style.textContent = CSS; document.head.appendChild(style);
  const btn = document.createElement('button');
  btn.dataset.tab = 'skat'; btn.id = 'skatTabBtn'; btn.innerHTML = ICON + 'Skattetjek';
  const nav = $('tabNav');
  nav.insertBefore(btn, nav.querySelector('[data-tab="setup"]'));
  const panel = document.createElement('section');
  panel.className = 'tab-panel'; panel.id = 'tab-skat';
  $('tab-setup').before(panel);
  panel.addEventListener('click', onClick);
  panel.addEventListener('change', onChange);
  render();
}

function unmount() {
  ['tab-skat', 'skatTabBtn', 'skatStyle'].forEach((id) => $(id)?.remove());
  data = blank(); picked = { forskud: [], loen: [] }; person = null;
}

function status(text, error) {
  const el = $('skatStatus');
  if (el) { el.textContent = text; el.classList.toggle('err', !!error); }
}

const field = (key, label, value, attrs) => `<div class="modal-field"><label for="sk-${key}">${esc(label)}</label><input id="sk-${key}" type="text" inputmode="${key.endsWith('periode') ? 'text' : 'decimal'}" value="${esc(value)}" ${attrs}></div>`;

function fileList(kind) {
  return `<ul class="files">${picked[kind].map((f, i) => `<li><span>${esc(f.name)} <span class="muted">· ${f.cpr ? `${f.cpr} CPR-nummer${f.cpr > 1 ? 'e' : ''} fjernet` : 'intet CPR-nummer fundet'}</span></span><button type="button" class="secondary small" data-act="drop" data-kind="${kind}" data-i="${i}">Fjern</button></li>`).join('')}</ul>`;
}

function estimateHTML() {
  const est = salaryEstimate(data.forskud, data.loensedler, budgetSummary(transactions, person));
  if (!est) return '';
  const diff = est.forskel == null ? '' : `<br><b>Forskel: ${est.forskel > 0 ? '+' : ''}${kr(est.forskel)}</b>`;
  return `<div class="rules-card"><h3>Løn før AM-bidrag</h3>
    <p>I forskudsopgørelsen: ${est.ventet == null ? 'ikke udfyldt' : kr(est.ventet)}<br>Beregnet (${esc(est.sikkerhed)}): ${kr(est.beregnet)}${diff}</p>
    <p class="muted">${esc(est.grundlag)}.</p></div>`;
}

function resultHTML() {
  const r = data.resultat;
  if (!r) return '';
  const TAG = { ret: 'Bør rettes', tjek: 'Tjek det', ok: 'Ser rigtigt ud' };
  const links = (data.satser?.kilder || []).filter((u) => /^https:\/\//.test(u));
  return `<div class="rules-card"><h3>Gennemgang</h3>
    <p class="muted">${data.tjekket ? 'Tjekket ' + new Date(data.tjekket).toLocaleDateString('da-DK', { day: 'numeric', month: 'long', year: 'numeric' }) : ''}</p>
    <p>${esc(r.resume)}</p>
    ${(r.fund || []).map((f) => `<div class="fund ${esc(f.status)}"><span class="tag">${TAG[f.status] || ''}${f.felt ? ' · ' + esc(f.felt) : ''}</span><b>${esc(f.titel)}</b>
      ${f.nu || f.forslag ? `<p>${f.nu ? 'Nu: ' + esc(f.nu) : ''}${f.nu && f.forslag ? ' → ' : ''}${f.forslag ? 'Forslag: ' + esc(f.forslag) : ''}</p>` : ''}<p class="muted">${esc(f.forklaring)}</p></div>`).join('')}
    ${r.mangler?.length ? `<p><b>Det mangler jeg:</b></p><ul>${r.mangler.map((m) => `<li><p style="margin:0">${esc(m)}</p></li>`).join('')}</ul>` : ''}
    <details><summary>Satser fra skat.dk, der er regnet med (${esc(data.satser?.aar)})</summary><pre>${esc(data.satser?.satser)}</pre>${links.map((u) => `<p><a href="${esc(u)}" target="_blank" rel="noopener">${esc(u)}</a></p>`).join('')}</details>
    <p class="muted">Det er en hjælp til at finde fejl, ikke skatterådgivning. Du retter selv på skat.dk under Forskudsopgørelse.</p></div>`;
}

function render() {
  const panel = $('tab-skat');
  if (!panel) return;
  const hasText = picked.forskud.length || picked.loen.length;
  const hasNumbers = Object.values(data.forskud).some((v) => typeof v === 'string' && v) || data.loensedler.length;
  const andre = data.forskud.andre || [];
  panel.innerHTML = `<div class="skat">
    <span class="eyebrow">Skattetjek · ${esc(person)}</span><h2>Passer din forskudsopgørelse?</h2>
    <div class="rules-card">
      <h3>1. Vælg filer</h3>
      <p class="muted">PDF eller skærmbilleder. Filerne læses her på din enhed, og CPR-numre fjernes, før teksten sendes til Claude. Filerne gemmes ikke.</p>
      <div class="row"><button type="button" data-act="pick" data-kind="forskud">Forskudsopgørelse</button><button type="button" class="secondary" data-act="pick" data-kind="loen">Lønsedler</button></div>
      <input type="file" id="skatFile-forskud" accept="application/pdf,image/*" multiple>
      <input type="file" id="skatFile-loen" accept="application/pdf,image/*" multiple>
      ${picked.forskud.length ? '<p><b>Forskudsopgørelse</b></p>' + fileList('forskud') : ''}
      ${picked.loen.length ? '<p><b>Lønsedler</b></p>' + fileList('loen') : ''}
      ${hasText ? `<details><summary>Se præcis den tekst, der sendes</summary><pre>${esc([...picked.forskud, ...picked.loen].map((f) => `— ${f.name} —\n${f.text}`).join('\n\n'))}</pre></details>
        <div class="row"><button type="button" data-act="read">Aflæs tallene</button></div>` : ''}
    </div>
    <div class="rules-card">
      <h3>2. Kontrollér tallene</h3>
      <p class="muted">Ret det, der er læst forkert, og udfyld selv det, der mangler. Årsbeløb i kroner.</p>
      <div class="grid">${FORSKUD_FELTER.map(([k, l]) => field(k, l, data.forskud[k] || '', `data-f="${k}"`)).join('')}
      ${andre.map((a, i) => field('andre' + i, a.navn, a.beloeb, `data-andre="${i}"`)).join('')}</div>
      ${data.loensedler.map((row, i) => `<details ${data.loensedler.length === 1 ? 'open' : ''}><summary>Lønseddel ${esc(row.periode || i + 1)}${tal(row.netto) != null ? ' · udbetalt ' + kr(tal(row.netto)) : ''}</summary>
        <div class="grid">${LOEN_FELTER.map(([k, l]) => field(`${i}-${k}`, l, row[k] || '', `data-l="${i}" data-f="${k}"`)).join('')}</div>
        <div class="row"><button type="button" class="secondary small" data-act="droploen" data-i="${i}">Fjern lønseddel</button></div></details>`).join('')}
      <div class="row"><button type="button" class="secondary small" data-act="addloen">+ Tast en lønseddel ind</button></div>
    </div>
    <div id="skatEstimate">${estimateHTML()}</div>
    <div class="row" style="margin:0 0 1rem"><button type="button" data-act="check" ${hasNumbers ? '' : 'disabled'}>Tjek forskudsopgørelsen</button>
      <button type="button" class="secondary" data-act="clear">Slet mine skattetal</button></div>
    <p class="status" id="skatStatus" role="status" aria-live="polite">${esc(busy)}</p>
    ${resultHTML()}
  </div>`;
  lock();
}

function lock() {
  $('tab-skat')?.querySelectorAll('button[data-act]').forEach((b) => { if (busy) b.disabled = true; });
}

async function run(text, fn) {
  if (busy) return;
  busy = text; status(text); lock();
  const uid = userId;
  try {
    await fn((t) => { busy = t; status(t); });
    if (uid !== userId) return;
    busy = ''; render();
  } catch (e) {
    console.error(e);
    busy = ''; render(); status(e.message || String(e), true);
  } finally { busy = ''; }
}

async function call(body) {
  const { data: out, error } = await sb.functions.invoke('skattetjek', { body });
  if (error) {
    const j = await error.context?.json?.().catch(() => null);
    throw new Error(j?.error || 'Kunne ikke kontakte skattetjekket. Prøv igen.');
  }
  if (!out || out.error) throw new Error(out?.error || 'Intet svar. Prøv igen.');
  return out;
}

async function save() {
  const { error } = await sb.from('skattetjek').upsert({ data, updated_at: new Date().toISOString() });
  if (error) { console.error(error); status('Tallene kunne ikke gemmes.', true); }
}

function onChange(e) {
  const el = e.target;
  if (el.type === 'file') {
    const kind = el.id.endsWith('loen') ? 'loen' : 'forskud', files = [...el.files];
    el.value = '';
    if (!files.length) return;
    run('Læser filerne …', async (say) => {
      for (const f of files) {
        const r = await readFile(f, say);
        if (!r.text) throw new Error(`Der blev ikke fundet tekst i ${f.name}.`);
        picked[kind].push({ name: f.name, ...r });
      }
    });
    return;
  }
  if (el.dataset.andre != null) data.forskud.andre[+el.dataset.andre].beloeb = el.value.trim();
  else if (el.dataset.l != null) data.loensedler[+el.dataset.l][el.dataset.f] = el.value.trim();
  else if (el.dataset.f) data.forskud[el.dataset.f] = el.value.trim();
  else return;
  data.resultat = null; // tallene er ændret, så den gamle gennemgang gælder ikke længere
  // Kun beregningen og knappen opdateres, så tastaturet ikke lukker, når man går til næste felt
  $('skatEstimate').innerHTML = estimateHTML();
  $('tab-skat').querySelector('[data-act="check"]').disabled = false;
  save();
}

function onClick(e) {
  const b = e.target.closest('button[data-act]');
  if (!b) return;
  const { act, kind, i } = b.dataset;
  if (act === 'pick') $('skatFile-' + kind).click();
  else if (act === 'drop') { picked[kind].splice(+i, 1); render(); }
  else if (act === 'addloen') { data.loensedler.push({}); render(); }
  else if (act === 'droploen') { data.loensedler.splice(+i, 1); data.resultat = null; render(); save(); }
  else if (act === 'clear') {
    if (!confirm('Slet de aflæste tal og den seneste gennemgang?')) return;
    data = blank(); picked = { forskud: [], loen: [] }; render();
    sb.from('skattetjek').delete().not('user_email', 'is', null).then(({ error }) => error && status('Kunne ikke slette.', true));
  }
  else if (act === 'read') run('Claude aflæser tallene …', async () => {
    const out = await call({ action: 'read', forskud: picked.forskud.map((f) => f.text).join('\n'), loensedler: picked.loen.map((f) => f.text) });
    // Kun det, der blev fundet, overskriver. Tal fra tidligere indlæsninger bliver stående
    const found = Object.fromEntries(Object.entries(out.forskud).filter(([, v]) => v.length));
    data.forskud = { ...data.forskud, ...found };
    for (const row of out.loensedler) {
      const at = data.loensedler.findIndex((x) => x.periode && x.periode === row.periode);
      if (at < 0) data.loensedler.push(row); else data.loensedler[at] = row;
    }
    data.loensedler.sort((a, b) => String(a.periode).localeCompare(String(b.periode)));
    data.resultat = null;
    await save();
  });
  else if (act === 'check') run('Henter årets satser på skat.dk …', async (say) => {
    const aar = tal(data.forskud.aar);
    if (!aar) throw new Error('Skriv indkomståret i feltet øverst under tallene.');
    if (data.satser?.aar !== aar || Date.now() - Date.parse(data.satser.hentet) > 7 * 864e5) {
      data.satser = { ...(await call({ action: 'rates', aar })), hentet: new Date().toISOString() };
    }
    say('Claude gennemgår tallene … det tager op til et par minutter.');
    const budget = budgetSummary(transactions, person);
    data.resultat = await call({ action: 'check', satser: data.satser.satser, budget, tal: { forskud: data.forskud, loensedler: data.loensedler, loenberegning: salaryEstimate(data.forskud, data.loensedler, budget), i_dag: new Date().toISOString().slice(0, 10) } });
    data.tjekket = new Date().toISOString();
    await save();
  });
}

async function start(session) {
  if (!session) { userId = null; unmount(); return; }
  if (session.user.id === userId) return;
  unmount();
  userId = session.user.id;
  const { data: name, error } = await sb.rpc('skattetjek_person');
  if (error || !name || session.user.id !== userId) { if (error) userId = null; return; }
  person = name;
  const { data: row } = await sb.from('skattetjek').select('data').maybeSingle();
  if (session.user.id !== userId) return;
  data = { ...blank(), ...(row?.data || {}) };
  mount();
}
// setTimeout: supabase-js låser, hvis man kalder den inde fra selve lytteren
sb.auth.onAuthStateChange((_event, session) => setTimeout(() => start(session), 0));
