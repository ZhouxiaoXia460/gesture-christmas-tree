/* ============================================================
   💌 开屏回忆 · Hero Photo（独立功能文件）
   把一张特别的照片（比如女朋友的第一张照片）放在 photos/first.jpg，
   她打开网站的第一眼就能看到：
     1. 开始界面上方挂着一张会轻轻摇晃的拍立得（默认不带任何文字）
     2. 点击开始后，这张照片自动成为树上的「第 1 张」回忆
     3. 圣诞树点亮仪式结束后，自动弹出这份回忆的卡片（纯照片，无文字）
   可选 photos/first.txt 加文字（UTF-8）：
     第一行 = 拍立得标题 / 树上标签
     第二行 = 弹出卡片时的一句话
   可选 photos/more.txt（一行一个文件名，如 m1.jpg）：
     列表里的照片会自动挂上圣诞树（跟在开屏照片后面）
   照片不存在时本功能静默关闭，不影响其他功能。
   依赖 app.js 暴露的 window.__xmas.api（prependPhoto / openPhotoCard）
   ============================================================ */
(function () {
'use strict';

var LABEL_DEF = '';   /* 默认不加任何文字（要加字可用 photos/first.txt） */
var MSG_DEF = '';
var img = null, label = LABEL_DEF, msg = MSG_DEF;
var photoHung = false, popupDone = false, capEl = null;

function $(s) { return document.querySelector(s); }

function coverCrop(im, size) {
  var c = document.createElement('canvas');
  c.width = c.height = size;
  var g = c.getContext('2d');
  var sw = im.naturalWidth || im.width, sh = im.naturalHeight || im.height;
  var s = Math.min(sw, sh);
  g.drawImage(im, (sw - s) / 2, (sh - s) / 2, s, s, 0, 0, size, size);
  return c;
}

/* ---------- 开始界面上的拍立得 ---------- */
var CSS = [
  '#heroShot{position:fixed;top:4vh;right:7vw;width:176px;z-index:101;transform-origin:50% -12px;',
  'animation:heroSway 5.4s ease-in-out infinite;pointer-events:none}',
  '#heroShot::before{content:"";position:absolute;top:-9px;left:50%;margin-left:-3px;width:6px;height:6px;',
  'border-radius:50%;background:#e9c27b;box-shadow:0 0 9px rgba(255,215,140,.85)}',
  '#heroShot .hpCard{position:relative;background:linear-gradient(160deg,#fdf9ef,#f5eedc);',
  'padding:9px 9px 12px;border-radius:6px;border:1px solid rgba(214,178,120,.6);',
  'box-shadow:0 14px 42px rgba(0,0,0,.5),0 4px 16px rgba(255,205,130,.14)}',
  '#heroShot img{display:block;width:100%;aspect-ratio:1/1;object-fit:cover;border-radius:3px;',
  'filter:saturate(.97) brightness(1.03)}',
  '#heroShot .hpCap{margin-top:8px;text-align:center;font-family:"STKaiti","KaiTi","楷体",serif;',
  'font-size:14.5px;color:#f3cf8a;text-shadow:0 0 12px rgba(255,205,130,.45);letter-spacing:2px;',
  'white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
  '#heroShot .hpSnow{position:absolute;top:3px;right:7px;font-size:11px;color:rgba(255,255,255,.9);',
  'text-shadow:0 0 7px rgba(255,255,255,.7);transform:rotate(14deg)}',
  '@keyframes heroSway{0%,100%{transform:rotate(-4.2deg)}50%{transform:rotate(-1.4deg)}}',
  '@media(max-width:640px){#heroShot{width:116px;right:5vw;top:2.5vh}#heroShot .hpCap{font-size:11.5px}}'
].join('');

function injectOverlay() {
  var ov = $('#startOverlay');
  if (!ov || document.getElementById('heroShot')) return;
  var style = document.createElement('style');
  style.textContent = CSS;
  document.head.appendChild(style);
  var wrap = document.createElement('div');
  wrap.id = 'heroShot';
  wrap.innerHTML = '<div class="hpCard"><span class="hpSnow">❄</span><img alt="我们的回忆"><div class="hpCap"></div></div>';
  ov.appendChild(wrap);
  wrap.querySelector('img').src = img.src;
  capEl = wrap.querySelector('.hpCap');
  capEl.textContent = label;
  capEl.style.display = label ? '' : 'none';
}

/* ---------- 可选文案 photos/first.txt ---------- */
function loadText() {
  if (location.protocol === 'file:') return Promise.resolve();
  return fetch('photos/first.txt?v=' + Date.now())
    .then(function (r) { return r.ok ? r.text() : Promise.reject(0); })
    .then(function (t) {
      var lines = t.split(/\r?\n/).map(function (s) { return s.trim(); }).filter(Boolean);
      if (lines[0]) label = lines[0].slice(0, 16);
      if (lines[1]) msg = lines[1].slice(0, 40);
      if (capEl) {
        capEl.textContent = label;
        capEl.style.display = label ? '' : 'none';
      }
    })
    .catch(function () {});
}

/* ---------- 挂上树（第 1 张） ---------- */
function waitApi(fn, timeoutMs) {
  var t0 = Date.now();
  (function tick() {
    if (window.__xmas && window.__xmas.api) { fn(window.__xmas.api); return; }
    if (Date.now() - t0 > (timeoutMs || 20000)) return;
    setTimeout(tick, 200);
  })();
}

function hangOnTree() {
  waitApi(function (api) {
    if (photoHung) return;
    photoHung = true;
    api.prependPhoto(coverCrop(img, 320), coverCrop(img, 96), label);
    watchGrowth(api);
  });
}

/* ---------- 其余回忆自动挂树：photos/more.txt 一行一个文件名 ---------- */
function loadMore() {
  if (location.protocol === 'file:') return;
  fetch('photos/more.txt?v=' + Date.now())
    .then(function (r) { return r.ok ? r.text() : Promise.reject(0); })
    .then(function (t) {
      var names = t.split(/\r?\n/).map(function (s) { return s.trim(); })
        .filter(function (s) { return /^[a-z0-9_\-]+\.(jpg|png|jpeg|webp)$/i.test(s); })
        .slice(0, 20);
      names.forEach(function (name) {
        var im = new Image();
        im.onload = function () {
          waitApi(function (api) {
            api.hangPhoto(coverCrop(im, 320), coverCrop(im, 96), '', 0, true);
          });
        };
        im.src = 'photos/' + name + '?v=' + Date.now();
      });
    })
    .catch(function () {});
}

/* ---------- 点亮仪式结束后自动弹出回忆卡 ---------- */
function watchGrowth(api) {
  var t0 = Date.now();
  var timer = setInterval(function () {
    if (popupDone || Date.now() - t0 > 60000) { clearInterval(timer); return; }
    var st = window.__xmas.state();
    if (st.started && st.buildDone && st.burstPhase === 0 && st.treeVis > 0.95 && api.photoCount() >= 1) {
      popupDone = true;
      clearInterval(timer);
      setTimeout(function () {
        api.openPhotoCard(0, msg);
      }, 1600);
    }
  }, 400);
}

/* ---------- 启动 ---------- */
var EXTS = ['jpg', 'png', 'jpeg', 'webp'];
function boot() { tryLoad(0); }
function tryLoad(i) {
  if (i >= EXTS.length) {
    console.info('[hero-photo] 未找到 photos/first.jpg 等照片 · 开屏回忆功能静默关闭');
    return;
  }
  var probe = new Image();
  probe.onload = function () {
    img = probe;
    injectOverlay();
    loadText();
    hangOnTree();
    loadMore();
  };
  probe.onerror = function () { tryLoad(i + 1); };
  probe.src = 'photos/first.' + EXTS[i] + '?v=' + Date.now();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot);
} else {
  boot();
}

})();
