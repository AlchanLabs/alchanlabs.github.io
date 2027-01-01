/* node nav.test.mjs <layout.json> — 길 찾기 점검: 지점 사이가 모두 이어지고, 벽·소품을 뚫지 않고, 갇히지 않는가 */
import { readFileSync } from 'fs'; import assert from 'assert'; import { makeNav } from './nav.mjs';
const L = JSON.parse(readFileSync(process.argv[2])), n = makeNav(L.colliders);
const pts = [[-6.5, -35.5], [0, -5.2], ...[2.2, 10.2, 18.8, 27.4, 36].map(y => [0, y]), ...L.frames.map(([, x, y, s]) => [x - s * 2.75, y]), ...L.frames.map(([, x, y, s]) => [x - s * 3.3, y])];
for (const p of pts) assert(n.free(...p), '설 수 없는 자리 ' + p);
let worst = 0, cnt = 0;
for (const a of pts) for (const b of pts) { if (a === b) continue; const t = performance.now(), r = n.route(...a, ...b); worst = Math.max(worst, performance.now() - t); assert(r, '길 없음 ' + a + '→' + b); let p = a; for (const q of r) { assert(n.clear(...p, ...q), '뚫고 지나감 ' + p + '→' + q); p = q; } assert(Math.hypot(p[0] - b[0], p[1] - b[1]) < .01); cnt++; }
/* 아무 데나 마구 걸어도 벽을 넘지 않는다 */
let s = 7; const R = () => (s = (s * 16807) % 2147483647) / 2147483647; let x = 0, y = -5;
for (let i = 0; i < 200000; i++) { const a = Math.floor(i / 60) * 2.399, v = .05 + R() * .3; [x, y] = n.slide(x, y, Math.cos(a) * v, Math.sin(a) * v); assert(n.free(x, y), '벽 안으로 들어감 ' + x + ',' + y); }
/* 벽·건물 속을 눌러도 가까운 빈 자리로 간다 */
for (let i = 0; i < 300; i++) { const r = n.route(0, -5.2, -80 + R() * 160, -80 + R() * 160); assert(r && n.free(...r[r.length - 1])); }
console.log('통과: 길', cnt, '개, 가장 오래 걸린 계산', worst.toFixed(1) + 'ms');
