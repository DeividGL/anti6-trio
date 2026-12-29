/* Motor de recomendación. Sin dependencias; corre en el navegador y en Node. */
(function (root) {
  'use strict';
  const VALUES = [6, 7, 8, 9], N = 12;
  // Resumen de las 32 partidas válidas del historial anterior (sin duplicados ni pruebas).
  const SEED = {"games": 32, "wins": {"6": 27, "7": 5, "8": 0, "9": 0}, "six": [12, 12, 8, 8, 2, 12, 4, 12, 0, 9, 7, 1], "exp": [9.25, 10.714, 11.007, 7.683, 1.708, 10.927, 10.081, 11.467, 0.0, 11.171, 10.865, 0.333]};
  const SHRINK = 12;     // qué tanto se desconfía del efecto de cada casilla
  const WIN_PRIOR = 0.5; // para que un número nunca visto no quede en 0%

  /* Junta el historial anterior con las partidas terminadas en esta app. */
  function train(games) {
    const wins = VALUES.map(v => (SEED.wins[v] || 0) + WIN_PRIOR);
    const six = SEED.six.slice(), exp = SEED.exp.slice();
    for (const g of games) {
      if (!VALUES.includes(g.outcome)) continue;
      wins[VALUES.indexOf(g.outcome)]++;
      const rem = VALUES.map(v => (v === g.outcome ? 3 : 2));
      for (const m of g.moves) {
        const total = rem.reduce((a, b) => a + b, 0);
        // Se compara contra lo esperado EN ESE TURNO: abrir una casilla al final no la hace "peligrosa".
        exp[m.cell] += rem[0] / total;
        if (m.v === 6) six[m.cell]++;
        rem[VALUES.indexOf(m.v)]--;
      }
    }
    return { wins, factor: six.map((o, i) => (o + SHRINK) / (exp[i] + SHRINK)) };
  }

  /* Probabilidad del siguiente número según lo que ya salió (3 del ganador, 2 de los demás). */
  function nextProbs(model, c) {
    const n = c[0] + c[1] + c[2] + c[3], p = [0, 0, 0, 0];
    let z = 0;
    for (let w = 0; w < 4; w++) {
      const post = model.wins[w] * (c[w] === 0 ? 1 : c[w] === 1 ? 1.5 : 3);
      z += post;
      for (let v = 0; v < 4; v++) p[v] += post * ((v === w ? 3 : 2) - c[v]) / (9 - n);
    }
    return p.map(x => x / z);
  }

  /* Probabilidad de acabar en 7, 8 o 9 usando solo el conteo. Es la que se muestra:
     la del solver sirve para ordenar casillas, pero sale optimista. */
  function winChance(model, c) {
    const post = model.wins.map((w, i) => w * [1, 1.5, 3][c[i]]);
    return 1 - post[0] / post.reduce((a, b) => a + b, 0);
  }

  function cellProbs(model, c, cell) {
    const p = nextProbs(model, c), s = p[0] * model.factor[cell], z = s + 1 - p[0];
    return [s / z, p[1] / z, p[2] / z, p[3] / z];
  }

  /* Cálculo exacto de todas las rutas: probabilidad de terminar en 7, 8 o 9 jugando lo mejor posible. */
  function makeSolver(model) {
    const memo = new Map(), base = new Map();
    function probs(c, cell) {
      const k = c[0] + 3 * c[1] + 9 * c[2] + 27 * c[3];
      let a = base.get(k);
      if (!a) { a = []; for (let i = 0; i < N; i++) a.push(cellProbs(model, c, i)); base.set(k, a); }
      return a[cell];
    }
    function move(mask, c, cell) {
      const p = probs(c, cell);
      let total = 0;
      for (let v = 0; v < 4; v++) {
        if (p[v] <= 0) continue;
        if (c[v] === 2) { if (v !== 0) total += p[v]; continue; }
        c[v]++; total += p[v] * value(mask | (1 << cell), c); c[v]--;
      }
      return total;
    }
    function value(mask, c) {
      const k = mask * 81 + c[0] + 3 * c[1] + 9 * c[2] + 27 * c[3];
      const hit = memo.get(k);
      if (hit !== undefined) return hit;
      let best = 0;
      for (let i = 0; i < N; i++) if (!(mask & (1 << i))) best = Math.max(best, move(mask, c, i));
      memo.set(k, best);
      return best;
    }
    return { rank(moves) {
      const c = counts(moves);
      let mask = 0; for (const m of moves) mask |= 1 << m.cell;
      const out = [];
      for (let i = 0; i < N; i++) if (!(mask & (1 << i))) {
        const p = probs(c, i);
        out.push({ cell: i, win: move(mask, c, i), p: { 6: p[0], 7: p[1], 8: p[2], 9: p[3] } });
      }
      return out.sort((a, b) => b.win - a.win || a.p[6] - b.p[6] || a.cell - b.cell);
    } };
  }

  function counts(moves) { const c = [0, 0, 0, 0]; for (const m of moves) c[VALUES.indexOf(m.v)]++; return c; }
  function outcome(moves) { const i = counts(moves).findIndex(x => x >= 3); return i < 0 ? null : VALUES[i]; }

  /* Reparte modelo/azar en bloques de 4 para que ambos grupos crezcan parejos. */
  function drawArm(bag, rnd = Math.random) {
    if (!bag.length) {
      bag = ['modelo', 'modelo', 'azar', 'azar'];
      for (let i = 3; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [bag[i], bag[j]] = [bag[j], bag[i]]; }
    }
    return { arm: bag[0], bag: bag.slice(1) };
  }

  /* Prueba exacta de Fisher, dos colas. */
  function fisher(a, n1, b, n2) {
    const lf = [0]; for (let i = 1; i <= n1 + n2; i++) lf[i] = lf[i - 1] + Math.log(i);
    const C = (n, k) => lf[n] - lf[k] - lf[n - k], k = a + b;
    const pr = x => Math.exp(C(n1, x) + C(n2, k - x) - C(n1 + n2, k));
    const p0 = pr(a); let s = 0;
    for (let x = Math.max(0, k - n2); x <= Math.min(k, n1); x++) if (pr(x) <= p0 * (1 + 1e-9)) s += pr(x);
    return Math.min(1, s);
  }

  root.Anti6 = { VALUES, N, SEED, train, nextProbs, winChance, cellProbs, makeSolver, counts, outcome, drawArm, fisher };
  if (typeof module !== 'undefined') module.exports = root.Anti6;
})(typeof window !== 'undefined' ? window : globalThis);
