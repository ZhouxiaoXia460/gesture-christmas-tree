/* ============================================================
   ⚡ 一键添加照片 · Quick Photos（独立功能文件）
   - 在工具栏注入「⚡ 一键添加」按钮与隐藏的文件选择框
   - 选择一张或多张图片 → 自动裁方 → 逐张“飞”上圣诞树，
     组成记忆花环（不经过底部托盘）
   - 依赖 app.js 暴露的 window.__xmas.api（hangPhoto / toast / celebrate）
   ============================================================ */
(function () {
'use strict';

var MAX_BATCH = 20;          /* 单次最多处理的图片数 */
var btn = null, input = null;

function init() {
  if (document.getElementById('btnQuickPhoto')) return;
  var bar = document.getElementById('toolbar');
  if (!bar) return;

  input = document.createElement('input');
  input.type = 'file';
  input.accept = 'image/*';
  input.multiple = true;
  input.hidden = true;

  btn = document.createElement('button');
  btn.id = 'btnQuickPhoto';
  btn.title = '一键添加照片：选择一张或多张图片，自动飞上圣诞树组成记忆花环';
  btn.textContent = '⚡ 一键添加';
  btn.addEventListener('click', function () { input.click(); });
  input.addEventListener('change', function () {
    handleFiles(input.files);
    input.value = '';
  });

  /* 插到「🖼 照片」按钮旁边 */
  var anchor = document.getElementById('btnImport');
  if (anchor && anchor.parentNode) {
    anchor.parentNode.insertBefore(btn, anchor.nextSibling);
  } else {
    bar.appendChild(btn);
  }
  bar.appendChild(input);
}

/* 居中裁方（与树上的拍立得卡片比例一致） */
function coverCrop(img, size) {
  var c = document.createElement('canvas');
  c.width = c.height = size;
  var g = c.getContext('2d');
  var sw = img.naturalWidth || img.width, sh = img.naturalHeight || img.height;
  var s = Math.min(sw, sh);
  g.drawImage(img, (sw - s) / 2, (sh - s) / 2, s, s, 0, 0, size, size);
  return c;
}

/* 用文件名（去扩展名，截 10 字）作为回忆卡标题，更有定制感 */
function labelFrom(f, i) {
  var base = (f.name || '').replace(/\.[^.]+$/, '').trim();
  if (!base) return '回忆 ' + (i + 1);
  return base.length > 10 ? base.slice(0, 10) + '…' : base;
}

function handleFiles(list) {
  var api = window.__xmas && window.__xmas.api;
  if (!api) { console.warn('[quick-photos] app.js 尚未就绪'); return; }
  var files = Array.prototype.slice.call(list || []).filter(function (f) {
    return f.type && f.type.indexOf('image/') === 0;
  }).slice(0, MAX_BATCH);
  if (!files.length) { api.toast('没有识别到图片文件'); return; }

  var done = 0, added = 0;
  files.forEach(function (f, i) {
    var url = URL.createObjectURL(f);
    var img = new Image();
    img.onload = function () {
      URL.revokeObjectURL(url);
      var full = coverCrop(img, 320);
      var thumb = coverCrop(img, 96);
      var r = api.hangPhoto(full, thumb, labelFrom(f, i), i * 170, true);
      if (r > 0) added++;
      batchDone();
    };
    img.onerror = function () {
      URL.revokeObjectURL(url);
      batchDone();
    };
    img.src = url;
  });

  function batchDone() {
    done++;
    if (done < files.length) return;
    if (added > 0) {
      api.celebrate();
      api.toast('⚡ 一键添加 · ' + added + ' 张回忆已飞上圣诞树');
    } else {
      api.toast('照片没能读取，换几张试试？');
    }
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}

})();
