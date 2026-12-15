/* =====================================================================
   S4 Sustainability Assessment（2026-12-17）用 Apps Script
   - スプシ「20261217_PM_Sustainability assessment」の
     「拡張機能 → Apps Script」に貼り付けて使います。
   - 合言葉や鍵はここに書きません。「プロジェクトの設定 → スクリプト プロパティ」に
     ADMIN_PASS / VIEW_KEY / TEST_MODE という名前で入れます（手順書を参照）。
   ===================================================================== */

var APP_VERSION = 'v0.1（第0段階）';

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
        .setTitle(it.id + '  Reason')
        .setHelpText('Optional for A-E. If you chose F, please specify.');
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

/* ---------- 道具 ---------- */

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
