/* 알찬랩스 3D 전시관 — 실시간으로 걸어 다니는 화면.
   건물·복도·소품은 Blender 에서 만들고 빛을 미리 구워(lm_*.webp) 왔고, 여기서는 걷기·시점·문·액자 카드만 다룬다.
   좌표: 평면은 (x, y) — y 가 커질수록 건물 안쪽. three.js 에서는 z = -y.  묶기: build.sh */
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { makeNav } from './nav.mjs';
import { initUi } from './ui.mjs';

const Q = new URLSearchParams(location.search), DIR = '3d/', V = '?v=' + (window.GALLERY_V || '1');
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const touch = matchMedia('(pointer: coarse)').matches;
const PI = Math.PI, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), mix = (a, b, t) => a + (b - a) * t;
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
const ease = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
const mark = n => performance.mark('walk:' + n);   // 여는 시간을 잴 때 본다
const photos = () => location.replace('photos.html' + location.hash);

/* ── 그림판: WebGL2 가 없으면 사진 전시관으로 ── */
const canvas = document.getElementById('view');
let renderer;
try { renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false }); }
catch (e) { photos(); throw e; }
canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); photos(); });
renderer.toneMapping = THREE.AgXToneMapping;
renderer.info.autoReset = false;
renderer.debug.checkShaderErrors = Q.has('debug') && Q.has('check');   // 켜면 셰이더마다 답을 기다려 첫 장면이 1초 넘게 늦는다
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(60, 1, .05, 700);
camera.rotation.order = 'YXZ';
const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());

/* ── 받아 오기(진행 막대) ── */
const bar = document.getElementById('veilBar');
const mgr = new THREE.LoadingManager(), FILES = 87;
/* 받아야 할 파일 수를 센다. load() 보다 먼저 걸어 두어야 첫 파일부터 센다. */
let pending = 0, got = 0, asked = 0;
{ const a = mgr.itemStart, b = mgr.itemEnd, show = () => { if (bar) bar.style.transform = 'scaleX(' + clamp(got / Math.max(asked, FILES) * .75, .03, .75) + ')'; };
  mgr.itemStart = u => { pending++; asked++; a(u); }; mgr.itemEnd = u => { pending--; got++; b(u); show(); }; }
const TL = new THREE.TextureLoader(mgr);
/* 그림은 뒤에서 미리 풀어 둔다(ImageBitmap). <img> 로 올리면 첫 장면에서 한 장씩 푸느라 멈춘다. 오래된 사파리는 옛 방식 */
const webkitV = /^((?!chrome|android).)*safari/i.test(navigator.userAgent) ? +(navigator.userAgent.match(/Version\/(\d+)/) || [0, 0])[1] : 99;
const BITMAP = typeof createImageBitmap === 'function' && webkitV >= 17;
const toGpu = t => { renderer.initTexture(t); poke(); };   // 받는 대로 바로 그래픽 카드에 올려, 첫 장면에 몰리지 않게 한다
function image(url, flip) {
  if (!BITMAP) { const t = TL.load(url, toGpu); t.flipY = flip; return t; }
  const t = new THREE.Texture(), L = new THREE.ImageBitmapLoader(mgr); t.flipY = false;
  L.setOptions({ imageOrientation: flip ? 'flipY' : 'none', premultiplyAlpha: 'none', colorSpaceConversion: 'none' }).load(url, b => { t.image = b; t.needsUpdate = true; toGpu(t); }); return t;
}
function tex(name, { rep = 1, srgb = true, flip = false, clampTo = false } = {}) {
  const t = image(DIR + name + '.webp' + V, flip);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  if (clampTo) t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; else { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep, rep); }
  t.anisotropy = aniso; return t;
}
const hdr = n => new HDRLoader(mgr).loadAsync(DIR + n + '.hdr' + V);
const json = n => fetch(DIR + n + '.json' + V).then(r => r.json());

/* ── 재질 ── */
const U = { tMirror: { value: null }, mirrorMat: { value: new THREE.Matrix4() }, mirrorOn: { value: 0 }, mirrorPx: { value: new THREE.Vector2(1, 1) }, tPuddle: { value: null } };
/* 구운 빛이 있는 면: 주변 사진의 난반사는 빼고(이미 구워짐), 어두운 구석은 반사도 줄인다 */
const BAKED = `#include <lights_fragment_maps>
  iblIrradiance = vec3(0.);
  radiance *= clamp(dot(lightMapIrradiance, vec3(.333)) * .55 + .12, 0., 1.);`;
function baked(o, extra) {
  const m = new THREE.MeshStandardMaterial(o);
  m.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <lights_fragment_maps>', BAKED); if (extra) extra(s); };
  m.customProgramCacheKey = () => 'baked' + (extra ? extra.key : '');
  return m;
}
const WPOS = s => {
  s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWp = (modelMatrix * vec4(position, 1.)).xyz;');
  s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp;');
};
/* 바닥: 거울처럼 비친 장면을 거칠기만큼 흐려서 얹는다. wet=1 이면 물웅덩이가 있다 */
function floorFx(wet) {
  const f = s => {
    Object.assign(s.uniforms, U); WPOS(s);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D tMirror, tPuddle; uniform mat4 mirrorMat; uniform float mirrorOn; uniform vec2 mirrorPx;')
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        float pud = 0.;
        ${wet ? `pud = smoothstep(.25, .8, texture2D(tPuddle, vWp.xz / 37.).r * .8 + texture2D(tPuddle, vWp.zx / 11.3).r * .2);
        roughnessFactor = mix(roughnessFactor, .035, pud); diffuseColor.rgb *= mix(.92, .5, pud);` : ''}`)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n normal = normalize(mix(normal, nonPerturbedNormal, pud * .96));')
      .replace('#include <lights_fragment_maps>', BAKED + `
        if (mirrorOn > .5) {
          vec4 mp = mirrorMat * vec4(vWp, 1.); vec2 mu = mp.xy / mp.w;
          vec3 wn = inverseTransformDirection(normal, viewMatrix); mu += wn.xz * vec2(.10, .14);
          float r = material.roughness, lod = clamp(r * 11., 0., 4.5), dy = (.004 + r * .085), dx = r * .018;
          vec3 c = textureLod(tMirror, mu, lod).rgb * .30;
          c += textureLod(tMirror, mu + vec2(dx, dy), lod).rgb * .17; c += textureLod(tMirror, mu + vec2(-dx, -dy), lod).rgb * .17;
          c += textureLod(tMirror, mu + vec2(-dx, dy * .5), lod).rgb * .18; c += textureLod(tMirror, mu + vec2(dx, -dy * .5), lod).rgb * .18;
          radiance = clamp(c, vec3(0.), vec3(12.));
        }`);
  };
  f.key = 'floor' + wet; return f;
}
/* 가게 유리창 안: 보는 방향에 따라 안쪽이 어긋나 보여 깊이가 느껴진다 */
function roomFx(w, h) {
  const f = s => {
    WPOS(s);
    s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', `
      vec3 rd = normalize(vWp - cameraPosition); vec2 off = rd.xy / max(abs(rd.z), .28) * 1.15 / vec2(${w.toFixed(1)}, ${h.toFixed(1)});
      vec2 ruv = clamp((vEmissiveMapUv - .5) * .74 + .5 + vec2(clamp(off.x, -.13, .13), -clamp(off.y, -.1, .1)), .002, .998);
      totalEmissiveRadiance *= texture2D(emissiveMap, ruv).rgb;`);
  };
  f.key = 'room' + w; return f;
}

const S = { ready: false, q: touch ? 1 : 2, dpr: 1 };
let world, layout, doorL, doorR, composer, bloom, out, refl, hidden = [], cityRoot, env = {};

async function load() {
  const pm = new THREE.PMREMGenerator(renderer); pm.compileEquirectangularShader();   // 파일을 받는 동안 먼저 준비
  const draco = new DRACOLoader(mgr).setDecoderPath('lib/'); 
  const gl = new GLTFLoader(mgr).setDRACOLoader(draco);
  const [w, props, lay, info, eh, es] = await Promise.all([gl.loadAsync(DIR + 'world.glb' + V), gl.loadAsync(DIR + 'props.glb' + V), json('layout'), json('light'), hdr('env_hall'), hdr('env_street')]);
  mark('모양'); layout = lay;
  for (const [k, t] of [['hall', eh], ['street', es]]) { t.mapping = THREE.EquirectangularReflectionMapping; env[k] = pm.fromEquirectangular(t).texture; t.dispose(); }
  pm.dispose(); mark('주변빛');
  const sky = tex('sky', { flip: true, clampTo: true }); sky.mapping = THREE.EquirectangularReflectionMapping; sky.generateMipmaps = false; sky.minFilter = THREE.LinearFilter;
  scene.background = sky; scene.backgroundIntensity = info.sky.max;
  const hz = info.sky.horizon; scene.fog = new THREE.FogExp2(new THREE.Color(mix(hz[0], 1, .8) * .62, mix(hz[1], .62, .8) * .62, mix(hz[2], .6, .8) * .66), .0030);
  buildWorld(w.scene, info); buildGround(info); buildProps(props.scene); buildGlow(); buildDoor();
  U.tPuddle.value = tex('puddle', { srgb: false });
  setupPost(); mark('조립');
  const maps = new Set(); props.scene.traverse(o => { if (o.material) for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap']) if (o.material[k]) maps.add(o.material[k]); }); S.maps = [...maps];
}

function buildWorld(root, info) {
  world = root; scene.add(root);
  const lm = {}; for (const k of ['hall', 'front', 'city']) { lm[k] = tex('lm_' + k, { clampTo: true }); lm[k].channel = 1; lm[k].anisotropy = 1; }
  const wood = tex('wood_d', { rep: 2 / 4.8 }), plaster = tex('plaster_n', { srgb: false }), grime = tex('grime', { rep: .5 });
  const n05 = v => new THREE.Vector2(v, v), C = (r, g, b) => new THREE.Color(r, g, b);
  const shops = [0, 1, 2].map(i => tex('shop' + i, { clampTo: true }));
  const room = (t, e, w = 5.5, h = 2.3) => baked({ color: 0x040404, roughness: .06, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: e }, roomFx(w, h));
  const glow = (c, e) => baked({ color: 0x111111, emissive: c, emissiveIntensity: e, roughness: .5 });
  const tower = { map: tex('tower_d'), emissiveMap: tex('tower_e'), roughnessMap: tex('tower_r', { srgb: false }), normalMap: tex('tower_n', { srgb: false }), roughness: 1, metalness: .1, emissive: 0xffffff, emissiveIntensity: 1.5 };
  const defs = {
    wall: { color: C(.72, .71, .69), roughness: .92, normalMap: plaster, normalScale: n05(.5) }, ceiling: { color: C(.9, .9, .89), roughness: .95 },
    frame: { color: C(.016, .015, .015), roughness: .34, metalness: .4 }, passepartout: { color: C(.93, .92, .9), roughness: .95 },
    bench: { color: C(.05, .035, .028), roughness: .42 }, bench_top: { map: wood, color: C(1.1, 1, .95), roughness: .45 }, pot: { color: C(.07, .07, .075), roughness: .6 },
    walnut: { map: wood, color: C(.44, .37, .33), roughness: .36 }, walnut_end: { map: wood, color: C(.34, .28, .25), roughness: .38 }, brass: { color: C(.85, .62, .28), roughness: .28, metalness: 1 },
    facade: { color: C(.05, .053, .062), map: grime, roughness: .4, metalness: .25 }, stone: { color: C(.36, .36, .37), map: grime, roughness: .62 },
    brick: { map: tex('brick_d'), normalMap: tex('brick_n', { srgb: false }), roughness: .86 }, curb: { color: C(.36, .355, .35), map: grime, roughness: .7 },
    dark_trim: { color: C(.04, .04, .045), roughness: .45, metalness: .3 }, roof_m: { color: C(.1, .11, .13), map: grime, roughness: .5, metalness: .3 }, shop: { color: C(.035, .037, .042), roughness: .4 },
    awn1: { color: C(.40, .06, .065), roughness: .85 }, awn2: { color: C(.05, .2, .13), roughness: .85 }, awn3: { color: C(.065, .1, .26), roughness: .85 },
    sgn0: { color: C(.05, .13, .11), roughness: .5 }, sgn1: { color: C(.28, .05, .05), roughness: .5 }, sgn2: { color: C(.04, .06, .14), roughness: .5 }, sgn3: { color: C(.3, .19, .06), roughness: .5 }, sgn4: { color: C(.07, .07, .075), roughness: .5 },
    winframe: { color: C(.5, .48, .45), roughness: .6 }, win_off: { color: C(.02, .025, .035), roughness: .05, metalness: .2 },
    twr_a: { ...tower, color: C(.36, .33, .32) }, twr_b: { ...tower, color: C(.27, .29, .34) }, twr_c: { ...tower, color: C(.44, .38, .31) }
  };
  const special = {
    strip: () => glow(C(1, .93, .82), 5), cove: () => glow(C(1, .66, .34), 2.6), sign: () => glow(C(1, .82, .55), 4.2), win_lit: () => glow(C(1, .66, .34), 1.25),
    win_dim: () => { const m = glow(C(1, .6, .32), .2); m.roughness = .06; return m; }, interior_glow: () => room(shops[1], 1.5, 4.9, 3.7),
    shop_in0: () => room(shops[0], 1.7), shop_in1: () => room(shops[2], 1.15), shop_in2: () => room(shops[1], 1.6), shop_in3: () => room(shops[0], .16),
    shopglass: () => new THREE.MeshStandardMaterial({ color: 0x0a0c0e, transparent: true, opacity: .16, roughness: .02, envMap: env.street, envMapIntensity: 1.4, depthWrite: false })
  };
  const store = [];
  root.traverse(o => {
    if (!o.isMesh) return;
    const n = o.material.name.replace(/^rt_/, '');
    let g = o; while (g && !lm[g.name]) g = g.parent; g = g ? g.name : 'front';
    let m;
    if (n.startsWith('icon_')) { m = baked({ map: tex(n, { clampTo: true }), roughness: .5 }); const ob = m.onBeforeCompile; m.onBeforeCompile = (sh, r) => { if (ob) ob(sh, r); sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n diffuseColor.rgb = clamp(mix(vec3(dot(diffuseColor.rgb, vec3(.2126, .7152, .0722))), diffuseColor.rgb, 1.42), 0., 1.);'); }; m.customProgramCacheKey = () => 'icon'; }   // 톤 보정에서 빠지는 만큼 앱 아이콘 색을 미리 진하게
    else if (special[n]) m = special[n]();
    else m = baked(defs[n] || { color: 0x888888 });
    if (n !== 'shopglass') { m.lightMap = lm[g]; m.lightMapIntensity = PI * info[g].max; m.envMap = g === 'hall' ? env.hall : env.street; } if (g === 'hall') m.fog = false;   // 전시장 안에는 안개를 넣지 않는다(사용자 지시)
    o.material = m; o.matrixAutoUpdate = false;
    if (/^shop_in/.test(n)) store.push([o.geometry, n]);
  });
  cityRoot = root.getObjectByName('city');
  buildSigns(store);
}

/* 가게 이름판: 유리창 위 판에 글자를 얹는다(가게 종류에 맞춤, 지어낸 일반 낱말) */
function buildSigns(store) {
  const words = { shop_in0: ['CAFÉ', 'ESPRESSO', 'BAKERY'], shop_in1: ['ATELIER', 'WARDROBE', 'LINEN'], shop_in2: ['BOOKS', 'LIBRAIRIE', 'PAPER & INK'], shop_in3: ['GALLERY', 'STUDIO', 'ANTIQUES'] };
  const all = Object.values(words).flat(), c = document.createElement('canvas'); c.width = 512; c.height = 64 * all.length; const x = c.getContext('2d');
  x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = '600 40px Georgia, "Times New Roman", serif';
  all.forEach((w, i) => x.fillText(w.split('').join('\u200a\u200a'), 256, 64 * i + 34));
  const t = new THREE.CanvasTexture(c); t.anisotropy = aniso; const parts = []; let k = 0;
  for (const [g, n] of store) {
    const p = g.attributes.position, ix = g.index, seen = new Set();
    for (let i = 0; i < ix.count; i += 3) {
      const a = [0, 1, 2].map(j => new THREE.Vector3().fromBufferAttribute(p, ix.getX(i + j))), nn = a[1].clone().sub(a[0]).cross(a[2].clone().sub(a[0]));
      if (Math.abs(nn.z) < 5) continue;
      const x0 = Math.min(a[0].x, a[1].x, a[2].x), z = a[0].z, s = Math.sign(nn.z), key = x0.toFixed(1) + z.toFixed(0);
      if (seen.has(key) || (z > 20 ? s > 0 : s < 0)) continue; seen.add(key);
      const q = new THREE.PlaneGeometry(3.6, .45), r = all.indexOf(words[n][k++ % 3]), uv = q.attributes.uv;
      for (let j = 0; j < 4; j++) uv.setY(j, 1 - (r + 1 - uv.getY(j)) / all.length);
      if (s < 0) q.rotateY(PI); q.translate(x0 + 2.75, 3.2, z + s * .235); parts.push(q);
    }
  }
  if (!parts.length) return;
  const m = new THREE.Mesh(mergeGeometries(parts), new THREE.MeshBasicMaterial({ map: t, transparent: true, color: new THREE.Color(1.5, 1.2, .85), depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
  cityRoot.add(m);
}

function buildGround(info) {
  const lmG = tex('lm_ground', { flip: true, clampTo: true }), lmH = tex('lm_hallfloor', { flip: true, clampTo: true }); lmG.channel = lmH.channel = 1;
  const quad = (x0, x1, y0, y1, h, hall) => {
    const g = new THREE.BufferGeometry(), p = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
    g.setAttribute('position', new THREE.Float32BufferAttribute(p.flatMap(a => [a[0], h, -a[1]]), 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(p.flat(), 2)); g.setAttribute('uv1', new THREE.Float32BufferAttribute(p.flatMap(a => hall ? [(a[0] + 4) / 8, a[1] / 46] : [(a[0] + 70) / 140, (a[1] + 49) / 49]), 2));
    g.setIndex([0, 1, 2, 0, 2, 3]); return g;
  };
  const add = (gs, m, k, e, order = 0) => { m.lightMap = k === 'hallfloor' ? lmH : lmG; m.lightMapIntensity = PI * info[k].max; m.envMap = e; if (k === 'hallfloor') m.fog = false; const o = new THREE.Mesh(gs.length ? mergeGeometries(gs) : gs, m); o.renderOrder = order; scene.add(o); hidden.push(o); return o; };
  const T = (n, r, s = true) => tex(n, { rep: 1 / r, srgb: s, flip: true });
  add([quad(-420, 420, -17, 0, 0), quad(-420, 420, -90, -31, 0)], baked({ map: T('paver_d', 3.6), normalMap: T('paver_n', 3.6, false), normalScale: new THREE.Vector2(.55, .55), roughness: .36 }, floorFx(1)), 'ground', env.street);
  add([quad(-420, 420, -31, -17, 0)], baked({ map: T('asphalt_d', 3), normalMap: T('asphalt_n', 3, false), normalScale: new THREE.Vector2(.5, .5), roughness: .44 }, floorFx(1)), 'ground', env.street);
  const paint = [], yel = []; for (const o of [-.14, .14]) yel.push(quad(-420, 420, -24.05 + o, -23.95 + o, .002));
  for (const y of [-27.5, -20.5]) for (let x = -148; x < 150; x += 8) paint.push(quad(x - 1.75, x + 1.75, y - .075, y + .075, .002));
  for (let i = -6; i < 7; i++) paint.push(quad(i - .275, i + .275, -30.2, -17.8, .003));
  const pt = c => baked({ color: c, roughness: .4, map: T('grime', 4), transparent: true, opacity: .86, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }, floorFx(1));
  add(paint, pt(new THREE.Color(.72, .72, .7)), 'ground', env.street, 1); add(yel, pt(new THREE.Color(.75, .5, .08)), 'ground', env.street, 1);
  const cb = []; for (const y of [-16.92, -31.08]) { const b = new THREE.BoxGeometry(840, .13, .28); b.translate(0, .065, -y); const p = b.attributes.position, u1 = new Float32Array(p.count * 2); for (let i = 0; i < p.count; i++) { u1[i * 2] = (p.getX(i) + 70) / 140; u1[i * 2 + 1] = (49 - p.getZ(i)) / 49; } b.setAttribute('uv1', new THREE.BufferAttribute(u1, 2)); cb.push(b); }
  const cm = baked({ color: new THREE.Color(.3, .3, .3), roughness: .65 }); cm.lightMap = lmG; cm.lightMapIntensity = PI * info.ground.max; cm.envMap = env.street; scene.add(new THREE.Mesh(mergeGeometries(cb), cm));
  add([quad(-4, 4, -.52, 46, .006, true)], baked({ map: T('wood_d', 4.8), normalMap: T('wood_n', 4.8, false), normalScale: new THREE.Vector2(.35, .35), roughnessMap: T('wood_r', 4.8, false), roughness: .85 }, floorFx(0)), 'hallfloor', env.hall);
  add([quad(-1.318, -1.282, .1, 46, .007, true), quad(1.282, 1.318, .1, 46, .007, true)], baked({ color: new THREE.Color(.85, .62, .28), metalness: .9, roughness: .3, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }, floorFx(0)), 'hallfloor', env.hall, 1);
}

function buildProps(root) {
  const M = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  for (const [name, list] of Object.entries(layout.props)) {
    const src = root.getObjectByName(name); if (!src) continue;
    const meshes = []; src.traverse(o => o.isMesh && meshes.push(o));
    for (const inside of [false, true]) {
      const ls = list.filter(p => (p[1] > 0) === inside); if (!ls.length) continue;
      for (const o of meshes) {
        const m = o.material.clone(); m.envMap = inside ? env.hall : env.street; if (inside) m.fog = false; m.envMapIntensity = inside ? .9 : .8;
        if (/leaves|shrub/.test(m.name)) { m.side = THREE.DoubleSide; m.alphaTest = .4; m.transparent = false; m.depthWrite = true; m.roughness = .7; }
        if (/_bulb/.test(m.name)) { m.emissive.setRGB(1, .8, .52); m.emissiveIntensity = 9; m.emissiveMap = null; }
        if (/_glass/.test(m.name)) { m.transparent = true; m.opacity = .3; m.depthWrite = false; m.emissive.setRGB(1, .74, .42); m.emissiveIntensity = .9; }
        const im = new THREE.InstancedMesh(o.geometry, m, ls.length);
        ls.forEach((p, i) => { M.compose(new THREE.Vector3(p[0], p[2], -p[1]), q.setFromAxisAngle(up, p[3]), new THREE.Vector3(p[4], p[4], p[4])); im.setMatrixAt(i, M); });
        im.computeBoundingSphere(); scene.add(im);
      }
    }
  }
}

function buildGlow() {
  const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'), g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(.08, 'rgba(255,255,255,.55)'); g.addColorStop(.3, 'rgba(255,255,255,.13)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  const m = new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), color: new THREE.Color(1.5, 1.05, .62), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false });
  const bulb = new THREE.InstancedMesh(new THREE.SphereGeometry(.13, 16, 10), new THREE.MeshBasicMaterial({ color: new THREE.Color(9, 6.6, 3.9) }), layout.lamps.length), M = new THREE.Matrix4();
  layout.lamps.forEach(([lx, ly], i) => { const s = new THREE.Sprite(m); s.position.set(lx, 4.02, -ly); s.scale.setScalar(3.4); scene.add(s); bulb.setMatrixAt(i, M.makeTranslation(lx, 4.02, -ly)); });
  scene.add(bulb);
  // 액자 조명의 빛줄기
  const cone = new THREE.CylinderGeometry(.05, .95, 1, 28, 1, true); cone.translate(0, -.5, 0);
  const sm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    vertexShader: 'varying float h; varying vec3 n, v; void main(){ h = -position.y; vec4 p = modelViewMatrix * vec4(position,1.); n = normalize(normalMatrix * normal); v = normalize(-p.xyz); gl_Position = projectionMatrix * p; }',
    fragmentShader: 'varying float h; varying vec3 n, v; void main(){ float e = pow(clamp(abs(dot(normalize(n + 1e-5), normalize(v))), 1e-4, 1.), 2.2); gl_FragColor = vec4(vec3(1.,.86,.64) * .16 * e * pow(clamp(1.-h, 0., 1.), 1.4) * smoothstep(0.,.05,h), 1.); }' });
  for (const [, fx, fy, s] of layout.frames) { const k = new THREE.Mesh(cone, sm), a = new THREE.Vector3(fx - s * 1.3, 4.62, -fy), b = new THREE.Vector3(fx, 1.7, -fy); k.position.copy(a); k.scale.set(1, a.distanceTo(b), 1); k.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), b.sub(a).normalize()); scene.add(k); }
}

function buildDoor() {
  const glass = new THREE.MeshStandardMaterial({ color: 0x10161a, transparent: true, opacity: .2, roughness: .03, envMap: env.street, envMapIntensity: 1.1, depthWrite: false });
  const metal = new THREE.MeshStandardMaterial({ color: new THREE.Color(.03, .03, .032), roughness: .35, metalness: .6, envMap: env.street }), br = new THREE.MeshStandardMaterial({ color: new THREE.Color(.85, .62, .28), roughness: .3, metalness: 1, envMap: env.hall });
  const mk = s => {
    const g = new THREE.Group(), W = 2.5, H = 4.08, b = (w, h, x, y, d = .05, m = metal) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, 0); g.add(o); };
    b(W - .1, H - .1, 0, H / 2, .012, glass); b(.07, H, -W / 2 + .035, H / 2); b(.07, H, W / 2 - .035, H / 2); b(W, .07, 0, H - .035); b(W, .12, 0, .06); b(.035, 1.5, -s * (W / 2 - .2), 1.35, .12, br);
    g.position.z = -.11; g.userData.s = s; scene.add(g); return g;
  };
  doorL = mk(-1); doorR = mk(1);
}

function setupPost() {
  refl = new Reflector(new THREE.PlaneGeometry(1, 1), { textureWidth: 512, textureHeight: 512, multisample: touch ? 2 : 4, clipBias: .002 }); refl.rotation.x = -PI / 2; refl.position.y = .004; refl.updateMatrixWorld();
  const t = refl.getRenderTarget().texture; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; U.tMirror.value = t;
  composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: touch ? 2 : 4 }));
  composer.addPass(new RenderPass(scene, camera)); bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), .28, .55, 2.8); composer.addPass(bloom);
  // 잘못된 값(NaN) 한 점이 빛 번짐으로 화면 전체를 까맣게 만들지 않게 거른다
  const hp = bloom.materialHighPassFilter, a = 'vec4 texel = texture2D( tDiffuse, vUv );'; if (hp && hp.fragmentShader.includes(a)) hp.fragmentShader = hp.fragmentShader.replace(a, a + ' if (!(texel.r >= 0. && texel.g >= 0. && texel.b >= 0.)) texel = vec4(0.); texel = min(texel, vec4(40.));'); else console.warn('빛 번짐 거르개를 못 넣음');
  out = new OutputPass(); composer.addPass(out);
}

/* ── 화면 크기·화질 단계 ── */
function resize() {
  const w = innerWidth, h = innerHeight, cap = [.85, 1.25, 1.5][S.q] * (S.cut || 1); S.dpr = Math.min(devicePixelRatio || 1, cap);
  S.w = w; S.h = h; renderer.setPixelRatio(S.dpr); renderer.setSize(w, h, false); composer.setPixelRatio(S.dpr); composer.setSize(w, h);
  const k = S.q === 2 ? .6 : .42, mw = Math.round(w * S.dpr * k), mh = Math.round(h * S.dpr * k); refl.getRenderTarget().setSize(mw, mh); U.mirrorPx.value.set(1 / mw, 1 / mh);
  bloom.enabled = S.q > 0; U.mirrorOn.value = S.q > 0 ? 1 : 0;
  camera.aspect = w / h; camera.fov = w / h < .8 ? 74 : w / h < 1.3 ? 66 : 58; poke();
}
let slow = 0, fast = 0;
function adapt(ms) {
  if (!S.ready || document.hidden || Q.has('q')) return;
  if (ms > 30) slow += ms > 60 ? 2 : 1; else slow = Math.max(0, slow - .5);
  if (slow > 45) { slow = 0; if ((S.cut || 1) > .75) S.cut = (S.cut || 1) - .15; else if (S.q > 0) { S.q--; S.cut = 1; } else return; resize(); }
}

/* ── 걷는 사람 ── */
const P = { x: -6.5, y: -35.5, yaw: -.14, pitch: .09, vx: 0, vy: 0, bob: 0, door: 0, exp: .74, off: 0 };
const keys = {}; let nav, path = null, pose = null, fly = null, dirty = 2, last = 0, pathEnd = null, stick = { x: 0, y: 0 };
const poke = () => { dirty = Math.max(dirty, 2); };
const SPEED = 2.9;
function stopAuto() { path = null; pathEnd = null; }
function walkTo(x, y, end) {
  const p = nav.route(P.x, P.y, x, y); if (!p || !p.length) { if (end && end.done) end.done(); return false; }
  path = p; pathEnd = end || null; let L = 0, a = [P.x, P.y]; for (const b of p) { L += Math.hypot(b[0] - a[0], b[1] - a[1]); a = b; }
  path.speed = clamp(L / (end ? 2.6 : 3.2), SPEED, end ? 9 : 7); ui.marker(end ? null : p[p.length - 1]); poke(); return true;
}
function flyTo(t, ms, done) { stopAuto(); fly = { f: { x: P.x, y: P.y, yaw: P.yaw, pitch: P.pitch, off: P.off }, t: { ...t, yaw: P.yaw + wrap(t.yaw - P.yaw) }, s: performance.now(), ms: calm ? 1 : ms, done }; poke(); }
function jump(t) { stopAuto(); fly = null; Object.assign(P, t, { vx: 0, vy: 0 }); poke(); }

/* ── 액자 앞에 서기 ── */
function framePose(i) { const [, fx, fy, s] = layout.frames[i], tall = innerWidth <= 760; return { x: fx - s * (tall ? 3.3 : 2.75), y: fy, yaw: -s * PI / 2, pitch: .012, off: 1 }; }
let before = null;
const api = {
  get inHall() { return P.y > .2; }, P, STOPS: [{ n: 'galStreet', x: -6.5, y: -35.5, yaw: -.14, pitch: .09 }, { n: 'galEntrance', x: 0, y: -5.2, yaw: 0, pitch: .05 }, ...[2.2, 10.2, 18.8, 27.4, 36].map(y => ({ n: 'galHall', x: 0, y, yaw: 0, pitch: 0 }))],
  open(i, done) {
    const t = framePose(i); before = { x: clamp(t.x, -2.2, 2.2), y: P.y > .5 ? P.y : t.y - 3, yaw: P.y > .5 ? P.yaw : 0, pitch: P.pitch }; const d = Math.hypot(t.x - P.x, t.y - P.y);
    if (P.y > .5 && d < 11) flyTo(t, clamp(500 + d * 170, 700, 1700), done); else ui.fade(() => { jump({ ...t, off: 1 }); done(); });
  },
  close() { if (before) { const b = before; before = null; flyTo({ x: P.x + (b.x - P.x) * .35, y: P.y, yaw: b.yaw, pitch: 0, off: 0 }, 800); } },
  stop(i) { const s = this.STOPS[i]; const go = () => walkTo(s.x, s.y, { yaw: s.yaw, pitch: s.pitch }); if (calm) ui.fade(() => jump({ ...s, off: 0 })); else go(); },
  near() { let b = 0, d = 1e9; this.STOPS.forEach((s, i) => { const e = Math.abs(s.y - P.y) + Math.abs(s.x - P.x) * .3; if (e < d) { d = e; b = i; } }); return b; },
  jumpStop(i) { jump({ ...this.STOPS[i], off: 0 }); }, photos, touch, calm, get target() { return pathEnd; }, apps: () => layout.frames.length
};
const ui = initUi(api);

function tap(px, py) {
  const r = new THREE.Raycaster(); r.setFromCamera(new THREE.Vector2(px / S.w * 2 - 1, 1 - py / S.h * 2), camera); const o = r.ray.origin, d = r.ray.direction, dx = d.x, dy = -d.z;
  let t = d.y < -.02 ? -o.y / d.y : 1e9; const hl = Math.hypot(dx, dy); t = Math.min(t, (d.y < -.02 ? 40 : 9) / hl);
  const cross = (0 - P.y) / dy;                                       // 정면 벽(y=0)을 지나는가
  if (cross > 0 && cross < t) { const cx = o.x + dx * cross, cz = o.y + d.y * cross; if (Math.abs(cx) > 2.3 || cz > 4.2) { const hall = P.y > 0; walkTo(hall ? clamp(cx, -3, 3) : cx, hall ? .9 : -2.2); return; } }
  if (P.y > 0) { const wall = (Math.sign(dx) * 3.4 - o.x) / dx; if (wall > 0) t = Math.min(t, wall); }
  walkTo(o.x + dx * t, P.y + dy * t);
}

/* ── 입력: 글쇠는 한글 입력 상태여도 먹도록 자판 위치(code)로 본다 ── */
const KEY = { KeyW: 'f', ArrowUp: 'f', KeyS: 'b', ArrowDown: 'b', KeyA: 'l', KeyD: 'r', ArrowLeft: 'tl', ArrowRight: 'tr', KeyQ: 'tl', KeyE: 'tr', ShiftLeft: 'run', ShiftRight: 'run' };
addEventListener('keydown', e => {
  if (ui.busy() || e.ctrlKey || e.metaKey || e.altKey || (e.target.closest && e.target.closest('input,textarea'))) return;
  const k = KEY[e.code]; if (!k) return; if (/^Arrow/.test(e.code)) e.preventDefault(); keys[k] = true; if (k !== 'run') { stopAuto(); fly = null; ui.moved('key'); } poke();
});
addEventListener('keyup', e => { const k = KEY[e.code]; if (k) keys[k] = false; });
const release = () => { for (const k in keys) keys[k] = false; stick.x = stick.y = 0; }; addEventListener('blur', release); document.addEventListener('visibilitychange', () => { release(); last = 0; poke(); });
const vp = document.getElementById('viewport'); let drag = null, swing = { yaw: 0, pitch: 0 };
vp.addEventListener('pointerdown', e => { if (drag || ui.busy() || e.button > 0) return; drag = { id: e.pointerId, x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, t: performance.now(), far: false, spot: e.target.closest('.spot') }; swing.yaw = swing.pitch = 0; });
addEventListener('pointermove', e => {
  if (!drag || e.pointerId !== drag.id) return; const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
  if (!drag.far && Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) < (e.pointerType === 'mouse' ? 4 : 9)) return;
  if (!drag.far) { drag.far = true; vp.classList.add('drag'); if (pathEnd) pathEnd = { ...pathEnd, yaw: null }; if (path) path.free = true; }
  drag.x = e.clientX; drag.y = e.clientY; const k = camera.fov * PI / 180 / S.h * 1.15; swing.yaw = dx * k; swing.pitch = dy * k; P.yaw += swing.yaw; P.pitch = clamp(P.pitch + swing.pitch, -1.05, 1.05); drag.m = performance.now(); ui.moved('look'); poke();
});
const up = e => { if (!drag || e.pointerId !== drag.id) return; const d = drag; drag = null; vp.classList.remove('drag'); if (d.far && performance.now() - (d.m || 0) > 60) swing.yaw = swing.pitch = 0;
  if (e.type === 'pointerup' && !d.far && !ui.busy()) { if (d.spot) ui.openApp(+d.spot.dataset.i); else { fly = null; tap(e.clientX, e.clientY); ui.moved('tap'); } } poke(); };
addEventListener('pointerup', up); addEventListener('pointercancel', up);
vp.addEventListener('wheel', e => { if (ui.busy()) return; e.preventDefault(); stopAuto(); const d = clamp(-e.deltaY * (e.deltaMode ? 30 : 1), -160, 160) * .012; P.vx += -Math.sin(P.yaw) * d; P.vy += Math.cos(P.yaw) * d; ui.moved('wheel'); poke(); }, { passive: false });
ui.stick(v => { stick = v; if (v.x || v.y) { stopAuto(); fly = null; ui.moved('stick'); } poke(); });
addEventListener('resize', () => { if (S.ready) resize(); });

/* ── 매 순간 ── */
const v3 = new THREE.Vector3(), B = new THREE.Matrix4(); let acc = 0, exposed = 0;
function step(now) {
  requestAnimationFrame(step); if (!S.ready || document.hidden) return;
  const raw = last ? now - last : 16; last = now; const dt = Math.min(raw, 120) / 1000; let live = false;
  if (fly) { const t = clamp((now - fly.s) / fly.ms, 0, 1), e = ease(t); for (const k of ['x', 'y', 'yaw', 'pitch', 'off']) P[k] = mix(fly.f[k], fly.t[k], e); live = true; if (t >= 1) { const d = fly.done; fly = null; if (d) d(); } }
  else {
    let f = (keys.f ? 1 : 0) - (keys.b ? 1 : 0) - stick.y, r = (keys.r ? 1 : 0) - (keys.l ? 1 : 0) + stick.x, t = (keys.tl ? 1 : 0) - (keys.tr ? 1 : 0); const l = Math.hypot(f, r); if (l > 1) { f /= l; r /= l; }
    P.tv = mix(P.tv || 0, t * 1.9, 1 - Math.exp(-dt * 12)); P.yaw += P.tv * dt;
    if (!drag && (Math.abs(swing.yaw) > 1e-4 || Math.abs(swing.pitch) > 1e-4)) { P.yaw += swing.yaw; P.pitch = clamp(P.pitch + swing.pitch, -1.05, 1.05); const k = Math.exp(-dt * 7); swing.yaw *= k; swing.pitch *= k; live = true; }
    let wx = 0, wy = 0;
    if (path) {
      live = true; let g = path[0], d = Math.hypot(g[0] - P.x, g[1] - P.y); while (d < (path.length > 1 ? .35 : .06) && path) { path.shift(); if (!path.length) { const pe = pathEnd; path = null; if (pe) { pathEnd = null; if (pe.yaw != null) flyTo({ x: P.x, y: P.y, yaw: pe.yaw, pitch: pe.pitch || 0, off: 0 }, 550); } break; } const sp = path.speed, fr = path.free; g = path[0]; path.speed = sp; path.free = fr; d = Math.hypot(g[0] - P.x, g[1] - P.y); }
      if (path) { let left = d; for (let i = 1; i < path.length; i++) left += Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]); const sp = Math.min(path.speed, .5 + left * 2.6); wx = (g[0] - P.x) / d * sp; wy = (g[1] - P.y) / d * sp;
        if (!path.free && !drag && left > .8) { const a = wrap(Math.atan2(-wx, wy) - P.yaw); P.yaw += clamp(a * 2.4, -1.7, 1.7) * dt; P.pitch += (.0 - P.pitch) * dt * .9; } }
    } else { const sp = SPEED * (keys.run ? 1.9 : 1), s = Math.sin(P.yaw), c = Math.cos(P.yaw); wx = (-s * f + c * r) * sp; wy = (c * f + s * r) * sp; }
    const k = 1 - Math.exp(-dt * (path || f || r ? 9 : 6)); P.vx += (wx - P.vx) * k; P.vy += (wy - P.vy) * k;
    const sp = Math.hypot(P.vx, P.vy);
    if (sp > .01) { live = true; const [nx, ny] = nav.slide(P.x, P.y, P.vx * dt, P.vy * dt); P.x = nx; P.y = ny; if (!calm) P.bob += sp * dt * 2.1; } else P.vx = P.vy = 0;
    if (Math.abs(P.tv) > .004 || t) live = true;
  }
  const near = Math.abs(P.y + .3) < 5.6 && Math.abs(P.x) < 4.5 ? 1 : 0, dd = near - P.door; if (Math.abs(dd) > .001) { P.door = calm ? near : P.door + Math.sign(dd) * Math.min(Math.abs(dd), dt * 1.15); live = true; }
  const de = ease(P.door); doorL.position.x = -1.25 - de * 2.42; doorR.position.x = 1.25 + de * 2.42;
  const want = mix(.74, .62, clamp((P.y + 2.5) / 6, 0, 1)), ex = want - P.exp; if (Math.abs(ex) > .002) { P.exp += ex * (1 - Math.exp(-dt * 3.2)); live = true; } else P.exp = want;
  if (live) dirty = 2; if (dirty <= 0) { acc = 0; return; } dirty--;
  if (live && raw < 400) adapt(raw);
  draw(now);
}
function draw() {
  const sp = clamp(Math.hypot(P.vx, P.vy) / SPEED, 0, 1); camera.position.set(P.x, 1.64 + Math.sin(P.bob * 2) * .014 * sp, -P.y); camera.rotation.set(P.pitch, P.yaw, 0);
  if (P.off > .001) { const wide = S.w > 760; camera.setViewOffset(S.w, S.h, wide ? S.w * .17 * P.off : 0, wide ? 0 : S.h * .25 * P.off, S.w, S.h); } else if (camera.view) camera.clearViewOffset();
  camera.updateProjectionMatrix(); camera.updateMatrixWorld();
  cityRoot.visible = !(P.y > 3 && Math.cos(P.yaw) > .35);
  // 빛 번짐은 거리에서만. 문 앞(5m)부터 전시장 안까지는 완전히 끈다 — 흰 벽이 번지면 안개처럼 뿌옇다
  bloom.strength = .28 * clamp((-P.y - 6) / 9, 0, 1); bloom.enabled = S.q > 0 && bloom.strength > .004;
  renderer.toneMappingExposure = P.exp; renderer.info.reset();
  if (S.q > 0) { for (const o of hidden) o.visible = false; refl.onBeforeRender(renderer, scene, camera); for (const o of hidden) o.visible = true; U.mirrorMat.value.copy(refl.material.uniforms.textureMatrix.value).multiply(B.copy(refl.matrixWorld).invert()); }
  composer.render(); spots(); ui.where(P.y > .2 ? 'galHall' : P.y > -9 && Math.abs(P.x) < 9 ? 'galEntrance' : 'galStreet', api.near());
  ui.place(p => { v3.set(p[0], .02, -p[1]).project(camera); return v3.z < 1 ? [(v3.x + 1) / 2 * S.w, (1 - v3.y) / 2 * S.h, clamp(5 / Math.hypot(p[0] - P.x, p[1] - P.y), .25, 1.4)] : null; });
}
/* 액자 위의 눌림 자리: 3D 위치를 화면 좌표로 옮긴다 */
function spots() {
  for (const [i, fx, fy, s] of layout.frames) {
    const d = Math.hypot(fx - P.x, fy - P.y), ahead = (fx - P.x) * -Math.sin(P.yaw) + (fy - P.y) * Math.cos(P.yaw); let ok = P.y > -.5 && d < 19 && ahead > .25, x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    if (ok) for (const a of [-.95, .95]) for (const b of [.75, 2.65]) { v3.set(fx - s * .06, b, -(fy + a)).applyMatrix4(camera.matrixWorldInverse); if (v3.z > -.08) v3.z = -.08; v3.applyMatrix4(camera.projectionMatrix); const X = (v3.x + 1) / 2 * S.w, Y = (1 - v3.y) / 2 * S.h; x0 = Math.min(x0, X); x1 = Math.max(x1, X); y0 = Math.min(y0, Y); y1 = Math.max(y1, Y); }
    if (ok) { x0 = Math.max(x0, -40); x1 = Math.min(x1, S.w + 40); y0 = Math.max(y0, -40); y1 = Math.min(y1, S.h + 40); ok = x1 - x0 > 16 && y1 > y0; }
    ui.spot(i, ok ? [x0, y0, x1 - x0, y1 - y0, d] : null);
  }
}

/* ── 셰이더 미리 번역 ──
   three.js 는 어디에 그리는지(화면/그림판)에 따라 다른 셰이더를 만든다. 실제로 그리는 그림판을 걸어 두고 번역해야
   첫 장면에서 그대로 쓰인다(안 그러면 첫 장면이 하나씩 다시 번역하느라 몇 초 멈춘다). 뒤처리(번짐·마무리)도 함께 한꺼번에 맡긴다. */
function warm() {
  const quads = new THREE.Scene(), cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), g = bloom._fsQuad._mesh.geometry, put = m => m && quads.add(new THREE.Mesh(g, m));
  if (S.q > 0) { put(bloom.materialHighPassFilter); bloom.separableBlurMaterials.forEach(put); put(bloom.compositeMaterial); put(bloom.blendMaterial || bloom.copyMaterial); }
  const jobs = []; renderer.setRenderTarget(composer.renderTarget1); jobs.push(renderer.compileAsync(scene, camera)); if (quads.children.length) jobs.push(renderer.compileAsync(quads, cam)); renderer.setRenderTarget(null);
  return Promise.all(jobs);
}

/* ── 시작 ── */
load().then(async () => {
  nav = makeNav(layout.colliders); if (Q.has('q')) S.q = +Q.get('q');
  resize(); const warmed = warm().then(() => mark('번역'));   // 그림을 받는 동안 셰이더를 번역한다
  for (const t of S.maps) { renderer.initTexture(t); await new Promise(ok => setTimeout(ok)); }   // 소품 그림도 한 장씩 미리 올린다
  await new Promise(ok => { let t = 0; const w = () => (mgr.itemsDone || 0, pending <= 0 || ++t > 400) ? ok() : setTimeout(w, 50); w(); });
  mark('그림'); if (bar) { bar.style.transition = 'transform 9s cubic-bezier(.1, .7, .3, 1)'; bar.style.transform = 'scaleX(.97)'; } const h = location.hash.slice(1); let app = -1; layout.icons.forEach((n, i) => { if (h === 'app-' + n) app = i; }); const m = /^h([0-4])$/.exec(h); if (app >= 0) jump({ ...framePose(app), off: 0, x: 0, yaw: 0, y: layout.frames[app][2] - 4 }); else if (m) api.jumpStop(2 + +m[1]); else if (h === 's1_door') api.jumpStop(1);
  P.exp = P.y > 0 ? .62 : .74; P.door = P.y > -5.9 && P.y < 5.3 ? 1 : 0;
  await warmed; const n0 = renderer.info.programs.length; S.ready = true; window.GALLERY_OK = true; if (bar) { bar.style.transition = ''; bar.style.transform = 'scaleX(1)'; } if (Q.has('debug')) console.log('받은 파일', got, '/', asked); draw(); mark('첫 장면'); if (Q.has('debug')) { const g = renderer.getContext(); g.readPixels(0, 0, 1, 1, g.RGBA, g.UNSIGNED_BYTE, new Uint8Array(4)); mark('실제로 그려짐'); } draw(); mark('둘째 장면'); if (Q.has('debug')) { window.__n = [n0, renderer.info.programs.length]; } ui.ready(); requestAnimationFrame(step); if (app >= 0) setTimeout(() => ui.openApp(app), 500);
  if (Q.has('debug')) window.__g = { P, S, jump, walkTo, renderer, scene, camera, nav, api, draw, U, bloom, poke, get path() { return path; } };
}).catch(e => { console.error(e); if (!Q.has('debug')) photos(); });
