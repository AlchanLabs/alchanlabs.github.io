/* 걸을 수 있는 자리와 길 찾기. 0.25m 격자 위에서 장애물을 몸 반지름만큼 부풀려 두고 A* 로 찾은 뒤 곧게 편다. */
export const AREAS = [[-40, -46.3, 40, -1.35], [-2.05, -1.35, 2.05, .35], [-3.45, .35, 3.45, 45.2]];   // 거리 · 문 · 복도 (x0, y0, x1, y1)
const C = .25, X0 = -41, Y0 = -47, W = 328, H = 372, R = .3;
export function makeNav(cols) {
  const free = (x, y) => {
    let ok = false; for (const a of AREAS) if (x >= a[0] && x <= a[2] && y >= a[1] && y <= a[3]) { ok = true; break; }
    if (!ok) return false; for (const c of cols) if (x > c[0] - R && x < c[2] + R && y > c[1] - R && y < c[3] + R) return false; return true;
  };
  const px = i => X0 + (i % W + .5) * C, py = i => Y0 + (Math.floor(i / W) + .5) * C, grid = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) grid[i] = free(px(i), py(i)) ? 1 : 0;
  const idx = (x, y) => Math.min(H - 1, Math.max(0, Math.floor((y - Y0) / C))) * W + Math.min(W - 1, Math.max(0, Math.floor((x - X0) / C)));
  const nearest = (x, y) => { const s = idx(x, y); if (grid[s]) return s; let b = -1, d = 1e9; for (let i = 0; i < grid.length; i++) if (grid[i]) { const e = (px(i) - x) ** 2 + (py(i) - y) ** 2; if (e < d) { d = e; b = i; } } return b; };
  const clear = (ax, ay, bx, by) => { const n = Math.ceil(Math.hypot(bx - ax, by - ay) / .08); for (let i = 0; i <= n; i++) if (!free(ax + (bx - ax) * i / n, ay + (by - ay) * i / n)) return false; return true; };
  const g = new Float32Array(W * H), from = new Int32Array(W * H);
  function route(ax, ay, bx, by) {
    const s = nearest(ax, ay), e = nearest(bx, by); if (s < 0 || e < 0) return null; const tx = free(bx, by) ? bx : px(e), ty = free(bx, by) ? by : py(e);
    if (clear(ax, ay, tx, ty)) return [[tx, ty]];
    g.fill(Infinity); from.fill(-1); g[s] = 0; const hp = [[0, s]], h = i => Math.hypot(px(i) - px(e), py(i) - py(e)) / C;
    const push = v => { let i = hp.push(v) - 1; while (i) { const p = (i - 1) >> 1; if (hp[p][0] <= hp[i][0]) break; [hp[p], hp[i]] = [hp[i], hp[p]]; i = p; } };
    const pop = () => { const t = hp[0], l = hp.pop(); if (hp.length) { hp[0] = l; let i = 0; for (;;) { let m = i; for (const c of [2 * i + 1, 2 * i + 2]) if (c < hp.length && hp[c][0] < hp[m][0]) m = c; if (m === i) break; [hp[m], hp[i]] = [hp[i], hp[m]]; i = m; } } return t; };
    const done = new Uint8Array(W * H);
    while (hp.length) { const [, i] = pop(); if (done[i]) continue; done[i] = 1; if (i === e) break; const x = i % W;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { if (!dx && !dy) continue; const nx = x + dx, j = i + dx + dy * W; if (nx < 0 || nx >= W || j < 0 || j >= grid.length || !grid[j] || (dx && dy && (!grid[i + dx] || !grid[i + dy * W]))) continue; const c = g[i] + (dx && dy ? 1.4142 : 1); if (c < g[j]) { g[j] = c; from[j] = i; push([c + h(j), j]); } } }
    if (from[e] < 0) return null; const c = [[tx, ty]]; for (let i = from[e]; i !== s && i >= 0; i = from[i]) c.push([px(i), py(i)]); c.reverse();
    const r = []; let a = [ax, ay], i = 0; while (i < c.length) { let k = i; for (let j = c.length - 1; j > i; j--) if (clear(a[0], a[1], c[j][0], c[j][1])) { k = j; break; } r.push(c[k]); a = c[k]; i = k + 1; } return r;
  }
  /* 벽에 비스듬히 부딪히면 벽을 따라 미끄러진다 */
  function slide(x, y, dx, dy) {
    const n = Math.max(1, Math.ceil(Math.hypot(dx, dy) / .12)); dx /= n; dy /= n;
    for (let i = 0; i < n; i++) { if (free(x + dx, y + dy)) { x += dx; y += dy; } else if (free(x + dx, y)) x += dx; else if (free(x, y + dy)) y += dy; else if (!free(x, y)) { const k = nearest(x, y); x = px(k); y = py(k); } else break; }
    return [x, y];
  }
  return { free, route, slide, clear };
}
