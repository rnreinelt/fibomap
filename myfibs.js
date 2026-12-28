/* "Minhas Fibos": o operador marca a perna, como no Profit; os níveis entram no mapa. */
(function (root) {
'use strict';
function parsePrice(s, tick) {
  s = String(s).trim().replace(/\s/g, '');
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  else if (tick >= 0.5 && /^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  const n = Number(s);
  return n > 0 ? n : NaN;
}
/* o: {box, key(): string, tick(): number, onChange()} */
function mount(o) {
  const q = s => o.box.querySelector(s);
  o.box.innerHTML = '<div class="row"><label>Ponto 1<input id="fa" inputmode="decimal" placeholder="169.880"></label><label>Ponto 2<input id="fb" inputmode="decimal" placeholder="169.040"></label>' +
    '<label>Projetar<select id="fd"><option value="down">para baixo</option><option value="up">para cima</option></select></label><button type="button" id="fadd">Adicionar</button></div><p class="mut" id="fmsg"></p><div id="flist"></div>';
  const storage = () => 'fibomine:' + o.key();
  const get = () => { try { return JSON.parse(localStorage.getItem(storage())) || []; } catch (e) { return memory[storage()] || []; } };
  const memory = {};
  const set = v => { memory[storage()] = v; try { localStorage.setItem(storage(), JSON.stringify(v)); } catch (e) {} paint(); o.onChange(); };
  const br = v => v.toLocaleString('pt-BR');
  function paint() {
    q('#flist').innerHTML = get().map((f, i) => `<button type="button" data-rm="${i}" title="Remover">Minha ${i + 1}: ${br(f.a)} e ${br(f.b)} ${f.dir === 'up' ? '↑' : '↓'} ✕</button> `).join('');
  }
  q('#fadd').onclick = () => {
    const a = parsePrice(q('#fa').value, o.tick()), b = parsePrice(q('#fb').value, o.tick());
    if (!(a && b) || a === b) { q('#fmsg').textContent = 'Informe dois preços diferentes.'; return; }
    q('#fmsg').textContent = ''; q('#fa').value = q('#fb').value = '';
    set(get().concat({ a, b, dir: q('#fd').value }));
  };
  q('#flist').onclick = e => { const i = e.target.dataset.rm; if (i !== undefined) set(get().filter((_, n) => n !== +i)); };
  paint();
  return { get, paint };
}
const api = { mount, parsePrice };
if (typeof module !== 'undefined') module.exports = api; else root.MyFibs = api;
})(typeof window !== 'undefined' ? window : globalThis);
