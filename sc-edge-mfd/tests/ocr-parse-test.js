// Checks for ocr-parse.js with made-up OCR text (the kind of mistakes tesseract makes). node tests/ocr-parse-test.js
const P = require('../ocr-parse');
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const ref = P.readRefinery(`MATERIALS SELECTED QUALITY QTY YIELD REFINE
4 QUANTAINIUM (ORE) 612 1240 450 o
TARANITE (ORE) 805 B12 297 o
PROCESSING TIME 1h 39m 20s
TIME REMAINING 58m 25s
TOTAL COST 4,215.00 aUEC
Dinyx Solventation`);
ok(ref.method === 'Dinyx Solventation' && ref.mins === 99 && ref.cost === 4215, 'method, time (not "time remaining"), cost');
ok(ref.ores.length === 2 && ref.ores[0].name === 'Quantainium' && ref.ores[0].scu === 4.5 && ref.ores[0].q === 612, 'Quantainium: yield 450 cSCU = 4.5 SCU, quality 612');
ok(ref.ores[1].name === 'Taranite' && ref.ores[1].q === 805 && ref.ores[1].scu === 2.97, 'Taranite not mistaken for Laranite; B12 read as 812/612 and yield kept');
ok(P.readRefinery('nothing useful here').ores.length === 0, 'junk gives nothing');
const inv = P.readInventory(`Taranite\n0.40 SCU\nQ 712\nGold (Ore)\n125 cSCU 540\nHadanite\n7 310\nLaranite 1.5 SCU 233`).items;
ok(inv.length === 4, 'four items');
ok(inv[0].name === 'Taranite' && inv[0].amt === 0.4 && inv[0].q === 712, 'Taranite 0.4 SCU Q712');
ok(inv[1].name === 'Gold' && inv[1].amt === 1.25 && inv[1].q === 540, 'Gold 125 cSCU = 1.25 SCU, Q540');
ok(inv[2].name === 'Hadanite' && inv[2].amt === 7 && inv[2].q === 310, 'Hadanite: 7 pieces, Q310');
ok(inv[3].name === 'Laranite' && inv[3].amt === 1.5 && inv[3].q === 233, 'name and numbers on one line');
console.log(fails ? fails + ' FAILED' : 'all passed'); if (fails) process.exitCode = 1;

// review fixes
{
let f2 = 0; const ok2 = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) f2++; };
let r; try { r = P.readInventory('125 cSCU\nGold 1 SCU').items; } catch (e) { r = null; }
ok2(r && r.length === 1 && r[0].name === 'Gold' && r[0].amt === 1, 'numbers before the first name do not crash');
const g = P.readInventory('Gold\n7\n310').items[0];
ok2(g.amt === 7 && g.q === 310, 'bare numbers: amount first, then quality');
const W = (text, x0, y0) => ({ text, bbox: { x0, y0, x1: x0 + text.length * 12, y1: y0 + 24 } });
const data = { text: '', blocks: [{ paragraphs: [{ lines: [{ words: [W('Construction', 10, 10), W('Materials', 170, 10), W('Gold', 500, 10)] },
  { words: [W('12', 10, 60), W('SCU', 50, 60), W('4.5', 500, 60), W('SCU', 550, 60)] }] }] }] };
const it = P.readInventoryWords(data).items;
ok2(it.length === 2 && it[0].name === 'Construction Materials' && it[0].amt === 12 && it[1].name === 'Gold' && it[1].amt === 4.5, 'two-word names found by position');
console.log(f2 ? f2 + ' FAILED (review fixes)' : 'review fixes passed'); if (f2) process.exitCode = 1;
}

// the game's hover tooltip bar (from the user's screenshot, 2026-12-10) and stack sizes
{
let f3 = 0; const ok3 = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) f3++; };
const g = P.readInventory('Gold         644         0.051 SCU\n').items;
ok3(g.length === 1 && g[0].name === 'Gold' && g[0].q === 644 && g[0].amt === 0.051, 'tooltip bar: Gold, quality 644, 0.051 SCU');
const t = P.readInventory('Gold\nVolume: 1000000 \u00b5SCU\nCapacity: 1.00SCU\nGold 644 0.051 SCU').items;
ok3(t.length === 2 && t[1].q === 644 && t[1].amt === 0.051 && t[0].amt === '', 'volume/capacity lines ignored');
const k = P.readInventory('Gold 3x 644 4 SCU').items[0];
ok3(k.stack === 3 && k.q === 644 && k.amt === 4, 'stack size 3x');
const o = P.readInventory('Pembroke Helmet 2x', { anyName: true }).items[0];
ok3(o && o.name === 'Pembroke Helmet' && o.stack === 2, 'other items by name (any name mode)');
console.log(f3 ? f3 + ' FAILED (tooltip)' : 'tooltip passed'); if (f3) process.exitCode = 1;
}

// the completed work order screen (user's screenshot 2026-12-10): quality + yield in cSCU
{
let f4 = 0; const ok4 = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) f4++; };
const r = P.readRefinery(`COMPLETED WORK ORDER 1
01 // DETAILS
MATERIALS YIELDED (CSCU) QUALITY YIELD
LINDINIUM 305 413
LINDINIUM 853 84
TUNGSTEN 530 35
YIELD 532 cSCU
WORK ORDER COMPLETE`);
ok4(r.ores.length === 3, 'three rows');
ok4(r.ores[0].name === 'Lindinium' && r.ores[0].q === 305 && r.ores[0].scu === 4.13, 'Lindinium Q305 413 cSCU = 4.13 SCU');
ok4(r.ores[1].q === 853 && r.ores[1].scu === 0.84 && r.ores[2].name === 'Tungsten' && r.ores[2].scu === 0.35, 'Lindinium Q853 0.84 SCU, Tungsten 0.35 SCU');
console.log(f4 ? f4 + ' FAILED (completed screen)' : 'completed screen passed'); if (f4) process.exitCode = 1;
}

// stage 3 review fixes (2026-12-13)
{
let f5 = 0; const ok5 = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) f5++; };
const any = P.readInventory('Medical Device 2x\nSentinel 1x\nEnvironment Suit\nCold Brew 3x', { anyName: true }).items.map(i => i.name);
ok5(any.join('|') === 'Medical Device|Sentinel|Environment Suit|Cold Brew', 'short ore names not found inside other words, "Cold" not read as Gold: ' + any.join('|'));
const ice = P.readInventory('Ice 512 0.25 SCU\nIRON 300 1.5 SCU').items;
ok5(ice.length === 2 && ice[0].name === 'Ice' && ice[1].name === 'Iron' && ice[1].q === 300, 'Ice and Iron still read as whole words');
const cm = P.readRefinery('MATERIALS YIELDED (CSCU) QUALITY YIELD\nCONSTRUCTION MATERIALS 412 96\nTUNGSTEN 530 35');
ok5(cm.ores.length === 2 && cm.ores[0].name === 'Construction Materials' && cm.ores[0].scu === 0.96, 'completed screen: Construction Materials row kept');
const c1 = P.readRefinery('MATERIALS SELECTED QUALITY QTY YIELD REFINE\nGOLD (ORE) 512 300 150 o\nTOTAL COST 1234UEC');
ok5(c1.cost === 1234, 'cost "1234UEC" reads 1234, got ' + c1.cost);
const one = P.readRefinery('MATERIALS SELECTED QUALITY QTY YIELD REFINE\nGOLD (ORE) 512 300 150 o\nTIME REMAINING 58m 25s PROCESSING TIME 1h 39m');
ok5(one.mins === 99, 'both times on one line: job time 1h 39m kept, got ' + one.mins);
ok5(P.closestMaterialName('Quantanium') === 'Quantainium' && require('../mining').oreName('Quantainium (Raw)') === 'Quantainium', 'one spelling: Quantainium');
let t0 = Date.now(); P.readRefinery('MATERIALS SELECTED QUALITY QTY YIELD REFINE\nGOLD (ORE) BBBBBBBBBBBBBBBBBBBBBBBB 300 150 o');
ok5(Date.now() - t0 < 500, 'a long garbage "BBBB..." token is ignored quickly');
const W = (text, x0, y0) => ({ text, bbox: { x0, y0, x1: x0 + text.length * 12, y1: y0 + 24 } });
const jit = P.readInventoryWords({ text: '', blocks: [{ paragraphs: [{ lines: [{ words: [W('Gold', 10, 10)] }, { words: [W('cSCU', 50, 59), W('12', 10, 60), W('Q', 10, 100), W('640', 30, 100)] }] }] }] }).items;
ok5(jit.length === 1 && jit[0].amt === 0.12 && jit[0].q === 640, '1 px of jitter: "12 cSCU" stays 0.12 SCU, Q640');
const m = require('../mining');
const recs = m.recipes([{ Output: { Name: 'Gun', Class: 'gun_a', Type: 'WeaponGun' }, Tiers: [{ CraftTimeSeconds: 5, Requirements: { Children: [null, { Name: 'Frame', Children: [null, { Kind: 'resource', Name: 'Gold', QuantityScu: 1 }] }] } }] },
  { Output: { Name: 'Bad' }, Tiers: [{ Requirements: { Children: [{ Children: [{ Children: 5 }] }] } }] }]);
ok5(recs.gun && recs.gun.parts.length === 1 && recs.gun.parts[0].options[0].name === 'Gold', 'recipes: null children skipped, an odd blueprint does not lose the rest');
const it = { className: 'GUN_A', type: 'WeaponGun', stdItem: { DescriptionData: { Class: 'Military' }, Durability: { Health: 100 } } };
m.addStats(recs, [[it]]); m.addStats(recs, [[it]]);
ok5(recs.gun.what.split('Military').length === 2, 'class added once when found in two files: ' + recs.gun.what);
console.log(f5 ? f5 + ' FAILED (stage 3 review)' : 'stage 3 review fixes passed'); if (f5) process.exitCode = 1;
}
