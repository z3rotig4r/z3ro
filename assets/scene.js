import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js";

/*
  The hero stack in 3D. It lines up with the SVG diagram it replaces:
  same dimetric angle (30° elevation, 45° azimuth), same plate spacing.
  It unfolds once, then keeps every layer working:
  AI fires, security deflects attacks, verification sweeps, infra carries traffic.
  It renders only while the hero is on screen and the tab is visible.
*/

const S = 3;                         // plate half size
const GAP = 1.2247 * S;              // vertical spacing that matches the SVG
const LAYERS = ["ai", "sec", "ver", "inf"];
const WHITE = new THREE.Color("#f3f5ff");
const SIGNAL = new THREE.Color("#ffd60a");
const DIM = new THREE.Color("#7f8fe8");
const VIEW_W = 10.607, VIEW_H = 14.142; // world units mapped to the 300×400 viewBox
const TOP_Y = 1.5 * GAP, BOT_Y = -1.5 * GAP;

const rand = (a, b) => a + Math.random() * (b - a);
const ease = (t) => 1 - Math.pow(1 - t, 3);
const randDir = (v) => {
  const u = rand(-1, 1), th = rand(0, Math.PI * 2), s = Math.sqrt(1 - u * u);
  return v.set(s * Math.cos(th), u, s * Math.sin(th));
};

export function mount(stack) {
  const canvas = stack.querySelector("#gl");
  const art = canvas.parentElement;
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: "low-power" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.25));

  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-VIEW_W / 2, VIEW_W / 2, VIEW_H / 2, -VIEW_H / 2, 0.1, 100);
  const el = THREE.MathUtils.degToRad(30), az = THREE.MathUtils.degToRad(45);
  camera.position.set(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)).multiplyScalar(40);
  camera.lookAt(0, 0, 0);

  /* ---------- materials: every one registered for dimming ---------- */
  const mats = new Map(LAYERS.map((k) => [k, []]));
  const frameMats = [];
  const reg = (layer, m) => {
    m.userData.base = m.opacity;
    (layer ? mats.get(layer) : frameMats).push(m);
    return m;
  };
  const lineMat = (layer, color, opacity) => reg(layer, new THREE.LineBasicMaterial({ color, transparent: true, opacity, depthWrite: false }));
  const dot = (() => {
    const c = document.createElement("canvas");
    c.width = c.height = 32;
    const g = c.getContext("2d");
    const grd = g.createRadialGradient(16, 16, 0, 16, 16, 16);
    grd.addColorStop(0, "rgba(255,255,255,1)");
    grd.addColorStop(0.4, "rgba(255,255,255,0.75)");
    grd.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = grd;
    g.fillRect(0, 0, 32, 32);
    return new THREE.CanvasTexture(c);
  })();
  const glowMat = (layer, size, opacity = 1) => reg(layer, new THREE.PointsMaterial({
    size, map: dot, vertexColors: true, transparent: true, opacity, depthWrite: false,
    sizeAttenuation: false, blending: THREE.AdditiveBlending,
  }));
  const geo = (arr) => new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(arr, 3));
  const points = (layer, n, size, opacity) => {
    const pos = new Float32Array(n * 3), col = new Float32Array(n * 3);
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("color", new THREE.BufferAttribute(col, 3));
    const obj = new THREE.Points(g, glowMat(layer, size, opacity));
    obj.frustumCulled = false;
    return { obj, pos, col, g, dirty() { g.attributes.position.needsUpdate = true; g.attributes.color.needsUpdate = true; } };
  };
  const ring = (layer, radius, color, seg = 40) => {
    const pts = [];
    for (let i = 0; i < seg; i++) {
      const a = (i / seg) * Math.PI * 2;
      pts.push(Math.cos(a) * radius, Math.sin(a) * radius, 0);
    }
    return new THREE.LineLoop(geo(pts), lineMat(layer, color, 1));
  };

  /* ---------- frame: columns with data flowing between layers ---------- */
  const root = new THREE.Group();
  scene.add(root);
  const CORNERS = [[-S, -S], [S, -S], [S, S], [-S, S]];
  {
    const cols = [];
    for (const [x, z] of CORNERS) cols.push(x, TOP_Y, z, x, BOT_Y, z);
    root.add(new THREE.LineSegments(geo(cols), lineMat(null, WHITE, 0.35)));
  }
  const flow = (() => {
    const n = 28, p = points(null, n, 6, 0.95), spd = new Float32Array(n), corner = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      corner[i] = i % 4;
      spd[i] = rand(1.6, 3.4) * (Math.random() < 0.35 ? -1 : 1);
      p.pos[i * 3 + 1] = rand(BOT_Y, TOP_Y);
      (Math.random() < 0.3 ? SIGNAL : WHITE).toArray(p.col, i * 3);
    }
    root.add(p.obj);
    return (dt) => {
      for (let i = 0; i < n; i++) {
        let y = p.pos[i * 3 + 1] - spd[i] * dt;
        if (y < BOT_Y) y = TOP_Y;
        if (y > TOP_Y) y = BOT_Y;
        const [x, z] = CORNERS[corner[i]];
        p.pos[i * 3] = x; p.pos[i * 3 + 1] = y; p.pos[i * 3 + 2] = z;
      }
      p.dirty();
    };
  })();

  /* ---------- layer plates ---------- */
  const groups = {}, plateLines = {};
  LAYERS.forEach((k, i) => {
    const g = new THREE.Group();
    g.userData.y = TOP_Y - i * GAP;
    root.add(g);
    groups[k] = g;
    plateLines[k] = lineMat(k, WHITE.clone(), 0.8);
    g.add(new THREE.LineLoop(geo([-S, 0, -S, S, 0, -S, S, 0, S, -S, 0, S]), plateLines[k]));
    const fill = new THREE.Mesh(new THREE.PlaneGeometry(2 * S, 2 * S), reg(k, new THREE.MeshBasicMaterial({
      color: WHITE, transparent: true, opacity: 0.05, side: THREE.DoubleSide, depthWrite: false,
    })));
    fill.rotation.x = -Math.PI / 2;
    g.add(fill);
  });

  /* ---------- L4 AI: a neural cloud that keeps firing ---------- */
  const ai = (() => {
    const g = groups.ai, N = 560, R = 1.15, cy = 1.35;
    const cloud = new THREE.Group();
    cloud.position.y = cy;
    g.add(cloud);
    const p = points("ai", N, 3.4);
    const base = new Float32Array(N * 3), heat = new Float32Array(N);
    const golden = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < N; i++) {
      const y = 1 - (i / (N - 1)) * 2, r = Math.sqrt(1 - y * y), th = golden * i, k = R * rand(0.78, 1.02);
      base.set([Math.cos(th) * r * k, y * k, Math.sin(th) * r * k], i * 3);
    }
    p.pos.set(base);
    cloud.add(p.obj);
    const seg = [], pairs = [];
    for (let i = 0; i < 220 && pairs.length < 120; i++) {
      const a = (Math.random() * N) | 0, b = (Math.random() * N) | 0;
      const d = Math.hypot(base[a * 3] - base[b * 3], base[a * 3 + 1] - base[b * 3 + 1], base[a * 3 + 2] - base[b * 3 + 2]);
      if (d < 0.8 && a !== b) { pairs.push([a, b]); seg.push(...base.slice(a * 3, a * 3 + 3), ...base.slice(b * 3, b * 3 + 3)); }
    }
    cloud.add(new THREE.LineSegments(geo(seg), lineMat("ai", WHITE, 0.3)));
    // signals travelling along synapses
    const sig = points("ai", 24, 7);
    const sigT = new Float32Array(24).map(() => Math.random()), sigP = new Uint16Array(24).map(() => (Math.random() * pairs.length) | 0);
    cloud.add(sig.obj);
    const core = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.IcosahedronGeometry(0.38, 1)), lineMat("ai", SIGNAL, 1));
    core.position.y = cy;
    g.add(core);
    const orbit = ring("ai", 1.55, WHITE, 64);
    orbit.material.userData.base = 0.35;
    orbit.position.y = cy;
    g.add(orbit);
    const c = new THREE.Color();
    return (t, dt) => {
      cloud.rotation.y = t * 0.25;
      core.rotation.set(t * 0.6, t * 0.9, 0);
      orbit.rotation.set(Math.PI / 2 + Math.sin(t * 0.4) * 0.5, t * 0.5, 0);
      const breathe = 1 + Math.sin(t * 1.4) * 0.04;
      for (let i = 0; i < N; i++) {
        if (Math.random() < 0.004) heat[i] = 1;
        heat[i] = Math.max(0, heat[i] - dt * 1.6);
        const k = breathe + heat[i] * 0.08;
        p.pos[i * 3] = base[i * 3] * k; p.pos[i * 3 + 1] = base[i * 3 + 1] * k; p.pos[i * 3 + 2] = base[i * 3 + 2] * k;
        c.copy(WHITE).lerp(SIGNAL, heat[i]).multiplyScalar(0.55 + heat[i] * 0.45);
        c.toArray(p.col, i * 3);
      }
      p.dirty();
      for (let i = 0; i < 24; i++) {
        sigT[i] += dt * 1.4;
        if (sigT[i] >= 1) {
          heat[pairs[sigP[i]][1]] = 1;
          sigT[i] = 0;
          sigP[i] = (Math.random() * pairs.length) | 0;
        }
        const [a, b] = pairs[sigP[i]], f = sigT[i];
        for (let j = 0; j < 3; j++) sig.pos[i * 3 + j] = (base[a * 3 + j] + (base[b * 3 + j] - base[a * 3 + j]) * f) * breathe;
        SIGNAL.toArray(sig.col, i * 3);
      }
      sig.dirty();
    };
  })();

  /* ---------- L3 SECURITY: attacks hit the shield and bounce off ---------- */
  const sec = (() => {
    const g = groups.sec, cy = 1.3, SH = 1.2;
    const center = new THREE.Vector3(0, cy, 0);
    const shield = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.IcosahedronGeometry(SH, 1)), lineMat("sec", WHITE, 0.55));
    shield.position.copy(center);
    g.add(shield);
    const asset = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.OctahedronGeometry(0.5, 0)), lineMat("sec", SIGNAL, 1));
    asset.position.copy(center);
    g.add(asset);
    const scan = ring("sec", 1.75, SIGNAL, 64);
    scan.material.userData.base = 0.9;
    scan.position.copy(center);
    g.add(scan);
    const ripples = Array.from({ length: 10 }, () => {
      const r = ring("sec", 0.35, SIGNAL, 24);
      r.material.userData.base = 0;
      r.userData.life = 0;
      r.visible = false;
      g.add(r);
      return r;
    });
    let ri = 0;
    const n = 46, p = points("sec", n, 5.5);
    const vel = Array.from({ length: n }, () => new THREE.Vector3());
    const state = new Uint8Array(n), life = new Float32Array(n);
    const v = new THREE.Vector3(), zAxis = new THREE.Vector3(0, 0, 1);
    const spawn = (i, far) => {
      randDir(v);
      v.y = Math.abs(v.y) * 0.7 - 0.15;
      v.normalize();
      const d = far ? rand(2.6, 3.4) : rand(1.6, 3.2);
      p.pos.set([v.x * d, cy + v.y * d, v.z * d], i * 3);
      vel[i].copy(v).multiplyScalar(-rand(1.3, 2.4));
      state[i] = 0;
      DIM.toArray(p.col, i * 3);
    };
    for (let i = 0; i < n; i++) spawn(i, false);
    g.add(p.obj);
    return (t, dt) => {
      shield.rotation.y = t * 0.2;
      asset.rotation.set(t * 0.7, t * 1.1, 0);
      scan.rotation.set(Math.PI / 2 + Math.sin(t * 0.8) * 0.9, 0, t * 0.6);
      for (let i = 0; i < n; i++) {
        const o = i * 3;
        p.pos[o] += vel[i].x * dt; p.pos[o + 1] += vel[i].y * dt; p.pos[o + 2] += vel[i].z * dt;
        v.set(p.pos[o], p.pos[o + 1] - cy, p.pos[o + 2]);
        const d = v.length();
        if (state[i] === 0 && d < SH) {
          v.normalize();
          p.pos.set([v.x * SH, cy + v.y * SH, v.z * SH], o);
          vel[i].copy(v).multiplyScalar(rand(1.2, 2)).add(randDir(new THREE.Vector3()).multiplyScalar(0.5));
          state[i] = 1;
          life[i] = 1;
          const r = ripples[ri++ % ripples.length];
          r.position.set(v.x * SH, cy + v.y * SH, v.z * SH);
          r.quaternion.setFromUnitVectors(zAxis, v);
          r.userData.life = 1;
          r.visible = true;
        } else if (state[i] === 1) {
          life[i] -= dt * 0.9;
          SIGNAL.toArray(p.col, o);
          for (let j = 0; j < 3; j++) p.col[o + j] *= Math.max(0, life[i]);
          if (life[i] <= 0) spawn(i, true);
        }
      }
      p.dirty();
      for (const r of ripples) {
        if (!r.visible) continue;
        r.userData.life -= dt * 1.8;
        if (r.userData.life <= 0) { r.visible = false; continue; }
        const s = 0.3 + (1 - r.userData.life) * 1.6;
        r.scale.set(s, s, s);
        r.material.userData.base = r.userData.life;
      }
    };
  })();

  /* ---------- L2 VERIFY: a gate sweeps, checks, flags defects ---------- */
  const ver = (() => {
    const g = groups.ver, n = 22, h = S * 0.86, N = n * n;
    const p = points("ver", N, 3.4);
    const defect = new Uint8Array(N), lift = new Float32Array(N);
    const reseed = () => { for (let i = 0; i < N; i++) defect[i] = Math.random() < 0.035 ? 1 : 0; };
    reseed();
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      p.pos.set([-h + (2 * h * i) / (n - 1), 0.08, -h + (2 * h * j) / (n - 1)], (i * n + j) * 3);
    }
    g.add(p.obj);
    const gate = new THREE.LineLoop(geo([0, 0, -h - 0.25, 0, 0, h + 0.25, 0, 1.5, h + 0.25, 0, 1.5, -h - 0.25]), lineMat("ver", SIGNAL, 1));
    g.add(gate);
    const beam = new THREE.LineSegments(geo([0, 0.75, -h - 0.25, 0, 0.75, h + 0.25]), lineMat("ver", SIGNAL, 0.6));
    g.add(beam);
    const c = new THREE.Color();
    let sweep = -h - 0.6, lastSweep = sweep;
    return (t, dt) => {
      sweep += dt * 1.7;
      if (sweep > h + 1.6) { sweep = -h - 0.6; reseed(); }
      const wrapped = sweep < lastSweep;
      lastSweep = sweep;
      gate.position.x = beam.position.x = sweep;
      gate.visible = beam.visible = Math.abs(sweep) < h + 0.4;
      for (let k = 0; k < N; k++) {
        const x = p.pos[k * 3], passed = x < sweep, band = Math.max(0, 1 - Math.abs(x - sweep) / 0.5);
        if (wrapped) lift[k] = 0;
        if (band > 0) lift[k] = Math.max(lift[k], band);
        lift[k] = Math.max(0, lift[k] - dt * 1.5);
        p.pos[k * 3 + 1] = 0.08 + lift[k] * 0.45 + Math.sin(t * 2 + x * 1.2 + p.pos[k * 3 + 2]) * 0.03;
        if (passed && defect[k]) c.copy(SIGNAL).multiplyScalar(0.8 + 0.2 * Math.sin(t * 8));
        else if (passed) c.copy(WHITE).multiplyScalar(0.75);
        else c.copy(DIM).multiplyScalar(0.55);
        if (band > 0) c.lerp(SIGNAL, band);
        c.toArray(p.col, k * 3);
      }
      p.dirty();
    };
  })();

  /* ---------- L1 INFRA: racks under load, packets in the aisles ---------- */
  const inf = (() => {
    const g = groups.inf, n = 5, lane = (2 * S * 0.8) / n, B = n * n;
    const unit = new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)).attributes.position.array;
    const V = unit.length / 3;
    const pos = new Float32Array(B * V * 3), col = new Float32Array(B * V * 3);
    const cx = new Float32Array(B), cz = new Float32Array(B), hb = new Float32Array(B), ph = new Float32Array(B), hot = new Float32Array(B);
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const b = i * n + j;
      cx[b] = (i - (n - 1) / 2) * lane; cz[b] = (j - (n - 1) / 2) * lane;
      hb[b] = Math.random() < 0.15 ? rand(1.4, 2) : rand(0.35, 1.2);
      ph[b] = rand(0, Math.PI * 2);
    }
    const rg = new THREE.BufferGeometry();
    rg.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    rg.setAttribute("color", new THREE.BufferAttribute(col, 3));
    const racks = new THREE.LineSegments(rg, reg("inf", new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.85, depthWrite: false })));
    racks.frustumCulled = false;
    g.add(racks);
    const pk = 30, p = points("inf", pk, 5.5), axis = new Uint8Array(pk), lanePos = new Float32Array(pk), spd = new Float32Array(pk);
    const ext = S * 0.85;
    for (let i = 0; i < pk; i++) {
      axis[i] = i % 2;
      lanePos[i] = (((Math.random() * (n + 1)) | 0) - n / 2) * lane;
      spd[i] = rand(1.2, 2.6) * (Math.random() < 0.5 ? -1 : 1);
      p.pos[i * 3 + (axis[i] ? 2 : 0)] = rand(-ext, ext);
      (Math.random() < 0.25 ? SIGNAL : WHITE).toArray(p.col, i * 3);
    }
    g.add(p.obj);
    const c = new THREE.Color();
    let nextHot = 0;
    return (t, dt) => {
      if (t > nextHot) { nextHot = t + rand(0.4, 0.9); hot[(Math.random() * B) | 0] = 1; }
      for (let b = 0; b < B; b++) {
        hot[b] = Math.max(0, hot[b] - dt * 0.7);
        const hgt = hb[b] * (0.75 + 0.25 * Math.sin(t * 1.6 + ph[b])) + hot[b] * 0.5;
        c.copy(WHITE).lerp(SIGNAL, hot[b]).multiplyScalar(0.7 + hot[b] * 0.3);
        for (let v = 0; v < V; v++) {
          const o = (b * V + v) * 3;
          pos[o] = cx[b] + unit[v * 3] * lane * 0.62;
          pos[o + 1] = (unit[v * 3 + 1] + 0.5) * hgt;
          pos[o + 2] = cz[b] + unit[v * 3 + 2] * lane * 0.62;
          c.toArray(col, o);
        }
      }
      rg.attributes.position.needsUpdate = true;
      rg.attributes.color.needsUpdate = true;
      for (let i = 0; i < pk; i++) {
        const o = i * 3, k = o + (axis[i] ? 2 : 0), other = o + (axis[i] ? 0 : 2);
        let x = p.pos[k] + spd[i] * dt;
        if (x > ext) x = -ext;
        if (x < -ext) x = ext;
        p.pos[k] = x; p.pos[other] = lanePos[i]; p.pos[o + 1] = 0.1;
      }
      p.dirty();
    };
  })();

  const tick = [ai, sec, ver, inf];

  /* ---------- state ---------- */
  const dim = Object.fromEntries(LAYERS.map((k) => [k, 1]));
  const dimTo = { ...dim };
  let hl = null, unfold = 0, t = 0, last = 0, raf = 0, onScreen = true;

  function apply() {
    const u = ease(unfold);
    root.rotation.y = (1 - u) * -0.9 + u * Math.sin(t * 0.25) * 0.12;
    LAYERS.forEach((k, i) => {
      const g = groups[k];
      g.position.y = g.userData.y * u;
      const s = 0.35 + 0.65 * ease(Math.min(1, unfold * 1.3 - i * 0.08));
      g.scale.set(s, s, s);
      for (const m of mats.get(k)) m.opacity = m.userData.base * dim[k] * u;
      plateLines[k].color.copy(hl === k ? SIGNAL : WHITE);
    });
    for (const m of frameMats) m.opacity = m.userData.base * u;
  }

  function size() {
    const w = art.clientWidth, h = art.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    const aspect = w / h, viewAspect = VIEW_W / VIEW_H;
    const halfH = aspect >= viewAspect ? VIEW_H / 2 : VIEW_W / 2 / aspect;
    camera.top = halfH; camera.bottom = -halfH;
    camera.left = -halfH * aspect; camera.right = halfH * aspect;
    camera.updateProjectionMatrix();
  }

  function frame(now) {
    raf = 0;
    if (!onScreen || document.hidden) { last = 0; return; }
    const dt = Math.min(0.05, (now - (last || now)) / 1000);
    last = now;
    t += dt;
    if (unfold < 1) unfold = Math.min(1, unfold + dt / 2);
    for (const k of LAYERS) dim[k] += (dimTo[k] - dim[k]) * Math.min(1, dt * 14);
    flow(dt);
    for (const f of tick) f(t, dt);
    apply();
    renderer.render(scene, camera);
    raf = requestAnimationFrame(frame);
  }
  const kick = () => { if (!raf && onScreen && !document.hidden) raf = requestAnimationFrame(frame); };

  stack.addEventListener("stack:hl", (e) => {
    hl = e.detail;
    for (const k of LAYERS) dimTo[k] = !hl || hl === k ? 1 : 0.3;
  });
  new IntersectionObserver(([e]) => { onScreen = e.isIntersecting; kick(); }).observe(art);
  document.addEventListener("visibilitychange", kick);
  new ResizeObserver(() => { size(); renderer.render(scene, camera); }).observe(art);

  size();
  apply();
  renderer.render(scene, camera);
  stack.classList.add("is-3d");
  kick();
}
