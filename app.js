/* 参加者の画面：入口 → 閲覧 または 入力 */
(function () {
  var esc = S4.esc, store = S4.store;
  var POLL = (S4.cfg.pollSec || 3) * 1000;
  var TYPING_WAIT = 3000;   /* 書く手が止まってから保存するまで */
  var OWN_SAVE_HOLD = 10000; /* 自分が保存した直後は、サーバーの少し古い内容で上書きしない */

  var app = document.getElementById('app');
  var boot = null;
  var me = store.get('me', {});             /* { tec, mode, name } */
  var device = store.get('device', '');
  if (!device) { device = newId(); store.set('device', device); }

  function newId() {
    return Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
  }

  /* ---------- 文言 ---------- */
  function L(key) { return (boot.labels && boot.labels[key]) || { en: key, km: '' }; }
  function two(o) { return (o.km ? '<div class="km">' + esc(o.km) + '</div>' : '') + '<div class="en">' + esc(o.en) + '</div>'; }
  function line1(o) { return (o.km ? '<span class="km">' + esc(o.km) + '</span> ' : '') + '<span class="en">' + esc(o.en) + '</span>'; }
  function plain(o) { return (o.km ? o.km + '\n' : '') + o.en; }

  /* ---------- 入口 ---------- */
  function entrance() {
    stopEntry();
    app.classList.remove('wide');
    var tec = me.tec || '';
    app.innerHTML = head('') +
      '<section class="panel">' + two(L('choose_tec')) + '<div class="tecs big" role="radiogroup">' +
      boot.tecs.filter(function (t) { return t.active; }).map(function (t) {
        return '<button class="tec ' + esc(t.id) + '" role="radio" data-tec="' + esc(t.id) + '">' + esc(t.en) + '</button>';
      }).join('') + '</div></section>' +
      '<section class="panel"><label for="name">' + two(L('your_name')) + '</label>' +
      '<input id="name" lang="en" maxlength="100" autocomplete="name" autocapitalize="words" spellcheck="false" placeholder="Sok Dara" value="' + esc(me.name || '') + '">' +
      '<div id="name-ng" class="ask" role="alert" hidden>' + two(L('name_english')) + '</div></section>' +
      '<section class="panel">' + two(L('choose_mode')) +
      '<button class="btn wide" data-mode="enter">' + two(L('mode_enter')) + '</button>' +
      '<button class="btn wide" data-mode="view">' + two(L('mode_view')) + '</button></section>';
    window.scrollTo(0, 0);

    var name = document.getElementById('name');
    function nameOk() {
      var v = name.value.trim();
      /* 英語の文字（アクセント付きも可）で始まる名前だけ。クメール語や日本語の文字は受け付けない */
      return /^[A-Za-z\u00C0-\u024F][A-Za-z\u00C0-\u024F .,'\u2019()\-]*$/.test(v);
    }
    function refresh() {
      app.querySelectorAll('[data-tec]').forEach(function (b) {
        var on = b.dataset.tec === tec;
        b.classList.toggle('on', on); b.setAttribute('aria-checked', on);
      });
      document.getElementById('name-ng').hidden = !name.value.trim() || nameOk();
      app.querySelectorAll('[data-mode]').forEach(function (b) { b.disabled = !tec || !nameOk(); });
    }
    app.oninput = refresh;
    app.onclick = function (e) {
      var b = e.target.closest('button'); if (!b) return;
      if (b.dataset.tec) { tec = b.dataset.tec; refresh(); return; }
      if (!b.dataset.mode) return;
      /* 前と違うTECなら、まちがいでないか確かめる */
      if (me.tec && me.tec !== tec && !confirm(me.tec + ' \u2192 ' + tec + '\n\n' + plain(L('switch_tec')))) return;
      me = { tec: tec, mode: b.dataset.mode, name: name.value.trim() };
      store.set('me', me);
      app.oninput = null;
      show();
    };
    refresh();
  }

  function head(tec, status) {
    return '<header class="top"><div class="row">' +
      (tec ? '<button class="btn small" data-home>← ' + esc(L('back').en) + '</button><span class="tec tag ' + esc(tec) + '">' + esc(tec) + '</span>' : '<b>' + esc(L('app_title').en) + '</b>') +
      (status ? '<span id="net" class="net" role="status"></span>' : '') + '</div>' +
      (tec ? '<div id="prog-top" class="prog-top"></div>' : '') +
      (status ? '<div id="others" class="strip" role="status" hidden></div>' : '') + '</header>' +
      (boot.testMode ? '<div class="test">TEST MODE – Khmer texts include machine translation</div>' : '');
  }

  /* 回答の進み具合：PCでは横の一覧、スマホでは上の細い帯。
     数え方は確定の条件と同じ（Fは記述も書いて1問）。点数ではない */
  function sheet(body) {
    app.classList.add('wide');
    return '<div class="sheet"><aside class="side"><nav id="prog" class="panel"></nav></aside><div class="body">' + body + '</div></div>';
  }
  function isDone(a) { return !!(a && a.o && (a.o !== 'F' || (a.r || '').trim())); }
  function progress(items) {
    var n = boot.items.length, c = boot.items.filter(function (i) { return isDone(items[i.id]); }).length;
    var count = '<span class="count"><b>' + c + '</b> / ' + n + '</span>';
    set('prog-top', '<span>' + line1(L('progress_items')) + '</span>' + count + '<span class="bars" aria-hidden="true">' +
      boot.items.map(function (i) { return '<i' + (isDone(items[i.id]) ? ' class="on"' : '') + '></i>'; }).join('') + '</span>');
    set('prog', '<div class="cap">' + line1(L('progress_items')) + '</div><div class="count big">' + count + '</div>' +
      boot.items.map(function (i) {
        var a = items[i.id], ok = isDone(a);
        return '<button class="goto' + (ok ? ' ok' : '') + '" data-go="' + esc(i.id) + '"><span class="mini">' + (ok ? '✓' : '') + '</span>' +
          '<b>' + esc(i.id) + '</b><span class="short">' + esc(i.en) + '</span>' + (a && a.o ? '<b class="pickd">' + esc(a.o) + '</b>' : '') + '</button>';
      }).join(''));
    fitTop();
  }
  /* 上の帯の高さに合わせて、横の一覧と移動先の位置を決める */
  function fitTop() {
    var h = app.querySelector('.top');
    if (h) document.documentElement.style.setProperty('--top', (h.offsetHeight + 12) + 'px');
  }
  window.addEventListener('resize', fitTop);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(fitTop);
  function goTo(e) {
    var go = e.target.closest('[data-go]');
    if (go) document.getElementById('i-' + go.dataset.go).scrollIntoView({ behavior: 'smooth' });
    return !!go;
  }

  function intro() {
    /* いつも閉じた形で始まり、見たい人だけが開く */
    return '<details class="panel intro"><summary><div>' + two(L('intro_open')) + '</div></summary>' +
      ['intro_main', 'intro_note', 'intro_setup'].map(function (k) { return '<div class="para">' + two(L(k)) + '</div>'; }).join('') +
      '</details>';
  }

  function itemTitle(it) {
    return '<h2><span class="num">' + esc(it.id) + '</span><div>' + two(it) + '</div></h2>';
  }

  /* ---------- 閲覧 ---------- */
  function viewer() {
    stopEntry();
    app.innerHTML = head(me.tec) + sheet(
      '<div class="note">' + line1(L('view_only_note')) + '</div>' + intro() +
      '<section class="panel opts">' + boot.options.map(function (o) {
        return '<div class="opt"><span class="code ' + o.code + '">' + o.code + '</span><div>' + two(o) + '</div></div>';
      }).join('') + '</section>' +
      '<div class="sec">' + two(L('section_title')) + '</div>' +
      '<div id="v-state" class="note" role="status">' + line1(L('loading')) + '</div>' +
      boot.items.map(function (it) {
        return '<section class="panel item ' + esc(me.tec) + '" id="i-' + it.id + '">' + itemTitle(it) + '<div class="now" id="n-' + it.id + '"></div></section>';
      }).join('') +
      '<section class="panel">' + two(L('comment_title')) + '<div class="para">' + two(L('comment_prompt')) + '</div></section>');
    app.onclick = function (e) { if (!goTo(e)) homeClick(e); };
    progress({});
    window.scrollTo(0, 0);

    /* 自分のTECの「いまの選択」を、3秒ごとに読む */
    var waiting = false, mine;
    function look() {
      if (waiting || document.hidden) return;
      waiting = true;
      S4.get('tec', { tec: me.tec }).then(function (j) {
        waiting = false;
        if (mine !== viewTimer) return;
        if (!j.ok) throw new Error(j.error);
        var any = Object.keys(j.items).length;
        set('v-state', line1(L(j.submitted ? 'status_submitted' : any ? 'status_in_progress' : 'status_not_started')));
        progress(j.items);
        boot.items.forEach(function (it) {
          var a = j.items[it.id], o = a && boot.options.filter(function (x) { return x.code === a.o; })[0];
          set('n-' + it.id, '<div class="cap">' + line1(L('current_choice')) + '</div>' + (o
            ? '<div class="opt"><span class="code ' + o.code + '">' + o.code + '</span><div>' + two(o) + '</div></div>'
            : '<div class="muted">' + line1(L('not_chosen')) + '</div>'));
        });
      }).catch(function () {
        waiting = false;
        if (mine === viewTimer) set('v-state', '⚠ ' + line1(L('retrying')));
      });
    }
    viewTimer = mine = setInterval(look, POLL);
    look();
  }
  var viewTimer = null;
  /* 中身が変わったときだけ書きかえる */
  function set(id, html) { var el = document.getElementById(id); if (el && el.dataset.h !== html) { el.dataset.h = html; el.innerHTML = html; } }

  function homeClick(e) { if (e.target.closest('[data-home]')) { me.mode = ''; store.set('me', me); entrance(); } }

  /* =====================================================================
     入力
     d.items[項目] = { o 選択, r 理由, id この内容のID, dirty まだ送っていない, tr 翻訳がまだ }
     d.comment     = { r 文, id, dirty, tr }
     内容は変わるたびに端末に残す。送れなければ残ったまま、つながったら送る。
     ===================================================================== */
  var d = null, timer = null, busy = false, online = true, retryAt = 0, pollAt = 0, trTries = {};
  var typedAt = {}, savedAt = {}, seen = {}, wantSubmit = false;

  function keep() { store.set('data.' + me.tec, d); }
  function entry(key) { return key === 'comment' ? d.comment : (d.items[key] || (d.items[key] = { o: '', r: '' })); }
  function keys() { return boot.items.map(function (i) { return i.id; }).concat('comment'); }
  function box(key) { return document.getElementById('r-' + key); }

  function enter() {
    stopEntry();
    d = store.get('data.' + me.tec, null) || { items: {}, comment: { r: '' } };
    typedAt = {}; savedAt = {}; seen = {}; wantSubmit = false; trTries = {}; pollAt = 0; retryAt = 0; online = navigator.onLine !== false;

    app.innerHTML = head(me.tec, true) + sheet('<div id="lock-top" class="strip" hidden></div>' + intro() +
      '<div class="sec">' + two(L('section_title')) + '</div>' +
      boot.items.map(function (it) {
        return '<section class="panel item ' + esc(me.tec) + '" id="i-' + it.id + '">' + itemTitle(it) +
          '<div class="choices" role="radiogroup" aria-label="' + esc(it.id) + '">' + boot.options.map(function (o) {
            return '<button class="choice" role="radio" data-item="' + it.id + '" data-code="' + o.code + '">' +
              '<span class="code ' + o.code + '">' + o.code + '</span><span>' + two(o) + '</span></button>';
          }).join('') + '</div>' +
          '<div class="reason" hidden><label for="r-' + it.id + '"></label>' +
          '<textarea id="r-' + it.id + '" data-key="' + it.id + '" rows="3" maxlength="5000"></textarea>' +
          '<div class="tr" id="t-' + it.id + '"></div></div></section>';
      }).join('') +
      '<section class="panel" id="i-comment">' + two(L('comment_title')) +
      '<div class="para"><label for="r-comment">' + two(L('comment_prompt')) + '</label></div>' +
      '<textarea id="r-comment" data-key="comment" rows="5" maxlength="5000"></textarea>' +
      '<div class="tr" id="t-comment"></div></section>' +
      '<section class="panel" id="finish"></section>');

    keys().forEach(function (k) { box(k).value = entry(k).r; if (k !== 'comment') paint(k); });
    net();
    lock();
    window.scrollTo(0, 0);

    app.onclick = function (e) {
      if (e.target.closest('[data-home]')) return homeClick(e);
      if (goTo(e)) return;
      if (e.target.closest('[data-submit]')) {
        if (missing().length || !confirm(plain(L('submit_confirm')))) return;
        wantSubmit = true;                 /* まだ送っていない分を送り切ってから確定する */
        keys().forEach(function (k) { typedAt[k] = 0; });
        finish(); tick(); return;
      }
      var c = e.target.closest('.choice'); if (!c || d.locked) return;
      var en = entry(c.dataset.item);
      if (en.o === c.dataset.code) return;
      en.o = c.dataset.code;
      touch(c.dataset.item); typedAt[c.dataset.item] = 0;   /* 選択は、待たずにすぐ送る */
      paint(c.dataset.item); finish(); tick();
    };
    app.oninput = function (e) {
      var k = e.target.dataset.key; if (!k || d.locked) return;
      var en = entry(k);
      en.r = e.target.value; en.tr = true; trTries[k] = 0;
      touch(k); typedAt[k] = Date.now();
      document.getElementById('t-' + k).textContent = '';
      finish();
    };
    app.addEventListener('focusout', onBlur);
    timer = setInterval(tick, 1000);
    tick();
  }

  function onBlur(e) { var k = e.target.dataset && e.target.dataset.key; if (k) { typedAt[k] = 0; setTimeout(tick, 50); } }

  /* 画面を離れるとき、まだ送っていない分をすぐ送る。
     届いたか確かめられなくても大丈夫：端末に残っていて、次に開いたとき同じIDで送り直す */
  function sendNow() {
    if (!timer || !d || d.locked) return;
    keys().forEach(function (k) {
      var en = entry(k); if (!en.dirty) return;
      if (k === 'comment') S4.post('saveComment', { tec: me.tec, text: en.r }).catch(function () {});
      else if (en.o) S4.post('saveAnswer', { id: en.id, tec: me.tec, item: k, option: en.o, reason: en.r, name: me.name || '', device: device }).catch(function () {});
    });
  }
  document.addEventListener('visibilitychange', function () { if (document.hidden) sendNow(); else tick(); });

  function stopEntry() {
    sendNow();
    clearInterval(viewTimer); viewTimer = null;
    clearInterval(timer); timer = null;
    app.oninput = null; app.removeEventListener('focusout', onBlur);
  }

  function touch(k) { var en = entry(k); en.dirty = true; en.id = newId(); keep(); net(); }

  /* 選択と理由の欄の見た目 */
  function paint(k) {
    var en = entry(k), sec = document.getElementById('i-' + k);
    sec.querySelectorAll('.choice').forEach(function (b) {
      var on = b.dataset.code === en.o;
      b.classList.toggle('on', on); b.setAttribute('aria-checked', on);
    });
    sec.querySelector('.reason').hidden = !en.o;
    var f = en.o === 'F';
    sec.querySelector('.reason label').innerHTML = f ? line1(L('please_specify')) + ' <b>*</b>'
      : two(L('reason_label')) + '<div class="hint">' + line1(L('reason_hint')) + '</div>';
  }

  function missing() {
    return boot.items.map(function (i) { return i.id; }).filter(function (k) { return !isDone(entry(k)); });
  }

  function finish() {
    progress(d.items);
    if (d.locked) return set('finish', '<div class="done"><span>✓</span><div>' + two(L('submitted_msg')) + '</div></div>');
    var m = missing();
    set('finish',
      (m.length ? '<div>' + line1(L('missing_items')) + '</div><div class="chips">' + m.map(function (k) {
        return '<button class="btn small" data-go="' + k + '">' + k + '</button>';
      }).join('') + '</div>' : '') +
      '<button class="btn wide main" data-submit' + (m.length || !online || wantSubmit ? ' disabled' : '') + '>' +
      two(L(wantSubmit ? 'saving' : 'submit')) + '</button>' +
      (online ? '' : '<div>' + line1(L('offline')) + '</div>'));
  }

  /* 確定済みなら読むだけにする。取り消されたら、また書けるようにする */
  function lock() {
    var on = !!d.locked, top = document.getElementById('lock-top');
    app.classList.toggle('locked', on);
    app.querySelectorAll('.choice').forEach(function (b) { b.disabled = on; });
    app.querySelectorAll('textarea').forEach(function (t) { t.readOnly = on; });
    top.hidden = !on; top.innerHTML = on ? '✓ ' + line1(L('submitted_msg')) : '';
    finish();
  }
  function setLocked(on) {
    if (!!d.locked === on) return;
    d.locked = on; wantSubmit = false;
    /* ほかの端末が先に確定していたら、まだ送っていない分は捨てて、確定した内容を出す */
    if (on) keys().forEach(function (k) { entry(k).dirty = false; savedAt[k] = 0; });
    if (on && document.activeElement && document.activeElement.blur) document.activeElement.blur();
    keep(); lock(); net(); pollAt = 0;
  }

  function net() {
    var n = document.getElementById('net'); if (!n) return;
    var dirty = keys().some(function (k) { return entry(k).dirty; });
    var key = !online ? 'offline' : dirty ? 'saving' : 'saved';
    if (n.dataset.k === key) return;
    n.dataset.k = key; n.className = 'net ' + key;
    n.innerHTML = (online ? (dirty ? '… ' : '✓ ') : '⚠ ') + line1(L(key));
    finish();
  }

  /* 1秒ごとに呼ばれ、やることを1つずつ進める：保存 → 翻訳 → 読み取り */
  function tick() {
    if (busy || !timer || Date.now() < retryAt) return;
    var now = Date.now(), tec = me.tec;

    var k = keys().filter(function (x) {
      var en = entry(x);
      return en.dirty && (x === 'comment' || en.o) && now - (typedAt[x] || 0) >= TYPING_WAIT;
    })[0];
    if (k) {
      var en = entry(k), id = en.id;
      return run(k === 'comment'
        ? S4.post('saveComment', { tec: tec, text: en.r })
        : S4.post('saveAnswer', { id: id, tec: tec, item: k, option: en.o, reason: en.r, name: me.name || '', device: device }),
      function (j) {
        if (j.locked) return setLocked(true);
        savedAt[k] = Date.now();
        if (en.id === id) en.dirty = false;   /* 送っている間に書き足していたら、もう一度送る */
        keep(); net();
      });
    }

    if (wantSubmit && !keys().some(function (x) { return entry(x).dirty; })) {
      return run(S4.post('submit', { tec: tec }), function (j) {
        wantSubmit = false;
        if (j.submitted) setLocked(true); else { pollAt = 0; finish(); }
      });
    }

    /* 翻訳は、欄を離れて保存が済んでから */
    var t = keys().filter(function (x) {
      var en = entry(x);
      return en.tr && !en.dirty && document.activeElement !== box(x) && (trTries[x] || 0) < 3 && (x === 'comment' || en.o);
    })[0];
    if (t) {
      var et = entry(t), tid = et.id;
      trTries[t] = (trTries[t] || 0) + 1;
      return run(S4.post('translate', { tec: tec, item: t }), function (j) {
        if (et.id === tid && j.status !== 'pending' && j.status !== 'failed') { et.tr = false; keep(); }
        pollAt = 0;
      });
    }

    if (now >= pollAt && !document.hidden) {
      pollAt = now + POLL;
      run(S4.get('tec', { tec: tec, device: device }), merge);
    }
  }

  function run(promise, done) {
    busy = true;
    var mine = timer;
    promise.then(function (j) {
      busy = false;
      if (mine !== timer) return;
      if (!j.ok) throw new Error(j.error);
      online = true; net();
      done(j);
      setTimeout(tick, 0);
    }).catch(function (e) {
      busy = false;
      if (mine !== timer) return;
      online = false; wantSubmit = false; retryAt = Date.now() + 4000; net(); finish();
      if (window.console) console.warn('S4:', e && e.message);
    });
  }

  /* サーバーの内容を画面に反映（別の端末で入力した分や、翻訳の結果）。
     書いている途中の欄と、まだ送っていない欄には触らない */
  function merge(j) {
    var changed = false;
    setLocked(!!j.submitted);
    var w = document.getElementById('others');
    w.hidden = !(j.others > 0) || !!d.locked;
    set('others', '⚠ ' + line1(L('other_device')));
    fitTop();
    keys().forEach(function (k) {
      var s = (k === 'comment' ? j.comment : j.items[k]) || { o: '', r: '', en: '', km: '' };
      var en = entry(k), b = box(k);
      if (en.dirty || document.activeElement === b || Date.now() - (savedAt[k] || 0) < OWN_SAVE_HOLD && s.r !== en.r) return;
      if (k !== 'comment' && Date.now() - (savedAt[k] || 0) < OWN_SAVE_HOLD && s.o !== en.o) return;
      if (s.r !== en.r || (k !== 'comment' && s.o !== en.o)) {
        en.r = s.r; en.tr = false; if (k !== 'comment') en.o = s.o;
        b.value = s.r; changed = true;
        if (k !== 'comment') paint(k);
      }
      /* もう一方の言葉の訳を、欄の下に小さく出す */
      var other = s.lang === 'km' ? s.en : s.km;
      var h = s.r && other ? '<span class="muted">' + esc(L('translation').en) + ':</span> ' + esc(other) : '';
      if (seen[k] !== h || !document.getElementById('t-' + k).innerHTML) { seen[k] = h; document.getElementById('t-' + k).innerHTML = h; }
    });
    if (changed) { keep(); finish(); }
  }

  window.addEventListener('online', function () { retryAt = 0; tick(); });
  window.addEventListener('offline', function () { if (timer) { online = false; net(); } });

  /* ---------- はじまり ---------- */
  function show() {
    var ok = boot.tecs.some(function (t) { return t.active && t.id === me.tec; });
    if (!ok || !me.name) return entrance();
    if (me.mode === 'enter') return enter();
    if (me.mode === 'view') return viewer();
    entrance();
  }

  function start() {
    S4.get('boot').then(function (b) {
      if (!b.ok) throw new Error(b.error);
      store.set('boot', b); boot = b; show();
    }).catch(function (e) {
      /* つながらないときは、前に読んだ問いで続ける */
      var old = store.get('boot', null);
      if (old) { boot = old; return show(); }
      app.innerHTML = '<div class="panel">Cannot connect. Please check the network.<br><span class="muted">' + esc(e.message) +
        '</span><br><br><button class="btn" onclick="location.reload()">Try again</button></div>';
    });
  }
  start();
})();
