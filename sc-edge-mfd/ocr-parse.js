// SC Edge MFD: reading the text of a screen crop (refinery order, inventory) into form values.
// Used by the panel page (after tesseract.js reads the crop) and by tests in Node.
//
// The block marked "From Moody's SC Companion" is adapted from refinery-ocr.js in
// github.com/moodytechndev/sc-companion-releases (not a verbatim copy: edited for this panel), under its MIT licence:
//
//   MIT License
//   Copyright (c) 2026 Moody Technical Development Solutions
//   Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated
//   documentation files (the "Software"), to deal in the Software without restriction, including without limitation
//   the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to
//   permit persons to whom the Software is furnished to do so, subject to the following conditions:
//   The above copyright notice and this permission notice shall be included in all copies or substantial portions of
//   the Software.
//   THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE
//   WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR
//   COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR
//   OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
//
// Everything outside that block: Copyright (C) 2026 redbat10 (written with Claude), GPL-3.0-or-later (see LICENSE).
(function (root) {
'use strict';

// ======================= From Moody's SC Companion (refinery-ocr.js), MIT; edited for this panel (more ores, days, cost, guards; some edits marked CHANGED) =======================
const REFINERY_METHODS = [
  'Cormack Method', 'Dinyx Solventation', 'Electrostarolysis', 'Ferron Exchange',
  'Gaskin Process', 'Kazen Winnowing', 'Pyrometric Chromalysis',
  'Thermonatic Deposition', 'XCR Reaction',
];
const KNOWN_MATERIALS = [
  'Agricium', 'Aluminum', 'Beryl', 'Bexalite', 'Borase', 'Carbon', 'Chlorine',
  'Copper', 'Corundum', 'Diamond', 'Fluorine', 'Gold', 'Hadanite', 'Hephaestanite',
  'Hydrogen', 'Ice', 'Inertite', 'Iron', 'Laranite', 'Quantainium', 'Quartz',
  'Silicon', 'Stileron', 'Taranite', 'Tin', 'Titanium', 'Tungsten',
  // the rest of the mineable ores (Riccite is what many players refine; none of these were being read)
  'Aphorite', 'Aslarite', 'Beradom', 'Carinite', 'Dolivine', 'Feynmaline', 'Glacosite', 'Jaclium',
  'Janalite', 'Lindinium', 'Ouratite', 'Riccite', 'Sadaryx', 'Saldynium', 'Savrilium', 'Torite',
  'Construction Pieces', 'Construction Rubble', 'Construction Salvage',
  'Construction Materials', 'Scrap', 'Waste',
  'Recycled Material Composite', 'Inert Materials',
];

// Method names are safe to substring-match across the whole screen — unlike ore
// names, they don't also appear in the sidebar.
function extractMethod(lowerText) {
  for (const m of REFINERY_METHODS) {
    if (lowerText.includes(m.toLowerCase())) return m;
  }
  return null;
}

// Column headers/labels are two or three words wide (e.g. "MATERIALS SELECTED"),
// and a column narrower than the label can make Tesseract wrap it onto its own
// line — the literal character between the words then becomes a newline instead
// of a space, which an exact-substring search (`indexOf('materials selected')`)
// would silently fail to find. Every multi-word anchor below matches on flexible
// whitespace (`\s+`, which matches newlines too) instead, for that reason.
function findLabel(lowerText, pattern, fromIndex = 0) {
  const m = lowerText.slice(fromIndex).match(pattern);
  if (!m) return null;
  const start = fromIndex + m.index;
  return { start, end: start + m[0].length };
}

// In-game format is "32m 0s" / "1h 5m 30s" (letters, not colons). This used to
// anchor on the "PROCESSING TIME" label, but real captures show that label is
// almost never OCR'd intact ("iis TIME", "EROGESSING JHE") even when the actual
// duration digits right next to it come through fine — so this searches the
// whole text for an h+m(+s) or m+s cluster instead of requiring the label.
// Requiring two adjacent units (not just a lone "12m") is what keeps this from
// matching an unrelated stray number elsewhere on screen.
function extractDuration(text) {
  // Long jobs show days ("2d 5h 30m", "1d 4h"). Without this the h+m pattern below would read
  // just "5h 30m" and the job would be a day or more short. Days are folded into hours.
  let m = text.match(/(\d{1,2})\s*d[^a-zA-Z0-9]{0,6}(\d{1,2})\s*h(?:[^a-zA-Z0-9]{0,6}(\d{1,2})\s*m)?(?:[^a-zA-Z0-9]{0,6}(\d{1,2})\s*s)?\b/i);
  if (m) return { h: parseInt(m[1], 10) * 24 + parseInt(m[2], 10), m: m[3] ? parseInt(m[3], 10) : 0, s: m[4] ? parseInt(m[4], 10) : 0 };
  m = text.match(/(\d{1,3})\s*h[^a-zA-Z0-9]{0,6}(\d{1,2})\s*m(?:[^a-zA-Z0-9]{0,6}(\d{1,2})\s*s)?\b/i);
  if (m) return { h: parseInt(m[1], 10), m: parseInt(m[2], 10), s: m[3] ? parseInt(m[3], 10) : 0 };
  m = text.match(/(\d{1,3})\s*m[^a-zA-Z0-9]{0,6}(\d{1,2})\s*s\b/i);
  if (m) return { h: 0, m: parseInt(m[1], 10), s: parseInt(m[2], 10) };
  return null;
}

// The "MATERIALS SELECTED / QUALITY / QTY / YIELD / REFINE" column headers sit on
// the same visual row as (and sometimes the same OCR line as) "MATERIALS SELECTED"
// itself, so anchoring there and taking "whatever comes next" risks grabbing the
// header remainder instead of the actual material row. "REFINE" is the last header
// column — anchor past *that* instead, so the search always starts at the data row.
function materialRowStart(lowerText, fromIdx) {
  const refine = findLabel(lowerText, /refine/, fromIdx);
  return refine ? refine.end : fromIdx;
}

// A real material row's line isn't just the name — OCR glues on neighboring UI
// noise ("bie ae CONSTRUCTIONPI", "oil ADDED. TT  TRUCTION PIECES"), and the name
// itself can be clipped at either end (missing "CONS" prefix, or missing "ECES"
// suffix). Whole-line containment breaks on the first, and exact-name containment
// breaks on the second — so this checks whether any long contiguous chunk of the
// known name (spaces stripped from both sides) shows up anywhere in the line.
function fuzzyChunkIncludes(lineCompact, nameCompact) {
  if (lineCompact.includes(nameCompact)) return true;
  const minLen = Math.max(6, Math.floor(nameCompact.length * 0.6));
  for (let len = nameCompact.length; len >= minLen; len--) {
    for (let start = 0; start + len <= nameCompact.length; start++) {
      if (lineCompact.includes(nameCompact.slice(start, start + len))) return true;
    }
  }
  return false;
}

// Anchored on "MATERIALS SELECTED" (unique to the job panel) rather than a blind
// scan, to avoid the sidebar false-positive problem. Handles a materials list
// longer than one screen the same way a single row is handled: each line in the
// block is tried independently, so a frame that only shows rows 3-5 (because the
// user scrolled the in-game list before this shot) still contributes those rows.
function extractMaterialRows(text, lowerText) {
  const label = findLabel(lowerText, /materials\s+selected/);
  if (!label) return [];
  const from = materialRowStart(lowerText, label.start);
  const totalCost = findLabel(lowerText, /total\s+cost/, from);
  const to = totalCost ? totalCost.start : from + 500; // generous cap for a long scrolled list
  const lines = text.slice(from, to).split('\n').map(s => s.trim()).filter(Boolean);

  const rows = [];
  for (const line of lines) {
    const nums = line.match(/\d+(?:\.\d+)?/g) || [];
    if (nums.length < 3) continue; // not a data row — [QUALITY, QTY, YIELD] per row
    const lineCompact = line.replace(/[^a-zA-Z]/g, '').toLowerCase();
    if (lineCompact.length < 3) continue;
    const match = KNOWN_MATERIALS.find(name => fuzzyChunkIncludes(lineCompact, name.toLowerCase().replace(/[^a-z]/g, '')));
    if (!match) continue;
    const tail = nums.slice(-3); // last 3 numbers on the line = quality, qty, yield
    rows.push({ name: match, quality: tail[0], yield: tail[2] });
  }
  return rows;
}

// The refinery fee shown on the setup screen: "TOTAL COST 415.00 aUEC". The label is
// often garbled ("TOTAL cosT", "TOTAL COST") and the unit comes out as "UEC" / "°C" /
// "“=", so this takes the first number after the label and ignores whatever follows.
function extractTotalCost(text) {
  const m = String(text || '').match(/(?:t?otal|tal)\s*cos[t7l]?[^0-9\n]{0,6}(\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)(?!\d)/i);   // CHANGED: "1234UEC" read 123
  if (!m) return null;
  const v = parseFloat(m[1].replace(/,/g, ''));
  return Number.isFinite(v) && v >= 0 && v < 10000000 ? v : null;
}

// Real capture confirms the station name sits on the SAME OCR line as the anchor
// ("1 AMBITIOUS DREAM STATION REFINEMENT CENTER"), immediately before "STATION" —
// and that "CENTER" itself is frequently clipped ("REFINEMENT C"), so the anchor
// only requires "refinement". Pulling single/double-letter OCR noise tokens
// ("|", "V7", "1", "§") off that line via a letters-only word filter is what
// isolates the real name — grabbing the whole line (or two) as one blob, as this
// used to, pulls in unrelated UI fragments from earlier on the same line.
function extractNameWords(segment) {
  const words = segment.match(/[a-zA-Z]{3,}/g) || [];
  while (words.length && /^(station|refinement|center)$/i.test(words[words.length - 1])) {
    words.pop();
  }
  return words;
}

// Returned as raw cleaned text, not matched against a location list: the renderer
// owns the definitive station list (the Add Job modal's own dropdown), so it does
// the fuzzy-matching itself rather than main.js duplicating that list.
//
// No same-line-above fallback: an icon frequently overlaps the station name
// entirely (OCR reads it as a single "©" glyph), and when that happens the
// previous line is just unrelated UI text — a real capture proved this by
// returning "pad aie proses TEREST" from two lines up. Returning nothing here
// is safer than returning confident-looking garbage.
function extractLocation(text, lowerText) {
  const label = findLabel(lowerText, /refinement(\s+center)?/);
  if (!label) return null;
  const lineStart = text.lastIndexOf('\n', label.start - 1) + 1;
  const words = extractNameWords(text.slice(lineStart, label.start));
  const candidate = words.slice(-4).join(' ');
  return candidate.length >= 3 ? candidate : null;
}

// A running job's panel can sit beside the setup panel, and its "TIME REMAINING 58m 25s" is not the new job's
// "PROCESSING TIME 1h 39m": "remaining" and the duration right after it are cut out before looking for the job's duration
// (only that part: the reader can put both times on one line).
const withoutRemaining = (text) => text.replace(/remain\w*[^a-z0-9\n]*(?:\d{1,3}\s*[dhms](?![a-z])[^a-z0-9\n]*)*/gi, ' ');

function parseRefineryOcrText(text) {
  const lowerText = text.toLowerCase();
  return {
    method: extractMethod(lowerText),
    duration: extractDuration(withoutRemaining(text)),
    materials: extractMaterialRows(text, lowerText),
    location: extractLocation(text, lowerText),
    cost: extractTotalCost(text),
    rawText: text,
  };
}

// A character OCR commonly returns in place of a digit, in the number columns.
// "B" is ambiguous (8 or 6); the other letters have one sensible reading.
const DIGIT_LOOKALIKES = { o: '0', O: '0', Q: '0', D: '0', l: '1', I: '1', i: '1', '|': '1', '!': '1',
  Z: '2', z: '2', S: '5', s: '5', G: '6', b: '6', g: '9' };

const median = (arr) => { const s = [...arr].sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : 0; };
const lettersOf = (s) => s.replace(/[^a-zA-Z]/g, '').toLowerCase();

function numberCandidates(rawToken) {
  const token = rawToken.replace(/[^A-Za-z0-9|!]/g, '');   // ";", ":", "'", "." … are noise, not digits
  if (token.length > 8) return null;                      // CHANGED: no cell is that long; each "B" doubles the candidates
  if (!/\d/.test(token)) return null;                     // "o", "@", "®" are toggle-icon debris
  let cands = [''];
  for (const ch of token) {
    if (/\d/.test(ch)) { cands = cands.map(c => c + ch); continue; }
    if (ch === 'B') { cands = cands.flatMap(c => [c + '8', c + '6']); continue; }
    if (DIGIT_LOOKALIKES[ch]) { cands = cands.map(c => c + DIGIT_LOOKALIKES[ch]); continue; }
    return null;
  }
  return { cands: cands.map(Number), clean: /^\d+$/.test(token) };
}

// Parses the OCR text of the cropped materials table. Rows are [name] [quality]
// [qty] [yield] followed by the refine-toggle icon (which OCR reads as "o", "3",
// "@" …) — so it takes the FIRST three numeric cells after the name, not the last.
function parseTableText(text) {
  const rows = [];
  for (const rawLine of text.split('\n')) {
    const line = rawLine.trim();
    if (!line) continue;
    const lineCompact = lettersOf(line);
    if (lineCompact.length < 3) continue;
    // CHANGED for SC Edge MFD: a whole name in the line wins over a partial match ("Taranite" was read as "Laranite")
    const name = findName(KNOWN_MATERIALS, line, lineCompact);   // CHANGED: short names only as whole words
    if (!name) continue;
    // Numbers start after the name. The row's leading icon can read as a digit ("4 IRON
    // (ORE) 521 …"), so start from the first real word; and when the name ends in
    // "(ORE)" skip past that ")" — the FIRST one, because the refine-toggle icon at the
    // end of the row often reads as "E)" / "Ie)".
    const nameStart = Math.max(0, line.search(/[A-Za-z]{3}/));
    const close = line.indexOf(')', nameStart);
    const afterName = (close >= 0 && !/\d/.test(line.slice(nameStart, close)))
      ? line.slice(close + 1) : line.slice(nameStart);
    const cells = [];
    for (const tok of afterName.split(/\s+/)) {
      // Before the quote is requested the yield column holds "--": quality and qty are all there is
      if (cells.length === 2 && /^[-—–_~]{1,3}$/.test(tok)) { cells.push(null); break; }
      const c = numberCandidates(tok);
      if (c) cells.push(c);
      if (cells.length === 3) break;
    }
    if (cells.length < 3) continue;
    rows.push({ name, cells });
  }
  return finalizeTableRows(rows);
}

// Rows of { name, cells: [quality, qty, yield] } (each cell { cands, clean }) → settled rows.
// Shared by the text reading and the cell-by-cell digits reading.
function finalizeTableRows(rows) {
  // Yield ÷ qty is the same for every box of one ore (same station, same method), so
  // the rows of an ore vouch for each other: the ratio most rows agree on settles
  // ambiguous digits (B = 8 or 6) and restores a digit the OCR dropped ("73" for
  // "736", because the refine-toggle icon sits right against the number).
  const TOL = 0.03;
  const refFor = {};
  for (const name of new Set(rows.map(r => r.name))) {
    const ratios = [];
    for (const r of rows.filter(x => x.name === name)) {
      const q = r.cells[1].cands[0];
      if (q > 0 && r.cells[2]) for (const y of r.cells[2].cands) if (y > 0) ratios.push(y / q);
    }
    let best = null, bestCount = 1;                     // need at least 2 rows agreeing
    for (const cand of ratios) {
      const count = ratios.filter(x => Math.abs(x - cand) <= cand * TOL).length;
      if (count > bestCount) { best = cand; bestCount = count; }
    }
    if (best) refFor[name] = best;
  }
  const editDistanceOne = (a, b) => {
    if (a === b) return true;
    if (Math.abs(a.length - b.length) > 1) return false;
    let i = 0; while (i < a.length && i < b.length && a[i] === b[i]) i++;
    if (a.length === b.length) return a.slice(i + 1) === b.slice(i + 1);
    const [s, l] = a.length < b.length ? [a, b] : [b, a];
    return s.slice(i) === l.slice(i + 1);
  };

  const out = [];
  for (const r of rows) {
    let qty = r.cells[1].cands[0];
    const quality = r.cells[0].cands.find(v => v <= 1000) ?? r.cells[0].cands[0];
    const ref = refFor[r.name];
    const noYield = !r.cells[2];                       // not quoted yet: "--" in the yield column
    let yld = noYield ? 0 : r.cells[2].cands[0];
    let repaired = false, fits = false;
    // a yield that was read cleanly vouches for a qty that lost a digit ("33" beside a yield of
    // 151): mend the qty, not the yield
    if (!noYield && ref && qty > 0 && !r.cells[1].clean && r.cells[2].clean && yld > 0) {
      const exp0 = Math.round(qty * ref);
      if (Math.abs(yld - exp0) > Math.max(1, exp0 * TOL)) {
        const eq = Math.round(yld / ref);
        if (editDistanceOne(String(qty), String(eq))) { qty = eq; repaired = true; }
      }
    }
    if (!noYield && ref && qty > 0) {
      const expected = Math.round(qty * ref);
      const near = (v) => Math.abs(v - expected) <= Math.max(1, expected * TOL);
      const ok = r.cells[2].cands.find(near);
      if (ok !== undefined) { yld = ok; fits = true; }
      else if (r.cells[2].cands.some(v => editDistanceOne(String(v), String(expected)))) { yld = expected; repaired = true; }
      else repaired = true;          // doesn't fit its ore's ratio and can't be mended: flag it for review
    }
    if (r.name === 'Inert Materials' || (yld === 0 && !noYield)) continue;   // not refined — no yield to record
    out.push({ name: r.name, quality: String(quality), qty: String(qty), yield: noYield ? '' : String(yld),
      // a reading that disagreed with itself is still trusted when it fits its ore's yield ratio
      clean: !repaired && (r.cells.filter(Boolean).every(c => c.clean) || (fits && r.cells[0].clean)) });
  }
  return out;
}

const OUTPUT_NAMES = KNOWN_MATERIALS.concat([
  'Aslarite', 'Aphorite', 'Dolivine', 'Janalite', 'Ouratite', 'Riccite', 'Savrilium', 'Torite',
  'Lindinium', 'Sadaryx', 'Feynmaline', 'Jaclium', 'Glacosite', 'Saldynium', 'Beradom',
  'Hephaestanite', 'Construction Materials',
]);

function levenshtein(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
  }
  return d[a.length][b.length];
}

// "RON" → "Iron", "CONSTRUCTION MATERIALS" → "Construction Materials"
function closestMaterialName(raw) {
  // Patch 4.10.200 renamed some raw ores in the game ("Raw Ice", "Raw Silicon", "Raw Ouratite", "Hephaestanite (R)"; they were
  // "Ice (Raw)", "Silicon (Raw)", "Ouratite (Raw)", "Heph (Raw)"): read all of them as the plain ore name.
  raw = String(raw || '').replace(/^\s*raw\s+(?=\S)/i, '').replace(/\s*\((raw|ore|r)\)\s*$/i, '').replace(/^\s*heph\s*$/i, 'Hephaestanite');
  const key = lettersOf(raw);
  if (!key) return '';
  let best = null, bestD = Infinity;
  for (const n of OUTPUT_NAMES) {
    const d = levenshtein(key, lettersOf(n));
    if (d < bestD) { best = n; bestD = d; }
  }
  const allow = Math.max(1, Math.floor(key.length * 0.25));
  if (best && bestD <= allow) return best;
  return raw.toLowerCase().replace(/(^|\s)([a-z])/g, (m, a, b) => a + b.toUpperCase()).trim();
}
function flattenWords(data) {
  const out = [];
  for (const b of data.blocks || []) for (const p of b.paragraphs || []) for (const l of p.lines || []) {
    for (const w of l.words || []) {
      out.push({ text: w.text || '', x0: w.bbox.x0, y0: w.bbox.y0, x1: w.bbox.x1, y1: w.bbox.y1 });
    }
  }
  return out;
}

// ======================= end of Moody's code =======================

// A material name in a line of text: a whole name wins over a partial one. Names of 5 letters or fewer ("Ice", "Tin",
// "Iron", "Gold") must stand as a word of their own: with the letters squashed together they turn up inside other words
// ("Medical Device" holds "ice", "Sentinel" holds "tin").
function nameInLine(line, lc, n) {
  const k = lettersOf(n);
  return k.length <= 5 ? new RegExp('(?<![a-z])' + k + '(?![a-z])', 'i').test(line) : lc.includes(k);
}
function findName(list, line, lc) {
  return list.find(n => nameInLine(line, lc, n)) || list.find(n => lettersOf(n).length > 5 && fuzzyChunkIncludes(lc, lettersOf(n)));
}

// ---- refinery order: the crop you drew around the order (materials table, time, cost, method)
// The refinery screen shows QTY and YIELD in cSCU (hundredths of an SCU); the form wants the refined SCU you'll get.
// The COMPLETED work order screen: "MATERIALS YIELDED (CSCU) | QUALITY | YIELD", two numbers per row. Yield is in cSCU.
function completedRows(text) {
  const rows = [];
  for (const raw of String(text || '').split('\n')) {
    const line = raw.trim(), lc = lettersOf(line); if (lc.length < 3) continue;
    if (/yielded|quality|work\s*order|results|storage|collect/i.test(line)) continue;   // not "materials": "Construction Materials" is a row
    const name = findName(KNOWN_MATERIALS, line, lc);
    if (!name) continue;
    const nameEnd = Math.max(0, line.search(/[A-Za-z]{3}/));
    const close = line.indexOf(')', nameEnd), after = close >= 0 && !/\d/.test(line.slice(nameEnd, close)) ? line.slice(close + 1) : line.slice(nameEnd);
    const cells = [];
    for (const tok of after.split(/\s+/)) { const c = numberCandidates(tok); if (c) cells.push(c); if (cells.length === 2) break; }
    if (cells.length < 2) continue;
    const q = cells[0].cands.find(v => v <= 1000) ?? cells[0].cands[0], y = cells[1].cands[0];
    rows.push({ name, quality: String(q), qty: '', yield: String(y), clean: cells[0].clean && cells[1].clean });
  }
  return rows;
}
function readRefinery(text) {
  text = String(text || '');
  let rows = parseTableText(text);
  if (!rows.length) rows = completedRows(text);
  const d = extractDuration(withoutRemaining(text));
  const ores = rows.map(r => {
    const y = Number(r.yield), q = Number(r.qty), cscu = y > 0 ? y : q > 0 ? q : 0;
    return { name: closestMaterialName(r.name) || r.name, scu: cscu ? Math.round(cscu) / 100 : '', q: r.quality !== '' && Number(r.quality) <= 1000 ? Number(r.quality) : '',
      sure: !!r.clean, raw: r.yield ? 'yield' : 'qty' };
  });
  return { method: (extractMethod(text.toLowerCase()) || '').replace(/ Method$/, ''), mins: d ? d.h * 60 + d.m + (d.s >= 30 ? 1 : 0) : null,
    cost: extractTotalCost(text), ores, text };
}

// ---- inventory: the crop you drew around items in the game's inventory (name, amount, quality on each icon).
// Walks the text in order: a material name starts an item; the numbers after it fill amount (has a decimal point, or
// SCU / cSCU after it) and quality (a whole number up to 1000, or after a Q). Everything is shown for you to check.
const GEMS = ['Hadanite', 'Dolivine', 'Aphorite', 'Janalite', 'Beradom', 'Glacosite', 'Feynmaline', 'Carinite', 'Sadaryx', 'Saldynium'];
// Items with their numbers. Handles the game's hover tooltip bar "Gold | 644 | 0.051 SCU" (name, quality, amount)
// and a stack size "3x". Lines about volume/capacity are skipped (they're the container's, not the item's).
// items: any name (other items, not only ores); without it, only known ores and gems are recognised.
function readInventory(text, opts) {
  opts = opts || {};
  const items = []; let cur = null;
  const lines = String(text || '').replace(/\r/g, '').split(/\n/).filter(l => !/volume|capacity|\u00b5scu|uscu/i.test(l));
  const toks = lines.flatMap(line => {
    const out = []; const lc = lettersOf(line);
    let name = lc.length >= 3 ? findName(OUTPUT_NAMES, line, lc) : null, any = false;
    if (!name && opts.anyName) { const m = line.match(/^[^A-Za-z]*([A-Za-z][A-Za-z'\-]*(?:\s+[A-Za-z][A-Za-z'\-]*)*)/); if (m && m[1].replace(/\s/g, '').length >= 3 && !/^(scu|cscu|q)$/i.test(m[1])) { name = m[1].trim(); any = true; } }
    if (name) out.push({ name, any });
    const lastWord = name ? name.split(' ').pop().toLowerCase() : '', at = name ? line.toLowerCase().indexOf(lastWord) : -1;
    const rest = at >= 0 ? line.slice(at + lastWord.length) : line;   // name read a little wrong: look at the whole line
    for (const m of rest.matchAll(/(q\s*)?(\d+(?:[.,]\d+)?)\s*(x\b|c?scu)?/gi)) {
      const u = (m[3] || '').toLowerCase();
      out.push({ num: Number(m[2].replace(',', '.')), q: !!m[1], unit: u, dot: /[.,]/.test(m[2]) });
    }
    return out;
  });
  for (const t of toks) {
    // a name read as "any item" stays as read: no ore was found in it, so "Cold" must not become Gold
    if (t.name) { const n = t.any ? t.name : (closestMaterialName(t.name) || t.name); const known = OUTPUT_NAMES.includes(n) || KNOWN_MATERIALS.includes(n);
      cur = { name: known ? n : t.name, amt: '', q: '', stack: '' }; items.push(cur); continue; }
    if (!cur || !Number.isFinite(t.num)) continue;
    if (t.unit === 'x') { if (cur.stack === '') cur.stack = t.num; continue; }
    const isAmt = t.unit === 'cscu' || t.unit === 'scu' || t.dot;
    if (isAmt) {
      // a real amount arrived: a bare whole number taken as amount before it was the quality ("Gold 644 0.051 SCU")
      if (cur.amt !== '' && cur.q === '' && Number.isInteger(cur.amt) && cur.amt <= 1000) { cur.q = cur.amt; cur.amt = ''; }
      if (cur.amt === '') cur.amt = t.unit === 'cscu' ? Math.round(t.num) / 100 : t.num;
      continue;
    }
    if (t.q && cur.q === '') { cur.q = t.num; continue; }
    if (Number.isInteger(t.num) && cur.amt === '') { cur.amt = t.num; continue; }   // bare whole number: amount first (gems), then quality
    if (cur.q === '' && t.num <= 1000) cur.q = t.num;
  }
  return { items, text };
}

// ---- inventory from word positions: the game shows items as a grid of tiles (name, amount, quality on each icon),
// and a text reader reads straight across a row of tiles. Here each word goes to the item name above it in the same
// column, so the amounts and qualities stay with their own item.
function readInventoryWords(data) {
  const words = flattenWords(data || {}).filter(w => w.text && w.text.trim());
  if (!words.length) return readInventory(data && data.text);
  const names = [], used = new Set();
  // two-word names ("Construction Materials", "Gold (Ore)" reads as one): try a word joined with the next one on its line first
  for (let i = 0; i < words.length - 1; i++) {
    const a = words[i], b = words[i + 1];
    if (Math.abs(a.y0 - b.y0) > (a.y1 - a.y0) * 0.6 || b.x0 - a.x1 > (a.y1 - a.y0) * 2) continue;
    const lc = lettersOf(a.text + b.text), n = OUTPUT_NAMES.find(x => lettersOf(x).length > 8 && lettersOf(x) === lc && /\s/.test(x));
    if (n) { const w = { text: a.text + ' ' + b.text, x0: a.x0, y0: Math.min(a.y0, b.y0), x1: b.x1, y1: Math.max(a.y1, b.y1) };
      names.push({ w, name: n, cx: (w.x0 + w.x1) / 2, h: Math.max(8, w.y1 - w.y0), parts: [] }); used.add(a); used.add(b); i++; }
  }
  for (const w of words) {
    if (used.has(w)) continue;
    const lc = lettersOf(w.text); if (lc.length < 3) continue;
    const n = OUTPUT_NAMES.find(x => lettersOf(x) === lc) || OUTPUT_NAMES.find(x => lc.length >= 5 && fuzzyChunkIncludes(lettersOf(x), lc) && Math.abs(lettersOf(x).length - lc.length) <= 2);
    if (n) names.push({ w, name: closestMaterialName(n) || n, cx: (w.x0 + w.x1) / 2, h: Math.max(8, w.y1 - w.y0), parts: [] });
  }
  if (!names.length) return readInventory(data && data.text);
  for (const w of words) {
    if (used.has(w) || names.some(n => n.w === w)) continue;
    const cx = (w.x0 + w.x1) / 2;
    let best = null, bestD = Infinity;
    for (const n of names) {
      if (w.y0 < n.w.y0 - n.h * 0.3 || w.y0 > n.w.y1 + n.h * 8) continue;   // below the name, not too far
      const d = Math.abs(cx - n.cx) + (w.y0 - n.w.y0) * 0.05;
      if (d < bestD) { best = n; bestD = d; }
    }
    if (best && bestD < best.h * 10) best.parts.push(w);
  }
  const items = names.map(n => {
    // words within half a line height of each other are one row, read left to right (1 px of jitter must not put
    // "cSCU" before "12"); each row on its own line, so a "µSCU" volume word only drops its own row
    const rows = [];
    for (const w of n.parts.sort((a, b) => a.y0 - b.y0)) { const r = rows[rows.length - 1]; if (r && w.y0 - r[0].y0 <= n.h * 0.5) r.push(w); else rows.push([w]); }
    const t = n.name + '\n' + rows.map(r => r.sort((a, b) => a.x0 - b.x0).map(w => w.text).join(' ')).join('\n');
    const r = readInventory(t).items[0] || { name: n.name, amt: '', q: '', stack: '' };
    return { ...r, name: n.name };
  });
  return { items, text: data.text || '' };
}

const api = { readRefinery, readInventory, readInventoryWords, parseTableText, closestMaterialName, REFINERY_METHODS, KNOWN_MATERIALS };
if (typeof module === 'object' && module.exports) module.exports = api; else root.OcrParse = api;
})(typeof window !== 'undefined' ? window : globalThis);
