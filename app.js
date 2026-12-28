(() => {
'use strict';
const F = window.Fibo, $ = id => document.getElementById(id);
const ASSETS = { 'WIN (mini índice)': 5, 'WDO (mini dólar)': 0.5, 'Ouro XAUUSD': 0.01, 'Ouro GC': 0.1, 'BTC': 0.01, 'US500 (CFD)': 0.1, 'ES (futuro S&P)': 0.25, 'UT100 (CFD)': 0.1, 'NQ (futuro Nasdaq)': 0.25, 'Outro': 0.01 };
const DEFAULT_TFS = ['15', '60', 'D', 'W', 'M'];
let datasets = [], series = null, result = null, isDemo = false;

const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const tick = () => Math.max(+$('tick').value || 0.01, 1e-8);
const fmt = p => p.toLocaleString('pt-BR', { minimumFractionDigits: (String(tick()).split('.')[1] || '').length, maximumFractionDigits: (String(tick()).split('.')[1] || '').length });
const when = (t, tf) => new Date(t).toLocaleString('pt-BR', Object.assign({ timeZone: 'UTC', day: '2-digit', month: '2-digit', year: '2-digit' }, +tf ? { hour: '2-digit', minute: '2-digit' } : {}));
const say = (cls, text) => { $('msg').insertAdjacentHTML('beforeend', `<div class="${cls}">${esc(text)}</div>`); };

Object.keys(ASSETS).forEach(a => $('asset').add(new Option(a, a)));
F.TFS.forEach(tf => $('tfs').insertAdjacentHTML('beforeend', `<label class="chk"><input type="checkbox" id="tf${tf}" ${DEFAULT_TFS.includes(tf) ? 'checked' : ''}> ${F.TF_NAME[tf]}</label>`));

/* preferências e campos manuais ficam neste navegador */
const KEYS = ['asset', 'tick', 'k', 'tolAtr', 'tol', 'tz', 'pivots', 'nz', 'fmt', 'bdays', 'react', 'range', 'ma', 'mb', 'mc', ...F.TFS.map(t => 'tf' + t)];
const snapshot = () => Object.fromEntries(KEYS.map(k => [k, $(k).type === 'checkbox' ? $(k).checked : $(k).value]));
function restore(s) { for (const k of KEYS) if (s && s[k] !== undefined) { if ($(k).type === 'checkbox') $(k).checked = s[k]; else $(k).value = s[k]; } }
$('tick').value = 5;
let saved = null; try { saved = JSON.parse(localStorage.getItem('fibomap')); } catch (e) {}
const boot = d => { restore(d && d.ma !== undefined ? d : saved); manual(); };
const save = () => { try { localStorage.setItem('fibomap', JSON.stringify(snapshot())); } catch (e) {} };

const config = () => ({
  tfs: F.TFS.filter(t => $('tf' + t).checked), k: +$('k').value || 3, tolAtr: (+$('tolAtr').value || 10) / 100,
  tol: +$('tol').value || 0, tick: tick(), pivots: $('pivots').checked
});
const cutoff = () => { const v = $('date').value; return v ? Date.parse(v + 'T00:00:00Z') : 0; };

function load(list, demo) {
  datasets = list; isDemo = demo; series = F.prepare(datasets);
  const last = Math.max(...datasets.map(d => d.bars[d.bars.length - 1].t));
  let next = F.bucket(last, 'D') + F.DAY;
  if (!$('asset').value.startsWith('BTC')) while ([0, 6].includes(new Date(next).getUTCDay())) next += F.DAY;
  $('date').value = new Date(next).toISOString().slice(0, 10);
  run();
}

$('files').addEventListener('change', async e => {
  $('msg').innerHTML = ''; const list = [];
  for (const file of e.target.files) {
    try {
      const buf = await file.arrayBuffer();
      let text = new TextDecoder('utf-8').decode(buf);
      if (text.includes('\uFFFD')) text = new TextDecoder('windows-1252').decode(buf);
      if (text.includes('\u0000')) text = new TextDecoder('utf-16le').decode(buf);
      const r = F.parseCSV(text, { tick: tick(), tz: +$('tz').value });
      const b = r.bars[r.bars.length - 1];
      say('mut', `${file.name}: ${r.bars.length} candles de ${r.base >= 1440 ? (r.base >= 40000 ? 'mês' : r.base >= 10080 ? 'semana' : 'dia') : r.base + ' min'}. Último: ${when(b.t, r.base < 1440 ? '5' : 'D')} A ${fmt(b.o)} · Máx ${fmt(b.h)} · Mín ${fmt(b.l)} · F ${fmt(b.c)}${r.skipped ? ` · ${r.skipped} linhas ignoradas` : ''}`);
      list.push(r);
    } catch (err) { say('err', file.name + ': ' + err.message); }
  }
  if (list.length) {
    load(list, false);
    const bad = F.checkMix(list, tick());
    if (bad > 2) say('warn', `Os arquivos discordam em máxima e mínima em ${bad} dias. Provável mistura de série ajustada com não ajustada (ou contratos diferentes).`);
  }
});

$('demo').addEventListener('click', () => {
  $('msg').innerHTML = '';
  let s = 42; const r = () => (s = (s * 48271) % 2147483647) / 2147483647;
  const bars = [], t5 = tick(); let p = 180000, drift = 0, t = Date.UTC(2025, 0, 6, 9, 0);
  while (t < Date.UTC(2026, 11, 24)) {
    const d = new Date(t);
    if (d.getUTCDay() % 6 === 0) { t += F.DAY; continue; }
    if (d.getUTCHours() === 9 && d.getUTCMinutes() === 0) drift = (r() - 0.5) * 40;
    const o = p, c = F.roundTick(o + drift + (r() - 0.5) * 420, t5);
    bars.push({ t, o, c, h: F.roundTick(Math.max(o, c) + r() * 120, t5), l: F.roundTick(Math.min(o, c) - r() * 120, t5) });
    p = c; t += 15 * 60000;
    if (new Date(t).getUTCHours() >= 18) t = F.bucket(t, 'D') + F.DAY + 9 * 3600000;
  }
  load([{ bars, base: 15, skipped: 0 }], true);
});

function run() {
  if (!datasets.length) return;
  $('msg').querySelectorAll('.err,.warn').forEach(e => e.remove());
  try {
    result = F.analyze(series, config(), cutoff() || Infinity);
  } catch (e) { say('err', e.message); $('out').hidden = true; return; }
  if (isDemo) say('warn', 'DADOS FICTÍCIOS, gerados ao acaso só para mostrar a tela. Não use estes níveis.');
  const skipped = config().tfs.filter(t => result.tfs[t].skipped).map(t => F.TF_NAME[t]);
  if (skipped.length) say('warn', 'Sem candles suficientes (mínimo 20) para: ' + skipped.join(', '));
  $('out').hidden = false; $('btout').innerHTML = '';
  const d = result.prevDay;
  $('stats').innerHTML = [['Último preço', fmt(result.lastClose)], ['Máx. anterior', fmt(d.h)], ['Mín. anterior', fmt(d.l)], ['Fech. anterior', fmt(d.c)], ['ATR diário', fmt(F.roundTick(result.atrD, tick()))], ['Largura da zona', fmt(F.roundTick(result.tol, tick()))], ['Base até', when(d.t, 'D')]]
    .map(([a, v]) => `<div><span class="mut">${a}</span><b>${v}</b></div>`).join('');
  const sel = $('chartTf'), cur = sel.value;
  sel.innerHTML = ''; config().tfs.filter(t => !result.tfs[t].skipped).forEach(t => sel.add(new Option(F.TF_NAME[t], t)));
  if ([...sel.options].some(o => o.value === cur)) sel.value = cur; else if (result.tfs.D && !result.tfs.D.skipped) sel.value = 'D';
  zonesTable(); chart(); exportCode();
}

function visibleZones() {
  const m = (+$('range').value) * result.atrD;
  return result.zones.filter(z => Math.abs(z.price - result.lastClose) <= m);
}
const topScore = () => { const s = visibleZones().map(z => z.score).sort((a, b) => b - a); return s[Math.min(4, s.length - 1)] || 0; };

function zonesTable() {
  const zs = visibleZones(), cut = topScore();
  const priceRow = `<tr class="price"><td colspan="6">▶ último ${fmt(result.lastClose)}</td></tr>`;
  let html = '<tr><th class="l">Tipo</th><th>Preço</th><th>Faixa</th><th>Distância</th><th>Força</th><th class="l">O que se encontra ali</th></tr>', put = false;
  for (const z of zs) {
    if (!put && z.price < result.lastClose) { html += priceRow; put = true; }
    const res = z.price >= result.lastClose, dist = z.price - result.lastClose;
    html += `<tr class="${z.score >= cut ? 'strong' : ''}"><td class="l ${res ? 'res' : 'sup'}">${res ? 'Resistência' : 'Suporte'}</td><td><b>${fmt(z.price)}</b></td><td>${z.lo === z.hi ? '—' : fmt(z.lo) + ' – ' + fmt(z.hi)}</td><td>${dist > 0 ? '+' : ''}${fmt(F.roundTick(dist, tick()))}</td><td>${z.score.toFixed(1).replace('.', ',')}</td><td class="l">${esc([...new Set(z.members.map(F.label))].join(' · '))}</td></tr>`;
  }
  if (!put) html += priceRow;
  $('zones').innerHTML = zs.length ? html : '<tr><td class="l">Nenhuma confluência nesta faixa. Aumente a faixa ou a largura da zona.</td></tr>';
}

function chart() {
  const tf = $('chartTf').value, data = result.tfs[tf];
  if (!data || data.skipped) return;
  const cv = $('cv'), dpr = window.devicePixelRatio || 1, W = cv.clientWidth, H = cv.clientHeight;
  cv.width = W * dpr; cv.height = H * dpr;
  const g = cv.getContext('2d'); g.scale(dpr, dpr);
  const css = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
  const N = Math.max(40, Math.min(data.bars.length, Math.floor((W - 90) / 6))), first = Math.max(0, data.bars.length - N), bars = data.bars.slice(first);
  let lo = Math.min(...bars.map(b => b.l)), hi = Math.max(...bars.map(b => b.h));
  const pad = (hi - lo) * 0.08; lo -= pad; hi += pad;
  const x = i => 4 + (i - first + 0.5) * (W - 90) / bars.length, y = p => 6 + (hi - p) / (hi - lo) * (H - 12);
  g.clearRect(0, 0, W, H); g.font = '11px system-ui';
  const cut = topScore(); let lastY = -20;
  for (const z of visibleZones()) {
    if (z.price < lo || z.price > hi) continue;
    const c = css(z.price >= result.lastClose ? '--res' : '--sup'), strong = z.score >= cut;
    g.globalAlpha = strong ? 0.25 : 0.1; g.fillStyle = c; g.fillRect(0, y(z.hi) - 1, W - 82, y(z.lo) - y(z.hi) + 2);
    g.globalAlpha = strong ? 1 : 0.55; g.fillRect(0, y(z.price), W - 82, strong ? 1.4 : 0.7);
    if (y(z.price) - lastY > 11) { g.fillText(fmt(z.price), W - 78, y(z.price) + 4); lastY = y(z.price); }
    g.globalAlpha = 1;
  }
  const w = Math.max(1, (W - 90) / bars.length * 0.6);
  bars.forEach((b, j) => {
    const X = x(first + j); g.fillStyle = css(b.c >= b.o ? '--sup' : '--res');
    g.fillRect(X - 0.5, y(b.h), 1, y(b.l) - y(b.h));
    g.fillRect(X - w / 2, y(Math.max(b.o, b.c)), w, Math.max(1, Math.abs(y(b.o) - y(b.c))));
  });
  const piv = data.zz.pivots, all = data.zz.developing ? piv.concat(data.zz.developing) : piv;
  const offset = data.bars.length - bars.length;
  g.strokeStyle = css('--acc'); g.lineWidth = 1.5; g.beginPath();
  all.filter(p => p.i >= offset - 0).forEach((p, j) => { const X = x(p.i - offset + first), Y = y(p.price); j ? g.lineTo(X, Y) : g.moveTo(X, Y); });
  g.stroke();

  const rows = all.slice(-5).reverse();
  $('anchors').innerHTML = '<tr><th class="l">Âncora</th><th>Preço</th><th>Data</th><th class="l">Situação</th></tr>' + rows.map(p =>
    `<tr><td class="l">${p.type === 'H' ? 'Topo' : 'Fundo'}</td><td>${fmt(p.price)}</td><td>${when(p.t, tf)}</td><td class="l">${data.zz.developing === p ? 'em formação' : 'confirmado'}</td></tr>`).join('');
  $('levels').innerHTML = '<tr><th class="l">Nível</th><th>Preço</th><th>De (A)</th><th>Até (B)</th><th>C</th></tr>' + [...data.levels].sort((a, b) => b.price - a.price).map(l =>
    `<tr><td class="l">${F.label(l)}</td><td>${fmt(F.roundTick(l.price, tick()))}</td><td>${fmt(l.from)}</td><td>${fmt(l.to)}</td><td>${l.via == null ? '' : fmt(l.via)}</td></tr>`).join('');
}

function exportCode() {
  if (!result) return;
  const zs = [...result.zones].sort((a, b) => Math.abs(a.price - result.lastClose) - Math.abs(b.price - result.lastClose))
    .slice(0, (+$('nz').value || 14) * 2).sort((a, b) => b.score - a.score).slice(0, +$('nz').value || 14).sort((a, b) => b.price - a.price);
  const items = zs.map(z => ({ p: z.price, res: z.price >= result.lastClose, name: `F${z.score.toFixed(0)} ${[...new Set(z.members.map(l => l.kind === 'pivot' ? 'Pv' : F.TF_NAME[l.tf]))].slice(0, 3).join('/')}`, strong: z.score >= topScore() }));
  const day = $('date').value, kind = $('fmt').value;
  let code = '';
  if (kind === 'ntsl') code = `// FiboMap ${day}\nbegin\n  if LastBarOnChart then\n  begin\n` + items.map(i => `    HorizontalLineCustom(${i.p}, ${i.res ? 'clRed' : 'clLime'}, ${i.strong ? 2 : 1}, 0, "${i.name}", 8, tpTopRight);`).join('\n') + '\n  end;\nend;';
  else if (kind === 'pine') code = `//@version=6\nindicator("FiboMap ${day}", overlay=true, max_lines_count=100, max_labels_count=100)\nlvl(float p, color c, int w, string t) =>\n    line.new(bar_index - 1, p, bar_index, p, extend=extend.both, color=c, width=w)\n    label.new(bar_index + 5, p, t + "  " + str.tostring(p), style=label.style_none, textcolor=c)\nif barstate.islast\n` + items.map(i => `    lvl(${i.p}, ${i.res ? 'color.red' : 'color.green'}, ${i.strong ? 2 : 1}, "${i.name}")`).join('\n');
  else if (kind === 'mql') code = `// FiboMap ${day} - salve em MQL5/Scripts, compile e arraste no gráfico\nvoid Lvl(int n,double p,color c,int w,string t){\n   string id="FiboMap"+(string)n; ObjectDelete(0,id);\n   ObjectCreate(0,id,OBJ_HLINE,0,0,p);\n   ObjectSetInteger(0,id,OBJPROP_COLOR,c); ObjectSetInteger(0,id,OBJPROP_WIDTH,w);\n   ObjectSetString(0,id,OBJPROP_TEXT,t); ObjectSetString(0,id,OBJPROP_TOOLTIP,t);\n}\nvoid OnStart(){\n   ObjectsDeleteAll(0,"FiboMap");\n` + items.map((i, n) => `   Lvl(${n},${i.p},${i.res ? 'clrRed' : 'clrGreen'},${i.strong ? 2 : 1},"${i.name}");`).join('\n') + '\n}';
  else code = 'preco;tipo;forca_e_tempos\n' + items.map(i => `${String(i.p).replace('.', ',')};${i.res ? 'resistencia' : 'suporte'};${i.name}`).join('\n');
  $('code').value = code;
}

function manual() {
  const A = +$('ma').value, B = +$('mb').value, C = +$('mc').value;
  if (!(A > 0 && B > 0) || A === B) { $('manual').innerHTML = ''; return; }
  const rows = [];
  F.RET.forEach(r => rows.push(['Retração', r, B - r * (B - A)]));
  F.EXT.forEach(r => rows.push(['Extensão', r, A + r * (B - A)]));
  if (C > 0) F.PROJ.forEach(r => rows.push(['Projeção', r, C + r * (B - A)]));
  $('manual').innerHTML = '<tr><th class="l">Tipo</th><th>%</th><th>Preço</th></tr>' + rows.filter(r => r[2] > 0).sort((a, b) => b[2] - a[2])
    .map(([k, r, p]) => `<tr><td class="l">${k}</td><td>${(r * 100).toFixed(1).replace('.', ',')}</td><td><b>${fmt(F.roundTick(p, tick()))}</b></td></tr>`).join('');
}

$('bt').addEventListener('click', () => {
  $('btout').innerHTML = '<p class="mut">Calculando…</p>';
  setTimeout(() => {
    try {
      const r = F.backtest(datasets, series, config(), { days: +$('bdays').value || 120, react: (+$('react').value || 15) / 100 });
      if (r.real.n < 30) { $('btout').innerHTML = `<div class="warn">Só ${r.real.n} toques em ${r.days} dias: amostra pequena demais para concluir. Carregue mais histórico.</div>`; return; }
      const pc = v => (v * 100).toFixed(1).replace('.', ',') + '%';
      const verdict = r.z > 2 ? 'As zonas reagiram mais que o acaso nesta amostra. Repita com outro período antes de confiar.' : r.z < -2 ? 'As zonas reagiram MENOS que níveis aleatórios nesta amostra.' : 'Sem diferença distinguível do acaso nesta amostra. Trate as zonas como referência de localização, não como sinal de entrada.';
      $('btout').innerHTML = `<div class="stats" style="margin-top:10px"><div><span class="mut">Reação nas zonas</span><b>${pc(r.p)}</b><span class="mut">${r.real.n} toques</span></div><div><span class="mut">Reação em níveis aleatórios</span><b>${pc(r.q)}</b><span class="mut">${r.ctl.n} toques</span></div><div><span class="mut">Diferença (desvios, aprox.)</span><b>${r.z.toFixed(1).replace('.', ',')}</b><span class="mut">${r.days} dias</span></div></div><div class="warn">${verdict}${isDemo ? ' (dados fictícios)' : ''}</div>`;
    } catch (e) { $('btout').innerHTML = `<div class="err">${esc(e.message)}</div>`; }
  }, 30);
});

$('copy').addEventListener('click', async () => {
  const t = $('code'); t.select();
  try { await navigator.clipboard.writeText(t.value); $('copied').textContent = 'Copiado.'; }
  catch (e) { $('copied').textContent = 'Texto selecionado: use Ctrl+C.'; }
});
$('asset').addEventListener('change', () => { $('tick').value = ASSETS[$('asset').value]; reset(); manual(); save(); });
function reset() { if (datasets.length) { datasets = []; series = result = null; $('out').hidden = true; $('files').value = ''; $('msg').innerHTML = ''; say('mut', 'Ativo alterado: carregue os arquivos deste ativo.'); } }
['date', 'k', 'tolAtr', 'tol', 'pivots', 'tick', ...F.TFS.map(t => 'tf' + t)].forEach(id => $(id).addEventListener('change', () => { run(); manual(); save(); }));
['ma', 'mb', 'mc'].forEach(id => $(id).addEventListener('input', () => { manual(); save(); }));
$('range').addEventListener('change', () => { zonesTable(); chart(); exportCode(); save(); });
$('chartTf').addEventListener('change', chart);
['fmt', 'nz'].forEach(id => $(id).addEventListener('change', () => { exportCode(); save(); }));
['bdays', 'react', 'tz'].forEach(id => $(id).addEventListener('change', save));
window.addEventListener('resize', () => result && chart());

window.claude?.hot?.snapshot(snapshot);
if (window.claude?.hot?.ready) window.claude.hot.ready(boot); else boot(window.claude?.hot?.data ?? {});
})();
