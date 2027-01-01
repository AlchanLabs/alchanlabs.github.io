/* 알찬랩스 3D 전시관 — 미리 그려 둔 실사 사진을 지점(stop)으로 잇고, 액자를 누르면 그 앱의 소개 카드를 띄운다.
   글은 gallery-data.js(홈페이지에서 뽑은 앱 소개 + 전시관 글, 15개 언어), 액자 위치는 tour-data.js 에서 온다. */
(function () {
  'use strict';
  var D = window.GALLERY_DATA, T = window.TOUR;
  var $ = function (s) { return document.querySelector(s); };
  var calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var IMG = 'img/';

  /* ── 언어: 홈페이지에서 고른 언어 → 브라우저 언어 → 한국어 ── */
  function pickLang() {
    var saved = null;
    try { saved = localStorage.getItem('alchanlabs-lang'); } catch (e) {}
    if (saved && D.text[saved]) return saved;
    var list = navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language || 'ko'];
    for (var i = 0; i < list.length; i++) {
      var l = String(list[i]).toLowerCase();
      if (l.indexOf('zh') === 0) return 'zh';
      var base = l.split('-')[0];
      if (D.text[base]) return base;
    }
    return 'ko';
  }
  var lang = pickLang(), L = D.text[lang];
  document.documentElement.lang = L.htmlLang;
  document.title = L.galTitle;
  document.querySelectorAll('[data-t]').forEach(function (el) { var v = L[el.getAttribute('data-t')]; if (v) el.textContent = v; });
  document.querySelectorAll('[data-t-aria]').forEach(function (el) { var v = L[el.getAttribute('data-t-aria')]; if (v) el.setAttribute('aria-label', v); });
  var nojs = document.querySelector('.nojs'); if (nojs) nojs.remove();

  /* ── 지점: 거리 → 입구 → 복도 5곳 ── */
  var STOPS = [
    { id: 's0_street', name: 'galStreet', fwd: 'galForward' },
    { id: 's1_door', name: 'galEntrance', fwd: 'galDoor' },
    { id: 'h0', name: 'galHall', fwd: 'galForward' },
    { id: 'h1', name: 'galHall', fwd: 'galForward' },
    { id: 'h2', name: 'galHall', fwd: 'galForward' },
    { id: 'h3', name: 'galHall', fwd: 'galForward' },
    { id: 'h4', name: 'galHall', fwd: 'galForward' }
  ];
  var cur = -1, detail = -1, busy = false, layerOn = 'A', imgCache = {};

  var layerA = $('#layerA'), layerB = $('#layerB'), spotsEl = $('#spots'), layers = $('#layers');
  var detailImg = $('#detailImg'), card = $('#card'), hint = $('#hint'), veil = $('#veil');
  var btnBack = $('#btnBack'), btnFwd = $('#btnFwd'), fwdText = $('#fwdText'), where = $('#where');
  var viewport = $('#viewport'), stage = $('#stage'), drawer = $('#drawer'), listBtn = $('#listBtn');

  function url(name) { return IMG + name + '.jpg'; }
  function preload(name) {
    if (imgCache[name]) return imgCache[name];
    imgCache[name] = new Promise(function (ok) {
      var im = new Image();
      im.onload = function () { (im.decode ? im.decode() : Promise.resolve()).then(ok, ok); };
      im.onerror = ok;
      im.src = url(name);
    });
    return imgCache[name];
  }

  /* ── 앱 글: 홈페이지와 같은 규칙으로 스토어 주소를 언어에 맞춘다 ── */
  function appText(ap, kind) { var k = ap.keys[kind]; return k ? (L[k] || '') : ''; }
  function resolveHref(l) {
    var h = l.per[lang] || l.per.en || l.per.ko || l.href;
    if (!/^https?:/.test(h)) return '../' + h;
    if (!l.fixed) h = h.replace(/apps\.apple\.com\/[a-z]{2}\//, 'apps.apple.com/' + D.APPLE_CC[lang] + '/');
    h = h.replace(/(play\.google\.com\/store\/apps\/details[^#]*[?&]hl=)[^&]*/, '$1' + D.PLAY_HL[lang]);
    h = h.replace(/(apps\.microsoft\.com\/detail[^#]*[?&]hl=)[^&]*/, '$1' + D.MS_HL[lang]);
    return h;
  }
  var MAIN = { viewAppStore: 1, viewPlay: 1, viewMs: 1, gnMac: 1, cgWin: 1, cgWeb: 1 };

  /* ── 눌림 영역 ── */
  function buildSpots(id) {
    spotsEl.textContent = '';
    (T.spots[id] || []).forEach(function (s) {
      var ap = D.apps[s.app];
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'spot';
      b.style.left = (s.x0 * 100) + '%'; b.style.top = (s.y0 * 100) + '%';
      b.style.width = ((s.x1 - s.x0) * 100) + '%'; b.style.height = ((s.y1 - s.y0) * 100) + '%';
      b.setAttribute('aria-label', appText(ap, 'name'));
      var n = document.createElement('span'); n.className = 'spot-name'; n.textContent = appText(ap, 'name'); b.appendChild(n);
      b.addEventListener('click', function () { if (!moved) openDetail(s.app, s); });
      b.addEventListener('pointerenter', function () { preload('c' + s.app); });
      b.addEventListener('focus', function () { preload('c' + s.app); });
      spotsEl.appendChild(b);
    });
  }

  /* ── 지점 이동: 두 사진 겹치기(앞으로 갈 땐 다가오고, 뒤로 갈 땐 물러나는 느낌) ── */
  function go(i, dir, instant) {
    if (i < 0 || i >= STOPS.length || busy) return Promise.resolve();
    var st = STOPS[i];
    busy = true;
    return preload(st.id).then(function () {
      var inEl = layerOn === 'A' ? layerB : layerA, outEl = layerOn === 'A' ? layerA : layerB;
      var d = dir >= 0 ? 'fwd' : 'back';
      inEl.src = url(st.id);
      inEl.className = 'layer ' + d + '-in';
      void inEl.offsetWidth;
      buildSpots(st.id);
      if (!instant) { outEl.classList.add('out-' + d); }
      inEl.classList.add('on');
      if (!instant) outEl.classList.remove('on'); else { outEl.className = 'layer'; }
      layerOn = layerOn === 'A' ? 'B' : 'A';
      cur = i;
      pan(0);
      updateUi(st);
      // 다음·이전 사진을 미리 받아 둔다
      [i + 1, i - 1].forEach(function (k) { if (STOPS[k]) preload(STOPS[k].id); });
      (T.spots[st.id] || []).forEach(function (s) { preload('c' + s.app); });
      return new Promise(function (ok) {
        setTimeout(function () { busy = false; if (!instant) outEl.className = 'layer'; ok(); }, calm || instant ? 0 : 850);
      });
    });
  }
  function updateUi(st) {
    where.classList.add('swap');
    setTimeout(function () { where.textContent = L[st.name]; where.classList.remove('swap'); }, calm ? 0 : 220);
    btnBack.disabled = cur === 0;
    btnFwd.disabled = cur === STOPS.length - 1;
    fwdText.textContent = L[st.fwd];
    var ds = $('#dots').children;
    for (var k = 0; k < ds.length; k++) ds[k].className = k === cur ? 'on' : '';
    var hasSpots = (T.spots[st.id] || []).length > 0;
    hint.classList.toggle('show', hasSpots && !hintShown);
    if (hasSpots) { hintShown = true; clearTimeout(hintT); hintT = setTimeout(function () { hint.classList.remove('show'); }, 4200); }
    else { hint.classList.remove('show'); }
    try { history.replaceState(null, '', '#' + st.id); } catch (e) {}
  }
  var hintShown = false, hintT = 0;

  /* ── 액자 눌렀을 때: 그 액자로 다가가며 사진이 바뀌고 소개 카드가 나온다 ── */
  function openDetail(appIdx, spot) {
    if (detail >= 0 || busy) return;
    detail = appIdx;
    var ap = D.apps[appIdx];
    var cx = spot ? (spot.x0 + spot.x1) / 2 : 0.5, cy = spot ? (spot.y0 + spot.y1) / 2 : 0.5;
    layers.style.setProperty('--ox', (cx * 100) + '%');
    layers.style.setProperty('--oy', (cy * 100) + '%');
    layers.style.setProperty('--zoom', spot ? Math.min(3, Math.max(1.6, 0.34 / Math.max(0.04, spot.x1 - spot.x0))) : 1.4);
    $('#cardIcon').src = '../assets/icons/' + ap.icon + '.png';
    $('#cardName').textContent = appText(ap, 'name');
    $('#cardStatus').textContent = appText(ap, 'status');
    $('#cardDesc').textContent = appText(ap, 'desc');
    window.galleryShots(ap.icon, lang, L, appText(ap, 'name')); card.scrollTop = 0;
    var links = $('#cardLinks'); links.textContent = '';
    ap.links.forEach(function (l) {
      var a = document.createElement('a');
      a.href = resolveHref(l); a.textContent = L[l.k] || '';
      if (/^https?:/.test(a.href) && !/alchanlabs\.com/.test(a.href)) { a.target = '_blank'; a.rel = 'noopener'; }
      if (!MAIN[l.k]) a.className = 'sub';
      links.appendChild(a);
    });
    preload('c' + appIdx).then(function () {
      detailImg.src = url('c' + appIdx);
      document.body.classList.add('in-detail');
      setTimeout(function () {
        card.hidden = false; card.classList.remove('leaving');
        var x = $('#cardX'); if (x) x.focus({ preventScroll: true });
      }, calm ? 0 : 420);
      try { history.replaceState(null, '', '#app-' + ap.icon); } catch (e) {}
    });
  }
  function closeDetail() {
    if (detail < 0) return;
    card.classList.add('leaving');
    setTimeout(function () {
      card.hidden = true;
      document.body.classList.remove('in-detail');
      detail = -1;
      if (cur >= 0) { try { history.replaceState(null, '', '#' + STOPS[cur].id); } catch (e) {} }
    }, calm ? 0 : 300);
  }

  /* ── 버튼·키보드 ── */
  btnFwd.addEventListener('click', function () { go(cur + 1, 1); });
  btnBack.addEventListener('click', function () { go(cur - 1, -1); });
  $('#cardX').addEventListener('click', closeDetail);
  $('#cardBack').addEventListener('click', closeDetail);
  // 소개 카드 바깥(사진)을 눌러도 닫힌다. 앱 목록이 열려 있으면 목록만 닫고, 밀던 손짓은 빼고 본다
  viewport.addEventListener('click', function (e) { if (detail >= 0 && !card.hidden && !card.classList.contains('leaving') && drawer.hidden && Math.abs(e.clientX - startX) < 10) closeDetail(); });
  listBtn.addEventListener('click', function () {
    var open = drawer.hidden; drawer.hidden = !open; listBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
  });
  document.addEventListener('click', function (e) {
    if (!drawer.hidden && !drawer.contains(e.target) && e.target !== listBtn && !listBtn.contains(e.target)) { drawer.hidden = true; listBtn.setAttribute('aria-expanded', 'false'); }
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') { if (detail >= 0) closeDetail(); else if (!drawer.hidden) { drawer.hidden = true; listBtn.setAttribute('aria-expanded', 'false'); listBtn.focus(); } return; }
    if (detail >= 0 || e.target.closest('input,textarea')) return;
    if (e.key === 'ArrowUp' || e.key === 'ArrowRight' || e.key === 'w') go(cur + 1, 1);
    else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft' || e.key === 's') go(cur - 1, -1);
  });

  /* 앱 목록에서 고르면 그 앱이 보이는 복도 지점으로 가서 바로 소개를 연다 */
  var dl = $('#drawerList');
  D.apps.forEach(function (ap, idx) {
    var li = document.createElement('li'), b = document.createElement('button');
    b.type = 'button';
    b.innerHTML = '<img src="../assets/icons/' + ap.icon + '.png" alt="" width="40" height="40"><b></b>';
    b.lastChild.textContent = appText(ap, 'name');
    b.addEventListener('click', function () {
      drawer.hidden = true; listBtn.setAttribute('aria-expanded', 'false');
      var jump = function () { openDetail(idx, null); };
      if (detail >= 0) { closeDetail(); setTimeout(jump, calm ? 0 : 420); }
      else if (cur < 2) { go(2, 1).then(function () { setTimeout(jump, calm ? 0 : 500); }); }
      else jump();
    });
    li.appendChild(b); dl.appendChild(li);
  });

  /* 점 표시 */
  STOPS.forEach(function () { $('#dots').appendChild(document.createElement('li')); });

  /* ── 좁은 화면: 손가락으로 사진을 좌우로 밀어 보기 ── */
  var panX = 0, startX = 0, startPan = 0, down = false, moved = false;
  function limit() { var extra = stage.offsetWidth - viewport.clientWidth; return Math.max(0, extra / 2); }
  function pan(v) { var m = limit(); panX = Math.max(-m, Math.min(m, v)); stage.style.setProperty('--pan', panX + 'px'); }
  viewport.addEventListener('pointerdown', function (e) { if (detail >= 0 || e.target.closest('.spot')) { moved = false; } down = true; moved = false; startX = e.clientX; startPan = panX; });
  window.addEventListener('pointermove', function (e) {
    if (!down || detail >= 0) return;
    var dx = e.clientX - startX;
    if (Math.abs(dx) > 6 && limit() > 0) { moved = true; viewport.classList.add('drag'); pan(startPan + dx); }
  });
  window.addEventListener('pointerup', function () { down = false; viewport.classList.remove('drag'); setTimeout(function () { moved = false; }, 0); });
  window.addEventListener('resize', function () { pan(panX); });

  /* ── 시작: 첫 사진이 준비되면 여는 중 화면을 걷는다. 주소 끝(#h2, #app-roomforge)이 있으면 그 자리로 ── */
  var hash = (location.hash || '').replace('#', '');
  var startIdx = 0, startApp = -1;
  STOPS.forEach(function (s, i) { if (s.id === hash) startIdx = i; });
  D.apps.forEach(function (a, i) { if (hash === 'app-' + a.icon) { startApp = i; startIdx = 2; } });
  Promise.all([preload(STOPS[startIdx].id), new Promise(function (ok) { setTimeout(ok, calm ? 0 : 500); })]).then(function () {
    return go(startIdx, 1, true);
  }).then(function () {
    veil.classList.add('done');
    if (startApp >= 0) setTimeout(function () { openDetail(startApp, null); }, 500);
  });
})();
