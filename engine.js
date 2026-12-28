/* FiboMap – motor de cálculo (funções puras, sem DOM).
   Datas/horas são tratadas como "relógio de parede" do arquivo, guardadas em ms UTC. */
(function (root) {
'use strict';
const DAY = 86400000;
const TFS = ['5', '15', '30', '60', '240', 'D', 'W', 'M'];
const USER = [0, 0.618, 1, 1.618, 2, 2.618, 3, 3.618];
const TF_NAME = { U: 'Minha', 5: '5m', 15: '15m', 30: '30m', 60: '60m', 240: '240m', D: 'Diário', W: 'Semanal', M: 'Mensal' };
const TF_WEIGHT = { U: 4, 5: 0.7, 15: 1, 30: 1.5, 60: 2, 240: 2.5, D: 3, W: 4, M: 5 };
const RET = [0.236, 0.382, 0.5, 0.618, 0.786];
const EXT = [1.272, 1.618, 2.0, 2.618];
const PROJ = [0.618, 1.0, 1.618];
const RATIO_WEIGHT = r => [0, 2,0.382, 0.5, 0.618, 1.0, 1.618].includes(r) ? 1 : 0.7;
const tfMinutes = tf => tf === 'D' ? 1440 : tf === 'W' ? 10080 : tf === 'M' ? 43200 : +tf;

function roundTick(p, tick) {
  const dec = (String(tick).split('.')[1] || '').length;
  return +(Math.round(p / tick + 1e-9) * tick).toFixed(dec);
}

/* ---------- leitura de CSV (Profit, MT5, TradingView, genérico) ---------- */
function splitLine(l, d) {
  if (l.indexOf('"') < 0) return l.split(d).map(s => s.trim());
  const out = []; let cur = '', q = false;
  for (const ch of l) {
    if (ch === '"') q = !q;
    else if (ch === d && !q) { out.push(cur.trim()); cur = ''; }
    else cur += ch;
  }
  out.push(cur.trim());
  return out;
}
const norm = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f<>]/g, '').trim();
const DATE_RE = /^(\d{1,2}\/\d{1,2}\/\d{2,4}|\d{4}[.\-\/]\d{2}[.\-\/]\d{2})/;

function parseTime(d, t, tz) {
  let m, y, mo, da, H = 0, M = 0, S = 0;
  d = d.trim();
  if (/^\d{9,13}$/.test(d)) {                        // unix
    const ms = d.length > 10 ? +d : +d * 1000;
    return ms + tz * 3600000;
  }
  if ((m = d.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})/))) { da = +m[1]; mo = +m[2]; y = +m[3]; if (y < 100) y += 2000; }
  else if ((m = d.match(/^(\d{4})[.\-\/](\d{2})[.\-\/](\d{2})/))) { y = +m[1]; mo = +m[2]; da = +m[3]; }
  else return NaN;
  const tm = (t || d.slice(m[0].length)).match(/(\d{1,2}):(\d{2})(?::(\d{2}))?/);
  if (tm) { H = +tm[1]; M = +tm[2]; S = +(tm[3] || 0); }
  if (mo < 1 || mo > 12 || da < 1 || da > 31) return NaN;
  return Date.UTC(y, mo - 1, da, H, M, S);
}

/* decide o separador decimal olhando TODOS os preços do arquivo */
function numberParser(samples, delim, tick) {
  let comma = false, dotOnly = 0, dotThousand = 0, both = null;
  for (const s of samples) {
    const c = s.lastIndexOf(','), p = s.lastIndexOf('.');
    if (c >= 0 && p >= 0) { both = c > p ? 'br' : 'us'; break; }
    if (c >= 0) comma = true;
    if (p >= 0) { dotOnly++; if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) dotThousand++; }
  }
  let mode = both;
  if (!mode) {
    if (comma) mode = 'br';
    else if (dotOnly && dotOnly === dotThousand && (delim === ';' || tick >= 1)) mode = 'br';
    else mode = 'us';
  }
  return mode === 'br'
    ? s => Number(s.replace(/\./g, '').replace(',', '.'))
    : s => Number(s.replace(/,/g, ''));
}

function parseCSV(text, opts) {
  const tick = (opts && opts.tick) || 0.01;
  const tz = opts && opts.tz != null ? opts.tz : -3;
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).filter(l => l.trim());
  if (lines.length < 2) throw new Error('Arquivo vazio ou com uma única linha.');
  const delim = ['\t', ';', ','].map(d => [d, lines[1].split(d).length]).sort((a, b) => b[1] - a[1])[0][0];
  const first = splitLine(lines[0], delim).map(norm);
  let col = {}, start = 0;
  const find = re => first.findIndex(h => re.test(h));
  if (find(/^(abertura|open)/) >= 0) {
    start = 1;
    col = {
      d: find(/^(data|date|time|datetime)/), t: find(/^(hora|time)$/),
      o: find(/^(abertura|open)/), h: find(/^(maxima|maximo|high)/),
      l: find(/^(minima|minimo|low)/), c: find(/^(fechamento|close|ultimo|last)/)
    };
    if (col.t === col.d) col.t = -1;
  } else {                                           // sem cabeçalho
    const f = splitLine(lines[0], delim);
    const di = f.findIndex(x => DATE_RE.test(x));
    if (di < 0) throw new Error('Não encontrei a coluna de data. Cabeçalho esperado: Data;Hora;Abertura;Máxima;Mínima;Fechamento');
    const ti = /^\d{1,2}:\d{2}/.test(f[di + 1] || '') ? di + 1 : -1;
    const b = (ti >= 0 ? ti : di) + 1;
    col = { d: di, t: ti, o: b, h: b + 1, l: b + 2, c: b + 3 };
  }
  for (const k of ['d', 'o', 'h', 'l', 'c'])
    if (col[k] < 0) throw new Error('Coluna obrigatória ausente no CSV (data, abertura, máxima, mínima, fechamento).');
  const rows = lines.slice(start).map(l => splitLine(l, delim));
  const samples = [];
  for (const r of rows) for (const k of ['o', 'h', 'l', 'c']) if (r[col[k]]) samples.push(r[col[k]]);
  const num = numberParser(samples, delim, tick);
  const map = new Map(); let skipped = 0;
  for (const r of rows) {
    const t = parseTime(r[col.d] || '', col.t >= 0 ? r[col.t] : '', tz);
    const o = num(r[col.o] || ''), h = num(r[col.h] || ''), l = num(r[col.l] || ''), c = num(r[col.c] || '');
    if (!isFinite(t) || !(o > 0) || !(h > 0) || !(l > 0) || !(c > 0) || h < l || h < Math.max(o, c) - tick / 2 || l > Math.min(o, c) + tick / 2) { skipped++; continue; }
    map.set(t, { t, o, h, l, c });
  }
  const bars = [...map.values()].sort((a, b) => a.t - b.t);
  if (bars.length < 2) throw new Error('Nenhuma linha válida. Confira o formato de datas e preços.');
  return { bars, skipped, base: baseMinutes(bars) };
}

function baseMinutes(bars) {
  const count = new Map();
  for (let i = 1; i < bars.length; i++) {
    const m = Math.round((bars[i].t - bars[i - 1].t) / 60000);
    count.set(m, (count.get(m) || 0) + 1);
  }
  const mode = [...count].sort((a, b) => b[1] - a[1])[0][0];
  return mode >= 40000 ? 43200 : mode >= 10080 ? 10080 : mode >= 1440 ? 1440 : mode;
}

/* ---------- reamostragem ---------- */
function bucket(t, tf) {
  if (tf === 'D') return Math.floor(t / DAY) * DAY;
  if (tf === 'W') { const d = Math.floor(t / DAY); return (d - ((d + 3) % 7)) * DAY; }  // segunda-feira
  if (tf === 'M') { const x = new Date(t); return Date.UTC(x.getUTCFullYear(), x.getUTCMonth(), 1); }
  const day = Math.floor(t / DAY) * DAY, step = +tf * 60000;
  return day + Math.floor((t - day) / step) * step;
}
function resample(bars, tf) {
  const out = []; let cur = null;
  for (const b of bars) {
    const k = bucket(b.t, tf);
    if (!cur || cur.t !== k) { cur = { t: k, o: b.o, h: b.h, l: b.l, c: b.c }; out.push(cur); }
    else { if (b.h > cur.h) cur.h = b.h; if (b.l < cur.l) cur.l = b.l; cur.c = b.c; }
  }
  return out;
}
/* junta arquivos: o de base mais grossa dá o histórico, o mais fino sobrepõe o trecho recente */
function seriesFor(datasets, tf) {
  const ok = datasets.filter(d => d.base <= tfMinutes(tf) || (tf === 'M' && d.base <= 43200))
    .sort((a, b) => b.base - a.base);
  if (!ok.length) return [];
  const map = new Map();
  ok.forEach((d, n) => {
    const r = resample(d.bars, tf);
    for (let i = n && r.length > 1 ? 1 : 0; i < r.length; i++) map.set(r[i].t, r[i]); // 1º candle do arquivo fino pode estar incompleto
  });
  return [...map.values()].sort((a, b) => a.t - b.t);
}
/* dias em comum com máxima/mínima diferentes = séries ajustada x não ajustada misturadas */
function checkMix(datasets, tick) {
  if (datasets.length < 2) return 0;
  const days = datasets.map(d => new Map(resample(d.bars, 'D').slice(1, -1).map(b => [b.t, b])));
  let bad = 0;
  for (let i = 1; i < days.length; i++)
    for (const [t, b] of days[i]) {
      const a = days[0].get(t);
      if (a && (Math.abs(a.h - b.h) > 4 * tick && Math.abs(a.l - b.l) > 4 * tick)) bad++;
    }
  return bad;
}

/* ---------- ATR e ZigZag causal ---------- */
function atr(bars, n = 14) {
  const out = new Array(bars.length); let v = 0;
  for (let i = 0; i < bars.length; i++) {
    const b = bars[i], pc = i ? bars[i - 1].c : b.o;
    const tr = Math.max(b.h - b.l, Math.abs(b.h - pc), Math.abs(b.l - pc));
    v = i < n ? (v * i + tr) / (i + 1) : (v * (n - 1) + tr) / n;
    out[i] = v;
  }
  return out;
}
/* Um pivô só é confirmado quando o preço anda k×ATR contra ele. Usa apenas candles passados. */
function zigzag(bars, k) {
  const a = atr(bars), pivots = [];
  if (bars.length < 15) return { pivots, developing: null };
  let dir = 0, hi = 0, lo = 0, ext = 0;
  const P = (i, type) => ({ i, t: bars[i].t, type, price: type === 'H' ? bars[i].h : bars[i].l });
  for (let i = 1; i < bars.length; i++) {
    const b = bars[i], thr = k * a[i];
    if (dir === 0) {
      if (b.h > bars[hi].h) hi = i;
      if (b.l < bars[lo].l) lo = i;
      if (bars[hi].h - bars[lo].l >= thr && hi !== lo) {
        if (hi > lo) { pivots.push(P(lo, 'L')); dir = 1; ext = hi; }
        else { pivots.push(P(hi, 'H')); dir = -1; ext = lo; }
      }
    } else if (dir === 1) {
      if (b.h >= bars[ext].h) ext = i;
      else if (bars[ext].h - b.l >= thr) { pivots.push(P(ext, 'H')); dir = -1; ext = i; }
    } else {
      if (b.l <= bars[ext].l) ext = i;
      else if (b.h - bars[ext].l >= thr) { pivots.push(P(ext, 'L')); dir = 1; ext = i; }
    }
  }
  return { pivots, developing: dir ? P(ext, dir === 1 ? 'H' : 'L') : null };
}

/* ---------- níveis ---------- */
function levelsFromLegs(zz, tf, atrNow) {
  const out = [], p = zz.pivots, E = zz.developing;
  const n = p.length; if (!n || !E) return out;
  const B = p[n - 1], A = p[n - 2], X = p[n - 3], W = p[n - 4];
  const add = (price, kind, ratio, from, to, via, forming) => {
    if (price > 0) out.push({ price, tf, kind, ratio, from: from.price, to: to.price, via: via ? via.price : null,
      fromT: from.t, toT: to.t, forming: !!forming, up: to.price > from.price });
  };
  const ret = (a, b, forming) => RET.forEach(r => add(b.price - r * (b.price - a.price), 'ret', r, a, b, null, forming));
  const ext = (a, b) => EXT.forEach(r => add(a.price + r * (b.price - a.price), 'ext', r, a, b));
  const proj = (a, b, c, forming) => PROJ.forEach(r => add(c.price + r * (b.price - a.price), 'proj', r, a, b, c, forming));
  if (Math.abs(E.price - B.price) >= atrNow) ret(B, E, true);
  if (A) { ret(A, B); ext(A, B); proj(A, B, E, true); }
  if (X) { ret(X, A); proj(X, A, B); }
  if (W) ret(W, X);
  return out;
}
/* perna marcada à mão: 0% numa ponta, projeções para além dela (mesma conta da ferramenta do Profit) */
function userLevels(fibs) {
  const out = [];
  (fibs || []).forEach((f, n) => {
    const lo = Math.min(f.a, f.b), hi = Math.max(f.a, f.b), down = f.dir !== 'up';
    for (const r of USER) {
      const price = down ? lo - r * (hi - lo) : hi + r * (hi - lo);
      if (price > 0) out.push({ price, tf: 'U', kind: 'user', ratio: r, n: n + 1, from: down ? hi : lo, to: down ? lo : hi, via: null, forming: false });
    }
  });
  return out;
}
function fibPivots(daily) {
  const d = daily[daily.length - 1]; if (!d) return [];
  const pp = (d.h + d.l + d.c) / 3, r = d.h - d.l;
  return [['PP', 0], ['R1', .382], ['R2', .618], ['R3', 1], ['S1', -.382], ['S2', -.618], ['S3', -1]]
    .map(([name, k]) => ({ price: pp + k * r, tf: 'D', kind: 'pivot', ratio: Math.abs(k), name, from: d.l, to: d.h, via: d.c, fromT: d.t, toT: d.t }));
}
function label(l) {
  if (l.kind === 'pivot') return 'Pivot Fib ' + l.name;
  if (l.kind === 'user') return `Minha ${l.n} ${(l.ratio * 100).toFixed(1).replace('.0', '')}%`;
  const k = { ret: 'Retr', ext: 'Ext', proj: 'Proj' }[l.kind];
  return `${TF_NAME[l.tf]} ${k} ${(l.ratio * 100).toFixed(1).replace('.0', '')}%${l.forming ? '*' : ''}`;
}
const legKey = l => l.kind === 'pivot' ? 'pivot' : [l.from, l.to].join('>');

/* a mesma perna vista em dois tempos gráficos conta uma vez (fica a do tempo maior) */
function dedupe(levels) {
  const m = new Map();
  for (const l of levels) {
    const k = l.kind === 'pivot' ? 'p' + l.name : [l.kind, l.ratio, l.from, l.to, l.via].join('|');
    const old = m.get(k);
    if (!old || TF_WEIGHT[l.tf] > TF_WEIGHT[old.tf]) m.set(k, l);
  }
  return [...m.values()];
}
function cluster(levels, tol, tick) {
  let rest = [...levels].sort((a, b) => a.price - b.price);
  const zones = [];
  const score = ms => {
    const best = new Map();
    for (const l of ms) {
      const w = TF_WEIGHT[l.tf] * (l.kind === 'pivot' ? 0.7 : RATIO_WEIGHT(l.ratio)) * (l.forming ? 0.7 : 1);
      const k = legKey(l);
      if (!best.has(k) || w > best.get(k)) best.set(k, w);
    }
    return { legs: best.size, score: [...best.values()].reduce((s, x) => s + x, 0) };
  };
  while (rest.length) {
    let top = null;
    for (let i = 0; i < rest.length; i++) {
      let j = i; while (j + 1 < rest.length && rest[j + 1].price - rest[i].price <= tol) j++;
      const ms = rest.slice(i, j + 1), s = score(ms), width = rest[j].price - rest[i].price;
      if (s.legs >= 2 && (!top || s.score > top.score + 1e-9 || (Math.abs(s.score - top.score) < 1e-9 && width < top.width)))
        top = { i, j, ms, width, ...s };
    }
    if (!top) break;
    let num = 0, den = 0;
    for (const l of top.ms) { const w = TF_WEIGHT[l.tf] * (l.kind === 'pivot' ? 0.7 : RATIO_WEIGHT(l.ratio)); num += w * l.price; den += w; }
    zones.push({ price: roundTick(num / den, tick), lo: roundTick(top.ms[0].price, tick),
      hi: roundTick(top.ms[top.ms.length - 1].price, tick), score: +top.score.toFixed(2), legs: top.legs, members: top.ms });
    rest.splice(top.i, top.j - top.i + 1);
  }
  return zones.sort((a, b) => b.price - a.price);
}

/* ---------- análise completa ---------- */
const MAXBARS = 5000;
function prepare(datasets) {
  const s = {};
  for (const tf of TFS) s[tf] = seriesFor(datasets, tf);
  return s;
}
function lowerBound(bars, t) {
  let a = 0, b = bars.length;
  while (a < b) { const m = (a + b) >> 1; if (bars[m].t < t) a = m + 1; else b = m; }
  return a;
}
/* somente candles anteriores ao pregão `cutoff`; semana/mês parciais são refeitos com os diários */
function before(series, tf, cutoff) {
  const all = series[tf];
  let out = all.slice(Math.max(0, lowerBound(all, cutoff) - MAXBARS), lowerBound(all, cutoff));
  if ((tf === 'W' || tf === 'M') && out.length && series.D.length) {
    const key = out[out.length - 1].t;
    if (bucket(cutoff, tf) === key) {
      const d = series.D.slice(lowerBound(series.D, key), lowerBound(series.D, cutoff));
      out.pop(); if (d.length) out.push(...resample(d, tf));
    }
  }
  return out;
}
function analyze(series, cfg, cutoff) {
  const tfs = {}, all = [];
  for (const tf of cfg.tfs) {
    const bars = before(series, tf, cutoff);
    if (bars.length < 20) { tfs[tf] = { bars, skipped: true }; continue; }
    const zz = zigzag(bars, cfg.k), a = atr(bars);
    const levels = levelsFromLegs(zz, tf, a[a.length - 1]);
    tfs[tf] = { bars, zz, levels, atr: a[a.length - 1] };
    all.push(...levels);
  }
  const daily = before(series, 'D', cutoff);
  if (!daily.length) throw new Error('Sem dados anteriores à data do pregão escolhida.');
  const atrD = atr(daily)[daily.length - 1];
  const lastBars = cfg.tfs.map(tf => tfs[tf].bars).concat([daily]).filter(b => b.length);
  const finest = lastBars[0];
  const lastClose = finest[finest.length - 1].c;
  if (cfg.pivots) all.push(...fibPivots(daily.filter(d => d.t < bucket(cutoff, 'D'))));
  all.push(...userLevels(cfg.user));
  const levels = dedupe(all);
  const tol = Math.max(cfg.tol || atrD * cfg.tolAtr, cfg.tick * 2);
  return { tfs, levels, zones: cluster(levels, tol, cfg.tick), tol, atrD, lastClose, prevDay: daily[daily.length - 1] };
}

/* ---------- teste de reação: zonas x níveis aleatórios ---------- */
function touchOutcome(day, level, R) {
  const open = day[0].o;
  if (Math.abs(open - level) < R / 2) return null;       // abriu em cima do nível
  const sup = open > level;
  for (let i = 0; i < day.length; i++) {
    const b = day[i];
    if (sup ? b.l > level : b.h < level) continue;
    if (sup ? b.l <= level - R : b.h >= level + R) return 0;
    if (sup ? b.c >= level + R : b.c <= level - R) return 1; // no candle do toque só o fechamento é confiável
    for (let j = i + 1; j < day.length; j++) {
      const x = day[j];
      const fail = sup ? x.l <= level - R : x.h >= level + R;
      const win = sup ? x.h >= level + R : x.l <= level - R;
      if (fail && win) return null;                       // ordem desconhecida dentro do candle
      if (fail) return 0;
      if (win) return 1;
    }
    return null;
  }
  return null;
}
function rng(seed) { return () => (seed = (seed * 48271) % 2147483647) / 2147483647; }
function backtest(datasets, series, cfg, opts) {
  const o = Object.assign({ days: 120, react: 0.15, controls: 20, minHistory: 60, seed: 7 }, opts);
  const fine = datasets.filter(d => d.base <= 60).sort((a, b) => a.base - b.base)[0];
  if (!fine) throw new Error('O teste precisa de um arquivo intraday (60 minutos ou menor).');
  const days = []; let cur = null;
  for (const b of fine.bars) {
    const k = bucket(b.t, 'D');
    if (!cur || cur.k !== k) days.push(cur = { k, bars: [] });
    cur.bars.push(b);
  }
  cfg = Object.assign({}, cfg, { user: [] });   // marcação feita hoje não pode entrar no teste do passado
  const rand = rng(o.seed), real = { w: 0, n: 0 }, ctl = { w: 0, n: 0 };
  let used = 0;
  for (const day of days.slice(1).slice(-o.days)) {
    if (lowerBound(series.D, day.k) < o.minHistory) continue;
    const r = analyze(series, cfg, day.k), R = o.react * r.atrD; used++;
    for (const z of r.zones) {
      if (Math.abs(z.price - day.bars[0].o) > 1.5 * r.atrD) continue;
      const x = touchOutcome(day.bars, z.price, R);
      if (x !== null) { real.n++; real.w += x; }
      for (let c = 0; c < o.controls; c++) {
        const shift = (0.25 + 0.75 * rand()) * r.atrD * (rand() < 0.5 ? -1 : 1);
        const y = touchOutcome(day.bars, roundTick(z.price + shift, cfg.tick), R);
        if (y !== null) { ctl.n++; ctl.w += y; }
      }
    }
  }
  const p = real.n ? real.w / real.n : 0, q = ctl.n ? ctl.w / ctl.n : 0;
  const z = real.n && q > 0 && q < 1 ? (p - q) / Math.sqrt(q * (1 - q) / real.n) : 0;
  return { days: used, real, ctl, p, q, z };
}

const api = { TFS, TF_NAME, RET, EXT, PROJ, DAY, roundTick, parseCSV, resample, seriesFor, checkMix, atr, zigzag,
  levelsFromLegs, userLevels, fibPivots, cluster, dedupe, label, prepare, before, analyze, touchOutcome, backtest, bucket };
if (typeof module !== 'undefined') module.exports = api; else root.Fibo = api;
})(typeof window !== 'undefined' ? window : globalThis);
