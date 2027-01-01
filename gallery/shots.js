/* 앱 소개 카드의 화면 그림 줄과 크게 보기. 걷는 전시관과 사진 전시관이 함께 쓴다. 그림 목록은 shots-data.js */
(function () {
  'use strict';
  var calm = matchMedia('(prefers-reduced-motion: reduce)').matches, box, pic, cnt, prev, next, list = [], at = 0, from = null, name = '', busy = 0;
  var ICON = { x: 'M6 6l12 12M18 6L6 18', p: 'M15 5l-7 7 7 7', n: 'M9 5l7 7-7 7' };
  function btn(cls, d, label, fn) {
    var b = document.createElement('button'); b.type = 'button'; b.className = cls; b.setAttribute('aria-label', label);
    b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + d + '"/></svg>'; b.addEventListener('click', fn); return b;
  }
  function build(L) {
    box = document.createElement('dialog'); box.className = 'zoom'; box.setAttribute('aria-label', L.galShots);
    pic = document.createElement('img'); pic.alt = ''; pic.draggable = false; pic.addEventListener('load', function () { box.classList.remove('wait'); });
    cnt = document.createElement('p'); cnt.className = 'zoom-n'; cnt.setAttribute('aria-live', 'polite');
    prev = btn('zoom-b zoom-p', ICON.p, L.galPrev, function () { show(at - 1); }); next = btn('zoom-b zoom-f', ICON.n, L.galNext, function () { show(at + 1); });
    box.append(pic, prev, next, btn('zoom-b zoom-x', ICON.x, L.galClose, close), cnt); document.body.append(box);
    box.addEventListener('click', function (e) { if (e.target === box) close(); }); box.addEventListener('cancel', function (e) { e.preventDefault(); close(); });
    var x0 = null; pic.addEventListener('pointerdown', function (e) { x0 = e.clientX; }); addEventListener('pointerup', function (e) { if (x0 === null) return; var d = e.clientX - x0; x0 = null; if (Math.abs(d) > 40) show(at + (d < 0 ? 1 : -1)); });
  }
  function show(i) {
    if (i < 0 || i >= list.length) return;
    at = i; box.classList.add('wait'); pic.src = list[i]; pic.alt = name + ' ' + (i + 1); if (pic.complete) box.classList.remove('wait');
    cnt.textContent = (i + 1) + ' / ' + list.length; cnt.hidden = prev.hidden = next.hidden = list.length < 2; prev.disabled = !i; next.disabled = i === list.length - 1;
    if (list[i + 1]) new Image().src = list[i + 1];
  }
  function close() {
    if (!box.open || busy) return; busy = setTimeout(function () { busy = 0; box.classList.remove('leaving'); box.close(); if (from && from.isConnected) from.focus({ preventScroll: true }); }, calm ? 0 : 220); box.classList.add('leaving');
  }
  /* 크게 보는 동안의 글쇠는 여기서만 받는다. 뒤의 카드가 함께 닫히거나 걸어가지 않게 먼저 가로챈다 */
  addEventListener('keydown', function (e) {
    if (!box || !box.open) return; e.stopImmediatePropagation();
    if (e.key === 'Escape') { e.preventDefault(); close(); } else if (e.key === 'ArrowRight') show(at + 1); else if (e.key === 'ArrowLeft') show(at - 1);
  }, true);
  window.galleryShots = function (icon, lang, L, appName) {
    var el = document.getElementById('cardShots'), d = (window.GALLERY_SHOTS || {})[icon]; el.textContent = ''; el.hidden = !d; if (!d) return;
    var l = d.langs.indexOf(lang) >= 0 ? lang : d.langs.indexOf('en') >= 0 ? 'en' : 'ko', urls = [], g = d.by && d.by[l] || d;
    for (var i = 1; i <= g.n; i++) urls.push('shots/' + icon + '-' + l + '-' + i + '.webp?v=20270113');
    el.setAttribute('aria-label', L.galShots); el.scrollLeft = 0;
    urls.forEach(function (u, i) {
      var b = document.createElement('button'), m = new Image(); b.type = 'button'; b.className = 'shot'; b.style.aspectRatio = g.w + ' / ' + g.h; b.setAttribute('aria-label', L.galShots + ' ' + (i + 1));
      m.alt = ''; m.draggable = false; m.onload = function () { b.classList.add('on'); }; m.src = u; b.append(m);
      b.addEventListener('click', function () { if (!box) build(L); if (box.open) return; list = urls; name = appName; from = b; show(i); box.showModal(); }); el.append(b);
    });
  };
})();
