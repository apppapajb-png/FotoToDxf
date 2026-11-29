/* Kreisverbindung – Rechenkern (Port der Desktop-Version 1.5)
   Elemente: {typ:'L', p:[x,y], q:[x,y]} · {typ:'A', c, r, a, s, p, q} (a = Startwinkel, s = Überstreichwinkel, + = gegen Uhrzeigersinn)
             {typ:'C', c, r}   — alle Winkel im Bogenmaß, y nach oben */
(function (G) {
  'use strict';
  const EPS = 1e-9, TWO_PI = 2 * Math.PI, TOL = 1e-6;
  const mod = (a, b) => ((a % b) + b) % b;
  const hyp = Math.hypot;
  const deg = (r) => r * 180 / Math.PI;
  function f3(v) { const s = v.toFixed(3); return s === '-0.000' ? '0.000' : s; }

  const MODES = [
    ['aussen', 'Außentangenten (offener Riemen)'],
    ['innen', 'Innentangenten (gekreuzter Riemen)'],
    ['konkav', 'Radius R konkav (außen anliegend / Taille)'],
    ['konvex', 'Radius R konvex (umschließend)'],
  ];

  function arcBetween(cx, cy, p, q, via) {
    const a1 = Math.atan2(p[1] - cy, p[0] - cx), a2 = Math.atan2(q[1] - cy, q[0] - cx);
    const sccw = mod(a2 - a1, TWO_PI), v = mod(via - a1, TWO_PI);
    if (v <= sccw) return [a1, sccw];
    return [a1, -mod(a1 - a2, TWO_PI)];
  }
  const makeLine = (p, q, name) => ({ typ: 'L', p, q, name });
  function makeArc(c, r, p, q, via, name) {
    const [a, s] = arcBetween(c[0], c[1], p, q, via);
    return { typ: 'A', c, r, a, s, p, q, name };
  }
  function reverse(e) {
    const n = Object.assign({}, e, { p: e.q, q: e.p });
    if (e.typ === 'A') { n.a = e.a + e.s; n.s = -e.s; }
    return n;
  }
  function length(e) {
    if (e.typ === 'L') return hyp(e.q[0] - e.p[0], e.q[1] - e.p[1]);
    if (e.typ === 'C') return TWO_PI * e.r;
    return e.r * Math.abs(e.s);
  }
  const gcode = (e) => e.typ === 'L' ? 'G1' : (e.s > 0 ? 'G3' : 'G2');
  const sideOf = (ux, uy, cx, cy, px, py) => ux * (py - cy) - uy * (px - cx);

  function compute(c1, c2, mode, R, closed) {
    const res = { ok: false, msg: '', elements: [], helpers: [], info: [], warn: '', closed: false };
    const [x1, y1, r1] = c1, [x2, y2, r2] = c2;
    if (!(r1 > 0) || !(r2 > 0)) { res.msg = 'Die Radien müssen größer als 0 sein.'; return res; }
    const dx = x2 - x1, dy = y2 - y1, d = hyp(dx, dy);
    if (d < EPS) { res.msg = 'Beide Kreise haben denselben Mittelpunkt – keine Verbindung möglich.'; return res; }
    const ux = dx / d, uy = dy / d;
    res.info.push(['Mittelpunktabstand', f3(d)]);
    res.info.push(['Winkel M1→M2', f3(deg(Math.atan2(dy, dx))) + '°']);
    res.info.push(['Lage', d < r1 + r2 - EPS ? 'überschneiden sich' : (Math.abs(d - (r1 + r2)) <= 1e-6 ? 'berühren sich' : 'getrennt')]);

    const conns = {};
    if (mode === 'aussen' || mode === 'innen') {
      const s = mode === 'aussen' ? 1 : -1;
      let c = (r1 - s * r2) / d;
      if (Math.abs(c) > 1 + 1e-12) {
        res.msg = mode === 'aussen' ? 'Ein Kreis liegt vollständig im anderen – keine Außentangenten.'
          : 'Die Kreise überschneiden sich – keine Innentangenten.\nAbstand muss mindestens r1 + r2 = ' + f3(r1 + r2) + ' sein.';
        return res;
      }
      c = Math.max(-1, Math.min(1, c));
      const h = Math.sqrt(Math.max(0, 1 - c * c));
      for (const k of [1, -1]) {
        const nx = ux * c - k * h * uy, ny = uy * c + k * h * ux;
        const p1 = [x1 + r1 * nx, y1 + r1 * ny], p2 = [x2 + s * r2 * nx, y2 + s * r2 * ny];
        let side = sideOf(ux, uy, x1, y1, p1[0], p1[1]) > 0 ? 'L' : 'R';
        if (conns[side]) side = side === 'L' ? 'R' : 'L';
        conns[side] = makeLine(p1, p2, 'Tangente ' + (side === 'L' ? 'links' : 'rechts'));
      }
      const ang = (e) => f3(deg(Math.atan2(e.q[1] - e.p[1], e.q[0] - e.p[0]))) + '°';
      res.info.push(['Tangentenlänge', f3(length(conns.L))]);
      res.info.push(['Tangentenwinkel links', ang(conns.L)]);
      res.info.push(['Tangentenwinkel rechts', ang(conns.R)]);
      if (h < 1e-9) res.warn = 'Grenzfall: beide Tangenten fallen zusammen.';
    } else {
      const konvex = mode === 'konvex';
      if (d <= Math.abs(r1 - r2) + EPS) { res.msg = 'Ein Kreis liegt im anderen – kein Verbindungsradius möglich.'; return res; }
      const rmin = konvex ? Math.max(r1, r2, (d + r1 + r2) / 2) : Math.max(0, (d - r1 - r2) / 2);
      res.info.push(['kleinstes mögliches R', f3(rmin)]);
      if (R == null || !(R > 0)) { res.msg = 'Verbindungsradius R eingeben (R > ' + f3(rmin) + ').'; return res; }
      const a = konvex ? R - r1 : R + r1, b = konvex ? R - r2 : R + r2;
      if (konvex && (a <= 1e-9 || b <= 1e-9)) { res.msg = 'R muss größer als beide Kreisradien sein (mind. ' + f3(rmin) + ').'; return res; }
      const l = (a * a - b * b + d * d) / (2 * d), hh = a * a - l * l;
      if (hh < -1e-9) { res.msg = 'R ist zu klein. Kleinstes mögliches R = ' + f3(rmin) + '.'; return res; }
      const h = Math.sqrt(Math.max(0, hh));
      const bx = x1 + l * ux, by = y1 + l * uy, px = -uy, py = ux;
      const cmx = (x1 + x2) / 2, cmy = (y1 + y2) / 2;
      for (const k of [1, -1]) {
        const M = [bx + k * h * px, by + k * h * py];
        const pts = [[x1, y1], [x2, y2]].map(([cx, cy]) => {
          const vx = cx - M[0], vy = cy - M[1], vl = hyp(vx, vy);
          return [M[0] + R * vx / vl, M[1] + R * vy / vl];
        });
        const via = Math.atan2(cmy - M[1], cmx - M[0]);
        let side = sideOf(ux, uy, x1, y1, pts[0][0], pts[0][1]) > 0 ? 'L' : 'R';
        if (conns[side]) side = side === 'L' ? 'R' : 'L';
        conns[side] = makeArc(M, R, pts[0], pts[1], via, 'Radius ' + (side === 'L' ? 'links' : 'rechts'));
        res.helpers.push([M, R]);
      }
      if (h < 1e-9) res.warn = 'Grenzfall: R ist genau das kleinste mögliche R.';
      res.info.push(['Bogenlänge je Radius', f3(length(conns.L))]);
      res.info.push(['Öffnungswinkel je Radius', f3(deg(Math.abs(conns.L.s))) + '°']);
    }

    if (closed && mode !== 'innen') {
      const eR = conns.R, eL = conns.L;
      res.elements = [
        Object.assign({}, eR),
        makeArc([x2, y2], r2, eR.q, eL.q, Math.atan2(uy, ux), 'Kreisbogen K2'),
        reverse(eL),
        makeArc([x1, y1], r1, eL.p, eR.p, Math.atan2(-uy, -ux), 'Kreisbogen K1'),
      ];
      res.closed = true;
      res.info.push(['Konturlänge gesamt', f3(res.elements.reduce((t, e) => t + length(e), 0))]);
    } else {
      res.elements = [conns.L, conns.R];
      if (closed && mode === 'innen')
        res.warn = (res.warn ? res.warn + '\n' : '') + 'Innentangenten ergeben keine geschlossene Kontur – nur die Tangenten werden ausgegeben.';
    }
    res.ok = true;
    return res;
  }

  // ---------- Zeichnungselemente ----------
  const arcPt = (c, r, a) => [c[0] + r * Math.cos(a), c[1] + r * Math.sin(a)];
  const mkLine = (p, q, layer = '0') => ({ typ: 'L', p, q, layer, name: 'Linie' });
  const mkArc = (c, r, a, s, layer = '0') => ({ typ: 'A', c, r, a, s, p: arcPt(c, r, a), q: arcPt(c, r, a + s), layer, name: 'Bogen' });
  const mkCircle = (c, r, layer = '0') => ({ typ: 'C', c, r, layer, name: 'Kreis' });

  function elPoint(e, t) {
    if (e.typ === 'L') return [e.p[0] + (e.q[0] - e.p[0]) * t, e.p[1] + (e.q[1] - e.p[1]) * t];
    if (e.typ === 'A') return arcPt(e.c, e.r, e.a + e.s * t);
    return arcPt(e.c, e.r, TWO_PI * t);
  }
  function elParam(e, pt) {
    if (e.typ === 'L') {
      const dx = e.q[0] - e.p[0], dy = e.q[1] - e.p[1], ll = dx * dx + dy * dy;
      if (ll < 1e-24) return 0;
      return ((pt[0] - e.p[0]) * dx + (pt[1] - e.p[1]) * dy) / ll;
    }
    const ang = Math.atan2(pt[1] - e.c[1], pt[0] - e.c[0]);
    if (e.typ === 'C') return mod(ang, TWO_PI) / TWO_PI;
    const s = e.s;
    if (Math.abs(s) < 1e-15) return 0;
    let t = s > 0 ? mod(ang - e.a, TWO_PI) / s : mod(e.a - ang, TWO_PI) / (-s);
    if (t > 1) { const alt = t - TWO_PI / Math.abs(s); if (Math.abs(alt) < t - 1) t = alt; }
    return t;
  }
  function elDist(e, pt) {
    if (e.typ === 'L') {
      const q = elPoint(e, Math.max(0, Math.min(1, elParam(e, pt))));
      return hyp(pt[0] - q[0], pt[1] - q[1]);
    }
    const dc = hyp(pt[0] - e.c[0], pt[1] - e.c[1]);
    if (e.typ === 'C') return Math.abs(dc - e.r);
    const t = elParam(e, pt);
    if (t >= 0 && t <= 1) return Math.abs(dc - e.r);
    return Math.min(hyp(pt[0] - e.p[0], pt[1] - e.p[1]), hyp(pt[0] - e.q[0], pt[1] - e.q[1]));
  }
  function carrierInter(e1, e2) {
    const l1 = e1.typ === 'L', l2 = e2.typ === 'L';
    if (l1 && l2) {
      const p = e1.p, r = [e1.q[0] - p[0], e1.q[1] - p[1]], q = e2.p, s = [e2.q[0] - q[0], e2.q[1] - q[1]];
      const d = r[0] * s[1] - r[1] * s[0];
      if (Math.abs(d) < 1e-12) return [];
      const t = ((q[0] - p[0]) * s[1] - (q[1] - p[1]) * s[0]) / d;
      return [[p[0] + t * r[0], p[1] + t * r[1]]];
    }
    if (l1 || l2) {
      const ln = l1 ? e1 : e2, ci = l1 ? e2 : e1, p = ln.p;
      const rx = ln.q[0] - p[0], ry = ln.q[1] - p[1], a = rx * rx + ry * ry;
      if (a < 1e-24) return [];
      const c = ci.c, R = ci.r;
      const t0 = -((p[0] - c[0]) * rx + (p[1] - c[1]) * ry) / a;
      const fx = p[0] + t0 * rx, fy = p[1] + t0 * ry, dist = hyp(fx - c[0], fy - c[1]);
      const tol = TOL * Math.max(1, R);
      if (dist > R + tol) return [];
      if (Math.abs(dist - R) <= tol) return [[fx, fy]];
      const h = Math.sqrt(R * R - dist * dist) / Math.sqrt(a);
      return [[fx + h * rx, fy + h * ry], [fx - h * rx, fy - h * ry]];
    }
    const c1 = e1.c, r1 = e1.r, c2 = e2.c, r2 = e2.r;
    const dx = c2[0] - c1[0], dy = c2[1] - c1[1], d = hyp(dx, dy);
    if (d < 1e-12) return [];
    const tol = TOL * Math.max(1, r1, r2);
    if (d > r1 + r2 + tol || d < Math.abs(r1 - r2) - tol) return [];
    const l = (r1 * r1 - r2 * r2 + d * d) / (2 * d), ux = dx / d, uy = dy / d;
    const bx = c1[0] + l * ux, by = c1[1] + l * uy;
    if (Math.abs(d - (r1 + r2)) <= tol || Math.abs(d - Math.abs(r1 - r2)) <= tol) return [[bx, by]];
    const h = Math.sqrt(Math.max(0, r1 * r1 - l * l));
    return [[bx - h * uy, by + h * ux], [bx + h * uy, by - h * ux]];
  }
  function onEl(e, pt) { if (e.typ === 'C') return true; const t = elParam(e, pt); return t >= -1e-7 && t <= 1 + 1e-7; }
  const intersections = (e1, e2) => carrierInter(e1, e2).filter((p) => onEl(e1, p) && onEl(e2, p));

  function subEl(e, t1, t2) {
    const ly = e.layer || '0';
    if (e.typ === 'L') return mkLine(elPoint(e, t1), elPoint(e, t2), ly);
    if (e.typ === 'A') return mkArc(e.c, e.r, e.a + e.s * t1, e.s * (t2 - t1), ly);
    return mkArc(e.c, e.r, TWO_PI * t1, TWO_PI * (mod(t2 - t1, 1) || 1), ly);
  }
  /** [entfernter Teil, verbleibende Teile]. Ohne Schnittpunkt wird das ganze Element entfernt. */
  function trimPlan(e, click, cutters) {
    const ts = [];
    for (const o of cutters) {
      if (o === e) continue;
      for (const p of intersections(e, o)) {
        const t = elParam(e, p);
        ts.push(e.typ === 'C' ? mod(t, 1) : Math.max(0, Math.min(1, t)));
      }
    }
    ts.sort((a, b) => a - b);
    const uniq = [];
    for (const t of ts) if (!uniq.length || t - uniq[uniq.length - 1] > 1e-9) uniq.push(t);
    let t0 = elParam(e, click);
    if (e.typ === 'C') {
      if (uniq.length > 1 && (uniq[0] + 1 - uniq[uniq.length - 1]) < 1e-9) uniq.pop();
      if (uniq.length < 2) return [Object.assign({}, e), []];
      const lows = uniq.filter((t) => t < t0), highs = uniq.filter((t) => t > t0);
      const lo = lows.length ? Math.max(...lows) : uniq[uniq.length - 1];
      const hi = highs.length ? Math.min(...highs) : uniq[0];
      return [subEl(e, lo, hi), [subEl(e, hi, lo)]];
    }
    t0 = Math.max(0, Math.min(1, t0));
    const inner = uniq.filter((t) => t > 1e-7 && t < 1 - 1e-7);
    if (!inner.length) return [Object.assign({}, e), []];
    const lo = Math.max(0, ...inner.filter((t) => t < t0));
    const hi = Math.min(1, ...inner.filter((t) => t > t0));
    const keep = [];
    if (lo > 1e-7) keep.push(subEl(e, 0, lo));
    if (hi < 1 - 1e-7) keep.push(subEl(e, hi, 1));
    return [subEl(e, lo, hi), keep];
  }

  // ---------- DXF lesen ----------
  function bulgeArc(p, q, b, layer) {
    const dx = q[0] - p[0], dy = q[1] - p[1], c = hyp(dx, dy);
    if (Math.abs(b) < 1e-12 || c < 1e-12) return mkLine(p, q, layer);
    const theta = 4 * Math.atan(b), d = (c / 2) * (1 - b * b) / (2 * b);
    const mx = (p[0] + q[0]) / 2, my = (p[1] + q[1]) / 2, nx = -dy / c, ny = dx / c;
    const cen = [mx + nx * d, my + ny * d];
    return mkArc(cen, hyp(p[0] - cen[0], p[1] - cen[1]), Math.atan2(p[1] - cen[1], p[0] - cen[0]), theta, layer);
  }
  function polyToEls(verts, closed, layer, mx) {
    const els = [], n = verts.length, rng = closed ? n : n - 1;
    for (let k = 0; k < rng; k++) {
      const a = verts[k], b = verts[(k + 1) % n];
      const p = [mx * a[0], a[1]], q = [mx * b[0], b[1]];
      if (hyp(q[0] - p[0], q[1] - p[1]) < 1e-12) continue;
      els.push(bulgeArc(p, q, a[2] * mx, layer));
    }
    return els;
  }
  /** Einfacher DXF-Leser (ASCII): LINE, ARC, CIRCLE, LWPOLYLINE, POLYLINE. buf = ArrayBuffer */
  function readDxf(buf) {
    const bytes = new Uint8Array(buf);
    const head = String.fromCharCode.apply(null, bytes.subarray(0, 18));
    if (head === 'AutoCAD Binary DXF') throw new Error('Binäre DXF-Dateien werden nicht unterstützt – bitte als ASCII-DXF speichern.');
    let txt;
    try { txt = new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
    catch (_) { txt = new TextDecoder('windows-1252').decode(bytes); }
    const lines = txt.split(/\r\n|\r|\n/);
    const pairs = [];
    let i = 0;
    while (i < lines.length - 1) {
      const t = lines[i].trim();
      if (/^[+-]?\d+$/.test(t)) { pairs.push([parseInt(t, 10), lines[i + 1].trim()]); i += 2; } else i += 1;
    }
    let start = -1;
    for (let k = 0; k < pairs.length - 1; k++)
      if (pairs[k][0] === 0 && pairs[k][1] === 'SECTION' && pairs[k + 1][0] === 2 && pairs[k + 1][1] === 'ENTITIES') { start = k + 2; break; }
    if (start < 0) throw new Error('Kein ENTITIES-Abschnitt in der DXF gefunden.');
    const ents = [];
    let cur = null;
    for (let k = start; k < pairs.length; k++) {
      const [code, val] = pairs[k];
      if (code === 0) {
        if (cur) ents.push(cur);
        cur = null;
        if (val === 'ENDSEC' || val === 'EOF') break;
        cur = { type: val, g: [] };
      } else if (cur) cur.g.push([code, val]);
    }
    if (cur) ents.push(cur);
    const num = (g, code, def = 0) => { for (const [c, v] of g) if (c === code) { const f = parseFloat(v); return isFinite(f) ? f : def; } return def; };
    const text = (g, code, def = '0') => { for (const [c, v] of g) if (c === code) return v; return def; };
    const out = [], stat = {}, ignored = {};
    for (i = 0; i < ents.length; i++) {
      const { type: typ, g } = ents[i];
      const layer = text(g, 8), mx = num(g, 230, 1) < 0 ? -1 : 1;
      let ok = true;
      if (typ === 'LINE') out.push(mkLine([num(g, 10), num(g, 20)], [num(g, 11), num(g, 21)], layer));
      else if (typ === 'CIRCLE') out.push(mkCircle([mx * num(g, 10), num(g, 20)], num(g, 40), layer));
      else if (typ === 'ARC') {
        const a1 = num(g, 50) * Math.PI / 180, a2 = num(g, 51) * Math.PI / 180;
        const sw = mod(a2 - a1, TWO_PI) || TWO_PI, c = [mx * num(g, 10), num(g, 20)];
        out.push(mx < 0 ? mkArc(c, num(g, 40), Math.PI - a1, -sw, layer) : mkArc(c, num(g, 40), a1, sw, layer));
      } else if (typ === 'LWPOLYLINE') {
        const closed = (num(g, 70) | 0) & 1, verts = [];
        for (const [c, v] of g) {
          const f = parseFloat(v);
          if (!isFinite(f)) continue;
          if (c === 10) verts.push([f, 0, 0]);
          else if (c === 20 && verts.length) verts[verts.length - 1][1] = f;
          else if (c === 42 && verts.length) verts[verts.length - 1][2] = f;
        }
        out.push(...polyToEls(verts, closed, layer, mx));
      } else if (typ === 'POLYLINE') {
        const flags = num(g, 70) | 0, verts = [];
        let j = i + 1;
        while (j < ents.length && ents[j].type === 'VERTEX') { const vg = ents[j].g; verts.push([num(vg, 10), num(vg, 20), num(vg, 42)]); j++; }
        if (j < ents.length && ents[j].type === 'SEQEND') j++;
        if (flags & (16 | 64)) ok = false; else out.push(...polyToEls(verts, flags & 1, layer, mx));
        i = j - 1;
      } else ok = false;
      if (ok) stat[typ] = (stat[typ] || 0) + 1;
      else if (typ !== 'VERTEX' && typ !== 'SEQEND') ignored[typ] = (ignored[typ] || 0) + 1;
    }
    return { els: out, stat, ignored };
  }

  // ---------- DXF schreiben (R12) ----------
  const close = (p, q, tol = 1e-4) => hyp(p[0] - q[0], p[1] - q[1]) <= tol;
  function chainElements(els) {
    const rest = els.filter((e) => e.typ !== 'C'), chains = [];
    while (rest.length) {
      const ch = [rest.shift()];
      let grown = true;
      while (grown) {
        grown = false;
        for (let k = 0; k < rest.length; k++) {
          const e = rest[k], last = ch[ch.length - 1];
          if (close(last.q, e.p)) ch.push(rest.splice(k, 1)[0]);
          else if (close(last.q, e.q)) ch.push(reverse(rest.splice(k, 1)[0]));
          else if (close(ch[0].p, e.q)) ch.unshift(rest.splice(k, 1)[0]);
          else if (close(ch[0].p, e.p)) ch.unshift(reverse(rest.splice(k, 1)[0]));
          else continue;
          grown = true;
          break;
        }
      }
      chains.push([ch, ch.length > 1 && close(ch[ch.length - 1].q, ch[0].p)]);
    }
    return chains;
  }
  function writeDxf(els, asPolyline) {
    const out = ['0', 'SECTION', '2', 'HEADER', '9', '$ACADVER', '1', 'AC1009', '0', 'ENDSEC', '0', 'SECTION', '2', 'ENTITIES'];
    const g = (v) => v.toFixed(6);
    const lyr = (s) => String(s || '0').replace(/[^\x20-\x7e]/g, '_');
    const single = (e, ly) => {
      if (e.typ === 'L') return ['0', 'LINE', '8', ly, '10', g(e.p[0]), '20', g(e.p[1]), '30', '0.0', '11', g(e.q[0]), '21', g(e.q[1]), '31', '0.0'];
      let a = e.a, s = e.s;
      if (s < 0) { a = a + s; s = -s; }
      return ['0', 'ARC', '8', ly, '10', g(e.c[0]), '20', g(e.c[1]), '30', '0.0', '40', g(e.r), '50', g(mod(deg(a), 360)), '51', g(mod(deg(a + s), 360))];
    };
    for (const e of els) if (e.typ === 'C') out.push('0', 'CIRCLE', '8', lyr(e.layer), '10', g(e.c[0]), '20', g(e.c[1]), '30', '0.0', '40', g(e.r));
    const lin = els.filter((e) => e.typ !== 'C');
    if (asPolyline) {
      for (const [ch, closed] of chainElements(lin)) {
        const ly = lyr(ch[0].layer);
        if (ch.length === 1) { out.push(...single(ch[0], ly)); continue; }
        out.push('0', 'POLYLINE', '8', ly, '66', '1', '10', '0.0', '20', '0.0', '30', '0.0', '70', closed ? '1' : '0');
        for (const e of ch) out.push('0', 'VERTEX', '8', ly, '10', g(e.p[0]), '20', g(e.p[1]), '30', '0.0', '42', g(e.typ === 'L' ? 0 : Math.tan(e.s / 4)));
        if (!closed) { const l = ch[ch.length - 1]; out.push('0', 'VERTEX', '8', ly, '10', g(l.q[0]), '20', g(l.q[1]), '30', '0.0'); }
        out.push('0', 'SEQEND', '8', ly);
      }
    } else for (const e of lin) out.push(...single(e, lyr(e.layer)));
    out.push('0', 'ENDSEC', '0', 'EOF');
    return out.join('\r\n') + '\r\n';
  }

  G.KV = { EPS, TWO_PI, mod, f3, deg, MODES, compute, reverse, length, gcode, arcPt, mkLine, mkArc, mkCircle,
    elPoint, elParam, elDist, intersections, trimPlan, readDxf, writeDxf, chainElements, close };
})(window);
