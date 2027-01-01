/* 글·단추·소개 카드·앱 목록·안내. 글은 gallery-data.js(홈페이지에서 뽑음, 15개 언어). */
export function initUi(api) {
  const D = window.GALLERY_DATA, $ = s => document.querySelector(s), calm = api.calm;
  const pick = () => {
    let s = null; try { s = localStorage.getItem('alchanlabs-lang'); } catch (e) {} if (s && D.text[s]) return s;
    for (const l0 of navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language || 'ko']) { const l = String(l0).toLowerCase(); if (l.startsWith('zh')) return 'zh'; if (D.text[l.split('-')[0]]) return l.split('-')[0]; } return 'ko';
  };
  const lang = pick(), L = D.text[lang]; document.documentElement.lang = L.htmlLang; document.title = L.galTitle;
  document.querySelectorAll('[data-t]').forEach(e => { const v = L[e.dataset.t]; if (v) e.textContent = v; }); document.querySelectorAll('[data-t-aria]').forEach(e => { const v = L[e.dataset.tAria]; if (v) e.setAttribute('aria-label', v); });
  const veil = $('#veil'), card = $('#card'), drawer = $('#drawer'), listBtn = $('#listBtn'), help = $('#help'), where = $('#where'), spotsEl = $('#spots'), fadeEl = $('#fade'), mark = $('#mark'), back = $('#btnBack'), fwd = $('#btnFwd'), stickEl = $('#stick'), knob = $('#knob');
  const txt = (a, k) => a.keys[k] ? L[a.keys[k]] || '' : '', MAIN = { viewAppStore: 1, viewPlay: 1, viewMs: 1, gnMac: 1, cgWin: 1, cgWeb: 1 };
  const href = l => { let h = l.per[lang] || l.per.en || l.per.ko || l.href; if (!/^https?:/.test(h)) return '../' + h; if (!l.fixed) h = h.replace(/apps\.apple\.com\/[a-z]{2}\//, 'apps.apple.com/' + D.APPLE_CC[lang] + '/'); return h.replace(/(play\.google\.com\/store\/apps\/details[^#]*[?&]hl=)[^&]*/, '$1' + D.PLAY_HL[lang]).replace(/(apps\.microsoft\.com\/detail[^#]*[?&]hl=)[^&]*/, '$1' + D.MS_HL[lang]); };
  const hash = h => { try { history.replaceState(null, '', location.pathname + location.search + (h ? '#' + h : '')); } catch (e) {} };
  let open = -1, opening = false, lastFocus = null, whereKey = '', stopI = -1, markP = null, helped = 0;
  document.body.classList.toggle('touch', api.touch);

  const spots = D.apps.map((a, i) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'spot'; b.dataset.i = i; b.hidden = true; b.setAttribute('aria-label', txt(a, 'name')); const n = document.createElement('span'); n.className = 'spot-name'; n.textContent = txt(a, 'name'); b.append(n); b.addEventListener('click', e => { if (e.detail === 0) openApp(i); }); spotsEl.append(b); return b; });   // 마우스·손가락은 walk.mjs 가, 글쇠(Enter)는 여기서

  function fade(mid) { fadeEl.classList.add('on'); setTimeout(() => { mid(); setTimeout(() => fadeEl.classList.remove('on'), 90); }, calm ? 30 : 320); }
  function fill(i) {
    const a = D.apps[i]; $('#cardIcon').src = '../assets/icons/' + a.icon + '.png'; $('#cardName').textContent = txt(a, 'name'); $('#cardStatus').textContent = txt(a, 'status'); $('#cardDesc').textContent = txt(a, 'desc'); window.galleryShots(a.icon, lang, L, txt(a, 'name')); card.scrollTop = 0;
    const ls = $('#cardLinks'); ls.textContent = ''; for (const l of a.links) { const e = document.createElement('a'); e.href = href(l); e.textContent = L[l.k] || ''; if (/^https?:/.test(href(l)) && !/alchanlabs\.com/.test(href(l))) { e.target = '_blank'; e.rel = 'noopener'; } if (!MAIN[l.k]) e.className = 'sub'; ls.append(e); }
  }
  function openApp(i) {
    if (opening || open === i) return; const from = open; if (from < 0) lastFocus = document.activeElement; open = i; opening = true; closeDrawer(); hideHelp(); card.classList.add('leaving'); document.body.classList.add('in-detail');
    api.open(i, () => { fill(i); card.hidden = false; card.classList.remove('leaving'); opening = false; $('#cardX').focus({ preventScroll: true }); hash('app-' + D.apps[i].icon); });
  }
  function closeApp() { if (open < 0 || opening) return; opening = true; card.classList.add('leaving'); api.close(); setTimeout(() => { card.hidden = true; open = -1; opening = false; document.body.classList.remove('in-detail'); hash(''); if (lastFocus && lastFocus.isConnected && !lastFocus.hidden) lastFocus.focus({ preventScroll: true }); else document.activeElement.blur(); }, calm ? 0 : 320); }
  $('#cardX').addEventListener('click', closeApp); $('#cardBack').addEventListener('click', closeApp);
  const closeDrawer = () => { drawer.hidden = true; listBtn.setAttribute('aria-expanded', 'false'); };
  listBtn.addEventListener('click', () => { const o = drawer.hidden; drawer.hidden = !o; listBtn.setAttribute('aria-expanded', String(o)); });
  /* 소개 카드 바깥(3D 화면)을 눌러도 닫힌다. 밀어서 둘러보려던 손짓이나, 앱 목록을 닫으려고 누른 것은 빼고 본다 */
  let out = null; const view = $('#viewport');
  addEventListener('pointerdown', e => { out = open >= 0 && !opening && drawer.hidden && e.button === 0 && view.contains(e.target) ? [e.clientX, e.clientY] : null; }, true);
  view.addEventListener('click', e => { if (out && Math.hypot(e.clientX - out[0], e.clientY - out[1]) < 10) closeApp(); out = null; });
  addEventListener('pointerdown', e => { if (!drawer.hidden && !drawer.contains(e.target) && !listBtn.contains(e.target)) closeDrawer(); }, true);
  addEventListener('keydown', e => { if (e.key !== 'Escape') return; if (open >= 0) closeApp(); else if (!drawer.hidden) { closeDrawer(); listBtn.focus(); } });
  D.apps.forEach((a, i) => { const li = document.createElement('li'), b = document.createElement('button'); b.type = 'button'; b.innerHTML = '<img src="../assets/icons/' + a.icon + '.png" alt="" width="40" height="40"><b></b>'; b.lastChild.textContent = txt(a, 'name'); b.addEventListener('click', () => openApp(i)); li.append(b); $('#drawerList').append(li); });

  /* 안내: 처음에 조작법, 복도에 들어서면 그림을 눌러 보라는 말 */
  function showHelp(k, ms) { help.textContent = L[k] || ''; help.classList.add('show'); clearTimeout(help.t); if (ms) help.t = setTimeout(hideHelp, ms); } const hideHelp = () => help.classList.remove('show');
  const go = d => { const i = Math.min(api.STOPS.length - 1, Math.max(0, stopI + d)); if (i !== stopI || d > 0) { api.stop(i); want = i; moved('bar'); } }; let want = -1;
  fwd.addEventListener('click', () => go(1)); back.addEventListener('click', () => go(-1));
  function moved(how) { if (how === 'look' ? ++helped > 90 : ++helped > 4) if (!help.hall) hideHelp(); }

  return {
    openApp, fade, moved, busy: () => open >= 0 || opening,
    spot(i, r) { const b = spots[i]; if (!r || open >= 0) { if (!b.hidden) b.hidden = true; return; } if (b.hidden) b.hidden = false; b.style.transform = 'translate(' + r[0].toFixed(1) + 'px,' + r[1].toFixed(1) + 'px)'; b.style.width = r[2].toFixed(1) + 'px'; b.style.height = r[3].toFixed(1) + 'px'; b.style.zIndex = 100 - Math.round(r[4] * 4); b.style.setProperty('--dot', Math.max(.45, Math.min(1, 7 / r[4])).toFixed(2)); },
    where(k, near) { if (k !== whereKey) { whereKey = k; where.textContent = L[k]; if (k === 'galHall' && !help.hall && open < 0) { help.hall = true; showHelp('galHint', 5200); } } if (near !== stopI) { stopI = near; back.disabled = near === 0; fwd.disabled = near === api.STOPS.length - 1; $('#fwdText').textContent = L[near === 1 ? 'galDoor' : 'galForward']; document.querySelectorAll('#dots li').forEach((e, i) => e.className = i === near ? 'on' : ''); } },
    marker(p) { markP = p; mark.classList.remove('go'); if (p) { void mark.offsetWidth; mark.classList.add('go'); } },
    place(fn) { if (!markP) return; const r = fn(markP); mark.style.visibility = r ? '' : 'hidden'; if (r) mark.style.transform = 'translate(' + r[0] + 'px,' + r[1] + 'px) scale(' + r[2] + ')'; },
    ready() { veil.classList.add('done'); setTimeout(() => { if (open < 0 && !api.inHall) showHelp(api.touch ? 'galWalkTouch' : 'galWalkKeys', 9000); }, 700); api.STOPS.forEach(() => $('#dots').append(document.createElement('li'))); stopI = -1; },
    /* 왼쪽 아래 둥근 손잡이(손가락 기기) */
    stick(cb) { let id = null, cx, cy; const R = 38, set = (x, y) => { knob.style.transform = 'translate(' + x + 'px,' + y + 'px)'; cb({ x: Math.abs(x) < 5 ? 0 : x / R, y: Math.abs(y) < 5 ? 0 : y / R }); };
      stickEl.addEventListener('pointerdown', e => { if (open >= 0) return; id = e.pointerId; const r = stickEl.getBoundingClientRect(); cx = r.left + r.width / 2; cy = r.top + r.height / 2; stickEl.setPointerCapture(id); stickEl.classList.add('on'); mv(e); e.stopPropagation(); });
      const mv = e => { if (e.pointerId !== id) return; let x = e.clientX - cx, y = e.clientY - cy; const d = Math.hypot(x, y); if (d > R) { x *= R / d; y *= R / d; } set(x, y); }, end = e => { if (e.pointerId !== id) return; id = null; stickEl.classList.remove('on'); set(0, 0); };
      stickEl.addEventListener('pointermove', mv); stickEl.addEventListener('pointerup', end); stickEl.addEventListener('pointercancel', end); }
  };
}
