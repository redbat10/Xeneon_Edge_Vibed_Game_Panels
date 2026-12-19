// Checks for gamelog.js with made-up log lines. node tests/gamelog-test.js
const fs = require('fs'), path = require('path'), os = require('os');
const gl = require('../gamelog');
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const tmp = path.join(process.env.TMPDIR || os.tmpdir(), 'gl-unit.json'); try { fs.unlinkSync(tmp); } catch { }
gl.start({ file: tmp });
const sample = fs.readFileSync(path.join(__dirname, 'fake', 'gamelog-sample.log'), 'utf8');
gl.feed(sample);
let s = gl.summary(g => ({ '98aa6a70-80e7-41d7-9128-9692053d57a2': 'Construction Materials' })[g]);
ok(s.contracts.length === 3, 'three open contracts (finished one left out)');
ok(s.stops.length === 3 && s.stops[0].here && s.stops[0].at === 'Levski', 'stops grouped, the place you are at first');
ok(s.stops[0].items.find(i => i.o === 'dropoff_a_0').done, 'aluminium ticked by the game');
ok(s.session.sold === 302400 && s.session.bought === 38304 && s.session.awards === 500 && s.session.shop === 27625, 'session money (failed sale left out)');
ok(s.trades.find(t => t.failed) && s.trades.find(t => t.failed).auec === 99999, 'failed sale marked');
ok(s.here && s.here.name === 'Levski' && s.zone.armistice, 'where you are + armistice');
ok(s.events.some(e => e.k === 'refinery' && e.x === 'Levski') && s.events.some(e => e.k === 'done'), 'refinery + contract done in logbook');
// hand tick
const A = '11111111-aaaa-4bbb-8ccc-000000000001';
ok(gl.setManual(A, 'dropoff_a_1', true) && gl.summary().stops[0].items.find(i => i.o === 'dropoff_a_1').manual, 'hand tick on');
ok(gl.setManual(A, 'dropoff_a_1', false) && !gl.summary().stops[0].items.find(i => i.o === 'dropoff_a_1').done, 'hand tick off');
ok(!gl.setManual('__proto__', 'x', true) && !gl.setManual(A, '__proto__', true), 'bad ids refused');
// prototype safety
const L = (t, txt, mid, oid) => `<2026-12-09T${t}Z> [Notice] <SHUDEvent_OnNotification> Added notification "${txt}: " [1] to queue. New queue size: 1, MissionId: [${mid}], ObjectiveId: [${oid}]`;
gl.feed([L('21:00:00.000', 'New Objective: Deliver 0/1 SCU of X to Y', A, '__proto__'), L('21:00:01.000', 'Objective Complete: Deliver 0/1 SCU of X to Y', A, '__proto__'),
  L('21:00:02.000', 'Received Blueprint: __proto__', '00000000-0000-0000-0000-000000000000', '')].join('\n'));
ok(({}).done === undefined && ({}).n === undefined, 'game text cannot change Object.prototype');
// two different sales in the same millisecond both count
const sell = (q, a) => `<2026-12-09T21:01:00.000Z> [Notice] <X::SendCommoditySellRequest> Sending SShopCommoditySellRequest - playerId[1] shopId[1] shopName[S] kioskId[1] amount[${a}] resourceGUID[98aa6a70-80e7-41d7-9128-9692053d57a2] autoLoading[1] quantity[${q}] transactionMode[ResourceContainer]`;
gl.feed(sell(2, 100) + '\n' + sell(3, 150));
ok(gl.summary().trades.filter(t => t.t === '2026-12-09T21:01:00.000Z').length === 2, 'same-millisecond sales both kept');
// a restarted bridge re-reads the live log: nothing is counted twice
const before = JSON.stringify(gl.summary().session); gl.liveReset(); gl.feed(sample);
ok(JSON.stringify(gl.summary().session) === before, 're-reading the same log counts nothing twice');
// a new session without the old contracts re-announced: after 5 minutes in game they are no longer open
gl.liveReset();
gl.feed(['<2026-12-10T10:00:00.000Z> Log started', '<2026-12-10T10:00:01.000Z> [CSessionManager::OnClientSpawned] Spawned!'].join('\n'));
ok(gl.summary().contracts.length === 3, 'just logged in: last session contracts still shown');
gl.feed(L('10:06:00.000', 'Entering Armistice Zone - Combat Prohibited', '00000000-0000-0000-0000-000000000000', '').replace('2026-12-09', '2026-12-10'));
ok(gl.summary().contracts.length === 0, 'not re-announced after 5 min: no longer open');
// inventory moves at the very last time read are not counted twice when the log is read again
const mv = (t, item) => `<2026-12-10T${t}Z> [Notice] <Add Inventory Management Move> Type[Move] SourceInventory[1:Location:5] TargetInventory[77:Container:x] ItemClass[${item}]`;
const sess = ['<2026-12-10T10:00:00.000Z> Log started', mv('10:07:00.000', 'Gold'), mv('10:07:00.000', 'Gold'), mv('10:07:01.000', 'Tin')].join('\n');
const n0 = gl._state().moves.length; gl.liveReset(); gl.feed(sess);
ok(gl._state().moves.length === n0 + 3, 'two identical moves in the same millisecond both kept');
gl.liveReset(); gl.feed(sess);
ok(gl._state().moves.length === n0 + 3, 're-reading the log adds no moves');
// an old log never overwrites where you are, the zone or the character
const st0 = gl._state(), here0 = JSON.stringify(st0.here), zone0 = JSON.stringify(st0.zone), own0 = st0.owner;
const OLDK = '2026-11-01T08:00:00.000Z';
gl._line('<2026-11-01T08:01:00.000Z> [Notice] <RequestLocationInventory> Player[Someone] requested inventory for Location[Stanton1_Lorville]', OLDK);
gl._line('<2026-11-01T08:01:01.000Z> [Notice] <Update Inventory Location> Location [1] -> [0]', OLDK);
gl._line(L('08:01:02.000', 'Leaving Armistice Zone - Combat Allowed', '00000000-0000-0000-0000-000000000000', '').replace('2026-12-09', '2026-11-01'), OLDK);
gl._line('<2026-11-01T08:00:05.000Z> [Notice] <AccountLoginCharacterStatus_Character> Character: createdAt 1 - updatedAt 1 - geid 123 - accountId 1 - name OtherPilot - state STATE_CURRENT', OLDK);
ok(JSON.stringify(gl._state().here) === here0 && JSON.stringify(gl._state().zone) === zone0 && gl._state().owner === own0, 'old log lines leave place, zone and character alone');

// old logs read in the background while the game starts: the new session is filed under its own key
(async () => {
  const dir = path.join(process.env.TMPDIR || os.tmpdir(), 'gl-unit-live'), bk = path.join(dir, 'logbackups');
  fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(bk, { recursive: true });
  fs.writeFileSync(path.join(bk, 'old.log'), ['<2026-11-02T08:00:00.000Z> Log started', mv('08:00:01.000', 'Old').replace('2026-12-10', '2026-11-02')].join('\n'));
  fs.writeFileSync(path.join(bk, 'gone.log'), '<2026-11-03T08:00:00.000Z> Log started\n');
  gl.liveReset(); gl.startBackfill(dir); fs.unlinkSync(path.join(bk, 'gone.log'));   // removed before the reader opens it
  gl.feed(['<2026-12-11T09:00:00.000Z> Log started', mv('09:00:05.000', 'Prev').replace('2026-12-10', '2026-12-11')].join('\n'));
  gl.liveReset();
  gl.feed(['<2026-12-11T12:00:00.000Z> Log started', 'noise line', mv('12:01:00.000', 'NewS').replace('2026-12-10', '2026-12-11')].join('\n'));
  for (let i = 0; i < 100 && gl.summary().backfill.running; i++) await new Promise(r => setTimeout(r, 50));
  const S = gl._state(), m = S.moves.find(x => x.item === 'NewS');
  ok(!gl.summary().backfill.running && S.cur === '2026-12-11T12:00:00.000Z' && m && m.s === '2026-12-11T12:00:00.000Z' && S.moves.find(x => x.item === 'Prev').s === '2026-12-11T09:00:00.000Z', 'game started during the old-log read: new lines under the new session');
  ok(S.done['old.log'] && !('gone.log' in S.done), 'a log that could not be opened is not marked read');
  fs.rmSync(dir, { recursive: true, force: true });
  console.log(fails ? fails + ' FAILED' : 'all passed'); process.exit(fails ? 1 : 0);
})();
