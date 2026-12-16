/* 投影画面（ログインなし）。Kin画面の操作に合わせて、3秒ごとに切り替わる。
   公開後は、一覧の行（ワーク2ではTEC）を押すと、書かれた理由が開く。この画面だけが変わる。
   点数・平均・順位・優劣の色は出さない */
(function () {
  var esc = S4.esc;
  var app = document.getElementById('app'), net = document.getElementById('net');
  var W = 1;                 /* いまのワーク */
  var B = null, last = '', busy = false;
  var D = null, mine = '', state = '';   /* mine = この画面で押して開いた項目・TEC */

  function L(k) { return (B && B.labels[k]) || { en: k, km: '' }; }
  function two(o) { return (o.km ? '<div class="km">' + esc(o.km) + '</div>' : '') + '<div class="en">' + esc(o.en) + '</div>'; }
  function code(c) { return '<span class="code ' + esc(c) + '">' + esc(c) + '</span>'; }
  function tec(x) { return '<div class="tec ' + esc(x.id) + '">' + esc(x.id) + '</div>'; }
  function opt(c) { return B.options.filter(function (o) { return o.code === c; })[0] || { en: '', km: '' }; }

  /* どの画面でも上に出す帯：いまのワークを濃い色で、もう一方を薄く並べる。
     文言は「Work 1: …」の形なので、区切りの前を番号、後ろを題にする */
  function cut(s, mark) { var i = (s || '').indexOf(mark); return i < 0 ? ['', s || ''] : [s.slice(0, i).trim(), s.slice(i + 1).trim()]; }
  function step(n) {
    var l = L('work' + n), en = cut(l.en, ':'), km = cut(l.km, '៖'), on = W === n;
    return '<div class="step' + (on ? ' on' : '') + '"' + (on ? ' aria-current="step"' : '') + '><span class="n">' + esc(en[0] || 'Work ' + n) + '</span><div>' +
      two({ km: km[1], en: en[1] }) + '</div></div>';
  }
  function head() { return '<header>' + step(1) + '<span class="arrow" aria-hidden="true">→</span>' + step(2) + '</header>'; }

  /* 公開の前：確定済み・入力中・未着手だけ */
  function waiting(d) {
    return '<div class="lead">' + two(L('waiting')) + '</div><div class="three">' + d.tecs.map(function (x) {
      return '<div class="wait">' + tec(x) + '<div class="box">' + two(L(x.status)) + '</div></div>';
    }).join('') + '</div>';
  }

  function table(d) {
    return '<div class="main"><table><thead><tr><th></th>' + d.tecs.map(function (x) { return '<th>' + tec(x) + '</th>'; }).join('') + '</tr></thead><tbody>' +
      B.items.map(function (it, i) {
        return '<tr data-open="' + esc(it.id) + '" tabindex="0" role="button" aria-label="' + esc(it.id + ' ' + L('see_notes').en) + '"><th scope="row"><div class="it"><span class="num">' + esc(it.id) + '</span><div>' + two(it) + '</div></div></th>' + d.tecs.map(function (x) {
          if (!x.items) return i ? '' : '<td class="c st" rowspan="' + B.items.length + '">' + two(L(x.status)) + '</td>';
          var a = x.items[it.id];
          return '<td class="c">' + (a ? code(a.o) + (a.r ? NOTE : '') : '–') + '</td>';
        }).join('') + '</tr>';
      }).join('') + '</tbody></table>' + '<div class="legend">' + B.options.map(function (o) {
        return '<div class="o">' + code(o.code) + '<div>' + two(o) + '</div></div>';
      }).join('') + tip('see_notes') + '</div></div>';
  }
  /* メモがあることだけを示す小さな印 */
  var NOTE = '<svg class="note" viewBox="0 0 16 16" aria-hidden="true"><path d="M2 2.5h12v8.5H7.5L4.5 14v-3H2z" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/><path d="M4.8 5.5h6.4M4.8 8h4.4" stroke="currentColor" stroke-width="1.2"/></svg>';

  /* 理由：クメール語と英語を並べ、どちらが原文かを示す */
  function why(a) {
    if (!a.r) return '';
    function tag(l) { return '<span class="tag">' + esc(L(a.lang === l ? 'original' : 'translation').en) + '</span>'; }
    var h = ['km', 'en'].filter(function (l) { return a[l]; }).map(function (l) {
      return '<div class="why ' + l + '">' + tag(l) + esc(a[l]) + '</div>';
    }).join('');
    /* 原文がどちらの言葉でもない、または翻訳がまだのときも、原文は必ず出す */
    if (!a[a.lang === 'km' ? 'km' : 'en'] || (a.lang !== 'km' && a.lang !== 'en')) h += '<div class="why en"><span class="tag">' + esc(L('original').en) + '</span>' + esc(a.r) + '</div>';
    return h;
  }

  /* 押して開いたときだけ出す「戻る」 */
  function back() { return mine ? '<button type="button" class="back" data-back><span aria-hidden="true">←</span> ' + one(L('back')) + '</button>' : ''; }
  function one(o) { return (o.km ? '<span class="km">' + esc(o.km) + '</span> ' : '') + '<span class="en">' + esc(o.en) + '</span>'; }
  function tip(k) { return '<div class="tip">' + one(L(k)) + '</div>'; }

  function focus(d, it) {
    return '<div class="title"><span class="num">' + esc(it.id) + '</span><div>' + two(it) + '</div>' + back() + '</div><div class="three">' + d.tecs.map(function (x) {
      var a = x.items && x.items[it.id];
      return '<div class="card">' + tec(x) + (a
        ? '<div class="in"><div class="pick">' + code(a.o) + '<div>' + two(opt(a.o)) + '</div></div>' + why(a) + '</div>'
        : '<div class="big">' + two(L(x.status)) + '</div>') + '</div>';
    }).join('') + '</div>';
  }

  /* ワーク2：アクション。クメール語と英語を並べる */
  function lines(x) {
    var h = ['km', 'en'].filter(function (l) { return x[l]; }).map(function (l) { return '<div class="' + l + '">' + esc(x[l]) + '</div>'; }).join('');
    return h || (x.r ? '<div class="en">' + esc(x.r) + '</div>' : '');
  }
  function acts(x, wide) {
    var press = !wide && x.actions ? ' data-open="' + esc(x.id) + '" tabindex="0" role="button" aria-label="' + esc(x.id + ' ' + L('see_how').en) + '"' : '';
    return '<div class="card acts' + (wide ? ' wide' : '') + '"' + press + '>' + tec(x) + (x.actions
      ? '<div class="in">' + Object.keys(x.actions).sort().map(function (k, i) {
        var a = x.actions[k];
        function f(label, html) { return html ? '<div><span class="tag">' + esc(L(label).en) + '</span>' + html + '</div>' : ''; }
        return '<div class="act"><span class="num">' + (i + 1) + '</span><div class="b"><div class="what">' + (lines(a.w) || '–') + '</div>' + (wide ? '<div class="meta">' + f('act_how', lines(a.p)) + f('act_when', lines(a.t)) + '</div>' : '') + '</div></div>';
      }).join('') + '</div>'
      : '<div class="big">' + two(L(x.status)) + '</div>') + '</div>';
  }
  function plan(d) {
    var t = d.tecs.filter(function (x) { return x.id === (mine || d.focus); })[0];
    return t ? (mine ? '<div class="right">' + back() + '</div>' : '') + acts(t, true)
      : '<div class="three">' + d.tecs.map(function (x) { return acts(x); }).join('') + '</div>' + tip('see_how');
  }

  function draw(d) {
    W = d.work === 2 ? 2 : 1; D = d;
    /* Kin画面で切り替えたら、この画面で開いたものは閉じて、Kin画面に合わせる */
    var now = [W, d.revealed, d.focus].join('|');
    if (now !== state) { state = now; mine = ''; }
    var it = d.revealed && B.items.filter(function (i) { return i.id === (mine || d.focus); })[0];
    var h = head() + (!d.revealed ? waiting(d) : W === 2 ? plan(d) : it ? focus(d, it) : table(d));
    if (h === last) return;
    last = h; app.innerHTML = h; window.scrollTo(0, 0); fit();
  }

  /* 1画面に収まる文字の大きさにする。中身が少なくても、上限より大きくはしない。
     メモがとても長いときは読める大きさで止め、スクロールできるようにする */
  function fit() {
    var root = document.documentElement, lo = 11, hi = Math.max(14, Math.min(28, innerWidth / 80));
    for (var i = 0; i < 8; i++) {
      var mid = (lo + hi) / 2;
      root.style.setProperty('--u', mid + 'px');
      if (app.scrollHeight <= innerHeight && app.scrollWidth <= innerWidth) lo = mid; else hi = mid;
    }
    root.style.setProperty('--u', lo + 'px');
  }
  /* 押す場所：data-open（行・TEC）と data-back（戻る）。キーボードは Enter・スペース・Esc */
  function press(t) {
    if (!D) return;
    var o = t.closest && t.closest('[data-open]');
    if (o) mine = o.dataset.open; else if (t.closest && t.closest('[data-back]')) mine = ''; else return;
    draw(D);
  }
  app.addEventListener('click', function (e) { press(e.target); });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && mine) { mine = ''; draw(D); }
    else if ((e.key === 'Enter' || e.key === ' ') && e.target.matches && e.target.matches('[data-open]')) { e.preventDefault(); press(e.target); }
  });
  window.addEventListener('resize', fit);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(fit);
  if (document.fonts && document.fonts.addEventListener) document.fonts.addEventListener('loadingdone', fit);

  function bad(on) { net.hidden = !on; net.textContent = on ? '⚠ ' + (B ? L('retrying').en : 'Cannot connect. Retrying…') : ''; }

  function tick() {
    if (busy) return;
    busy = true;
    (B ? Promise.resolve(B) : S4.get('boot')).then(function (b) {
      if (!b.ok) throw new Error(b.error);
      B = b;
      return S4.get('screen');
    }).then(function (d) {
      busy = false;
      if (!d.ok) throw new Error(d.error);
      bad(false); draw(d);
    }).catch(function () { busy = false; bad(true); });   /* 前の画面は出したまま、自動でやり直す */
  }
  setInterval(tick, (S4.cfg.pollSec || 3) * 1000);
  tick();
})();
