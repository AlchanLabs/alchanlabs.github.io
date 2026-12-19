/* 알찬랩스 첫 페이지의 움직임. 글·언어 바꾸기는 index.html 안에 있고, 여기에는 움직이는 것만 둔다.
   움직임 줄이기(prefers-reduced-motion)를 켠 사람에게는 다 끝난 모습만 보여 준다. */
(function () {
  'use strict';
  var calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var clamp = function (v, a, b) { return Math.max(a, Math.min(b, v)); };
  var wait = function (ms) { return new Promise(function (ok) { setTimeout(ok, calm ? 0 : ms); }); };

  // 화면에 들어왔을 때 한 번 부르고, 보이는 동안인지도 알려 준다
  function onView(el, first, change) {
    var done = false;
    new IntersectionObserver(function (es) {
      es.forEach(function (e) {
        if (change) change(e.isIntersecting);
        if (e.isIntersecting && !done && e.intersectionRatio >= Math.min(0.4, 300 / e.boundingClientRect.height)) { done = true; first(); }
      });
    }, { threshold: [0, 0.15, 0.3, 0.4, 0.5] }).observe(el);
  }

  /* ── 첫 화면: 아이콘 쏟아붓기 ─────────────────────────── */
  (function () {
    var hero = $('#hero'), pile = $('#pile');
    if (!window.Matter) { pile.classList.add('plain'); return; }
    var M = window.Matter, Bodies = M.Bodies, Body = M.Body, World = M.Composite, Sleeping = M.Sleeping;
    var icons = $$('.bit', pile), things = [], engine, walls = [], W = 0, H = 0, raf = 0, last = 0, seen = true, hold = null;

    // 앱에서 나온 작은 조각들: 근무 색 알약, 키캡, 파일 조각, 소파, 메모, 그리고 로고의 동그라미 「알」
    var GRAINS = [
      ['g-dot', '#17284f', 0.46, 0.46], ['g-dot', '#f4694a', 0.46, 0.46], ['g-pill', '#ffae2b', 0.66, 0.26], ['g-pill', '#4453d1', 0.66, 0.26],
      ['g-key', '#ff6b26', 0.4, 0.4], ['g-key', '#232323', 0.4, 0.4], ['g-sq', '#1f8d63', 0.3, 0.3], ['g-sq', '#7fd3ab', 0.22, 0.22],
      ['g-sofa', '', 0.74, 0.36], ['g-note', '', 0.36, 0.42], ['g-dot', '#ff5c93', 0.2, 0.2], ['g-pill', '#ff8f8f', 0.5, 0.24],
      ['g-dot', '#17284f', 0.28, 0.28], ['g-dot', '#f4694a', 0.28, 0.28], ['g-key', '#2f65c9', 0.32, 0.32], ['g-sq', '#ffd04d', 0.3, 0.3]
    ];

    function size() {
      W = hero.clientWidth; H = hero.clientHeight;
      var floor = $('.hero-sub').getBoundingClientRect().bottom - hero.getBoundingClientRect().top;
      var room = clamp(H - floor - 12, 150, 460);
      // 조각 넓이의 합이 글 아래 빈 자리를 거의 다 채우도록 아이콘 크기를 거꾸로 셈한다
      return clamp(Math.sqrt(W * room * 0.6 / 13.4), 54, 180);
    }
    function build() {
      cancelAnimationFrame(raf); raf = 0; hold = null;
      things.forEach(function (t) { if (t.grain) t.el.remove(); });
      things = [];
      pile.classList.add('live');
      engine = M.Engine.create({ enableSleeping: true, positionIterations: 8 });
      engine.gravity.y = 1.15;
      var s = size();
      makeWalls();
      var list = icons.map(function (el) { return { el: el, w: s, h: s, icon: true }; });
      for (var i = 0; i < 32; i++) {
        var g = GRAINS[i % GRAINS.length], el = document.createElement('span');
        el.className = 'grain ' + g[0]; el.setAttribute('aria-hidden', 'true');
        if (g[1]) el.style.setProperty('--c', g[1]);
        pile.appendChild(el);
        list.push({ el: el, w: s * g[2], h: s * g[3], grain: true, round: g[0] === 'g-dot' });
      }
      // 아이콘과 조각이 섞여 떨어지게 순서를 엮는다
      var ic = list.slice(0, icons.length), gr = list.slice(icons.length), order = [];
      while (ic.length || gr.length) { if (ic.length) order.push(ic.shift()); order = order.concat(gr.splice(0, 4)); }
      order.forEach(function (t, n) {
        t.el.style.setProperty('--s', t.w + 'px'); t.el.style.setProperty('--hh', t.h + 'px');
        var x = clamp(((n * 0.382 + 0.12) % 1) * W, t.w, W - t.w), y = -t.h - 60 - n * s * 0.42;
        var o = { restitution: t.icon ? 0.22 : 0.38, friction: 0.35, frictionAir: 0.008, density: 0.001, sleepThreshold: 45 };
        t.body = t.round ? Bodies.circle(x, y, t.w / 2, o) : Bodies.rectangle(x, y, t.w, t.h, Object.assign({ chamfer: { radius: Math.min(t.w, t.h) * (t.icon ? 0.2 : 0.18) } }, o));
        Body.setAngle(t.body, ((n * 37) % 70 - 35) * Math.PI / 180);
        Body.setAngularVelocity(t.body, ((n % 5) - 2) * 0.012);
        World.add(engine.world, t.body);
      });
      things = order;
      if (calm) { for (var k = 0; k < 1500; k++) M.Engine.update(engine, 1000 / 60); draw(); } else wake();
    }
    function makeWalls() {
      walls.forEach(function (w) { World.remove(engine.world, w); });
      var o = { isStatic: true, friction: 0.6 };
      walls = [Bodies.rectangle(W / 2, H + 100, W + 800, 200, o), Bodies.rectangle(-100, H / 2 - 2000, 200, H + 5000, o), Bodies.rectangle(W + 100, H / 2 - 2000, 200, H + 5000, o)];
      World.add(engine.world, walls);
    }
    function draw() {
      things.forEach(function (t) {
        var b = t.body;
        t.el.style.transform = 'translate(' + (b.position.x - t.w / 2).toFixed(1) + 'px,' + (b.position.y - t.h / 2).toFixed(1) + 'px) rotate(' + b.angle.toFixed(3) + 'rad)';
        if (t.icon) t.el.style.setProperty('--unrot', (-b.angle).toFixed(3) + 'rad');
      });
    }
    function tick(now) {
      raf = 0;
      var dt = Math.min(now - last, 50); last = now;
      for (var left = dt; left > 0.5; left -= 1000 / 60) M.Engine.update(engine, Math.min(left, 1000 / 60));
      // 너무 세게 던져 벽을 뚫고 나간 것은 위에서 다시 떨어뜨린다
      things.forEach(function (t) { var p = t.body.position; if (p.y > H + 300 || p.x < -300 || p.x > W + 300) { Body.setPosition(t.body, { x: W / 2, y: -200 }); Body.setVelocity(t.body, { x: 0, y: 0 }); } });
      draw();
      if (seen && (hold || things.some(function (t) { return !t.body.isSleeping; }))) raf = requestAnimationFrame(tick);
    }
    function wake() { if (calm || raf || !engine) return; last = performance.now(); raf = requestAnimationFrame(tick); }
    function rouse() { things.forEach(function (t) { Sleeping.set(t.body, false); }); wake(); }

    // 잡아서 던지기. 거의 안 움직였으면 누른 것으로 보고 그 앱으로 간다
    pile.addEventListener('pointerdown', function (e) {
      if (calm || e.button) return;
      var el = e.target.closest('.bit, .grain'); if (!el) return;
      var t = things.filter(function (x) { return x.el === el; })[0]; if (!t) return;
      var r = hero.getBoundingClientRect(), p = { x: e.clientX - r.left, y: e.clientY - r.top };
      var local = M.Vector.rotate(M.Vector.sub(p, t.body.position), -t.body.angle);
      var c = M.Constraint.create({ pointA: p, bodyB: t.body, pointB: M.Vector.rotate(local, t.body.angle), stiffness: 0.14, damping: 0.12, length: 0 });
      c.angleB = t.body.angle;
      World.add(engine.world, c);
      hold = { c: c, el: el, id: e.pointerId, x: e.clientX, y: e.clientY, far: 0 };
      rouse();
    });
    window.addEventListener('pointermove', function (e) {
      if (!hold || e.pointerId !== hold.id) return;
      var r = hero.getBoundingClientRect();
      hold.far = Math.max(hold.far, Math.hypot(e.clientX - hold.x, e.clientY - hold.y));
      hold.c.pointA = { x: clamp(e.clientX - r.left, 0, W), y: Math.min(e.clientY - r.top, H) };
    });
    function drop(e) {
      if (!hold || e.pointerId !== hold.id) return;
      World.remove(engine.world, hold.c);
      if (hold.far > 6) { var el = hold.el; el.dataset.thrown = '1'; setTimeout(function () { delete el.dataset.thrown; }, 60); }
      hold = null;
    }
    window.addEventListener('pointerup', drop); window.addEventListener('pointercancel', drop);
    pile.addEventListener('click', function (e) { var b = e.target.closest('.bit'); if (b && b.dataset.thrown) e.preventDefault(); });
    pile.addEventListener('dragstart', function (e) { e.preventDefault(); });

    new IntersectionObserver(function (es) { seen = es[es.length - 1].isIntersecting; if (seen) wake(); }).observe(hero);
    var timer, lastW = hero.clientWidth;
    function refit() {
      if (!engine) return;                                          // 아직 시작 전(글꼴 기다리는 중)
      clearTimeout(timer);
      timer = setTimeout(function () {
        if (Math.abs(hero.clientWidth - lastW) > 40) { lastW = hero.clientWidth; build(); return; }
        if (hero.clientHeight === H && hero.clientWidth === W) return;
        W = hero.clientWidth; H = hero.clientHeight; makeWalls();
        // 바닥이 올라왔으면 파묻힌 조각을 바닥 위로 꺼내 준다
        things.forEach(function (t) { if (t.body.position.y > H - t.h / 2) Body.setPosition(t.body, { x: t.body.position.x, y: H - t.h / 2 }); });
        if (calm) build(); else rouse();
      }, 160);
    }
    new ResizeObserver(refit).observe(hero);
    var go = function () { lastW = hero.clientWidth; build(); };
    // 제목 글꼴이 들어와야 글 높이가 정해진다. 글꼴이 늦으면 1.2초 뒤 그냥 시작한다
    Promise.race([document.fonts ? document.fonts.ready : 0, new Promise(function (ok) { setTimeout(ok, 1200); })]).then(go);
  })();

  /* ── 윈도우·맥 프로그램: 키를 누르면 그 앱의 영수증이 인쇄된다 ── */
  (function () {
    var stage = $('#dlStage'); if (!stage) return;
    var keys = $$('.rk-key', stage), out = $('#dlOut'), current = null;
    function fit(rec, key) {
      var o = out.getBoundingClientRect(), k = key.getBoundingClientRect(), w = rec.offsetWidth;
      rec.style.setProperty('--rx', clamp(k.left + k.width / 2 - o.left - w / 2, 0, Math.max(0, o.width - w)) + 'px');
      out.style.height = (rec.offsetHeight + 14) + 'px';
    }
    function tear(rec) {
      rec.classList.remove('printing', 'on'); rec.classList.add('tearing');
      setTimeout(function () { rec.classList.remove('tearing'); }, calm ? 0 : 420);
    }
    function open(id) {
      var next = current === id ? null : id;
      keys.forEach(function (k) { k.setAttribute('aria-pressed', k.getAttribute('data-dl') === next ? 'true' : 'false'); });
      var old = current && $('.rk-receipt[data-dl="' + current + '"]', out);
      if (old) tear(old);
      current = next;
      if (!next) { setTimeout(function () { if (!current) out.style.height = '0px'; }, calm ? 0 : 260); return; }
      var rec = $('.rk-receipt[data-dl="' + next + '"]', out), key = $('.rk-key[data-dl="' + next + '"]', stage);
      setTimeout(function () {
        if (current !== next) return;
        rec.classList.remove('tearing'); rec.classList.add('on');
        fit(rec, key);
        rec.classList.remove('printing'); void rec.offsetWidth; rec.classList.add('printing');
      }, old && !calm ? 260 : 0);
    }
    keys.forEach(function (k) { k.addEventListener('click', function () { open(k.getAttribute('data-dl')); }); });
    function refit() { if (current) fit($('.rk-receipt[data-dl="' + current + '"]', out), $('.rk-key[data-dl="' + current + '"]', stage)); }
    window.addEventListener('resize', refit);
    document.addEventListener('langchange', refit);
  })();

  /* ── 근무일정 달력 ── */
  (function () {
    var grid = $('.cal-grid'), C = ['#ffae2b', '#4453d1', '#ff8a8a'], cells = [];
    for (var i = 0; i < 35; i++) {
      var d = i - 1, el = document.createElement('div');           // 2026년 12월은 화요일에 시작한다
      el.className = 'cal-c' + (d < 1 || d > 31 ? ' out' : '');
      if (d >= 1 && d <= 31) { el.innerHTML = '<span>' + d + '</span>'; cells.push(el); }
      grid.appendChild(el);
    }
    function paint(el, c) { el.style.setProperty('--c', C[c]); el.dataset.c = c; el.classList.add('on'); el.classList.toggle('dark', c === 1); }
    onView(grid, function () {
      cells.forEach(function (el, i) {
        var c = [0, 0, 1, 1, 2, 2][i % 6];
        wait(i * 45).then(function () { if (!el.dataset.c) paint(el, c); });
      });
    });
    var lastCell = null;
    function rub(e) {
      var el = document.elementFromPoint(e.clientX, e.clientY); el = el && el.closest('.cal-c:not(.out)');
      if (!el || el === lastCell) return;
      lastCell = el;
      var c = ((+el.dataset.c || 0) + 1) % 3;
      el.classList.remove('on'); setTimeout(function () { paint(el, c); }, 90);
    }
    grid.addEventListener('pointermove', rub); grid.addEventListener('pointerdown', rub);
    grid.addEventListener('pointerleave', function () { lastCell = null; });
  })();

  /* ── 갈피록 ── */
  (function () {
    var book = $('.book'), leaves = $$('.leaf', book), at = 0;
    function stack() { leaves.forEach(function (l, i) { l.style.zIndex = l.classList.contains('over') ? i + 1 : leaves.length - i; }); }
    stack();
    function flip() {
      if (at < leaves.length) {
        var l = leaves[at++]; l.style.zIndex = 8; l.classList.add('over');
        setTimeout(stack, calm ? 0 : 460);
      } else {                                                      // 다 넘겼으면 처음으로 되돌린다
        at = 0;
        leaves.slice().reverse().forEach(function (l, i) { setTimeout(function () { l.style.zIndex = 8 + i; l.classList.remove('over'); setTimeout(stack, calm ? 0 : 460); }, calm ? 0 : i * 130); });
      }
    }
    book.addEventListener('click', flip);
    onView(book, async function () { if (calm) return; await wait(250); flip(); await wait(1300); flip(); });
  })();

  /* ── Handeck ── */
  (function () {
    var mon = $('.mon'), clips = $('.clips', mon), head = $('.head', mon), time = $('.mon-time', mon);
    var cuts = [0, 1], pos = 0, playing = false, t0 = 0, visible = false;
    function drawClips() {
      clips.innerHTML = '';
      for (var i = 1; i < cuts.length; i++) { var s = document.createElement('span'); s.style.setProperty('--f', cuts[i] - cuts[i - 1]); clips.appendChild(s); }
    }
    function place() { head.style.left = 'calc(' + pos * 100 + '% - ' + pos * 3 + 'px)'; }
    function run(now) {
      if (!playing || !visible) return;
      pos = (pos + (now - t0) / 5200) % 1; t0 = now; place(); requestAnimationFrame(run);
    }
    function play(on) { playing = on; t0 = performance.now(); if (on) requestAnimationFrame(run); }
    var acts = {
      play: function () { play(!playing); },
      cut: function () {
        if (cuts.length > 9 || cuts.some(function (c) { return Math.abs(c - pos) < 0.03; })) return;
        cuts.lastCut = (cuts.lastCut || []).concat(pos); var keep = cuts.lastCut;
        cuts = cuts.concat(pos).sort(function (a, b) { return a - b; }); cuts.lastCut = keep; drawClips();
      },
      undo: function () {
        var u = cuts.lastCut || []; if (!u.length) { mon.classList.remove('tint', 'zoom'); return; }
        var p = u[u.length - 1]; cuts = cuts.filter(function (c) { return c !== p; }); cuts.lastCut = u.slice(0, -1); drawClips();
      },
      color: function () { mon.classList.toggle('tint'); },
      zoom: function () { mon.classList.toggle('zoom'); },
      clock: function () { mon.classList.toggle('time'); }
    };
    function press(k) { var b = $('.cap[data-k="' + k + '"]'); b.classList.add('hit'); setTimeout(function () { b.classList.remove('hit'); }, 170); acts[k](); }
    $$('.cap').forEach(function (b) { b.addEventListener('click', function () { press(b.dataset.k); }); });
    function now() { var d = new Date(); time.textContent = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); }
    now(); setInterval(now, 10000); drawClips(); place();
    onView($('.toy--tabdeck'), async function () {
      if (calm) { pos = 0.4; place(); acts.cut(); return; }
      await wait(350); press('play'); await wait(1500); press('cut'); await wait(1100); press('cut'); await wait(900); press('color'); await wait(1300); press('clock');
    }, function (v) { visible = v; if (v && playing) play(true); });
  })();

  /* ── 방배치도 ── */
  (function () {
    var svg = $('.plan'), NS = 'http://www.w3.org/2000/svg', g = $('.plan-grid', svg), path = '';
    for (var x = -40; x <= 600; x += 40) path += 'M' + x + ' -46V366';
    for (var y = -40; y <= 360; y += 40) path += 'M-46 ' + y + 'H586';
    var gp = document.createElementNS(NS, 'path'); gp.setAttribute('d', path); g.appendChild(gp);
    var fur = $$('.fur', svg), dims = $('.dims', svg), tx = $('.tag-x', svg), ty = $('.tag-y', svg), held = null, touched = false;
    svg.appendChild(dims);
    function move(f, x, y) {
      f.x = clamp(x, 8, 552 - f.w); f.y = clamp(y, 8, 312 - f.h);
      f.el.setAttribute('transform', 'translate(' + f.x.toFixed(1) + ' ' + f.y.toFixed(1) + ')');
    }
    function measure(f) {
      var cx = f.x + f.w / 2, cy = f.y + f.h / 2;
      $('.dim-x', svg).setAttribute('d', 'M6 ' + cy + 'H' + f.x); $('.dim-y', svg).setAttribute('d', 'M' + cx + ' 6V' + f.y);
      tx.setAttribute('transform', 'translate(' + Math.max(f.x / 2, 34) + ' ' + cy + ')'); ty.setAttribute('transform', 'translate(' + cx + ' ' + Math.max(f.y / 2, 19) + ')');
      $('text', tx).textContent = Math.round(f.x - 6); $('text', ty).textContent = Math.round(f.y - 6);
    }
    var items = fur.map(function (el) { var f = { el: el, w: +el.dataset.w, h: +el.dataset.h }; move(f, +el.dataset.x, +el.dataset.y); return f; });
    measure(items[1]);
    function at(e) { var p = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM().inverse()); return p; }
    items.forEach(function (f) {
      f.el.addEventListener('pointerdown', function (e) {
        touched = true; var p = at(e); held = { f: f, dx: p.x - f.x, dy: p.y - f.y };
        svg.insertBefore(f.el, dims); f.el.classList.add('held'); f.el.setPointerCapture(e.pointerId); measure(f); e.preventDefault();
      });
      f.el.addEventListener('pointermove', function (e) { if (!held || held.f !== f) return; var p = at(e); move(f, p.x - held.dx, p.y - held.dy); measure(f); });
      var end = function () { if (held && held.f === f) { held = null; f.el.classList.remove('held'); } };
      f.el.addEventListener('pointerup', end); f.el.addEventListener('pointercancel', end);
    });
    // 손가락으로 가구를 끌 때는 화면이 따라 올라가지 않게 한다(가구가 아닌 곳은 그대로 스크롤된다)
    svg.addEventListener('touchstart', function (e) { if (e.target.closest('.fur')) e.preventDefault(); }, { passive: false });
    function glide(f, x, y, ms) {
      if (calm) { move(f, x, y); measure(f); return Promise.resolve(); }
      var x0 = f.x, y0 = f.y, s = performance.now(); f.el.classList.add('held');
      return new Promise(function (ok) {
        (function step(n) {
          var k = clamp((n - s) / ms, 0, 1), q = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
          if (touched) { if (!held || held.f !== f) f.el.classList.remove('held'); ok(); return; }
          move(f, x0 + (x - x0) * q, y0 + (y - y0) * q); measure(f);
          if (k < 1) requestAnimationFrame(step); else { f.el.classList.remove('held'); ok(); }
        })(s);
      });
    }
    onView(svg, async function () {
      await wait(400); if (touched) return; await glide(items[1], 190, 14, 1300);
      await wait(250); if (touched) return; await glide(items[2], 244, 130, 800);
      await wait(250); if (touched) return; await glide(items[3], 300, 246, 1100);
    });
  })();

  /* ── 건네 ── */
  (function () {
    var app = $('#geonne'), grid = $('.lap-grid', app), air = $('.air', app), phone = $('.phone', app), toy = $('.toy--geonne', app);
    var C = ['#1f8d63', '#7fd3ab', '#ffc94d', '#f4694a', '#14694a', '#3a57e8'], slots = [], n = 0, visible = false, auto = 10;
    $('.app-in', app).appendChild(air);
    for (var i = 0; i < 24; i++) { var s = document.createElement('div'); s.className = 'file'; s.style.setProperty('--c', C[(i * 5 + (i / 6 | 0)) % 6]); grid.appendChild(s); slots.push(s); }
    function send() {
      if (n >= slots.length) { n = 0; slots.forEach(function (s, i) { setTimeout(function () { s.classList.remove('on'); }, calm ? 0 : i * 18); }); return; }
      var s = slots[n++];
      if (calm) { s.classList.add('on'); return; }
      var a = air.getBoundingClientRect(), p = phone.getBoundingClientRect(), g = grid.getBoundingClientRect(), i = n - 1;
      var f = document.createElement('div'); f.className = 'file'; f.style.setProperty('--c', s.style.getPropertyValue('--c')); air.appendChild(f);
      var x0 = p.left + p.width / 2 - a.left - 23, y0 = p.top + p.height * 0.45 - a.top, x1 = g.left + ((i % 6) + 0.5) * g.width / 6 - a.left - 23, y1 = g.top + ((i / 6 | 0) + 0.5) * g.height / 4 - a.top - 23;
      var top = Math.max(10, Math.min(y0, y1) - 60 - (i % 4) * 34), steps = [];
      for (var k = 0; k <= 12; k++) {
        var t = k / 12, u = 1 - t, cx = (x0 + x1) / 2;
        steps.push({ transform: 'translate(' + (u * u * x0 + 2 * u * t * cx + t * t * x1) + 'px,' + (u * u * y0 + 2 * u * t * (2 * top - (y0 + y1) / 2) + t * t * y1) + 'px) rotate(' + (t * 360) + 'deg) scale(' + (0.4 + Math.sin(Math.min(1, t * 1.15) * Math.PI) * 0.75) + ')' });
      }
      f.animate(steps, { duration: 900, easing: 'cubic-bezier(0.45, 0, 0.4, 1)' }).onfinish = function () { f.remove(); s.classList.add('on'); };
    }
    async function burst(k) { while (k--) { send(); await wait(130); } }
    phone.addEventListener('click', function () { burst(5); }); toy.addEventListener('click', function () { burst(5); });
    onView(toy, async function () { if (calm) { burst(24); return; } await wait(300); await burst(auto); while (n < slots.length) { await wait(1100); if (visible && !document.hidden) send(); } }, function (v) { visible = v; });
  })();

  /* ── 스탠드보드 ── */
  (function () {
    var easel = $('.easel'), qr = $('.qr', easel);
    function run() { qr.classList.remove('run'); void qr.getBoundingClientRect(); qr.classList.add('run'); }
    easel.addEventListener('click', run);
    onView(easel, run);
  })();

  /* ── 산후관리사 스케쥴러 ── */
  (function () {
    var field = $('.rota-field'), bars = [[0, 0, 3, '#e0552f'], [0, 4, 2, '#2f7f74'], [1, 1, 4, '#f2a03a'], [2, 0, 2, '#4c5fb8'], [2, 3, 4, '#c94f7c'], [3, 2, 2, '#7a5a3a']].map(function (b, i) {
      var el = document.createElement('button'); el.type = 'button'; el.tabIndex = -1; el.className = 'bar';
      var o = { el: el, y: b[0], x: b[1], n: b[2] };
      el.style.setProperty('--x', b[1]); el.style.setProperty('--n', b[2]); el.style.setProperty('--y', b[0]); el.style.setProperty('--c', b[3]);
      el.addEventListener('click', function () { shift(o); });
      field.appendChild(el); return o;
    });
    // 겹치는 일정이 없는 다음 관리사에게만 옮긴다(한 사람에게 같은 날 두 일정을 주지 않는다)
    function shift(o) {
      for (var k = 1; k < 4; k++) {
        var y = (o.y + k) % 4;
        if (bars.every(function (p) { return p === o || p.y !== y || p.x >= o.x + o.n || p.x + p.n <= o.x; })) { o.y = y; o.el.style.setProperty('--y', y); return true; }
      }
      o.el.animate && !calm && o.el.animate([{ translate: '0' }, { translate: '-5px' }, { translate: '5px' }, { translate: '0' }], 220);
    }
    onView(field, async function () { if (calm) return; for (var i of [5, 0, 1, 3]) { await wait(650); shift(bars[i]); } });
  })();

  /* ── Disk Health ── */
  (function () {
    var toy = $('.toy--diskhealth'), cv = $('.heat', toy), ssd = $('.ssd', toy), c = cv.getContext('2d'), v = [], heat = 0, shown = 0, visible = false, raf = 0, last = 0;
    for (var i = 0; i < 90; i++) v.push(0.16 + Math.sin(i / 6) * 0.03 + Math.sin(i / 2.3) * 0.015);
    function draw() {
      var r = Math.min(2, window.devicePixelRatio || 1), w = cv.clientWidth, h = cv.clientHeight;
      if (cv.width !== Math.round(w * r) || cv.height !== Math.round(h * r)) { cv.width = Math.round(w * r); cv.height = Math.round(h * r); }
      c.setTransform(r, 0, 0, r, 0, 0); c.clearRect(0, 0, w, h);
      c.strokeStyle = '#2c3947'; c.lineWidth = 1.5; c.beginPath();
      for (var k = 1; k < 5; k++) { c.moveTo(0, h * k / 5); c.lineTo(w, h * k / 5); } c.stroke();
      var X = function (i) { return i / (v.length - 1) * (w - 16); }, Y = function (a) { return h - 14 - a * (h - 34); };
      var gr = c.createLinearGradient(0, h, 0, 0); gr.addColorStop(0, '#46a6ff'); gr.addColorStop(0.45, '#46a6ff'); gr.addColorStop(0.7, '#ffc94d'); gr.addColorStop(1, '#ff5a38');
      c.strokeStyle = gr; c.lineWidth = 5; c.lineJoin = c.lineCap = 'round'; c.beginPath();
      v.forEach(function (a, i) { i ? c.lineTo(X(i), Y(a)) : c.moveTo(X(i), Y(a)); }); c.stroke();
      c.fillStyle = '#fff'; c.beginPath(); c.arc(X(v.length - 1), Y(v[v.length - 1]), 6, 0, 7); c.fill();
    }
    function tick(now) {
      raf = 0; if (!visible) return;
      if (now - last > 42) {
        last = now; heat *= 0.965; shown += (heat - shown) * 0.16;
        v.push(clamp(0.16 + shown * 0.8 + Math.sin(now / 480) * 0.02 + Math.sin(now / 170) * 0.012, 0, 1)); v.shift();
        ssd.style.setProperty('--hot', clamp(shown * 1.1, 0, 1).toFixed(3)); draw();
      }
      raf = requestAnimationFrame(tick);
    }
    var px = null;
    toy.addEventListener('pointermove', function (e) { if (px) heat = clamp(heat + Math.hypot(e.clientX - px.x, e.clientY - px.y) / 2600, 0, 1); px = { x: e.clientX, y: e.clientY }; });
    toy.addEventListener('pointerdown', function () { heat = clamp(heat + 0.35, 0, 1); });
    toy.addEventListener('pointerleave', function () { px = null; });
    new ResizeObserver(draw).observe(cv);
    onView(toy, async function () { if (calm) return; await wait(700); heat = 0.85; }, function (s) { visible = s; if (s && !calm && !raf) raf = requestAnimationFrame(tick); });
  })();

  /* ── 허브노트 ── */
  (function () {
    var paper = $('.paper'), ink = $('.ink', paper), cv = $('.scrib', paper), c = cv.getContext('2d'), wave = $$('.wave i', paper), pen = null, busy = 0;
    $$('path', ink).forEach(function (p, i) { p.style.setProperty('--d', [2600, 0, 650, 1400, 1950][i] + 'ms'); });
    function sing(ms) {                                             // 쓰는 동안 위의 녹음 물결도 함께 움직인다
      var until = performance.now() + ms; if (until > busy) { var idle = busy < performance.now(); busy = until; if (idle && !calm) beat(); }
    }
    function beat() {
      var on = performance.now() < busy;
      wave.forEach(function (w, i) { w.style.transform = 'scaleY(' + (on ? 0.2 + Math.abs(Math.sin(i * 1.7 + performance.now() / 130)) * Math.random() * 0.8 : 0.14) + ')'; });
      if (on) setTimeout(beat, 110);
    }
    onView(paper, function () { ink.classList.add('run'); sing(3500); });
    function fit() { var r = Math.min(2, window.devicePixelRatio || 1); cv.width = cv.clientWidth * r; cv.height = cv.clientHeight * r; c.setTransform(r, 0, 0, r, 0, 0); c.strokeStyle = '#f4694a'; c.lineWidth = 4; c.lineCap = c.lineJoin = 'round'; }
    new ResizeObserver(fit).observe(cv);
    function at(e) { var r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
    paper.addEventListener('pointerdown', function (e) { pen = at(e); paper.setPointerCapture(e.pointerId); c.beginPath(); c.moveTo(pen.x, pen.y); c.lineTo(pen.x + 0.1, pen.y); c.stroke(); sing(300); });
    paper.addEventListener('pointermove', function (e) {
      if (!pen) return; var p = at(e); c.beginPath(); c.moveTo(pen.x, pen.y); c.lineTo(p.x, p.y); c.stroke(); pen = p; sing(300);
    });
    ['pointerup', 'pointercancel'].forEach(function (n) { paper.addEventListener(n, function () { pen = null; }); });
  })();

  /* ── 로고 영상: 화면에 들어오면 한 번 재생하고 마지막 로고 장면에서 멈춘다 ──
     움직임 줄이기를 켰거나 재생이 막히면 표지 그림(마지막 장면)만 보여 준다. */
  (function () {
    var v = $('.reel-video');
    if (!v || calm) return;
    var poster = v.getAttribute('poster');
    v.removeAttribute('poster');          // 재생 전에는 첫 장면(빈 바탕)이라 띠와 똑같이 보인다
    v.preload = 'auto';
    onView(v, function () {
      var p = v.play();
      if (p && p.catch) p.catch(function () { v.setAttribute('poster', poster); });
    });
  })();
})();
