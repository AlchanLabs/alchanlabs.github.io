// 홈페이지 방문자 카운터.
//   POST /hit   그날 처음 오는 브라우저가 한 번 부름 → 오늘 숫자 +1, 결과를 돌려줌
//   GET  /count 숫자만 읽음(이미 센 브라우저·새로 고침)
// 「하루에 한 브라우저 한 번」은 브라우저가 지킨다(visits.js). 서버는 IP 를 저장하지 않는다.

const ALLOWED_ORIGINS = ['https://alchanlabs.com', 'https://www.alchanlabs.com'];

// 한국 날짜(YYYY-MM-DD). 서머타임이 없는 나라라 UTC+9 를 더해도 된다.
export function kstDay(now = Date.now()) {
  return new Date(now + 9 * 3600 * 1000).toISOString().slice(0, 10);
}

function corsHeaders(request, env) {
  const origin = request.headers.get('Origin') || '';
  const extra = (env.DEV_ORIGIN || '').split(',').filter(Boolean);
  const ok = ALLOWED_ORIGINS.includes(origin) || extra.includes(origin);
  const h = {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Vary': 'Origin',
  };
  if (ok) {
    h['Access-Control-Allow-Origin'] = origin;
    h['Access-Control-Allow-Methods'] = 'GET, POST, OPTIONS';
    h['Access-Control-Max-Age'] = '86400';
  }
  return { headers: h, ok };
}

async function read(env, day) {
  const [t, a] = await env.DB.batch([
    env.DB.prepare('SELECT n FROM daily WHERE day = ?').bind(day),
    env.DB.prepare('SELECT COALESCE(SUM(n), 0) AS s FROM daily'),
  ]);
  return { today: t.results[0] ? t.results[0].n : 0, total: a.results[0].s };
}

export default {
  async fetch(request, env) {
    const { headers, ok } = corsHeaders(request, env);
    const url = new URL(request.url);
    const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers });

    if (request.method === 'OPTIONS') return new Response(null, { status: ok ? 204 : 403, headers });

    const day = kstDay();
    try {
      if (url.pathname === '/count' && request.method === 'GET') {
        return json(await read(env, day));
      }
      if (url.pathname === '/hit' && request.method === 'POST') {
        // 우리 홈페이지에서 온 요청만 센다(다른 곳에서 부풀리는 것을 막음).
        if (!ok) return json({ error: 'forbidden' }, 403);
        if (env.HIT_LIMITER) {
          const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
          const { success } = await env.HIT_LIMITER.limit({ key: ip });
          // 막혔을 때도 숫자는 보여 주되 올리지는 않는다(4xx 대신 200).
          if (!success) return json(await read(env, day));
        }
        await env.DB.prepare(
          'INSERT INTO daily (day, n) VALUES (?, 1) ON CONFLICT(day) DO UPDATE SET n = n + 1'
        ).bind(day).run();
        return json(await read(env, day));
      }
      return json({ error: 'not found' }, 404);
    } catch (e) {
      return json({ error: 'server' }, 503);
    }
  },
};
