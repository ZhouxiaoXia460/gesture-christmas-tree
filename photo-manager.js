/* ============================================================
   🗂 回忆管理器 · Photo Manager（独立功能文件）
   - 树上每一张照片都可以：📍定位（树上金光闪烁 + 编号徽标）、
     🔁 替换图片、✏️ 改名、🗑 摘下
   - 面板打开时，树上每张照片右上角显示编号徽标，注明是哪一张
   - 打开方式：工具栏「🗂 管理」按钮 / 快捷键 P
   - 依赖 app.js 暴露的 window.__xmas.api
   ============================================================ */
(function () {
'use strict';

var panel = null, listEl = null, countEl = null, fileInput = null;
var replaceIdx = -1;
var isOpen = false;

/* ---------------- 注入样式 ---------------- */
var CSS = [
  '#photoMgr{position:fixed;top:118px;right:18px;width:346px;max-height:min(470px,calc(100vh - 420px));',
  'z-index:70;display:none;flex-direction:column;padding:13px 13px 10px;border-radius:18px;cursor:auto;',
  'background:rgba(10,14,32,.88);backdrop-filter:blur(16px);-webkit-backdrop-filter:blur(16px);',
  'border:1px solid rgba(245,199,106,.42);box-shadow:0 18px 60px rgba(0,0,0,.55)}',
  '#photoMgr.open{display:flex}',
  '#photoMgr button{cursor:pointer}',
  '.pmHead{display:flex;justify-content:space-between;align-items:center;font-size:13.5px;color:#ffe9b8;letter-spacing:1px}',
  '.pmHead .pmTools{display:flex;gap:6px}',
  '.pmHead button{background:rgba(255,255,255,.08);border:1px solid rgba(255,255,255,.2);border-radius:8px;',
  'color:#e8ecff;cursor:pointer;padding:3px 10px;font-size:12px;font-family:inherit;transition:.15s}',
  '.pmHead button:hover{border-color:#f5c76a;box-shadow:0 0 10px rgba(245,199,106,.35)}',
  '.pmHint{font-size:11px;color:#9fb0e8;margin:7px 0 9px;line-height:1.7}',
  '#pmList{overflow-y:auto;display:flex;flex-direction:column;gap:8px;padding-right:4px}',
  '#pmList::-webkit-scrollbar{width:6px}',
  '#pmList::-webkit-scrollbar-thumb{background:rgba(245,199,106,.35);border-radius:3px}',
  '.pmRow{display:flex;gap:10px;align-items:center;background:rgba(255,255,255,.05);',
  'border:1px solid rgba(255,255,255,.1);border-radius:12px;padding:7px 9px;transition:border-color .15s,box-shadow .15s}',
  '.pmRow:hover{border-color:rgba(245,199,106,.7);box-shadow:0 0 14px rgba(245,199,106,.25)}',
  '.pmThumb{width:52px;height:52px;border-radius:10px;border:2px solid rgba(255,255,255,.2);flex:0 0 auto;background:#04060f}',
  '.pmInfo{flex:1;min-width:0}',
  '.pmIdx{font-size:10.5px;color:#f5c76a;font-family:Consolas,monospace;letter-spacing:.5px}',
  '.pmLabel{font-size:12.5px;color:#e8ecff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;',
  'cursor:text;margin-top:3px}',
  '.pmLabelInput{width:100%;font-size:12.5px;background:rgba(255,255,255,.08);border:1px solid rgba(245,199,106,.5);',
  'border-radius:6px;color:#ffe9b8;padding:3px 6px;font-family:inherit;outline:none}',
  '.pmBtns{display:flex;gap:5px;flex:0 0 auto}',
  '.pmBtns button{background:rgba(255,255,255,.08);border:1px solid rgba(255,255,255,.16);border-radius:8px;',
  'font-size:13px;padding:4px 7px;cursor:pointer;color:#e8ecff;transition:.15s;font-family:inherit}',
  '.pmBtns button:hover{border-color:#f5c76a;box-shadow:0 0 10px rgba(245,199,106,.35)}',
  '.pmEmpty{font-size:12px;color:#9fb0e8;text-align:center;padding:18px 0;line-height:1.9}'
].join('');

/* ---------------- 初始化 ---------------- */
function init() {
  if (document.getElementById('btnPhotoMgr')) return;
  var api = window.__xmas && window.__xmas.api;
  if (!api) return;

  var style = document.createElement('style');
  style.textContent = CSS;
  document.head.appendChild(style);

  panel = document.createElement('div');
  panel.id = 'photoMgr';
  panel.innerHTML =
    '<div class="pmHead"><span>🗂 回忆管理 · <span id="pmCount">0</span> 张</span>' +
    '<span class="pmTools"><button id="pmRefresh" title="刷新列表">🔄</button>' +
    '<button id="pmClose" title="关闭（快捷键 P）">✕</button></span></div>' +
    '<div class="pmHint">树上每张照片右上角有编号徽标 · 悬停某一行可在树上定位该照片<br>' +
    '🔁 替换图片 · 点击标题改名 · 🗑 摘下 · 📍 快速定位</div>' +
    '<div id="pmList"></div>';
  document.body.appendChild(panel);

  listEl = panel.querySelector('#pmList');
  countEl = panel.querySelector('#pmCount');

  fileInput = document.createElement('input');
  fileInput.type = 'file';
  fileInput.accept = 'image/*';
  fileInput.hidden = true;
  fileInput.addEventListener('change', function () {
    var f = fileInput.files && fileInput.files[0];
    if (f && replaceIdx >= 0) doReplace(replaceIdx, f);
    fileInput.value = '';
  });
  document.body.appendChild(fileInput);

  panel.querySelector('#pmClose').addEventListener('click', closePanel);
  panel.querySelector('#pmRefresh').addEventListener('click', function () { render(); api.toast('🔄 回忆列表已刷新'); });

  /* 工具栏按钮（插在「⚡ 一键添加」旁边） */
  var bar = document.getElementById('toolbar');
  var btn = document.createElement('button');
  btn.id = 'btnPhotoMgr';
  btn.title = '打开回忆管理：替换 / 改名 / 摘下每张照片（快捷键 P）';
  btn.textContent = '🗂 管理';
  btn.addEventListener('click', togglePanel);
  var anchor = document.getElementById('btnQuickPhoto') || document.getElementById('btnImport');
  if (anchor && anchor.parentNode) anchor.parentNode.insertBefore(btn, anchor.nextSibling);
  else if (bar) bar.appendChild(btn);

  /* 快捷键 P（输入框内打字不触发） */
  window.addEventListener('keydown', function (e) {
    if (e.key && e.key.toLowerCase() === 'p') {
      var t = e.target;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
      togglePanel();
    }
  });
}

function togglePanel() { isOpen ? closePanel() : openPanel(); }

function openPanel() {
  isOpen = true;
  panel.classList.add('open');
  window.__xmas.api.setManagerOpen(true);
  render();
}
function closePanel() {
  isOpen = false;
  panel.classList.remove('open');
  window.__xmas.api.setManagerOpen(false);
  window.__xmas.api.unflash();
}

/* ---------------- 渲染列表 ---------------- */
function render() {
  var api = window.__xmas.api;
  var photos = api.listPhotos();
  countEl.textContent = String(photos.length);
  listEl.innerHTML = '';
  if (!photos.length) {
    var d = document.createElement('div');
    d.className = 'pmEmpty';
    d.innerHTML = '树上还没有照片<br>点工具栏「⚡ 一键添加」或「🌌 聚合」试试';
    listEl.appendChild(d);
    return;
  }
  photos.forEach(function (p, i) {
    var row = document.createElement('div');
    row.className = 'pmRow';

    var th = document.createElement('canvas');
    th.className = 'pmThumb';
    th.width = 96; th.height = 96;
    var g = th.getContext('2d');
    var src = api.getPhoto(i);
    if (src && src.thumb) g.drawImage(src.thumb, 0, 0);

    var info = document.createElement('div');
    info.className = 'pmInfo';
    var idx = document.createElement('div');
    idx.className = 'pmIdx';
    idx.textContent = '第 ' + (i + 1) + ' 张';
    var lb = document.createElement('div');
    lb.className = 'pmLabel';
    lb.textContent = p.label || '未命名回忆';
    lb.title = '点击改名';
    lb.addEventListener('click', function () { startRename(i, lb); });
    info.appendChild(idx);
    info.appendChild(lb);

    var btns = document.createElement('div');
    btns.className = 'pmBtns';
    btns.appendChild(mkBtn('📍', '在树上定位这张照片', function () { api.flashPhoto(i); }));
    btns.appendChild(mkBtn('🔁', '替换这张照片', function () { replaceIdx = i; fileInput.click(); }));
    btns.appendChild(mkBtn('🗑', '把这张照片摘下来', function () {
      if (api.removePhoto(i)) { api.toast('已摘下「' + (p.label || '回忆') + '」'); render(); }
    }));

    row.appendChild(th);
    row.appendChild(info);
    row.appendChild(btns);

    /* 悬停该行 → 树上对应照片持续金光高亮 */
    row.addEventListener('mouseenter', function () { api.flashPhoto(i, true); });
    row.addEventListener('mouseleave', function () { api.unflash(); });

    listEl.appendChild(row);
  });
}

function mkBtn(text, title, fn) {
  var b = document.createElement('button');
  b.textContent = text;
  b.title = title;
  b.addEventListener('click', function (e) { e.stopPropagation(); fn(); });
  return b;
}

/* ---------------- 改名 ---------------- */
function startRename(i, labelEl) {
  var api = window.__xmas.api;
  var cur = api.getPhoto(i);
  if (!cur) return;
  var input = document.createElement('input');
  input.className = 'pmLabelInput';
  input.maxLength = 16;
  input.value = cur.label || '';
  labelEl.replaceWith(input);
  input.focus();
  input.select();
  var committed = false;
  function commit() {
    if (committed) return;
    committed = true;
    var v = input.value.trim();
    if (v && api.renamePhoto(i, v)) api.toast('✏️ 已改名为「' + v + '」');
    render();
  }
  input.addEventListener('keydown', function (e) {
    if (e.key === 'Enter') commit();
    else if (e.key === 'Escape') { committed = true; render(); }
    e.stopPropagation();
  });
  input.addEventListener('blur', commit);
  input.addEventListener('click', function (e) { e.stopPropagation(); });
}

/* ---------------- 替换 ---------------- */
function doReplace(i, file) {
  var api = window.__xmas.api;
  if (!file.type || file.type.indexOf('image/') !== 0) { api.toast('请选择图片文件'); return; }
  var url = URL.createObjectURL(file);
  var img = new Image();
  img.onload = function () {
    URL.revokeObjectURL(url);
    var full = coverCrop(img, 320);
    var thumb = coverCrop(img, 96);
    var name = file.name ? file.name.replace(/\.[^.]+$/, '').trim() : '';
    var label = name && name.length <= 16 ? name : undefined;
    if (api.replacePhoto(i, full, thumb, label)) {
      var src = api.getPhoto(i);
      api.toast('🔁 第 ' + (i + 1) + ' 张已替换' + (src && src.label ? ' · ' + src.label : ''));
      render();
    }
  };
  img.onerror = function () { URL.revokeObjectURL(url); api.toast('图片读取失败'); };
  img.src = url;
}

function coverCrop(img, size) {
  var c = document.createElement('canvas');
  c.width = c.height = size;
  var g = c.getContext('2d');
  var sw = img.naturalWidth || img.width, sh = img.naturalHeight || img.height;
  var s = Math.min(sw, sh);
  g.drawImage(img, (sw - s) / 2, (sh - s) / 2, s, s, 0, 0, size, size);
  return c;
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}

})();
