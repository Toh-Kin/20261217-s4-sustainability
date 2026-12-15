/* =====================================================================
   S4 Sustainability Assessment（2026-12-17）用 Apps Script
   - スプシ「20261217_PM_Sustainability assessment」の
     「拡張機能 → Apps Script」に貼り付けて使います。
   - 合言葉や鍵はここに書きません。「プロジェクトの設定 → スクリプト プロパティ」に
     ADMIN_PASS / VIEW_KEY / TEST_MODE という名前で入れます（手順書を参照）。
   ===================================================================== */

var APP_VERSION = 'v0.2（第1段階）';

var TAB = {
  tec: 'TEC',
  items: '問い',
  options: '選択肢',
  labels: '文言',
  state: '状態',
  answers: '回答',
  comments: '追加コメント',
  submits: '確定',
  devices: '入力中の端末',
  latest: '最新回答（集計用）'
};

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

/* 予備案：TECごとに1つ、Google フォームを作る。リンクは「予備フォーム」タブに入る。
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

  rows_(TAB.tec).filter(function (t) { return truthy_(t.active); }).forEach(function (t) {
    var form = FormApp.create('S-TEC Sustainability Assessment - ' + t.tec_id);
    form.setDescription([L.intro_main, L.intro_note, L.intro_setup].map(both_).join('\n\n'));
    /* 組織の外の参加者も、ログインなしで答えられるようにする */
    try { form.setRequireLogin(false); } catch (e) { Logger.log('ログイン設定は手で確認してください: ' + e.message); }
    items.forEach(function (it) {
      form.addMultipleChoiceItem()
        .setTitle(it.id + '  ' + both_(it))
        .setChoiceValues(options.map(function (o) { return o.id + '. ' + both_(o).replace(/\n/g, ' / '); }))
        .setRequired(true);
      form.addParagraphTextItem()
        .setTitle(it.id + '  Discussion notes and reasons')
        .setHelpText('Short notes are fine. If you chose F, please specify.');
    });
    form.addParagraphTextItem().setTitle(both_(L.comment_title)).setHelpText(both_(L.comment_prompt));
    form.setDestination(FormApp.DestinationType.SPREADSHEET, ss.getId());
    try { form.setPublished(true); } catch (e) { Logger.log('公開設定は手で確認してください: ' + e.message); }
    out.appendRow([t.tec_id, new Date(), form.getPublishedUrl(), form.getEditUrl()]);
    Logger.log(t.tec_id + ': ' + form.getPublishedUrl());
  });
}

/* ---------- 入口（ブラウザから呼ばれる） ---------- */

function doGet(e) {
  var p = (e && e.parameter) || {};
  try {
    switch (p.action) {
      case 'boot':  return json_(boot_());
      case 'check': return json_(check_());
      case 'tec':   return json_(tecNow_(p.tec));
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
    ok: true, version: APP_VERSION, testMode: test,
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
      case 'saveComment': return json_(saveComment_(b));
      case 'translate':   return json_(translateLatest_(b));
      default:            return json_({ ok: false, error: 'unknown action' });
    }
  } catch (err) {
    return json_({ ok: false, error: String(err && err.message || err) });
  }
}

/* ---------- 回答の読み書き ---------- */

/* 1つのTECの、いまの回答と追加コメント（3秒だけ覚えておく） */
function tecNow_(tec) {
  if (!tecOk_(tec)) return { ok: false, error: 'unknown tec' };
  var cache = CacheService.getScriptCache();
  var hit = cache.get('tec.' + tec);
  if (hit) return JSON.parse(hit);
  var items = {};
  rows_(TAB.answers).forEach(function (r) {
    if (r.tec !== tec || !r.answer_id) return;
    items[String(r.item_id)] = {      /* 同じ項目は、後の行が有効 */
      o: String(r.option), r: clean_(r.reason_original), lang: r.lang,
      en: clean_(r.reason_en), km: clean_(r.reason_km), st: r.translate_status
    };
  });
  var comment = null;
  rows_(TAB.comments).forEach(function (r) {
    if (r.tec !== tec) return;
    comment = { r: clean_(r.text_original), lang: r.lang, en: clean_(r.text_en), km: clean_(r.text_km), st: r.translate_status };
  });
  var out = { ok: true, tec: tec, items: items, comment: comment };
  try { cache.put('tec.' + tec, JSON.stringify(out), 3); } catch (e) { /* 大きすぎるときは覚えない */ }
  return out;
}

/* 回答を保存（いつも行を足す。前の行は消さない） */
function saveAnswer_(b) {
  if (!tecOk_(b.tec)) return { ok: false, error: 'unknown tec' };
  var item = String(b.item || ''), option = String(b.option || '');
  if (!/^4\.[1-9]$/.test(item) || !/^[A-F]$/.test(option) || !b.id) return { ok: false, error: 'bad answer' };
  var reason = String(b.reason || '').slice(0, 5000);
  return withLock_(function () {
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
    CacheService.getScriptCache().remove('tec.' + b.tec);
    return { ok: true };
  });
}

/* 追加コメントを保存（TECに1つ。同じ文なら行を足さない） */
function saveComment_(b) {
  if (!tecOk_(b.tec)) return { ok: false, error: 'unknown tec' };
  var text = String(b.text || '').slice(0, 5000);
  return withLock_(function () {
    var last = null;
    rows_(TAB.comments).forEach(function (r) { if (r.tec === b.tec) last = r; });
    if (clean_(last ? last.text_original : '') === text) return { ok: true };
    append_(TAB.comments, [new Date(), b.tec, text, '', '', '', '', text.trim() ? 'pending' : 'empty']);
    CacheService.getScriptCache().remove('tec.' + b.tec);
    return { ok: true };
  });
}

/* いちばん新しい理由（item が 'comment' なら追加コメント）を翻訳して、同じ行に書き足す */
function translateLatest_(b) {
  if (!tecOk_(b.tec)) return { ok: false, error: 'unknown tec' };
  var isC = b.item === 'comment';
  var tab = isC ? TAB.comments : TAB.answers;
  var col = isC ? 'text_original' : 'reason_original';
  function latest() {
    var found = null;
    rows_(tab).forEach(function (r, i) {
      if (r.tec === b.tec && (isC || String(r.item_id) === String(b.item))) found = { row: i + 2, r: r };
    });
    return found;
  }
  var t = latest();
  if (!t) return { ok: true, status: 'none' };
  if (t.r.translate_status === 'ok' || t.r.translate_status === 'empty') return { ok: true, status: t.r.translate_status };
  var text = clean_(t.r[col]);
  var tr = translate_(text);           /* 時間がかかるので、順番待ちの外で行う */
  return withLock_(function () {
    var now = latest();
    if (!now || clean_(now.r[col]) !== text) return { ok: true, status: 'pending' };   /* その間に書き直された */
    sheet_(tab).getRange(now.row, isC ? 4 : 7, 1, 5)
      .setValues([[tr.lang, tr.en, tr.km, tr.ja, tr.status].map(safe_)]);
    CacheService.getScriptCache().remove('tec.' + b.tec);
    return { ok: true, status: tr.status };
  });
}

/* 英語⇄クメール語、それに日本語（Kinさん用）。失敗しても原文は残る */
function translate_(text) {
  var r = { lang: 'en', en: '', km: '', ja: '', status: 'ok' };
  if (/[\u1780-\u17FF]/.test(text)) r.lang = 'km';
  else if (/[\u3040-\u30FF\u4E00-\u9FFF]/.test(text)) r.lang = 'ja';
  var ng = 0;
  ['en', 'km', 'ja'].forEach(function (to) {
    if (to === r.lang) { r[to] = text; return; }
    try { r[to] = LanguageApp.translate(text, r.lang, to); } catch (e) { ng++; }
  });
  if (ng) r.status = ng === 2 ? 'failed' : 'partial';
  return r;
}

/* Apps Script の画面で実行して、翻訳が使えるか確かめる用 */
function testTranslate() {
  Logger.log(JSON.stringify(translate_('We need to adjust the schedule for making videos.')));
}

/* ---------- 道具 ---------- */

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
