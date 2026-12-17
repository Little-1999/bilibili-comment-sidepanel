// ==UserScript==
// @name         B站评论区右侧常驻面板（只读）
// @namespace    workbuddy.bili.comment.sidepanel
// @version      0.3.2
// @description  B 站视频页多放一列评论区：夹在视频和右栏中间，或放进右栏弹幕列表下面（可展开收起）。支持最热/最新、翻页、楼中楼、页内看大图、深色模式。
// @author       LittleJY
// @license      MIT
// @homepageURL  https://github.com/Little-1999/bilibili-comment-sidepanel
// @supportURL   https://github.com/Little-1999/bilibili-comment-sidepanel/issues
// @match        https://www.bilibili.com/video/*
// @run-at       document-idle
// @grant        none
// ==/UserScript==

(function () {
  'use strict';

  if (window.__bwCommentPanelLoaded) return;
  window.__bwCommentPanelLoaded = true;

  /* ============================================================
   * 常量
   * ============================================================ */
  var API = {
    nav: 'https://api.bilibili.com/x/web-interface/nav',
    view: 'https://api.bilibili.com/x/web-interface/view',
    main: 'https://api.bilibili.com/x/v2/reply/wbi/main',
    reply: 'https://api.bilibili.com/x/v2/reply/reply'
  };
  var COLUMN_MIN_VW = 1360; // 三栏布局（视频 | 评论 | 侧栏）生效的最小视口宽度，再窄就退回浮动覆盖右栏
  var MID_COL_W = 350; // 中间评论列宽度，与 B 站右栏同宽
  var WEB_LOCATION = 1315875; // B 站视频页评论接口的来源标识
  var PAGE_SIZE = 20;
  var LS_COLLAPSED = 'bw_comment_panel_collapsed';
  var LS_STYLE = 'bw_comment_panel_style';
  var STYLE_ID = 'bw-comment-panel-style';
  var PANEL_ID = 'bw-comment-panel';
  var SCRIPT_VER = '0.3.2';
  var MODE_GAP = 30; // 三栏模式下，视频栏 / 评论列 / 侧栏之间的间距
  var S2_HEADER_H = 44; // 样式 2 收起后的高度：与 B 站弹幕列表收起态（#danmukuBox 高 44px）一致
  var S2_GAP = 20; // 样式 2 面板与上方弹幕列表 / 下方合集列表的垂直间距（B 站右栏卡片间距 20px）
  var S2_MAX_OFFSET = 264; // 样式 2 展开高度 = 视口高 - 264px（实测与 B 站弹幕列表展开态一致）
  var ICON_GEAR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M19.14 12.94c.04-.3.06-.61.06-.94 0-.32-.02-.64-.07-.94l2.03-1.58a.49.49 0 0 0 .12-.61l-1.92-3.32a.488.488 0 0 0-.59-.22l-2.39.96c-.5-.38-1.03-.7-1.62-.94l-.36-2.54a.484.484 0 0 0-.48-.41h-3.84c-.24 0-.43.17-.47.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96c-.22-.08-.47 0-.59.22L2.74 8.87c-.12.21-.08.47.12.61l2.03 1.58c-.05.3-.09.63-.09.94s.02.64.07.94l-2.03 1.58a.49.49 0 0 0-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32c.12-.22.07-.47-.12-.61l-2.01-1.58zM12 15.6c-1.98 0-3.6-1.62-3.6-3.6s1.62-3.6 3.6-3.6 3.6 1.62 3.6 3.6-1.62 3.6-3.6 3.6z"/></svg>';
  var ICON_LIKE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M1 21h4V9H1v12zm22-11c0-1.1-.9-2-2-2h-6.31l.95-4.57.03-.32c0-.41-.17-.79-.44-1.06L14.17 1 7.59 7.59C7.22 7.95 7 8.45 7 9v10c0 1.1.9 2 2 2h9c.83 0 1.54-.5 1.84-1.22l3.02-7.05c.09-.23.14-.47.14-.73v-2z"/></svg>';

  /* ============================================================
   * 小工具
   * ============================================================ */
  function h(tag, cls, text) {
    var el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text !== undefined && text !== null) el.textContent = text;
    return el;
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  // 文本先转义，再把换行和裸链接还原为 <br> / <a>
  function renderText(s) {
    return esc(s)
      .replace(/\r\n|\n/g, '<br>')
      .replace(/(https?:\/\/[^\s<]+)/g, '<a class="bw-link" href="$1" target="_blank" rel="noopener noreferrer">$1</a>');
  }

  function fmtNum(n) {
    n = Number(n) || 0;
    if (n >= 100000000) return (n / 100000000).toFixed(1).replace(/\.0$/, '') + '亿';
    if (n >= 10000) return (n / 10000).toFixed(1).replace(/\.0$/, '') + '万';
    return String(n);
  }

  function fmtTime(ts) {
    if (!ts) return '';
    ts = Number(ts);
    var now = Math.floor(Date.now() / 1000);
    var diff = now - ts;
    if (diff < 0) return '刚刚';
    if (diff < 60) return '刚刚';
    if (diff < 3600) return Math.floor(diff / 60) + '分钟前';
    if (diff < 86400) return Math.floor(diff / 3600) + '小时前';
    if (diff < 86400 * 30) return Math.floor(diff / 86400) + '天前';
    var d = new Date(ts * 1000);
    var p = function (n) { return n < 10 ? '0' + n : '' + n; };
    var md = p(d.getMonth() + 1) + '-' + p(d.getDate());
    if (d.getFullYear() === new Date().getFullYear()) return md;
    return d.getFullYear() + '-' + md;
  }

  /* ============================================================
   * MD5（用于 WBI 签名，blueimp 版实现）
   * ============================================================ */
  var md5 = (function () {
    function safeAdd(x, y) {
      var lsw = (x & 0xffff) + (y & 0xffff);
      var msw = (x >> 16) + (y >> 16) + (lsw >> 16);
      return (msw << 16) | (lsw & 0xffff);
    }
    function bitRotateLeft(num, cnt) {
      return (num << cnt) | (num >>> (32 - cnt));
    }
    function md5cmn(q, a, b, x, s, t) {
      return safeAdd(bitRotateLeft(safeAdd(safeAdd(a, q), safeAdd(x, t)), s), b);
    }
    function md5ff(a, b, c, d, x, s, t) { return md5cmn((b & c) | (~b & d), a, b, x, s, t); }
    function md5gg(a, b, c, d, x, s, t) { return md5cmn((b & d) | (c & ~d), a, b, x, s, t); }
    function md5hh(a, b, c, d, x, s, t) { return md5cmn(b ^ c ^ d, a, b, x, s, t); }
    function md5ii(a, b, c, d, x, s, t) { return md5cmn(c ^ (b | ~d), a, b, x, s, t); }

    function binlMD5(x, len) {
      x[len >> 5] |= 0x80 << (len % 32);
      x[(((len + 64) >>> 9) << 4) + 14] = len;

      var i, olda, oldb, oldc, oldd;
      var a = 1732584193, b = -271733879, c = -1732584194, d = 271733878;

      for (i = 0; i < x.length; i += 16) {
        olda = a; oldb = b; oldc = c; oldd = d;

        a = md5ff(a, b, c, d, x[i], 7, -680876936);
        d = md5ff(d, a, b, c, x[i + 1], 12, -389564586);
        c = md5ff(c, d, a, b, x[i + 2], 17, 606105819);
        b = md5ff(b, c, d, a, x[i + 3], 22, -1044525330);
        a = md5ff(a, b, c, d, x[i + 4], 7, -176418897);
        d = md5ff(d, a, b, c, x[i + 5], 12, 1200080426);
        c = md5ff(c, d, a, b, x[i + 6], 17, -1473231341);
        b = md5ff(b, c, d, a, x[i + 7], 22, -45705983);
        a = md5ff(a, b, c, d, x[i + 8], 7, 1770035416);
        d = md5ff(d, a, b, c, x[i + 9], 12, -1958414417);
        c = md5ff(c, d, a, b, x[i + 10], 17, -42063);
        b = md5ff(b, c, d, a, x[i + 11], 22, -1990404162);
        a = md5ff(a, b, c, d, x[i + 12], 7, 1804603682);
        d = md5ff(d, a, b, c, x[i + 13], 12, -40341101);
        c = md5ff(c, d, a, b, x[i + 14], 17, -1502002290);
        b = md5ff(b, c, d, a, x[i + 15], 22, 1236535329);

        a = md5gg(a, b, c, d, x[i + 1], 5, -165796510);
        d = md5gg(d, a, b, c, x[i + 6], 9, -1069501632);
        c = md5gg(c, d, a, b, x[i + 11], 14, 643717713);
        b = md5gg(b, c, d, a, x[i], 20, -373897302);
        a = md5gg(a, b, c, d, x[i + 5], 5, -701558691);
        d = md5gg(d, a, b, c, x[i + 10], 9, 38016083);
        c = md5gg(c, d, a, b, x[i + 15], 14, -660478335);
        b = md5gg(b, c, d, a, x[i + 4], 20, -405537848);
        a = md5gg(a, b, c, d, x[i + 9], 5, 568446438);
        d = md5gg(d, a, b, c, x[i + 14], 9, -1019803690);
        c = md5gg(c, d, a, b, x[i + 3], 14, -187363961);
        b = md5gg(b, c, d, a, x[i + 8], 20, 1163531501);
        a = md5gg(a, b, c, d, x[i + 13], 5, -1444681467);
        d = md5gg(d, a, b, c, x[i + 2], 9, -51403784);
        c = md5gg(c, d, a, b, x[i + 7], 14, 1735328473);
        b = md5gg(b, c, d, a, x[i + 12], 20, -1926607734);

        a = md5hh(a, b, c, d, x[i + 5], 4, -378558);
        d = md5hh(d, a, b, c, x[i + 8], 11, -2022574463);
        c = md5hh(c, d, a, b, x[i + 11], 16, 1839030562);
        b = md5hh(b, c, d, a, x[i + 14], 23, -35309556);
        a = md5hh(a, b, c, d, x[i + 1], 4, -1530992060);
        d = md5hh(d, a, b, c, x[i + 4], 11, 1272893353);
        c = md5hh(c, d, a, b, x[i + 7], 16, -155497632);
        b = md5hh(b, c, d, a, x[i + 10], 23, -1094730640);
        a = md5hh(a, b, c, d, x[i + 13], 4, 681279174);
        d = md5hh(d, a, b, c, x[i], 11, -358537222);
        c = md5hh(c, d, a, b, x[i + 3], 16, -722521979);
        b = md5hh(b, c, d, a, x[i + 6], 23, 76029189);
        a = md5hh(a, b, c, d, x[i + 9], 4, -640364487);
        d = md5hh(d, a, b, c, x[i + 12], 11, -421815835);
        c = md5hh(c, d, a, b, x[i + 15], 16, 530742520);
        b = md5hh(b, c, d, a, x[i + 2], 23, -995338651);

        a = md5ii(a, b, c, d, x[i], 6, -198630844);
        d = md5ii(d, a, b, c, x[i + 7], 10, 1126891415);
        c = md5ii(c, d, a, b, x[i + 14], 15, -1416354905);
        b = md5ii(b, c, d, a, x[i + 5], 21, -57434055);
        a = md5ii(a, b, c, d, x[i + 12], 6, 1700485571);
        d = md5ii(d, a, b, c, x[i + 3], 10, -1894986606);
        c = md5ii(c, d, a, b, x[i + 10], 15, -1051523);
        b = md5ii(b, c, d, a, x[i + 1], 21, -2054922799);
        a = md5ii(a, b, c, d, x[i + 8], 6, 1873313359);
        d = md5ii(d, a, b, c, x[i + 15], 10, -30611744);
        c = md5ii(c, d, a, b, x[i + 6], 15, -1560198380);
        b = md5ii(b, c, d, a, x[i + 13], 21, 1309151649);
        a = md5ii(a, b, c, d, x[i + 4], 6, -145523070);
        d = md5ii(d, a, b, c, x[i + 11], 10, -1120210379);
        c = md5ii(c, d, a, b, x[i + 2], 15, 718787259);
        b = md5ii(b, c, d, a, x[i + 9], 21, -343485551);

        a = safeAdd(a, olda);
        b = safeAdd(b, oldb);
        c = safeAdd(c, oldc);
        d = safeAdd(d, oldd);
      }
      return [a, b, c, d];
    }

    function binl2rstr(input) {
      var i, output = '';
      var length32 = input.length * 32;
      for (i = 0; i < length32; i += 8) {
        output += String.fromCharCode((input[i >> 5] >>> (i % 32)) & 0xff);
      }
      return output;
    }

    function rstr2binl(input) {
      var i, output = [];
      output[(input.length >> 2) - 1] = undefined;
      for (i = 0; i < output.length; i += 1) output[i] = 0;
      var length8 = input.length * 8;
      for (i = 0; i < length8; i += 8) {
        output[i >> 5] |= (input.charCodeAt(i / 8) & 0xff) << (i % 32);
      }
      return output;
    }

    function rstrMD5(s) {
      return binl2rstr(binlMD5(rstr2binl(s), s.length * 8));
    }

    function rstr2hex(input) {
      var i, hex = '';
      for (i = 0; i < input.length; i += 1) {
        hex += ('0' + input.charCodeAt(i).toString(16)).slice(-2);
      }
      return hex;
    }

    function utf8Encode(string) {
      return unescape(encodeURIComponent(string));
    }

    return function (s) {
      return rstr2hex(rstrMD5(utf8Encode(String(s))));
    };
  })();

  /* ============================================================
   * 网络请求 & WBI 签名
   * ============================================================ */
  function getJSON(url) {
    return fetch(url, {
      credentials: 'include',
      headers: { 'Accept': 'application/json, text/plain, */*' }
    }).then(function (res) {
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return res.json();
    });
  }

  // WBI 混淆表（取前 32 项参与拼接）
  var MIXIN_TAB = [
    46, 47, 18, 2, 53, 8, 23, 32, 15, 50, 10, 31, 58, 3, 45, 35,
    27, 43, 5, 49, 33, 9, 42, 19, 29, 28, 14, 39, 12, 38, 41, 13,
    37, 48, 7, 16, 24, 55, 40, 61, 26, 17, 0, 1, 60, 51, 30, 4,
    22, 25, 54, 21, 56, 59, 6, 63, 57, 62, 11, 36, 20, 34, 44, 52
  ];
  var wbiCache = { key: '', day: '' };

  function getWbiKey(force) {
    var day = new Date().toDateString();
    if (!force && wbiCache.key && wbiCache.day === day) {
      return Promise.resolve(wbiCache.key);
    }
    return getJSON(API.nav).then(function (j) {
      var img = (j && j.data && j.data.wbi_img && j.data.wbi_img.img_url) || '';
      var sub = (j && j.data && j.data.wbi_img && j.data.wbi_img.sub_url) || '';
      if (!img || !sub) throw new Error('获取 WBI 密钥失败');
      var ik = img.slice(img.lastIndexOf('/') + 1, img.lastIndexOf('.'));
      var sk = sub.slice(sub.lastIndexOf('/') + 1, sub.lastIndexOf('.'));
      var raw = ik + sk;
      var key = '';
      for (var i = 0; i < 32; i++) key += raw.charAt(MIXIN_TAB[i]);
      wbiCache.key = key;
      wbiCache.day = day;
      return key;
    });
  }

  function signQuery(params, force) {
    return getWbiKey(force).then(function (key) {
      var p = {};
      Object.keys(params).forEach(function (k) { p[k] = params[k]; });
      p.wts = Math.round(Date.now() / 1000);
      var query = Object.keys(p).sort().map(function (k) {
        var v = String(p[k]).replace(/[!'()*]/g, '');
        return encodeURIComponent(k) + '=' + encodeURIComponent(v);
      }).join('&');
      return query + '&w_rid=' + md5(query + key);
    });
  }

  function apiMain(mode, offset, forceKey) {
    var params = {
      oid: state.aid,
      type: 1,
      mode: mode,
      pagination_str: JSON.stringify({ offset: offset || '' }),
      ps: PAGE_SIZE,
      plat: 1,
      web_location: WEB_LOCATION
    };
    return signQuery(params, forceKey).then(function (qs) {
      return getJSON(API.main + '?' + qs);
    }).then(function (j) {
      // -403 可能是 WBI 密钥刚轮换，强刷一次密钥再试
      if (j && j.code === -403 && !forceKey) return apiMain(mode, offset, true);
      return j;
    });
  }

  function apiReplies(root, pn, ps) {
    var q = new URLSearchParams({
      oid: String(state.aid),
      type: '1',
      root: String(root),
      ps: String(ps || PAGE_SIZE),
      pn: String(pn || 1)
    });
    return getJSON(API.reply + '?' + q.toString());
  }

  /* ============================================================
   * 视频解析
   * ============================================================ */
  var aidCache = new Map();

  function parseVideoId() {
    var m = location.pathname.match(/\/video\/(BV[0-9A-Za-z]{10}|av\d+)/i);
    return m ? m[1] : null;
  }

  function resolveVideo() {
    var id = parseVideoId();
    if (!id) return Promise.resolve(null);
    if (/^av/i.test(id)) {
      return Promise.resolve({ id: id, aid: id.slice(2), bvid: '' });
    }
    if (aidCache.has(id)) {
      return Promise.resolve({ id: id, aid: aidCache.get(id), bvid: id });
    }
    var aid = null;
    try {
      var st = window.__INITIAL_STATE__;
      if (st && st.bvid === id && st.aid) aid = String(st.aid);
    } catch (e) { /* ignore */ }
    if (aid) {
      aidCache.set(id, aid);
      return Promise.resolve({ id: id, aid: aid, bvid: id });
    }
    return getJSON(API.view + '?bvid=' + encodeURIComponent(id)).then(function (j) {
      if (j && j.code === 0 && j.data && j.data.aid) {
        aidCache.set(id, String(j.data.aid));
        return { id: id, aid: String(j.data.aid), bvid: id };
      }
      return null;
    }).catch(function () { return null; });
  }

  /* ============================================================
   * 全局状态
   * ============================================================ */
  var state = {
    token: 0,
    mode: 3, // 3=最热 2=最新
    aid: null,
    vid: null,
    offset: '',
    isEnd: false,
    loading: false,
    loadedOnce: false,
    errored: false,
    allCount: 0,
    ownerMid: null,
    seen: new Set()
  };

  /* ============================================================
   * DOM 引用
   * ============================================================ */
  var panel = null;
  var bodyEl = null;
  var listEl = null;
  var footEl = null;
  var noticeEl = null;
  var countEl = null;
  var tabsEl = null;
  var collapseBtn = null;
  var subs = new Map(); // rpid -> 楼中楼状态
  var collapsed = false;
  try { collapsed = localStorage.getItem(LS_COLLAPSED) === '1'; } catch (e) { /* ignore */ }
  // 插入样式：1 = 三栏插入（视频与右栏之间，原版）；2 = 右栏插入（弹幕列表与合集列表之间）
  var panelStyle = 1;
  try { panelStyle = Number(localStorage.getItem(LS_STYLE)) === 2 ? 2 : 1; } catch (e) { /* ignore */ }
  var gearBtn = null;
  var settingsEl = null;
  var settingsKeyHandler = null;

  /* ============================================================
   * 样式
   * ============================================================ */
  var CSS = [
    /* ---- 三栏布局（html.bw-layout 时生效）：视频栏 | 评论空位（用 margin 预留） | 侧栏 ----
     * 注意：绝不往 #mirror-vdcon 里插任何 DOM 节点。该容器由 B 站 Vue 管理，多一个子节点会让
     * 登录态下的异步渲染（简介 / UP 主信息 / 原生评论区 / 推荐封面）在 patch 时出错或错位。
     * 这里只用 CSS 在左栏右侧预留出评论列的空位，面板本身挂在 body 上 fixed 定位。 */
    /* ---- 三栏布局（html.bw-layout 时生效）：视频栏 | 评论空位（用 margin 预留） | 侧栏 ----
     * 注意：绝不往 #mirror-vdcon 里插任何 DOM 节点（该容器由 B 站 Vue 管理）。
     * 容器铺满整页宽：左栏 flex 吃掉剩余宽度；左栏内「除原生评论区宿主外」的直接子块
     * 各自在右侧留出 350+30 的空位（视频/标题/工具栏跟着缩窄），评论区宿主保持左栏原宽不被挤窄。 */
    'html.bw-layout #mirror-vdcon.video-container-v1,html.bw-layout .video-container-v1{display:flex !important;justify-content:flex-start !important;padding-left:10px !important;padding-right:10px !important;box-sizing:border-box !important;width:100% !important;max-width:none !important;}',
    'html.bw-layout .video-container-v1 > .left-container{flex:1 1 0% !important;width:auto !important;min-width:0 !important;max-width:none !important;margin-right:0 !important;}',
    'html.bw-layout .left-container .bw-col-narrow{width:auto !important;max-width:none !important;margin-right:' + (MID_COL_W + MODE_GAP) + 'px !important;box-sizing:border-box !important;}',
    'html.bw-layout .video-container-v1 > .right-container{flex:0 0 auto !important;}',
    'html.bw-layout .video-container-v1 > .left-container #playerWrap{width:auto !important;height:auto !important;aspect-ratio:16/9;}',
    'html.bw-layout .video-container-v1 > .left-container #bilibili-player{width:100% !important;height:100% !important;aspect-ratio:16/9;}',
    /* 关闭 B 站「左栏吸底」（页面滚动一段时间后 JS 会给 .left-container 加 .scroll-sticky 并写内联 top，
     * 把整列固定在视口里）。面板是挂在 body 上的绝对定位元素，左栏被吸住时只能靠 JS 每帧追坐标，
     * 滚动中必然慢一帧 → 上下跳动/闪烁；而且左栏被钉住后面板也不会随滚动滑走。
     * 关掉后左栏按正常文档流滚动，面板与视频天然同步滚动，滚过去即隐藏、不再闪。 */
    'html.bw-mounted.bw-style1 .left-container.scroll-sticky{position:static !important;top:auto !important;right:auto !important;bottom:auto !important;left:auto !important;}',
    '#' + PANEL_ID + '.bw-panel{position:absolute;z-index:9999;display:flex;flex-direction:column;box-sizing:border-box;',
    '  --bw-bg:#ffffff;--bw-text:#18191c;--bw-sub:#9499a0;--bw-border:#e3e5e7;--bw-hover:#f1f2f3;',
    '  --bw-card:#f6f7f8;--bw-accent:#00aeec;--bw-pink:#fb7299;--bw-err:#f25d8e;',
    '  background:var(--bw-bg);color:var(--bw-text);border:1px solid var(--bw-border);border-radius:10px;',
    '  box-shadow:0 4px 16px rgba(0,0,0,.10);overflow:hidden;',
    '  font-family:-apple-system,BlinkMacSystemFont,"Helvetica Neue","PingFang SC","Microsoft YaHei",sans-serif;',
    '  font-size:14px;line-height:1.5;text-align:left;}',
    'html[theme="dark"] #' + PANEL_ID + '.bw-panel,html[data-theme="dark"] #' + PANEL_ID + '.bw-panel,body.dark #' + PANEL_ID + '.bw-panel,html.dark #' + PANEL_ID + '.bw-panel,',
    '#' + PANEL_ID + '.bw-panel.bw-dark{',
    '  --bw-bg:#1f2022;--bw-text:#e3e5e7;--bw-sub:#8b8f96;--bw-border:#33363b;--bw-hover:#2a2c2f;--bw-card:#282a2d;',
    '  box-shadow:0 4px 16px rgba(0,0,0,.4);}',
    '#' + PANEL_ID + ' *{box-sizing:border-box;}',
    '#' + PANEL_ID + ' .bw-head{display:flex;align-items:center;gap:8px;padding:9px 12px;border-bottom:1px solid var(--bw-border);flex:none;user-select:none;}',
    '#' + PANEL_ID + ' .bw-title{font-weight:600;font-size:14px;white-space:nowrap;line-height:22px;}',
    '#' + PANEL_ID + ' .bw-count{font-weight:400;color:var(--bw-sub);font-size:12px;margin-left:3px;}',
    '#' + PANEL_ID + ' .bw-tabs{display:flex;gap:2px;margin-left:auto;}',
    '#' + PANEL_ID + ' .bw-tab{border:0;background:transparent;color:var(--bw-sub);font-size:12px;padding:3px 9px;border-radius:12px;cursor:pointer;line-height:18px;font-family:inherit;}',
    '#' + PANEL_ID + ' .bw-tab:hover{color:var(--bw-accent);}',
    '#' + PANEL_ID + ' .bw-tab.is-active{color:var(--bw-accent);background:rgba(0,174,236,.12);font-weight:600;}',
    '#' + PANEL_ID + ' .bw-collapse{border:0;background:transparent;color:var(--bw-sub);cursor:pointer;font-size:16px;width:24px;height:24px;line-height:20px;border-radius:6px;flex:none;padding:0;font-family:inherit;}',
    '#' + PANEL_ID + ' .bw-collapse:hover{background:var(--bw-hover);color:var(--bw-text);}',
    '#' + PANEL_ID + ' .bw-gear{border:0;background:transparent;color:var(--bw-sub);cursor:pointer;width:24px;height:24px;border-radius:6px;flex:none;padding:0;display:inline-flex;align-items:center;justify-content:center;font-family:inherit;}',
    '#' + PANEL_ID + ' .bw-gear:hover{background:var(--bw-hover);color:var(--bw-text);}',
    '#' + PANEL_ID + ' .bw-gear svg{width:15px;height:15px;display:block;}',
    '#' + PANEL_ID + ' .bw-body{flex:1 1 auto;min-height:0;overflow-y:auto;overflow-x:hidden;overscroll-behavior:auto;padding:0 0 2px;scrollbar-width:thin;scrollbar-color:rgba(128,128,128,.35) transparent;}',
    '#' + PANEL_ID + ' .bw-body::-webkit-scrollbar{width:6px;}',
    '#' + PANEL_ID + ' .bw-body::-webkit-scrollbar-thumb{background:rgba(128,128,128,.35);border-radius:3px;}',
    '#' + PANEL_ID + ' .bw-body::-webkit-scrollbar-track{background:transparent;}',
    /* 收起态：整列横向折叠回视频右缘，视频/页面恢复 B 站原始布局，面板缩成一枚可点击展开的细竖条 */
    '#' + PANEL_ID + '.is-collapsed{cursor:pointer;border-radius:8px;box-shadow:0 2px 10px rgba(0,0,0,.12);}',
    '#' + PANEL_ID + '.is-collapsed .bw-head{flex-direction:column;justify-content:center;gap:0;padding:8px 0 2px;border-bottom:0;width:100%;}',
    '#' + PANEL_ID + '.is-collapsed .bw-title{writing-mode:vertical-rl;text-orientation:upright;font-size:12px;font-weight:600;letter-spacing:3px;line-height:1;margin:0 auto;}',
    '#' + PANEL_ID + '.is-collapsed .bw-tabs,#' + PANEL_ID + '.is-collapsed .bw-count,#' + PANEL_ID + '.is-collapsed .bw-body,#' + PANEL_ID + '.is-collapsed .bw-gear{display:none;}',
    '#' + PANEL_ID + '.is-collapsed .bw-collapse{width:100%;height:20px;line-height:18px;font-size:14px;margin-top:4px;border-radius:0;}',
    /* ---- 样式 2：插在右栏「弹幕列表」与「合集/推荐」之间 ----
     * 不往 Vue 管理的节点里插 DOM：用 CSS 变量 --bw-s2-mt 给 .rcmd-tab 增加 margin-top 把合集、推荐整体往下挤，
     * 面板本身仍挂在 body 上按右栏矩形绝对定位，随页面自然滚动；收起态和弹幕列表一样只留 44px 高的标题条。 */
    'html.bw-style2 .right-container .rcmd-tab{margin-top:var(--bw-s2-mt,0px) !important;}',
    'html.bw-style2 #' + PANEL_ID + '.bw-panel{border-radius:6px;box-shadow:0 1px 2px rgba(0,0,0,.04);}',
    'html.bw-style2 #' + PANEL_ID + ' .bw-head{min-height:' + S2_HEADER_H + 'px;padding:10px 12px;}',
    'html.bw-style2 #' + PANEL_ID + '.is-collapsed{height:' + S2_HEADER_H + 'px !important;border-radius:6px !important;box-shadow:0 1px 2px rgba(0,0,0,.04) !important;}',
    'html.bw-style2 #' + PANEL_ID + '.is-collapsed .bw-head{flex-direction:row !important;justify-content:flex-start !important;align-items:center;gap:8px !important;padding:0 12px !important;height:' + S2_HEADER_H + 'px;border-bottom:0;width:100%;}',
    'html.bw-style2 #' + PANEL_ID + '.is-collapsed .bw-title{writing-mode:horizontal-tb !important;text-orientation:mixed !important;letter-spacing:0 !important;font-size:14px !important;line-height:22px !important;margin:0 !important;white-space:nowrap;}',
    'html.bw-style2 #' + PANEL_ID + '.is-collapsed .bw-count{display:inline !important;}',
    'html.bw-style2 #' + PANEL_ID + '.is-collapsed .bw-tabs,html.bw-style2 #' + PANEL_ID + '.is-collapsed .bw-body{display:none !important;}',
    'html.bw-style2 #' + PANEL_ID + '.is-collapsed .bw-gear{display:inline-flex !important;margin-left:auto !important;}',
    'html.bw-style2 #' + PANEL_ID + '.is-collapsed .bw-collapse{width:24px !important;height:24px !important;margin:0 0 0 4px !important;border-radius:6px !important;font-size:15px !important;line-height:22px !important;flex:none;padding:0;}',
    '#' + PANEL_ID + ' .bw-notice{margin:8px 10px 2px;padding:7px 10px;border-radius:6px;background:rgba(251,114,153,.10);color:#d34f77;font-size:12px;line-height:1.6;word-break:break-word;}',
    'html[theme="dark"] #' + PANEL_ID + ' .bw-notice,html[data-theme="dark"] #' + PANEL_ID + ' .bw-notice,body.dark #' + PANEL_ID + ' .bw-notice,html.dark #' + PANEL_ID + ' .bw-notice,#' + PANEL_ID + '.bw-dark .bw-notice{background:rgba(251,114,153,.14);color:#ff8fb1;}',
    '#' + PANEL_ID + ' .bw-item{display:flex;gap:8px;padding:10px 12px 9px;}',
    '#' + PANEL_ID + ' .bw-item + .bw-item{border-top:1px solid var(--bw-border);}',
    '#' + PANEL_ID + ' .bw-avatar{width:32px;height:32px;border-radius:50%;flex:none;object-fit:cover;background:var(--bw-card);}',
    '#' + PANEL_ID + ' .bw-main{flex:1 1 auto;min-width:0;}',
    '#' + PANEL_ID + ' .bw-user{display:flex;align-items:center;gap:4px;flex-wrap:wrap;min-height:18px;}',
    '#' + PANEL_ID + ' .bw-uname{font-size:12px;color:var(--bw-sub);font-weight:500;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;line-height:18px;}',
    '#' + PANEL_ID + ' .bw-uname.bw-vip{color:var(--bw-pink);}',
    '#' + PANEL_ID + ' .bw-badge{font-size:10px;line-height:1;padding:2px 4px;border-radius:3px;flex:none;white-space:nowrap;}',
    '#' + PANEL_ID + ' .bw-badge.bw-up{background:var(--bw-pink);color:#fff;}',
    '#' + PANEL_ID + ' .bw-badge.bw-pin{background:rgba(0,174,236,.12);color:var(--bw-accent);}',
    '#' + PANEL_ID + ' .bw-badge.bw-lv{border:1px solid var(--bw-border);color:var(--bw-sub);}',
    '#' + PANEL_ID + ' .bw-msg{margin-top:4px;font-size:14px;line-height:1.55;word-break:break-word;overflow-wrap:anywhere;white-space:normal;color:var(--bw-text);}',
    '#' + PANEL_ID + ' .bw-link{color:var(--bw-accent);text-decoration:none;word-break:break-all;}',
    '#' + PANEL_ID + ' .bw-link:hover{text-decoration:underline;}',
    '#' + PANEL_ID + ' .bw-pics{display:flex;flex-wrap:wrap;gap:4px;margin-top:6px;}',
    '#' + PANEL_ID + ' .bw-pic{max-width:132px;max-height:104px;min-width:40px;min-height:40px;border-radius:6px;object-fit:cover;cursor:zoom-in;background:var(--bw-card);}',
    '#' + PANEL_ID + ' .bw-meta{display:flex;align-items:center;gap:12px;margin-top:6px;color:var(--bw-sub);font-size:12px;line-height:16px;}',
    '#' + PANEL_ID + ' .bw-like{display:inline-flex;align-items:center;gap:3px;}',
    '#' + PANEL_ID + ' .bw-like svg{width:13px;height:13px;display:block;}',
    '#' + PANEL_ID + ' .bw-subs{margin-top:7px;background:var(--bw-card);border-radius:6px;padding:6px 8px;}',
    '#' + PANEL_ID + ' .bw-sub{display:flex;gap:6px;padding:3px 0;font-size:12px;line-height:1.55;}',
    '#' + PANEL_ID + ' .bw-sub-avatar{width:18px;height:18px;border-radius:50%;flex:none;margin-top:2px;object-fit:cover;background:var(--bw-border);}',
    '#' + PANEL_ID + ' .bw-sub-main{min-width:0;flex:1 1 auto;word-break:break-word;overflow-wrap:anywhere;}',
    '#' + PANEL_ID + ' .bw-sub-name{color:var(--bw-sub);margin-right:2px;}',
    '#' + PANEL_ID + ' .bw-sub-name.bw-vip{color:var(--bw-pink);}',
    '#' + PANEL_ID + ' .bw-sub-text{display:inline;color:var(--bw-text);}',
    '#' + PANEL_ID + ' .bw-sub-meta{color:var(--bw-sub);font-size:11px;margin-left:6px;white-space:nowrap;}',
    '#' + PANEL_ID + ' .bw-sub-more{border:0;background:transparent;color:var(--bw-accent);font-size:12px;cursor:pointer;padding:3px 0 0;font-family:inherit;line-height:1.4;}',
    '#' + PANEL_ID + ' .bw-sub-more:hover{text-decoration:underline;}',
    '#' + PANEL_ID + ' .bw-sub-more:disabled{color:var(--bw-sub);cursor:default;text-decoration:none;}',
    '#' + PANEL_ID + ' .bw-foot{padding:10px 12px 12px;text-align:center;color:var(--bw-sub);font-size:12px;line-height:1.5;}',
    '#' + PANEL_ID + ' .bw-foot-end{padding:2px 0;}',
    '#' + PANEL_ID + ' .bw-foot-err{color:var(--bw-err);margin-bottom:8px;line-height:1.5;word-break:break-word;text-align:left;}',
    '#' + PANEL_ID + ' .bw-btn{border:1px solid var(--bw-border);background:var(--bw-bg);color:var(--bw-text);padding:5px 16px;border-radius:14px;font-size:12px;cursor:pointer;font-family:inherit;line-height:1.5;}',
    '#' + PANEL_ID + ' .bw-btn:hover{border-color:var(--bw-accent);color:var(--bw-accent);}',
    '#' + PANEL_ID + ' .bw-spinner{display:inline-block;width:12px;height:12px;border:2px solid var(--bw-border);border-top-color:var(--bw-accent);border-radius:50%;animation:bw-spin .8s linear infinite;vertical-align:-2px;margin-right:4px;}',
    '#' + PANEL_ID + ' .bw-empty{padding:30px 12px;text-align:center;color:var(--bw-sub);font-size:13px;}',
    /* ---- 设置弹层（挂在 body 上，居中卡片） ---- */
    '.bw-set-mask{position:fixed;left:0;top:0;right:0;bottom:0;z-index:2147483001;display:none;align-items:center;justify-content:center;background:rgba(0,0,0,.45);}',
    '.bw-set-mask *{box-sizing:border-box;}',
    '.bw-set-card{width:min(500px,92vw);max-height:86vh;overflow:auto;background:#fff;color:#18191c;border-radius:12px;box-shadow:0 12px 40px rgba(0,0,0,.28);font-family:-apple-system,BlinkMacSystemFont,"Helvetica Neue","PingFang SC","Microsoft YaHei",sans-serif;font-size:14px;line-height:1.5;text-align:left;--bw-border:#e3e5e7;--bw-sub:#9499a0;--bw-accent:#00aeec;--bw-card:#f6f7f8;--bw-hover:#f1f2f3;}',
    '.bw-set-card.bw-dark{background:#1f2022;color:#e3e5e7;--bw-border:#33363b;--bw-sub:#8b8f96;--bw-accent:#00aeec;--bw-card:#282a2d;--bw-hover:#2a2c2f;}',
    '.bw-set-head{display:flex;align-items:center;padding:14px 18px;border-bottom:1px solid var(--bw-border);font-weight:600;font-size:15px;line-height:22px;}',
    '.bw-set-close{margin-left:auto;border:0;background:transparent;color:var(--bw-sub);font-size:20px;cursor:pointer;width:28px;height:28px;line-height:24px;border-radius:6px;padding:0;font-family:inherit;}',
    '.bw-set-close:hover{background:var(--bw-hover);color:inherit;}',
    '.bw-set-body{padding:16px 18px 18px;}',
    '.bw-set-label{font-size:13px;font-weight:600;margin-bottom:10px;}',
    '.bw-set-opt{display:flex;gap:10px;align-items:flex-start;width:100%;padding:12px;border:1px solid var(--bw-border);border-radius:8px;cursor:pointer;margin:0 0 10px;background:transparent;color:inherit;font:inherit;text-align:left;}',
    '.bw-set-opt:last-of-type{margin-bottom:0;}',
    '.bw-set-opt:hover{border-color:var(--bw-accent);}',
    '.bw-set-opt.is-active{border-color:var(--bw-accent);background:rgba(0,174,236,.07);}',
    '.bw-set-radio{width:16px;height:16px;border-radius:50%;border:1px solid #c9ccd0;margin-top:2px;flex:none;position:relative;background:transparent;}',
    '.bw-set-opt.is-active .bw-set-radio{border-color:var(--bw-accent);}',
    '.bw-set-opt.is-active .bw-set-radio:after{content:"";position:absolute;left:3px;top:3px;width:8px;height:8px;border-radius:50%;background:var(--bw-accent);}',
    '.bw-set-opt-main{flex:1 1 auto;min-width:0;}',
    '.bw-set-opt-name{font-weight:600;font-size:13px;margin-bottom:3px;line-height:1.4;}',
    '.bw-set-opt-desc{font-size:12px;color:var(--bw-sub);line-height:1.6;}',
    '.bw-set-tip{margin-top:12px;font-size:12px;color:var(--bw-sub);line-height:1.55;}',
    /* ---- 页内图片灯箱（直接挂在 body 上，不进 #bw-panel） ---- */
    '.bw-lb{position:fixed;left:0;top:0;right:0;bottom:0;z-index:2147483000;display:none;align-items:center;justify-content:center;background:rgba(0,0,0,.82);}',
    '.bw-lb *{box-sizing:border-box;}',
    '.bw-lb-img{max-width:92vw;max-height:86vh;object-fit:contain;border-radius:4px;box-shadow:0 8px 30px rgba(0,0,0,.55);background:#111;user-select:none;-webkit-user-drag:none;cursor:default;}',
    '.bw-lb-close{position:absolute;top:18px;right:24px;width:40px;height:40px;border-radius:50%;border:0;background:rgba(255,255,255,.14);color:#fff;font-size:24px;line-height:40px;text-align:center;cursor:pointer;padding:0;font-family:Arial,sans-serif;}',
    '.bw-lb-close:hover{background:rgba(255,255,255,.28);}',
    '.bw-lb-nav{position:absolute;top:50%;transform:translateY(-50%);width:44px;height:64px;border:0;border-radius:6px;background:rgba(255,255,255,.10);color:#fff;font-size:30px;line-height:1;cursor:pointer;padding:0;font-family:Arial,sans-serif;}',
    '.bw-lb-nav:hover{background:rgba(255,255,255,.24);}',
    '.bw-lb-prev{left:20px;}',
    '.bw-lb-next{right:20px;}',
    '.bw-lb-count{position:absolute;bottom:20px;left:50%;transform:translateX(-50%);color:#fff;font-size:13px;background:rgba(0,0,0,.45);padding:3px 12px;border-radius:12px;line-height:1.5;}',
    '@keyframes bw-spin{to{transform:rotate(360deg);}}'
  ].join('\n');

  function injectStyle() {
    if (document.getElementById(STYLE_ID)) return;
    var st = document.createElement('style');
    st.id = STYLE_ID;
    st.textContent = CSS;
    (document.head || document.documentElement).appendChild(st);
  }

  /* ============================================================
   * 面板构建与布局
   * ============================================================ */
  function buildPanel() {
    panel = h('div', 'bw-panel');
    panel.id = PANEL_ID;

    var head = h('div', 'bw-head');
    var title = h('div', 'bw-title', '评论');
    countEl = h('span', 'bw-count', '');
    title.appendChild(countEl);
    head.appendChild(title);

    tabsEl = h('div', 'bw-tabs');
    [{ m: 3, t: '最热' }, { m: 2, t: '最新' }].forEach(function (o) {
      var b = h('button', 'bw-tab' + (state.mode === o.m ? ' is-active' : ''), o.t);
      b.type = 'button';
      b.dataset.mode = String(o.m);
      b.addEventListener('click', function () {
        if (state.mode === o.m) return;
        state.mode = o.m;
        Array.prototype.forEach.call(tabsEl.children, function (x) {
          x.classList.toggle('is-active', Number(x.dataset.mode) === state.mode);
        });
        resetContent();
        if (state.aid) loadFirstPage();
      });
      tabsEl.appendChild(b);
    });
    head.appendChild(tabsEl);

    gearBtn = h('button', 'bw-gear');
    gearBtn.type = 'button';
    gearBtn.innerHTML = ICON_GEAR;
    gearBtn.title = '设置（切换插入样式）';
    gearBtn.setAttribute('aria-label', '打开评论面板设置');
    gearBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      openSettings();
    });
    head.appendChild(gearBtn);

    collapseBtn = h('button', 'bw-collapse', '');
    collapseBtn.type = 'button';
    collapseBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      setCollapsed(!collapsed);
    });
    head.appendChild(collapseBtn);
    panel.appendChild(head);

    bodyEl = h('div', 'bw-body');
    noticeEl = h('div', 'bw-notice');
    noticeEl.style.display = 'none';
    listEl = h('div', 'bw-list');
    footEl = h('div', 'bw-foot');
    bodyEl.appendChild(noticeEl);
    bodyEl.appendChild(listEl);
    bodyEl.appendChild(footEl);
    panel.appendChild(bodyEl);

    bodyEl.addEventListener('scroll', function () {
      if (bodyEl.scrollTop <= 0) return;
      if (bodyEl.scrollTop + bodyEl.clientHeight >= bodyEl.scrollHeight - 120) {
        loadMore(false);
      }
    }, { passive: true });

    // 收起态下整个细竖条就是「展开」按钮
    panel.addEventListener('click', function () {
      if (collapsed) setCollapsed(false);
    });
    syncCollapseUI();
  }

  function syncCollapseUI() {
    if (!panel) return;
    panel.classList.toggle('is-collapsed', collapsed);
    panel.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
    if (collapseBtn) {
      if (panelStyle === 2) {
        collapseBtn.textContent = collapsed ? '﹀' : '︿';
        collapseBtn.title = collapsed ? '展开评论区' : '收起评论区';
      } else {
        collapseBtn.textContent = collapsed ? '«' : '»';
        collapseBtn.title = collapsed ? '展开评论区' : '收起评论区（视频恢复原宽）';
      }
      collapseBtn.setAttribute('aria-label', collapseBtn.title);
    }
  }

  function setCollapsed(v) {
    collapsed = !!v;
    try { localStorage.setItem(LS_COLLAPSED, collapsed ? '1' : '0'); } catch (e) { /* ignore */ }
    syncCollapseUI();
    updateLayout();
  }

  /* ---- 设置弹层：切换插入样式（样式 1 三栏插入 / 样式 2 右栏插入） ---- */
  function buildSettings() {
    settingsEl = h('div', 'bw-set-mask');
    var card = h('div', 'bw-set-card');
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-modal', 'true');
    card.setAttribute('aria-label', '评论面板设置');

    var head = h('div', 'bw-set-head');
    head.appendChild(h('span', '', '评论面板设置'));
    var closeBtn = h('button', 'bw-set-close', '×');
    closeBtn.type = 'button';
    closeBtn.title = '关闭';
    closeBtn.setAttribute('aria-label', '关闭设置');
    closeBtn.addEventListener('click', closeSettings);
    head.appendChild(closeBtn);
    card.appendChild(head);

    var body = h('div', 'bw-set-body');
    body.appendChild(h('div', 'bw-set-label', '插入样式'));
    var opts = [
      {
        v: 1,
        name: '样式 1 · 放在视频和右栏之间',
        desc: '评论列夹在视频和右栏中间，视频和标题会往左缩一点，让出 350px 的位置。面板和视频一样高，往下滚动跟着视频一起滚走，右栏保持原样。'
      },
      {
        v: 2,
        name: '样式 2 · 放进右栏',
        desc: '评论列塞进右栏，在弹幕列表下面、合集和推荐视频上面。能像弹幕列表一样展开和收起，展开后差不多和弹幕列表一样高，下面的合集和推荐会被往下挤。'
      }
    ];
    opts.forEach(function (o) {
      var btn = h('button', 'bw-set-opt');
      btn.type = 'button';
      btn.dataset.style = String(o.v);
      btn.setAttribute('role', 'radio');
      btn.appendChild(h('span', 'bw-set-radio'));
      var main = h('span', 'bw-set-opt-main');
      main.appendChild(h('div', 'bw-set-opt-name', o.name));
      main.appendChild(h('div', 'bw-set-opt-desc', o.desc));
      btn.appendChild(main);
      btn.addEventListener('click', function () { setPanelStyle(o.v); });
      body.appendChild(btn);
    });
    body.appendChild(h('div', 'bw-set-tip', '点一下立刻生效，选择会记在这台电脑的浏览器里。窗口宽度不到 1360px 时，样式 1 会临时浮在右栏上。'));
    card.appendChild(body);
    settingsEl.appendChild(card);

    settingsEl.addEventListener('click', function (e) {
      if (e.target === settingsEl) closeSettings();
    });
  }

  function syncSettingsUI() {
    if (!settingsEl) return;
    Array.prototype.forEach.call(settingsEl.querySelectorAll('.bw-set-opt'), function (btn) {
      var on = Number(btn.dataset.style) === panelStyle;
      btn.classList.toggle('is-active', on);
      btn.setAttribute('aria-checked', on ? 'true' : 'false');
    });
  }

  function openSettings() {
    if (!settingsEl) buildSettings();
    if (!settingsEl.isConnected) document.body.appendChild(settingsEl);
    syncSettingsUI();
    settingsEl.style.display = 'flex';
    syncDark();
    if (!settingsKeyHandler) {
      settingsKeyHandler = function (e) {
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          closeSettings();
        }
      };
      document.addEventListener('keydown', settingsKeyHandler, true);
    }
  }

  function closeSettings() {
    if (settingsEl) settingsEl.style.display = 'none';
    if (settingsKeyHandler) {
      document.removeEventListener('keydown', settingsKeyHandler, true);
      settingsKeyHandler = null;
    }
  }

  function setPanelStyle(v) {
    v = Number(v) === 2 ? 2 : 1;
    if (v === panelStyle) { closeSettings(); return; }
    panelStyle = v;
    try { localStorage.setItem(LS_STYLE, String(panelStyle)); } catch (e) { /* ignore */ }
    var root = document.documentElement;
    if (panelStyle === 2) {
      // 切到样式 2：撤掉样式 1 的三栏缩窄，恢复 B 站原始左栏
      if (root.classList.contains('bw-layout')) root.classList.remove('bw-layout');
      clearNarrowColumns();
    } else {
      root.style.removeProperty('--bw-s2-mt');
    }
    // 手动切换后立即按新样式布局，不做刷新初期的隐藏等待
    layoutShownOnce = true;
    syncCollapseUI();
    syncSettingsUI();
    closeSettings();
    updateLayout();
    // 布局稳定后再补算一次（B 站异步内容可能在切换瞬间刚完成回流）
    setTimeout(scheduleLayout, 120);
    setTimeout(scheduleLayout, 400);
  }

  function readVideoRect() {
    var w = document.querySelector('#playerWrap') || document.querySelector('#bilibili-player') || document.querySelector('.left-container');
    if (!w) return null;
    var r = w.getBoundingClientRect();
    return { left: r.left, right: r.right, top: r.top, height: r.height, width: r.width };
  }

  function clearNarrowColumns() {
    Array.prototype.forEach.call(document.querySelectorAll('.bw-col-narrow'), function (el) {
      el.classList.remove('bw-col-narrow');
    });
  }

  // 原生评论区头部（「评论 xxx 最热 最新」那行）的底边。
  // 面板底边与它对齐：正好填满视频下方（弹幕栏/标签/广告/评论头部）到原生评论输入框上方的空白列，
  // 又不会盖住原生评论输入框和下方评论列表。
  // 注意：这些节点都在 bili-comments 及内部 bili-comments-header-renderer 的 Shadow DOM 里。
  function getNativeCommentHeaderBottom() {
    var bc = document.querySelector('bili-comments');
    if (!bc || !bc.shadowRoot) return null;
    var roots = [bc.shadowRoot];
    var hr = null;
    try { hr = bc.shadowRoot.querySelector('bili-comments-header-renderer'); } catch (e) { /* ignore */ }
    if (hr && hr.shadowRoot) roots.push(hr.shadowRoot);
    for (var i = roots.length - 1; i >= 0; i--) {
      var nav = null, box = null;
      try {
        nav = roots[i].querySelector('#navbar');
        box = roots[i].querySelector('#commentbox') || roots[i].querySelector('#disabled-commentbox');
      } catch (e) { /* ignore */ }
      if (nav) {
        var rn = nav.getBoundingClientRect();
        if (rn.height > 8 && rn.width > 100) return rn.bottom;
      }
      if (box) {
        var rb = box.getBoundingClientRect();
        if (rb.height > 16 && rb.width > 100) return rb.top - 20;
      }
    }
    // 原生评论组件还没懒加载（Shadow DOM 里只有骨架屏）时：#navbar 必然贴在 bili-comments 顶边、高 28px，
    // 用宿主顶边 + 28 预估，实测加载前后 #navbar 底边与预估值一致，避免初始只按视频高度、必须滚一下才拉高。
    // bili-comments 刚挂载的瞬间（骨架屏还没撑开）顶边就已就位，允许高度为 0；
    // 还没挂载时只能拿 #commentapp，此时它后面还会插入标签/资源块、位置会变，必须等到它有实际高度（渲染完成）才可信。
    if (bc) {
      var rh = bc.getBoundingClientRect();
      if (rh.width > 100 && rh.top > 0) return rh.top + 28;
    }
    var ca = document.querySelector('#commentapp');
    if (ca) {
      var ra = ca.getBoundingClientRect();
      if (ra.width > 100 && ra.height > 20 && ra.top > 0) return ra.top + 28;
    }
    return null;
  }

  // 视频页主容器：里面是 .left-container（视频+信息+原生评论）和 .right-container（UP主/弹幕列表/合集/推荐）
  function getContainerEl() {
    var list = document.querySelectorAll('#mirror-vdcon, .video-container-v1');
    for (var i = 0; i < list.length; i++) {
      var c = list[i];
      if (c.querySelector('.left-container') && c.querySelector('.right-container')) return c;
    }
    return null;
  }

  function isVideoPage() {
    return !!parseVideoId();
  }

  function unmount() {
    closeLightbox();
    closeSettings();
    var rootEl = document.documentElement;
    rootEl.classList.remove('bw-layout');
    rootEl.classList.remove('bw-mounted');
    rootEl.classList.remove('bw-style1');
    rootEl.classList.remove('bw-style2');
    rootEl.style.removeProperty('--bw-s2-mt');
    Array.prototype.forEach.call(document.querySelectorAll('.bw-col-narrow'), function (el) {
      el.classList.remove('bw-col-narrow');
    });
    if (panel && panel.parentNode) panel.parentNode.removeChild(panel);
    if (state.aid || state.loadedOnce || state.loading) {
      state.aid = null;
      state.vid = null;
      resetContent();
    }
  }

  function ensureMounted() {
    if (!isVideoPage()) { unmount(); return; }
    injectStyle();
    if (!document.documentElement.classList.contains('bw-mounted')) {
      document.documentElement.classList.add('bw-mounted');
      layoutStartAt = Date.now();
      layoutShownOnce = false;
      anchorLastH = null;
      anchorStableAt = 0;
      anchorFirstAt = 0;
    }
    if (!panel) buildPanel();
    if (!panel.isConnected) {
      document.body.appendChild(panel);
      layoutStartAt = Date.now();
      layoutShownOnce = false;
      anchorLastH = null;
      anchorStableAt = 0;
      anchorFirstAt = 0;
    }
  }

  // 左栏里除「包含原生评论区 #commentapp 的那块」以外，其余直接子块都打上 .bw-col-narrow
  // （2、允许单独让视频/标题栏变窄，而评论区保持原宽）。
  function markNarrowColumns() {
    var lc = document.querySelector('.left-container');
    if (!lc) return;
    var ca = document.getElementById('commentapp') || document.querySelector('#comment');
    var kids = lc.children;
    for (var i = 0; i < kids.length; i++) {
      var k = kids[i];
      var hasComment = !!(ca && (k === ca || k.contains(ca)));
      var hasPlayer = !!(k.querySelector && k.querySelector('#playerWrap, #bilibili-player'));
      // 若评论区与播放器包在同一个块里（少见的旧版结构），只能整块变窄，否则无法对齐
      var narrow = !hasComment || hasPlayer;
      if (narrow) {
        if (!k.classList.contains('bw-col-narrow')) k.classList.add('bw-col-narrow');
      } else if (k.classList.contains('bw-col-narrow')) {
        k.classList.remove('bw-col-narrow');
      }
    }
  }

  // 顶部导航条（fixed/sticky）底边位置：面板是 absolute 跟着页面滚的，滑到导航下方时要裁掉被盖住的部分。
  // 必须遍历所有候选元素（querySelector 只取文档序第一个，常拿到 static 的外层 .bili-header，漏掉真正 fixed 的导航栏）。
  function getFixedHeaderBottom() {
    var sels = ['#biliMainHeader', '.bili-header', '.bili-header__menu', '.fixed-header', '.bili-header__bar', '.header-bar', 'header'];
    var max = 0;
    var seen = [];
    for (var s = 0; s < sels.length; s++) {
      var list;
      try { list = document.querySelectorAll(sels[s]); } catch (e) { continue; }
      for (var i = 0; i < list.length; i++) {
        var el = list[i];
        if (seen.indexOf(el) >= 0) continue;
        seen.push(el);
        var cs = null;
        try { cs = getComputedStyle(el); } catch (e) { continue; }
        if (!cs || (cs.position !== 'fixed' && cs.position !== 'sticky')) continue;
        if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) continue;
        var r = el.getBoundingClientRect();
        // 只认当前贴在视口顶部、有实际高度的导航条（滚出屏幕的 sticky 元素 bottom<=0 不算）
        if (r.height > 8 && r.bottom > 0 && r.top <= 4 && r.bottom < 240) {
          if (r.bottom > max) max = r.bottom;
        }
      }
    }
    return Math.ceil(max);
  }

  // 滚到顶部导航条下面时，裁掉被导航条盖住的部分（避免面板 z-index 反过来压住导航条）。
  // 仅在顶部导航条确实是 fixed/sticky 且贴顶时才裁剪；没有固定顶栏时完全不裁。
  function applyHeaderClip(videoTop, panelH) {
    var hb = getFixedHeaderBottom();
    if (hb <= 0) {
      if (panel.style.clipPath) panel.style.clipPath = '';
      return;
    }
    var overlap = Math.round(hb - videoTop);
    if (overlap <= 0) {
      if (panel.style.clipPath) panel.style.clipPath = '';
    } else if (overlap >= panelH) {
      panel.style.clipPath = 'inset(100% 0 0 0)';
    } else {
      panel.style.clipPath = 'inset(' + overlap + 'px 0 0 0)';
    }
  }

  // 样式 2 布局：面板插在右栏「弹幕列表」模块下方、「合集列表 / 推荐视频」(.rcmd-tab) 上方。
  // 用 html 上的 CSS 变量 --bw-s2-mt 给 .rcmd-tab 加 margin-top 把下方内容整体挤下去（不往 Vue 节点里插 DOM），
  // 面板仍挂在 body 上、按右栏矩形绝对定位跟随页面滚动；收起 / 展开只改变高度和预留间距。
  function updateStyle2Layout(vw, vh, rc) {
    var root = document.documentElement;
    if (root.classList.contains('bw-layout')) root.classList.remove('bw-layout');
    clearNarrowColumns();
    var inner = rc.querySelector('.right-container-inner') || rc;
    var anchorEl = inner.querySelector('.video-pod-above-modules') || inner.querySelector('.up-panel-container') || inner.querySelector('.up-info-container');
    var rcmd = inner.querySelector('.rcmd-tab') || rc.querySelector('.rcmd-tab');
    if (!anchorEl || !rcmd) {
      if (root.style.getPropertyValue('--bw-s2-mt')) root.style.setProperty('--bw-s2-mt', '0px');
      if (panel.style.display !== 'none') panel.style.display = 'none';
      return;
    }
    var rr = rc.getBoundingClientRect();
    var ar = anchorEl.getBoundingClientRect();
    if (rr.width < 200 || ar.height <= 0) {
      if (root.style.getPropertyValue('--bw-s2-mt')) root.style.setProperty('--bw-s2-mt', '0px');
      if (panel.style.display !== 'none') panel.style.display = 'none';
      return;
    }
    // 展开高度：优先跟当前展开着的原生弹幕列表同高（用户展开了弹幕列表时）；
    // 弹幕列表收起时按 B 站展开态高度规律（实测 vh=1100 时 836px = 视口高 - 264px）。
    var expH = Math.max(280, Math.round(vh - S2_MAX_OFFSET));
    var dmBox = null;
    try { dmBox = anchorEl.querySelector('#danmukuBox'); } catch (e) { /* ignore */ }
    if (dmBox) {
      var dh = dmBox.getBoundingClientRect().height;
      if (dh > 120 && dh < 1200) expH = Math.round(dh);
    }
    var H = collapsed ? S2_HEADER_H : expH;
    root.style.setProperty('--bw-s2-mt', (H + S2_GAP) + 'px');

    if (panel.style.display === 'none') panel.style.display = '';
    var sx = window.scrollX || document.documentElement.scrollLeft || 0;
    var sy = window.scrollY || document.documentElement.scrollTop || 0;
    panel.style.position = 'absolute';
    panel.style.left = Math.round(rr.left + sx) + 'px';
    panel.style.top = Math.round(ar.bottom + sy) + 'px';
    panel.style.width = Math.round(rr.width) + 'px';
    panel.style.height = Math.round(H) + 'px';
    panel.style.right = 'auto';
    panel.style.bottom = 'auto';
    layoutShownOnce = true;
    applyHeaderClip(ar.bottom, H);
  }

  function updateLayout() {
    if (!panel || !panel.isConnected) return;
    var vw = window.innerWidth || document.documentElement.clientWidth;
    var vh = window.innerHeight || document.documentElement.clientHeight;
    var root = document.documentElement;
    var style2 = panelStyle === 2;
    if (root.classList.contains('bw-style2') !== style2) {
      root.classList.toggle('bw-style2', style2);
      root.classList.toggle('bw-style1', !style2);
    }
    var rc = document.querySelector('.right-container');
    if (style2) {
      if (!rc) {
        root.style.setProperty('--bw-s2-mt', '0px');
        panel.style.display = 'none';
        return;
      }
      updateStyle2Layout(vw, vh, rc);
      return;
    }
    if (root.style.getPropertyValue('--bw-s2-mt')) root.style.removeProperty('--bw-s2-mt');

    var cont = getContainerEl();

    if (!cont || !rc) {
      root.classList.remove('bw-layout');
      clearNarrowColumns();
      panel.style.display = 'none';
      return;
    }

    // 收起态：横向折叠 —— 撤掉三栏样式，视频/原生评论区/右栏全部回到 B 站原始宽度和位置；
    // 面板缩成一枚贴在视频右缘缝隙里的细竖条（点它即可再展开）。
    if (collapsed) {
      if (root.classList.contains('bw-layout')) root.classList.remove('bw-layout');
      clearNarrowColumns();
      var refC = rc.getBoundingClientRect();
      var vrC = readVideoRect();
      if (!refC || refC.width < 240 || !vrC || vrC.width < 100 || vrC.height < 60) {
        panel.style.display = 'none';
        return;
      }
      if (panel.style.display === 'none') panel.style.display = '';
      var TAB_W = 30;
      var gap = refC.left - vrC.right;
      // 优先居中放在视频与右栏的缝隙里；缝隙不够就贴着右栏左缘 / 视频右缘
      var tabLeft = gap >= TAB_W + 4 ? vrC.right + Math.round((gap - TAB_W) / 2) : refC.left - TAB_W;
      if (tabLeft < vrC.right - 4) tabLeft = vrC.right - 4;
      var sxC = window.scrollX || document.documentElement.scrollLeft || 0;
      var syC = window.scrollY || document.documentElement.scrollTop || 0;
      panel.style.position = 'absolute';
      panel.style.left = Math.round(tabLeft + sxC) + 'px';
      panel.style.top = Math.round(vrC.top + syC) + 'px';
      panel.style.width = TAB_W + 'px';
      panel.style.height = 'auto';
      panel.style.right = 'auto';
      panel.style.bottom = 'auto';
      applyHeaderClip(vrC.top, panel.offsetHeight || 88);
      return;
    }

    // 展开态：够宽才启用三栏布局；窄屏退回「浮在右栏上」模式，不挤视频、也不挤评论区
    var wantCol = vw >= COLUMN_MIN_VW;
    if (wantCol) {
      markNarrowColumns();
      if (!root.classList.contains('bw-layout')) root.classList.add('bw-layout');
    } else {
      if (root.classList.contains('bw-layout')) root.classList.remove('bw-layout');
      clearNarrowColumns();
    }

    // 关键：必须等 bw-layout 开关生效后再量 right / video 矩形，
    // 否则量到的是「未缩窄布局」的旧坐标（ref.left 偏小 380 → 误判放不下 → 永远退回覆盖右栏）。
    var ref = rc.getBoundingClientRect();
    var vr = readVideoRect();
    if (!ref || ref.width < 240 || !vr || vr.width < 100 || vr.height < 60) {
      if (root.classList.contains('bw-layout')) root.classList.remove('bw-layout');
      clearNarrowColumns();
      panel.style.display = 'none';
      return;
    }

    var colMode = false;
    if (wantCol) {
      // 缩窄后视频右缘 + 间距 之后要留得出至少 240px 的评论列
      var avail = ref.left - (vr.right + MODE_GAP);
      if (avail >= 240) colMode = true;
    }
    if (!colMode && root.classList.contains('bw-layout')) {
      // 宽度够但空间被其它东西挤没了：退回浮在右栏上的模式，重新量一次未缩窄的布局
      root.classList.remove('bw-layout');
      clearNarrowColumns();
      ref = rc.getBoundingClientRect();
      vr = readVideoRect();
      if (!ref || ref.width < 240 || !vr || vr.width < 100 || vr.height < 60) { panel.style.display = 'none'; return; }
    }

    var left, width;
    if (colMode) {
      left = vr.right + MODE_GAP;
      width = Math.max(240, Math.min(MID_COL_W, ref.left - MODE_GAP - left));
    } else {
      // 窄屏：盖在右栏原来位置上，跟随视频顶部，滚下去同样跟着消失
      left = ref.left;
      width = ref.width;
    }
    var sx = window.scrollX || document.documentElement.scrollLeft || 0;
    var sy = window.scrollY || document.documentElement.scrollTop || 0;
    // 面板高度：三栏模式下底边对齐原生评论区头部（「评论 xxx 最热 最新」行）底边，
    // 把视频下方到原生评论输入框上方这段空白列填满。
    var hgt = Math.max(160, Math.round(vr.height));
    if (colMode) {
      var nativeHeaderBottom = getNativeCommentHeaderBottom();
      var fullH = nativeHeaderBottom != null ? Math.round(nativeHeaderBottom - vr.top) : null;
      var validH = fullH != null && fullH >= hgt && fullH < 2600;
      if (!layoutShownOnce) {
        // 刷新初期 B 站还在异步渲染左栏：评论区宿主挂载时，上方的标签/资源块可能还没插入，宿主顶边会再跳一次。
        // 这段时间先隐藏面板，等算出来的高度连续 600ms 不变（布局稳定）再一次性以正确高度出现，
        // 避免「先短一截、过一会再被拉长」的跳动；首个有效高度后最多等 2.5 秒、或 4 秒还没锚点，
        // 就按当前值/视频高度显示，避免网络慢时面板一直不出现。
        var nowT = Date.now();
        if (validH) {
          if (!anchorFirstAt) anchorFirstAt = nowT;
          if (fullH !== anchorLastH) { anchorLastH = fullH; anchorStableAt = nowT; }
          if (nowT - anchorStableAt < 600 && nowT - anchorFirstAt < 2500) {
            if (panel.style.display !== 'none') panel.style.display = 'none';
            setTimeout(scheduleLayout, 320);
            return;
          }
        } else if (nowT - layoutStartAt < 4000) {
          if (panel.style.display !== 'none') panel.style.display = 'none';
          setTimeout(scheduleLayout, 320);
          return;
        }
      }
      if (validH) hgt = fullH;
    }
    layoutShownOnce = true;
    if (panel.style.display === 'none') panel.style.display = '';

    panel.style.position = 'absolute';
    panel.style.left = Math.round(left + sx) + 'px';
    panel.style.top = Math.round(vr.top + sy) + 'px';
    panel.style.width = Math.round(width) + 'px';
    panel.style.height = hgt + 'px';
    panel.style.right = 'auto';
    panel.style.bottom = 'auto';

    applyHeaderClip(vr.top, panel.offsetHeight || hgt);
  }

  /* ============================================================
   * 内容渲染
   * ============================================================ */
  function resetContent() {
    state.token++;
    state.offset = '';
    state.isEnd = false;
    state.loading = false;
    state.loadedOnce = false;
    state.errored = false;
    state.allCount = 0;
    state.ownerMid = null;
    state.seen = new Set();
    subs = new Map();
    if (listEl) listEl.textContent = '';
    if (footEl) footEl.textContent = '';
    if (countEl) countEl.textContent = '';
    hideNotice();
  }

  function showNotice(text) {
    if (!noticeEl) return;
    noticeEl.textContent = text;
    noticeEl.style.display = '';
  }

  function hideNotice() {
    if (!noticeEl) return;
    noticeEl.style.display = 'none';
    noticeEl.textContent = '';
  }

  function updateCount() {
    if (!countEl) return;
    countEl.textContent = state.allCount ? fmtNum(state.allCount) : '';
  }

  function renderFoot(kind, info) {
    if (!footEl) return;
    footEl.textContent = '';
    if (kind === 'loading') {
      var w = h('div');
      w.appendChild(h('span', 'bw-spinner'));
      w.appendChild(document.createTextNode('加载中…'));
      footEl.appendChild(w);
      return;
    }
    if (kind === 'error') {
      info = info || {};
      var tip = h('div', 'bw-foot-err', '加载失败' + (info.code ? '（' + info.code + '）' : '') + '：' + (info.msg || '网络异常'));
      var btn = h('button', 'bw-btn', '重试');
      btn.type = 'button';
      btn.addEventListener('click', function () {
        if (state.loading) return;
        if (state.loadedOnce) loadMore(true); else loadFirstPage();
      });
      footEl.appendChild(tip);
      footEl.appendChild(btn);
      return;
    }
    if (kind === 'more') {
      var more = h('button', 'bw-btn', '加载更多评论');
      more.type = 'button';
      more.addEventListener('click', function () { loadMore(false); });
      footEl.appendChild(more);
      return;
    }
    footEl.appendChild(h('div', 'bw-foot-end', '— 没有更多评论了 —'));
  }

  /* ============================================================
   * 页内图片灯箱（像原生评论区一样当前页弹大图，不跳新标签页）
   * ============================================================ */
  var lightboxEl = null;
  var lbImgEl = null;
  var lbPrevEl = null;
  var lbNextEl = null;
  var lbCountEl = null;
  var lbList = [];
  var lbIndex = 0;
  var lbKeyHandler = null;

  function buildLightbox() {
    lightboxEl = h('div', 'bw-lb');
    lightboxEl.id = 'bw-lightbox';

    lbImgEl = h('img', 'bw-lb-img');
    lbImgEl.alt = '';
    lbImgEl.referrerPolicy = 'no-referrer';
    lightboxEl.appendChild(lbImgEl);

    var closeBtn = h('button', 'bw-lb-close', '×');
    closeBtn.type = 'button';
    closeBtn.title = '关闭 (Esc)';
    closeBtn.addEventListener('click', closeLightbox);
    lightboxEl.appendChild(closeBtn);

    lbPrevEl = h('button', 'bw-lb-nav bw-lb-prev', '‹');
    lbPrevEl.type = 'button';
    lbPrevEl.title = '上一张';
    lbPrevEl.addEventListener('click', function () { lbStep(-1); });
    lightboxEl.appendChild(lbPrevEl);

    lbNextEl = h('button', 'bw-lb-nav bw-lb-next', '›');
    lbNextEl.type = 'button';
    lbNextEl.title = '下一张';
    lbNextEl.addEventListener('click', function () { lbStep(1); });
    lightboxEl.appendChild(lbNextEl);

    lbCountEl = h('div', 'bw-lb-count', '');
    lightboxEl.appendChild(lbCountEl);

    // 点图片外的黑色区域关闭
    lightboxEl.addEventListener('click', function (e) {
      if (e.target === lightboxEl) closeLightbox();
    });
    // 灯箱打开时滚轮不要带动页面滚动
    lightboxEl.addEventListener('wheel', function (e) { e.preventDefault(); }, { passive: false });
    document.body.appendChild(lightboxEl);
  }

  function lbRender() {
    if (!lightboxEl) return;
    lbImgEl.src = lbList[lbIndex] || '';
    var many = lbList.length > 1;
    lbPrevEl.style.display = many ? '' : 'none';
    lbNextEl.style.display = many ? '' : 'none';
    lbCountEl.textContent = many ? (lbIndex + 1) + ' / ' + lbList.length : '';
    lbCountEl.style.display = many ? '' : 'none';
  }

  function lbStep(delta) {
    if (lbList.length < 2) return;
    lbIndex = (lbIndex + delta + lbList.length) % lbList.length;
    lbRender();
  }

  function openLightbox(list, index) {
    if (!Array.isArray(list) || !list.length) return;
    lbList = list.slice();
    lbIndex = Math.max(0, Math.min(list.length - 1, index || 0));
    if (!lightboxEl) buildLightbox();
    if (!lightboxEl.isConnected) document.body.appendChild(lightboxEl);
    lbRender();
    lightboxEl.style.display = 'flex';
    if (!lbKeyHandler) {
      lbKeyHandler = function (e) {
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          closeLightbox();
        } else if (e.key === 'ArrowLeft' && lbList.length > 1) {
          e.preventDefault();
          e.stopPropagation();
          lbStep(-1);
        } else if (e.key === 'ArrowRight' && lbList.length > 1) {
          e.preventDefault();
          e.stopPropagation();
          lbStep(1);
        }
      };
      document.addEventListener('keydown', lbKeyHandler, true);
    }
  }

  function closeLightbox() {
    if (lightboxEl) lightboxEl.style.display = 'none';
    if (lbKeyHandler) {
      document.removeEventListener('keydown', lbKeyHandler, true);
      lbKeyHandler = null;
    }
  }

  function appendReplies(arr, opts) {
    if (!Array.isArray(arr) || !arr.length) return;
    opts = opts || {};
    arr.forEach(function (r) {
      if (!r || r.rpid == null) return;
      var key = String(r.rpid);
      if (state.seen.has(key)) return;
      state.seen.add(key);
      var el = buildItem(r, opts);
      listEl.appendChild(el);
    });
  }

  function buildItem(r, opts) {
    opts = opts || {};
    var item = h('div', 'bw-item');
    item.dataset.rpid = String(r.rpid);

    var av = h('img', 'bw-avatar');
    av.loading = 'lazy';
    av.referrerPolicy = 'no-referrer';
    av.alt = '';
    av.src = (r.member && r.member.avatar) || '';
    av.addEventListener('error', function () { av.style.visibility = 'hidden'; });
    item.appendChild(av);

    var main = h('div', 'bw-main');

    // 用户名行
    var userRow = h('div', 'bw-user');
    var isVip = !!(r.member && r.member.vip && r.member.vip.vipType);
    userRow.appendChild(h('span', 'bw-uname' + (isVip ? ' bw-vip' : ''), (r.member && r.member.uname) || '匿名用户'));
    if (opts.pin) userRow.appendChild(h('span', 'bw-badge bw-pin', opts.pin));
    if (state.ownerMid && String(r.mid) === state.ownerMid) userRow.appendChild(h('span', 'bw-badge bw-up', 'UP'));
    var lv = r.member && r.member.level_info && r.member.level_info.current_level;
    if (lv) userRow.appendChild(h('span', 'bw-badge bw-lv', 'LV' + lv));
    main.appendChild(userRow);

    // 正文
    var msgEl = h('div', 'bw-msg');
    msgEl.innerHTML = renderText((r.content && r.content.message) || '');
    main.appendChild(msgEl);

    // 图片
    var pics = r.content && r.content.pictures;
    if (Array.isArray(pics) && pics.length) {
      var wrap = h('div', 'bw-pics');
      pics.forEach(function (p) {
        if (!p || !p.img_src) return;
        var im = h('img', 'bw-pic');
        im.loading = 'lazy';
        im.referrerPolicy = 'no-referrer';
        im.alt = '';
        im.src = p.img_src;
        im.addEventListener('click', function (e) {
          e.stopPropagation();
          var urls = [];
          pics.forEach(function (x) { if (x && x.img_src) urls.push(x.img_src); });
          openLightbox(urls, urls.indexOf(p.img_src));
        });
        wrap.appendChild(im);
      });
      main.appendChild(wrap);
    }

    // 点赞数 / 时间
    var meta = h('div', 'bw-meta');
    if (r.like) {
      var like = h('span', 'bw-like');
      like.innerHTML = ICON_LIKE;
      like.appendChild(document.createTextNode(fmtNum(r.like)));
      meta.appendChild(like);
    }
    meta.appendChild(h('span', '', fmtTime(r.ctime)));
    main.appendChild(meta);

    // 楼中楼
    var rcount = Number(r.rcount) || 0;
    var previews = Array.isArray(r.replies) ? r.replies : [];
    if (rcount > 0 || previews.length) {
      var st = {
        seen: new Set(),
        pn: 0,
        total: Math.max(rcount, previews.length),
        loading: false,
        isEnd: false,
        previewCount: previews.length,
        listEl: null,
        btn: null
      };
      var box = h('div', 'bw-subs');
      var subList = h('div', 'bw-sub-list');
      box.appendChild(subList);
      var moreBtn = h('button', 'bw-sub-more');
      moreBtn.type = 'button';
      box.appendChild(moreBtn);
      st.listEl = subList;
      st.btn = moreBtn;
      subs.set(String(r.rpid), st);

      previews.forEach(function (s) { appendSub(st, s); });
      updateSubBtn(st);

      moreBtn.addEventListener('click', function () { loadSubs(st, r.rpid); });
      main.appendChild(box);
    }

    item.appendChild(main);
    return item;
  }

  function appendSub(st, s) {
    if (!s || s.rpid == null) return false;
    var key = String(s.rpid);
    if (st.seen.has(key)) return false;
    st.seen.add(key);

    var row = h('div', 'bw-sub');
    var av = h('img', 'bw-sub-avatar');
    av.loading = 'lazy';
    av.referrerPolicy = 'no-referrer';
    av.alt = '';
    av.src = (s.member && s.member.avatar) || '';
    av.addEventListener('error', function () { av.style.visibility = 'hidden'; });
    row.appendChild(av);

    var main = h('div', 'bw-sub-main');
    var isVip = !!(s.member && s.member.vip && s.member.vip.vipType);
    main.appendChild(h('span', 'bw-sub-name' + (isVip ? ' bw-vip' : ''), ((s.member && s.member.uname) || '匿名') + '：'));

    var text = h('span', 'bw-sub-text');
    text.innerHTML = renderText((s.content && s.content.message) || '');
    main.appendChild(text);

    if (state.ownerMid && String(s.mid) === state.ownerMid) {
      main.appendChild(h('span', 'bw-badge bw-up', 'UP'));
    }
    var metaText = (s.like ? fmtNum(s.like) + ' 赞 · ' : '') + fmtTime(s.ctime);
    if (metaText) main.appendChild(h('span', 'bw-sub-meta', metaText));

    row.appendChild(main);
    st.listEl.appendChild(row);
    return true;
  }

  function updateSubBtn(st) {
    var remain = st.total - st.seen.size;
    if (st.isEnd || remain <= 0) {
      st.btn.style.display = 'none';
      return;
    }
    st.btn.style.display = '';
    st.btn.disabled = false;
    if (st.pn === 0 && st.previewCount > 0) {
      st.btn.textContent = '展开 ' + remain + ' 条回复';
    } else if (st.pn === 0) {
      st.btn.textContent = '查看 ' + remain + ' 条回复';
    } else {
      st.btn.textContent = '加载更多回复（剩 ' + remain + ' 条）';
    }
  }

  function loadSubs(st, rpid) {
    if (st.loading || st.isEnd) return;
    var token = state.token;
    st.loading = true;
    st.btn.disabled = true;
    st.btn.textContent = '加载中…';
    apiReplies(rpid, st.pn + 1, PAGE_SIZE).then(function (j) {
      if (token !== state.token) return;
      if (!j || j.code !== 0) {
        st.loading = false;
        st.btn.disabled = false;
        st.btn.textContent = '加载失败，点击重试';
        return;
      }
      var arr = (j.data && j.data.replies) || [];
      arr.forEach(function (s) { appendSub(st, s); });
      st.pn += 1;
      var total = j.data && j.data.page && typeof j.data.page.count === 'number' ? j.data.page.count : st.total;
      st.total = Math.max(Number(total) || 0, st.seen.size);
      if (arr.length < PAGE_SIZE) st.isEnd = true;
      st.loading = false;
      updateSubBtn(st);
    }).catch(function () {
      if (token !== state.token) return;
      st.loading = false;
      st.btn.disabled = false;
      st.btn.textContent = '加载失败，点击重试';
    });
  }

  /* ============================================================
   * 主评论加载
   * ============================================================ */
  function maybeGuestNotice() {
    if (!state.allCount) return;
    if (state.allCount > state.seen.size + 5 && state.seen.size <= 5) {
      showNotice('当前只返回了 ' + state.seen.size + ' 条评论：未登录时 B 站接口只下发少量评论，登录 B 站账号后刷新页面即可看到完整评论。');
    }
  }

  function finishFirstPage(data) {
    if (state.isEnd) {
      renderFoot('end');
      maybeGuestNotice();
      return;
    }
    renderFoot('more');
  }

  function loadFirstPage() {
    if (!state.aid) return Promise.resolve();
    var token = state.token;
    state.loading = true;
    state.errored = false;
    renderFoot('loading');
    return apiMain(state.mode, '').then(function (j) {
      if (token !== state.token) return;
      if (!j || j.code !== 0) {
        state.errored = true;
        renderFoot('error', { code: j && j.code, msg: (j && j.message) || '接口返回异常' });
        return;
      }
      var d = j.data || {};
      state.ownerMid = d.upper && d.upper.mid != null ? String(d.upper.mid) : null;
      state.allCount = Number(d.cursor && d.cursor.all_count) || 0;
      updateCount();

      if (d.top && d.top.upper) appendReplies([d.top.upper], { pin: 'UP主置顶' });
      if (Array.isArray(d.top_replies) && d.top_replies.length) appendReplies(d.top_replies, { pin: '置顶' });
      appendReplies(Array.isArray(d.replies) ? d.replies : []);

      state.loadedOnce = true;
      var cur = d.cursor || {};
      var off = (cur.pagination_reply && cur.pagination_reply.next_offset) || '';
      state.offset = off;
      state.isEnd = !!cur.is_end || !off;

      if (!state.seen.size) {
        listEl.appendChild(h('div', 'bw-empty', '这片评论区还很安静～'));
      }
      finishFirstPage(d);
    }).catch(function (e) {
      if (token !== state.token) return;
      state.errored = true;
      renderFoot('error', { msg: (e && e.message) || '网络异常' });
    }).then(function () {
      if (token === state.token) state.loading = false;
    });
  }

  // force=true 表示用户点击“重试”；滚动自动加载时不允许在出错状态反复请求
  function loadMore(force) {
    if (!state.aid || state.loading || state.isEnd || !state.loadedOnce) return;
    if (state.errored && !force) return;
    var token = state.token;
    state.loading = true;
    state.errored = false;
    renderFoot('loading');
    apiMain(state.mode, state.offset).then(function (j) {
      if (token !== state.token) return;
      if (!j || j.code !== 0) {
        state.errored = true;
        renderFoot('error', { code: j && j.code, msg: (j && j.message) || '接口返回异常' });
        return;
      }
      var d = j.data || {};
      var before = state.seen.size;
      appendReplies(Array.isArray(d.replies) ? d.replies : []);
      var cur = d.cursor || {};
      var off = (cur.pagination_reply && cur.pagination_reply.next_offset) || '';
      var noMore = !!cur.is_end || !off || off === state.offset || state.seen.size === before;
      state.isEnd = noMore;
      if (off) state.offset = off;
      if (state.isEnd) {
        renderFoot('end');
        maybeGuestNotice();
      } else {
        renderFoot('more');
      }
    }).catch(function (e) {
      if (token !== state.token) return;
      state.errored = true;
      renderFoot('error', { msg: (e && e.message) || '网络异常' });
    }).then(function () {
      if (token === state.token) state.loading = false;
    });
  }

  /* ============================================================
   * 路由（B 站是 SPA，切视频不刷新页面）
   * ============================================================ */
  function routeKey() {
    var id = parseVideoId();
    if (!id) return 'other:' + location.pathname;
    var p = '1';
    try { p = new URLSearchParams(location.search).get('p') || '1'; } catch (e) { /* ignore */ }
    return id + ':' + p;
  }

  var lastRoute = '';
  var lastHref = '';

  function onRouteChange() {
    resetContent();
    layoutStartAt = Date.now();
    layoutShownOnce = false;
    anchorLastH = null;
    anchorStableAt = 0;
    anchorFirstAt = 0;
    if (!isVideoPage()) return;
    var token = state.token;
    renderFoot('loading');
    resolveVideo().then(function (v) {
      if (token !== state.token) return;
      if (!v) {
        renderFoot('error', { msg: '未能解析视频 ID' });
        return;
      }
      state.vid = v;
      state.aid = v.aid;
      loadFirstPage();
    });
  }

  /* ============================================================
   * 主循环
   * ============================================================ */
  var layoutPending = false;
  var layoutStartAt = 0; // 本轮页面/视频首次挂载时间：用于刷新初期「锚点未就绪先隐藏面板」的宽限期与 DOM 变更快速重算
  var layoutShownOnce = false; // 本轮挂载后是否已按最终高度显示过（显示前做高度稳定检测，显示后高度变化立即生效）
  var anchorLastH = null;
  var anchorStableAt = 0;
  var anchorFirstAt = 0;
  function scheduleLayout() {
    if (layoutPending) return;
    layoutPending = true;
    requestAnimationFrame(function () {
      layoutPending = false;
      updateLayout();
    });
  }

  // B 站官方的深色模式并没有固定挂在 html 属性上（现网是通过切换 __css-map__ 的 light/dark 样式表 + theme_style Cookie），
  // 所以这里把几种可能的标记都查一遍，统一折算成面板上的 .bw-dark。
  function isBiliDark() {
    var de = document.documentElement;
    if (de.getAttribute('theme') === 'dark' || de.getAttribute('data-theme') === 'dark') return true;
    if (de.classList.contains('dark') || de.classList.contains('theme-dark')) return true;
    if (document.body && (document.body.classList.contains('dark') || document.body.classList.contains('theme-dark'))) return true;
    try {
      if (/(?:^|;\s*)theme_style=dark/.test(document.cookie)) return true;
    } catch (e) { /* ignore */ }
    var link = document.getElementById('__css-map__');
    if (link && /\/dark[^/]*\.css/i.test(link.href || '')) return true;
    return false;
  }

  function syncDark() {
    if (!panel) return;
    var dark = isBiliDark();
    if (panel.classList.contains('bw-dark') !== dark) panel.classList.toggle('bw-dark', dark);
    if (settingsEl) {
      var card = settingsEl.querySelector('.bw-set-card');
      if (card && card.classList.contains('bw-dark') !== dark) card.classList.toggle('bw-dark', dark);
    }
  }

  function tick() {
    ensureMounted();
    syncDark();
    updateLayout();
    if (location.href !== lastHref) {
      lastHref = location.href;
      var rk = routeKey();
      if (rk !== lastRoute) {
        lastRoute = rk;
        onRouteChange();
      }
    }
  }

  function boot() {
    injectStyle();
    window.addEventListener('scroll', scheduleLayout, { passive: true });
    window.addEventListener('resize', scheduleLayout);
    // 捕获阶段监听页面内滚动容器，但面板自身滚动无需重算布局
    document.addEventListener('scroll', function (e) {
      if (e.target === bodyEl) return;
      scheduleLayout();
    }, true);
    // 首次进入
    lastHref = location.href;
    lastRoute = routeKey();
    ensureMounted();
    syncDark();
    updateLayout();
    onRouteChange();
    // 刷新初期（前 5 秒）监听 B 站异步渲染左栏/评论区的 DOM 变化，评论区宿主一挂载就立即重算布局，
    // 不用等 500ms 的 tick 轮询；超过 5 秒不再触发，避免视频页其他 DOM 变化导致无谓重排。
    try {
      var mo = new MutationObserver(function () {
        if (layoutStartAt && Date.now() - layoutStartAt < 5000) scheduleLayout();
      });
      mo.observe(document.documentElement, { childList: true, subtree: true });
    } catch (e) { /* ignore */ }
    setInterval(tick, 500);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot, { once: true });
  } else {
    boot();
  }
})();
