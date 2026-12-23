// Læser PDF'er og billeder helt i browseren. Intet herfra sender noget nogen steder hen.
// pdf.js og Tesseract ligger i vendor/ocr og hentes først, når der vælges en fil.
import { scrubCpr } from '../supabase/functions/skattetjek/cpr.js';

const DIR = new URL('../vendor/ocr/', import.meta.url).href;
let pdfjs = null, ocr = null;

async function pdfLib() {
  if (!pdfjs) {
    pdfjs = await import(DIR + 'pdf.min.mjs');
    pdfjs.GlobalWorkerOptions.workerSrc = DIR + 'pdf.worker.min.mjs';
  }
  return pdfjs;
}

async function ocrWorker() {
  if (!window.Tesseract) await new Promise((ok, fail) => {
    const s = document.createElement('script');
    s.src = DIR + 'tesseract.min.js'; s.onload = ok; s.onerror = () => fail(new Error('Kunne ikke hente tekstgenkendelsen.'));
    document.head.appendChild(s);
  });
  if (!ocr) ocr = window.Tesseract.createWorker('dan', 1, {
    workerPath: DIR + 'worker.min.js', corePath: DIR.replace(/\/$/, ''), langPath: DIR.replace(/\/$/, ''), workerBlobURL: false,
  }).catch((e) => { ocr = null; throw e; });
  return ocr;
}

async function ocrCanvas(canvas) {
  const w = await ocrWorker();
  const { data } = await w.recognize(canvas);
  return data.text;
}

async function imageCanvas(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const k = Math.min(2.5, 2400 / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return c;
  } finally { URL.revokeObjectURL(url); }
}

// Tekststumperne samles til linjer efter deres placering, så tal står på samme linje som deres navn
export function pageLines(items) {
  const lines = [];
  for (const it of items) {
    if (!it.str || !it.str.trim()) continue;
    const x = it.transform[4], y = it.transform[5];
    let line = lines.find((l) => Math.abs(l.y - y) < 3);
    if (!line) lines.push((line = { y, parts: [] }));
    line.parts.push({ x, s: it.str });
  }
  return lines.sort((a, b) => b.y - a.y).map((l) => l.parts.sort((a, b) => a.x - b.x).map((p) => p.s).join('  ')).join('\n');
}

async function pdfText(file, say) {
  const lib = await pdfLib();
  const task = lib.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false });
  let doc;
  try { doc = await task.promise; }
  catch (e) { throw new Error(e?.name === 'PasswordException' ? `${file.name} har en adgangskode. Gem den uden, eller tag et skærmbillede.` : `${file.name} kunne ikke læses som PDF.`); }
  const out = [];
  try {
    for (let i = 1; i <= Math.min(doc.numPages, 12); i++) {
      const page = await doc.getPage(i);
      let text = pageLines((await page.getTextContent()).items);
      if (text.replace(/\s/g, '').length < 40) { // indscannet side uden tekst
        say(`Tekstgenkender side ${i} …`);
        const vp = page.getViewport({ scale: 2.5 }), c = document.createElement('canvas');
        c.width = vp.width; c.height = vp.height;
        await page.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
        text = await ocrCanvas(c);
      }
      out.push(text);
    }
  } finally { await task.destroy(); }
  return out.join('\n');
}

// -> { text, cpr } hvor CPR-numre allerede er fjernet fra teksten
export async function readFile(file, say = () => {}) {
  say(`Læser ${file.name} …`);
  const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
  let text;
  if (isPdf) text = await pdfText(file, say);
  else {
    let canvas;
    try { canvas = await imageCanvas(file); } catch (e) { throw new Error(`${file.name} kunne ikke åbnes som billede.`); }
    say(`Tekstgenkender ${file.name} … (første gang tager det lidt længere)`);
    text = await ocrCanvas(canvas);
  }
  const r = scrubCpr(text);
  return { text: r.text.trim(), cpr: r.count };
}
