'use strict';
/* 마더텅 고2 영어 독해 홀수번 채점 — 화면 코드 */

const CIRC = ['', '①', '②', '③', '④', '⑤'];
const $ = (s, el = document) => el.querySelector(s);
const pad2 = n => String(n).padStart(2, '0');
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const D = { stats: {}, P: {}, list: [], days: [], types: [], key: {}, expl: {}, meta: {}, dims: {}, tips: {} };
const isTip = id => id.startsWith('tip-');
let items = {};            // id -> {first, ans, ts}
const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

/* ---------- 저장: 이 기기(localStorage·IndexedDB) + 비공개 GitHub 저장소(공유·백업) ----------
   책 내용(문제·정답·해설 이미지)과 기록은 비공개 저장소에만 있고, 이 공개 페이지에는 없다.
   토큰은 이 기기 브라우저에만 저장된다(공부 계획 앱과 같은 주소라 그 토큰을 같이 쓴다). */
const REPO = 'Topam-0629/study-planner-data'; const PRE = 'mt/';   // 계획 앱 비공개 저장소의 mt/ 폴더(계획 앱 토큰 그대로 사용)
const API = (location.hostname === 'localhost' && localStorage.getItem('mt-api')) || 'https://api.github.com';
function token() {
  try { const t = localStorage.getItem('mt-gh-token'); if (t) return t; } catch { }
  try { const c = JSON.parse(localStorage.getItem('sp-gh-v1') || 'null'); if (c && c.token) return c.token; } catch { }
  return '';
}
function ghErr(r) { const e = new Error('GitHub ' + r.status); e.status = r.status; return e; }
function ghFetch(path, { method = 'GET', raw = false, body } = {}) {
  const h = { Authorization: 'Bearer ' + token(), Accept: raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' };
  if (body) h['Content-Type'] = 'application/json';
  const enc = (PRE + path).split('/').map(encodeURIComponent).join('/');
  return fetch(`${API}/repos/${REPO}/contents/${enc}${method === 'GET' ? '?ref=main&t=' + Date.now() : ''}`, { method, headers: h, body: body ? JSON.stringify(body) : undefined, cache: 'no-store' });
}
function b64enc(str) { const b = new TextEncoder().encode(str); let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000)); return btoa(s); }
function b64dec(x) { const s = atob(x.replace(/\s/g, '')); const b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); return new TextDecoder().decode(b); }
async function readJSON(path) {          // {data, sha} · 없으면 {data:null, sha:null}
  const r = await ghFetch(path);
  if (r.status === 404) return { data: null, sha: null };
  if (!r.ok) throw ghErr(r);
  const j = await r.json();
  if (j.content) return { data: JSON.parse(b64dec(j.content) || 'null'), sha: j.sha };
  const r2 = await ghFetch(path, { raw: true }); if (!r2.ok) throw ghErr(r2);
  return { data: JSON.parse(await r2.text()), sha: j.sha };
}
async function putJSON(path, obj, sha, msg) {
  const body = { message: msg || 'update ' + path, content: b64enc(JSON.stringify(obj)), branch: 'main' };
  if (sha) body.sha = sha;
  const r = await ghFetch(path, { method: 'PUT', body });
  if (r.status === 409 || r.status === 422) { const e = new Error('conflict'); e.status = 409; throw e; }
  if (!r.ok) throw ghErr(r);
  return (await r.json()).content.sha;
}
/* 자료 파일(이미지·목록): 한 번 받으면 이 기기 캐시에 보관 → 학교에서 인터넷이 약해도 열림 */
const ASSET_CACHE = 'mt-assets-v1';
const blobURLs = new Map();
async function cacheOpen() { try { return await caches.open(ASSET_CACHE); } catch { return null; } }
async function getAsset(path, { fresh = false } = {}) {
  const key = 'https://mt-odd.local/' + path; const c = await cacheOpen();
  if (c && !fresh) { const hit = await c.match(key); if (hit) return hit; }
  try {
    const r = await ghFetch(path, { raw: true });
    if (!r.ok) throw ghErr(r);
    const blob = await r.blob();
    if (c) await c.put(key, new Response(blob, { headers: { 'Content-Type': r.headers.get('Content-Type') || '' } }));
    return new Response(blob);
  } catch (e) {
    if (c && fresh) { const hit = await c.match(key); if (hit) return hit; }
    throw e;
  }
}
async function assetURL(path) {
  if (blobURLs.has(path)) return blobURLs.get(path);
  const type = /\.png$/i.test(path) ? 'image/png' : /\.jpe?g$/i.test(path) ? 'image/jpeg' : /\.webp$/i.test(path) ? 'image/webp' : '';
  const p = getAsset(path).then(r => r.arrayBuffer()).then(b => URL.createObjectURL(new Blob([b], { type })));
  blobURLs.set(path, p); p.catch(() => blobURLs.delete(path));
  return p;
}
function hydrate(root) {
  root.querySelectorAll('img[data-src]').forEach(im => {
    assetURL(im.dataset.src).then(u => { im.src = u; }).catch(() => { im.alt = '이미지를 못 불러왔어요'; im.classList.add('broken'); });
  });
}
async function prefetch(paths, onProgress) {
  const c = await cacheOpen(); let done = 0;
  const todo = [];
  for (const p of paths) { if (c && await c.match('https://mt-odd.local/' + p)) done++; else todo.push(p); }
  onProgress && onProgress(done, paths.length);
  let i = 0;
  async function worker() { while (i < todo.length) { const p = todo[i++]; try { await getAsset(p); } catch { } done++; onProgress && onProgress(done, paths.length); } }
  await Promise.all([worker(), worker(), worker(), worker()]);
}

const idb = (() => {
  let dbp = null; const mem = new Map();
  function db() {
    if (!dbp) dbp = new Promise((res, rej) => {
      try {
        const r = indexedDB.open('mt-odd', 1);
        r.onupgradeneeded = () => r.result.createObjectStore('ink');
        r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
      } catch (e) { rej(e); }
    });
    return dbp;
  }
  async function op(mode, fn) {
    const d = await db();
    return new Promise((res, rej) => {
      const tx = d.transaction('ink', mode); const q = fn(tx.objectStore('ink'));
      q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error);
    });
  }
  return {
    async get(k) { try { return await op('readonly', s => s.get(k)); } catch { return mem.get(k); } },
    async put(k, v) { mem.set(k, v); try { await op('readwrite', s => s.put(v, k)); } catch { } },
  };
})();

function loadItems() { try { items = JSON.parse(localStorage.getItem('mt_items') || '{}'); } catch { items = {}; } }
function saveItemsLocal() { try { localStorage.setItem('mt_items', JSON.stringify(items)); } catch { } }
function mergeItems(remote) {
  let changed = false;
  for (const [k, v] of Object.entries(remote || {})) {
    const l = items[k];
    if (!l || (v.ts || 0) > (l.ts || 0)) { items[k] = v; changed = true; }
  }
  if (changed) saveItemsLocal();
  return changed;
}
/* 올릴 것 목록은 기기에 적어 둬서, 인터넷이 끊겨도 나중에 올라간다 */
const dirty = (() => { try { return JSON.parse(localStorage.getItem('mt_dirty') || '{"items":false,"ink":[]}'); } catch { return { items: false, ink: [] }; } })();
function saveDirty() { try { localStorage.setItem('mt_dirty', JSON.stringify(dirty)); } catch { } }
let pushTimer = null, pushing = false;
function queuePush(kind, id) {
  if (kind === 'items') dirty.items = true; else if (!dirty.ink.includes(id)) dirty.ink.push(id);
  saveDirty(); setSync('saving'); clearTimeout(pushTimer); pushTimer = setTimeout(push, 1500);
}
async function push() {
  if (pushing) { clearTimeout(pushTimer); pushTimer = setTimeout(push, 1000); return; }
  if (!dirty.items && !dirty.ink.length) return;
  pushing = true;
  try {
    if (dirty.items) {
      for (let n = 0; ; n++) {
        const f = await readJSON('records/items.json');
        mergeItems(f.data || {});
        try { await putJSON('records/items.json', items, f.sha, '채점 기록'); break; }
        catch (e) { if (e.status !== 409 || n > 3) throw e; }
      }
      dirty.items = false; saveDirty();
    }
    while (dirty.ink.length) {
      const id = dirty.ink[0]; const local = await idb.get(id);
      for (let n = 0; ; n++) {
        const f = await readJSON(`ink/${id}.json`);
        if (f.data && (f.data.ts || 0) > ((local && local.ts) || 0)) { await idb.put(id, f.data); if (ink && ink.id === id) ink.adopt(f.data); break; }
        try { await putJSON(`ink/${id}.json`, local || { s: [], ts: Date.now() }, f.sha, '필기 ' + id); break; }
        catch (e) { if (e.status !== 409 || n > 3) throw e; }
      }
      dirty.ink.shift(); saveDirty();
    }
    setSync('ok');
  } catch (e) {
    setSync(e.status === 401 || e.status === 403 || e.status === 404 ? 'auth' : 'off');
    clearTimeout(pushTimer); pushTimer = setTimeout(push, 20000);
  } finally { pushing = false; }
}
function setSync(s) {
  const el = $('#sync');
  el.textContent = { ok: 'GitHub에 저장됨', saving: '저장 중…', off: '인터넷 안 됨 · 이 기기에 저장', auth: '토큰 확인 필요' }[s] || '';
  el.className = s === 'off' || s === 'auth' ? 'bad' : '';
}
async function pull() {
  try {
    const f = await readJSON('records/items.json');
    mergeItems(f.data || {});
    setSync(dirty.items || dirty.ink.length ? 'saving' : 'ok');
    if (dirty.items || dirty.ink.length) { clearTimeout(pushTimer); pushTimer = setTimeout(push, 500); }
  } catch (e) { setSync(e.status === 401 || e.status === 403 || e.status === 404 ? 'auth' : 'off'); }
}
async function pullInk(id) {         // 다른 기기에서 쓴 필기 받아 오기
  try {
    const f = await readJSON(`ink/${id}.json`); if (!f.data) return;
    const l = await idb.get(id);
    if (!l || (f.data.ts || 0) > (l.ts || 0)) { await idb.put(id, f.data); if (ink && ink.id === id && !ink._dirty) ink.adopt(f.data); }
  } catch { }
}

/* ---------- 채점 상태 ---------- */
function status(id) {               // 첫 시도 기준
  if (isTip(id)) return 'tip';
  const it = items[id]; if (!it) return 'none';
  if (it.first == null) return it.ans != null ? 'pick' : 'none';   // 골랐지만 아직 채점 전
  const k = D.key[id]; if (!k) return 'pend';
  return it.first === k ? 'ok' : 'ng';
}
function stats(ids) {
  let done = 0, ok = 0, ng = 0, pend = 0, pick = 0;
  ids = ids.filter(id => !isTip(id));
  for (const id of ids) { const s = status(id); if (s !== 'none' && s !== 'pick') done++; if (s === 'ok') ok++; if (s === 'ng') ng++; if (s === 'pend') pend++; if (s === 'pick') pick++; }
  return { n: ids.length, done, ok, ng, pend, pick };
}
function bar(s) {
  const w = x => (100 * x / s.n).toFixed(2) + '%';
  return `<div class="bar"><i class="ok" style="width:${w(s.ok)}"></i><i class="ng" style="width:${w(s.ng)}"></i><i class="pend" style="width:${w(s.pend)}"></i></div>`;
}
function scoreText(s) {
  if (!s.done) return `<span class="muted">0/${s.n}</span>`;
  const graded = s.ok + s.ng;
  return graded ? `${s.ok}/${graded}${s.pend ? ` <span class="muted small">+${s.pend}</span>` : ''}` : `<span class="muted">${s.done}/${s.n}</span>`;
}
const dayDone = n => !!(items['day-' + n] && items['day-' + n].done);
function setDayDone(n, v) { items['day-' + n] = { done: v, ts: Date.now() }; saveItemsLocal(); queuePush('items'); }
function dayLabel(d) {
  if (d.label) return d.label;           // 장문 '지문 번갈아' 일차처럼 묶음이 여러 개면 days.json에 이름이 있음
  return d.ranges.map(([t, a, b]) => `${pad2(t)} ${D.types[t - 1]} ${pad2(a)}~${pad2(b)}번`).join(' · ');
}

/* ---------- 화면 ---------- */
const app = $('#app');
function setHeader(title, back) {   // 계획 앱 안(/study-planner/mt/)에서는 첫 화면에 '‹ 계획표' 버튼
  $('#title').textContent = title;
  const b = $('#backBtn'); b.hidden = !back; if (back) { b.href = back; b.textContent = '‹'; }
  else { b.hidden = false; b.href = '../'; b.textContent = '‹ 계획표'; }
}
function tabs(on) {
  const w = D.list.filter(p => status(p.id) === 'ng').length;
  const t = [['#/', '일차별', 'day'], ['#/types', '유형별', 'type'], ['#/wrong', `틀린 문제 ${w}`, 'wrong'], ['#/saved', `다시 볼 문제 ${savedIds().length}`, 'saved'], ['#/vocab', '단어장', 'vocab'], ['#/info', '도움말', 'info']];
  return `<nav class="tabs">${t.map(([h, l, k]) => `<a href="${h}" class="${k === on ? 'on' : ''}">${l}</a>`).join('')}</nav>`;
}
function keyBanner() {
  const n = Object.keys(D.key).length;
  if (!n) return `<div class="banner">정답표가 아직 없어요. 답을 고르면 기록만 해 두고, 정답표가 들어오면 자동으로 채점돼요.</div>`;
  if (n < D.list.length) return `<div class="banner">정답표 ${n}/${D.list.length}문제만 들어 있어요. 나머지는 기록만 해 둬요.</div>`;
  return '';
}
function firstUnsolved(ids) {        // 아직 하나도 안 풀었으면 처음(유형 TIP)부터
  if (!ids.some(id => !isTip(id) && status(id) !== 'none')) return 1;
  const i = ids.findIndex(id => status(id) === 'none'); return i < 0 ? 1 : i + 1;
}
/* 유형 TIP(유형 공략법·필수 암기 어휘와 표현·대표 예제)은 그 유형 01번 바로 앞에 둔다 */
function dayIds(d) {
  const out = [];
  for (const [t, a, b] of d.ranges) {
    if (a === 1 && D.tips[pad2(t)]) out.push('tip-' + pad2(t));
    out.push(...d.ids.filter(id => { const q = D.P[id]; return q.type === t && q.num >= a && q.num <= b; }));
  }
  return out;
}
function typeIds(t) { const ids = D.list.filter(p => p.type === t).map(p => p.id); return D.tips[pad2(t)] ? ['tip-' + pad2(t), ...ids] : ids; }

function viewHome() {
  setHeader('마더텅 고2 영어 독해 · 홀수번', null); hideToolbar();
  const all = stats(D.list.map(p => p.id));
  let h = tabs('day') + keyBanner();
  h += `<div class="sum">전체 ${all.n}문제 중 <b>${all.done}</b>문제 풀었어요${all.ok + all.ng ? ` · 정답 <b>${all.ok}</b>/${all.ok + all.ng} (${Math.round(100 * all.ok / (all.ok + all.ng))}%)` : ''}<br><span class="muted small">점수는 첫 시도 기준이에요. 다시 풀어도 첫 답이 점수에 남아요.</span></div>`;
  h += '<div class="list">';
  for (const d of D.days) {
    const s = stats(d.ids), fin = dayDone(d.day) || s.done === s.n;
    h += `<a class="card ${fin ? 'done' : ''}" href="#/d/${d.day}/${firstUnsolved(dayIds(d))}">
      <div class="h"><span class="d">${pad2(d.day)}일차</span>${fin ? '<span class="tag">완료</span>' : `<span class="sc">${scoreText(s)}</span>`}</div>
      <div class="s">${esc(dayLabel(d))}<br>${esc(d.kind || '홀수번')} ${d.ids.length}문제</div>${bar(s)}</a>`;
  }
  app.innerHTML = h + '</div>';
}
function viewTypes() {
  setHeader('유형별', '#/'); hideToolbar();
  let h = tabs('type') + keyBanner() + '<div class="list">';
  D.types.forEach((name, i) => {
    const ids = D.list.filter(p => p.type === i + 1).map(p => p.id); const s = stats(ids);
    h += `<a class="card ${s.done === s.n ? 'done' : ''}" href="#/t/${i + 1}/${firstUnsolved(typeIds(i + 1))}">
      <div class="h"><span class="d">${pad2(i + 1)} ${esc(name)}</span><span class="sc">${scoreText(s)}</span></div>
      <div class="s">${i + 1 >= 16 ? '지문 번갈아' : '홀수번'} ${ids.length}문제</div>${bar(s)}</a>`;
  });
  app.innerHTML = h + '</div>';
}
const saved = id => !!(items['b:' + id] && items['b:' + id].on);   // 다시 볼 문제(맞힌 것도 저장)
function setSaved(id, on) { items['b:' + id] = { on, ts: Date.now() }; saveItemsLocal(); queuePush('items'); }
function savedIds() { return D.list.filter(p => saved(p.id)).map(p => p.id); }
function viewSaved() {
  setHeader('다시 볼 문제', '#/'); hideToolbar();
  const S = savedIds();
  let h = tabs('saved');
  if (!S.length) { app.innerHTML = h + `<div class="sum">아직 저장한 문제가 없어요.<br><span class="muted small">채점한 뒤 문제 아래 <b>다시 볼 문제 저장</b>을 누르면 맞힌 문제도 여기에 모여요.</span></div>`; return; }
  h += `<div class="sum">저장한 문제 <b>${S.length}</b>개 · <a href="#/s/1">처음부터 다시 보기 ›</a></div>`;
  for (const d of D.days) {
    const ids = d.ids.filter(id => S.includes(id)); if (!ids.length) continue;
    h += `<h2 class="sec">${pad2(d.day)}일차 · ${esc(dayLabel(d))}</h2><div class="chips">`;
    for (const id of ids) { const p = D.P[id]; h += `<a class="${status(id)}" href="#/s/${S.indexOf(id) + 1}" title="${esc(p.src)}">${pad2(p.type)}-${pad2(p.num)}</a>`; }
    h += '</div>';
  }
  app.innerHTML = h + `<p class="muted small">초록은 맞힌 문제, 빨강은 틀린 문제예요. 저장을 풀려면 문제 화면에서 <b>저장됨</b>을 다시 누르세요.</p>`;
}
function wrongIds() { return D.list.filter(p => status(p.id) === 'ng').map(p => p.id); }
function viewWrong() {
  setHeader('틀린 문제', '#/'); hideToolbar();
  const w = wrongIds();
  let h = tabs('wrong');
  if (!w.length) { app.innerHTML = h + `<p class="muted pad">아직 틀린 문제가 없어요.</p>`; return; }
  h += `<div class="sum">첫 시도에서 틀린 문제 <b>${w.length}</b>개 · <a href="#/w/1">처음부터 다시 보기 ›</a></div>`;
  for (const d of D.days) {
    const ids = d.ids.filter(id => w.includes(id)); if (!ids.length) continue;
    h += `<h2 class="sec">${pad2(d.day)}일차 · ${esc(dayLabel(d))}</h2><div class="chips">`;
    for (const id of ids) {
      const p = D.P[id], it = items[id]; const fixed = it.ans != null && it.ans === D.key[id];
      h += `<a class="ng" href="#/w/${w.indexOf(id) + 1}" title="${esc(p.src)}">${pad2(p.type)}-${pad2(p.num)}${fixed ? ' ✓' : ''}</a>`;
    }
    h += '</div>';
  }
  app.innerHTML = h + `<p class="muted small">✓ 표시는 다시 풀어서 맞힌 문제예요.</p>`;
}
function viewInfo() {
  setHeader('정답표·도움말', '#/'); hideToolbar();
  const m = D.meta || {};
  let h = tabs('info');
  h += `<div class="sum"><b>정답표</b><br>${esc(m.summary || '정답표가 아직 없어요.')}`;
  if (m.uncertain && m.uncertain.length) h += `<br><br><b>확인이 더 필요한 문제</b><br>${m.uncertain.map(esc).join('<br>')}`;
  h += `</div><div class="sum"><b>필기</b><br>
  · 애플펜슬은 그냥 쓰면 돼요. 손가락으로는 스크롤되고, 아래 도구의 <b>손가락</b>을 켜면 손가락으로도 써져요.<br>
  · 지우개는 닿은 획을 통째로 지워요. 되돌리기, 비우기(이 문제 필기 모두 지우기).<br>
  · 컴퓨터에서는 마우스로 끌면 써져요.<br>
  · <b>단어</b> 펜으로 모르는 단어 위를 그어 표시해 두면, 채점할 때 그 지문에서의 뜻이 나오고 단어장에 들어가요(TIP 쪽은 '표시한 단어 보기'). 여러 단어를 한 번에 그으면 숙어로 들어가요.</div>
  <div class="sum"><b>기록 저장</b><br>
  · 채점과 필기는 이 기기에 저장되고, 비공개 GitHub 저장소에도 올라가서 폰·아이패드끼리 이어서 볼 수 있어요. 맥은 꺼져 있어도 돼요.<br>
  · 오른쪽 위에 "인터넷 안 됨"이 뜨면 이 기기에만 저장된 상태예요. 인터넷이 되면 자동으로 올라가요.<br>
  · 점수는 첫 시도 기준이에요.</div>
  <div class="sum"><b>미리 받기</b><br>한 번 연 일차의 문제는 기기에 저장돼서 인터넷 없이도 열려요. 전부 미리 받아 두려면(약 25MB):
  <div class="row"><button class="btn" id="preAll">전체 문제 미리 받기</button><span id="preMsg" class="muted small" style="align-self:center"></span></div></div>
  <div class="sum muted small">책 내용(문제·정답·해설)은 비공개 저장소에만 있고 이 공개 페이지에는 없어요. 비공개 저장소를 공개로 바꾸거나 토큰을 남에게 주지 마세요.</div>`;
  app.innerHTML = h;
  $('#preAll').onclick = () => {
    const all = D.list.flatMap(p => [...p.passage, ...p.imgs, ...(D.expl[p.id] || [])]);
    $('#preAll').disabled = true;
    prefetch(all, (d, n) => { $('#preMsg').textContent = `${d}/${n}`; }).then(() => { $('#preMsg').textContent = '다 받았어요'; });
  };
}

/* ---------- 문제 화면 ---------- */
let ink = null;
function ctxOf(kind, arg) {
  if (kind === 'd') { const d = D.days[arg - 1]; return d && { ids: dayIds(d), title: `${pad2(d.day)}일차`, base: `#/d/${d.day}`, back: '#/', day: d }; }
  if (kind === 't') { const ids = typeIds(arg); return ids.length && { ids, title: `${pad2(arg)} ${D.types[arg - 1]}`, base: `#/t/${arg}`, back: '#/types' }; }
  if (kind === 's') { const ids = savedIds(); return ids.length && { ids, title: '다시 볼 문제', base: '#/s', back: '#/saved' }; }
  if (kind === 'w') { const ids = wrongIds(); return ids.length && { ids, title: '틀린 문제', base: '#/w', back: '#/wrong', frozen: true }; }
}
function imgTag(f, cls = '') {
  const [w, h] = D.dims[f] || [800, 1000];
  return `<img data-src="${f}" width="${w}" height="${h}" class="${cls}" alt="" draggable="false">`;
}
/* ---------- 문제당 타이머: 채점 전까지 그 문제 화면에 있던 시간을 더함 ---------- */
let TM = null;
const fmt = sec => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;
function secOf(id) { const it = items[id] || {}; return (it.sec || 0) + (TM && TM.id === id ? (Date.now() - TM.t0) / 1000 : 0); }
function startTimer(id) {
  stopTimer(); if (graded(id)) return;
  TM = { id, t0: Date.now(), iv: setInterval(() => { const el = $('#timer'); if (el) el.textContent = fmt(secOf(id)); }, 500) };
}
function stopTimer() {
  if (!TM) return; clearInterval(TM.iv);
  const add = (Date.now() - TM.t0) / 1000, it = items[TM.id] || {};
  if (add > 0.5) { items[TM.id] = { ...it, sec: Math.round((it.sec || 0) + add), ts: Date.now() }; saveItemsLocal(); queuePush('items'); }
  TM = null;
}
/* ---------- 한 사이클 채점: 다 풀고 나서 한꺼번에 ---------- */
function gradable(ids) { return ids.filter(x => !isTip(x) && items[x] && items[x].ans != null && items[x].first == null); }
function gradeBarHTML(ctx) {
  const real = ctx.ids.filter(x => !isTip(x)), g = gradable(real).length, left = real.filter(x => status(x) === 'none').length;
  if (!g) return '';
  if (left) return `<div class="gradebar"><span>안 푼 문제 ${left}개 남음 · 다 풀면 채점하기가 나와요</span></div>`;
  return `<div class="gradebar"><span>다 풀었어요 · ${g}문제</span><button class="btn primary" id="gradeBtn">채점하기</button></div>`;
}
function gradeCycle(ctx) {
  stopTimer();
  const real = ctx.ids.filter(x => !isTip(x)), ids = gradable(real), left = real.filter(x => status(x) === 'none').length;
  if (!ids.length) return;
  if (left) return;
  const now = Date.now();
  for (const x of ids) items[x] = { ...items[x], first: items[x].ans, gat: now, ts: now };
  saveItemsLocal(); queuePush('items');
  for (const x of ids) revealWords(x);
  location.hash = `${ctx.base.replace('#/', '#/r/')}/${now}`;
}
function viewResult(ctx, at) {
  setHeader(`${ctx.title} 채점 결과`, ctx.base + '/1'); hideToolbar();
  const real = ctx.ids.filter(x => !isTip(x));
  let ids = real.filter(x => items[x] && items[x].gat == at); if (!ids.length) ids = real.filter(x => graded(x));
  const ok = ids.filter(x => status(x) === 'ok').length, tot = ids.reduce((a, x) => a + (items[x].sec || 0), 0);
  let h = `<div class="sum"><div class="big">${ok} / ${ids.length}</div><span class="muted">맞은 문제 · 걸린 시간 ${fmt(tot)}${ids.length ? ` · 문제당 평균 ${fmt(tot / ids.length)}` : ''}</span></div><div class="rlist">`;
  for (const x of ids) {
    const p = D.P[x], it = items[x], st = status(x), k = D.key[x];
    h += `<a class="rrow ${st}" href="${ctx.base}/${ctx.ids.indexOf(x) + 1}"><b>${pad2(p.type)}-${pad2(p.num)}</b><span>${st === 'ok' ? '정답' : st === 'ng' ? '오답' : '채점 대기'}</span><span class="muted">고른 답 ${CIRC[it.first]}${st === 'ng' ? ` · 정답 ${CIRC[k]}` : ''}</span><span class="t">${D.stats[x] ? `전국 ${rateText(x)} · ` : ''}${fmt(it.sec || 0)}</span></a>`;
  }
  h += '</div>';
  const W = vocabList().filter(v => ids.includes(v.src));
  if (W.length) h += `<h2 class="sec">표시한 단어 ${W.length}개</h2><div class="words">${W.map(v => `<div class="wr"><b>${esc(v.base)}</b><span>${v.ko ? esc(v.ko) : '<span class="muted">뜻 없음 · 단어장에서 적기</span>'}</span></div>`).join('')}</div>`;
  h += `<div class="bottomnav"><a class="btn" href="${ctx.back}">목록으로</a>${ids.some(x => status(x) === 'ng') ? `<a class="btn primary" href="${ctx.base}/${ctx.ids.indexOf(ids.find(x => status(x) === 'ng')) + 1}">틀린 문제 해설 보기 ›</a>` : ''}</div>`;
  app.innerHTML = h;
  window.scrollTo(0, 0);
}
function viewProblem(ctx, i) {
  const ids = ctx.ids; i = Math.min(Math.max(1, i), ids.length);
  const id = ids[i - 1], p = D.P[id];
  setHeader(ctx.title, ctx.back);
  const nReal = ids.filter(x => !isTip(x)).length, nth = ids.slice(0, i).filter(x => !isTip(x)).length;
  let h = `<div class="pv-nav"><span class="where">${isTip(id) ? '유형 TIP' : `${nth} / ${nReal}`}</span>${!isTip(id) ? `<span class="tmr ${graded(id) ? 'done' : ''}" id="timer">${fmt(secOf(id))}</span>` : ''}<span class="muted small">첫 시도 ${scoreText(stats(ids))}</span>${ctx.day ? `<button class="pill ${dayDone(ctx.day.day) ? 'on' : ''}" id="dayDoneBtn">${dayDone(ctx.day.day) ? '완료됨' : '일차 완료 표시'}</button>` : ''}</div><div class="chips">`;
  ids.forEach((x, j) => { const q = D.P[x]; h += `<a href="${ctx.base}/${j + 1}" class="${status(x)} ${j + 1 === i ? 'cur' : ''}">${isTip(x) ? `TIP ${x.slice(4)}` : ctx.day && new Set(ctx.day.ranges.map(r => r[0])).size === 1 ? pad2(q.num) : `${pad2(q.type)}-${pad2(q.num)}`}</a>`; });
  if (isTip(id)) return viewTip(ctx, i, id, h);
  h += `</div><div class="meta"><b>${pad2(p.type)} ${esc(p.typeName)} · ${pad2(p.num)}번</b> · ${esc(p.src)} · 책 ${p.page}쪽${p.day ? ` · ${pad2(p.day)}일차` : ''}${D.stats[id] ? ` · <span class="rate">전국 정답률 ${rateText(id)}</span>` : ''}</div>`;
  h += `<div class="sheet" id="sheet">`;
  if (p.passage.length) h += `<div class="setlabel">[${p.set}] 지문 — 이 묶음 문제를 다 풀어요</div>` + p.passage.map((f, j) => imgTag(f, j === p.passage.length - 1 ? 'psg-end' : '')).join('');
  h += p.imgs.map(f => imgTag(f)).join('') + `</div>`;
  h += `<div class="answers" id="answers">${[1, 2, 3, 4, 5].map(n => `<button data-n="${n}">${CIRC[n]}</button>`).join('')}</div>
    <div class="result" id="result"></div>
    <div class="row" id="actions"></div>
    <div id="wordsBox"></div>
    <div id="explBox"></div>
    <div id="daySum"></div>
    <div id="gradeBox"></div>
    <div class="bottomnav">
      ${i > 1 ? `<a class="btn" href="${ctx.base}/${i - 1}">‹ 이전</a>` : `<span class="btn" style="visibility:hidden">‹</span>`}
      ${i < ids.length ? `<a class="btn primary" href="${ctx.base}/${i + 1}">다음 ›</a>` : `<a class="btn" href="${ctx.back}">목록으로</a>`}
    </div>`;
  app.innerHTML = h;
  hydrate(app);
  window.scrollTo(0, 0);
  showToolbar();
  if (ink) ink.destroy();
  ink = new Ink($('#sheet'), id);
  if (ctx.day) $('#dayDoneBtn').onclick = () => { const v = !dayDone(ctx.day.day); setDayDone(ctx.day.day, v); const b = $('#dayDoneBtn'); b.classList.toggle('on', v); b.textContent = v ? '완료됨' : '일차 완료 표시'; };
  $('#answers').onclick = e => { const b = e.target.closest('button'); if (b) choose(id, +b.dataset.n, ctx, i); };
  paintAnswer(id, ctx, i);
  paintGrade(ctx);
  startTimer(id);
  // 다음 문제 이미지 미리 받기
  const nx = D.P[ids[i]]; if (nx) [...nx.passage, ...nx.imgs].forEach(f => assetURL(f).catch(() => { }));
  // 이 묶음(일차) 전체를 기기에 받아 두기 → 학교에서 인터넷이 끊겨도 풀 수 있음
  prefetch(ids.flatMap(x => isTip(x) ? (D.tips[x.slice(4)] || []) : [...D.P[x].passage, ...D.P[x].imgs, ...(D.expl[x] || [])]));
}
function viewTip(ctx, i, id, h) {
  const t = +id.slice(4), files = D.tips[pad2(t)], ids = ctx.ids;
  const pages = files.map(f => +f.match(/_(\d{3})\.png$/)[1]);
  h += `</div><div class="meta"><b>${pad2(t)} ${esc(D.types[t - 1])} · 유형 TIP</b> · 유형 공략법, 필수 암기 어휘와 표현, 대표 예제 · 책 ${pages[0]}~${pages[pages.length - 1]}쪽</div>`;
  h += `<div class="sheet" id="sheet">${files.map(f => imgTag(f)).join('')}</div>`;
  h += `<div id="wordsBox" style="margin-top:12px"></div>`;
  const nx = ids[i];
  h += `<div class="bottomnav">
      ${i > 1 ? `<a class="btn" href="${ctx.base}/${i - 1}">‹ 이전</a>` : `<span class="btn" style="visibility:hidden">‹</span>`}
      ${nx ? `<a class="btn primary" href="${ctx.base}/${i + 1}">${D.P[nx] && D.P[nx].num === 1 ? '01번 문제 시작 ›' : '다음 ›'}</a>` : `<a class="btn" href="${ctx.back}">목록으로</a>`}
    </div>`;
  app.innerHTML = h;
  hydrate(app);
  window.scrollTo(0, 0);
  showToolbar();
  if (ink) ink.destroy();
  ink = new Ink($('#sheet'), id);
  paintPending(id);
  if (ctx.day) $('#dayDoneBtn').onclick = () => { const v = !dayDone(ctx.day.day); setDayDone(ctx.day.day, v); const b = $('#dayDoneBtn'); b.classList.toggle('on', v); b.textContent = v ? '완료됨' : '일차 완료 표시'; };
  prefetch(ids.flatMap(x => isTip(x) ? (D.tips[x.slice(4)] || []) : [...D.P[x].passage, ...D.P[x].imgs, ...(D.expl[x] || [])]));
}
function choose(id, n, ctx, i) {
  const it = items[id] || {};
  if (it.first != null && it.ans != null) return;   // 채점 끝난 문제 → '다시 풀기' 눌러야 바뀜
  items[id] = { ...it, ans: n, ts: Date.now() };
  saveItemsLocal(); queuePush('items', id);
  paintAnswer(id, ctx, i, true);
  if (it.first != null) revealWords(id);       // 다시 풀기는 바로 채점
  paintGrade(ctx);
  // 칩 색 갱신
  const chip = document.querySelectorAll('.chips a')[i - 1]; if (chip) chip.className = status(id) + ' cur';
}
function paintAnswer(id, ctx, i, justNow) {
  const it = items[id], k = D.key[id];
  const btns = [...document.querySelectorAll('#answers button')];
  btns.forEach(b => b.className = '');
  const res = $('#result'), act = $('#actions');
  res.className = 'result'; res.innerHTML = ''; act.innerHTML = '';
  if (!it || it.ans == null) {
    if (it && it.first != null) res.innerHTML = `<span class="first">첫 시도: ${CIRC[it.first]}${k ? (it.first === k ? ' (정답)' : ' (오답)') : ''} · 다시 푸는 중</span>`;
    renderExpl(id, false); paintPending(id);
    return;
  }
  const a = it.ans;
  if (it.first == null) {                      // 채점 전: 고른 답만 표시(바꿀 수 있음)
    btns[a - 1].className = 'pick';
    res.className = 'result pend'; res.textContent = `${CIRC[a]} 골랐어요 · 다 풀고 나서 한꺼번에 채점해요`;
    renderExpl(id, false); paintPending(id); return;
  }
  if (!k) {
    btns[a - 1].className = 'pick';
    res.className = 'result pend'; res.textContent = `${CIRC[a]} 기록됨 · 정답표가 아직 없어 채점은 나중에 돼요`;
  } else if (a === k) {
    btns[a - 1].className = 'ok';
    res.className = 'result ok'; res.textContent = `정답 ${CIRC[k]}`;
  } else {
    btns[a - 1].className = 'ng'; btns[k - 1].className = 'key';
    res.className = 'result ng'; res.textContent = `오답 · 고른 답 ${CIRC[a]} · 정답 ${CIRC[k]}`;
  }
  if (it.first !== a) res.innerHTML += ` <span class="first">(첫 시도 ${CIRC[it.first]})</span>`;
  act.innerHTML = `<button class="btn" id="explBtn">해설 보기</button><button class="btn" id="retryBtn">다시 풀기</button><button class="btn ${saved(id) ? 'primary' : ''}" id="saveBtn">${saved(id) ? '저장됨' : '다시 볼 문제 저장'}</button>`;
  $('#saveBtn').onclick = () => { const v = !saved(id); setSaved(id, v); const b = $('#saveBtn'); b.classList.toggle('primary', v); b.textContent = v ? '저장됨' : '다시 볼 문제 저장'; };
  $('#retryBtn').onclick = () => { items[id] = { ...items[id], ans: null, ts: Date.now() }; saveItemsLocal(); queuePush('items', id); paintAnswer(id, ctx, i); };
  $('#explBtn').onclick = () => { const open = !$('#explBox').dataset.open; renderExpl(id, open); if (open) $('#explBox').scrollIntoView({ behavior: 'smooth', block: 'start' }); };
  renderExpl(id, false);
  if (graded(id)) paintWords(id); else paintPending(id);
  paintStat(id);
  // 일차 끝 요약
  if (false && ctx.day) {
    const s = stats(ctx.ids);
    if (s.done === s.n) $('#daySum').innerHTML = `<div class="banner ok" style="margin-top:12px">${pad2(ctx.day.day)}일차 끝! 첫 시도 ${scoreText(s)}${s.ng ? ` · 틀린 ${s.ng}문제는 '틀린 문제' 탭에 모여 있어요` : ''}</div>`;
  }
}
/* 전국 정답률(EBSi 역대 오답률 TOP15). 채점 뒤에만 보여 줌 */
function rateText(id) {
  const s = D.stats[id]; if (!s) return '';
  return s.w != null ? `${(100 - s.w).toFixed(1)}%` : `${Math.round(100 - s.cut)}% 이상`;
}
function paintStat(id) {
  let box = $('#statBox');
  if (!box) { const r = $('#result'); if (!r) return; box = document.createElement('div'); box.id = 'statBox'; r.after(box); }
  const s = D.stats[id], it = items[id];
  if (!s || !graded(id)) { box.innerHTML = ''; return; }
  const k = D.key[id];
  if (s.w == null) { box.innerHTML = `<div class="stat"><div class="sh"><b>전국 정답률 ${Math.round(100 - s.cut)}% 이상</b><span class="muted small">그 시험 오답률 TOP15 밖(쉬운 편) · EBSi</span></div></div>`; return; }
  box.innerHTML = `<div class="stat"><div class="sh"><b>전국 정답률 ${(100 - s.w).toFixed(1)}%</b><span class="muted small">오답률 ${s.w}% · 그 시험 오답률 ${s.r}위 · EBSi</span></div>
    ${s.d.map((v, j) => `<div class="sr ${j + 1 === k ? 'key' : ''} ${it && j + 1 === it.first ? 'me' : ''}"><span>${CIRC[j + 1]}</span><i><b style="width:${v}%"></b></i><span>${v}%${j + 1 === k ? ' 정답' : ''}${it && j + 1 === it.first && j + 1 !== k ? ' 내 답' : ''}</span></div>`).join('')}</div>`;
}
function paintGrade(ctx) {
  const box = $('#gradeBox'); if (!box) return;
  box.innerHTML = gradeBarHTML(ctx); const b = $('#gradeBtn'); if (b) b.onclick = () => gradeCycle(ctx);
}
function renderExpl(id, open) {
  const box = $('#explBox'); if (!box) return;
  const btn = $('#explBtn');
  if (!open) { box.innerHTML = ''; delete box.dataset.open; if (btn) btn.textContent = '해설 보기'; return; }
  box.dataset.open = '1'; if (btn) btn.textContent = '해설 접기';
  const ex = D.expl[id], p = D.P[id];
  if (ex && ex.length) { box.innerHTML = `<div class="expl">${ex.map(f => imgTag(f)).join('')}</div>`; hydrate(box); }
  else box.innerHTML = `<div class="expl"><div class="none">해설 이미지가 아직 없어요.${p.explPage ? ` 책 해설편 <b>${p.explPage}쪽</b>을 보세요.` : ''}</div></div>`;
}

/* ---------- 단어 펜 → 단어장 ----------
   words.json: 이미지마다 OCR 단어 위치 [글자, x, y, w, h, 줄], vocab.json: 이미지마다 그 지문에서의 뜻 [{w, base, ko}]
   단어장은 items에 'v:'+기본형 으로 저장(채점 기록과 같이 GitHub에 올라감) */
let WD = null, VC = null;
function loadWords() {
  if (!loadWords.p) loadWords.p = Promise.all(['words.json', 'vocab.json'].map(f => getAsset(f, { fresh: true }).then(r => r.json())))
    .then(([w, v]) => { WD = w; VC = v; refreshVocab(); })
    .catch(e => { loadWords.p = null; throw e; });
  return loadWords.p;
}
const norm = t => t.toLowerCase().replace(/[‘’]/g, "'").replace(/[^a-z'\-]/g, '').replace(/^'+|'+$/g, '');
const STOP = new Set('a an the is are was were be been am i you he she it we they me him her us them my your his its our their this that these those and or but of to in on at for with by from as so if not no do does did'.split(' '));
function lookup(img, toks) {
  const L = (VC && VC[img]) || [], M = {}; for (const e of L) M[e.w] = e;
  const out = [];
  if (toks.length > 1) {          // 숙어 먼저: 그은 단어 안에 순서대로 다 들어 있는 가장 긴 숙어
    const j = toks.join(' '); if (M[j]) return [M[j]];
    let best = null;
    for (const e of L) { const ws = e.w.split(' '); if (ws.length < 2) continue; let k = 0; for (const t of toks) if (t === ws[k]) k++; if (k === ws.length && (!best || ws.length > best.w.split(' ').length)) best = e; }
    if (best) return [best];
  }
  for (const t of toks) {
    if (toks.length > 1 && STOP.has(t)) continue;
    const e = M[t];
    if (e) out.push(e);
    else if (toks.length === 1 && t.length >= 3) out.push({ w: t, base: t, ko: '' });   // 자료에 없는 낱말 하나만 그었을 때만(뜻은 단어장에서 적기)
  }   // 여러 낱말을 그었는데 자료에 없는 조각(한국어 뜻이 잘못 읽힌 것 등)은 버림   // 다른 지문의 뜻은 절대 빌려 오지 않음(문맥이 다름)
  return out;
}
function vocabAdd(es, src, line) {
  const added = [];
  for (const e of es) {
    const k = 'v:' + e.base.toLowerCase(); const old = items[k];
    if (old && !old.del) { added.push({ ...old, again: true }); continue; }
    items[k] = { base: e.base, w: e.w, ko: e.ko, src, line, ts: Date.now() }; added.push(items[k]);
  }
  saveItemsLocal(); queuePush('items'); return added;
}
function refreshVocab() {   // 단어장의 자동 뜻을 최신 뜻 자료로 맞춤(직접 적은 뜻은 그대로)
  if (!VC) return; let ch = false;
  for (const [k, v] of Object.entries(items)) {
    if (!k.startsWith('v:') || v.del || v.man || !v.src || !D.P[v.src]) continue;
    const p = D.P[v.src]; let e = null;
    for (const f of [...p.passage, ...p.imgs]) { e = (VC[f] || []).find(x => x.w === v.w); if (e) break; }
    if (e && e.ko && e.ko !== v.ko) { items[k] = { ...v, ko: e.ko, add: v.add || v.ts, ts: Date.now() }; ch = true; }
  }
  if (ch) { saveItemsLocal(); queuePush('items'); }
}
function vocabList() { return Object.entries(items).filter(([k, v]) => k.startsWith('v:') && !v.del).map(([k, v]) => ({ k, ...v })).sort((a, b) => (b.add || b.ts) - (a.add || a.ts)); }
function toast(html, undo) {
  let t = $('#toast'); if (!t) { t = document.createElement('div'); t.id = 'toast'; document.body.appendChild(t); }
  t.innerHTML = html + (undo ? ' <button id="toastUndo">취소</button>' : ''); t.className = 'show';
  if (undo) $('#toastUndo').onclick = () => { undo(); t.className = ''; };
  clearTimeout(toast.t); toast.t = setTimeout(() => { t.className = ''; }, 4500);
}
async function markWords(sheet, stroke, id) {
  try { await loadWords(); } catch { toast('단어 자료를 못 불러왔어요(인터넷 확인)'); return; }
  const cr = sheet.getBoundingClientRect(), K = cr.width / 1000, p = stroke.p;
  const pts = []; for (let j = 0; j < p.length; j += 2) pts.push([p[j] * K, p[j + 1] * K]);
  const cy = pts.reduce((a, q) => a + q[1], 0) / pts.length;
  let pick = null;
  for (const im of sheet.querySelectorAll('img[data-src]')) {
    const r = im.getBoundingClientRect(), top = r.top - cr.top, left = r.left - cr.left;
    if (cy >= top && cy <= top + r.height) pick = { im, top, left, r };
  }
  if (!pick) return;
  const f = pick.im.dataset.src, data = WD[f]; if (!data) { toast('이 부분은 단어 자료가 없어요'); return; }
  const s = pick.r.width / data.W, hits = [];
  data.w.forEach((w, i) => {
    const x0 = pick.left + w[1] * s - 2, x1 = pick.left + (w[1] + w[3]) * s + 2, y0 = pick.top + w[2] * s - w[4] * s * 0.35, y1 = pick.top + (w[2] + w[4]) * s + w[4] * s * 0.35;
    if (pts.some(([x, y]) => x >= x0 && x <= x1 && y >= y0 && y <= y1)) hits.push(i);
  });
  const toks = hits.map(i => norm(data.w[i][0])).filter(Boolean);
  if (!toks.length) { toast('단어를 못 찾았어요. 단어 위를 가로로 그어 주세요'); return; }
  const lineNo = data.w[hits[0]][5], line = data.w.filter(w => w[5] === lineNo).map(w => w[0]).join(' ');
  const es = lookup(f, toks), sk = stroke.p[0] + ',' + stroke.p[1];
  if (!es.length) { toast('단어를 못 찾았어요. 영어 단어 위를 가로로 그어 주세요'); return; }
  const P = items['p:' + id] || { L: [] }, L = (P.L || []).slice();
  for (const e of es) if (!L.some(x => x.base === e.base)) L.push({ base: e.base, w: e.w, ko: e.ko, line, k: sk });
  items['p:' + id] = { L, ts: Date.now() }; saveItemsLocal(); queuePush('items');
  if (graded(id)) { revealWords(id); return; }      // 이미 채점한 문제면 바로 알려 줌
  toast(`단어 표시함 · ${isTip(id) ? "아래 '표시한 단어 보기'를 누르면" : '채점하면'} 뜻이 나와요`);
  paintPending(id);
}
const graded = id => !isTip(id) && items[id] && items[id].first != null;
function pendingOf(id) { const P = items['p:' + id]; return (P && P.L) || []; }
function prunePending(id, strokes) {   // 지운 단어 펜 자국의 단어는 표시에서도 뺌
  const P = items['p:' + id]; if (!P || !P.L || !P.L.length) return;
  const keep = new Set(strokes.filter(s => s.t === 'word').map(s => s.p[0] + ',' + s.p[1]));
  const L = P.L.filter(x => keep.has(x.k)); if (L.length === P.L.length) return;
  items['p:' + id] = { L, ts: Date.now() }; saveItemsLocal(); queuePush('items'); paintPending(id);
}
function revealWords(id) {             // 표시한 단어 → 뜻 공개 + 단어장 저장
  const L = pendingOf(id);
  for (const x of L) vocabAdd([x], id, x.line);
  if (L.length) { items['p:' + id] = { L: [], ts: Date.now() }; saveItemsLocal(); queuePush('items'); }
  paintWords(id);
}
function paintPending(id) {
  const box = $('#wordsBox'); if (!box) return; const n = pendingOf(id).length;
  if (isTip(id)) { box.innerHTML = n ? `<button class="btn" id="revealBtn">표시한 단어 보기 (${n})</button>` : ''; if (n) $('#revealBtn').onclick = () => revealWords(id); paintWords(id, true); return; }
  box.innerHTML = n ? `<div class="muted small" style="margin:6px 4px">표시한 단어 ${n}개 · 채점하면 뜻이 나와요</div>` : '';
}
function paintWords(id, keepBtn) {     // 이 문제에서 저장한 단어와 뜻
  const box = $('#wordsBox'); if (!box) return;
  const L = vocabList().filter(v => v.src === id);
  const html = L.length ? `<div class="words"><div class="muted small">표시한 단어</div>${L.map(v => `<div class="wr"><b>${esc(v.base)}</b><span>${v.ko ? esc(v.ko) : '<span class="muted">뜻 없음 · 단어장에서 적기</span>'}</span></div>`).join('')}</div>` : '';
  if (keepBtn) { const b = $('#revealBtn'); box.innerHTML = (b ? b.outerHTML : '') + html; if (b) $('#revealBtn').onclick = () => revealWords(id); }
  else box.innerHTML = html;
}
function viewVocab() {
  setHeader('단어장', '#/'); hideToolbar();
  const L = vocabList(), hide = localStorage.getItem('mt_vhide') === '1';
  let h = tabs('vocab');
  if (!L.length) { app.innerHTML = h + `<div class="sum">아직 단어가 없어요.<br><span class="muted small">문제 화면 아래 도구에서 <b>단어</b>를 고르고 모르는 단어 위를 그으면 여기에 모여요. 여러 단어를 한 번에 그으면 숙어로 들어가요.</span></div>`; return; }
  h += `<div class="pv-nav"><span class="where">${L.length}개</span><span class="muted small">외운 것 ${L.filter(v => v.ok).length}</span><button class="pill ${hide ? 'on' : ''}" id="vHide">${hide ? '뜻 보이기' : '뜻 가리기'}</button></div><div class="vlist">`;
  for (const v of L) {
    const p = D.P[v.src];
    h += `<div class="vrow ${v.ok ? 'ok' : ''}" data-k="${esc(v.k)}"><div class="vw">${esc(v.base)}</div>
      <div class="vk ${hide ? 'hid' : ''}">${v.ko ? esc(v.ko) : '<span class="muted">뜻 없음 · 눌러서 적기</span>'}</div>
      ${v.line ? `<div class="vl">${esc(v.line)}</div>` : ''}
      <div class="va"><span class="muted small">${p ? `${pad2(p.type)}-${pad2(p.num)}${p.day ? ` · ${pad2(p.day)}일차` : ''}` : v.src && isTip(v.src) ? `유형 TIP ${v.src.slice(4)}` : ''}</span>
      <button class="pill sm ${v.ok ? 'on' : ''}" data-a="ok">${v.ok ? '외움' : '외움 표시'}</button><button class="pill sm" data-a="del">지우기</button></div></div>`;
  }
  app.innerHTML = h + '</div>';
  $('#vHide').onclick = () => { localStorage.setItem('mt_vhide', hide ? '0' : '1'); viewVocab(); };
  app.querySelector('.vlist').onclick = e => {
    const row = e.target.closest('.vrow'); if (!row) return; const k = row.dataset.k, v = items[k]; const b = e.target.closest('button');
    if (b && b.dataset.a === 'del') { if (confirm(`'${v.base}'을(를) 단어장에서 지울까요?`)) { items[k] = { del: true, ts: Date.now() }; saveItemsLocal(); queuePush('items'); viewVocab(); } return; }
    if (b && b.dataset.a === 'ok') { items[k] = { ...v, ok: !v.ok, add: v.add || v.ts, ts: Date.now() }; saveItemsLocal(); queuePush('items'); viewVocab(); return; }
    if (e.target.closest('.vk')) {
      const vk = e.target.closest('.vk'); if (vk.classList.contains('hid')) { vk.classList.remove('hid'); return; }
      const m = prompt(`'${v.base}' 뜻`, v.ko || ''); if (m != null) { items[k] = { ...v, ko: m.trim(), man: 1, add: v.add || v.ts, ts: Date.now() }; saveItemsLocal(); queuePush('items'); viewVocab(); }
    }
  };
}

/* ---------- 필기 ---------- */
const tool = { kind: 'pen', color: '#111', finger: localStorage.getItem('mt_finger') === '1' };
const WIDTH = { pen: 3, hl: 16, word: 14 };
class Ink {
  constructor(sheet, id) {
    this.sheet = sheet; this.id = id; this.strokes = []; this.hist = []; this.cur = null; this.touchId = null; this.dead = false;
    const c = this.cv = document.createElement('canvas'); sheet.appendChild(c); this.g = c.getContext('2d');
    sheet.classList.toggle('finger', tool.finger);
    this.ro = new ResizeObserver(() => this.resize()); this.ro.observe(sheet);
    idb.get(id).then(v => { if (this.dead) return; if (v && v.s && !this.strokes.length) { this.strokes = v.s; this.ts = v.ts; } this.redraw(); pullInk(id); });
    this.bind();
  }
  adopt(v) { if (this.dead || this.cur) return; this.strokes = v.s || []; this.hist = []; this.ts = v.ts; this.redraw(); }
  destroy() { this.dead = true; this.ro.disconnect(); this.flush(); }
  resize() {
    const W = this.sheet.clientWidth, H = this.sheet.clientHeight; if (!W || !H) return;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);
    while (W * H * dpr * dpr > 15e6 && dpr > 1) dpr -= 0.25;
    this.W = W; this.dpr = dpr;
    Object.assign(this.cv.style, { width: W + 'px', height: H + 'px' });
    this.cv.width = Math.round(W * dpr); this.cv.height = Math.round(H * dpr);
    this.redraw();
  }
  pos(cx, cy) { const r = this.cv.getBoundingClientRect(); return [Math.round((cx - r.left) * 1000 / this.W), Math.round((cy - r.top) * 1000 / this.W)]; }
  drawStroke(s) {
    const g = this.g, k = this.W / 1000, p = s.p; if (!p.length) return;
    g.globalAlpha = s.t === 'hl' ? 0.35 : s.t === 'word' ? 0.3 : 1; g.strokeStyle = s.c; g.lineWidth = s.w * k; g.lineCap = g.lineJoin = 'round';
    g.beginPath(); g.moveTo(p[0] * k, p[1] * k);
    if (p.length === 2) g.lineTo(p[0] * k + 0.01, p[1] * k);
    for (let j = 2; j < p.length - 2; j += 2) { const mx = (p[j] + p[j + 2]) / 2, my = (p[j + 1] + p[j + 3]) / 2; g.quadraticCurveTo(p[j] * k, p[j + 1] * k, mx * k, my * k); }
    if (p.length > 2) g.lineTo(p[p.length - 2] * k, p[p.length - 1] * k);
    g.stroke();
  }
  redraw() {
    if (!this.W) return; const g = this.g;
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); g.clearRect(0, 0, this.cv.width, this.cv.height);
    const all = this.cur && this.cur.t !== 'er' ? [...this.strokes, this.cur] : this.strokes;
    for (const s of all) if (s.t === 'hl' || s.t === 'word') this.drawStroke(s);
    for (const s of all) if (s.t !== 'hl' && s.t !== 'word') this.drawStroke(s);
    g.globalAlpha = 1;
  }
  start(x, y) {
    if (tool.kind === 'eraser') { this.cur = { t: 'er', removed: [] }; this.erase(x, y); return; }
    this.cur = { t: tool.kind, c: tool.kind === 'hl' ? '#ffd400' : tool.kind === 'word' ? '#2f80ff' : tool.color, w: WIDTH[tool.kind], p: [x, y] };
    this.raf();
  }
  move(x, y) {
    if (!this.cur) return;
    if (this.cur.t === 'er') return this.erase(x, y);
    const p = this.cur.p; const dx = x - p[p.length - 2], dy = y - p[p.length - 1];
    if (dx * dx + dy * dy < 2) return;
    p.push(x, y); this.raf();
  }
  end() {
    const c = this.cur; this.cur = null; if (!c) return;
    if (c.t === 'er') { if (c.removed.length) { this.hist.push({ op: 'erase', removed: c.removed }); this.save(); } return; }
    this.strokes.push(c); this.hist.push({ op: 'add', s: c }); this.redraw(); this.save();
    if (c.t === 'word') markWords(this.sheet, c, this.id);
  }
  erase(x, y) {
    const R = 14, R2 = R * R; let hit = false;
    this.strokes = this.strokes.filter((s, idx) => {
      const p = s.p;
      for (let j = 0; j < p.length; j += 2) {
        const ax = p[j], ay = p[j + 1], bx = p[j + 2] ?? ax, by = p[j + 3] ?? ay;
        const vx = bx - ax, vy = by - ay, L = vx * vx + vy * vy;
        const t = L ? Math.max(0, Math.min(1, ((x - ax) * vx + (y - ay) * vy) / L)) : 0;
        const ex = ax + t * vx - x, ey = ay + t * vy - y;
        if (ex * ex + ey * ey < R2 + (s.w / 2) ** 2) { this.cur.removed.push(s); hit = true; return false; }
      }
      return true;
    });
    if (hit) this.redraw();
  }
  undo() {
    const h = this.hist.pop(); if (!h) return;
    if (h.op === 'add') this.strokes = this.strokes.filter(s => s !== h.s);
    else if (h.op === 'erase' || h.op === 'clear') this.strokes = this.strokes.concat(h.removed);
    this.redraw(); this.save();
  }
  clear() { if (!this.strokes.length) return; this.hist.push({ op: 'clear', removed: this.strokes }); this.strokes = []; this.redraw(); this.save(); }
  raf() { if (this._r) return; this._r = requestAnimationFrame(() => { this._r = 0; this.redraw(); }); }
  save() { if (!this.cur) prunePending(this.id, this.strokes); clearTimeout(this._st); this._dirty = true; this._st = setTimeout(() => this.flush(), 500); }
  flush() {
    if (!this._dirty) return; this._dirty = false; clearTimeout(this._st);
    const v = { s: this.strokes.map(({ t, c, w, p }) => ({ t, c, w, p })), ts: Date.now() };
    idb.put(this.id, v).then(() => queuePush('ink', this.id));
  }
  bind() {
    const cv = this.cv;
    // 마우스
    cv.addEventListener('pointerdown', e => {
      if (this.cur) return;
      if (e.pointerType === 'mouse' ? e.button !== 0 : !(e.pointerType === 'pen' && !isIOS)) return;
      e.preventDefault(); cv.setPointerCapture(e.pointerId); this.pid = e.pointerId; this.start(...this.pos(e.clientX, e.clientY));
    });
    cv.addEventListener('pointermove', e => { if (e.pointerId === this.pid && this.cur) { const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e]; for (const ev of (evs.length ? evs : [e])) this.move(...this.pos(ev.clientX, ev.clientY)); } });
    const pend = e => { if (e.pointerId === this.pid) { this.pid = null; this.end(); } };
    cv.addEventListener('pointerup', pend); cv.addEventListener('pointercancel', pend);
    // 터치: 애플펜슬은 항상, 손가락은 '손가락' 켰을 때만
    cv.addEventListener('touchstart', e => {
      if (this.touchId != null) { e.preventDefault(); return; }
      if (this.pid != null) return;
      const t = e.changedTouches[0];
      if (t.touchType === 'stylus' || (tool.finger && e.touches.length === 1)) {
        e.preventDefault(); this.touchId = t.identifier; this.start(...this.pos(t.clientX, t.clientY));
      }
    }, { passive: false });
    cv.addEventListener('touchmove', e => {
      if (this.touchId == null) return;
      for (const t of e.changedTouches) if (t.identifier === this.touchId) { e.preventDefault(); this.move(...this.pos(t.clientX, t.clientY)); }
    }, { passive: false });
    const tend = e => { for (const t of e.changedTouches) if (t.identifier === this.touchId) { this.touchId = null; this.end(); } };
    cv.addEventListener('touchend', tend); cv.addEventListener('touchcancel', tend);
  }
}
const tb = $('#toolbar');
function showToolbar() { tb.hidden = false; }
function hideToolbar() { tb.hidden = true; if (ink) { ink.destroy(); ink = null; } }
function paintToolbar() {
  tb.querySelectorAll('.tb-pen').forEach(b => b.classList.toggle('on', b.dataset.tool === tool.kind && (tool.kind !== 'pen' || b.dataset.color === tool.color)));
  tb.querySelector('[data-tool=finger]').classList.toggle('on', tool.finger);
}
tb.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.tool === 'finger') { tool.finger = !tool.finger; localStorage.setItem('mt_finger', tool.finger ? '1' : '0'); if (ink) ink.sheet.classList.toggle('finger', tool.finger); }
  else if (b.dataset.tool) { tool.kind = b.dataset.tool; if (b.dataset.color) tool.color = b.dataset.color; }
  else if (b.dataset.act === 'undo') ink && ink.undo();
  else if (b.dataset.act === 'clear') { if (ink && ink.strokes.length && confirm('이 문제의 필기를 모두 지울까요?')) ink.clear(); }
  paintToolbar();
});
paintToolbar();
window.addEventListener('pagehide', () => { if (ink) ink.flush(); push(); });
const VER = 15;     // index.html의 app.js?v= 와 같게
async function checkUpdate() {
  try {
    const t = await fetch('index.html?t=' + Date.now(), { cache: 'no-store' }).then(r => r.text());
    const m = t.match(/app\.js\?v=(\d+)/);
    if (m && +m[1] > VER && !(ink && ink.cur)) { stopTimer(); if (ink) ink.flush(); push(); setTimeout(() => location.reload(), 300); }
  } catch { }
}
setInterval(checkUpdate, 3 * 60 * 1000);
let resumeId = null;
document.addEventListener('visibilitychange', () => { if (!D.list.length) return; if (!document.hidden) checkUpdate(); if (!document.hidden && resumeId && ink && ink.id === resumeId) { startTimer(resumeId); resumeId = null; } if (document.hidden) { resumeId = TM && TM.id; stopTimer(); if (ink) ink.flush(); push(); } else pull().then(() => { if (!ink) route(); }); });

/* ---------- 길찾기 ---------- */
function route() {
  stopTimer();
  const h = location.hash.replace(/^#\/?/, '').split('/');
  if (h[0] === 'r') { const c = h[1] === 'w' ? ctxOf('w') : ctxOf(h[1], +h[2] || 0); if (c) return viewResult(c, +h[h.length - 1]); }
  if (h[0] === 'types') return viewTypes();
  if (h[0] === 'wrong') return viewWrong();
  if (h[0] === 'saved') return viewSaved();
  if (h[0] === 's') { const c = ctxOf('s'); if (c) return viewProblem(c, +h[1] || 1); return viewSaved(); }
  if (h[0] === 'info') return viewInfo();
  if (h[0] === 'vocab') return viewVocab();
  if (['d', 't', 'w'].includes(h[0])) {
    const ctx = ctxOf(h[0], +h[1] || 0);
    if (h[0] === 'w') { const c = ctxOf('w'); if (c) return viewProblem(c, +h[1] || 1); return viewWrong(); }
    if (ctx) return viewProblem(ctx, +h[2] || 1);
  }
  viewHome();
}
window.addEventListener('hashchange', route);

async function boot() {
  loadItems();
  if (!token()) return viewSetup();
  let probs, days, ans;
  try {
    [probs, days, ans] = await Promise.all(['problems.json', 'days.json', 'answers.json'].map(f => getAsset(f, { fresh: true }).then(r => r.json())));
  } catch (e) {
    if (e.status === 401 || e.status === 403 || e.status === 404) return viewSetup(e.status === 401 ? '토큰이 맞지 않아요(만료됐을 수 있어요).' : '이 토큰으로는 계획 앱 저장소(study-planner-data)를 열 수 없어요.');
    throw e;
  }
  D.list = probs.problems; D.dims = probs.dims || {}; D.types = probs.types;
  for (const p of D.list) D.P[p.id] = p;
  D.days = days.days || [];
  D.key = ans.key || {}; D.expl = ans.expl || {}; D.meta = ans.meta || {};
  try { D.stats = (await getAsset('stats.json', { fresh: true }).then(r => r.json())).p || {}; } catch { D.stats = {}; }
  try { const tp = await getAsset('tips.json', { fresh: true }).then(r => r.json()); D.tips = tp.tips || {}; Object.assign(D.dims, tp.dims || {}); } catch { D.tips = {}; }
  route();
  loadWords().catch(() => { });
  await pull();
  route();
}
function viewSetup(msg) {
  setHeader('처음 설정', null); hideToolbar();
  app.innerHTML = `<div class="sum">${msg ? `<p style="color:var(--bad)"><b>${esc(msg)}</b></p>` : ''}
  <p>문제와 기록은 <b>계획 앱 비공개 저장소(study-planner-data)의 mt 폴더</b>에 있어서, 들어갈 수 있는 GitHub 토큰이 필요해요. 토큰은 이 기기 브라우저에만 저장돼요.</p>
  <p><b>가장 쉬운 방법</b> — 공부 계획 앱 토큰에 이 저장소를 추가하기(한 번만):</p>
  <ol style="line-height:1.7;padding-left:20px">
   <li><a href="https://github.com/settings/personal-access-tokens" target="_blank" rel="noopener">GitHub 토큰 설정</a>을 열고 계획 앱에 쓰는 토큰을 누르기</li>
   <li><b>Edit</b> → Repository access에서 <b>study-planner-data</b>가 들어 있는지 확인 (권한 Contents: Read and write 그대로)</li>
   <li><b>Update</b> 누르고 이 페이지를 새로고침</li>
  </ol>
  <p class="muted small">계획 앱을 이 기기에서 쓰고 있으면 그 토큰을 자동으로 같이 써요. 다른 토큰을 쓰려면 아래에 붙여 넣으세요.</p>
  <input id="tokIn" type="password" placeholder="github_pat_…" autocomplete="off" class="inp">
  <div class="row"><button class="btn primary" id="tokSave">저장하고 열기</button><button class="btn" onclick="location.reload()">새로고침</button></div></div>`;
  $('#tokSave').onclick = () => { const v = $('#tokIn').value.trim(); if (v) { localStorage.setItem('mt-gh-token', v); location.reload(); } };
}
boot().catch(e => { app.innerHTML = `<p class="pad">불러오지 못했어요: ${esc(e.message)}<br><button class="btn" onclick="location.reload()">다시 시도</button></p>`; });
// 계획 앱 서비스워커가 이 폴더도 맡음
