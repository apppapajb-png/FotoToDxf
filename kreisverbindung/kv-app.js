/* Kreisverbindung – Oberfläche fürs iPhone (Port der Desktop-Version 1.5) */
(function () {
  'use strict';
  const K = window.KV, f3 = K.f3, TWO_PI = K.TWO_PI, hyp = Math.hypot;
  const $ = (s) => document.querySelector(s);
  const APP = 'Kreisverbindung', VERSION = '1.5', STORE = 'kreisverbindung-v1';

  const C = { circle: '#2b6cb0', result: '#e07b00', sel: '#1a9e4b', helper: '#9aa3ad', grid: '#e6e9ef', axis: '#b8c0cc',
    snap: '#d53f8c', pick: '#6b46c1', draw: '#2d3748', del: '#e53e3e', all: '#2c7a7b', dim: '#2f855a', accent: '#2b6cb0' };
  const MONO = 'ui-monospace, Menlo, monospace', SANS = '-apple-system, "Segoe UI", Roboto, sans-serif';
  const TIPS = {
    fang: 'Fangen: Punkt antippen = Koordinaten übernehmen. Lange drücken = Menü.',
    mess_g: 'Messen gerade: Finger auf 1. Punkt, loslassen · 2. Punkt · dann Maßlinie ziehen und loslassen.',
    mess_s: 'Messen schräg: Finger auf 1. Punkt, loslassen · 2. Punkt · dann Maßlinie ziehen und loslassen.',
    loeschen: 'Löschen: Element oder Maß antippen (rot), nochmal antippen = löschen.',
    stutzen: 'Stutzen: Teilstück antippen (rot gestrichelt), nochmal antippen = wegschneiden.',
  };

  // ---------- Zustand ----------
  const S = {
    vals: { x1: '0', y1: '0', r1: '40', x2: '200', y2: '50', r2: '25', R: '150' },
    mode: 'aussen', useDia: false, closed: true, showHelpers: true, autoFit: true, showAll: false,
    dxfPoly: true, dxfCircles: false, copyOnPick: true, showCalc: true, fname: 'Kreisverbindung', cvSize: 1, pinned: true,
  };
  let drawing = [], measures = [], picks = [], undo = [], resultTaken = false, dxfName = '';
  let result = null, circles = null, sel = null, pickSel = null, hover = null, ixCache = null, snap = null;
  let tool = 'fang', mpts = [], mcur = null;
  const view = { sc: 1, ox: 0, oy: 0 };
  let fitted = false, W = 0, H = 0;

  try {
    const st = JSON.parse(localStorage.getItem(STORE) || 'null');
    if (st) {
      Object.assign(S.vals, st.S && st.S.vals);
      for (const k of Object.keys(S)) if (k !== 'vals' && st.S && k in st.S) S[k] = st.S[k];
      drawing = st.drawing || []; measures = st.measures || []; picks = st.picks || [];
      resultTaken = !!st.resultTaken; dxfName = st.dxfName || '';
    }
  } catch (_) { /* ohne Speicher weiter */ }
  let saveT = null;
  function save() {
    clearTimeout(saveT);
    saveT = setTimeout(() => {
      try { localStorage.setItem(STORE, JSON.stringify({ S, drawing, measures, picks, resultTaken, dxfName })); } catch (_) { /* voll/gesperrt */ }
    }, 300);
  }

  // ---------- Hilfen ----------
  let toastT = null;
  function toast(msg) {
    const t = $('#toast'); t.textContent = msg; t.classList.add('show');
    clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 2200);
  }
  function status(msg, err) { const s = $('#status'); s.textContent = msg; s.classList.toggle('err', !!err); }
  async function copyText(txt) {
    try { await navigator.clipboard.writeText(txt); return true; } catch (_) {
      const ta = document.createElement('textarea'); ta.value = txt; ta.setAttribute('readonly', '');
      ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0'; document.body.appendChild(ta);
      ta.select(); ta.setSelectionRange(0, txt.length);
      let ok = false; try { ok = document.execCommand('copy'); } catch (_e) { ok = false; }
      ta.remove(); return ok;
    }
  }
  const clone = (e) => JSON.parse(JSON.stringify(e));
  const num = (v) => { const s = (+v.toFixed(4)).toString(); return s === '-0' ? '0' : s; };
  function niceStep(raw) { const p = Math.pow(10, Math.floor(Math.log10(raw))); for (const m of [1, 2, 5, 10]) if (m * p >= raw) return m * p; return 10 * p; }
  function sample(e, n = 32) {
    if (e.typ === 'L') return [e.p, e.q];
    const a = e.typ === 'C' ? 0 : e.a, s = e.typ === 'C' ? TWO_PI : e.s, out = [];
    for (let i = 0; i <= n; i++) out.push([e.c[0] + e.r * Math.cos(a + s * i / n), e.c[1] + e.r * Math.sin(a + s * i / n)]);
    return out;
  }

  // ---------- Eingabe ----------
  const KEYS = ['x1', 'y1', 'r1', 'x2', 'y2', 'r2'];
  function parseField(k, allowEmpty) {
    const el = $('#' + k), s = el.value.trim().replace(',', '.');
    if (s === '' && allowEmpty) { el.classList.remove('bad'); return null; }
    const v = Number(s);
    if (s === '' || !isFinite(v)) { el.classList.add('bad'); throw new Error('bad'); }
    el.classList.remove('bad'); return v;
  }
  function buildModes() {
    const box = $('#modes'); box.innerHTML = '';
    for (const [key, txt] of K.MODES) {
      const l = document.createElement('label');
      l.innerHTML = '<input type="radio" name="mode"><span></span>';
      l.querySelector('span').textContent = txt;
      const r = l.querySelector('input'); r.value = key; r.checked = S.mode === key;
      r.onchange = () => { S.mode = key; syncModes(); recalc(); };
      box.appendChild(l);
    }
    syncModes();
  }
  function syncModes() { for (const l of $('#modes').children) l.classList.toggle('on', l.querySelector('input').checked); }

  let recalcT = null;
  function schedule() { clearTimeout(recalcT); recalcT = setTimeout(recalc, 120); }

  function recalc() {
    clearTimeout(recalcT);
    resultTaken = false; ixCache = null;
    document.querySelectorAll('.rl').forEach((l) => { l.textContent = S.useDia ? 'Ø' : 'R'; });
    const radiusMode = S.mode === 'konkav' || S.mode === 'konvex';
    $('#R').disabled = !radiusMode;
    const f = S.useDia ? 0.5 : 1;
    let bad = false; const v = {};
    for (const k of KEYS) { try { v[k] = parseField(k); } catch (_) { bad = true; } }
    let R = null;
    if (radiusMode) { try { R = parseField('R', true); } catch (_) { bad = true; } } else $('#R').classList.remove('bad');
    if (bad) {
      result = { ok: false, msg: 'Ungültige Eingabe (rot markiert).', info: [], elements: [], helpers: [], warn: '' };
      circles = null;
    } else {
      const c1 = [v.x1, v.y1, v.r1 * f], c2 = [v.x2, v.y2, v.r2 * f];
      circles = [c1, c2];
      result = K.compute(c1, c2, S.mode, R, S.closed);
    }
    sel = null;
    fillInfo(); fillTable(); updateCalcBtn();
    if (S.autoFit || !fitted) fit(); else redraw();
    save();
  }

  function fillInfo() {
    const box = $('#info'); box.innerHTML = '';
    const add = (t, cls) => { const s = document.createElement('span'); if (cls) s.className = cls; s.textContent = t; box.appendChild(s); };
    if (circles) circles.forEach((c, i) => { add('K' + (i + 1) + ': ', 'k'); add('M=(' + f3(c[0]) + ', ' + f3(c[1]) + ')  R=' + f3(c[2]) + '\n'); });
    for (const [k, v] of result.info) { add(k + ': ', 'k'); add(v + '\n'); }
    if (result.warn) add(result.warn + '\n', 'warn');
    if (!result.ok) add(result.msg + '\n', 'err');
  }
  function tableRows() {
    return result.elements.map((e, i) => e.typ === 'L'
      ? [String(i + 1), 'Linie', e.name, f3(e.p[0]), f3(e.p[1]), f3(e.q[0]), f3(e.q[1]), '', '', '', K.gcode(e), '', f3(K.length(e))]
      : [String(i + 1), 'Bogen', e.name, f3(e.p[0]), f3(e.p[1]), f3(e.q[0]), f3(e.q[1]), f3(e.c[0]), f3(e.c[1]), f3(e.r), K.gcode(e), f3(K.deg(e.s)), f3(K.length(e))]);
  }
  const HEADS = ['Nr', 'Element', 'Bezeichnung', 'Start X', 'Start Y', 'Ende X', 'Ende Y', 'Mitte X', 'Mitte Y', 'R', 'G', 'Winkel°', 'Länge'];
  function fillTable() {
    const t = $('#tab'); t.innerHTML = '';
    const hr = t.insertRow();
    HEADS.forEach((h, i) => { const th = document.createElement('th'); th.textContent = h; if (i === 1 || i === 2 || i === 10) th.className = 'l'; hr.appendChild(th); });
    if (!result.ok) { const r = t.insertRow(), c = r.insertCell(); c.colSpan = HEADS.length; c.className = 'l empty'; c.textContent = 'Kein gültiges Ergebnis.'; return; }
    tableRows().forEach((row, i) => {
      const tr = t.insertRow(); if (i === sel) tr.className = 'sel';
      row.forEach((v, j) => { const td = tr.insertCell(); td.textContent = v; if (j === 1 || j === 2 || j === 10) td.className = 'l'; });
      tr.onclick = () => { sel = sel === i ? null : i; fillTable(); redraw(); };
    });
  }

  // ---------- Ansicht ----------
  const w2s = (x, y) => [view.ox + x * view.sc, view.oy - y * view.sc];
  const s2w = (sx, sy) => [(sx - view.ox) / view.sc, (view.oy - sy) / view.sc];
  const calcOn = () => S.showCalc && !resultTaken;
  const calcVisible = () => !!(result && result.ok && calcOn());
  const calcElements = () => calcVisible() ? result.elements.slice() : [];

  function bounds() {
    const xs = [], ys = [];
    if (circles && calcOn()) for (const [x, y, r] of circles) { xs.push(x - r, x + r); ys.push(y - r, y + r); }
    for (const d of measures) { const g = dimGeom(d); for (const p of [d.p1, d.p2, g.a1, g.a2]) { xs.push(p[0]); ys.push(p[1]); } }
    for (const e of calcElements().concat(drawing)) {
      if (e.typ === 'C') { xs.push(e.c[0] - e.r, e.c[0] + e.r); ys.push(e.c[1] - e.r, e.c[1] + e.r); continue; }
      for (const p of sample(e)) { xs.push(p[0]); ys.push(p[1]); }
    }
    if (!xs.length) return [-100, -100, 100, 100];
    return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  }
  function fit() {
    const [x0, y0, x1, y1] = bounds();
    const bw = Math.max(x1 - x0, 1e-6), bh = Math.max(y1 - y0, 1e-6);
    const pad = Math.min(56, W * 0.12);
    view.sc = Math.min((W - pad * 2 - 30) / bw, (H - pad * 2) / bh);
    if (!(view.sc > 0)) view.sc = 1;
    view.ox = W / 2 - 15 - (x0 + x1) / 2 * view.sc;
    view.oy = H / 2 + (y0 + y1) / 2 * view.sc;
    fitted = W > 60;
    redraw();
  }
  function zoomAt(sx, sy, f) {
    const [wx, wy] = s2w(sx, sy);
    view.sc = Math.max(1e-6, Math.min(1e7, view.sc * f));
    view.ox = sx - wx * view.sc; view.oy = sy + wy * view.sc;
  }

  // ---------- Fangpunkte ----------
  function resultPoints() {
    const pts = [];
    if (calcVisible()) for (const e of result.elements) for (const p of [e.p, e.q])
      if (!pts.some((o) => hyp(p[0] - o[0], p[1] - o[1]) < 1e-6)) pts.push(p);
    return pts;
  }
  function interPoints() {
    if (ixCache === null) {
      const els = drawing.concat(calcElements()), pts = [];
      if (els.length <= 400) for (let i = 0; i < els.length; i++) for (let j = i + 1; j < els.length; j++)
        for (const p of K.intersections(els[i], els[j])) if (!pts.some((o) => K.close(p, o, 1e-6))) pts.push(p);
      ixCache = pts;
    }
    return ixCache;
  }
  function snapPoints() {
    const sp = [];
    if (circles && calcOn()) circles.forEach(([x, y, rr], i) => {
      sp.push(['M' + (i + 1), x, y, 'M']);
      for (const [nm, qx, qy] of [['0°', x + rr, y], ['90°', x, y + rr], ['180°', x - rr, y], ['270°', x, y - rr]]) sp.push(['K' + (i + 1) + ' Quadrant ' + nm, qx, qy, 'Q']);
    });
    resultPoints().forEach((p, i) => sp.push(['P' + (i + 1), p[0], p[1], 'P']));
    if (calcVisible()) {
      result.helpers.forEach(([M], i) => sp.push(['MR' + (i + 1) + ' (Mitte R)', M[0], M[1], 'H']));
      result.elements.forEach((e, i) => {
        if (e.typ === 'A') { const am = e.a + e.s / 2; sp.push(['Bogenmitte ' + (i + 1), e.c[0] + e.r * Math.cos(am), e.c[1] + e.r * Math.sin(am), 'B']); }
        else sp.push(['Linienmitte ' + (i + 1), (e.p[0] + e.q[0]) / 2, (e.p[1] + e.q[1]) / 2, 'B']);
      });
    }
    for (const e of drawing) {
      if (e.typ === 'C') {
        const c = e.c, rr = e.r; sp.push(['Kreismitte', c[0], c[1], 'M']);
        for (const [nm, qx, qy] of [['0°', c[0] + rr, c[1]], ['90°', c[0], c[1] + rr], ['180°', c[0] - rr, c[1]], ['270°', c[0], c[1] - rr]]) sp.push(['Quadrant ' + nm, qx, qy, 'Q']);
        continue;
      }
      sp.push(['Endpunkt', e.p[0], e.p[1], 'P'], ['Endpunkt', e.q[0], e.q[1], 'P']);
      const m = K.elPoint(e, 0.5); sp.push(['Mitte ' + (e.typ === 'L' ? 'Linie' : 'Bogen'), m[0], m[1], 'B']);
      if (e.typ === 'A') sp.push(['Bogenmittelpunkt', e.c[0], e.c[1], 'H']);
    }
    for (const p of interPoints()) sp.push(['Schnittpunkt', p[0], p[1], 'S']);
    return sp;
  }
  function findSnap(sx, sy, radius = 26) {
    let best = null, bd = radius;
    const prio = { P: 0, M: 0, S: 0.5, H: 1, Q: 2, B: 3 };
    for (const pt of snapPoints()) {
      const [px, py] = w2s(pt[1], pt[2]);
      const dd = hyp(px - sx, py - sy) + prio[pt[3]] * 1.5;
      if (dd < bd) { best = pt; bd = dd; }
    }
    return best;
  }
  function radiiAt(x, y) {
    const circ = [];
    if (circles && calcOn()) for (const c of circles) circ.push([[c[0], c[1]], c[2]]);
    for (const e of calcElements().concat(drawing)) if (e.typ === 'A' || e.typ === 'C') circ.push([e.c, e.r]);
    const out = [];
    for (const [c, r] of circ) {
      const d = hyp(x - c[0], y - c[1]);
      if ((d < 1e-6 || Math.abs(d - r) < 1e-6 * Math.max(1, r)) && !out.some((o) => Math.abs(r - o) < 1e-6)) out.push(r);
    }
    return out.sort((a, b) => a - b);
  }
  const radiiText = (radii, sep = '\n') => radii.map((r) => 'R ' + f3(r) + '  Ø ' + f3(2 * r)).join(sep);
  function labelText(name, x, y) { const rt = radiiText(radiiAt(x, y)); return name + '\nX ' + f3(x) + '\nY ' + f3(y) + (rt ? '\n' + rt : ''); }
  function pickText(i, p) { const rt = radiiText(p.radii || [], '\n   '); return (i + 1) + ': X ' + f3(p.x) + '  Y ' + f3(p.y) + (rt ? '\n   ' + rt : ''); }
  function labelPointsFree() {
    const pts = [];
    for (const pt of snapPoints()) {
      if (!'MPH'.includes(pt[3])) continue;
      if (pts.some((o) => K.close([pt[1], pt[2]], [o[1], o[2]], 1e-6))) continue;
      pts.push(pt);
    }
    return pts.filter((pt) => !picks.some((p) => K.close([pt[1], pt[2]], [p.x, p.y], 1e-6)));
  }

  // ---------- Maße ----------
  function dimMake(kind, p1, p2, cur) {
    const dx = p2[0] - p1[0], dy = p2[1] - p1[1];
    let typ, off;
    if (kind === 'g') {
      if (Math.abs(dx) < 1e-9) typ = 'v';
      else if (Math.abs(dy) < 1e-9) typ = 'h';
      else {
        const inX = Math.min(p1[0], p2[0]) <= cur[0] && cur[0] <= Math.max(p1[0], p2[0]);
        const inY = Math.min(p1[1], p2[1]) <= cur[1] && cur[1] <= Math.max(p1[1], p2[1]);
        typ = inX && !inY ? 'h' : (inY && !inX ? 'v' : (Math.abs(dx) >= Math.abs(dy) ? 'h' : 'v'));
      }
      off = typ === 'h' ? cur[1] : cur[0];
    } else {
      typ = 'a';
      const L = hyp(dx, dy), nx = -dy / L, ny = dx / L;
      off = (cur[0] - p1[0]) * nx + (cur[1] - p1[1]) * ny;
    }
    return { typ, p1, p2, off };
  }
  function dimGeom(d) {
    const { p1, p2, off } = d, dx = p2[0] - p1[0], dy = p2[1] - p1[1];
    let a1, a2, val, text;
    if (d.typ === 'h') { a1 = [p1[0], off]; a2 = [p2[0], off]; val = Math.abs(dx); text = 'ΔX ' + f3(val); }
    else if (d.typ === 'v') { a1 = [off, p1[1]]; a2 = [off, p2[1]]; val = Math.abs(dy); text = 'ΔY ' + f3(val); }
    else {
      const L = hyp(dx, dy), nx = -dy / L, ny = dx / L;
      a1 = [p1[0] + nx * off, p1[1] + ny * off]; a2 = [p2[0] + nx * off, p2[1] + ny * off]; val = L;
      let ang = K.deg(Math.atan2(dy, dx)); if (ang > 90) ang -= 180; else if (ang <= -90) ang += 180;
      text = 'L ' + f3(val) + '   ∠ ' + ang.toFixed(2) + '°\nΔX ' + f3(Math.abs(dx)) + '   ΔY ' + f3(Math.abs(dy));
    }
    return { a1, a2, val, text, mid: [(a1[0] + a2[0]) / 2, (a1[1] + a2[1]) / 2] };
  }
  function dimDesc(i, d) {
    const g = dimGeom(d), art = { h: 'gerade waagrecht', v: 'gerade senkrecht', a: 'schräg' }[d.typ];
    return i + ': ' + art + '  von X ' + f3(d.p1[0]) + ' Y ' + f3(d.p1[1]) + '  bis X ' + f3(d.p2[0]) + ' Y ' + f3(d.p2[1]) + '  →  ' + g.text.replace('\n', '   ');
  }
  function dimHit(sx, sy, radius = 16) {
    let best = null, bd = radius;
    measures.forEach((d, i) => {
      const g = dimGeom(d), s1 = w2s(...g.a1), s2 = w2s(...g.a2);
      let dist = K.elDist(K.mkLine(s1, s2), [sx, sy]);
      const sm = w2s(...g.mid);
      if (Math.abs(sx - sm[0]) < 70 && sy - sm[1] > -44 && sy - sm[1] < 4) dist = Math.min(dist, 3);
      if (dist < bd) { best = i; bd = dist; }
    });
    return best;
  }

  // ---------- Zeichnen (Bildschirm, Screenshot und Druck) ----------
  /** o: {ctx, W, H, sc, ox, oy, k, grid, live} */
  function render(o) {
    const { ctx, k } = o;
    const T = (x, y) => [o.ox + x * o.sc, o.oy - y * o.sc];
    const lw = (w) => Math.max(1, w * k);
    ctx.save();
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, o.W, o.H);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';

    const stroke = (col, w, dash) => { ctx.strokeStyle = col; ctx.lineWidth = lw(w); ctx.setLineDash(dash ? dash.map((v) => v * k) : []); ctx.stroke(); };
    function pathEl(e) {
      ctx.beginPath();
      if (e.typ === 'L') { const a = T(...e.p), b = T(...e.q); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); return; }
      const rr = e.r * o.sc, [sx, sy] = T(...e.c);
      const a = e.typ === 'C' ? 0 : e.a, s = e.typ === 'C' ? TWO_PI : e.s;
      if (rr > 2e5) { const n = 200; for (let i = 0; i <= n; i++) { const p = T(e.c[0] + e.r * Math.cos(a + s * i / n), e.c[1] + e.r * Math.sin(a + s * i / n)); i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]); } return; }
      if (Math.abs(s) >= TWO_PI - 1e-9) { ctx.arc(sx, sy, rr, 0, TWO_PI); return; }
      ctx.arc(sx, sy, rr, -a, -(a + s), s > 0);
    }
    const drawEl = (e, col, w, dash) => { pathEl(e); stroke(col, w, dash); };
    const cross = (x, y, col) => { const [sx, sy] = T(x, y); ctx.beginPath(); ctx.moveTo(sx - 6 * k, sy); ctx.lineTo(sx + 6 * k, sy); ctx.moveTo(sx, sy - 6 * k); ctx.lineTo(sx, sy + 6 * k); stroke(col, 1); };
    const text = (s, x, y, col, size, align = 'left', base = 'alphabetic', font = SANS, weight = '600') => {
      ctx.font = weight + ' ' + size * k + 'px ' + font; ctx.fillStyle = col; ctx.textAlign = align; ctx.textBaseline = base; ctx.fillText(s, x, y);
    };
    /** Schild mit Rahmen; anchor: sw | nw | s */
    function label(x, y, txt, col, anchor) {
      const lines = txt.split('\n'), fs = 11 * k, lh = fs * 1.25, pad = 4 * k;
      ctx.font = '600 ' + fs + 'px ' + MONO;
      const w = Math.max(...lines.map((l) => ctx.measureText(l).width)), h = lines.length * lh;
      let bx = anchor === 's' ? x - w / 2 : x, by = anchor === 'nw' ? y : y - h;
      bx = Math.min(Math.max(bx, pad + 2), o.W - w - pad - 2); by = Math.min(Math.max(by, pad + 2), o.H - h - pad - 2);
      ctx.setLineDash([]); ctx.fillStyle = 'rgba(255,255,255,.95)'; ctx.strokeStyle = col; ctx.lineWidth = Math.max(1, k);
      ctx.fillRect(bx - pad, by - pad, w + 2 * pad, h + 2 * pad); ctx.strokeRect(bx - pad, by - pad, w + 2 * pad, h + 2 * pad);
      ctx.fillStyle = col; ctx.textAlign = 'left'; ctx.textBaseline = 'top';
      lines.forEach((l, i) => ctx.fillText(l, bx, by + i * lh + fs * 0.1));
    }
    function arrowHead(tip, from, col, len = 11, wid = 4) {
      const ux0 = tip[0] - from[0], uy0 = tip[1] - from[1], L = hyp(ux0, uy0); if (L < 0.5) return;
      const ux = ux0 / L, uy = uy0 / L, bx = tip[0] - ux * len * k, by = tip[1] - uy * len * k;
      ctx.beginPath(); ctx.moveTo(tip[0], tip[1]); ctx.lineTo(bx - uy * wid * k, by + ux * wid * k); ctx.lineTo(bx + uy * wid * k, by - ux * wid * k); ctx.closePath();
      ctx.fillStyle = col; ctx.fill();
    }
    function drawDim(d, col, dash) {
      const g = dimGeom(d);
      for (const [p, a] of [[d.p1, g.a1], [d.p2, g.a2]]) {
        const sp = T(...p), sa = T(...a), vx = sa[0] - sp[0], vy = sa[1] - sp[1], ln = hyp(vx, vy);
        if (ln > 1) { ctx.beginPath(); ctx.moveTo(sp[0] + vx / ln * 3 * k, sp[1] + vy / ln * 3 * k); ctx.lineTo(sa[0] + vx / ln * 5 * k, sa[1] + vy / ln * 5 * k); stroke(col, 1, dash); }
      }
      const s1 = T(...g.a1), s2 = T(...g.a2);
      ctx.beginPath(); ctx.moveTo(s1[0], s1[1]); ctx.lineTo(s2[0], s2[1]); stroke(col, 1.5, dash);
      if (hyp(s2[0] - s1[0], s2[1] - s1[1]) > 1) { arrowHead(s1, s2, col); arrowHead(s2, s1, col); }
      const sm = T(...g.mid); label(sm[0], sm[1] - 7 * k, g.text, col, 's');
    }

    // Raster
    if (o.grid) {
      const step = niceStep(60 * k / o.sc);
      const wx0 = -o.ox / o.sc, wx1 = (o.W - o.ox) / o.sc, wy0 = (o.oy - o.H) / o.sc, wy1 = o.oy / o.sc;
      ctx.lineWidth = 1; ctx.setLineDash([]);
      for (let gx = Math.floor(wx0 / step) * step; gx <= wx1; gx += step) {
        const px = Math.round(T(gx, 0)[0]) + 0.5; ctx.beginPath(); ctx.moveTo(px, 0); ctx.lineTo(px, o.H);
        ctx.strokeStyle = Math.abs(gx) < step / 2 ? C.axis : C.grid; ctx.stroke();
      }
      for (let gy = Math.floor(wy0 / step) * step; gy <= wy1; gy += step) {
        const py = Math.round(T(0, gy)[1]) + 0.5; ctx.beginPath(); ctx.moveTo(0, py); ctx.lineTo(o.W, py);
        ctx.strokeStyle = Math.abs(gy) < step / 2 ? C.axis : C.grid; ctx.stroke();
      }
      text('Raster ' + (+step.toPrecision(6)), o.W - 8 * k, o.H - 8 * k, '#8a94a3', 10, 'right', 'bottom', SANS, '400');
    }
    // Zeichnung
    for (const e of drawing) { const kont = e.layer === 'KONTUR'; drawEl(e, kont ? C.result : C.draw, kont ? 2.2 : 1.6); }
    const vis = calcVisible();
    if (vis && S.showHelpers) for (const [M, R] of result.helpers) { if (R * o.sc < 1e6) { drawEl(K.mkCircle(M, R), C.helper, 1, [4, 4]); cross(M[0], M[1], C.helper); } }
    if (circles && calcOn()) circles.forEach(([x, y, rr], i) => {
      drawEl(K.mkCircle([x, y], rr), C.circle, 1.6); cross(x, y, C.circle);
      const [sx, sy] = T(x, y); text('M' + (i + 1), sx + 6 * k, sy - 6 * k, C.circle, 12, 'left', 'alphabetic', SANS, '700');
    });
    if (vis) {
      result.elements.forEach((e, i) => drawEl(e, o.live && i === sel ? C.sel : C.result, o.live && i === sel ? 4.5 : 2.6));
      const e0 = result.elements[0];
      if (e0) {
        const pts = sample(e0, 16), a = T(...pts[pts.length / 2 - 1 | 0]), b = T(...pts[pts.length / 2 | 0]);
        if (hyp(b[0] - a[0], b[1] - a[1]) > 0.5) arrowHead(b, a, C.result, 13, 5.5);
      }
      if (S.showHelpers) result.helpers.forEach(([M], i) => { const [hx, hy] = T(...M); text('MR' + (i + 1), hx + 6 * k, hy - 6 * k, C.helper, 10.5); });
      resultPoints().forEach((p, i) => {
        const [sx, sy] = T(...p);
        ctx.beginPath(); ctx.arc(sx, sy, 3.8 * k, 0, TWO_PI); ctx.fillStyle = '#fff'; ctx.fill(); stroke('#333', 1);
        text('P' + (i + 1), sx + 6 * k, sy + 4 * k, '#333', 11, 'left', 'top');
      });
    } else if (result && calcOn() && o.live) {
      const lines = result.msg.split('\n');
      lines.forEach((l, i) => text(l, o.W / 2, 22 + i * 17, '#c53030', 12.5, 'center', 'middle', SANS, '700'));
    }
    if (S.showAll) for (const pt of labelPointsFree()) {
      const [px, py] = T(pt[1], pt[2]);
      ctx.beginPath(); ctx.arc(px, py, 3 * k, 0, TWO_PI); ctx.fillStyle = C.all; ctx.fill();
      label(px + 8 * k, py - 8 * k, labelText(pt[0], pt[1], pt[2]), C.all, 'sw');
    }
    for (const d of measures) drawDim(d, C.dim);
    picks.forEach((p, i) => {
      const [sx, sy] = T(p.x, p.y), big = o.live && pickSel === i, rr = (big ? 7 : 5) * k;
      ctx.beginPath(); ctx.arc(sx, sy, rr, 0, TWO_PI); stroke(C.pick, big ? 3 : 2);
      label(sx + 8 * k, sy + 8 * k, pickText(i, p), C.pick, 'nw');
    });
    if (o.live) {
      // Vorschau Löschen/Stutzen
      if (hover) {
        if (hover.kind === 'dim' && measures[hover.idx]) drawDim(measures[hover.idx], C.del);
        else if (hover.kind === 'del') drawEl(hover.el, C.del, 4.5);
        else if (hover.kind === 'trim') drawEl(hover.removed, C.del, 4.5, [6, 4]);
        else if (hover.kind === 'calc') { const ce = calcElements()[hover.idx]; if (ce) drawEl(ce, '#a0aec0', 4.5, [2, 3]); }
      }
      // Messvorschau
      if ((tool === 'mess_g' || tool === 'mess_s') && mpts.length) {
        for (const p of mpts) { const [sx, sy] = T(...p); ctx.beginPath(); ctx.arc(sx, sy, 4.5, 0, TWO_PI); stroke(C.dim, 2); }
        if (mcur) {
          if (mpts.length === 1) {
            const p1 = mpts[0], a = T(...p1), b = T(...mcur);
            ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); stroke(C.dim, 1, [4, 3]);
            const dx = mcur[0] - p1[0], dy = mcur[1] - p1[1];
            label((a[0] + b[0]) / 2, (a[1] + b[1]) / 2 - 6, 'L ' + f3(hyp(dx, dy)) + '\nΔX ' + f3(Math.abs(dx)) + '  ΔY ' + f3(Math.abs(dy)), C.dim, 's');
          } else if (mpts.length === 2) drawDim(dimMake(tool === 'mess_g' ? 'g' : 's', mpts[0], mpts[1], mcur), C.dim, [4, 3]);
        }
      }
      // Fangpunkt
      if (snap) {
        const [sx, sy] = T(snap[1], snap[2]);
        ctx.setLineDash([]); ctx.strokeStyle = C.snap; ctx.lineWidth = 2; ctx.strokeRect(sx - 7, sy - 7, 14, 14);
        label(sx + 12, sy - 30, labelText(snap[0], snap[1], snap[2]), C.snap, 'sw');
      }
    }
    ctx.restore();
  }

  const cv = $('#cv'), ctx = cv.getContext('2d');
  let rafPending = false;
  function redraw() { if (!rafPending) { rafPending = true; requestAnimationFrame(() => { rafPending = false; paint(); }); } }
  function paint() {
    const dpr = window.devicePixelRatio || 1;
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    render({ ctx, W, H, sc: view.sc, ox: view.ox, oy: view.oy, k: 1, grid: true, live: true });
  }
  function resize() {
    const r = $('#cvwrap').getBoundingClientRect();
    const nw = Math.round(r.width), nh = Math.round(r.height);
    if (nw === W && nh === H) return;
    const cx = W / 2, cy = H / 2; W = nw; H = nh;
    if (!fitted || S.autoFit) fit(); else { view.ox += W / 2 - cx; view.oy += H / 2 - cy; redraw(); }
  }
  new ResizeObserver(resize).observe($('#cvwrap'));

  // ---------- Bearbeiten ----------
  function changed() { ixCache = null; hover = null; redraw(); save(); }
  function pushUndo() {
    undo.push({ drawing: clone(drawing), resultTaken, measures: clone(measures) });
    if (undo.length > 100) undo.shift();
  }
  function doUndo() {
    if (!undo.length) { status('Nichts rückgängig zu machen.'); return; }
    const u = undo.pop(); drawing = u.drawing; resultTaken = u.resultTaken; measures = u.measures;
    changed(); fillMeasures(); updateCalcBtn();
    status('Rückgängig – ' + drawing.length + ' Elemente in der Zeichnung.');
  }
  function hit(sx, sy, radius = 18, includeCalc = true) {
    const wp = s2w(sx, sy); let best = null, bd = radius / view.sc;
    drawing.forEach((e, i) => { const d = K.elDist(e, wp); if (d < bd) { best = ['D', i]; bd = d; } });
    if (includeCalc) calcElements().forEach((e, i) => { const d = K.elDist(e, wp); if (d < bd) { best = ['R', i]; bd = d; } });
    return best;
  }
  function hoverAt(sx, sy) {
    if (tool === 'loeschen') { const di = dimHit(sx, sy); if (di !== null) return { kind: 'dim', idx: di }; }
    const h = hit(sx, sy);
    if (!h) return null;
    if (h[0] === 'R') return { kind: 'calc', idx: h[1] };
    const e = drawing[h[1]];
    if (tool === 'loeschen') return { kind: 'del', idx: h[1], el: e };
    const [removed, keep] = K.trimPlan(e, s2w(sx, sy), drawing.concat(calcElements()));
    return { kind: 'trim', idx: h[1], removed, keep };
  }
  function sameHover(a, b) {
    if (!a || !b || a.kind !== b.kind || a.idx !== b.idx) return false;
    if (a.kind !== 'trim') return true;
    return K.close(a.removed.p || a.removed.c, b.removed.p || b.removed.c, 1e-6) && K.close(a.removed.q || a.removed.c, b.removed.q || b.removed.c, 1e-6);
  }
  function editTap(sx, sy) {
    const hv = hoverAt(sx, sy);
    if (!hv) { hover = null; redraw(); status(TIPS[tool]); return; }
    if (hv.kind === 'calc') { hover = hv; redraw(); status('Das ist die Berechnung – erst „Ergebnis → Zeichnung“, dann löschen/stutzen.'); return; }
    if (!sameHover(hover, hv)) {
      hover = hv; redraw();
      status(hv.kind === 'trim' ? (hv.keep.length ? 'Rot gestrichelt wird weggeschnitten – nochmal antippen zum Stutzen.' : 'Kein Schnittpunkt – nochmal antippen entfernt das ganze Element.')
        : 'Rot = wird gelöscht – nochmal antippen zum Löschen.');
      return;
    }
    pushUndo();
    if (hv.kind === 'dim') { measures.splice(hv.idx, 1); fillMeasures(); status('Maß gelöscht. (↶ = rückgängig)'); }
    else if (hv.kind === 'del') { drawing.splice(hv.idx, 1); status('Element gelöscht. (↶ = rückgängig)'); }
    else { drawing.splice(hv.idx, 1, ...hv.keep); status(hv.keep.length ? 'Gestutzt. (↶ = rückgängig)' : 'Kein Schnittpunkt – ganzes Element entfernt. (↶ = rückgängig)'); }
    changed();
  }
  function setTool(t) {
    tool = t; hover = null; mpts = []; mcur = null; snap = null;
    document.querySelectorAll('#tools button').forEach((b) => b.classList.toggle('on', b.dataset.tool === t));
    status(TIPS[t]); redraw();
  }
  function setCircleFrom(el, n) {
    const r = el.r * (S.useDia ? 2 : 1);
    S.vals['x' + n] = num(el.c[0]); S.vals['y' + n] = num(el.c[1]); S.vals['r' + n] = num(r);
    $('#x' + n).value = S.vals['x' + n]; $('#y' + n).value = S.vals['y' + n]; $('#r' + n).value = S.vals['r' + n];
    S.showCalc = true;
    recalc();
    status('Kreis ' + n + ' übernommen: M=(' + f3(el.c[0]) + ', ' + f3(el.c[1]) + ')  R=' + f3(el.r));
  }
  function takeResult() {
    if (!calcVisible()) { toast('Keine gültige Berechnung zum Übernehmen sichtbar.'); return; }
    pushUndo();
    for (const e of result.elements) drawing.push(Object.assign(clone(e), { layer: 'KONTUR' }));
    if (!result.closed) for (const [x, y, rr] of circles)
      if (!drawing.some((d) => d.typ === 'C' && K.close(d.c, [x, y], 1e-6) && Math.abs(d.r - rr) < 1e-6)) drawing.push(K.mkCircle([x, y], rr, 'KREISE'));
    resultTaken = true; changed(); updateCalcBtn();
    status('Ergebnis in die Zeichnung übernommen – jetzt kann gelöscht/gestutzt werden.');
  }
  function newDrawing() {
    if (drawing.length || measures.length) pushUndo();
    drawing = []; measures = []; dxfName = ''; resultTaken = false; S.showCalc = true;
    $('#dxfname').textContent = ''; changed(); fillMeasures(); updateCalcBtn(); fit();
    status('Neue Zeichnung.');
  }
  function updateCalcBtn() {
    const b = $('#btn-calc'); b.textContent = (S.showCalc ? '👁 ' : '🚫 ') + 'Berechnung';
    b.style.color = S.showCalc ? '' : '#999';
  }

  // ---------- Gefangene Punkte ----------
  function addPick(pt) {
    const [n, x, y] = pt, last = picks[picks.length - 1];
    if (last && last.name === n && Math.abs(last.x - x) < 1e-9 && Math.abs(last.y - y) < 1e-9) return;
    picks.push({ name: n, x, y, radii: radiiAt(x, y) });
    pickSel = null;
    if (S.copyOnPick) copyText(f3(x) + '\t' + f3(y));
    fillPicks(); redraw(); save();
  }
  function fillPicks() {
    const t = $('#ptab'); t.innerHTML = '';
    const hr = t.insertRow();
    ['Nr', 'Punkt', 'X', 'Y', 'R', 'Ø'].forEach((h, i) => { const th = document.createElement('th'); th.textContent = h; if (i === 1) th.className = 'l'; hr.appendChild(th); });
    if (!picks.length) { const r = t.insertRow(), c = r.insertCell(); c.colSpan = 6; c.className = 'l empty'; c.textContent = 'Noch keine Punkte – in der Grafik antippen.'; }
    picks.forEach((p, i) => {
      const tr = t.insertRow(); if (i === pickSel) tr.className = 'sel';
      const rd = p.radii || [];
      [String(i + 1), p.name, f3(p.x), f3(p.y), rd.map(f3).join(' / '), rd.map((r) => f3(2 * r)).join(' / ')].forEach((v, j) => {
        const td = tr.insertCell(); td.textContent = v; if (j === 1) td.className = 'l';
      });
      tr.onclick = () => { pickSel = pickSel === i ? null : i; fillPicks(); redraw(); };
    });
    const pi = $('#pinfo');
    if (picks.length >= 2) {
      const a = picks[picks.length - 2], b = picks[picks.length - 1], dx = b.x - a.x, dy = b.y - a.y;
      pi.textContent = (picks.length - 1) + ' → ' + picks.length + ':  ΔX ' + f3(dx) + '  ΔY ' + f3(dy) + '\nAbstand ' + f3(hyp(dx, dy)) + '  Winkel ' + f3(K.deg(Math.atan2(dy, dx))) + '°';
    } else pi.textContent = picks.length ? 'Zweiten Punkt antippen für Abstand / ΔX / ΔY / Winkel.' : 'Punkt antippen – Abstand zum vorherigen Punkt erscheint hier.';
  }
  function picksText() {
    return ['Nr\tPunkt\tX\tY\tR\tØ'].concat(picks.map((p, i) => {
      const rd = p.radii || [];
      return (i + 1) + '\t' + p.name + '\t' + f3(p.x) + '\t' + f3(p.y) + '\t' + rd.map(f3).join(' / ') + '\t' + rd.map((r) => f3(2 * r)).join(' / ');
    })).join('\n');
  }
  function fillMeasures() {
    const box = $('#mlist');
    box.textContent = measures.length ? measures.map((d, i) => dimDesc(i + 1, d)).join('\n') : 'Keine Maße. Werkzeug „Messen gerade“ oder „Messen schräg“ wählen.';
    box.style.whiteSpace = 'pre-wrap'; box.style.fontFamily = measures.length ? MONO : ''; box.style.fontSize = measures.length ? '12px' : '';
  }

  // ---------- Messen ----------
  function measureMove(sx, sy) {
    const wp = s2w(sx, sy);
    if (mpts.length < 2) { snap = findSnap(sx, sy); mcur = snap ? [snap[1], snap[2]] : wp; }
    else { snap = null; mcur = wp; }
    const art = tool === 'mess_g' ? 'gerade' : 'schräg';
    const step = ['1. Punkt', '2. Punkt', 'Maßlinie platzieren'][mpts.length];
    status('Messen ' + art + ': ' + step + ' · ' + (snap && mpts.length < 2 ? 'Fang: ' + snap[0] + ' · ' : '') + 'X ' + f3(mcur[0]) + '  Y ' + f3(mcur[1]));
    redraw();
  }
  function measureRelease(sx, sy) {
    const wp = s2w(sx, sy);
    if (mpts.length < 2) {
      const sp = findSnap(sx, sy), p = sp ? [sp[1], sp[2]] : wp;
      snap = null;
      if (mpts.length && K.close(p, mpts[0], 1e-9)) { status('Gleicher Punkt – bitte einen anderen zweiten Punkt wählen.'); redraw(); return; }
      mpts.push(p); mcur = p;
      status(mpts.length === 1 ? '1. Punkt gesetzt (X ' + f3(p[0]) + '  Y ' + f3(p[1]) + ') – jetzt 2. Punkt.' : '2. Punkt gesetzt – jetzt Finger ziehen, um die Maßlinie zu platzieren.');
      redraw(); return;
    }
    const d = dimMake(tool === 'mess_g' ? 'g' : 's', mpts[0], mpts[1], wp);
    pushUndo(); measures.push(d); mpts = []; mcur = null;
    const g = dimGeom(d);
    if (S.copyOnPick) copyText(f3(g.val));
    fillMeasures(); redraw(); save();
    status('Gemessen: ' + g.text.replace('\n', '   ') + (S.copyOnPick ? '   (Wert kopiert)' : ''));
  }

  // ---------- Kontextmenü ----------
  function sheet(title, acts) {
    $('#ctx-title').textContent = title;
    const box = $('#ctx-acts'); box.innerHTML = '';
    for (const [txt, fn, cls] of acts.concat([['Abbrechen', null, 'ghost']])) {
      const b = document.createElement('button'); b.type = 'button'; b.textContent = txt; if (cls) b.className = cls;
      b.onclick = () => { $('#ctx').classList.add('hide'); if (fn) fn(); };
      box.appendChild(b);
    }
    $('#ctx').classList.remove('hide');
  }
  $('#ctx').addEventListener('click', (e) => { if (e.target.id === 'ctx') $('#ctx').classList.add('hide'); });
  function contextAt(sx, sy) {
    if (navigator.vibrate) try { navigator.vibrate(15); } catch (_) { /* egal */ }
    const acts = [];
    const h = hit(sx, sy, 18, false), wp = s2w(sx, sy);
    let title = 'Grafik';
    if (h) {
      const el = drawing[h[1]];
      title = { L: 'Linie', A: 'Bogen', C: 'Kreis' }[el.typ] + (el.r ? '  R ' + f3(el.r) + '  Ø ' + f3(2 * el.r) : '') + (el.layer && el.layer !== '0' ? '  · Layer ' + el.layer : '');
      if (el.typ === 'C' || el.typ === 'A') {
        acts.push(['Als Kreis 1 übernehmen', () => setCircleFrom(el, 1)]);
        acts.push(['Als Kreis 2 übernehmen', () => setCircleFrom(el, 2)]);
      }
      acts.push(['Element löschen', () => { pushUndo(); drawing.splice(h[1], 1); changed(); }, 'ghost']);
      acts.push(['Hier stutzen', () => { pushUndo(); const [, keep] = K.trimPlan(drawing[h[1]], wp, drawing.concat(calcElements())); drawing.splice(h[1], 1, ...keep); changed(); }, 'ghost']);
    } else if (hit(sx, sy, 18, true)) title = 'Berechnung (erst „Ergebnis → Zeichnung“ zum Bearbeiten)';
    const di = dimHit(sx, sy);
    if (di !== null) acts.push(['Dieses Maß löschen', () => { pushUndo(); measures.splice(di, 1); fillMeasures(); changed(); }, 'ghost']);
    if (measures.length) acts.push(['Alle Maße löschen', clearMeasures, 'ghost']);
    acts.push(['Messen gerade', () => setTool('mess_g'), 'ghost'], ['Messen schräg', () => setTool('mess_s'), 'ghost'], ['Einpassen', fit, 'ghost'], ['↶ Rückgängig', doUndo, 'ghost']);
    sheet(title, acts);
  }
  function clearMeasures() {
    if (!measures.length) return;
    pushUndo(); measures = []; fillMeasures(); redraw(); save();
    status('Alle Maße gelöscht. (↶ = rückgängig)');
  }

  // ---------- Touch / Zeiger ----------
  const ptrs = new Map();
  let g = null, lpT = null;
  const measuring = () => tool === 'mess_g' || tool === 'mess_s';
  function local(e) { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
  function twoInfo() {
    const [a, b] = [...ptrs.values()];
    return { d: hyp(b[0] - a[0], b[1] - a[1]), m: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] };
  }
  cv.addEventListener('pointerdown', (e) => {
    cv.setPointerCapture(e.pointerId);
    const p = local(e); ptrs.set(e.pointerId, p);
    clearTimeout(lpT);
    if (ptrs.size === 1) {
      if (measuring() && e.pointerType !== 'mouse') { g = { type: 'aim' }; measureMove(p[0], p[1]); return; }
      g = { type: 'tap', start: p, last: p };
      lpT = setTimeout(() => { if (g && g.type === 'tap') { g = { type: 'done' }; contextAt(p[0], p[1]); } }, 550);
    } else if (ptrs.size === 2) {
      if (g && g.type === 'aim') { mcur = null; snap = null; }
      const t = twoInfo(); g = { type: 'pinch', d: t.d, m: t.m };
      redraw();
    }
  });
  cv.addEventListener('pointermove', (e) => {
    const p = local(e);
    if (!ptrs.has(e.pointerId)) {
      if (e.pointerType === 'mouse' && measuring()) measureMove(p[0], p[1]);
      return;
    }
    ptrs.set(e.pointerId, p);
    if (!g) return;
    if (g.type === 'aim') { measureMove(p[0], p[1]); return; }
    if (g.type === 'tap') {
      if (hyp(p[0] - g.start[0], p[1] - g.start[1]) < 9) return;
      clearTimeout(lpT); g = { type: 'pan', last: g.last };
    }
    if (g.type === 'pan') { view.ox += p[0] - g.last[0]; view.oy += p[1] - g.last[1]; g.last = p; redraw(); return; }
    if (g.type === 'pinch' && ptrs.size >= 2) {
      const t = twoInfo();
      if (g.d > 0 && t.d > 0) zoomAt(g.m[0], g.m[1], t.d / g.d);
      view.ox += t.m[0] - g.m[0]; view.oy += t.m[1] - g.m[1];
      g.d = t.d; g.m = t.m; redraw();
    }
  });
  function endPointer(e, cancel) {
    if (!ptrs.has(e.pointerId)) return;
    const p = local(e); ptrs.delete(e.pointerId); clearTimeout(lpT);
    if (!g) return;
    if (g.type === 'pinch') {
      if (ptrs.size === 1) g = { type: 'pan', last: [...ptrs.values()][0] }; else if (!ptrs.size) g = null;
      return;
    }
    if (ptrs.size) return;
    const was = g; g = null;
    if (cancel) { if (was.type === 'aim') { snap = null; mcur = mpts.length ? mcur : null; redraw(); } return; }
    if (was.type === 'aim') { measureRelease(p[0], p[1]); return; }
    if (was.type !== 'tap') return;
    if (measuring()) { measureRelease(p[0], p[1]); return; }
    if (tool === 'fang') {
      const sp = findSnap(p[0], p[1]);
      snap = sp;
      if (sp) {
        addPick(sp);
        const rt = radiiText(radiiAt(sp[1], sp[2]), '   ');
        status('Fang: ' + sp[0] + '   X ' + f3(sp[1]) + '   Y ' + f3(sp[2]) + (rt ? '   ' + rt : '') + (S.copyOnPick ? '   (kopiert)' : ''));
        setTimeout(() => { if (snap === sp) { snap = null; redraw(); } }, 1600);
      } else {
        const w = s2w(p[0], p[1]);
        status('Kein Fangpunkt in der Nähe.   X ' + f3(w[0]) + '   Y ' + f3(w[1]));
        redraw();
      }
      return;
    }
    editTap(p[0], p[1]);
  }
  cv.addEventListener('pointerup', (e) => endPointer(e, false));
  cv.addEventListener('pointercancel', (e) => endPointer(e, true));
  cv.addEventListener('contextmenu', (e) => { e.preventDefault(); const p = local(e); g = { type: 'done' }; clearTimeout(lpT); contextAt(p[0], p[1]); });
  cv.addEventListener('wheel', (e) => { e.preventDefault(); const p = local(e); zoomAt(p[0], p[1], e.deltaY < 0 ? 1.2 : 1 / 1.2); redraw(); }, { passive: false });
  cv.addEventListener('dblclick', (e) => { if (e.pointerType === 'mouse' || !('ontouchstart' in window)) fit(); });
  // iOS-Gesten (Seitenzoom) in der Grafik abfangen
  ['gesturestart', 'gesturechange'].forEach((n) => cv.addEventListener(n, (e) => e.preventDefault()));

  // ---------- Ausgabe ----------
  function stamp() { const d = new Date(), z = (n) => String(n).padStart(2, '0'); return z(d.getDate()) + '.' + z(d.getMonth() + 1) + '.' + d.getFullYear() + ' ' + z(d.getHours()) + ':' + z(d.getMinutes()); }
  function baseName() { return (S.fname || APP).trim().replace(/[\\/:*?"<>|]+/g, '_').replace(/\.(dxf|pdf|png)$/i, '') || APP; }
  async function deliver(blob, filename, mime) {
    const file = new File([blob], filename, { type: mime });
    if (navigator.canShare && navigator.share) {
      try { if (navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: filename }); return true; } }
      catch (err) { if (err && err.name === 'AbortError') return false; }
    }
    const url = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
    return true;
  }
  function saveDxf() {
    const els = drawing.map(clone);
    if (calcVisible()) for (const e of result.elements) els.push(Object.assign(clone(e), { layer: 'KONTUR' }));
    if (S.dxfCircles && circles && calcOn()) for (const [x, y, rr] of circles) els.push(K.mkCircle([x, y], rr, 'KREISE'));
    if (!els.length) { toast('Nichts zu speichern.'); return; }
    const txt = K.writeDxf(els, S.dxfPoly), name = baseName() + '.dxf';
    deliver(new Blob([txt], { type: 'application/dxf' }), name, 'application/dxf')
      .then((ok) => { if (ok) status('DXF: ' + name + ' (' + els.length + ' Elemente)'); });
  }
  function tableText() {
    if (!result || !result.ok) return null;
    const lines = [APP + ' – ' + K.MODES.find((m) => m[0] === S.mode)[1]];
    circles.forEach((c, i) => lines.push('K' + (i + 1) + '\tX ' + f3(c[0]) + '\tY ' + f3(c[1]) + '\tR ' + f3(c[2])));
    for (const [k, v] of result.info) lines.push(k + '\t' + v);
    lines.push('', HEADS.join('\t').replace('Winkel°', 'Winkel'));
    for (const r of tableRows()) lines.push(r.join('\t'));
    return lines.join('\n');
  }
  function screenshotCanvas() {
    const k = 3, c = document.createElement('canvas');
    c.width = W * k; c.height = H * k;
    render({ ctx: c.getContext('2d'), W: W * k, H: H * k, sc: view.sc * k, ox: view.ox * k, oy: view.oy * k, k, grid: true, live: false });
    return c;
  }
  let qrCanvas = null;
  /** Druckseite A4 quer, 200 dpi */
  function printPage() {
    const PW = 2339, PH = 1654, M = 80, c = document.createElement('canvas');
    c.width = PW; c.height = PH;
    const x = c.getContext('2d');
    x.fillStyle = '#fff'; x.fillRect(0, 0, PW, PH);
    const mode = K.MODES.find((m) => m[0] === S.mode)[1];
    x.textBaseline = 'top'; x.textAlign = 'left';
    x.font = '600 43px ' + SANS; x.fillStyle = C.accent; x.fillText(APP + ' – ' + (calcOn() ? mode : 'Zeichnung'), M, M - 20);
    x.font = '23px ' + SANS; x.fillStyle = '#555'; x.fillText(stamp() + (dxfName ? '   ·   ' + dxfName : ''), M, M + 40);
    const gb = [M, M + 90, PW - M, Math.round(PH * 0.62)], gw = gb[2] - gb[0], gh = gb[3] - gb[1];
    const [x0, y0, x1, y1] = bounds(), bw = Math.max(x1 - x0, 1e-6), bh = Math.max(y1 - y0, 1e-6);
    const k = 2.1, sc = Math.min((gw - 180) / bw, (gh - 140) / bh);
    const sub = document.createElement('canvas'); sub.width = gw; sub.height = gh;
    render({ ctx: sub.getContext('2d'), W: gw, H: gh, sc, ox: gw / 2 - (x0 + x1) / 2 * sc, oy: gh / 2 + (y0 + y1) / 2 * sc, k, grid: false, live: false });
    x.drawImage(sub, gb[0], gb[1]);
    x.strokeStyle = '#cfd6e0'; x.lineWidth = 2; x.strokeRect(gb[0], gb[1], gw, gh);
    const y = gb[3] + 34, left = [];
    if (circles && calcOn()) {
      circles.forEach((cc, i) => left.push('K' + (i + 1) + ':  X ' + f3(cc[0]) + '   Y ' + f3(cc[1]) + '   R ' + f3(cc[2]) + '   Ø ' + f3(2 * cc[2])));
      if (S.mode === 'konkav' || S.mode === 'konvex') left.push('Verbindungsradius R = ' + S.vals.R);
      for (const [kk, v] of (result || {}).info || []) left.push(kk + ': ' + v);
      if (result && !result.ok) left.push(result.msg.replace('\n', ' '));
    }
    const right = [];
    const pe = (s, n) => String(s).padEnd(n), ps = (s, n) => String(s).padStart(n);
    if (calcVisible()) {
      right.push(pe('Nr', 3) + pe('Element', 16) + ps('Start X', 10) + ps('Start Y', 10) + ps('Ende X', 10) + ps('Ende Y', 10) + ps('Mitte X', 10) + ps('Mitte Y', 10) + ps('R', 9) + ' ' + pe('G', 3) + ps('Länge', 9));
      for (const r of tableRows()) right.push(pe(r[0], 3) + pe(r[2].slice(0, 15), 16) + ps(r[3], 10) + ps(r[4], 10) + ps(r[5], 10) + ps(r[6], 10) + ps(r[7], 10) + ps(r[8], 10) + ps(r[9], 9) + ' ' + pe(r[10], 3) + ps(r[12], 9));
    }
    if (picks.length) {
      right.push('', 'Gefangene Punkte:');
      picks.forEach((p, i) => right.push(pe(i + 1, 3) + pe(p.name.slice(0, 18), 19) + 'X ' + ps(f3(p.x), 10) + '  Y ' + ps(f3(p.y), 10) + '  ' + radiiText(p.radii || [], '  ')));
    }
    if (measures.length) { right.push('', 'Maße:'); measures.forEach((d, i) => right.push(dimDesc(i + 1, d))); }
    x.font = '19px ' + MONO; x.fillStyle = '#222';
    const lh = 27, maxRows = Math.floor((PH - M - 30 - y) / lh);
    left.slice(0, maxRows).forEach((l, i) => x.fillText(l, M, y + i * lh));
    right.slice(0, maxRows).forEach((l, i) => x.fillText(l, Math.round(PW * 0.40), y + i * lh));
    x.font = '22px ' + SANS; x.fillStyle = '#999'; x.fillText('JB · erstellt mit Claude', M, PH - M + 20);
    if (qrCanvas) {
      const q = 120; x.imageSmoothingEnabled = false;
      x.drawImage(qrCanvas, PW - M - q, PH - M - q + 40, q, q);
      x.font = '17px ' + SANS; x.textAlign = 'right'; x.fillText('App: ' + appUrl(), PW - M - q - 14, PH - M + 24);
    }
    return c;
  }
  function jpegToPdf(dataUrl, pxW, pxH) {
    const bin = atob(dataUrl.split(',')[1]), img = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) img[i] = bin.charCodeAt(i);
    const pw = 841.89, ph = 595.28, enc = new TextEncoder(), parts = [], offs = [];
    let len = 0;
    const push = (d) => { const b = typeof d === 'string' ? enc.encode(d) : d; parts.push(b); len += b.length; };
    const obj = (n, body) => { offs[n] = len; push(n + ' 0 obj\n'); body(); push('\nendobj\n'); };
    push('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n'.replace(/[^\x00-\x7f]/g, '~'));
    obj(1, () => push('<< /Type /Catalog /Pages 2 0 R >>'));
    obj(2, () => push('<< /Type /Pages /Kids [3 0 R] /Count 1 >>'));
    obj(3, () => push('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + pw + ' ' + ph + '] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>'));
    obj(4, () => { push('<< /Type /XObject /Subtype /Image /Width ' + pxW + ' /Height ' + pxH + ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + img.length + ' >>\nstream\n'); push(img); push('\nendstream'); });
    const cs = 'q ' + pw + ' 0 0 ' + ph + ' 0 0 cm /Im0 Do Q';
    obj(5, () => push('<< /Length ' + cs.length + ' >>\nstream\n' + cs + '\nendstream'));
    const xref = len;
    let xr = 'xref\n0 6\n0000000000 65535 f \n';
    for (let n = 1; n <= 5; n++) xr += String(offs[n]).padStart(10, '0') + ' 00000 n \n';
    push(xr + 'trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF\n');
    return new Blob(parts, { type: 'application/pdf' });
  }
  function savePdf() {
    const c = printPage();
    deliver(jpegToPdf(c.toDataURL('image/jpeg', 0.9), c.width, c.height), baseName() + '.pdf', 'application/pdf')
      .then((ok) => { if (ok) status('PDF erstellt (A4 quer).'); });
  }
  function doPrint() {
    const img = $('#print-img');
    img.onload = () => { img.onload = null; setTimeout(() => window.print(), 50); };
    img.src = printPage().toDataURL('image/png');
  }
  function screenshot() {
    screenshotCanvas().toBlob((b) => { if (b) deliver(b, baseName() + '.png', 'image/png').then((ok) => { if (ok) status('Screenshot erstellt.'); }); }, 'image/png');
  }

  // ---------- QR / Teilen ----------
  function appUrl() { return location.href.split('#')[0].split('?')[0].replace(/index\.html$/, ''); }
  function buildQr() {
    const url = appUrl(), box = $('#qrbox');
    $('#qr-url').textContent = url;
    box.innerHTML = '';
    if (typeof QRCode === 'undefined') { box.innerHTML = '<p class="hint center">QR-Code braucht beim ersten Start Internet.</p>'; return; }
    try {
      new QRCode(box, { text: url, width: 220, height: 220, correctLevel: QRCode.CorrectLevel.M });
      qrCanvas = box.querySelector('canvas');
    } catch (_) { box.innerHTML = '<p class="hint center">QR-Code konnte nicht erzeugt werden.</p>'; }
  }

  // ---------- Verdrahtung ----------
  for (const k of KEYS.concat(['R'])) {
    const el = $('#' + k); el.value = S.vals[k];
    el.addEventListener('input', () => { S.vals[k] = el.value; schedule(); });
    el.addEventListener('focus', () => setTimeout(() => el.select(), 0));
  }
  document.querySelectorAll('[data-pm]').forEach((b) => {
    b.addEventListener('click', () => {
      const k = b.dataset.pm, el = $('#' + k), v = el.value.trim();
      el.value = v.startsWith('-') ? v.slice(1) : (v === '' || v === '0' ? v : '-' + v);
      S.vals[k] = el.value; recalc();
    });
  });
  for (const k of ['useDia', 'closed', 'showHelpers', 'autoFit', 'showAll', 'dxfPoly', 'dxfCircles', 'copyOnPick']) {
    const el = $('#' + k); el.checked = !!S[k];
    el.addEventListener('change', () => {
      S[k] = el.checked;
      if (k === 'useDia' || k === 'closed') recalc();
      else if (k === 'autoFit' && S.autoFit) fit();
      else { redraw(); save(); }
    });
  }
  $('#fname').value = S.fname;
  $('#fname').addEventListener('input', () => { S.fname = $('#fname').value; save(); });
  document.querySelectorAll('#tools button').forEach((b) => b.addEventListener('click', () => setTool(b.dataset.tool)));
  $('#btn-swap').onclick = () => {
    for (const [a, b] of [['x1', 'x2'], ['y1', 'y2'], ['r1', 'r2']]) { const t = S.vals[a]; S.vals[a] = S.vals[b]; S.vals[b] = t; $('#' + a).value = S.vals[a]; $('#' + b).value = S.vals[b]; }
    recalc(); toast('Kreise getauscht');
  };
  $('#btn-fit').onclick = fit;
  const SIZES = ['30vh', '44vh', '62vh'];
  function applySize() { document.documentElement.style.setProperty('--cvh', SIZES[S.cvSize] || SIZES[1]); }
  $('#btn-size').onclick = () => { S.cvSize = (S.cvSize + 1) % SIZES.length; applySize(); save(); };
  function applyPin() { $('#stage').classList.toggle('loose', !S.pinned); $('#btn-pin').style.opacity = S.pinned ? '1' : '.45'; }
  $('#btn-pin').onclick = () => { S.pinned = !S.pinned; applyPin(); save(); toast(S.pinned ? 'Grafik bleibt oben angeheftet' : 'Grafik scrollt mit'); };
  $('#btn-undo').onclick = doUndo;
  $('#btn-take').onclick = takeResult;
  $('#btn-calc').onclick = () => { S.showCalc = !S.showCalc; changed(); updateCalcBtn(); };
  $('#btn-copytab').onclick = async () => { const t = tableText(); if (!t) { toast('Kein gültiges Ergebnis vorhanden.'); return; } toast(await copyText(t) ? 'Tabelle kopiert' : 'Kopieren nicht möglich'); };
  $('#btn-pcopy').onclick = async () => { if (!picks.length) return; toast(await copyText(picksText()) ? 'Punkte kopiert' : 'Kopieren nicht möglich'); };
  $('#btn-pdel').onclick = () => { if (pickSel !== null && picks[pickSel]) picks.splice(pickSel, 1); else picks.pop(); pickSel = null; fillPicks(); redraw(); save(); };
  $('#btn-pclear').onclick = () => { picks = []; pickSel = null; fillPicks(); redraw(); save(); };
  $('#btn-mcopy').onclick = async () => { if (!measures.length) { toast('Keine Maße vorhanden.'); return; } toast(await copyText(measures.map((d, i) => dimDesc(i + 1, d)).join('\n')) ? 'Maße kopiert' : 'Kopieren nicht möglich'); };
  $('#btn-mclear').onclick = clearMeasures;
  $('#btn-new').onclick = newDrawing;
  $('#btn-dxf').onclick = saveDxf;
  $('#btn-pdf').onclick = savePdf;
  $('#btn-print').onclick = doPrint;
  $('#btn-shot').onclick = screenshot;
  const openHelp = () => $('#help').classList.remove('hide');
  $('#btn-help').onclick = openHelp; $('#btn-help2').onclick = openHelp;
  $('#help-close').onclick = () => $('#help').classList.add('hide');
  $('#help').addEventListener('click', (e) => { if (e.target.id === 'help') $('#help').classList.add('hide'); });
  $('#btn-share').onclick = async () => {
    const url = appUrl();
    if (navigator.share) { try { await navigator.share({ title: APP, text: 'Kreisverbindung – Verbindung zweier Kreise berechnen, DXF speichern', url }); return; } catch (_) { return; } }
    toast(await copyText(url) ? 'Link kopiert' : url);
  };
  $('#file-dxf').addEventListener('change', (ev) => {
    const f = ev.target.files && ev.target.files[0]; ev.target.value = '';
    if (!f) return;
    f.arrayBuffer().then((buf) => {
      let r;
      try { r = K.readDxf(buf); } catch (err) { toast('DXF konnte nicht gelesen werden'); status('DXF konnte nicht gelesen werden: ' + err.message, true); return; }
      pushUndo();
      drawing = r.els; dxfName = f.name; resultTaken = false; S.showCalc = false;
      $('#dxfname').textContent = 'Geöffnet: ' + f.name;
      changed(); updateCalcBtn(); fit();
      const txt = Object.entries(r.stat).map(([k, v]) => k + ' ' + v).join(', ') || 'keine';
      let msg = r.els.length + ' Elemente geladen (' + txt + ')';
      const ign = Object.entries(r.ignored);
      if (ign.length) msg += ' · ignoriert: ' + ign.map(([k, v]) => k + ' ' + v).join(', ');
      status(msg + ' · Lange auf Kreis drücken = als K1/K2 übernehmen');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  });

  // ---------- Start ----------
  buildModes(); applySize(); applyPin(); fillPicks(); fillMeasures(); updateCalcBtn();
  if (dxfName) $('#dxfname').textContent = 'Geöffnet: ' + dxfName;
  const r0 = $('#cvwrap').getBoundingClientRect(); W = Math.round(r0.width); H = Math.round(r0.height);
  const keepTaken = resultTaken;
  recalc(); resultTaken = keepTaken; if (keepTaken) { changed(); fit(); }
  status(TIPS.fang);
  buildQr();
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
})();
