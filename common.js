/* S4 Sustainability Assessment — 全画面で使う共通の道具 */
(function () {
  var CFG = window.S4_CONFIG || {};
  var NO_URL = 'config.js に Apps Script の URL がまだ入っていません';

  function call(url, opt) {
    var ctrl = new AbortController();
    var t = setTimeout(function () { ctrl.abort(); }, 20000);
    return fetch(url, Object.assign({ signal: ctrl.signal }, opt || {}))
      .then(function (r) { return r.json(); })
      .finally(function () { clearTimeout(t); });
  }

  /* 読み取り（GET） */
  function get(action, params) {
    if (!CFG.gas) return Promise.reject(new Error(NO_URL));
    var qs = new URLSearchParams(Object.assign({}, params || {}, { action: action }));
    return call(CFG.gas + '?' + qs.toString());
  }

  /* 書き込み（POST）。text/plain で送ると、ブラウザの事前確認なしで届きます */
  function post(action, body) {
    if (!CFG.gas) return Promise.reject(new Error(NO_URL));
    return call(CFG.gas, {
      method: 'POST', keepalive: true,   /* 画面を閉じかけていても送り切る */
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(Object.assign({}, body || {}, { action: action }))
    });
  }

  /* 端末に覚えさせる（使えない端末でも止まらないように）。前回のアプリとは別の名前で持つ */
  var store = {
    get: function (k, d) { try { var v = localStorage.getItem('s4.' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set: function (k, v) { try { localStorage.setItem('s4.' + k, JSON.stringify(v)); } catch (e) {} },
    del: function (k) { try { localStorage.removeItem('s4.' + k); } catch (e) {} }
  };

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  window.S4 = { cfg: CFG, get: get, post: post, store: store, esc: esc };
})();
