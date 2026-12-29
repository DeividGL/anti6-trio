'use strict';
const A = window.Anti6, KEY = 'anti6-v1', META = 50, $ = id => document.getElementById(id);
const cellName = i => `fila ${Math.floor(i / 4) + 1}, columna ${i % 4 + 1}`;
const pct = x => Math.round(x * 100) + '%';
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

let db = load(), sel = null, solver = null, modelNow = null, ranked = [];

function load() {
  try {
    const d = JSON.parse(localStorage.getItem(KEY));
    if (d && Array.isArray(d.games)) return { games: d.games.filter(validGame), bag: d.bag || [], mode: d.mode === 'modelo' ? 'modelo' : 'prueba', cur: d.cur || null };
  } catch (e) {}
  return { games: [], bag: [], mode: 'prueba', cur: null };
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(db)); }
  catch (e) { flash('No se pudo guardar en este dispositivo. Exporta el historial ahora.'); }
}
function validGame(g) {
  return g && typeof g.id === 'string' && Array.isArray(g.moves) && Array.isArray(g.after || []) &&
    g.moves.concat(g.after || []).every(m => m && Number.isInteger(m.cell) && m.cell >= 0 && m.cell < 12 && A.VALUES.includes(m.v)) &&
    new Set(g.moves.map(m => m.cell)).size === g.moves.length && (g.outcome ?? null) === A.outcome(g.moves);
}
const finished = () => db.games.concat(db.cur && db.cur.outcome ? [db.cur] : []);

function newGame() {
  let arm = 'modelo', forced = db.mode === 'modelo';
  if (!forced) { const d = A.drawArm(db.bag); arm = d.arm; db.bag = d.bag; }
  db.cur = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 7), start: new Date().toISOString(), end: null, arm, test: !forced, moves: [], after: [], outcome: null, note: '', rec: null };
  startEngine(); save();
}
function startEngine() { modelNow = A.train(db.games); solver = A.makeSolver(modelNow); recommend(); }
function recommend() {
  const g = db.cur; sel = null; ranked = [];
  if (g.outcome) return;
  ranked = solver.rank(g.moves);
  // La sugerencia queda fija por turno: recargar la página no la cambia.
  if (g.rec == null || g.moves.some(m => m.cell === g.rec)) g.rec = g.arm === 'azar' ? ranked[Math.floor(Math.random() * ranked.length)].cell : ranked[0].cell;
  sel = g.rec;
}

function press(v) {
  const g = db.cur;
  if (sel == null) return;
  if (g.outcome) { g.after.push({ cell: sel, v }); sel = null; save(); return drawPlay(); }
  const r = ranked.find(x => x.cell === sel), round = x => +x.toFixed(4);
  g.moves.push({ cell: sel, v, rec: g.rec, best: ranked[0].cell, win: round(A.winChance(modelNow, A.counts(g.moves))), score: round(r.win), p: { 6: round(r.p[6]), 7: round(r.p[7]), 8: round(r.p[8]), 9: round(r.p[9]) }, t: new Date().toISOString() });
  g.outcome = A.outcome(g.moves); g.rec = null;
  if (g.outcome) g.end = new Date().toISOString();
  recommend(); save(); drawPlay();
}
function undo() {
  const g = db.cur;
  if (g.after.length) { g.after.pop(); sel = null; }
  else if (g.moves.length) { const m = g.moves.pop(); g.outcome = null; g.end = null; g.rec = m.rec; recommend(); }
  save(); drawPlay();
}
function closeGame() {
  const g = db.cur; delete g.rec;
  g.end = g.end || new Date().toISOString();
  db.games.push(g); newGame(); $('note').value = ''; drawPlay(); scrollTo(0, 0);
}

function drawPlay() {
  const g = db.cur, done = !!g.outcome, grid = $('grid');
  $('turno').textContent = done ? `Terminó en ${g.moves.length} turnos` : `Turno ${g.moves.length + 1}`;
  $('grupo').textContent = !g.test ? 'Recomienda: modelo' : g.arm === 'azar' ? 'Partida de control: casilla al azar' : 'Partida de prueba: modelo';
  grid.replaceChildren();
  for (let i = 0; i < 12; i++) {
    const m = g.moves.find(x => x.cell === i), a = g.after.find(x => x.cell === i), b = el('button', 'tile');
    if (m || a) {
      b.classList.add('open'); if (a) b.classList.add('after'); b.disabled = true;
      b.append(el('b', 'c' + (m || a).v, (m || a).v));
      b.setAttribute('aria-label', `${cellName(i)}: ${(m || a).v}`);
    } else {
      const rec = i === g.rec && !done, s = i === sel;
      if (rec) b.classList.add('rec'); if (s) b.classList.add('sel');
      b.textContent = rec ? 'Abre esta' : s ? 'Elegida' : '';
      b.setAttribute('aria-label', `${cellName(i)}${rec ? ', recomendada' : ''}`); b.setAttribute('aria-pressed', s);
      b.onclick = () => { sel = i; drawPlay(); };
    }
    grid.append(b);
  }
  const r = ranked.find(x => x.cell === sel), c = A.counts(g.moves);
  if (done) {
    $('adv-title').textContent = g.outcome === 6 ? 'Salió trío de 6' : `¡Trío de ${g.outcome}!`;
    $('adv-text').textContent = g.after.length + g.moves.length === 12 ? 'Tablero completo capturado.' : 'Si el juego te enseña las casillas que faltaban, tócalas y captura su número. Ese dato es el que más ayuda.';
  } else {
    $('adv-title').textContent = sel === g.rec ? `Abre ${cellName(sel)}` : `Elegiste ${cellName(sel)}`;
    $('adv-text').textContent = `Luego toca el número que salió. Probabilidad estimada de acabar en 7, 8 o 9: ${pct(A.winChance(modelNow, c))}.`;
  }
  const kp = $('keypad'); kp.replaceChildren();
  for (const v of A.VALUES) { const b = el('button', 'c' + v, v); b.disabled = sel == null; b.onclick = () => press(v); kp.append(b); }
  const od = $('odds'); od.replaceChildren(); od.hidden = done;
  if (r) {
    od.append(el('h3', '', 'Qué puede salir en esta casilla'));
    for (const v of A.VALUES) {
      const d = el('div', 'odd c' + v), bar = el('span', 'bar'), f = el('i'); f.style.width = r.p[v] * 100 + '%'; bar.append(f);
      d.append(el('b', '', v), bar, el('span', '', pct(r.p[v]))); od.append(d);
    }
  }
  const t = $('tally'); t.replaceChildren();
  A.VALUES.forEach((v, i) => { const s = el('span'); s.append(el('b', 'c' + v, v), `${c[i]} de 3`); t.append(s); });
  $('undo').disabled = !g.moves.length; $('skip').hidden = done; $('skip').disabled = !g.moves.length; $('next').hidden = !done;
  if (document.activeElement !== $('note')) $('note').value = g.note || '';
}

function summary(gs) { const n = gs.length, by = v => gs.filter(g => g.outcome === v).length; return { n, 6: by(6), 7: by(7), 8: by(8), 9: by(9), win: n - by(6) }; }
function drawResults() {
  const box = $('resultados'), all = finished().filter(g => g.outcome), test = all.filter(g => g.test);
  const mo = summary(test.filter(g => g.arm === 'modelo')), az = summary(test.filter(g => g.arm === 'azar')), libre = summary(all.filter(g => !g.test)), s = A.SEED;
  box.replaceChildren();
  const v = el('div', 'verdict'), need = Math.max(0, META - mo.n) + Math.max(0, META - az.n);
  let h, p;
  if (need) { h = `Faltan ${need} partidas para poder concluir`; p = `La meta es ${META} con modelo y ${META} al azar. Antes de eso, una diferencia puede ser pura suerte.`; }
  else {
    const f = A.fisher(mo.win, mo.n, az.win, az.n), better = mo.win / mo.n > az.win / az.n;
    if (f < .05) { h = better ? 'El modelo sí te está ayudando' : 'El modelo va peor que el azar'; p = `Una diferencia así saldría por suerte ${f < .01 ? 'menos de 1' : Math.round(f * 100)} de cada 100 veces.`; }
    else { h = 'No se nota diferencia entre el modelo y el azar'; p = 'Con estos datos, qué casilla eliges no parece cambiar el resultado. Una ventaja pequeña todavía podría pasar desapercibida.'; }
  }
  v.append(el('h2', '', h), el('p', '', p)); box.append(v);
  const wrap = el('div', 'scroll'), t = el('table'), th = el('thead'), tb = el('tbody'), hr = el('tr');
  ['Grupo', 'Partidas', 'Trío 6', 'Trío 7', 'Trío 8', 'Trío 9', 'Ganadas'].forEach(x => { const c = el('th', '', x); c.scope = 'col'; hr.append(c); }); th.append(hr);
  const old = { n: s.games, 6: s.wins[6], 7: s.wins[7], 8: s.wins[8], 9: s.wins[9], win: s.games - s.wins[6] };
  for (const [n, d] of [['Modelo', mo], ['Al azar', az], ['Solo modelo (sin prueba)', libre], ['Historial anterior', old]]) {
    if (n.startsWith('Solo') && !d.n) continue;
    const r = el('tr'); [n, d.n, d[6], d[7], d[8], d[9], d.n ? pct(d.win / d.n) : '–'].forEach(x => r.append(el('td', '', x))); tb.append(r);
  }
  t.append(th, tb); wrap.append(t); box.append(wrap);

  const moves = all.flatMap(g => g.moves.filter(m => m.p));
  if (moves.length) {
    const ll = moves.reduce((a, m) => a - Math.log(Math.max(m.p[m.v], 1e-4)), 0) / moves.length, fol = moves.filter(m => m.cell === m.rec).length / moves.length;
    box.append(el('h3', '', 'Qué tan bien predice'), el('p', 'hint', `Error por jugada: ${ll.toFixed(2)}. Adivinar a ciegas da 1.39, así que ${ll < 1.36 ? 'el conteo sí predice mejor' : 'por ahora no predice mejor'}. Seguiste la recomendación en ${pct(fol)} de las jugadas.`));
  }
  const full = all.filter(g => g.moves.length + g.after.length === 12);
  if (full.length) {
    const avg = A.VALUES.map(v => `${v}: ${(full.reduce((a, g) => a + g.moves.concat(g.after).filter(m => m.v === v).length, 0) / full.length).toFixed(1)}`).join(', ');
    box.append(el('h3', '', 'Tableros completos'), el('p', 'hint', `En ${full.length} tableros completos hay en promedio, de cada número: ${avg}.`));
  }
  box.append(el('h3', '', 'Cómo recomendar'));
  const ms = el('div', 'modes');
  for (const [k, n] of [['prueba', 'Prueba: mitad modelo, mitad azar'], ['modelo', 'Siempre el modelo']]) { const b = el('button', '', n); b.setAttribute('aria-pressed', db.mode === k); b.onclick = () => { db.mode = k; if (!db.cur.moves.length) newGame(); save(); drawResults(); }; ms.append(b); }
  box.append(ms, el('p', 'hint', 'La mitad al azar sirve para comparar: sin ella no hay forma de saber si el modelo ayuda.'));
}

function drawHistory() {
  const L = $('list'), gs = finished().slice().reverse(); L.replaceChildren();
  $('share').disabled = $('csv').disabled = !gs.length;
  if (!gs.length) { L.append(el('p', 'hint', 'Todavía no hay partidas. Se guardan solas cuando sale un trío.')); return; }
  for (const g of gs) {
    const d = el('details'), s = el('summary'), seq = el('span', 'seq');
    g.moves.forEach(m => seq.append(el('span', 'c' + m.v, m.v)));
    s.append(el('span', 'res' + (g.outcome ? ' c' + g.outcome : ''), g.outcome ? 'Trío ' + g.outcome : 'Sin trío'), seq, el('span', 'when', `${g.arm === 'azar' ? 'Azar' : 'Modelo'}, ${new Date(g.start).toLocaleString('es-MX', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}`));
    const b = el('div'), w = el('div', 'scroll'), t = el('table'), h = el('tr');
    ['Turno', 'Casilla', 'Recomendada', 'Salió', 'P(6)', 'P(7)', 'P(8)', 'P(9)', 'Ganar'].forEach(x => h.append(el('th', '', x))); const thd = el('thead'); thd.append(h); const tb = el('tbody');
    const sh = i => i == null ? '–' : `F${Math.floor(i / 4) + 1} C${i % 4 + 1}`;
    g.moves.forEach((m, i) => { const r = el('tr'), p = m.p || {}; [i + 1, sh(m.cell), sh(m.rec), m.v, ...A.VALUES.map(v => p[v] == null ? '–' : pct(p[v])), m.win == null ? '–' : pct(m.win)].forEach(x => r.append(el('td', '', x))); tb.append(r); });
    t.append(thd, tb); w.append(t); b.append(w);
    if (g.note) b.append(el('p', '', 'Nota: ' + g.note));
    if (g !== db.cur) { const x = el('button', 'plain', 'Borrar partida'); x.onclick = async () => { if (await ask('¿Borrar esta partida? No se puede recuperar.', 'Borrar')) { db.games = db.games.filter(y => y !== g); save(); drawHistory(); } }; b.append(x); }
    d.append(s, b); L.append(d);
  }
}

const flash = t => { $('msg').textContent = t; };
function ask(text, yes) {
  $('dlg-text').textContent = text; $('dlg-yes').textContent = yes; const d = $('dlg'); d.returnValue = ''; d.showModal();
  return new Promise(r => { $('dlg-yes').onclick = () => d.close('si'); $('dlg-no').onclick = () => d.close(''); d.onclose = () => r(d.returnValue === 'si'); });
}
async function deliver(name, type, text) {
  const f = new File([text], name, { type });
  if (navigator.maxTouchPoints > 1 && navigator.canShare && navigator.canShare({ files: [f] })) {
    try { await navigator.share({ files: [f] }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  const a = el('a'); a.href = URL.createObjectURL(f); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  flash(`Se descargó ${name}.`);
}
const stamp = () => { const d = new Date(); return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(x => String(x).padStart(2, '0')).join('-'); };
$('share').onclick = () => deliver(`anti6-historial-${stamp()}.json`, 'application/json', JSON.stringify({ app: 'anti6', version: 1, games: finished() }, null, 1));
$('csv').onclick = () => {
  const q = x => { let s = String(x ?? ''); if (/^[=+\-@]/.test(s)) s = "'" + s; return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  const rows = [['partida', 'inicio', 'grupo', 'prueba', 'trio', 'turno', 'fila', 'columna', 'recomendada_fila', 'recomendada_columna', 'salio', 'p6', 'p7', 'p8', 'p9', 'prob_ganar', 'puntaje', 'nota', 'tipo']];
  // Las casillas capturadas después del trío van con tipo "resto" y sin turno.
  for (const g of finished()) g.moves.concat(g.after || []).forEach((m, i) => { const p = m.p || {}, rc = m.rec; rows.push([g.id, g.start, g.arm, g.test ? 'si' : 'no', g.outcome, i < g.moves.length ? i + 1 : '', Math.floor(m.cell / 4) + 1, m.cell % 4 + 1, rc == null ? '' : Math.floor(rc / 4) + 1, rc == null ? '' : rc % 4 + 1, m.v, p[6], p[7], p[8], p[9], m.win, m.score, g.note, i < g.moves.length ? 'jugada' : 'resto']); });
  deliver(`anti6-historial-${stamp()}.csv`, 'text/csv', '\ufeff' + rows.map(r => r.map(q).join(',')).join('\n'));
};
$('import').onclick = () => $('file').click();
$('file').onchange = async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  try {
    const d = JSON.parse(await f.text()), have = new Set(finished().map(g => g.id));
    if (!Array.isArray(d.games)) throw 0;
    const add = d.games.filter(g => validGame(g) && !have.has(g.id)).map(g => ({ ...g, after: g.after || [] }));
    db.games.push(...add); db.games.sort((a, b) => String(a.start).localeCompare(String(b.start)));
    startEngine(); save(); drawHistory(); flash(`Se agregaron ${add.length} partidas.`);
  } catch (x) { flash('Ese archivo no es un historial de Anti-6. Usa el .json que exportaste desde aquí.'); }
};
$('undo').onclick = undo; $('next').onclick = closeGame;
$('skip').onclick = async () => { if (await ask('¿Terminar esta partida sin trío? Se guarda, pero no cuenta en los resultados.', 'Terminar')) closeGame(); };
$('note').oninput = e => { db.cur.note = e.target.value; save(); };
document.querySelectorAll('nav button').forEach(b => b.onclick = () => {
  document.querySelectorAll('nav button').forEach(x => x.toggleAttribute('aria-current', false)); b.setAttribute('aria-current', 'page');
  for (const id of ['jugar', 'resultados', 'historial']) $(id).hidden = id !== b.dataset.tab;
  flash(''); ({ jugar: drawPlay, resultados: drawResults, historial: drawHistory })[b.dataset.tab]();
});

const okCur = db.cur && Array.isArray(db.cur.after) && validGame(db.cur);
if (okCur) startEngine(); else newGame();
drawPlay();
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
