/* FiboMap – desenho do gráfico: poucas linhas, etiquetas à esquerda sem sobreposição, F1/F2 nas zonas mais fortes. */
(function (root) {
'use strict';
const C = { res: '#ff5d6c', sup: '#2fd58b', piv: '#f4c542', ref: '#4aa8ff' };

/* escolhe n zonas por lado: a mais próxima e, entre as vizinhas, as mais fortes */
function pick(zones, last, n) {
  const side = list => {
    list.sort((a, b) => Math.abs(a.price - last) - Math.abs(b.price - last));
    if (!list.length) return [];
    return [list[0], ...list.slice(1, n * 2).sort((a, b) => b.score - a.score).slice(0, n - 1)];
  };
  return side(zones.filter(z => z.price >= last)).concat(side(zones.filter(z => z.price < last)));
}

function badge(g, x, y, w, h, color, text, font) {
  const t = h / 2;
  g.beginPath(); g.moveTo(x, y); g.lineTo(x + t * .7, y - t); g.lineTo(x + w - t * .7, y - t);
  g.lineTo(x + w, y); g.lineTo(x + w - t * .7, y + t); g.lineTo(x + t * .7, y + t); g.closePath();
  g.fillStyle = '#0e1c25'; g.fill(); g.fillStyle = color + '40'; g.fill();
  g.strokeStyle = color; g.lineWidth = 1.2; g.stroke();
  g.fillStyle = '#fff'; g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, x + w / 2, y + .5); g.textAlign = 'left'; g.textBaseline = 'alphabetic';
}

/* afasta as etiquetas na vertical, mantendo a ordem dos preços */
function spread(items, gap, min, max) {
  items.sort((a, b) => a.y - b.y);
  let prev = min - gap;
  for (const it of items) prev = it.ly = Math.max(it.y, prev + gap);
  let next = max + gap;
  for (let i = items.length - 1; i >= 0; i--) next = items[i].ly = Math.min(items[i].ly, next - gap);
}

/* o: {bars, last, zones, perSide, prevDay, fmt, round, time, mouse, path} */
function draw(cv, o) {
  const W = cv.clientWidth, H = cv.clientHeight, dpr = window.devicePixelRatio || 1;
  if (!W || !o.bars.length) return;
  cv.width = W * dpr; cv.height = H * dpr;
  const g = cv.getContext('2d'); g.scale(dpr, dpr);
  const small = W < 560, L = small ? 84 : 124, R = small ? 62 : 80, bw = small ? 64 : 88, bh = small ? 19 : 24;
  const num = `600 ${small ? 11 : 14}px "Barlow Semi Condensed", "Arial Narrow", sans-serif`, tiny = '11px "Barlow Semi Condensed", "Arial Narrow", sans-serif';
  const right = W - R, bottom = H - 22, step = Math.max(small ? 7 : 11, (right - L) / o.bars.length);
  const count = Math.min(o.bars.length, Math.floor((right - L - 8) / step)), first = o.bars.length - count;
  const bars = o.bars.slice(first).map(b => ({ ...b })), lb = bars[bars.length - 1];
  lb.c = o.last; lb.h = Math.max(lb.h, o.last); lb.l = Math.min(lb.l, o.last);

  let lo = Math.min(...bars.map(b => b.l)), hi = Math.max(...bars.map(b => b.h));
  const span = Math.max(hi - lo, o.last * 1e-4), chosen = pick(o.zones, o.last, o.perSide);
  const near = chosen.filter(z => z.price > lo - span * .6 && z.price < hi + span * .6);
  for (const z of near) { lo = Math.min(lo, z.price); hi = Math.max(hi, z.price); }
  lo -= span * .07; hi += span * .07;
  const y = p => 12 + (hi - p) / (hi - lo) * (bottom - 20), x = i => L + 6 + (i + .5) * step;

  const bg = g.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, '#0f1f29'); bg.addColorStop(1, '#0b171f');
  g.fillStyle = bg; g.fillRect(0, 0, W, H);

  const levels = near.map(z => ({ price: z.price, zone: z, color: z.members.some(m => m.name === 'PP') ? C.piv : z.price >= o.last ? C.res : C.sup }));
  if (o.prevDay) for (const [p, name] of [[o.prevDay.h, 'Máx. ant.'], [o.prevDay.l, 'Mín. ant.']])
    if (p > lo && p < hi && levels.every(l => Math.abs(y(l.price) - y(p)) > 12)) levels.push({ price: p, color: C.ref, name });

  // marcações do operador aparecem sempre; se caírem sobre uma zona, a etiqueta da zona basta
  for (const m of o.mine || [])
    if (m.price > lo && m.price < hi && levels.every(l => Math.abs(y(l.price) - y(m.price)) > 9)) levels.push({ price: m.price, color: '#e9ecf4', name: m.name });

  const strong = near.slice().sort((a, b) => b.score - a.score).slice(0, 2);
  for (const l of levels) {
    const Y = Math.round(y(l.price)) + .5, f = strong.indexOf(l.zone);
    if (f >= 0) {
      const top = y(l.zone.hi), h = Math.max(10, y(l.zone.lo) - top), t = h === 10 ? y(l.price) - 5 : top;
      g.fillStyle = l.color + '26'; g.fillRect(L, t, right - L, h);
      g.strokeStyle = l.color + '70'; g.lineWidth = 1; g.strokeRect(L + .5, t, right - L - 1, h);
    }
    g.strokeStyle = l.color + (f >= 0 ? 'ff' : '8c'); g.lineWidth = f >= 0 ? 1.4 : 1;
    g.beginPath(); g.moveTo(L, Y); g.lineTo(right, Y); g.stroke();
    if (l.name) { g.fillStyle = l.color; g.font = tiny; g.textAlign = 'right'; g.fillText(l.name, right - 4, Y - 4); g.textAlign = 'left'; }
  }

  const bodyW = Math.max(3, step * .66);
  bars.forEach((b, i) => {
    const up = b.c >= b.o, col = up ? C.sup : C.res, X = x(i), top = y(Math.max(b.o, b.c)), h = Math.max(1.5, Math.abs(y(b.o) - y(b.c)));
    g.strokeStyle = col; g.lineWidth = 1; g.beginPath(); g.moveTo(X, y(b.h)); g.lineTo(X, y(b.l)); g.stroke();
    const grad = g.createLinearGradient(X - bodyW / 2, 0, X + bodyW / 2, 0);
    grad.addColorStop(0, col + '55'); grad.addColorStop(.5, col + 'ee'); grad.addColorStop(1, col + '55');
    g.fillStyle = grad; g.fillRect(X - bodyW / 2, top, bodyW, h);
    g.strokeRect(X - bodyW / 2, top, bodyW, h);
  });

  if (o.path) {
    g.save(); g.beginPath(); g.rect(L, 0, right - L, bottom); g.clip();
    g.strokeStyle = C.piv + 'aa'; g.lineWidth = 1.2; g.beginPath();
    o.path.forEach((p, j) => { const X = x(p.i - first), Y = y(p.price); j ? g.lineTo(X, Y) : g.moveTo(X, Y); });
    g.stroke(); g.restore();
  }

  g.font = tiny; g.fillStyle = '#7d879f';
  const every = Math.ceil((small ? 70 : 90) / step);
  bars.forEach((b, i) => { if (i % every === 0 && x(i) < right - 40) g.fillText(o.time(b.t), x(i) - 14, H - 7); });

  const tags = levels.map(l => ({ ...l, y: y(l.price) }));
  spread(tags, bh + 5, bh / 2 + 2, bottom - bh / 2);
  for (const t of tags) {
    g.strokeStyle = t.color + '99'; g.lineWidth = 1; g.beginPath(); g.moveTo(bw + 6, t.ly); g.lineTo(L - 10, t.ly); g.lineTo(L, t.y); g.stroke();
    badge(g, 6, t.ly, bw, bh, t.color, o.fmt(t.price), num);
    const f = strong.indexOf(t.zone);
    if (f >= 0) badge(g, L + 4, t.y, small ? 26 : 34, bh - 4, C.ref, 'F' + (f + 1), num);
  }

  const side = (p, color, ink) => {
    const Y = y(p);
    g.setLineDash([6, 4]); g.strokeStyle = color; g.lineWidth = 1; g.beginPath(); g.moveTo(L, Y); g.lineTo(right, Y); g.stroke(); g.setLineDash([]);
    g.beginPath(); g.moveTo(right, Y); g.lineTo(right + 8, Y - 11); g.lineTo(W - 2, Y - 11); g.lineTo(W - 2, Y + 11); g.lineTo(right + 8, Y + 11); g.closePath();
    g.fillStyle = color; g.fill(); g.fillStyle = ink; g.font = num; g.fillText(o.fmt(p), right + 9, Y + 5);
  };
  side(o.last, C.piv, '#171004');
  if (o.mouse != null && o.mouse > 12 && o.mouse < bottom - 8) side(o.round(hi - (o.mouse - 12) / (bottom - 20) * (hi - lo)), '#8b95ad', '#0a0e17');
}
const api = { draw, pick, spread };
if (typeof module !== 'undefined') module.exports = api; else root.FiboChart = api;
})(typeof window !== 'undefined' ? window : globalThis);
