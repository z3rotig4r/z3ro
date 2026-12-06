import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js";

/*
  The hero stack in 3D. It lines up with the SVG diagram it replaces:
  same dimetric angle (30° elevation, 45° azimuth), same plate spacing.
  It unfolds once, then stops. It redraws only for highlight and resize.
*/

const S = 3;                         // plate half size
const GAP = 1.2247 * S;              // vertical spacing that matches the SVG
const LAYERS = ["ai", "sec", "ver", "inf"];
const WHITE = new THREE.Color("#f3f5ff");
const SIGNAL = new THREE.Color("#ffd60a");
const VIEW_W = 10.607, VIEW_H = 14.142; // world units mapped to the 300×400 viewBox

const rand = (a, b) => a + Math.random() * (b - a);
const ease = (t) => 1 - Math.pow(1 - t, 3);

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

  /* ---------- material registry for dimming ---------- */
  const mats = new Map(LAYERS.map((k) => [k, []]));
  const plateLines = {};
  const reg = (layer, m) => { m.userData.base = m.opacity; mats.get(layer).push(m); return m; };
  const lineMat = (layer, color, opacity) => reg(layer, new THREE.LineBasicMaterial({ color, transparent: true, opacity, depthWrite: false }));
  const dot = (() => {
    const c = document.createElement("canvas");
    c.width = c.height = 32;
    const g = c.getContext("2d");
    const grd = g.createRadialGradient(16, 16, 0, 16, 16, 16);
    grd.addColorStop(0, "rgba(255,255,255,1)");
    grd.addColorStop(0.5, "rgba(255,255,255,0.8)");
    grd.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = grd;
    g.fillRect(0, 0, 32, 32);
    return new THREE.CanvasTexture(c);
  })();
  const pointsMat = (layer, size, opacity = 1) => reg(layer, new THREE.PointsMaterial({
    size, map: dot, vertexColors: true, transparent: true, opacity, depthWrite: false, sizeAttenuation: false,
  }));
  const geo = (arr) => new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(arr, 3));
  const colored = (pos, cols) => geo(pos).setAttribute("color", new THREE.Float32BufferAttribute(cols, 3));

  /* ---------- frame ---------- */
  const root = new THREE.Group();
  scene.add(root);
  const topY = 1.5 * GAP, botY = -1.5 * GAP;
  const cols = [];
  for (const [x, z] of [[-S, -S], [S, -S], [S, S], [-S, S]]) cols.push(x, topY, z, x, botY, z);
  const colMat = new THREE.LineBasicMaterial({ color: WHITE, transparent: true, opacity: 0.35, depthWrite: false });
  const columns = new THREE.LineSegments(geo(cols), colMat);
  root.add(columns);

  /* ---------- layers ---------- */
  const groups = {};
  LAYERS.forEach((k, i) => {
    const g = new THREE.Group();
    g.userData.y = topY - i * GAP;
    root.add(g);
    groups[k] = g;
    const sq = [-S, 0, -S, S, 0, -S, S, 0, S, -S, 0, S];
    plateLines[k] = lineMat(k, WHITE.clone(), 0.8);
    g.add(new THREE.LineLoop(geo(sq), plateLines[k]));
    const fill = new THREE.Mesh(new THREE.PlaneGeometry(2 * S, 2 * S), reg(k, new THREE.MeshBasicMaterial({
      color: WHITE, transparent: true, opacity: 0.05, side: THREE.DoubleSide, depthWrite: false,
    })));
    fill.rotation.x = -Math.PI / 2;
    g.add(fill);
  });

  // L4 AI: neural cloud with a firing core
  {
    const g = groups.ai, N = 520, R = 1.15, pos = [], col = [];
    const golden = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < N; i++) {
      const y = 1 - (i / (N - 1)) * 2, r = Math.sqrt(1 - y * y), th = golden * i, k = R * rand(0.8, 1.02);
      pos.push(Math.cos(th) * r * k, 1.35 + y * k, Math.sin(th) * r * k);
      (Math.random() < 0.08 ? SIGNAL : WHITE).toArray(col, i * 3);
    }
    g.add(new THREE.Points(colored(pos, col), pointsMat("ai", 3.2)));
    const seg = [];
    for (let i = 0; i < 140; i++) {
      const a = (Math.random() * N) | 0, b = (Math.random() * N) | 0;
      const pa = pos.slice(a * 3, a * 3 + 3), pb = pos.slice(b * 3, b * 3 + 3);
      if (Math.hypot(pa[0] - pb[0], pa[1] - pb[1], pa[2] - pb[2]) < 0.75) seg.push(...pa, ...pb);
    }
    g.add(new THREE.LineSegments(geo(seg), lineMat("ai", WHITE, 0.35)));
    const core = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.IcosahedronGeometry(0.38, 1)), lineMat("ai", SIGNAL, 1));
    core.position.y = 1.35;
    g.add(core);
  }

  // L3 SECURITY: shield around a protected asset, with deflected hits
  {
    const g = groups.sec;
    const shield = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.IcosahedronGeometry(1.2, 1)), lineMat("sec", WHITE, 0.6));
    shield.position.y = 1.3;
    g.add(shield);
    const asset = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.OctahedronGeometry(0.5, 0)), lineMat("sec", SIGNAL, 1));
    asset.position.y = 1.3;
    g.add(asset);
    const pos = [], col = [];
    for (let i = 0; i < 60; i++) {
      const v = new THREE.Vector3(rand(-1, 1), rand(-0.3, 1), rand(-1, 1)).normalize();
      const d = i < 14 ? 1.22 : rand(1.7, 2.8);
      pos.push(v.x * d, 1.3 + v.y * d, v.z * d);
      (i < 14 ? SIGNAL : WHITE).toArray(col, i * 3);
    }
    g.add(new THREE.Points(colored(pos, col), pointsMat("sec", 4)));
  }

  // L2 VERIFY: grid checked by a sweeping gate
  {
    const g = groups.ver, n = 22, h = S * 0.86, sweep = 0.25 * h;
    const pos = [], col = [];
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const x = -h + (2 * h * i) / (n - 1), z = -h + (2 * h * j) / (n - 1);
      pos.push(x, 0.08, z);
      const passed = x < sweep, defect = !passed && Math.random() < 0.03;
      (defect ? SIGNAL : WHITE).toArray(col, (i * n + j) * 3);
      if (!passed && !defect) for (let c = 0; c < 3; c++) col[(i * n + j) * 3 + c] *= 0.45;
    }
    g.add(new THREE.Points(colored(pos, col), pointsMat("ver", 3)));
    const gate = [sweep, 0, -h - 0.2, sweep, 0, h + 0.2, sweep, 1.4, h + 0.2, sweep, 1.4, -h - 0.2];
    g.add(new THREE.LineLoop(geo(gate), lineMat("ver", SIGNAL, 1)));
  }

  // L1 INFRA: racks
  {
    const g = groups.inf, n = 5, lane = (2 * S * 0.8) / n;
    const unit = new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)).attributes.position.array;
    const white = [], hot = [];
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const cx = (i - (n - 1) / 2) * lane, cz = (j - (n - 1) / 2) * lane;
      const hgt = Math.random() < 0.15 ? rand(1.6, 2.2) : rand(0.35, 1.3);
      const target = Math.random() < 0.1 ? hot : white;
      for (let v = 0; v < unit.length; v += 3) {
        target.push(cx + unit[v] * lane * 0.62, (unit[v + 1] + 0.5) * hgt, cz + unit[v + 2] * lane * 0.62);
      }
    }
    g.add(new THREE.LineSegments(geo(white), lineMat("inf", WHITE, 0.7)));
    g.add(new THREE.LineSegments(geo(hot), lineMat("inf", SIGNAL, 1)));
  }

  /* ---------- state ---------- */
  const dim = Object.fromEntries(LAYERS.map((k) => [k, 1]));
  const dimTo = { ...dim };
  let hl = null;
  let unfold = 0;
  let raf = 0, last = 0;

  function apply() {
    const u = ease(unfold);
    root.rotation.y = (1 - u) * -0.9;
    LAYERS.forEach((k, i) => {
      const g = groups[k];
      g.position.y = g.userData.y * u;
      const s = 0.35 + 0.65 * ease(Math.min(1, unfold * 1.3 - i * 0.08));
      g.scale.set(s, s, s);
      for (const m of mats.get(k)) m.opacity = m.userData.base * dim[k] * u;
      plateLines[k].color.copy(hl === k ? SIGNAL : WHITE);
    });
    colMat.opacity = 0.35 * u;
  }

  function size() {
    const w = art.clientWidth, h = art.clientHeight;
    renderer.setSize(w, h, false);
    const aspect = w / h, viewAspect = VIEW_W / VIEW_H;
    const halfH = aspect >= viewAspect ? VIEW_H / 2 : VIEW_W / 2 / aspect;
    camera.top = halfH; camera.bottom = -halfH;
    camera.left = -halfH * aspect; camera.right = halfH * aspect;
    camera.updateProjectionMatrix();
  }

  function frame(now) {
    raf = 0;
    const dt = Math.min(0.05, (now - (last || now)) / 1000);
    last = now;
    let busy = false;
    if (unfold < 1) { unfold = Math.min(1, unfold + dt / 2); busy = true; }
    for (const k of LAYERS) {
      const d = dimTo[k] - dim[k];
      if (Math.abs(d) > 0.01) { dim[k] += d * Math.min(1, dt * 14); busy = true; }
      else dim[k] = dimTo[k];
    }
    apply();
    renderer.render(scene, camera);
    if (busy) raf = requestAnimationFrame(frame);
    else last = 0;
  }
  const kick = () => { if (!raf) raf = requestAnimationFrame(frame); };

  stack.addEventListener("stack:hl", (e) => {
    hl = e.detail;
    for (const k of LAYERS) dimTo[k] = !hl || hl === k ? 1 : 0.3;
    kick();
  });
  new ResizeObserver(() => { size(); apply(); renderer.render(scene, camera); }).observe(art);

  size();
  apply();
  renderer.render(scene, camera);
  stack.classList.add("is-3d");
  kick();
}
