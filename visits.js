/* 방문자 수(오늘·전체) 표시.
 * - 한 브라우저는 하루(한국 시간)에 한 번만 센다. 센 날짜만 이 기기에 적는다(localStorage).
 * - IP·쿠키·기기 정보는 서버로 보내지 않는다. 보내는 것은 「세어 달라」는 요청 하나뿐.
 * - 서버 주소(data-api)가 비어 있거나 서버가 답하지 않으면 아무것도 보이지 않는다. */
(function () {
  var box = document.getElementById('visits');
  var api = box && box.getAttribute('data-api');
  if (!box || !api) return;

  var KEY = 'alchanlabs-visit-day';
  var today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(new Date());
  var last = null, canStore = true;
  try { last = localStorage.getItem(KEY); } catch (e) { canStore = false; }
  // 날짜를 기억할 수 없는 브라우저(사생활 보호 모드 등)는 세지 않고 숫자만 읽는다.
  var shouldCount = canStore && last !== today;

  function fmt(n) { return Number(n).toLocaleString(document.documentElement.lang || 'ko'); }
  function show(d) {
    if (!d || typeof d.today !== 'number' || typeof d.total !== 'number') return;
    document.getElementById('visTodayN').textContent = fmt(d.today);
    document.getElementById('visTotalN').textContent = fmt(d.total);
    box.classList.add('on');
    // 언어를 바꾸면 숫자 모양(쉼표·점)도 그 언어에 맞춘다
    document.addEventListener('langchange', function () {
      document.getElementById('visTodayN').textContent = fmt(d.today);
      document.getElementById('visTotalN').textContent = fmt(d.total);
    });
  }

  fetch(api.replace(/\/$/, '') + (shouldCount ? '/hit' : '/count'), { method: shouldCount ? 'POST' : 'GET' })
    .then(function (r) { return r.ok ? r.json() : null; })
    .then(function (d) {
      if (shouldCount && d) { try { localStorage.setItem(KEY, today); } catch (e) {} }
      show(d);
    })
    .catch(function () { /* 서버가 없으면 그냥 안 보임 */ });
})();
