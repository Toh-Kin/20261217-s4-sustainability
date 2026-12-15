/* =====================================================================
   S4 Sustainability Assessment（2026-12-17）用 Apps Script
   - スプシ「20261217_PM_Sustainability assessment」の
     「拡張機能 → Apps Script」に貼り付けて使います。
   - 合言葉や鍵はここに書きません。「プロジェクトの設定 → スクリプト プロパティ」に
     ADMIN_PASS / VIEW_KEY / TEST_MODE という名前で入れます（手順書を参照）。
   ===================================================================== */

var APP_VERSION = 'v0.6（ワーク1・2）';

var TAB = {
  tec: 'TEC',
  items: '問い',
  options: '選択肢',
  labels: '文言',
  state: '状態',
  answers: '回答',
  actions: 'アクション',
  submits: '確定',
  submits2: '確定（ワーク2）',
  devices: '入力中の端末',
  latest: '最新回答（集計用）'
};

var MAX_ACTIONS = 5;   /* ワーク2で書けるアクションの数 */

/* ---------- Kinさんが Apps Script の画面で「実行」するもの ---------- */

/* 最初の1回：空いているクメール語の欄に機械翻訳を入れ、準備ができているか確かめる。
   もう一度実行しても、すでに文が入っている欄は変えません。 */
function setup1() {
  var n = 0;
  [[TAB.items, 'text_en', 'text_km'], [TAB.options, 'text_en', 'text_km'], [TAB.labels, 'en', 'km']].forEach(function (t) {
    var sh = sheet_(t[0]);
    var values = sh.getDataRange().getValues();
    var head = values[0].map(String);
    var cEn = head.indexOf(t[1]), cKm = head.indexOf(t[2]);
    for (var i = 1; i < values.length; i++) {
      if (!values[i][cEn] || values[i][cKm]) continue;
      sh.getRange(i + 1, cKm + 1).setValue(LanguageApp.translate(String(values[i][cEn]), 'en', 'km'));
      n++;
    }
  });
  var c = check_();
  Logger.log('クメール語の機械翻訳を ' + n + '件 入れました');
  Logger.log(c.missingTabs.length ? '足りないタブ: ' + c.missingTabs.join('、') : 'タブはそろっています');
  Logger.log('合言葉 ADMIN_PASS: ' + (c.adminPassIsSet ? 'OK' : 'まだ入っていません'));
  Logger.log('運営用の鍵 VIEW_KEY: ' + (c.viewKeyIsSet ? 'OK' : 'まだ入っていません'));
  Logger.log('テストモード TEST_MODE: ' + (c.testMode ? 'オン' : 'オフ'));
}

/* 予備案：TECごとに、ワーク1とワーク2の Google フォームを1つずつ作る。リンクは「予備フォーム」タブに入る。
   クメール語は native_checked が TRUE の文だけを入れる。
   もう一度実行すると、新しいフォームがもう1組できる（前のものは残る）。 */
function setup2_forms() {
  var ss = SpreadsheetApp.getActive();
  var items = texts_(TAB.items, 'item_id', 'text_en', 'text_km', false);
  var options = texts_(TAB.options, 'code', 'text_en', 'text_km', false);
  var L = {};
  texts_(TAB.labels, 'key', 'en', 'km', false).forEach(function (l) { L[l.id] = l; });

  var out = ss.getSheetByName('予備フォーム') || ss.insertSheet('予備フォーム', ss.getNumSheets());
  if (!out.getLastRow()) out.appendRow(['tec', 'created_at', '回答用リンク', '編集用リンク']);

  function make(tec, work, fill) {
    var form = FormApp.create('S-TEC Sustainability Assessment - ' + tec + ' - Work ' + work);
    fill(form);
    /* 組織の外の参加者も、ログインなしで答えられるようにする */
    try { form.setRequireLogin(false); } catch (e) { Logger.log('ログイン設定は手で確認してください: ' + e.message); }
    form.setDestination(FormApp.DestinationType.SPREADSHEET, ss.getId());
    try { form.setPublished(true); } catch (e) { Logger.log('公開設定は手で確認してください: ' + e.message); }
    out.appendRow([tec + ' ワーク' + work, new Date(), form.getPublishedUrl(), form.getEditUrl()]);
    Logger.log(tec + ' ワーク' + work + ': ' + form.getPublishedUrl());
  }
  rows_(TAB.tec).filter(function (t) { return truthy_(t.active); }).forEach(function (t) {
    make(t.tec_id, 1, function (form) {
      form.setDescription([L.intro_main, L.intro_note, L.intro_setup].map(both_).join('\n\n'));
      items.forEach(function (it) {
        form.addMultipleChoiceItem()
          .setTitle(it.id + '  ' + both_(it))
          .setChoiceValues(options.map(function (o) { return o.id + '. ' + both_(o).replace(/\n/g, ' / '); }))
          .setRequired(true);
        form.addParagraphTextItem()
          .setTitle(it.id + '  Discussion notes and reasons')
          .setHelpText('Short notes are fine. If you chose F, please specify.');
      });
    });
    make(t.tec_id, 2, function (form) {
      form.setDescription([L.work2, L.work2_lead, L.comment_prompt].map(both_).join('\n\n'));
      for (var n = 1; n <= MAX_ACTIONS; n++) {
        form.addParagraphTextItem().setTitle(n + '.  ' + both_(L.act_what)).setRequired(n === 1);
        form.addTextItem().setTitle(n + '.  ' + both_(L.act_who));
        form.addTextItem().setTitle(n + '.  ' + both_(L.act_when));
        form.addTextItem().setTitle(n + '.  ' + both_(L.act_items)).setHelpText('4.1 - 4.9');
      }
    });
  });
}

/* 本番の前に：練習のデータを片づける。
   回答とアクションは、消す前に「控え_…」という隠しタブに写す（まちがえて実行しても戻せる）。 */
function setup3_clearPractice() {
  withLock_(function () {
    var ss = SpreadsheetApp.getActive();
    var stamp = Utilities.formatDate(new Date(), ss.getSpreadsheetTimeZone(), 'MMdd_HHmmss');
    [TAB.answers, TAB.actions].forEach(function (name) {
      if (sheet_(name).getLastRow() > 1) sheet_(name).copyTo(ss).setName('控え_' + name + '_' + stamp).hideSheet();
    });
    SpreadsheetApp.flush();
    [TAB.answers, TAB.actions, TAB.devices].forEach(function (name) {
      var sh = sheet_(name), last = sh.getLastRow();
      if (last > 1) sh.getRange(2, 1, last - 1, sh.getLastColumn()).clearContent();
    });
    [TAB.submits, TAB.submits2].forEach(function (name) {
      var sub = sheet_(name);
      if (sub.getLastRow() > 1) sub.getRange(2, 2, sub.getLastRow() - 1, 2).clearContent();
    });
    writeState_({ work: 1, revealed: false, focus: '' });
  });
  rows_(TAB.tec).forEach(function (t) { if (t.tec_id) bump_(t.tec_id); });
  Logger.log('練習のデータを片づけました。公開を取り消し、ワーク1に戻しました。控えは、隠しタブ「控え_…」にあります。');
}

/* ---------- 入口（ブラウザから呼ばれる） ---------- */

function doGet(e) {
  var p = (e && e.parameter) || {};
  try {
    switch (p.action) {
      case 'boot':  return json_(boot_());
      case 'check': return json_(check_());
      case 'tec':   return json_(tecNow_(p));
      case 'screen': return json_(screen_());
      default:      return json_({ ok: true, version: APP_VERSION });
    }
  } catch (err) {
    return json_({ ok: false, error: String(err && err.message || err) });
  }
}

/* 画面を開いたときに1回だけ読むもの。
   英語はいつも返す。クメール語は、チェック済みか、テストモードのときだけ返す。 */
function boot_() {
  var test = isTestMode_();
  var labels = {};
  texts_(TAB.labels, 'key', 'en', 'km', test).forEach(function (l) { labels[l.id] = { en: l.en, km: l.km }; });
  return {
    ok: true, version: APP_VERSION, testMode: test, work: state_().work, maxActions: MAX_ACTIONS,
    tecs: rows_(TAB.tec).filter(function (t) { return t.tec_id; })
      .map(function (t) { return { id: t.tec_id, en: t.name_en, km: t.name_km, active: truthy_(t.active) }; }),
    items: texts_(TAB.items, 'item_id', 'text_en', 'text_km', test),
    options: texts_(TAB.options, 'code', 'text_en', 'text_km', test)
      .map(function (o) { return { code: o.id, en: o.en, km: o.km }; }),
    labels: labels
  };
}

/* 準備ができているかの確認（合言葉や鍵そのものは返しません） */
function check_() {
  var ss = SpreadsheetApp.getActive();
  var props = PropertiesService.getScriptProperties();
  var missing = Object.keys(TAB).map(function (k) { return TAB[k]; })
    .filter(function (name) { return !ss.getSheetByName(name); });
  var unchecked = 0;
  [[TAB.items, 'item_id'], [TAB.options, 'code'], [TAB.labels, 'key']].forEach(function (t) {
    if (missing.indexOf(t[0]) >= 0) return;
    unchecked += rows_(t[0]).filter(function (r) { return r[t[1]] && !truthy_(r.native_checked); }).length;
  });
  return {
    ok: missing.length === 0, version: APP_VERSION, missingTabs: missing, unchecked: unchecked,
    adminPassIsSet: !!props.getProperty('ADMIN_PASS'),
    viewKeyIsSet: !!props.getProperty('VIEW_KEY'),
    testMode: isTestMode_()
  };
}

function doPost(e) {
  try {
    var b = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    switch (b.action) {
      case 'saveAnswer':  return json_(saveAnswer_(b));
      case 'saveAction':  return json_(saveAction_(b));
      case 'translate':   return json_(translateLatest_(b));
      case 'submit':      return json_(submit_(b));
      case 'adminBoot':   return json_(adminBoot_(b));
      case 'dash':        return json_(dash_(b));
      case 'unlock':      return json_(unlock_(b));
      case 'setState':    return json_(setState_(b));
      default:            return json_({ ok: false, error: 'unknown action' });
    }
  } catch (err) {
    return json_({ ok: false, error: String(err && err.message || err) });
  }
}

/* ---------- 回答の読み書き ---------- */

/* 1つのTECのいまの内容（運営用。日本語訳や記入者の名前も入る）。
   書き込みのたびに番号（v.TEC）が変わるので、古い内容を返すことはない */
function tecData_(tec) {
  var cache = CacheService.getScriptCache();
  var key = 'tec.' + tec + '.' + (cache.get('v.' + tec) || '0');
  var hit = cache.get(key);
  if (hit) return JSON.parse(hit);
  var out = { items: {}, actions: {}, name: '', last: 0, submitted: false, submitted2: false };
  rows_(TAB.answers).forEach(function (r) {
    if (r.tec !== tec || !r.answer_id) return;
    out.items[String(r.item_id)] = {      /* 同じ項目は、後の行が有効 */
      o: String(r.option), r: clean_(r.reason_original), lang: r.lang, en: clean_(r.reason_en),
      km: clean_(r.reason_km), ja: clean_(r.reason_ja), st: r.translate_status
    };
    if (r.recorder_name) out.name = clean_(r.recorder_name);
    out.last = Math.max(out.last, time_(r.timestamp));
  });
  rows_(TAB.actions).forEach(function (r) {
    if (r.tec !== tec || !r.action_id) return;
    function f(name, short) {
      var t = clean_(r[name]);
      return { r: t, lang: t.trim() ? lang_(t) : '', en: clean_(r[short + '_en']), km: clean_(r[short + '_km']), ja: clean_(r[short + '_ja']) };
    }
    var a = { w: f('what', 'what'), p: f('who', 'who'), t: f('by_when', 'when'),
              i: String(r.related_items || '').split(/,\s*/).filter(String), st: r.translate_status };
    /* 全部空にしたアクションは、ないものとして扱う */
    if (a.w.r.trim() || a.p.r.trim() || a.t.r.trim() || a.i.length) out.actions[r.slot] = a;
    else delete out.actions[r.slot];
    if (r.recorder_name) out.name = clean_(r.recorder_name);
    out.last = Math.max(out.last, time_(r.timestamp));
  });
  out.submitted = isSubmitted_(tec, 1);
  out.submitted2 = isSubmitted_(tec, 2);
  try { cache.put(key, JSON.stringify(out), 20); } catch (e) { /* 大きすぎるときは覚えない */ }
  return out;
}

/* 参加者用。device を付けて呼ばれたら「入力画面を開いている端末」として数える */
function tecNow_(p) {
  if (!tecOk_(p.tec)) return { ok: false, error: 'unknown tec' };
  var d = tecData_(p.tec);
  var items = {};
  Object.keys(d.items).forEach(function (k) { items[k] = plainAnswer_(d.items[k]); });
  return { ok: true, tec: p.tec, work: state_().work, items: items, actions: plainActions_(d.actions),
           submitted: d.submitted, submitted2: d.submitted2,
           others: p.device ? beat_(p.tec, String(p.device).slice(0, 60)) : 0 };
}

/* 参加者と投影に渡す形（日本語訳は入れない） */
function plainAnswer_(x) { return { o: x.o, r: x.r, lang: x.lang, en: x.en, km: x.km, st: x.st }; }
function plainActions_(all) {
  var out = {};
  function f(x) { return { r: x.r, lang: x.lang, en: x.en, km: x.km }; }
  Object.keys(all).sort().forEach(function (k) {
    var a = all[k];
    out[k] = { w: f(a.w), p: f(a.p), t: f(a.t), i: a.i, st: a.st };
  });
  return out;
}

/* 入力画面を開いている端末。15秒以内に知らせが来たものだけを数える */
var ALIVE_MS = 15000;
function alive_(tec) {
  var m = JSON.parse(CacheService.getScriptCache().get('dev.' + tec) || '{}'), now = Date.now();
  Object.keys(m).forEach(function (k) { if (now - m[k] > ALIVE_MS) delete m[k]; });
  return m;
}
function beat_(tec, device) {
  var m = alive_(tec), isNew = !m[device];
  m[device] = Date.now();
  CacheService.getScriptCache().put('dev.' + tec, JSON.stringify(m), 60);
  if (isNew) noteDevice_(tec, device);
  return Object.keys(m).length - 1;
}
/* 「入力中の端末」タブには、新しく開いたときだけ書く（毎回書くと遅くなるため） */
function noteDevice_(tec, device) {
  try {
    withLock_(function () {
      var sh = sheet_(TAB.devices), v = sh.getDataRange().getValues();
      for (var i = 1; i < v.length; i++) {
        if (v[i][0] === tec && String(v[i][1]) === device) { sh.getRange(i + 1, 3).setValue(new Date()); return; }
      }
      append_(TAB.devices, [tec, device, new Date()]);
    });
  } catch (e) { /* 記録できなくても、入力は止めない */ }
}

/* ---------- 確定 ---------- */

function submitTab_(work) { return Number(work) === 2 ? TAB.submits2 : TAB.submits; }
function isSubmitted_(tec, work) {
  return rows_(submitTab_(work)).some(function (r) { return r.tec === tec && r.submitted_at && !r.unlocked_at; });
}
function writeSubmit_(tec, work, submittedAt, unlockedAt) {
  var sh = sheet_(submitTab_(work)), v = sh.getDataRange().getValues();
  for (var i = 1; i < v.length; i++) {
    if (v[i][0] !== tec) continue;
    if (submittedAt) sh.getRange(i + 1, 2).setValue(submittedAt);
    sh.getRange(i + 1, 3).setValue(unlockedAt || '');
    return;
  }
  append_(submitTab_(work), [tec, submittedAt || '', unlockedAt || '']);
}

/* まだの項目：選んでいない、または F で記述がない */
function missing_(data, work) {
  if (Number(work) === 2) {
    /* ワーク2：「何をするか」のないアクション。1つも書いていなければ a1 */
    var ks = Object.keys(data.actions).sort();
    return ks.length ? ks.filter(function (k) { return !data.actions[k].w.r.trim(); }) : ['a1'];
  }
  return rows_(TAB.items).map(function (r) { return String(r.item_id); }).filter(function (id) {
    if (!id) return false;
    var a = data.items[id];
    return !a || !a.o || (a.o === 'F' && !a.r.trim());
  });
}

function submit_(b) {
  if (!tecOk_(b.tec)) return { ok: false, error: 'unknown tec' };
  return withLock_(function () {
    if (isSubmitted_(b.tec, b.work)) return { ok: true, submitted: true };
    var m = missing_(tecData_(b.tec), b.work);
    if (m.length) return { ok: true, submitted: false, missing: m };
    writeSubmit_(b.tec, b.work, new Date(), '');
    bump_(b.tec);
    return { ok: true, submitted: true };
  });
}

/* 確定の取り消し（Kinさんだけ） */
function unlock_(b) {
  if (role_(b) !== 'super') return deny_();
  if (!tecOk_(b.tec)) return { ok: false, error: 'unknown tec' };
  return withLock_(function () {
    if (isSubmitted_(b.tec, b.work)) { writeSubmit_(b.tec, b.work, null, new Date()); bump_(b.tec); }
    return { ok: true };
  });
}

/* ---------- 公開と投影 ---------- */

function state_() {
  var r = rows_(TAB.state)[0] || {};
  return { work: Number(r.work) === 2 ? 2 : 1, revealed: truthy_(r.revealed), focus: String(r.focus_item || '') };
}
function writeState_(s) {
  var range = sheet_(TAB.state).getRange(2, 1, 1, 4);
  range.setNumberFormats([['General', '@', 'yyyy-mm-dd hh:mm:ss', '0']]);
  range.setValues([[s.revealed, s.focus, new Date(), s.work]]);
}

/* ワークの切り替え、公開・取り消し、投影する項目の選択（Kinさんだけ）。
   focus は、空なら全体、ワーク1では項目の番号、ワーク2ではTECの名前 */
function setState_(b) {
  if (role_(b) !== 'super') return deny_();
  return withLock_(function () {
    var s = state_();
    if ((b.work === 1 || b.work === 2) && b.work !== s.work) {
      s.work = b.work; s.revealed = false; s.focus = '';   /* 切り替えた直後は、いつも公開前から */
    }
    if (typeof b.revealed === 'boolean') s.revealed = b.revealed;
    if (typeof b.focus === 'string') {
      var ok = !b.focus || (s.work === 2 ? rows_(TAB.tec).some(function (r) { return r.tec_id === b.focus; })
        : rows_(TAB.items).some(function (r) { return String(r.item_id) === b.focus; }));
      if (!ok) return { ok: false, error: 'bad item' };
      s.focus = b.focus;
    }
    writeState_(s);
    return { ok: true, state: s };
  });
}

/* 投影画面（ログインなし）。公開の前は、回答の中身をいっさい返さない。
   公開の後も、中身を返すのは、いまのワークを確定したTECだけ */
function screen_() {
  var s = state_();
  return {
    ok: true, work: s.work, revealed: s.revealed, focus: s.revealed ? s.focus : '',
    tecs: rows_(TAB.tec).filter(function (t) { return t.tec_id; }).map(function (t) {
      var d = tecData_(t.tec_id), st = status_(t, d, s.work), out = { id: t.tec_id, status: st };
      if (s.revealed && st === 'status_not_started') out.status = 'no_response';
      if (s.revealed && st === 'status_submitted') {
        if (s.work === 2) out.actions = plainActions_(d.actions);
        else {
          out.items = {};
          Object.keys(d.items).forEach(function (k) { out.items[k] = plainAnswer_(d.items[k]); });
        }
      }
      return out;
    })
  };
}

function status_(t, d, work) {
  var two = work === 2;
  return !truthy_(t.active) ? 'no_response' : (two ? d.submitted2 : d.submitted) ? 'status_submitted'
    : Object.keys(two ? d.actions : d.items).length ? 'status_in_progress' : 'status_not_started';
}

/* ---------- Kin画面・運営の閲覧画面 ---------- */

/* super：名前＋合言葉（Kinさん）、view：運営用リンクの鍵、''：入れない。
   名前は Kin。変えたいときだけ、スクリプト プロパティに ADMIN_NAME を足す */
function role_(b) {
  var p = PropertiesService.getScriptProperties();
  var pass = p.getProperty('ADMIN_PASS'), key = p.getProperty('VIEW_KEY');
  var name = (p.getProperty('ADMIN_NAME') || 'Kin').trim().toLowerCase();
  if (pass && String(b.pass || '') === pass && String(b.name || '').trim().toLowerCase() === name) return 'super';
  if (key && String(b.key || '') === key) return 'view';
  return '';
}
function deny_() { Utilities.sleep(700); return { ok: false, error: 'denied' }; }

/* 入ったときに1回だけ読む：3つの言葉の文 */
function adminBoot_(b) {
  var role = role_(b);
  if (!role) return deny_();
  var labels = {};
  function row(r, en, ja, km) { return { en: String(r[en] || ''), ja: String(r[ja] || ''), km: String(r[km] || '') }; }
  rows_(TAB.labels).forEach(function (r) { if (r.key) labels[r.key] = row(r, 'en', 'ja', 'km'); });
  return {
    ok: true, role: role, version: APP_VERSION, labels: labels,
    items: rows_(TAB.items).filter(function (r) { return r.item_id !== ''; }).map(function (r) {
      var o = row(r, 'text_en', 'text_ja', 'text_km'); o.id = String(r.item_id); return o;
    })
  };
}

/* 3秒ごとに読む：各TECの進み具合と内容 */
function dash_(b) {
  var role = role_(b);
  if (!role) return deny_();
  var c = check_(), s = state_();
  return {
    ok: true, role: role, state: s, testMode: c.testMode, unchecked: c.unchecked,
    tecs: rows_(TAB.tec).filter(function (t) { return t.tec_id; }).map(function (t) {
      var d = tecData_(t.tec_id), active = truthy_(t.active);
      return {
        id: t.tec_id, active: active, items: d.items, actions: d.actions, name: d.name, last: d.last,
        missing: missing_(d, s.work), devices: Object.keys(alive_(t.tec_id)).length,
        status: status_(t, d, s.work)
      };
    })
  };
}

/* 回答を保存（いつも行を足す。前の行は消さない） */
function saveAnswer_(b) {
  if (!tecOk_(b.tec)) return { ok: false, error: 'unknown tec' };
  var item = String(b.item || ''), option = String(b.option || '');
  if (!/^4\.[1-9]$/.test(item) || !/^[A-F]$/.test(option) || !b.id) return { ok: false, error: 'bad answer' };
  var reason = String(b.reason || '').slice(0, 5000);
  return withLock_(function () {
    if (isSubmitted_(b.tec, 1)) return { ok: true, locked: true };   /* 確定の後は変えられない */
    var last = null, dup = false;
    rows_(TAB.answers).forEach(function (r) {
      if (String(r.answer_id) === String(b.id)) dup = true;
      if (r.tec === b.tec && String(r.item_id) === item) last = r;
    });
    if (dup) return { ok: true };      /* 電波が戻ったときの再送は、1回だけ数える */
    /* 理由が変わっていなければ、前の翻訳をそのまま使う */
    var same = last && clean_(last.reason_original) === reason;
    var tr = !reason.trim() ? ['', '', '', '', 'empty']
      : same ? [last.lang, clean_(last.reason_en), clean_(last.reason_km), clean_(last.reason_ja), last.translate_status]
      : ['', '', '', '', 'pending'];
    append_(TAB.answers, [String(b.id), new Date(), b.tec, item, option, reason].concat(tr,
      [String(b.name || '').slice(0, 100), String(b.device || '').slice(0, 60)]));
    bump_(b.tec);
    return { ok: true };
  });
}

/* ワーク2のアクションを保存（いつも行を足す。枠 a1〜a5 ごとに、後の行が有効） */
function saveAction_(b) {
  if (!tecOk_(b.tec)) return { ok: false, error: 'unknown tec' };
  var slot = String(b.slot || '');
  if (!/^a[1-9]$/.test(slot) || Number(slot.slice(1)) > MAX_ACTIONS || !b.id) return { ok: false, error: 'bad action' };
  var text = [String(b.what || '').slice(0, 2000), String(b.who || '').slice(0, 300), String(b.when || '').slice(0, 300)];
  var items = (Array.isArray(b.items) ? b.items : []).map(String).filter(function (x) { return /^4\.[1-9]$/.test(x); }).sort();
  return withLock_(function () {
    if (isSubmitted_(b.tec, 2)) return { ok: true, locked: true };
    var last = null, dup = false;
    rows_(TAB.actions).forEach(function (r) {
      if (String(r.action_id) === String(b.id)) dup = true;
      if (r.tec === b.tec && r.slot === slot) last = r;
    });
    if (dup) return { ok: true };
    /* 文が変わっていなければ、前の翻訳をそのまま使う */
    var same = last && actionText_(last).join('\n') === text.join('\n');
    var tr = same ? ACTION_TR.map(function (c) { return clean_(last[c]); }).concat(last.translate_status)
      : ACTION_TR.map(function () { return ''; }).concat(text.join('').trim() ? 'pending' : 'empty');
    append_(TAB.actions, [String(b.id), new Date(), b.tec, slot].concat(text, items.join(', '), tr,
      [String(b.name || '').slice(0, 100), String(b.device || '').slice(0, 60)]));
    bump_(b.tec);
    return { ok: true };
  });
}
var ACTION_TR = ['what_en', 'who_en', 'when_en', 'what_km', 'who_km', 'when_km', 'what_ja', 'who_ja', 'when_ja'];
function actionText_(r) { return [clean_(r.what), clean_(r.who), clean_(r.by_when)]; }

/* いちばん新しい理由（item が a1〜a5 ならアクション）を翻訳して、同じ行に書き足す */
function translateLatest_(b) {
  if (!tecOk_(b.tec)) return { ok: false, error: 'unknown tec' };
  var isA = /^a\d$/.test(String(b.item)), tab = isA ? TAB.actions : TAB.answers;
  function source(r) { return isA ? actionText_(r) : [clean_(r.reason_original)]; }
  function latest() {
    var found = null;
    rows_(tab).forEach(function (r, i) {
      if (r.tec === b.tec && String(isA ? r.slot : r.item_id) === String(b.item)) found = { row: i + 2, r: r };
    });
    return found;
  }
  var t = latest();
  if (!t) return { ok: true, status: 'none' };
  if (t.r.translate_status === 'ok' || t.r.translate_status === 'empty') return { ok: true, status: t.r.translate_status };
  var text = source(t.r);
  /* 時間がかかるので、順番待ちの外で行う */
  var tr = text.map(function (x) { return x.trim() ? translate_(x) : { lang: '', en: '', km: '', ja: '', status: 'ok' }; });
  var status = tr.every(function (x) { return x.status === 'ok'; }) ? 'ok' : tr.some(function (x) { return x.status === 'failed'; }) ? 'failed' : 'partial';
  return withLock_(function () {
    var now = latest();
    if (!now || source(now.r).join('\n') !== text.join('\n')) return { ok: true, status: 'pending' };   /* その間に書き直された */
    var row = isA ? [].concat(tr.map(function (x) { return x.en; }), tr.map(function (x) { return x.km; }), tr.map(function (x) { return x.ja; }), status)
      : [tr[0].lang, tr[0].en, tr[0].km, tr[0].ja, status];
    sheet_(tab).getRange(now.row, isA ? 9 : 7, 1, row.length).setValues([row.map(safe_)]);
    bump_(b.tec);
    return { ok: true, status: status };
  });
}

/* 英語⇄クメール語、それに日本語（Kinさん用）。失敗しても原文は残る */
function translate_(text) {
  var r = { lang: lang_(text), en: '', km: '', ja: '', status: 'ok' };
  var ng = 0;
  ['en', 'km', 'ja'].forEach(function (to) {
    if (to === r.lang) { r[to] = text; return; }
    try { r[to] = LanguageApp.translate(text, r.lang, to); } catch (e) { ng++; }
  });
  if (ng) r.status = ng === 2 ? 'failed' : 'partial';
  return r;
}

function lang_(text) {
  return /[\u1780-\u17FF]/.test(text) ? 'km' : /[\u3040-\u30FF\u4E00-\u9FFF]/.test(text) ? 'ja' : 'en';
}

/* Apps Script の画面で実行して、翻訳が使えるか確かめる用 */
function testTranslate() {
  Logger.log(JSON.stringify(translate_('We need to adjust the schedule for making videos.')));
}

/* ---------- 道具 ---------- */

/* 内容が変わったことを全員に知らせる。先にスプシへ書き終えてから番号を変える */
function bump_(tec) {
  SpreadsheetApp.flush();
  CacheService.getScriptCache().put('v.' + tec, Utilities.getUuid(), 21600);
}

function time_(v) { return v instanceof Date ? v.getTime() : 0; }

function tecOk_(tec) {
  return rows_(TAB.tec).some(function (t) { return t.tec_id === tec && truthy_(t.active); });
}

/* 同時に書いても上書きし合わないよう、順番待ちをする */
function withLock_(fn) {
  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try { var out = fn(); SpreadsheetApp.flush(); return out; }
  finally { lock.releaseLock(); }
}

/* いちばん下に1行足す。文字は文字のまま入れる（日付や数に変えさせない） */
function append_(tab, row) {
  var sh = sheet_(tab);
  var at = sh.getLastRow() + 1;
  if (at > sh.getMaxRows()) sh.insertRowsAfter(sh.getMaxRows(), 200);
  var range = sh.getRange(at, 1, 1, row.length);
  range.setNumberFormats([row.map(function (v) { return v instanceof Date ? 'yyyy-mm-dd hh:mm:ss' : '@'; })]);
  range.setValues([row.map(safe_)]);
}

/* 「=」「+」「-」で始まる文が計算式にならないよう、見えない文字を先頭に付ける。読むときに外す */
function safe_(v) { return typeof v === 'string' && /^[=+\-]/.test(v) ? '\u200B' + v : v; }
function clean_(v) { return String(v == null ? '' : v).replace(/^\u200B/, ''); }

/* 文のタブを読む。showUnchecked が false なら、未チェックのクメール語は空にする */
function texts_(tab, idCol, enCol, kmCol, showUnchecked) {
  return rows_(tab).filter(function (r) { return r[idCol] !== ''; }).map(function (r) {
    return { id: String(r[idCol]), en: String(r[enCol] || ''),
             km: (showUnchecked || truthy_(r.native_checked)) ? String(r[kmCol] || '') : '' };
  });
}

function both_(o) { return o.km ? o.km + '\n' + o.en : o.en; }

function isTestMode_() {
  return truthy_(PropertiesService.getScriptProperties().getProperty('TEST_MODE'));
}

function sheet_(name) {
  var sh = SpreadsheetApp.getActive().getSheetByName(name);
  if (!sh) throw new Error('タブがありません: ' + name);
  return sh;
}

/* タブを「見出し名 → 値」の形の一覧にする */
function rows_(name) {
  var values = sheet_(name).getDataRange().getValues();
  var head = values.shift() || [];
  return values.map(function (row) {
    var o = {};
    head.forEach(function (h, i) { if (h) o[String(h).trim()] = row[i]; });
    return o;
  });
}

function truthy_(v) { return v === true || String(v).trim().toLowerCase() === 'true'; }

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
