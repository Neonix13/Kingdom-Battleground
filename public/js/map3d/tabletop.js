import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries, mergeVertices, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';

// Experimental "war table" look: the battlefield, unchanged, becomes a model on a table inside a commander's tent, and the
// players' generals sit around it. They lean in with a hand on the chin while their player is still planning, sit back once
// the orders are given. Nothing here touches the board: the surroundings are cut to a rectangle, the sky is hidden.
// createTabletop(world, { players: () => [{ id, generalId }], colorOf(id), myId: () => id, isThinking: (id) => bool })
//   -> { set(on), on, view() }

const MODELS = new Set(['ou_ki', 'mou_bu', 'ou_sen', 'ren_pa', 'kan_ki', 'ri_boku', 'kei_sha', 'shi_ba_shou', 'gai_mou', 'go_hou_mei']);
const EMBLEM = { ou_ki: '秦', mou_bu: '秦', ou_sen: '秦', kan_ki: '秦', ri_boku: '趙', kei_sha: '趙', shi_ba_shou: '趙', ren_pa: '趙', go_kei: '魏', go_hou_mei: '魏', gai_mou: '魏' };
const HEAD = /^(brow|eye|hair|head|mouth|mustache|nose|topknot|beard|spike|helm|mask|mane|strand|bun|lock|longHair|scarf|veil)/;
const MARGIN = 3.5; // scenery kept around the board
const DROP = 2.6;   // thickness of the earth under the lowest ground of the cut
// seats around the table, first one = the local player (south, where the camera sits): side and place along it
const SEATS = {
  1: ['S0'], 2: ['S0', 'N0'], 3: ['S0', 'N-', 'N+'], 4: ['S0', 'W0', 'N0', 'E0'], 5: ['S0', 'W0', 'N-', 'N+', 'E0'],
  6: ['S-', 'W0', 'N-', 'N+', 'E0', 'S+'], 7: ['S-', 'W-', 'W+', 'N-', 'N+', 'E0', 'S+'], 8: ['S-', 'W-', 'W+', 'N-', 'N+', 'E-', 'E+', 'S+'],
};
// man units (height 1, saddle at 0): shoulder height, table top above the seat, arm lengths
const SHOULDER = [0.165, 0.315, 0], TABLE_Y = 0.13, L_UP = 0.215, L_FORE = 0.2, HIP_Y = 0.05, FLOOR_Y = -0.5;

// hands (right, left) in the figure's frame, body lean, head pitch
const POSES = {
  chin: { lean: 0.24, head: 0.1, r: [-0.035, 0.31, 0.235], l: [0.07, 0.165, 0.34], pr: [0.3, 0.1, -1], pl: [0, -1, 0] },
  clasp: { lean: 0.2, head: 0.14, r: [-0.03, 0.29, 0.27], l: [0.03, 0.285, 0.275], pr: [1, 0, -0.3], pl: [-1, 0, -0.3] },
  survey: { lean: 0.3, head: 0.2, r: [-0.22, 0.165, 0.39], l: [0.2, 0.165, 0.36], pr: [0, -1, 0], pl: [0, -1, 0] },
  rest: { lean: 0.0, head: -0.03, r: [-0.06, 0.165, 0.3], l: [0.08, 0.165, 0.28], pr: [0, -1, 0], pl: [0, -1, 0] },
};
const THINKING = ['chin', 'clasp', 'survey', 'chin'];

const LIGHTS = 4;
function roomMaterial(shared, kind = 0, opts = {}) {
  return new THREE.ShaderMaterial({
    side: opts.side ?? THREE.FrontSide,
    vertexColors: !!opts.vertexColors,
    defines: { KIND: kind, ...(opts.map ? { MAP: '' } : {}) },
    uniforms: {
      ...shared, uColor: { value: new THREE.Color(opts.color ?? 0xffffff) }, uSpec: { value: opts.spec ?? 0.12 },
      uFade: { value: 1 }, uMap: { value: opts.map || null }, uGrain: { value: new THREE.Vector2(...(opts.grain || [0.012, 0.11])) },
    },
    vertexShader: /* glsl */`
      varying vec3 vW, vN, vC; varying vec2 vUv2;
      void main() {
        vec4 w = modelMatrix * vec4( position, 1.0 );
        vW = w.xyz;
        vN = normalize( mat3( modelMatrix ) * normal );
        vUv2 = uv;
        #ifdef USE_COLOR
          vC = color;
        #else
          vC = vec3( 1.0 );
        #endif
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */`
      uniform vec3 uColor, uLamp[ ${LIGHTS} ], uGlow, uCentre;
      uniform vec4 uTray;
      uniform float uSpec, uFade, uExp, uFlick, uTableY;
      uniform sampler2D uNoise, uMap;
      uniform vec2 uGrain;
      varying vec3 vW, vN, vC; varying vec2 vUv2;
      void main() {
        if ( uFade < 0.999 ) {
          float d = fract( 52.9829189 * fract( dot( floor( gl_FragCoord.xy ), vec2( 0.06711056, 0.00583715 ) ) ) );
          if ( d > uFade ) discard;
        }
        vec3 N = normalize( vN );
        if ( ! gl_FrontFacing ) N = - N;
        vec3 V = normalize( cameraPosition - vW );
        vec3 base = uColor * vC;
        float spec = uSpec, wrap = 0.25;
        #ifdef MAP
          base *= texture2D( uMap, vUv2 ).rgb;
        #endif
        #if KIND == 1
          // lacquered wood: long grain, darker veins
          vec3 a = abs( N );
          vec2 g = a.y > 0.6 ? vW.xz : a.x > a.z ? vW.zy : vW.xy;
          float gr = texture2D( uNoise, g * uGrain ).r, fine = texture2D( uNoise, g * uGrain * vec2( 2.3, 6.1 ) ).g;
          base *= 0.62 + 0.55 * gr + 0.3 * ( fine - 0.5 );
          base *= 1.0 - 0.45 * smoothstep( 0.03, 0.0, abs( gr - 0.5 ) );
          spec *= 0.5 + gr;
        #elif KIND == 2
          // tent cloth: folds and seams between the poles
          float ang = atan( vW.z - uCentre.z, vW.x - uCentre.x );
          float fold = sin( ang * 46.0 + texture2D( uNoise, vec2( ang, vW.y * 0.002 ) ).r * 5.0 );
          base *= 0.6 + 0.26 * fold + 0.4 * texture2D( uNoise, vec2( ang * 1.7, vW.y * 0.006 ) ).g;
          wrap = 0.6;
        #elif KIND == 3
          // earth cut under the scenery: beds of soil, clay and rock
          float n = texture2D( uNoise, vW.xz * 0.05 + vW.y * 0.02 ).r;
          float y = vW.y + n * 1.1;
          float band = texture2D( uNoise, vec2( 0.37, y * 0.13 ) ).r;
          float grit = texture2D( uNoise, vec2( vW.x + vW.z, vW.y ) * 0.35 ).b;
          base = mix( vec3( 0.17, 0.09, 0.045 ), vec3( 0.42, 0.25, 0.13 ), smoothstep( 0.35, 0.65, band ) ) * ( 0.65 + 0.7 * grit );
          base = mix( base, vec3( 0.13, 0.17, 0.05 ), smoothstep( 0.5, 0.1, vUv2.y ) );
          spec = 0.0;
        #endif
        vec3 lit = vec3( 0.16, 0.15, 0.17 ) * ( 0.7 + 0.3 * N.y );
        vec3 warm = vec3( 1.0, 0.76, 0.52 );
        for ( int i = 0; i < ${LIGHTS}; i ++ ) {
          vec3 L = uLamp[ i ] - vW;
          float d2 = dot( L, L );
          L *= inversesqrt( d2 );
          float att = 1.0 / ( 1.0 + d2 / 16000.0 ) * ( 1.0 + 0.07 * sin( uFlick * ( 5.0 + float( i ) ) + float( i ) * 2.1 ) );
          lit += warm * att * max( ( dot( N, L ) + wrap ) / ( 1.0 + wrap ), 0.0 ) * 0.8;
          vec3 H = normalize( L + V );
          lit += warm * att * spec * pow( max( dot( N, H ), 0.0 ), 38.0 ) * 5.0;
        }
        // light coming back from the lit battlefield
        vec3 B = uCentre - vW;
        float bd = length( B );
        lit += uGlow * max( ( dot( N, B / bd ) + 0.35 ) / 1.35, 0.0 ) / ( 1.0 + bd * bd / 7000.0 );
        // below the table it gets dark; soft shadow around the foot of the model
        lit *= mix( 0.5, 1.0, smoothstep( uTableY - 26.0, uTableY - 1.0, vW.y ) );
        #if KIND == 1
          vec2 q = max( max( uTray.xy - vW.xz, vW.xz - uTray.zw ), 0.0 );
          if ( N.y > 0.5 ) lit *= 0.45 + 0.55 * smoothstep( 0.0, 5.0, length( q ) );
        #endif
        lit += warm * 0.22 * pow( 1.0 - max( dot( N, V ), 0.0 ), 3.0 );
        vec3 col = base * lit;
        #if KIND == 4
          col = uColor * vC * ( 1.0 + 0.1 * sin( uFlick * 6.0 + vW.x ) ) * ( 0.75 + 0.6 * max( dot( N, V ), 0.0 ) );
        #endif
        gl_FragColor = vec4( col / uExp, 1.0 );
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

function paint(geo, color) {
  const c = new THREE.Color(color), n = geo.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  geo.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return geo;
}
const at = (geo, x, y, z, rx = 0, ry = 0, rz = 0) => geo.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z));
const box = (w, h, d, x, y, z, color, ...r) => paint(at(new THREE.BoxGeometry(w, h, d).toNonIndexed(), x, y, z, ...r), color);
const cyl = (r0, r1, h, x, y, z, color, seg = 20, ...r) => paint(at(new THREE.CylinderGeometry(r0, r1, h, seg).toNonIndexed(), x, y, z, ...r), color);
const ball = (r, x, y, z, color, sx = 1, sy = 1, sz = 1) => paint(at(new THREE.SphereGeometry(r, 18, 12).scale(sx, sy, sz).toNonIndexed(), x, y, z), color);
const roundBox = (w, d, h, r, bevel) => {
  const s = new THREE.Shape(), x = w / 2 - bevel, y = d / 2 - bevel;
  s.moveTo(-x + r, -y).lineTo(x - r, -y).quadraticCurveTo(x, -y, x, -y + r).lineTo(x, y - r).quadraticCurveTo(x, y, x - r, y)
    .lineTo(-x + r, y).quadraticCurveTo(-x, y, -x, y - r).lineTo(-x, -y + r).quadraticCurveTo(-x, -y, -x + r, -y);
  return new THREE.ExtrudeGeometry(s, { depth: h - 2 * bevel, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 3, curveSegments: 6 })
    .rotateX(-Math.PI / 2).translate(0, bevel - h, 0); // top face at y = 0
};

export function createTabletop(world, { players, colorOf, myId = () => null, isThinking = () => true }) {
  const { scene, renderer, G, bounds: b, controls, camera } = world;
  const P = world.surroundings, hidden = P.sky;
  const loader = new GLTFLoader();
  const root = new THREE.Group();
  root.visible = false;
  scene.add(root);

  const shared = {
    uLamp: { value: [] }, uGlow: { value: new THREE.Color() }, uCentre: { value: new THREE.Vector3(b.BCX, 4, b.BCZ) },
    uTray: { value: new THREE.Vector4() }, uExp: { value: 1 }, uFlick: { value: 0 }, uTableY: { value: 0 }, uNoise: G.uNoise,
  };

  // --- The model: scenery cut along lines of its own grid, earth and water seen in the cut ---
  const line = (v, up) => { let i = 0; while (i < P.SN - 1 && P.axis[i + (up ? 0 : 1)] < v) i++; return i; };
  const i0 = line(b.bx0 - MARGIN - b.BCX, false), i1 = line(b.bx1 + MARGIN - b.BCX, true);
  const j0 = line(b.bz0 - MARGIN - b.BCZ, false), j1 = line(b.bz1 + MARGIN - b.BCZ, true);
  const tray = { x0: b.BCX + P.axis[i0], x1: b.BCX + P.axis[i1], z0: b.BCZ + P.axis[j0], z1: b.BCZ + P.axis[j1] };
  shared.uTray.value.set(tray.x0, tray.z0, tray.x1, tray.z1);
  const TW = tray.x1 - tray.x0, TD = tray.z1 - tray.z0, CX = (tray.x0 + tray.x1) / 2, CZ = (tray.z0 + tray.z1) / 2;
  const inTray = (x, z) => x > tray.x0 - 1e-3 && x < tray.x1 + 1e-3 && z > tray.z0 - 1e-3 && z < tray.z1 + 1e-3;
  const cutIndex = (geo) => {
    const p = geo.attributes.position.array, idx = geo.index.array, out = [];
    const ok = (k) => inTray(p[k * 3], p[k * 3 + 2]);
    for (let i = 0; i < idx.length; i += 3) if (ok(idx[i]) && ok(idx[i + 1]) && ok(idx[i + 2])) out.push(idx[i], idx[i + 1], idx[i + 2]);
    return new THREE.BufferAttribute(new Uint32Array(out), 1);
  };
  const cuts = [P.ground, P.streams].filter(Boolean).map((m) => ({ m, full: m.geometry.index, cut: cutIndex(m.geometry) }));

  // trees, bushes and rocks standing outside the cut are shrunk to nothing while the table is shown
  const outside = [];
  const inFar = (o) => { for (; o; o = o.parent) if (hidden.includes(o)) return true; return false; };
  P.plants.traverse((o) => {
    if (!o.isInstancedMesh || inFar(o)) return;
    const a = o.instanceMatrix.array, list = [];
    for (let i = 0; i < o.count; i++) if (!inTray(a[i * 16 + 12], a[i * 16 + 14])) list.push([i * 16, a.slice(i * 16, i * 16 + 12)]);
    if (list.length) outside.push({ o, list });
  });

  const gp = P.ground.geometry.attributes.position.array;
  const loop = [];
  for (let i = i0; i < i1; i++) loop.push(j0 * P.SN + i);
  for (let j = j0; j < j1; j++) loop.push(j * P.SN + i1);
  for (let i = i1; i > i0; i--) loop.push(j1 * P.SN + i);
  for (let j = j1; j > j0; j--) loop.push(j * P.SN + i0);
  loop.push(loop[0]);
  const tableY = Math.min(...loop.map((k) => gp[k * 3 + 1])) - DROP;
  shared.uTableY.value = tableY;
  {
    const wall = (top, bottom, skip) => {
      const pos = [], uv = [], idx = [];
      loop.forEach((k, n) => {
        const y = top(k), y0 = bottom(k);
        pos.push(gp[k * 3], y, gp[k * 3 + 2], gp[k * 3], y0, gp[k * 3 + 2]);
        uv.push(0, 0, 0, y - y0);
        if (n && !(skip && skip(k) && skip(loop[n - 1]))) { const a = (n - 1) * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
      });
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.setIndex(idx);
      const flat = g.toNonIndexed();
      flat.computeVertexNormals();
      return flat;
    };
    root.add(new THREE.Mesh(wall((k) => gp[k * 3 + 1], () => tableY), roomMaterial(shared, 3, { side: THREE.DoubleSide })));
    const dry = (k) => gp[k * 3 + 1] >= world.WATER_LEVEL;
    root.add(new THREE.Mesh(wall((k) => Math.max(world.WATER_LEVEL, gp[k * 3 + 1]), (k) => gp[k * 3 + 1], dry),
      roomMaterial(shared, 0, { side: THREE.DoubleSide, color: 0x1d6f78, spec: 0.5 })));
  }

  // --- Furniture and tent, laid out for the number of players ---
  let M = 74, tableHalf = { x: 0, z: 0 }, room = null, figures = [], layoutKey = '';
  const glowTex = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const x = c.getContext('2d'), g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,190,110,1)'); g.addColorStop(0.25, 'rgba(255,150,70,.35)'); g.addColorStop(1, 'rgba(255,120,40,0)');
    x.fillStyle = g; x.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(c);
  })();
  const glows = [];
  const glow = (parent, x, y, z, s, o) => {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: o, fog: false }));
    sp.position.set(x, y, z); sp.scale.setScalar(s); sp.userData.o = o;
    glows.push(sp); parent.add(sp);
  };
  const disposeTree = (g) => { g.traverse((o) => { if (o.geometry && !o.isSprite) o.geometry.dispose(); if (o.material) { if (o.material.uniforms?.uMap?.value) o.material.uniforms.uMap.value.dispose(); o.material.dispose(); } }); g.removeFromParent(); };

  function bannerTexture(emblem, color) {
    const c = document.createElement('canvas'); c.width = 256; c.height = 640;
    const x = c.getContext('2d'), col = new THREE.Color(color).multiplyScalar(0.75);
    x.fillStyle = `#${col.getHexString()}`; x.fillRect(0, 0, 256, 640);
    x.strokeStyle = '#c99a45'; x.lineWidth = 10; x.strokeRect(14, 14, 228, 612);
    x.fillStyle = '#f0e2c0'; x.font = '900 190px "Yuji Boku", "Hiragino Mincho ProN", "Noto Serif JP", serif';
    x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(emblem, 128, 300);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    return t;
  }

  function buildRoom() {
    if (room) disposeTree(room);
    glows.length = 0;
    room = new THREE.Group();
    root.add(room);
    const rim = 0.2 * M, floorY = tableY + (FLOOR_Y - TABLE_Y) * M;
    tableHalf = { x: TW / 2 + rim, z: TD / 2 + rim };
    const wood = roomMaterial(shared, 1, { color: 0x66503a, spec: 0.4 }), dark = roomMaterial(shared, 1, { color: 0x4a3324, spec: 0.35, grain: [0.05, 0.02] });
    const top = new THREE.Mesh(roundBox(tableHalf.x * 2, tableHalf.z * 2, 4.2, 5, 0.9), wood);
    top.position.set(CX, tableY, CZ);
    room.add(top);
    const frame = [], F = 1.5;
    for (const s of [-1, 1]) {
      frame.push(box(TW + F * 2, 1.7, F, CX, tableY + 0.85, CZ + s * (TD / 2 + F / 2), 0xffffff), box(F, 1.7, TD, CX + s * (TW / 2 + F / 2), tableY + 0.85, CZ, 0xffffff));
      for (const u of [-1, 1]) frame.push(cyl(3, 3.6, tableY - floorY - 4, CX + s * (tableHalf.x - 8), (tableY - 4 + floorY) / 2, CZ + u * (tableHalf.z - 8), 0xffffff));
    }
    room.add(new THREE.Mesh(mergeGeometries(frame), dark));
    const gold = [];
    for (const s of [-1, 1]) for (const u of [-1, 1]) {
      gold.push(box(5, 2, 0.3, CX + s * (TW / 2 + F - 2.4), tableY + 0.9, CZ + u * (TD / 2 + F), 0xb98a35), box(0.3, 2, 5, CX + s * (TW / 2 + F), tableY + 0.9, CZ + u * (TD / 2 + F - 2.4), 0xb98a35));
    }
    room.add(new THREE.Mesh(mergeGeometries(gold), roomMaterial(shared, 0, { vertexColors: true, spec: 1.2 })));

    const R = Math.max(tableHalf.x, tableHalf.z) + 2.3 * M, high = 3 * M;
    const floor = new THREE.Mesh(new THREE.CircleGeometry(R, 48).rotateX(-Math.PI / 2).translate(CX, floorY, CZ), roomMaterial(shared, 0, { color: 0x7d6a58, spec: 0 }));
    const cloth = new THREE.Mesh(new THREE.CylinderGeometry(R, R, high, 72, 1, true).translate(CX, floorY + high / 2, CZ), roomMaterial(shared, 2, { color: 0xb59a78, side: THREE.BackSide, spec: 0 }));
    const roof = new THREE.Mesh(new THREE.ConeGeometry(R, M, 72, 1, true).translate(CX, floorY + high + M / 2, CZ), roomMaterial(shared, 2, { color: 0x8d7355, side: THREE.BackSide, spec: 0 }));
    const rug = [];
    for (const [r0, r1, c] of [[0, 0.62, 0x6b4742], [0.62, 0.645, 0xc9a25a], [0.645, 0.7, 0x4a5a6a], [0.7, 0.725, 0xc9a25a]]) rug.push(paint(at(new THREE.RingGeometry(R * r0, R * r1, 64).rotateX(-Math.PI / 2).toNonIndexed(), CX, floorY + 0.3, CZ), c));
    room.add(floor, cloth, roof, new THREE.Mesh(mergeGeometries(rug), roomMaterial(shared, 0, { vertexColors: true, spec: 0 })));
    const poles = [];
    for (let i = 0; i < 12; i++) { const a = (i + 0.5) / 12 * Math.PI * 2; poles.push(cyl(2, 2.4, high, CX + Math.cos(a) * (R - 3), floorY + high / 2, CZ + Math.sin(a) * (R - 3), 0xffffff, 10)); }
    room.add(new THREE.Mesh(mergeGeometries(poles), dark));

    // four hanging paper lanterns, above the corners of the table and above the highest camera (it never looks through them)
    const paper = [], caps = [];
    shared.uLamp.value = [];
    for (const [s, u] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const x = CX + s * (tableHalf.x + 0.25 * M), y = Math.max(tableY + 1.3 * M, 122), z = CZ + u * (tableHalf.z + 0.25 * M);
      shared.uLamp.value.push(new THREE.Vector3(x, y, z));
      paper.push(ball(0.13 * M, x, y, z, 0xffffff, 1, 1.12, 1));
      caps.push(cyl(0.06 * M, 0.07 * M, 0.03 * M, x, y + 0.14 * M, z, 0x2a1810), cyl(0.07 * M, 0.06 * M, 0.03 * M, x, y - 0.14 * M, z, 0x2a1810),
        cyl(0.25, 0.25, high, x, y + 0.15 * M + high / 2, z, 0x1a100a, 5), cyl(0.012 * M, 0.02 * M, 0.12 * M, x, y - 0.21 * M, z, 0x9c2418, 8));
      glow(room, x, y, z, 1.0 * M, 0.5);
    }
    room.add(new THREE.Mesh(mergeGeometries(paper), roomMaterial(shared, 4, { color: 0xff9a45 })), new THREE.Mesh(mergeGeometries(caps), roomMaterial(shared, 0, { vertexColors: true })));
  }

  // --- Generals ---
  const files = new Map();
  const loadModel = (gid) => {
    const id = MODELS.has(gid) ? `gen_${gid}_rider` : 'rider';
    if (!files.has(id)) files.set(id, loader.loadAsync(`/assets/models/units/${id}.glb`).then((g) => {
      g.scene.updateMatrixWorld(true);
      const pieces = [];
      g.scene.traverse((o) => {
        if (!o.isMesh) return;
        const m = /^p(\d+)_s(\d+)_t(\d)(?:v(\d+))?_(.*)/.exec(o.name) || /^p(\d+)_s(\d+)_t(\d)(?:v(\d+))?_(.*)/.exec(o.parent?.name || '');
        // generic rider: every kit is in the same file, keep the body, helmet and armour
        if (!m || (id === 'rider' && ![0, 1, 3].includes(+m[2]))) return;
        const geo = o.geometry.clone().applyMatrix4(o.matrixWorld);
        for (const n of Object.keys(geo.attributes)) if (n !== 'position') geo.deleteAttribute(n);
        pieces.push({ part: +m[1], tint: +m[3] ? +(m[4] ?? 100) / 100 : 0, name: m[5], color: o.material.color.clone(), geo: toCreasedNormals(geo.index ? geo.toNonIndexed() : geo, 0.95) });
      });
      return pieces;
    }));
    return files.get(id);
  };

  const _v = new THREE.Vector3(), _d = new THREE.Vector3(), _e = new THREE.Vector3(), _px = new THREE.Vector3(), _pz = new THREE.Vector3(), _m = new THREE.Matrix4(), UP = new THREE.Vector3(0, 1, 0);
  const lerpA = (a, c, k) => a.map((x, i) => x + (c[i] - x) * k);

  function buildFigure(p, pieces, seat) {
    const g = new THREE.Group();
    const color = new THREE.Color(colorOf(p.id) || '#888888');
    { const hsl = color.getHSL({}); color.setHSL(hsl.h, hsl.s * 0.52, hsl.l * 0.8); }
    const mat = roomMaterial(shared, 0, { vertexColors: true, spec: 0.22, side: THREE.DoubleSide });
    const mesh = (list) => { const m = new THREE.Mesh(mergeGeometries(list), mat); return m; };
    const colored = (x) => paint(x.geo.clone(), x.tint ? color.clone().multiplyScalar(x.tint * 0.8) : x.color);
    const pick = (f) => pieces.filter(f).map(colored);
    const isHead = (x) => (x.part === 0 && HEAD.test(x.name) && x.name !== 'neck') || x.name === 'veil';
    const isEye = (x) => x.part === 0 && /^eye/.test(x.name);

    const body = new THREE.Group(), head = new THREE.Group(), eyes = new THREE.Group();
    body.position.y = HIP_Y;
    const trunk = pick((x) => (x.part === 0 || x.part === 7) && !isHead(x) && !/thigh|shin|boot|toe|greave/.test(x.name));
    trunk.forEach((q) => q.translate(0, -HIP_Y, 0));
    if (trunk.length) body.add(mesh(trunk));
    const legs = pick((x) => x.part === 0 && /thigh|shin|boot|toe|greave/.test(x.name));
    if (legs.length) g.add(mesh(legs));
    const NECK = 0.385;
    head.position.set(0, NECK - HIP_Y, 0);
    const skull = pick((x) => isHead(x) && !isEye(x)), eye = pick(isEye);
    skull.forEach((q) => q.translate(0, -NECK, 0));
    if (skull.length) head.add(mesh(skull));
    eyes.position.y = 0.45 - NECK;
    eye.forEach((q) => q.translate(0, -0.45, 0));
    if (eye.length) { eyes.add(mesh(eye)); head.add(eyes); }
    body.add(head);
    g.add(body);

    // arms rebuilt with two bones, so the hands can reach the chin or the table
    const skin = pieces.find((x) => x.name === 'head')?.color || new THREE.Color(0xd6a47a);
    const cuff = pieces.find((x) => /^bracer/.test(x.name))?.color || new THREE.Color(0x4a3020);
    const sleeve = color.clone().multiplyScalar((pieces.find((x) => /^sleeve/.test(x.name))?.tint || 0.85) * 0.8);
    const arm = (side) => {
      const up = mesh([paint(at(new THREE.CapsuleGeometry(0.052, L_UP - 0.02, 5, 14).toNonIndexed(), 0, L_UP / 2, 0), sleeve), ball(0.062, 0, 0, 0, sleeve)]);
      const parts = [cyl(0.04, 0.054, L_FORE * 0.55, 0, L_FORE * 0.26, 0, sleeve, 14), cyl(0.034, 0.041, L_FORE * 0.62, 0, L_FORE * 0.62, 0, cuff, 14), paint(at(new THREE.TorusGeometry(0.0345, 0.0055, 8, 18).rotateX(Math.PI / 2).toNonIndexed(), 0, L_FORE * 0.9, 0), 0xb98a35)];
      // hand: palm, four half-bent fingers, thumb (towards the body)
      parts.push(ball(0.036, 0, L_FORE + 0.028, 0, skin, 0.95, 1.05, 0.55));
      for (let i = 0; i < 4; i++) {
        const x = (i - 1.5) * 0.0165, len = 0.03 - Math.abs(i - 1.4) * 0.004;
        parts.push(paint(at(new THREE.CapsuleGeometry(0.0082, len, 3, 8).toNonIndexed(), x, L_FORE + 0.062, 0.006, 0.45), skin), paint(at(new THREE.CapsuleGeometry(0.0076, len * 0.8, 3, 8).toNonIndexed(), x, L_FORE + 0.082, 0.026, 1.25), skin));
      }
      parts.push(paint(at(new THREE.CapsuleGeometry(0.0095, 0.032, 3, 8).toNonIndexed(), -side * 0.034, L_FORE + 0.036, 0.012, 0.35, 0, side * 0.6), skin));
      const fore = mesh(parts);
      g.add(up, fore);
      return { side, up, fore };
    };
    const arms = [arm(-1), arm(1)];

    // seat, and the general's weapon: long ones stand behind the shoulder, the others lie on the table
    const chair = [box(0.5, 0.04, 0.42, 0, -0.09, -0.06, 0x2c160d), box(0.48, 0.36, 0.03, 0, 0.12, -0.3, 0x3d1d10), box(0.54, 0.045, 0.05, 0, 0.31, -0.3, 0x2c160d)];
    for (const s of [-1, 1]) chair.push(box(0.045, 0.82, 0.045, s * 0.245, -0.09, -0.3, 0x2c160d), box(0.045, 0.4, 0.045, s * 0.225, -0.3, 0.12, 0x2c160d), ball(0.034, s * 0.245, 0.345, -0.3, 0xb98a35));
    g.add(mesh(chair));
    const arma = pick((x) => x.part === 4);
    const mine = seat[0] === 'S';
    const long = arma.length && Math.max(...arma.map((q) => { q.computeBoundingBox(); return q.boundingBox.max.y; })) > 1.1;
    if (arma.length && !(mine && long)) {
      const w = mesh(arma);
      w.geometry.computeBoundingBox();
      const bb = w.geometry.boundingBox;
      if (long) { w.position.set(-0.2, FLOOR_Y - bb.min.y, -0.62); w.rotation.z = 0.05; }
      else { w.geometry.center(); w.geometry.computeBoundingBox(); w.rotation.set(Math.PI / 2, 0, Math.PI / 2 + 0.2); w.position.set(-0.43, TABLE_Y + 0.03, 0.29); }
      g.add(w);
    }
    // personal things on the table
    const cx = 0.4, items = [cyl(0.03, 0.022, 0.045, cx, TABLE_Y + 0.022, 0.29, 0xd8cdb4), cyl(0.026, 0.026, 0.004, cx, TABLE_Y + 0.045, 0.29, 0x5a3a18), cyl(0.045, 0.045, 0.006, cx, TABLE_Y + 0.004, 0.29, 0x2a1810)];
    for (let i = 0; i < 3; i++) items.push(cyl(0.015, 0.015, 0.17, cx + 0.12 + (i === 2 ? 0.016 : i * 0.032), TABLE_Y + (i === 2 ? 0.043 : 0.016), 0.29, [0xd9c69a, 0xcbb587, 0xe3d3ab][i], 10, Math.PI / 2, 0, 0.1 * i));
    g.add(mesh(items));

    const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 1.55), roomMaterial(shared, 0, { map: bannerTexture(EMBLEM[p.generalId] || '将', color), side: THREE.DoubleSide, spec: 0 }));
    flag.position.set(0, 0.42, -1.5);
    if (mine) flag.visible = false;
    else g.add(mesh([cyl(0.014, 0.014, 0.78, 0, 1.21, -1.5, 0x2c160d, 8, 0, 0, Math.PI / 2), cyl(0.012, 0.012, 1.85, -0.4, 0.35, -1.52, 0x2c160d, 8), cyl(0.012, 0.012, 1.85, 0.4, 0.35, -1.52, 0x2c160d, 8)]));
    g.add(flag);

    g.scale.setScalar(M);
    const out = 0.2 * M, spread = { 0: 0, '-': -1, '+': 1 }[seat[1]];
    const y = tableY - TABLE_Y * M;
    if (seat[0] === 'S' || seat[0] === 'N') { const s = seat[0] === 'S' ? 1 : -1; g.position.set(CX + spread * tableHalf.x * 0.48, y, CZ + s * (tableHalf.z + out)); g.rotation.y = s > 0 ? Math.PI : 0; }
    else { const s = seat[0] === 'E' ? 1 : -1; g.position.set(CX + s * (tableHalf.x + out), y, CZ + spread * tableHalf.z * 0.5); g.rotation.y = -s * Math.PI / 2; }
    g.updateMatrixWorld(true);
    root.add(g);
    const seed = (figures.length * 0.37 + 0.2) % 1;
    return { id: p.id, g, body, head, eyes, arms, mats: [mat, flag.material], seed, pose: { ...POSES.rest }, name: 'rest', next: 0, look: new THREE.Vector3(CX, 0, CZ), lookAt: new THREE.Vector3(CX, 0, CZ), lookNext: 0, blink: 2 + seed * 3, fade: 1, yaw: 0, pitch: 0 };
  }

  let building = false;
  async function layout() {
    const list = (players() || []).slice(0, 8);
    const me = list.findIndex((p) => String(p.id) === String(myId()));
    if (me > 0) list.unshift(...list.splice(me, 1));
    const key = list.map((p) => `${p.id}:${p.generalId}:${colorOf(p.id)}`).join('|');
    if (building || (key === layoutKey && room)) return;
    building = true;
    try {
      const models = await Promise.all(list.map((p) => loadModel(p.generalId)));
      for (const f of figures) disposeTree(f.g);
      figures = [];
      M = list.length <= 4 ? 74 : 60;
      buildRoom();
      const seats = SEATS[list.length] || [];
      list.forEach((p, i) => figures.push(buildFigure(p, models[i], seats[i])));
      layoutKey = key;
    } catch (e) {
      console.warn('[tabletop] generals not loaded', e);
      if (!room) buildRoom();
      layoutKey = key;
    } finally { building = false; }
  }

  function solveArm(arm, hand, lean, palm) {
    const [sx, sy] = SHOULDER, h = sy - HIP_Y;
    const S = _v.set(arm.side * sx, HIP_Y + h * Math.cos(lean), h * Math.sin(lean));
    const H = _d.set(hand[0], hand[1], hand[2]).sub(S);
    const reach = Math.min(H.length(), (L_UP + L_FORE) * 0.995);
    H.normalize();
    const along = (L_UP * L_UP - L_FORE * L_FORE + reach * reach) / (2 * reach), off = Math.sqrt(Math.max(0, L_UP * L_UP - along * along));
    // elbow outwards and down
    _e.set(arm.side * 0.75, -1, -0.1).addScaledVector(H, -(arm.side * 0.75 * H.x - H.y - 0.1 * H.z)).normalize();
    const ex = S.x + H.x * along + _e.x * off, ey = S.y + H.y * along + _e.y * off, ez = S.z + H.z * along + _e.z * off;
    arm.up.position.copy(S);
    arm.up.quaternion.setFromUnitVectors(UP, _e.set(ex - S.x, ey - S.y, ez - S.z).normalize());
    arm.fore.position.set(ex, ey, ez);
    _e.set(S.x + H.x * reach - ex, S.y + H.y * reach - ey, S.z + H.z * reach - ez).normalize();
    // the forearm turns so that the palm faces the given way
    _pz.set(palm[0], palm[1], palm[2]).addScaledVector(_e, -(palm[0] * _e.x + palm[1] * _e.y + palm[2] * _e.z)).normalize();
    arm.fore.quaternion.setFromRotationMatrix(_m.makeBasis(_px.crossVectors(_e, _pz), _e, _pz));
  }

  const _seg = new THREE.Vector3(), _c = new THREE.Vector3(), _t = new THREE.Vector3();
  function figureFade(f, eye) {
    // out of the way when the camera is inside the general or looks through them
    _c.set(0, 0.3, 0.05).applyMatrix4(f.g.matrixWorld);
    _t.copy(controls.target);
    _seg.copy(_t).sub(eye);
    const k = Math.max(0, Math.min(1, _c.clone().sub(eye).dot(_seg) / Math.max(1e-6, _seg.lengthSq())));
    return THREE.MathUtils.smoothstep(_t.copy(eye).addScaledVector(_seg, k).distanceTo(_c), 0.3 * M, 0.42 * M);
  }

  function animate(f, dt, t, eye) {
    const thinking = isThinking(f.id);
    if (t > f.next || thinking !== f.wasThinking) {
      f.name = thinking ? THINKING[Math.floor(Math.random() * THINKING.length)] : 'rest';
      f.next = t + 9 + Math.random() * 12;
      f.wasThinking = thinking;
    }
    if (t > f.lookNext) {
      f.lookNext = t + (thinking ? 2.5 : 5) + Math.random() * 4;
      const other = figures.length > 1 && Math.random() < (thinking ? 0.15 : 0.5) ? figures[Math.floor(Math.random() * figures.length)] : null;
      if (other && other !== f) f.lookAt.set(0, 0.42, 0).applyMatrix4(other.g.matrixWorld);
      else f.lookAt.set(b.bx0 + Math.random() * (b.bx1 - b.bx0), 1, b.bz0 + Math.random() * (b.bz1 - b.bz0));
    }
    const to = POSES[f.name], k = 1 - Math.exp(-dt * 1.7), p = f.pose;
    p.lean += (to.lean - p.lean) * k; p.head += (to.head - p.head) * k;
    p.r = lerpA(p.r, to.r, k); p.l = lerpA(p.l, to.l, k);
    p.pr = lerpA(p.pr, to.pr, k); p.pl = lerpA(p.pl, to.pl, k);
    const breath = Math.sin(t * 1.25 + f.seed * 9);
    const lean = p.lean + breath * 0.008;
    f.body.rotation.x = lean;
    f.body.scale.set(1 + breath * 0.006, 1, 1 + breath * 0.012);
    f.look.lerp(f.lookAt, 1 - Math.exp(-dt * 2.4));
    const l = f.g.worldToLocal(_c.copy(f.look));
    const yaw = THREE.MathUtils.clamp(Math.atan2(l.x, Math.max(0.2, l.z)), -0.7, 0.7);
    const pitch = THREE.MathUtils.clamp(Math.atan2(0.42 - l.y, Math.hypot(l.x, l.z)), -0.1, 0.42);
    f.head.rotation.set(pitch - lean * 0.75 + p.head * 0.4, yaw, 0, 'YXZ');
    const ty = Math.sin(t * 0.7 + f.seed * 20) * 0.003;
    solveArm(f.arms[0], [p.r[0], p.r[1] + ty, p.r[2]], lean, p.pr);
    solveArm(f.arms[1], [p.l[0], p.l[1] + ty, p.l[2]], lean, p.pl);
    f.blink -= dt;
    if (f.blink < 0) f.blink = 2.5 + Math.random() * 4;
    f.eyes.scale.y = f.blink < 0.12 ? 0.12 : 1;
    const want = figureFade(f, eye);
    f.fade += (want - f.fade) * Math.min(1, dt * 8);
    f.g.visible = f.fade > 0.02;
    for (const m of f.mats) m.uniforms.uFade.value = f.fade;
  }

  let on = false, acc = 0;
  const enforce = () => { for (const o of hidden) o.visible = false; if (scene.fog) scene.fog.density = 0; };
  const sunCol = new THREE.Color();
  function frame(rawDt, t) {
    if (!on) return;
    const dt = Math.min(rawDt, 0.1);
    enforce();
    if ((acc += dt) > 1) { acc = 0; layout(); }
    shared.uFlick.value = t;
    shared.uExp.value = renderer.toneMappingExposure;
    const dark = G.uFogOn.value > 0.5 ? 0.45 : 1;
    shared.uGlow.value.copy(sunCol.copy(world.sunLight.color)).multiplyScalar(0.75 * dark * (1 - 0.6 * world.timeState.night));
    for (const s of glows) s.material.opacity = s.userData.o * (1 + 0.08 * Math.sin(t * 7 + s.position.x)) / Math.sqrt(renderer.toneMappingExposure);
    const eye = world.viewCamera === camera ? world.renderCamera.position : world.viewCamera.position;
    for (const f of figures) animate(f, dt, t, eye);
  }
  world.frameHooks.push(frame);
  world.qualityHooks.push(() => { if (on) enforce(); });

  const waterRest = { p: P.water.position.clone(), s: P.water.scale.clone() };
  async function set(v) {
    v = !!v;
    if (v === on) return;
    on = v;
    if (on) await layout();
    if (on !== v) return;
    root.visible = on;
    for (const c of cuts) c.m.geometry.setIndex(on ? c.cut : c.full);
    if (on) { P.water.position.set(CX, waterRest.p.y, CZ); P.water.scale.set(TW / P.size, 1, TD / P.size); }
    else { P.water.position.copy(waterRest.p); P.water.scale.copy(waterRest.s); }
    for (const { o, list } of outside) {
      for (const [i, m] of list) if (on) o.instanceMatrix.array.fill(0, i, i + 12); else o.instanceMatrix.array.set(m, i);
      o.instanceMatrix.needsUpdate = true;
    }
    world.setRoom(on ? new THREE.Color(0x0b0705) : null);
    renderer.shadowMap.needsUpdate = true;
  }
  // the whole table and the players around it, from behind the local player
  function view() {
    const d = 2.25 * M, phi = THREE.MathUtils.degToRad(56), th = 0.32;
    const t = new THREE.Vector3(CX, 2, CZ);
    world.flyTo(new THREE.Vector3(CX + d * Math.sin(phi) * Math.sin(th), 2 + d * Math.cos(phi), CZ + d * Math.sin(phi) * Math.cos(th)), t, 1.8);
  }
  return { set, view, get on() { return on; }, get figures() { return figures; } };
}
