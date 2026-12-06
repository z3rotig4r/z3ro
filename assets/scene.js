import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";

/*
  The stack: four layers of a system, top to bottom.
  L4 AI (y=0)  ·  L3 SECURITY (y=-16)  ·  L2 VERIFY (y=-32)  ·  L1 INFRA (y=-48)
  Scrolling moves the camera down through them.
*/

const canvas = document.getElementById("gl");
const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
const small = () => innerWidth < 900;

const C = {
  top: new THREE.Color("#1430d6"),
  bottom: new THREE.Color("#0a1670"),
  white: new THREE.Color("#f3f5ff"),
  signal: new THREE.Color("#ffd60a"),
  faint: new THREE.Color("#8d9cff"),
};
const Y = { ai: 0, sec: -16, ver: -32, inf: -48 };
const FLOOR = -5;

function init() {
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  } catch {
    document.documentElement.classList.add("no-gl");
    canvas.remove();
    return;
  }
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
  renderer.setSize(innerWidth, innerHeight, false);

  const scene = new THREE.Scene();
  scene.background = C.top.clone();
  scene.fog = new THREE.Fog(C.top.clone(), 30, 110);
  const camera = new THREE.PerspectiveCamera(45, innerWidth / innerHeight, 0.1, 300);
  camera.position.set(0, 2, 13);

  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.9, 0.55, 0.32);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  const PR = renderer.getPixelRatio();
  const lite = small();
  const shared = { uTime: { value: 0 }, uPR: { value: PR } };

  /* ---------- helpers ---------- */
  const dot = (() => {
    const c = document.createElement("canvas");
    c.width = c.height = 64;
    const g = c.getContext("2d");
    const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grd.addColorStop(0, "rgba(255,255,255,1)");
    grd.addColorStop(0.35, "rgba(255,255,255,0.85)");
    grd.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = grd;
    g.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c);
  })();
  const additive = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending };
  const lineMat = (color, opacity, blending = THREE.AdditiveBlending) =>
    new THREE.LineBasicMaterial({ color, opacity, ...additive, blending });
  const spriteMat = (size) => new THREE.PointsMaterial({ size, map: dot, vertexColors: true, sizeAttenuation: true, ...additive });
  const rand = (a, b) => a + Math.random() * (b - a);
  const randDir = (v = new THREE.Vector3()) => {
    const u = rand(-1, 1), th = rand(0, Math.PI * 2), s = Math.sqrt(1 - u * u);
    return v.set(s * Math.cos(th), u, s * Math.sin(th));
  };
  function square(half, y, color, opacity) {
    const g = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(-half, y, -half), new THREE.Vector3(half, y, -half),
      new THREE.Vector3(half, y, half), new THREE.Vector3(-half, y, half),
    ]);
    return new THREE.LineLoop(g, lineMat(color, opacity));
  }
  function ring(radius, color, opacity, seg = 160, blending) {
    const pts = [];
    for (let i = 0; i < seg; i++) {
      const a = (i / seg) * Math.PI * 2;
      pts.push(new THREE.Vector3(Math.cos(a) * radius, Math.sin(a) * radius, 0));
    }
    return new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(pts), lineMat(color, opacity, blending));
  }

  /* ---------- the frame: columns + floors ---------- */
  const frame = new THREE.Group();
  scene.add(frame);
  {
    const H = 7.5, top = 6, bottom = Y.inf + FLOOR;
    const pts = [];
    for (const [x, z] of [[-H, -H], [H, -H], [H, H], [-H, H]]) pts.push(x, top, z, x, bottom, z);
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
    frame.add(new THREE.LineSegments(g, lineMat(C.white, 0.22)));
    for (const k in Y) frame.add(square(H, Y[k] + FLOOR, C.white, 0.35));
  }
  // packets running down the columns
  const colPk = (() => {
    const n = 64, H = 7.5, top = 6, bottom = Y.inf + FLOOR;
    const pos = new Float32Array(n * 3), col = new Float32Array(n * 3), spd = new Float32Array(n);
    const corners = [[-H, -H], [H, -H], [H, H], [-H, H]];
    for (let i = 0; i < n; i++) {
      const [x, z] = corners[i % 4];
      pos.set([x, rand(bottom, top), z], i * 3);
      spd[i] = rand(3, 8) * (Math.random() < 0.3 ? -1 : 1);
      (Math.random() < 0.25 ? C.signal : C.white).toArray(col, i * 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("color", new THREE.BufferAttribute(col, 3));
    frame.add(new THREE.Points(g, spriteMat(0.35)));
    return (dt) => {
      for (let i = 0; i < n; i++) {
        let y = pos[i * 3 + 1] - spd[i] * dt;
        if (y < bottom) y = top;
        if (y > top) y = bottom;
        pos[i * 3 + 1] = y;
      }
      g.attributes.position.needsUpdate = true;
    };
  })();

  /* ---------- L4 AI: firing neural cloud ---------- */
  const DISP = /* glsl */ `
    vec3 disp(vec3 p, float t) {
      float n = sin(p.x * 1.4 + t * 0.9) * sin(p.y * 1.2 - t * 0.7) * sin(p.z * 1.3 + t * 0.6);
      return p * (1.0 + n * 0.16);
    }`;
  const ai = new THREE.Group();
  let core;
  ai.position.y = Y.ai;
  scene.add(ai);
  {
    const N = lite ? 2600 : 4400, R = 4;
    const pos = new Float32Array(N * 3), rnd = new Float32Array(N);
    const golden = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < N; i++) {
      const y = 1 - (i / (N - 1)) * 2, r = Math.sqrt(1 - y * y), th = golden * i;
      const jitter = R * (0.82 + Math.random() * 0.2);
      pos.set([Math.cos(th) * r * jitter, y * jitter, Math.sin(th) * r * jitter], i * 3);
      rnd[i] = Math.random();
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("aRand", new THREE.BufferAttribute(rnd, 1));
    ai.add(new THREE.Points(g, new THREE.ShaderMaterial({
      uniforms: { ...shared, uA: { value: C.white }, uB: { value: C.signal } },
      vertexShader: `${DISP}
        uniform float uTime; uniform float uPR; attribute float aRand; varying float vFire;
        void main() {
          vec3 p = disp(position, uTime);
          vFire = smoothstep(0.965, 1.0, sin(aRand * 60.0 + uTime * 1.6));
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = (1.7 + vFire * 4.5) * uPR * (16.0 / -mv.z);
        }`,
      fragmentShader: `
        uniform vec3 uA; uniform vec3 uB; varying float vFire;
        void main() {
          float d = length(gl_PointCoord - 0.5);
          if (d > 0.5) discard;
          float a = smoothstep(0.5, 0.05, d);
          gl_FragColor = vec4(mix(uA, uB, vFire), a * (0.55 + vFire * 0.45));
        }`,
      ...additive,
    })));

    // synapses between close neurons
    const seg = [], segR = [];
    const a = new THREE.Vector3(), b = new THREE.Vector3();
    for (let i = 0; i < N; i += 2) {
      a.fromArray(pos, i * 3);
      let best = -1, bd = 0.95;
      for (let k = 0; k < 28; k++) {
        const j = (Math.random() * N) | 0;
        if (j === i) continue;
        const d = a.distanceTo(b.fromArray(pos, j * 3));
        if (d < bd) { bd = d; best = j; }
      }
      if (best < 0) continue;
      b.fromArray(pos, best * 3);
      seg.push(a.x, a.y, a.z, b.x, b.y, b.z);
      const r = Math.random();
      segR.push(r, r);
    }
    const lg = new THREE.BufferGeometry();
    lg.setAttribute("position", new THREE.Float32BufferAttribute(seg, 3));
    lg.setAttribute("aRand", new THREE.Float32BufferAttribute(segR, 1));
    ai.add(new THREE.LineSegments(lg, new THREE.ShaderMaterial({
      uniforms: { ...shared, uA: { value: C.white }, uB: { value: C.signal } },
      vertexShader: `${DISP}
        uniform float uTime; attribute float aRand; varying float vFire;
        void main() {
          vFire = smoothstep(0.9, 1.0, sin(aRand * 80.0 + uTime * 2.2));
          gl_Position = projectionMatrix * modelViewMatrix * vec4(disp(position, uTime), 1.0);
        }`,
      fragmentShader: `
        uniform vec3 uA; uniform vec3 uB; varying float vFire;
        void main() { gl_FragColor = vec4(mix(uA, uB, vFire), 0.12 + vFire * 0.85); }`,
      ...additive,
    })));

    core = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.IcosahedronGeometry(1.05, 1)), lineMat(C.signal, 1, THREE.NormalBlending));
    ai.add(core);
    for (const [r, rx, ry] of [[5.3, 1.2, 0.2], [5.8, 0.4, 1.0], [6.3, 1.7, -0.6]]) {
      const o = ring(r, C.white, 0.3);
      o.rotation.set(rx, ry, 0);
      o.userData.spin = rand(0.08, 0.2) * (Math.random() < 0.5 ? -1 : 1);
      ai.add(o);
    }
  }

  /* ---------- L3 SECURITY: shield under fire ---------- */
  const sec = new THREE.Group();
  sec.position.y = Y.sec;
  scene.add(sec);
  const SH = 4.35;
  const shield = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.IcosahedronGeometry(SH, 2)), lineMat(C.white, 0.42));
  sec.add(shield);
  const asset = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.OctahedronGeometry(1.5, 0)), lineMat(C.signal, 1, THREE.NormalBlending));
  sec.add(asset);
  const scanner = new THREE.Mesh(new THREE.TorusGeometry(5.7, 0.03, 6, 220), new THREE.MeshBasicMaterial({ color: C.signal, transparent: true, depthWrite: false }));
  sec.add(scanner);
  const ripples = Array.from({ length: 14 }, () => {
    const r = ring(1, C.signal, 0, 48, THREE.NormalBlending);
    r.visible = false;
    r.userData.life = 0;
    sec.add(r);
    return r;
  });
  let rippleIdx = 0;
  const attack = (() => {
    const n = lite ? 90 : 150;
    const pos = new Float32Array(n * 3), col = new Float32Array(n * 3);
    const vel = Array.from({ length: n }, () => new THREE.Vector3());
    const phase = new Uint8Array(n), life = new Float32Array(n);
    const v = new THREE.Vector3(), z = new THREE.Vector3(0, 0, 1);
    const spawn = (i) => {
      randDir(v);
      const p = v.clone().multiplyScalar(rand(11, 18));
      pos.set([p.x, p.y, p.z], i * 3);
      vel[i].copy(v).multiplyScalar(-rand(4, 7.5)).add(randDir(new THREE.Vector3()).multiplyScalar(0.6));
      phase[i] = 0;
      C.faint.toArray(col, i * 3);
    };
    for (let i = 0; i < n; i++) {
      spawn(i);
      const k = rand(0, 1);
      pos[i * 3] *= k + 0.3; pos[i * 3 + 1] *= k + 0.3; pos[i * 3 + 2] *= k + 0.3;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("color", new THREE.BufferAttribute(col, 3));
    sec.add(new THREE.Points(g, spriteMat(0.3)));
    return (dt) => {
      for (let i = 0; i < n; i++) {
        const o = i * 3;
        pos[o] += vel[i].x * dt; pos[o + 1] += vel[i].y * dt; pos[o + 2] += vel[i].z * dt;
        v.set(pos[o], pos[o + 1], pos[o + 2]);
        const d = v.length();
        if (phase[i] === 0 && d < SH) {
          // hit: deflect outward, flash a ripple on the shield
          const nrm = v.normalize();
          pos.set([nrm.x * SH, nrm.y * SH, nrm.z * SH], o);
          vel[i].copy(nrm).multiplyScalar(rand(3, 5)).add(randDir(new THREE.Vector3()).multiplyScalar(1.2));
          phase[i] = 1;
          life[i] = 1;
          const r = ripples[rippleIdx++ % ripples.length];
          r.position.copy(nrm).multiplyScalar(SH);
          r.quaternion.setFromUnitVectors(z, nrm);
          r.userData.life = 1;
          r.visible = true;
        } else if (phase[i] === 1) {
          life[i] -= dt * 0.9;
          C.signal.toArray(col, o);
          col[o] *= life[i]; col[o + 1] *= life[i]; col[o + 2] *= life[i];
          if (life[i] <= 0) spawn(i);
        } else if (d > 24) {
          spawn(i);
        }
      }
      g.attributes.position.needsUpdate = true;
      g.attributes.color.needsUpdate = true;
      for (const r of ripples) {
        if (!r.visible) continue;
        r.userData.life -= dt * 1.6;
        if (r.userData.life <= 0) { r.visible = false; continue; }
        const s = 0.15 + (1 - r.userData.life) * 1.4;
        r.scale.set(s, s, s);
        r.material.opacity = r.userData.life;
      }
    };
  })();

  /* ---------- L2 VERIFY: sweep across the grid ---------- */
  const ver = new THREE.Group();
  ver.position.y = Y.ver;
  scene.add(ver);
  const SW = 7.2;
  const verU = { ...shared, uSweep: { value: -SW }, uDim: { value: C.faint }, uA: { value: C.white }, uB: { value: C.signal } };
  {
    const n = lite ? 56 : 76, step = (SW * 2) / (n - 1);
    const pos = new Float32Array(n * n * 3), rnd = new Float32Array(n * n);
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const k = i * n + j;
      pos.set([-SW + i * step, 0, -SW + j * step], k * 3);
      rnd[k] = Math.random();
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("aRand", new THREE.BufferAttribute(rnd, 1));
    const pts = new THREE.Points(g, new THREE.ShaderMaterial({
      uniforms: verU,
      vertexShader: `
        uniform float uTime; uniform float uPR; uniform float uSweep;
        uniform vec3 uDim; uniform vec3 uA; uniform vec3 uB;
        attribute float aRand; varying vec3 vCol; varying float vAlpha;
        void main() {
          vec3 p = position;
          float passed = step(p.x, uSweep);
          float band = 1.0 - smoothstep(0.0, 0.7, abs(p.x - uSweep));
          float defect = step(0.975, aRand) * (1.0 - passed);
          p.y += sin(p.x * 0.7 + uTime * 1.1) * cos(p.z * 0.6 + uTime * 0.8) * 0.35 + band * 0.9;
          vCol = mix(uDim, uA, passed);
          vCol = mix(vCol, uB, max(band, defect));
          vAlpha = 0.35 + passed * 0.45 + band * 0.5 + defect * 0.6;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = (1.3 + passed * 0.9 + band * 3.0 + defect * 3.5) * uPR * (16.0 / -mv.z);
        }`,
      fragmentShader: `
        varying vec3 vCol; varying float vAlpha;
        void main() {
          float d = length(gl_PointCoord - 0.5);
          if (d > 0.5) discard;
          gl_FragColor = vec4(vCol, smoothstep(0.5, 0.05, d) * vAlpha);
        }`,
      ...additive,
    }));
    pts.position.y = -2;
    ver.add(pts);
    ver.add(square(SW + 0.3, -2, C.white, 0.4));
  }
  const gate = (() => {
    const g = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, -2.4, -SW - 0.4), new THREE.Vector3(0, -2.4, SW + 0.4),
      new THREE.Vector3(0, 1.2, SW + 0.4), new THREE.Vector3(0, 1.2, -SW - 0.4),
    ]);
    const m = new THREE.LineLoop(g, lineMat(C.signal, 1, THREE.NormalBlending));
    ver.add(m);
    return m;
  })();

  /* ---------- L1 INFRA: racks and packets ---------- */
  const inf = new THREE.Group();
  inf.position.y = Y.inf;
  scene.add(inf);
  const LANE = 1.7, NB = 8;
  {
    const box = new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)).attributes.position.array;
    const pos = [], top = [], hgt = [], seed = [];
    for (let i = 0; i < NB; i++) for (let j = 0; j < NB; j++) {
      const cx = (i - (NB - 1) / 2) * LANE, cz = (j - (NB - 1) / 2) * LANE;
      const h = Math.random() < 0.15 ? rand(3, 5) : rand(0.6, 2.4);
      const s = Math.random();
      for (let v = 0; v < box.length; v += 3) {
        pos.push(cx + box[v] * 1.05, box[v + 1] + 0.5, cz + box[v + 2] * 1.05);
        top.push(box[v + 1] > 0 ? 1 : 0);
        hgt.push(h);
        seed.push(s);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("aTop", new THREE.Float32BufferAttribute(top, 1));
    g.setAttribute("aH", new THREE.Float32BufferAttribute(hgt, 1));
    g.setAttribute("aSeed", new THREE.Float32BufferAttribute(seed, 1));
    const racks = new THREE.LineSegments(g, new THREE.ShaderMaterial({
      uniforms: { ...shared, uA: { value: C.white }, uB: { value: C.signal } },
      vertexShader: `
        uniform float uTime; attribute float aTop; attribute float aH; attribute float aSeed;
        varying float vHot; varying float vTop;
        void main() {
          vec3 p = position;
          float h = aH * (0.8 + 0.2 * sin(uTime * 0.9 + aSeed * 6.2831));
          p.y *= h;
          vHot = step(0.9, fract(sin(aSeed * 91.7 + floor(uTime * 0.6 + aSeed)) * 43758.5));
          vTop = aTop;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: `
        uniform vec3 uA; uniform vec3 uB; varying float vHot; varying float vTop;
        void main() { gl_FragColor = vec4(mix(uA, uB, vHot), 0.35 + vTop * 0.45 + vHot * 0.2); }`,
      ...additive,
    }));
    racks.position.y = FLOOR;
    inf.add(racks);
    const grid = new THREE.GridHelper(NB * LANE, NB, C.white, C.white);
    grid.material.opacity = 0.18;
    grid.material.transparent = true;
    grid.material.depthWrite = false;
    grid.position.set(0, FLOOR + 0.01, 0);
    inf.add(grid);
  }
  const packets = (() => {
    const n = lite ? 70 : 120, ext = (NB / 2) * LANE;
    const pos = new Float32Array(n * 3), col = new Float32Array(n * 3);
    const axis = new Uint8Array(n), spd = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      axis[i] = Math.random() < 0.5 ? 0 : 1;
      const lane = (((Math.random() * (NB + 1)) | 0) - NB / 2) * LANE;
      const along = rand(-ext, ext);
      pos.set(axis[i] ? [lane, FLOOR + 0.12, along] : [along, FLOOR + 0.12, lane], i * 3);
      spd[i] = rand(2, 5.5) * (Math.random() < 0.5 ? -1 : 1);
      (Math.random() < 0.18 ? C.signal : C.white).toArray(col, i * 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("color", new THREE.BufferAttribute(col, 3));
    inf.add(new THREE.Points(g, spriteMat(0.32)));
    return (dt) => {
      for (let i = 0; i < n; i++) {
        const o = i * 3 + (axis[i] ? 2 : 0);
        let p = pos[o] + spd[i] * dt;
        if (p > ext) p = -ext;
        if (p < -ext) p = ext;
        pos[o] = p;
      }
      g.attributes.position.needsUpdate = true;
    };
  })();

  /* ---------- camera choreography ---------- */
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  function shots() {
    const xo = small() ? 0 : -5.4;
    const far = small() ? 1.35 : 1;
    return {
      hero: [V(small() ? 0 : -3.4, -0.6, 13.5 * far), V(small() ? 0 : -3.4, -1.6, 0)],
      overview: [V(30, -10, 40 * far), V(small() ? 0 : -9, -22, 0)],
      ai: [V(xo, 2.4, 14 * far), V(xo, 0, 0)],
      sec: [V(xo, Y.sec + 2.4, 15 * far), V(xo, Y.sec, 0)],
      ver: [V(xo, Y.ver + 8, 13 * far), V(xo, Y.ver - 2.5, 0)],
      inf: [V(xo, Y.inf + 4.5, 14.5 * far), V(xo, Y.inf - 3.5, 0)],
      principles: [V(-30, -16, 38), V(0, -22, 0)],
      repos: [V(-26, -36, 34), V(0, -26, 0)],
      contact: [V(4, -66, 26), V(0, -24, 0)],
    };
  }
  let SHOTS = shots();
  const stops = Array.from(document.querySelectorAll("[data-stop]"));
  const targetPos = new THREE.Vector3(), targetLook = new THREE.Vector3(), camWant = new THREE.Vector3();
  const look = new THREE.Vector3(0, 0, 0);
  const smooth = (t) => t * t * (3 - 2 * t);

  function scrollTarget() {
    const mid = scrollY + innerHeight / 2;
    const centers = stops.map((el) => {
      const r = el.getBoundingClientRect();
      return r.top + scrollY + Math.min(r.height, innerHeight * 1.2) / 2;
    });
    let i = 0;
    while (i < centers.length - 1 && mid > centers[i + 1]) i++;
    const j = Math.min(i + 1, centers.length - 1);
    const t = j === i ? 0 : smooth(Math.min(1, Math.max(0, (mid - centers[i]) / (centers[j] - centers[i]))));
    const a = SHOTS[stops[i].dataset.stop], b = SHOTS[stops[j].dataset.stop];
    targetPos.lerpVectors(a[0], b[0], t);
    targetLook.lerpVectors(a[1], b[1], t);
  }

  const mouse = new THREE.Vector2();
  addEventListener("pointermove", (e) => {
    mouse.set(e.clientX / innerWidth - 0.5, e.clientY / innerHeight - 0.5);
  }, { passive: true });

  addEventListener("resize", () => {
    renderer.setSize(innerWidth, innerHeight, false);
    composer.setSize(innerWidth, innerHeight);
    bloom.resolution.set(innerWidth, innerHeight);
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    SHOTS = shots();
  });

  /* ---------- loop ---------- */
  const clock = new THREE.Clock();
  const bg = new THREE.Color();
  let t = 4;
  scrollTarget();
  camera.position.copy(targetPos);
  look.copy(targetLook);

  function frameFn() {
    const dt = Math.min(clock.getDelta(), 0.05);
    if (!reduced) {
      t += dt;
      colPk(dt);
      attack(dt);
      packets(dt);
      ai.rotation.y += dt * 0.08;
      core.rotation.set(t * 0.5, t * 0.7, 0);
      ai.children.forEach((c) => { if (c.userData.spin) c.rotation.z += c.userData.spin * dt; });
      shield.rotation.y += dt * 0.05;
      asset.rotation.set(t * 0.4, t * 0.6, 0);
      scanner.rotation.set(Math.sin(t * 0.5) * 1.2, t * 0.7, Math.cos(t * 0.3) * 0.6);
    }
    shared.uTime.value = t;
    const sweep = ((t * 0.16) % 1.25) * (SW * 2 + 4) - SW - 2;
    verU.uSweep.value = sweep;
    gate.position.x = sweep;
    gate.visible = Math.abs(sweep) < SW + 0.5;

    scrollTarget();
    const k = reduced ? 1 : 1 - Math.pow(0.0025, dt);
    const px = reduced ? 0 : mouse.x * 1.4, py = reduced ? 0 : -mouse.y * 0.9;
    camWant.set(targetPos.x + px, targetPos.y + py, targetPos.z);
    camera.position.lerp(camWant, k);
    look.lerp(targetLook, k);
    camera.lookAt(look);

    const depth = Math.min(1, Math.max(0, -camera.position.y / 52));
    bg.lerpColors(C.top, C.bottom, depth);
    scene.background.copy(bg);
    scene.fog.color.copy(bg);

    composer.render();
  }
  renderer.setAnimationLoop(frameFn);
}

init();
