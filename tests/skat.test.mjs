import test from 'node:test';
import assert from 'node:assert/strict';
import { scrubCpr, scrubDeep, MASK } from '../supabase/functions/skattetjek/cpr.js';
import { tal, budgetSummary, salaryEstimate } from '../skat/logic.js';

test('CPR fjernes i de almindelige og de fejllæste former', () => {
  const nr = ['010180-1234', '0101801234', '010180 1234', '01 01 80 - 1234', 'O1O18O-I234', '310375–9876', '010180-XXXX', '610180-1234', '010180=1234'];
  for (const n of nr) {
    const r = scrubCpr(`Navn: Test Testesen ${n} slut`);
    assert.equal(r.text, `Navn: Test Testesen ${MASK} slut`, n);
    assert.equal(r.count, 1, n);
  }
  assert.ok(!scrubCpr('CPR-nr.: 999999-1234').text.includes('1234'));
  assert.ok(!scrubCpr('Personnummer   01018O1234').text.includes('1234'));
});

test('beløb og datoer overlever', () => {
  const t = 'Lønindkomst 412.000 kr. Renter 23456,00 Periode 01.12.2026 - 31.12.2026 SE-nr 12345678 A-skat 12 345,67 2027';
  assert.equal(scrubCpr(t).text, t);
});

test('scrubDeep renser hele objekter', () => {
  assert.deepEqual(scrubDeep({ a: ['010180-1234'], b: 5, c: { d: 'ok' } }), { a: [MASK], b: 5, c: { d: 'ok' } });
});

test('tal læser danske og maskinelle skrivemåder', () => {
  assert.equal(tal('412.000'), 412000);
  assert.equal(tal('1.234,50 kr.'), 1234.5);
  assert.equal(tal('1234.50'), 1234.5);
  assert.equal(tal('38 %'), 38);
  assert.equal(tal(''), null);
  assert.equal(tal('ukendt'), null);
});

const post = (date, amount, person, category, desc) => ({ date: new Date(date), amount, category, desc, assignments: [{ person, amount }] });

test('budgetudtrækket tager kun egne og fælles skatteposter med', () => {
  const s = budgetSummary([
    post('2026-10-30', 30000, 'Rune', 'Løn & indkomst', 'Løn'),
    post('2026-10-30', 28000, 'Lærke', 'Løn & indkomst', 'Løn'),
    post('2026-10-01', -9000, 'Fælles', 'Bolig', 'Totalkredit 123456789'),
    post('2026-10-02', -600, 'Lærke', 'Diverse', 'A-kasse'),
    post('2026-10-03', -450, 'Rune', 'Diverse', 'Fagforening IDA'),
    post('2026-10-04', -100, 'Rune', 'Dagligvarer', 'Netto'),
  ], 'Rune', new Date('2026-12-23'));
  assert.deepEqual(s.loen_udbetalt_pr_maaned, { '2026-10': 30000 });
  assert.deepEqual(s.posteringer.map((p) => [p.tekst, p.konto, p.sum]), [['Totalkredit …', 'fælles', -9000], ['Fagforening IDA', 'egen', -450]]);
});

test('lønskøn: år til dato, lønsedler og kontoen', () => {
  const now = new Date('2026-12-23'), f = { loen: '480000', traekprocent: '38', fradrag_md: '5000' };
  assert.equal(salaryEstimate(f, [{ periode: '2026-10', aatd_a_indkomst: '420000' }], {}, now).beregnet, 504000);
  assert.equal(salaryEstimate(f, [{ periode: '2026-10', am_bidrag: '3200' }, { periode: '2026-11', am_bidrag: '3360' }], {}, now).beregnet, 492000);
  // L = 40000 efter AM: netto = 40000 - 35000 * 0,38 = 26700
  const net = salaryEstimate(f, [], { loen_udbetalt_pr_maaned: { '2026-10': 26700, '2026-11': 26700, '2026-12': 1 } }, now);
  assert.equal(net.beregnet, Math.round(40000 / 0.92 * 12));
  assert.equal(net.sikkerhed, 'løst skøn');
  assert.equal(salaryEstimate({}, [], { loen_udbetalt_pr_maaned: {} }, now), null);
});
