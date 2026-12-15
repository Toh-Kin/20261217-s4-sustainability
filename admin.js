/* Kin画面（名前＋合言葉）と、運営の閲覧画面（admin.html?key=…）。
   内容は同じで、操作のボタンは Kin画面だけに出る。平均・合計・順位は出さない */
(function () {
  var esc = S4.esc, store = S4.store;
  var POLL = (S4.cfg.pollSec || 3) * 1000;
  var app = document.getElementById('app');
  var key = new URLSearchParams(location.search).get('key') || '';
  var auth = key ? { key: key } : session();
  var A = null, D = null, lang = '', timer = null, busy = false, failed = false, trAt = {}, stateAt = 0;

  /* 合言葉は、このタブを閉じるまでだけ覚える */
  function session(v) {
    try {
      if (v === null) sessionStorage.removeItem('s4.auth');
      else if (v) sessionStorage.setItem('s4.auth', JSON.stringify(v));
      return JSON.parse(sessionStorage.getItem('s4.auth') || 'null');
    } catch (e) { return v || null; }
  }
  function post(action, more) { return S4.post(action, Object.assign({}, auth, more || {})); }

  /* ---------- 言葉 ---------- */
  function say(o) {
    if (!o) return '';
    if (lang === 'both') return (o.km ? '<span class="km">' + esc(o.km) + '</span> ' : '') + '<span class="en">' + esc(o.en) + '</span>';
    return '<span' + (lang === 'km' ? ' class="km"' : '') + '>' + esc(o[lang] || o.en) + '</span>';
  }
  function L(k) { return A.labels[k] || { ja: k, en: k, km: '' }; }
  function t(k) { return say(L(k)); }
  function plain(k) { var o = L(k); return lang === 'both' ? (o.km ? o.km + '\n' : '') + o.en : o[lang] || o.en; }

  /* ---------- 入る ---------- */
  function login(msg) {
    app.innerHTML = '<form class="panel" style="max-width:420px;margin:60px auto"><h1>S4 Kin画面</h1>' +
      '<label for="n">名前</label><input id="n" autocomplete="username" value="' + esc(store.get('admin', '')) + '">' +
      '<label for="p" style="display:block;margin-top:12px">合言葉</label><input id="p" type="password" autocomplete="current-password">' +
      (msg ? '<div class="ask" role="alert">' + esc(msg) + '</div>' : '') +
      '<button class="btn wide main" style="text-align:center">入る</button></form>';
    app.querySelector('form').onsubmit = function (e) {
      e.preventDefault();
      auth = { name: document.getElementById('n').value.trim(), pass: document.getElementById('p').value };
      app.querySelector('button').disabled = true;
      start();
    };
  }

  function start() {
    S4.post('adminBoot', auth).then(function (j) {
      if (!j.ok) {
        if (j.error !== 'denied') throw new Error(j.error === 'unknown action' ? 'Apps Script が古い版のままです。手順書の7を見てください' : j.error);
        session(null);
        if (key) { app.innerHTML = '<div class="panel">This link is not valid. Please ask Kin for the new link.</div>'; return; }
        auth = null; return login('名前か合言葉がちがいます。');
      }
      A = j;
      if (!key) { session(auth); store.set('admin', auth.name); }
      lang = store.get('lang.' + A.role, A.role === 'super' ? 'ja' : 'both');
      frame(); clearInterval(timer); timer = setInterval(tick, POLL); tick();
    }).catch(function (e) {
      if (key || session()) { app.innerHTML = '<div class="panel">Connecting…<div class="muted">' + esc(e.message) + '</div></div>'; setTimeout(start, 4000); }
      else login('つながりません。もう一度押してください。（' + e.message + '）');
    });
  }

  /* ---------- 画面 ---------- */
  function frame() {
    var langs = [['ja', '日本語'], ['en', 'English'], ['km', 'ខ្មែរ'], ['both', 'ខ្មែរ + English']]
      .filter(function (l) { return A.role === 'super' || l[0] !== 'ja'; });
    app.innerHTML = '<header class="top"><div class="row"><b>' + t('admin_title') + '</b>' +
      (A.role === 'view' ? '<span class="muted">' + t('view_only_note') + '</span>' : '') +
      '<span class="langs">' + langs.map(function (l) {
        return '<button class="btn small' + (l[0] === lang ? ' main' : '') + '" data-lang="' + l[0] + '">' + l[1] + '</button>';
      }).join('') + '</span></div><div id="warn" class="strip" role="alert" hidden></div></header>' +
      '<section id="ctl" class="panel" hidden></section><div id="body"><div class="panel">' + t('loading') + '</div></div>';
    if (D) draw();
  }

  app.addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b) return;
    if (b.dataset.lang) { lang = b.dataset.lang; store.set('lang.' + A.role, lang); frame(); }
    if (b.dataset.reveal) {
      var on = b.dataset.reveal === '1';
      var rest = D.tecs.filter(function (x) { return x.active && x.status !== 'status_submitted'; }).map(function (x) { return x.id; });
      if (on && !confirm(plain('reveal_confirm') + (rest.length ? '\n\n' + plain('not_submitted') + ': ' + rest.join(', ') : ''))) return;
      return state(b, on ? { revealed: true, focus: '' } : { revealed: false });
    }
    if (b.dataset.work) {
      var late = b.dataset.work !== '2' ? [] : D.tecs.filter(function (x) { return x.active && x.status !== 'status_submitted'; }).map(function (x) { return x.id; });
      if (!confirm(plain('switch_confirm') + (late.length ? '\n\n' + plain('not_submitted') + ': ' + late.join(', ') : ''))) return;
      return state(b, { work: Number(b.dataset.work) });
    }
    if ('focus' in b.dataset) return state(b, { focus: b.dataset.focus });
    if (b.dataset.unlock) {
      if (!confirm(b.dataset.unlock + '\n\n' + plain('unlock_confirm'))) return;
      b.disabled = true;
      post('unlock', { tec: b.dataset.unlock, work: D.state.work }).then(function (j) { if (!j.ok) throw new Error(j.error); tick(true); })
        .catch(function () { b.disabled = false; failed = true; warn(); });
    }
  });

  /* 公開・投影の操作を送る。押したことが分かるよう、終わるまでボタンを止める */
  function state(b, patch) {
    app.querySelectorAll('#ctl button').forEach(function (x) { x.disabled = true; });
    post('setState', patch).then(function (j) {
      if (!j.ok) throw new Error(j.error);
      var turned = D.state.work !== j.state.work;
      stateAt = Date.now(); D.state = j.state; failed = false;
      if (turned) tick(true); else draw(true);      /* ワークが変わったら、進み具合も読み直す */
    }).catch(function () { failed = true; draw(true); });
  }

  function control() {
    var s = D.state, sup = A.role === 'super';
    var h = '<div class="ctlrow workrow"><span class="state">' + t('work' + s.work) + '</span>' +
      (sup ? '<button class="btn" data-work="' + (s.work === 2 ? 1 : 2) + '">' + t(s.work === 2 ? 'back_work1' : 'start_work2') + '</button>' : '') + '</div>' +
      '<div class="ctlrow"><span class="state">' + (s.revealed ? '● ' + t('revealed_on') : '○ ' + t('revealed_off')) + '</span>' +
      (sup ? '<button class="btn' + (s.revealed ? '' : ' main') + '" data-reveal="' + (s.revealed ? 0 : 1) + '">' + t(s.revealed ? 'unreveal' : 'reveal') + '</button>' : '') +
      '<a class="btn" href="screen.html" target="_blank" rel="noopener">' + t('open_screen') + ' ↗</a></div>';
    if (s.revealed) {
      h += '<div class="cap">' + t('focus_title') + '</div><div class="chips">' +
        [''].concat((s.work === 2 ? D.tecs : A.items).map(function (i) { return i.id; })).map(function (id) {
          return '<button class="btn small' + (s.focus === id ? ' main' : '') + '" aria-pressed="' + (s.focus === id) + '" data-focus="' + id + '"' +
            (sup ? '' : ' disabled') + '>' + (id || t('whole_table')) + '</button>';
        }).join('') + '</div>';
    }
    return h;
  }

  function warn() {
    var w = document.getElementById('warn'); if (!w) return;
    var h = failed ? '⚠ ' + t('retrying')
      : A.role === 'super' && A.version !== S4.cfg.gasVersion ? '⚠ Apps Script の版がちがいます（いま ' + esc(A.version) + '、必要 ' + esc(S4.cfg.gasVersion) + '）'
      : D && (D.unchecked || D.testMode) && A.role === 'super' ? '⚠ ' + t('unchecked_warn') + ': ' + D.unchecked + '　TEST_MODE: ' + (D.testMode ? 'ON' : 'OFF') : '';
    w.hidden = !h; put(w, h);
  }
  function put(el, h) { if (el.dataset.h !== h) { el.dataset.h = h; el.innerHTML = h; } }

  function clock(ms) {
    if (!ms) return '–';
    return new Date(ms).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  }

  /* 理由：選んだ言葉の訳を大きく、原文がちがう言葉なら原文も小さく */
  function text(a) {
    if (!a || !a.r) return '';
    function block(l) { return '<div class="' + (l === 'km' ? 'km ' : '') + 'why">' + esc(a[l]) + '</div>'; }
    var show = lang === 'both' ? ['km', 'en'] : [lang];
    var have = show.filter(function (l) { return a[l]; });
    var h = have.map(block).join('');
    if (have.length < show.length) h += '<div class="muted">' + t('tr_pending') + '</div>';
    if (show.indexOf(a.lang) < 0 || !a[a.lang]) h += '<div class="orig"><span class="muted">' + t('original') + ':</span> ' + esc(a.r) + '</div>';
    return h;
  }

  function written(x) { return Object.keys(x.actions).filter(function (k) { return x.actions[k].w.r.trim(); }).length; }

  function draw(force) {
    var c = document.getElementById('ctl'); c.hidden = false;
    if (force) c.dataset.h = '';
    put(c, control());
    var n = A.items.length, two = D.state.work === 2;
    var h = '<div class="cols">' + D.tecs.map(function (x) {
      return '<section class="panel item ' + esc(x.id) + '"><div class="tec ' + esc(x.id) + '">' + esc(x.id) + '</div>' +
        '<div class="state">' + t(x.status) + '</div>' +
        (!x.active ? '' :
          '<dl>' + (two ? '<dt>' + t('act_count') + '</dt><dd>' + written(x) + '</dd>' : '<dt>' + t('progress_items') + '</dt><dd>' + (n - x.missing.length) + ' / ' + n + '</dd>') +
          (x.missing.length && !two ? '<dt>' + t('missing_items') + '</dt><dd>' + x.missing.map(esc).join(', ') + '</dd>' : '') +
          '<dt>' + t('recorder') + '</dt><dd>' + esc(x.name || '–') + '</dd>' +
          '<dt>' + t('entering_now') + '</dt><dd>' + x.devices + '</dd>' +
          '<dt>' + t('last_saved') + '</dt><dd>' + clock(x.last) + '</dd></dl>' +
          (A.role === 'super' && x.status === 'status_submitted'
            ? '<button class="btn" data-unlock="' + esc(x.id) + '">' + t('unlock') + '</button>' : '')) +
        '</section>';
    }).join('') + '</div>';

    function row(title, cell) {
      return '<section class="panel"><div class="q">' + title + '</div><div class="cols">' + D.tecs.map(function (x) {
        return '<div class="cell ' + esc(x.id) + '"><span class="who">' + esc(x.id) + '</span>' + cell(x) + '</div>';
      }).join('') + '</div></section>';
    }
    if (two) {
      h += row(t('work2'), function (x) {
        var ks = Object.keys(x.actions).sort();
        return ks.map(function (k, i) {
          var a = x.actions[k];
          function f(label, html) { return html ? '<div class="cap">' + t(label) + '</div>' + html : ''; }
          return '<div class="actn"><b>' + (i + 1) + '.</b> ' + (text(a.w) || '–') + f('act_who', text(a.p)) + f('act_when', text(a.t)) + f('act_items', esc(a.i.join(', '))) + '</div>';
        }).join('') || '<span class="muted">–</span>';
      });
      h += '<div class="sec work">' + t('work1') + '</div>';
    }
    h += A.items.map(function (it) {
      return row('<span class="num">' + esc(it.id) + '</span> ' + say(it), function (x) {
        var a = x.items[it.id];
        return a ? '<span class="code ' + esc(a.o) + '">' + esc(a.o) + '</span>' + text(a) : '<span class="muted">–</span>';
      });
    }).join('');
    put(document.getElementById('body'), h);
    warn();
  }

  /* ---------- 3秒ごと ---------- */
  function tick(force) {
    if ((busy && force !== true) || (document.hidden && force !== true)) return;
    busy = true;
    post('dash').then(function (j) {
      busy = false;
      if (!j.ok) {
        if (j.error === 'denied') { clearInterval(timer); return start(); }
        throw new Error(j.error);
      }
      failed = false;
      /* 操作と行きちがいで届いた少し古い状態には戻さない */
      if (D && Date.now() - stateAt < 4000 && j.state.work === D.state.work) j.state = D.state;
      D = j; draw(); finishTranslations();
    }).catch(function () { busy = false; failed = true; warn(); });
  }

  /* 記入者の端末が閉じられて翻訳が残っていたら、Kin画面が代わりに頼む（1つずつ、1分に1回まで） */
  function finishTranslations() {
    if (A.role !== 'super') return;
    D.tecs.some(function (x) {
      var left = Object.keys(x.items).filter(function (k) { return bad(x.items[k]); });
      Object.keys(x.actions).forEach(function (k) { if (x.actions[k].st !== 'ok' && x.actions[k].st !== 'empty') left.push(k); });
      return left.some(function (k) {
        var id = x.id + k;
        /* 書いている途中かもしれないので、最後の保存から30秒待つ */
        if (!x.active || (x.status !== 'status_submitted' && Date.now() - x.last < 30000) || Date.now() - (trAt[id] || 0) < 60000) return false;
        trAt[id] = Date.now();
        S4.post('translate', { tec: x.id, item: k }).catch(function () {});
        return true;
      });
    });
  }
  function bad(a) { return !!a && !!a.r && a.st !== 'ok' && a.st !== 'empty'; }

  document.addEventListener('visibilitychange', function () { if (!document.hidden && A) tick(); });
  if (auth) start(); else login('');
})();
