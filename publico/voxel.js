// Motor voxel: cabeças, cortes, barbas e a barbearia em 3D (three.js r147)
const VOX = (() => {
  const T = window.THREE;
  const CORTES = [
    { id: 'degrade-baixo', n: 'Degradê baixo', top: 1.5, side: .5, fade: .55, front: .3 },
    { id: 'degrade-alto', n: 'Degradê alto', top: 1.8, side: .1, fade: 1, front: .6 },
    { id: 'topete', n: 'Topete', top: 2, side: .4, fade: .7, front: 2.6 },
    { id: 'social', n: 'Social com risca', top: 1.7, side: .9, fade: .15, part: 1 },
    { id: 'undercut', n: 'Undercut', top: 2.9, side: .1, fade: .85, front: .8 },
    { id: 'militar', n: 'Militar', top: .7, side: .1, fade: .8 },
    { id: 'cacheado', n: 'Cacheado', top: 2.4, side: .5, fade: .6, curl: 1.4 },
    { id: 'black', n: 'Black power', top: 4, side: 3.4, fade: 0, curl: .7 },
    { id: 'moicano', n: 'Moicano', top: 3.8, side: 0, fade: 1, mohawk: 1 },
    { id: 'nago', n: 'Trança nagô', top: 1.1, side: .8, fade: .1, braid: 1 },
    { id: 'longo', n: 'Longo', top: 1.8, side: 1.8, fade: 0, long: 1 },
    { id: 'careca', n: 'Raspado', top: 0, side: 0, fade: 1, bald: 1 }
  ];
  const BARBAS = [
    { id: 'sem', n: 'Sem barba', len: 0 },
    { id: 'rala', n: 'Por fazer', len: .3, zone: 'full' },
    { id: 'bigode', n: 'Bigode', len: 1, zone: 'must' },
    { id: 'cavanhaque', n: 'Cavanhaque', len: 1.2, zone: 'goat' },
    { id: 'cheia', n: 'Cheia', len: 1.2, zone: 'full' },
    { id: 'lenhador', n: 'Lenhador', len: 2.4, zone: 'full' }
  ];
  const by = (l, id) => l.find(x => x.id === id) || l[0];
  // cabelo cresce cerca de 1,25 cm por mês; aqui 1 bloco equivale a ~1,6 cm
  const cresce = (c, w) => ({ ...c, top: c.top + w * .19 * (c.bald ? .7 : 1), side: c.side + w * .19, fade: Math.max(0, c.fade - w * .13), bald: c.bald && w < 1 });
  const cresceB = (b, w) => b.len ? { ...b, len: b.len + w * .19 } : b;
  if (!T) return { CORTES, BARBAS, by, cresce, cresceB };

  T.ColorManagement.legacyMode = false;
  const still = { get matches() { return window.PARADO ? PARADO() : matchMedia('(prefers-reduced-motion:reduce)').matches; } };
  const rnd = (a, b, c) => { const s = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453; return s - Math.floor(s); };

  function rounded(r = .13) {
    const g = new T.BoxGeometry(1, 1, 1, 3, 3, 3), p = g.attributes.position, n = g.attributes.normal, i = .5 - r;
    const snap = v => Math.abs(v) > .4 ? Math.sign(v) * .5 : Math.sign(v) * i;
    for (let k = 0; k < p.count; k++) {
      const v = [snap(p.getX(k)), snap(p.getY(k)), snap(p.getZ(k))], c = v.map(a => Math.max(-i, Math.min(i, a)));
      const d = new T.Vector3(v[0] - c[0], v[1] - c[1], v[2] - c[2]).normalize();
      p.setXYZ(k, c[0] + d.x * r, c[1] + d.y * r, c[2] + d.z * r); n.setXYZ(k, d.x, d.y, d.z);
    }
    return g;
  }
  const CUBE = rounded(), FINO = rounded(.07), SOFT = rounded(.05);
  const MAT = {
    clay: new T.MeshStandardMaterial({ roughness: .6, envMapIntensity: .55 }),
    skin: new T.MeshPhysicalMaterial({ roughness: .48, clearcoat: .25, clearcoatRoughness: .5, envMapIntensity: .55 }),
    hair: new T.MeshStandardMaterial({ roughness: .5, envMapIntensity: .4 }),
    leather: new T.MeshPhysicalMaterial({ envMapIntensity: .6, roughness: .34, clearcoat: 1, clearcoatRoughness: .12 }),
    metal: new T.MeshStandardMaterial({ roughness: .16, metalness: 1, envMapIntensity: 1.5 }),
    glaze: new T.MeshPhysicalMaterial({ envMapIntensity: .6, roughness: .26, clearcoat: 1, clearcoatRoughness: .06 })
  };
  const col = new T.Color(), m4 = new T.Matrix4();

  class Cells {
    constructor() { this.m = new Map(); }
    set(x, y, z, c) { this.m.set(x + ',' + y + ',' + z, [x, y, z, c]); return this; }
    box(x, y, z, w, h, d, c) { for (let i = 0; i < w; i++) for (let j = 0; j < h; j++) for (let k = 0; k < d; k++) this.set(x + i, y + j, z + k, typeof c === 'function' ? c(x + i, y + j, z + k) : c); return this; }
    mesh(size, mat, vary = .05, geo = CUBE) {
      const has = (x, y, z) => this.m.has(x + ',' + y + ',' + z);
      const out = [...this.m.values()].filter(([x, y, z]) => !(has(x + 1, y, z) && has(x - 1, y, z) && has(x, y + 1, z) && has(x, y - 1, z) && has(x, y, z + 1) && has(x, y, z - 1)));
      const me = new T.InstancedMesh(geo, MAT[mat], Math.max(1, out.length)); me.count = out.length;
      out.forEach(([x, y, z, c], i) => {
        m4.makeScale(size, size, size).setPosition(x * size, y * size, z * size); me.setMatrixAt(i, m4);
        col.set(c).multiplyScalar(1 - vary + rnd(x, y, z) * vary * 2); me.setColorAt(i, col);
      });
      me.castShadow = me.receiveShadow = true; me.frustumCulled = false; return me;
    }
  }
  function block(w, h, d, c, mat, x, y, z) {
    const m = MAT[mat].clone(); m.color.set(c);
    const b = new T.Mesh(SOFT, m); b.scale.set(w, h, d); b.position.set(x, y, z); b.castShadow = b.receiveShadow = true; return b;
  }
  const mix = (a, b, t) => '#' + new T.Color(a).lerp(new T.Color(b), t).getHexString();

  const A = 6.4, B = 7.2, C = 5.9, S = .1;
  const rad = (x, y, z) => Math.pow(Math.pow(Math.abs(x) / A, 3.4) + Math.pow(Math.abs(y) / B, 3.4) + Math.pow(Math.abs(z) / C, 3.4), 1 / 3.4);
  // true onde nasce cabelo
  const couro = (x, y, z) => z > 3 ? y >= 4 : z > -.5 ? y >= (Math.abs(x) > 4 ? 0 : 4) : y >= -4;
  function barbaEm(b, x, y, z) {
    if (!b.len || z < 0) return false;
    const boca = Math.abs(x) <= 2 && y >= -4 && y <= -4 && z > 3;
    if (boca) return false;
    if (b.zone === 'must') return y === -3 && Math.abs(x) <= 3 && z > 3;
    if (b.zone === 'goat') return Math.abs(x) <= 2.9 && y <= -3 && z > 3;
    return y <= (Math.abs(x) > 4 ? 0 : -3) && y > -9;
  }
  function pelos(op) {
    const c = cresce(by(CORTES, op.corte), op.sem || 0), b = cresceB(by(BARBAS, op.barba), op.sem || 0);
    const skin = new Cells(), hair = new Cells(), H = op.cabelo, K = op.pele;
    for (let x = -11; x <= 11; x++) for (let y = -12; y <= 12; y++) for (let z = -10; z <= 9; z++) {
      const r = rad(x, y, z), d = (r - 1) * 6.4;
      if (r <= 1) {
        let cor = K;
        if (d > -1.3) {
          if (couro(x, y, z)) {
            const lado = y < 5; const alt = Math.max(0, Math.min(1, (y + 3) / 8));
            const dens = c.bald ? .16 : lado ? Math.max(.12, 1 - c.fade * (1.15 - alt)) : (c.mohawk && Math.abs(x) > 2 ? .22 : .95);
            cor = mix(K, H, dens);
          }
          if (barbaEm(b, x, y, z)) cor = mix(K, H, Math.min(.95, .3 + b.len * .5));
          if (z > 2 && y < 0 && y > -3 && Math.abs(x) >= 3 && Math.abs(x) <= 5 && !barbaEm(b, x, y, z)) cor = mix(K, '#e0554a', .2);
        }
        skin.set(x, y, z, cor); continue;
      }
      let L = -1;
      if (y >= 5 || (z < -3 && y >= 4)) {
        L = c.top + (c.front && z > 0 ? c.front * Math.min(1, z / 5) * (y > 5 ? 1 : .2) : 0);
        if (c.part && x === 3) L = .1;
        if (c.part && x < 3) L += .6;
        if (c.mohawk) L = Math.abs(x) <= 1 ? c.top : 0;
      } else if (couro(x, y, z)) L = c.side * (1 - c.fade * Math.max(0, .8 - (y + 3) / 9));
      if (c.long && z < 1 && y < 4 && y > -10 && Math.abs(x) <= 8 && z > -8) L = Math.max(L, 1.8);
      if (c.curl && L > .6) L += (rnd(x, y, z) - .5) * c.curl * 1.6;
      if (c.braid && L > 0) L = (Math.abs(x) % 2 === 0) ? L + .5 : .1;
      if (c.bald) L = -1;
      if (z > 3 && y < 5 && !c.front) L = Math.min(L, 1);
      if (d > 0 && d <= L && !(Math.abs(x) > 6 && y < 2 && y > -3 && z > -2 && z < 3 && !c.long && L < 2)) hair.set(x, y, z, mix(H, '#ffffff', rnd(z, x, y) * .07));
      if (barbaEm(b, x, y, z) && d <= b.len) hair.set(x, y, z, mix(H, '#7a3b1c', .12 + rnd(x, z, y) * .1));
      if (b.id === 'lenhador' && z > 0 && Math.abs(x) <= 4 && y < -6 && y > -10 && z < 6) hair.set(x, y, z, H);
    }
    return { skin: skin.mesh(S, 'skin', .018, FINO), hair: hair.mesh(S, 'hair', .16, FINO) };
  }

  function olho(x, iris) {
    const g = new T.Group(), s = (r, c, z, rough = .05) => { const m = new T.Mesh(new T.SphereGeometry(r, 24, 18), new T.MeshPhysicalMaterial({ color: c, roughness: rough, clearcoat: 1, clearcoatRoughness: .02 })); m.position.z = z; g.add(m); return m; };
    s(.155, '#ffffff', 0); const i = s(.092, iris, .083); const p = s(.052, '#0b0a12', .135); const h = s(.02, '#ffffff', .18); h.position.set(.035, .04, .175); h.material.emissive.set('#fff'); h.material.emissiveIntensity = .8;
    g.position.set(x, .08, .54); g.pupil = [i, p]; return g;
  }
  class Cabeca extends T.Group {
    constructor(op) {
      super(); this.op = { corte: 'degrade-baixo', barba: 'sem', cabelo: '#2a1a14', pele: '#c98a63', sem: 0, iris: '#5a3a1f', ...op };
      this.eyes = [olho(-.25, this.op.iris), olho(.25, this.op.iris)]; this.add(...this.eyes);
      this.brows = [-1, 1].map(s => { const b = block(.25, .06, .08, this.op.cabelo, 'hair', s * .26, .31, .6); b.rotation.z = -s * .1; this.add(b); return b; });
      this.nose = block(.15, .2, .2, this.op.pele, 'skin', 0, -.12, .64); this.add(this.nose);
      this.ears = [-1, 1].map(s => { const b = block(.13, .3, .22, this.op.pele, 'skin', s * .69, 0, .02); this.add(b); return b; });
      const mo = new T.Mesh(new T.TorusGeometry(.17, .028, 10, 24, Math.PI * .8), new T.MeshStandardMaterial({ color: '#7c2a2c', roughness: .35 })); mo.rotation.z = Math.PI * 1.1; mo.position.set(0, -.29, .6); this.add(mo);
      this.build(); this.blink = 1;
    }
    build() { for (const k of ['skinM', 'hairM']) if (this[k]) { this.remove(this[k]); this[k].dispose(); } const p = pelos(this.op); this.skinM = p.skin; this.hairM = p.hair; this.add(p.skin, p.hair); this.brows.forEach(b => b.material.color.set(this.op.cabelo)); [this.nose, ...this.ears].forEach(b => b.material.color.set(this.op.pele)); }
    look(o) { Object.assign(this.op, o); this.build(); }
    tick(t, mx = 0, my = 0) {
      const b = (t % 3.7) < .13 ? .08 : 1; this.eyes.forEach(e => { e.scale.y = b; e.pupil.forEach((p, i) => { p.position.x = mx * (.03 + i * .015); p.position.y = my * (.03 + i * .015); }); });
    }
  }

  function ambiente(ren) {
    const s = new T.Scene(), g = new T.BoxGeometry(1, 1, 1), add = (c, i, x, y, z, w, h, d) => { const m = new T.Mesh(g, new T.MeshBasicMaterial({ color: new T.Color(c).multiplyScalar(i) })); m.position.set(x, y, z); m.scale.set(w, h, d); s.add(m); };
    const room = new T.Mesh(g, new T.MeshBasicMaterial({ color: new T.Color('#8fb3ad').multiplyScalar(.55), side: T.BackSide })); room.scale.setScalar(20); s.add(room);
    add('#fff3dd', 9, 0, 9, 2, 9, .2, 5); add('#ffffff', 6, -9, 3, 3, .2, 6, 5); add('#ffd9c0', 4, 9, 2, 0, .2, 5, 4); add('#4a2a22', .6, 0, -9.5, 0, 20, .2, 20);
    const p = new T.PMREMGenerator(ren), e = p.fromScene(s, .03).texture; p.dispose(); return e;
  }

  class Palco {
    constructor(cv, tipo) {
      this.cv = cv; const r = this.r = new T.WebGLRenderer({ canvas: cv, antialias: true, alpha: true, preserveDrawingBuffer: true });
      r.setPixelRatio(Math.min(devicePixelRatio || 1, 1.75)); r.outputEncoding = T.sRGBEncoding; r.toneMapping = T.ACESFilmicToneMapping; r.toneMappingExposure = .86;
      r.shadowMap.enabled = true; r.shadowMap.type = T.PCFSoftShadowMap;
      this.s = new T.Scene(); this.s.environment = ambiente(r); this.root = new T.Group(); this.s.add(this.root);
      this.cam = new T.PerspectiveCamera(30, 1, .1, 100); this.t = 0; this.yaw = tipo === 'loja' ? -.24 : -.35; this.yawT = this.yaw; this.mx = this.my = 0; this.tipo = tipo; this.ticks = []; this.hits = []; this.fc = 0;
      this.s.add(new T.HemisphereLight('#e9fff8', '#6b3a2c', .35));
      const k = new T.DirectionalLight('#fff0d8', 2.5); k.position.set(4.5, 8, 6); k.castShadow = true; k.shadow.mapSize.set(1536, 1536); k.shadow.bias = -.0006; k.shadow.normalBias = .02; k.shadow.radius = 5;
      const q = tipo === 'loja' ? 6.5 : 2; Object.assign(k.shadow.camera, { left: -q, right: q, top: q, bottom: -q, near: 1, far: 24 }); this.s.add(k);
      const rim = new T.DirectionalLight('#8fe0ff', .9); rim.position.set(-6, 4, -4); this.s.add(rim);
      tipo === 'loja' ? this.loja() : this.busto(); this.part(); this.events();
      this.ro = new ResizeObserver(() => this.size()); this.ro.observe(cv); this.size();
      this.vis = true; this.io = new IntersectionObserver(e => { this.vis = e[0].isIntersecting; if (this.vis) this.go(); }); this.io.observe(cv); this.go();
    }
    size() {
      const w = this.cv.clientWidth, h = this.cv.clientHeight; if (!w || !h) return; this.r.setSize(w, h, false); const a = this.cam.aspect = w / h;
      if (this.tipo === 'loja') { const larg = w > 780; const d = Math.max(13.5, (larg ? 16.5 / Math.min(1, a / 1.55) : 17.2 / Math.min(a, 1.25))); this.cam.position.set(0, 4.6, d); this.cam.lookAt(0, larg ? 1.7 : 2.15, 0); larg ? this.cam.setViewOffset(w, h, -w * .19, 0, w, h) : this.cam.clearViewOffset(); }
      else { this.cam.position.set(0, .3, 5.4 / Math.min(1, a)); this.cam.lookAt(0, -.12, 0); }
      this.cam.updateProjectionMatrix(); this.draw();
    }
    draw() { this.r.render(this.s, this.cam); }
    go() { if (this.run) return; this.run = true; let l = performance.now(); const f = n => { if (!this.vis || !this.cv.isConnected || !this.cv.clientWidth) { this.run = false; return; } const ms = n - l, dt = Math.min(.05, ms / 1000); l = n; if (!this.leve && ms < 400) { this.fm = (this.fm || 16) * .95 + ms * .05; if (++this.fc > 60 && this.fm > 38) { this.leve = true; this.r.setPixelRatio(1); this.r.shadowMap.autoUpdate = false; this.r.shadowMap.needsUpdate = true; this.size(); } } if (this.leve && (this.fk = (this.fk || 0) + 1) % 4 === 0) this.r.shadowMap.needsUpdate = true; if (!still.matches) this.t += dt; this.step(still.matches ? 0 : dt); this.draw(); requestAnimationFrame(f); }; requestAnimationFrame(f); }
    step(dt) {
      if (this.tipo !== 'loja' && !this.drag && !still.matches) this.yawT += Math.sin(this.t * .6) * .002;
      this.yaw += (this.yawT - this.yaw) * .12; this.root.rotation.y = this.yaw; this.ticks.forEach(f => f(this.t, dt)); this.stepPart(dt);
    }
    events() {
      let x0, moved; const c = this.cv;
      c.addEventListener('pointerdown', e => { this.drag = true; x0 = e.clientX; moved = 0; });
      addEventListener('pointermove', e => { const b = c.getBoundingClientRect(); this.mx = Math.max(-1, Math.min(1, (e.clientX - b.left) / b.width * 2 - 1)); this.my = Math.max(-1, Math.min(1, 1 - (e.clientY - b.top) / b.height * 2)); if (!this.drag) return; const d = e.clientX - x0; x0 = e.clientX; moved += Math.abs(d); this.yawT += d * .008; if (this.tipo === 'loja') this.yawT = Math.max(-1.05, Math.min(.75, this.yawT)); });
      addEventListener('pointerup', e => { if (this.drag && moved < 6 && e.target === c) this.tap(e); this.drag = false; }); addEventListener('pointercancel', () => this.drag = false);
    }
    tap(e) { const b = this.cv.getBoundingClientRect(), rc = new T.Raycaster(); rc.setFromCamera({ x: (e.clientX - b.left) / b.width * 2 - 1, y: 1 - (e.clientY - b.top) / b.height * 2 }, this.cam); for (const h of this.hits) if (rc.intersectObject(h.o, false).length) return h.f(); }
    hit(o, w, h, d, f) { const m = new T.Mesh(new T.BoxGeometry(w, h, d), new T.MeshBasicMaterial({ visible: false })); o.add(m); this.hits.push({ o: m, f }); return m; }
    part() { this.pn = 70; this.pm = new T.InstancedMesh(CUBE, MAT.hair, this.pn); this.pm.frustumCulled = false; this.pm.castShadow = true; this.pd = Array.from({ length: this.pn }, () => ({ l: 0, p: new T.Vector3(), v: new T.Vector3(), r: 0 })); m4.makeScale(0, 0, 0); for (let i = 0; i < this.pn; i++) { this.pm.setMatrixAt(i, m4); this.pm.setColorAt(i, col.set('#222')); } this.root.add(this.pm); this.pi = 0; }
    burst(pos, c, n = 45) { if (still.matches) return; for (let i = 0; i < n; i++) { const k = this.pi++ % this.pn, p = this.pd[k]; p.l = 1.6; p.r = Math.random() * 6; p.p.copy(pos).add(new T.Vector3((Math.random() - .5) * 1.3, Math.random() * .7, (Math.random() - .5) * 1.3)); p.v.set((Math.random() - .5) * 3, 1.5 + Math.random() * 2.5, (Math.random() - .2) * 2.5); this.pm.setColorAt(k, col.set(c).multiplyScalar(.8 + Math.random() * .6)); } this.pm.instanceColor.needsUpdate = true; }
    stepPart(dt) { const q = new T.Quaternion(), e = new T.Euler(), s = new T.Vector3(); this.pd.forEach((p, i) => { if (p.l <= 0) return; p.l -= dt; p.v.y -= 9 * dt; p.p.addScaledVector(p.v, dt); const ch = this.tipo === 'loja' ? .05 : -3; if (p.p.y < ch) { p.p.y = ch; p.v.multiplyScalar(.2); } s.setScalar(p.l > 0 ? .1 * Math.min(1, p.l * 2) : 0); q.setFromEuler(e.set(p.r + p.l * 4, p.r, p.l * 3)); m4.compose(p.p, q, s); this.pm.setMatrixAt(i, m4); }); this.pm.instanceMatrix.needsUpdate = true; }

    busto() {
      this.head = new Cabeca({}); this.root.add(this.head); this.head.position.y = .15;
      this.nk = block(.62, .6, .56, '#c98a63', 'skin', 0, -.68, -.02); this.root.add(this.nk); const v = .13; const cape = new Cells();
      for (let y = 0; y < 6; y++) { const w = 6 + Math.min(4, (5 - y) * 1.6 | 0); cape.box(-w, y, -4, w * 2, 1, 8, (x) => ((x % 6) + 6) % 6 < 3 ? '#b3202f' : '#fbf5ea'); }
      const c = cape.mesh(v, 'clay'); c.position.set(.06, -1.62, 0); this.root.add(c);
      this.ticks.push(t => { this.head.tick(t, this.mx, this.my); this.head.position.y = .15 + Math.sin(t * 1.6) * .012; });
    }
    estilo(o, festa) { this.head.look(o); this.nk.material.color.set(this.head.op.pele); if (festa) this.burst(new T.Vector3(0, .8, 0), this.head.op.cabelo); }

    loja() {
      const R = this.root, W = '#fbf5ea', RED = '#b3202f', INK = '#1d3b45', TEAL = '#2f8f8b';
      const fl = new Cells(); fl.box(-9, 0, -7, 18, 1, 11, (x, y, z) => (Math.floor(x / 2) + Math.floor(z / 2)) & 1 ? W : INK); const f = fl.mesh(.5, 'glaze', .03); f.position.set(.25, -.25, .25); R.add(f);
      const base = new Cells(); base.box(-9, 0, -7, 18, 1, 11, '#7a4a30'); const bm = base.mesh(.5, 'clay'); bm.position.set(.25, -.75, .25); R.add(bm);
      const wl = new Cells(); wl.box(-9, 0, -8, 18, 10, 1, (x, y) => y < 3 ? '#8a5334' : y === 3 ? W : TEAL).box(-10, 0, -8, 1, 10, 7, (x, y) => y < 3 ? '#8a5334' : y === 3 ? W : TEAL); const w = wl.mesh(.5, 'glaze', .07); w.position.set(.25, .25, .25); R.add(w);
      // espelho com lâmpadas
      const g = new T.Group(); g.position.set(1.1, 2.95, -3.42); R.add(g); g.add(block(3.1, 2.3, .14, '#e7b45a', 'metal', 0, 0, 0));
      const mir = new T.Mesh(new T.PlaneGeometry(2.6, 1.8), new T.MeshStandardMaterial({ color: '#dff4f2', metalness: 1, roughness: .06, envMapIntensity: 1.25 })); mir.position.z = .08; g.add(mir);
      const bm2 = new T.MeshStandardMaterial({ color: '#fff', emissive: '#ffdf9e', emissiveIntensity: 1.6 }); this.bulbs = bm2; const bg = new T.SphereGeometry(.085, 16, 12);
      for (let i = 0; i < 7; i++) for (const s of [-1, 1]) { const b = new T.Mesh(bg, bm2); b.position.set(-1.38 + i * .46, s * 1.02, .13); g.add(b); }
      const pl = new T.PointLight('#ffd08a', 1.1, 7, 1.6); pl.position.set(1.1, 3.6, -2.4); R.add(pl);
      // bancada e produtos
      R.add(block(3.6, .2, .85, '#5b3322', 'glaze', 1.1, 1.35, -3)); R.add(block(3.3, 1.15, .65, '#8a5334', 'clay', 1.1, .7, -3.05));
      [['#b3202f', .5], ['#fbf5ea', .36], ['#ffc83d', .3], ['#1d3b45', .55], ['#e2725b', .38], ['#fbf5ea', .5]].forEach(([c, h], i) => { const x = -.3 + i * .5; R.add(block(.24, h, .24, c, 'glaze', x, 1.45 + h / 2, -2.95)); R.add(block(.13, .1, .13, '#d9dde0', 'metal', x, 1.5 + h, -2.95)); });
      // poste de barbeiro
      const pg = new T.Group(); pg.position.set(-3.5, 0, -2.4); R.add(pg); const cx = document.createElement('canvas'); cx.width = cx.height = 128; const q = cx.getContext('2d'); q.fillStyle = '#fff'; q.fillRect(0, 0, 128, 128);
      ['#c01f30', '#fff', '#1c4f9c', '#fff'].forEach((c, i) => { q.fillStyle = c; for (let k = -1; k < 2; k++) { q.beginPath(); const y = i * 32 + k * 128; q.moveTo(0, y); q.lineTo(128, y + 128); q.lineTo(128, y + 160); q.lineTo(0, y + 32); q.fill(); } });
      const tx = new T.CanvasTexture(cx); tx.wrapS = tx.wrapT = T.RepeatWrapping; tx.encoding = T.sRGBEncoding; tx.repeat.set(1, 1.6); const cy = new T.Mesh(new T.CylinderGeometry(.3, .3, 1.9, 28), new T.MeshPhysicalMaterial({ map: tx, roughness: .15, clearcoat: 1, clearcoatRoughness: .03 })); cy.position.y = 2; cy.castShadow = true; pg.add(cy);
      [[.95, .2, .95, .1], [.3, .9, .3, .6], [.8, .18, .8, 1], [.8, .18, .8, 3], [.45, .16, .45, 3.16]].forEach(([a, b, c, y]) => pg.add(block(a, b, c, '#dfe3e6', 'metal', 0, y, 0))); this.spin = .22; this.ticks.push((t, dt) => { tx.offset.y -= dt * this.spin; this.spin += (.22 - this.spin) * dt * .8; });
      const ph = this.hit(pg, 1.1, 3.4, 1.1, () => { this.spin = 3; }); ph.position.y = 1.7;
      // cadeira + cliente
      const ch = this.chair = new T.Group(); ch.position.set(.9, 0, .1); R.add(ch); const V = .16;
      ch.add(block(1.3, .14, 1.3, '#dfe3e6', 'metal', 0, .08, 0), block(.34, .7, .34, '#dfe3e6', 'metal', 0, .45, 0));
      const le = new Cells(); le.box(-5, 0, -5, 10, 2, 11, RED).box(-5, 2, -6, 10, 11, 2, RED); const lm = le.mesh(V, 'leather', .06); lm.position.set(.08, .9, 0); ch.add(lm);
      for (const s of [-1, 1]) ch.add(block(.2, .16, 1.5, '#dfe3e6', 'metal', s * .98, 1.62, 0), block(.26, .1, 1.1, '#6e121d', 'leather', s * .98, 1.74, .1), block(.12, .6, .12, '#dfe3e6', 'metal', s * .98, 1.3, .3));
      ch.add(block(1, .1, .5, '#dfe3e6', 'metal', 0, .42, 1.25));
      const cp = new Cells(); for (let y = 0; y < 9; y++) { const wx = 6 - (y > 6 ? (y - 6) : 0), dz = y < 4 ? 9 - y : 5; cp.box(-wx, y, -3, wx * 2, 1, dz, x => ((x % 4) + 4) % 4 < 2 ? W : '#cfe9e2'); } const cm = cp.mesh(V, 'clay', .03); cm.position.set(.08, 1.28, 0); ch.add(cm);
      ch.add(block(.3, .55, .3, INK, 'leather', -.32, .72, 1), block(.3, .55, .3, INK, 'leather', .32, .72, 1), block(.34, .18, .5, W, 'clay', -.32, .54, 1.15), block(.34, .18, .5, W, 'clay', .32, .54, 1.15));
      const cl = this.cli = new Cabeca({ corte: 'black', barba: 'cheia', pele: '#8d5836', cabelo: '#17100e' }); cl.position.set(0, 3.36, .05); ch.add(cl); this.ci = 7;
      const hh = this.hit(cl, 1.9, 1.9, 1.7, () => this.corta()); hh.position.y = .1;
      // barbeiro
      const ba = new T.Group(); ba.position.set(-1.45, 0, -.3); ba.rotation.y = .5; R.add(ba);
      const bo = new Cells(); bo.box(-3, 0, -2, 2, 7, 4, INK).box(1, 0, -2, 2, 7, 4, INK).box(-4, 7, -2, 8, 8, 4, (x, y, z) => z === 1 && Math.abs(x + .5) < 3 && y < 13 ? '#5b3322' : W); const bb = bo.mesh(V, 'clay', .04); bb.position.set(.08, .12, 0); ba.add(bb);
      ba.add(block(.42, .2, .75, '#5b2a1c', 'leather', -.3, .1, .12), block(.42, .2, .75, '#5b2a1c', 'leather', .3, .1, .12));
      const bh = this.bar = new Cabeca({ corte: 'topete', barba: 'cavanhaque', pele: '#e3a67e', cabelo: '#6b3418', iris: '#2f6f6b' }); bh.position.set(0, 3.32, .02); ba.add(bh);
      const arm = s => { const a = new T.Group(); a.position.set(s * .78, 2.35, 0); const u = new Cells(); u.box(-1, -5, -1, 2, 6, 2, (x, y) => y < -3 ? '#e3a67e' : W); const m = u.mesh(V, 'skin', .03); a.add(m); const fo = new T.Group(); fo.position.set(0, -.82, 0); const v = new Cells(); v.box(-1, -4, -1, 2, 5, 2, '#e3a67e'); fo.add(v.mesh(V, 'skin', .03)); a.add(fo); a.fo = fo; ba.add(a); return a; };
      const ar = arm(1), al = arm(-1); al.rotation.x = -.35; al.rotation.z = -.12; al.fo.rotation.x = -1.1; ar.rotation.x = -1.75; ar.rotation.z = .3; ar.fo.rotation.x = -.45;
      const sc = new T.Group(); sc.position.set(0, -.8, .05); ar.fo.add(sc); const bl = [-1, 1].map(s => { const g = new T.Group(); g.add(block(.05, .62, .05, '#eef2f4', 'metal', 0, -.3, 0)); const ri = new T.Mesh(new T.TorusGeometry(.085, .025, 8, 18), MAT.metal.clone()); ri.position.set(s * .07, .12, 0); g.add(ri); sc.add(g); return g; });
      al.fo.add(block(.5, .12, .07, '#ffc83d', 'glaze', 0, -.62, .12));
      const bh2 = this.hit(ba, 1.5, 4.2, 1.2, () => { this.hop = 1; }); bh2.position.y = 2;
      this.hop = 0; this.cut = 0;
      this.ticks.push((t, dt) => {
        this.cut = Math.max(0, this.cut - dt); const v = this.cut > 0 ? 22 : 7, o = Math.abs(Math.sin(t * v)) * .34; bl[0].rotation.z = o; bl[1].rotation.z = -o;
        ar.rotation.x = -1.75 + Math.sin(t * 2.1) * .07; bh.rotation.y = .28 + Math.sin(t * .8) * .1; bh.rotation.z = Math.sin(t * 1.1) * .03; ba.position.y = Math.abs(Math.sin(this.hop * Math.PI)) * .5; this.hop = Math.max(0, this.hop - dt * 1.6);
        bh.tick(t + 1.3, this.mx, this.my); cl.tick(t, this.mx, this.my); cl.rotation.y = Math.sin(t * .5) * .1 + this.mx * .12; cl.rotation.x = -this.my * .05; ch.rotation.y = -.08 + this.giro; this.giro *= Math.pow(.04, dt); bm2.emissiveIntensity = 1.5 + Math.sin(t * 3) * .12;
      }); this.giro = 0;
    }
    corta() { this.ci = (this.ci + 5) % CORTES.length; const c = CORTES[this.ci], b = BARBAS[(this.ci * 5 + 1) % BARBAS.length]; const p = new T.Vector3(.9, 3.9, .1); this.burst(p, this.cli.op.cabelo, 60); this.cli.look({ corte: c.id, barba: b.id }); this.cut = 1; this.giro = still.matches ? 0 : Math.PI * 2; this.onCut && this.onCut(c, b); }
    foto(w = 900, h = 900) { const r = this.r, cw = this.cv.clientWidth, ch = this.cv.clientHeight, pr = r.getPixelRatio(); r.setPixelRatio(1); r.setSize(w, h, false); this.cam.clearViewOffset(); this.cam.aspect = w / h; if (this.tipo === 'loja') { this.cam.position.set(.4, 3.6, 11.5); this.cam.lookAt(.1, 2.3, 0); } this.cam.updateProjectionMatrix(); this.draw(); const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); x.fillStyle = '#bfe6dc'; x.fillRect(0, 0, w, h); x.drawImage(this.cv, 0, 0, w, h); r.setPixelRatio(pr); if (cw) this.size(); return c; }
  }
  return { CORTES, BARBAS, by, cresce, cresceB, Palco };
})();
