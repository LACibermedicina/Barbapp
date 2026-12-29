// Desenho 2D: simulação de corte/barba sobre a foto e gerador de artes de publicidade
const ARTE = (() => {
  const hex = (r, g, b) => '#' + [r, g, b].map(v => Math.max(0, Math.min(255, v | 0)).toString(16).padStart(2, '0')).join('');
  const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const tom = (h, k) => hex(...rgb(h).map(v => k > 0 ? v + (255 - v) * k : v * (1 + k)));
  const lum = h => { const [r, g, b] = rgb(h).map(v => (v /= 255) <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b; };
  const contr = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
  const sobre = bg => contr(bg, '#ffffff') >= 4.5 ? '#ffffff' : '#17181f';
  function semente(s) { return () => ((s = Math.imul(s ^ s >>> 15, 2246822519) + 0x9e3779b9 | 0) >>> 0) / 4294967296; }

  // p = {H testa, C queixo, L, R, M boca}; coordenadas em px do canvas
  function quadro(p) {
    const ax = { x: p.C.x - p.H.x, y: p.C.y - p.H.y }, h = Math.hypot(ax.x, ax.y) || 1, n = { x: ax.y / h, y: -ax.x / h };
    if ((p.R.x - p.L.x) * n.x < 0) { n.x *= -1; n.y *= -1; }
    const hw = Math.hypot(p.R.x - p.L.x, p.R.y - p.L.y) / 2;
    const mv = ((p.M.x - p.H.x) * ax.x + (p.M.y - p.H.y) * ax.y) / (h * h);
    return { P: (u, v) => [p.H.x + ax.x * v + n.x * u * hw, p.H.y + ax.y * v + n.y * u * hw], hw, h, mv };
  }
  function curva(x, pts, move = true) { pts.forEach(([a, b], i) => { if (!i) return move ? x.moveTo(a, b) : x.lineTo(a, b); const [c, d] = pts[i - 1]; x.quadraticCurveTo(c, d, (a + c) / 2, (b + d) / 2); }); x.lineTo(...pts[pts.length - 1]); }

  function cabelo(x, q, c, cor, r) {
    if (c.bald) return; const { P, hw } = q, t = c.top * .062, f = (c.front || 0) * .045, s = Math.max(.02, c.side * .05), lw = Math.max(.7, hw / 130);
    const topo = u => -.27 - t - (c.curl ? .02 : 0) - f * (1 - u * u) * .9;
    const mo = c.mohawk ? .3 : 1;
    // laterais: pontilhado com densidade em degradê
    const base = c.long ? 1.02 : .42;
    for (const sd of [-1, 1]) for (let i = 0; i < 1500; i++) {
      const v = -.12 + r() * (base + .12) * (c.long ? .8 + r() * .2 : 1), k = (v + .12) / (base + .12), u = sd * (.85 + r() * (.11 + s) * (c.long ? 1 : 1 - k * k * .8) - Math.max(0, .06 - v) * .25); const dens = c.fade ? Math.max(.05, 1 - c.fade * (v + .12) / .46 * 1.15) : 1; if (r() > dens) continue;
      const [a, b] = P(u, v), L = hw * (.03 + (c.long ? .16 : c.side * .035)); x.strokeStyle = tom(cor, (r() - .6) * .5); x.globalAlpha = .35 + .5 * dens; x.lineWidth = lw * 1.3; x.beginPath(); x.moveTo(a, b); x.lineTo(a + sd * L * .25, b + L); x.stroke();
    }
    x.globalAlpha = 1; x.save();
    // massa do topo
    const fora = [], den = []; const W = (.98 + (c.side > 2 ? s * 1.2 : s * .6)) * mo;
    for (let i = 0; i <= 20; i++) { const u = -1 + i / 10, a = Math.sqrt(Math.max(0, 1 - Math.abs(u) ** 2.6)); fora.push(P(u * W, .02 + (topo(u) - .02) * a)); }
    for (let i = 0; i <= 14; i++) { const u = 1 - i / 7; den.push(P(u * .88 * mo, (c.front ? -.05 : -.01) + (Math.abs(u) > .75 ? .06 : 0) + Math.sin(i * 1.9) * .008)); }
    x.beginPath(); curva(x, fora); curva(x, den, false); x.closePath(); const g = x.createLinearGradient(...P(-.6, topo(0)), ...P(.4, .05)); g.addColorStop(0, tom(cor, .13)); g.addColorStop(.45, cor); g.addColorStop(1, tom(cor, -.45)); x.fillStyle = g; x.shadowColor = '#0008'; x.shadowBlur = hw * .06; x.shadowOffsetY = hw * .03; x.fill(); x.shadowColor = 'transparent';
    const N = c.curl ? 1700 : 2600;
    for (let i = 0; i < N; i++) {
      const u = (r() * 2 - 1) * mo, a = Math.sqrt(Math.max(0, 1 - Math.abs(u / mo) ** 2.6)), k = r(), v = (-.02) + (topo(u) + .02) * a * k, [px, py] = P(u * W, v), luz = Math.exp(-((u + .3) ** 2) * 5 - ((k - .62) ** 2) * 14);
      x.strokeStyle = tom(cor, luz * .5 + (r() - .62) * .5); x.globalAlpha = .55; x.lineWidth = lw * (.7 + r()); x.beginPath();
      if (c.curl) { const q2 = hw * (.03 + r() * .045); x.arc(px, py, q2, r() * 6, r() * 6 + 3.6); }
      else if (c.braid) { const cu = Math.round(u * 5) / 5, [bx, by] = P(cu * W + (r() - .5) * .09, v); x.moveTo(bx, by); x.lineTo(bx + (r() - .5) * hw * .1, by - hw * .06); }
      else { const dir = c.part ? (u < .35 ? -1 : .6) : c.front ? u * .5 : u * 1.1, L = hw * (.09 + c.top * .035) * (.6 + r() * .7); x.moveTo(px, py); x.quadraticCurveTo(px + dir * L * .3, py - L * .7, px + dir * L, py - L * .85); }
      x.stroke();
    }
    if (c.part) { x.globalAlpha = .75; x.strokeStyle = '#d9a583'; x.lineWidth = lw * 2.4; x.beginPath(); x.moveTo(...P(.38, .0)); x.lineTo(...P(.32, topo(.3) * .8)); x.stroke(); }
    if (c.braid) { x.globalAlpha = .55; x.strokeStyle = '#c08a68'; x.lineWidth = lw * 1.6; for (let i = -4; i <= 4; i++) { x.beginPath(); x.moveTo(...P(i * .2 + .1, .0)); x.lineTo(...P((i * .2 + .1) * .8, topo(i * .2) * .85)); x.stroke(); } }
    x.restore();
  }
  function barba(x, q, b, cor, r) {
    if (!b.len) return; const { P, hw, mv } = q, lw = Math.max(.7, hw / 140), dens = Math.min(1, .35 + b.len * .55), L = hw * (.03 + b.len * .055), baixo = 1.0 + b.len * .035;
    const dentro = (u, v) => {
      const a = Math.abs(u); if ((u / .29) ** 2 + ((v - mv) / .052) ** 2 < 1) return false;
      const must = a < .36 && v > mv - .125 + a * .12 && v < mv - .035 + a * .1; if (b.zone === 'must') return must;
      if (b.zone === 'goat') return must || (a < .36 && v > mv - .06 && v < baixo);
      const queixo = v < baixo - Math.max(0, a - .3) ** 2 * .75, bochecha = v > .4 + (1 - a) * .42; return must || (a < 1 && queixo && bochecha) || (a < .4 && v > mv - .03 && queixo);
    };
    const n = 6500 * dens | 0; for (let i = 0; i < n; i++) {
      const u = r() * 2 - 1, v = .36 + r() * (baixo - .34); if (!dentro(u, v)) continue; const [px, py] = P(u, v), k = .6 + r() * .7;
      x.strokeStyle = tom(cor, (r() - .55) * .5 + Math.exp(-((u + .4) ** 2) * 8) * .15); x.globalAlpha = b.len < .5 ? .4 : .72; x.lineWidth = lw * (.8 + r() * .8); x.beginPath(); x.moveTo(px, py); x.quadraticCurveTo(px + u * L * .2, py + L * k * .6, px + (r() - .5) * L * .5 + u * L * .1, py + L * k); x.stroke();
    } x.globalAlpha = 1;
  }
  function simular(cv, img, p, c, b, cor, pts) {
    const x = cv.getContext('2d'); x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 1; x.drawImage(img, 0, 0, cv.width, cv.height); if (!c) return;
    x.lineCap = 'round'; const q = quadro(p), r = semente(42); barba(x, q, b, cor, r); cabelo(x, q, c, cor, r);
    if (pts) for (const [k, n] of [['H', 'testa'], ['C', 'queixo'], ['L', ''], ['R', ''], ['M', 'boca']]) { const a = p[k]; x.beginPath(); x.arc(a.x, a.y, 15, 0, 7); x.fillStyle = '#ffc83dcc'; x.fill(); x.lineWidth = 4; x.strokeStyle = '#1b2a30'; x.stroke(); if (n) { x.font = '800 22px "Nunito Sans",sans-serif'; x.lineWidth = 5; x.strokeStyle = '#1b2a30'; x.strokeText(n, a.x + 24, a.y + 8); x.fillStyle = '#fff'; x.fillText(n, a.x + 24, a.y + 8); } }
  }

  // ---------- publicidade ----------
  function paleta(img) {
    const c = document.createElement('canvas'); c.width = c.height = 48; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(img, 0, 0, 48, 48); const d = x.getImageData(0, 0, 48, 48).data, m = {};
    for (let i = 0; i < d.length; i += 4) { const k = [d[i], d[i + 1], d[i + 2]].map(v => v >> 5).join(); const o = m[k] ||= [0, 0, 0, 0]; o[0] += d[i]; o[1] += d[i + 1]; o[2] += d[i + 2]; o[3]++; }
    const l = Object.values(m).map(o => { const [r, g, b] = [o[0] / o[3], o[1] / o[3], o[2] / o[3]], mx = Math.max(r, g, b), mn = Math.min(r, g, b); return { h: hex(r, g, b), n: o[3], s: (mx - mn) / (mx || 1), v: mx / 255 }; }).sort((a, b) => b.n - a.n);
    const viva = l.filter(o => o.v > .3).sort((a, b) => b.s * b.v * Math.log(b.n + 1) - a.s * a.v * Math.log(a.n + 1));
    const esc = [...l].sort((a, b) => a.v - b.v).find(o => o.n > 4) || l[0], cla = [...l].sort((a, b) => b.v - b.s * .3 - a.v + a.s * .3).find(o => o.n > 4) || l[0];
    const a1 = (viva[0] || l[0]).h, dist = (a, b) => rgb(a).reduce((s, v, i) => s + Math.abs(v - rgb(b)[i]), 0), a2 = (viva.find(o => dist(o.h, a1) > 130) || { h: '#ffc83d' }).h;
    return { dom: l[0].h, a: a1, b: a2, esc: tom(esc.h, -.35), cla: tom(cla.h, .55) };
  }
  const cob = (x, img, X, Y, W, H, fy = .4) => { const iw = img.width, ih = img.height, k = Math.max(W / iw, H / ih), w = W / k, h = H / k; x.drawImage(img, (iw - w) / 2, (ih - h) * fy, w, h, X, Y, W, H); };
  function texto(x, s, X, Y, W, max, fonte, cor, linhas = 3, al = 'left', alt = 1e9) {
    s = String(s || '').trim(); if (!s) return Y; let z = max, L; for (; z > 16; z -= 3) { x.font = fonte.replace('$', z); L = ['']; for (const w of s.split(/\s+/)) { const t = (L[L.length - 1] + ' ' + w).trim(); if (x.measureText(t).width > W && L[L.length - 1]) L.push(w); else L[L.length - 1] = t; } if (L.length <= linhas && L.length * z * 1.08 <= alt && L.every(l => x.measureText(l).width <= W)) break; }
    x.fillStyle = cor; x.textAlign = al; x.textBaseline = 'top'; const e = z * 1.08, ax = al === 'center' ? X + W / 2 : X; L.forEach((l, i) => x.fillText(l, ax, Y + i * e)); return Y + L.length * e;
  }
  const T = '400 $px "Lilita One","Arial Black",sans-serif', N = '800 $px "Nunito Sans",sans-serif';
  const faixa = (x, X, Y, W, H, c, passo) => { x.save(); x.beginPath(); x.rect(X, Y, W, H); x.clip(); for (let i = -H; i < W + H; i += passo) { x.fillStyle = c[((i + H) / passo | 0) % c.length]; x.beginPath(); x.moveTo(X + i, Y + H); x.lineTo(X + i + passo + 1, Y + H); x.lineTo(X + i + passo + H + 1, Y); x.lineTo(X + i + H, Y); x.fill(); } x.restore(); };
  const selo = (x, s, X, Y, W, h, bg) => { if (!s) return; x.fillStyle = bg; x.beginPath(); x.roundRect(X, Y, W, h, h * .22); x.fill(); texto(x, s, X + h * .3, Y + h * .27, W - h * .6, h * .46, N, sobre(bg), 1, 'center'); };
  const MODELOS = [
    ['Poste', (x, W, H, i, p, t) => { const f = W * .1; x.fillStyle = p.cla; x.fillRect(0, 0, W, H); faixa(x, 0, 0, f, H, [p.a, '#ffffff', p.b, '#ffffff'], f * .7); const X = f + W * .06, w = W - X - W * .06, ph = H * .5, S = H - W * .255; cob(x, i, f, 0, W - f, ph); const c = sobre(p.cla); let y = texto(x, t.titulo, X, ph + H * .025, w, W * .12, T, c, 2, 'left', (S - ph) * .58); y = texto(x, t.chamada, X, y + H * .008, w, W * .043, N, c, 2, 'left', S - y - H * .01); selo(x, t.oferta, X, H - W * .24, w, W * .115, p.a); texto(x, t.rodape, X, H - W * .09, w, W * .034, N, c, 1); }],
    ['Cartaz', (x, W, H, i, p, t) => { cob(x, i, 0, 0, W, H); const g = x.createLinearGradient(0, H * .35, 0, H); g.addColorStop(0, p.esc + '00'); g.addColorStop(.55, p.esc + 'e6'); g.addColorStop(1, p.esc); x.fillStyle = g; x.fillRect(0, 0, W, H); const c = '#ffffff', m = W * .07; const S = H - W * .245, y1 = Math.min(H * .6, S - W * .36); let y = texto(x, t.titulo, m, y1, W - 2 * m, W * .135, T, c, 2, 'left', (S - y1) * .7); texto(x, t.chamada, m, y + H * .005, W - 2 * m, W * .042, N, c, 2, 'left', S - y - H * .005); selo(x, t.oferta, m, H - W * .23, W - 2 * m, W * .11, p.a); texto(x, t.rodape, m, H - W * .085, W - 2 * m, W * .034, N, c, 1); }],
    ['Voxel', (x, W, H, i, p, t) => { const n = 26, s = W / n, c = document.createElement('canvas'), nh = Math.ceil(H * .66 / s); c.width = n; c.height = nh; const q = c.getContext('2d', { willReadFrequently: true }); q.imageSmoothingQuality = 'high'; cob(q, i, 0, 0, n, nh, .3); const d = q.getImageData(0, 0, n, nh).data; x.fillStyle = p.esc; x.fillRect(0, 0, W, H); for (let a = 0; a < nh; a++) for (let b = 0; b < n; b++) { const k = (a * n + b) * 4, h = hex(d[k], d[k + 1], d[k + 2]), X = b * s, Y = a * s; x.fillStyle = tom(h, -.35); x.beginPath(); x.roundRect(X + 1, Y + 1, s - 1, s - 1, s * .2); x.fill(); x.fillStyle = h; x.beginPath(); x.roundRect(X + 1, Y + 1, s - 3, s * .82, s * .2); x.fill(); x.fillStyle = '#ffffff38'; x.beginPath(); x.roundRect(X + s * .16, Y + s * .12, s * .5, s * .14, s * .07); x.fill(); } const m = W * .07, y0 = Math.min(H * .62, H - W * .5), F = H - m * 1.35 - W * .085; x.fillStyle = p.a; x.beginPath(); x.roundRect(m * .6, y0, W - m * 1.2, H - y0 - m * .6, W * .04); x.fill(); const k = sobre(p.a); let y = texto(x, t.titulo, m * 1.2, y0 + H * .025, W - m * 2.4, W * .11, T, k, 2, 'left', (F - y0) * .6); y = texto(x, t.chamada, m * 1.2, y + 6, W - m * 2.4, W * .04, N, k, 2, 'left', F - y - 10); texto(x, t.oferta, m * 1.2, F, W - m * 2.4, W * .06, T, k, 1); texto(x, t.rodape, m * 1.2, H - m * 1.35, W - m * 2.4, W * .032, N, k, 1); }],
    ['Janela', (x, W, H, i, p, t) => { x.fillStyle = p.a; x.fillRect(0, 0, W, H); const m = W * .07, c = sobre(p.a), y = texto(x, t.titulo, m, H * .05, W - 2 * m, W * .14, T, c, 2); const top = y + H * .02, ph = H * .62 - top + H * .1, w = W - 2 * m; x.save(); x.beginPath(); x.moveTo(m, top + ph); x.lineTo(m, top + w * .3); x.quadraticCurveTo(m, top, m + w * .3, top); x.lineTo(W - m - w * .3, top); x.quadraticCurveTo(W - m, top, W - m, top + w * .3); x.lineTo(W - m, top + ph); x.closePath(); x.clip(); cob(x, i, m, top, w, ph); x.restore(); selo(x, t.oferta, m * 1.6, top + ph - W * .055, W - m * 3.2, W * .11, p.cla); texto(x, t.chamada, m, top + ph + W * .08, W - 2 * m, W * .04, N, c, 2, 'center'); texto(x, t.rodape, m, H - W * .075, W - 2 * m, W * .032, N, c, 1, 'center'); }],
    ['Cupom', (x, W, H, i, p, t) => { cob(x, i, 0, 0, W, H); x.fillStyle = p.esc + '99'; x.fillRect(0, 0, W, H); const m = W * .08, w = W - 2 * m, h = Math.min(H * .7, W * .82), Y = (H - h) / 2, r = W * .045; x.fillStyle = p.cla; x.beginPath(); x.roundRect(m, Y, w, h, W * .04); x.moveTo(m + r, Y + h * .68); x.arc(m, Y + h * .68, r, 0, 7, true); x.moveTo(m + w + r, Y + h * .68); x.arc(m + w, Y + h * .68, r, 0, 7, true); x.fill(); faixa(x, m, Y, w, W * .055, [p.a, '#ffffff', p.b, '#ffffff'], W * .05); const c = sobre(p.cla); let y = texto(x, t.titulo, m + r * 1.6, Y + W * .1, w - r * 3.2, W * .11, T, c, 2, 'center'); texto(x, t.chamada, m + r * 1.6, y + 8, w - r * 3.2, W * .04, N, c, 3, 'center'); x.strokeStyle = c + '88'; x.lineWidth = 4; x.setLineDash([16, 14]); x.beginPath(); x.moveTo(m + r * 1.5, Y + h * .68); x.lineTo(m + w - r * 1.5, Y + h * .68); x.stroke(); x.setLineDash([]); selo(x, t.oferta, m + r * 1.6, Y + h * .73, w - r * 3.2, W * .1, p.a); texto(x, t.rodape, m + r * 1.6, Y + h * .915, w - r * 3.2, W * .032, N, c, 1, 'center'); }]
  ];
  const FORM = { feed: [1080, 1080, 'Feed quadrado'], retrato: [1080, 1350, 'Feed retrato'], story: [1080, 1920, 'Story e status'] };
  function arte(m, f, img, p, t) { const c = document.createElement('canvas'); [c.width, c.height] = FORM[f]; const x = c.getContext('2d'); MODELOS[m][1](x, c.width, c.height, img, p, t); return c; }
  return { simular, paleta, arte, MODELOS, FORM, hex, tom };
})();
