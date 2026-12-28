const test = require('node:test');
const assert = require('node:assert');
const F = require('./engine.js');

function synth(n, seed = 11, stepMin = 5) {
  let s = seed; const r = () => (s = (s * 48271) % 2147483647) / 2147483647;
  const bars = []; let p = 180000, t = Date.UTC(2026, 0, 5, 9, 0);
  for (let i = 0; i < n; i++) {
    const o = p, c = F.roundTick(o + (r() - 0.5) * 300, 5);
    bars.push({ t, o, c, h: F.roundTick(Math.max(o, c) + r() * 100, 5), l: F.roundTick(Math.min(o, c) - r() * 100, 5) });
    p = c; t += stepMin * 60000;
    if (new Date(t).getUTCHours() >= 18) { t = Math.floor(t / F.DAY + 1) * F.DAY + 9 * 3600000; if ([0, 6].includes(new Date(t).getUTCDay())) t += 2 * F.DAY; }
  }
  return bars;
}

test('CSV do Profit: milhar com ponto, sem decimais, ordem invertida', () => {
  const r = F.parseCSV('Ativo;Data;Hora;Abertura;Máximo;Mínimo;Fechamento;Volume\nWINFUT;05/01/2026;09:05:00;180.100;180.300;180.050;180.250;1\nWINFUT;05/01/2026;09:00:00;180.000;180.150;179.900;180.100;1', { tick: 5 });
  assert.equal(r.base, 5);
  assert.deepEqual([r.bars[0].o, r.bars[0].h, r.bars[1].c], [180000, 180150, 180250]);
  assert.equal(new Date(r.bars[0].t).toISOString(), '2026-01-05T09:00:00.000Z');
});
test('CSV do Profit sem cabeçalho e com vírgula decimal (WDO)', () => {
  const r = F.parseCSV('WDOFUT;05/01/2026;09:00:00;5.432,50;5.440,00;5.430,00;5.438,50;10\nWDOFUT;05/01/2026;09:05:00;5.438,50;5.441,00;5.436,00;5.437,00;10', { tick: 0.5 });
  assert.equal(r.bars[0].o, 5432.5);
});
test('CSV do MT5 (tab) e do TradingView (ISO)', () => {
  const m = F.parseCSV('<DATE>\t<TIME>\t<OPEN>\t<HIGH>\t<LOW>\t<CLOSE>\n2026.01.05\t01:00:00\t2650.125\t2651.500\t2649.000\t2650.750\n2026.01.05\t01:05:00\t2650.750\t2652.000\t2650.000\t2651.000', { tick: 0.01 });
  assert.equal(m.bars[0].o, 2650.125);
  const t = F.parseCSV('time,open,high,low,close\n2026-01-05T09:00:00-03:00,6000.25,6001,5999,6000\n2026-01-06T09:00:00-03:00,6000,6010,5990,6005', { tick: 0.25 });
  assert.equal(t.bars[0].o, 6000.25);
  assert.equal(new Date(t.bars[0].t).getUTCHours(), 9);
});
test('arredondamento por tick', () => {
  assert.equal(F.roundTick(182363.4, 5), 182365);
  assert.equal(F.roundTick(5432.74, 0.5), 5432.5);
});
test('reamostragem semanal começa na segunda', () => {
  const w = F.resample(synth(3000), 'W');
  for (const b of w) assert.equal(new Date(b.t).getUTCDay(), 1);
});
test('retrações, extensões e projeções batem com a conta manual', () => {
  const P = (price, type, t) => ({ price, type, t });
  const zz = { pivots: [P(100000, 'L', 1), P(110000, 'H', 2)], developing: P(104000, 'L', 3) };
  const l = F.levelsFromLegs(zz, 'D', 100);
  const get = (kind, ratio, forming = false) => l.find(x => x.kind === kind && x.ratio === ratio && x.forming === forming).price;
  assert.ok(Math.abs(get('ret', 0.618) - 103820) < 1e-6);
  assert.ok(Math.abs(get('ext', 1.618) - 116180) < 1e-6);
  assert.ok(Math.abs(get('proj', 1.0, true) - 114000) < 1e-6);
  assert.ok(Math.abs(get('ret', 0.382, true) - (104000 + 0.382 * 6000)) < 1e-6);
});
test('ZigZag não olha o futuro: pivôs confirmados nunca mudam', () => {
  const bars = synth(4000);
  const full = F.zigzag(bars, 3).pivots;
  assert.ok(full.length > 10);
  for (const n of [500, 1234, 2500, 3999]) {
    const part = F.zigzag(bars.slice(0, n), 3).pivots;
    assert.deepEqual(part, full.slice(0, part.length));
  }
  for (let i = 1; i < full.length; i++) assert.notEqual(full[i].type, full[i - 1].type);
});
test('análise ignora dados do pregão escolhido em diante', () => {
  const bars = synth(12000), cut = F.bucket(bars[9000].t, 'D');
  const cfg = { tfs: F.TFS, k: 3, tolAtr: 0.1, tick: 5, pivots: true };
  const a = F.analyze(F.prepare([{ bars, base: 5 }]), cfg, cut);
  const past = bars.filter(b => b.t < cut);
  const b = F.analyze(F.prepare([{ bars: past, base: 5 }]), cfg, cut);
  assert.deepEqual(a.zones.map(z => [z.price, z.score]), b.zones.map(z => [z.price, z.score]));
  assert.ok(a.zones.length > 0);
  for (const z of a.zones) { assert.ok(z.legs >= 2); assert.ok(z.hi - z.lo <= a.tol + 5); assert.equal(z.price % 5, 0); }
});
test('pivots usam o dia anterior completo, mesmo com corte no meio do dia', () => {
  const bars = synth(6000), cfg = { tfs: ['15', 'D'], k: 3, tolAtr: 0.1, tick: 5, pivots: true };
  const mid = bars[5000].t, series = F.prepare([{ bars: bars.filter(b => b.t < mid), base: 5 }]);
  const pp = F.analyze(series, cfg, mid).levels.find(l => l.name === 'PP');
  assert.ok(pp.fromT < F.bucket(mid, 'D'));
});
test('mesma perna em dois tempos gráficos conta uma vez', () => {
  const base = { kind: 'ret', ratio: 0.5, from: 1, to: 3, via: null, price: 2 };
  assert.equal(F.dedupe([{ ...base, tf: '60' }, { ...base, tf: 'D' }]).length, 1);
});
test('toque: candle ambíguo é descartado', () => {
  const day = [{ o: 110, h: 111, l: 108, c: 109 }, { o: 109, h: 109, l: 100, c: 101 }, { o: 101, h: 110, l: 90, c: 95 }];
  assert.equal(F.touchOutcome(day, 100, 5), null);
});
test('teste contra aleatório roda e não acusa vantagem em passeio aleatório', () => {
  const ds = [{ bars: synth(30000, 3), base: 5 }];
  const r = F.backtest(ds, F.prepare(ds), { tfs: ['15', '60', 'D', 'W'], k: 3, tolAtr: 0.1, tick: 5, pivots: true }, { days: 100 });
  console.log('   passeio aleatório -> fibo %s%% (n=%d), aleatório %s%%, z=%s', (r.p * 100).toFixed(1), r.real.n, (r.q * 100).toFixed(1), r.z.toFixed(2));
  assert.ok(r.real.n > 30);
  assert.ok(Math.abs(r.z) < 3);
});
test('gráfico: escolhe poucos níveis e etiquetas nunca se sobrepõem', () => {
  const C = require('./chart.js');
  const zones = [101, 102, 103, 104, 105, 99, 98, 97].map((price, i) => ({ price, score: i }));
  const p = C.pick(zones, 100, 3).map(z => z.price);
  assert.equal(p.length, 6); assert.ok(p.includes(101) && p.includes(99));
  const tags = [50, 51, 52, 53, 400].map(y => ({ y }));
  C.spread(tags, 30, 10, 410);
  for (let i = 1; i < tags.length; i++) assert.ok(tags[i].ly - tags[i - 1].ly >= 30);
});
test('Minhas Fibos reproduzem os números das telas do Profit e formam confluência', () => {
  const fibs = [{ a: 169880, b: 169040, dir: 'down' }, { a: 169270, b: 170880, dir: 'down' }];
  const l = F.userLevels(fibs), at = (n, r) => Math.round(l.find(x => x.n === n && x.ratio === r).price);
  assert.deepEqual([at(1, 0), at(1, 0.618), at(1, 1), at(1, 1.618), at(1, 2), at(1, 3.618)], [169040, 168521, 168200, 167681, 167360, 166001]);
  assert.deepEqual([at(2, 0), at(2, 0.618), at(2, 1), at(2, 1.618)], [169270, 168275, 167660, 166665]);
  const z = F.cluster(l, 100, 5).find(z => z.lo >= 167600 && z.hi <= 167700);
  assert.equal(z.legs, 2);
  assert.equal(require('./myfibs.js').parsePrice('169.880', 5), 169880);
});
