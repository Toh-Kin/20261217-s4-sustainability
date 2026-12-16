/* ═══════════════ 設定 ═══════════════
   書き換えるのは gas の1行だけです。
   Apps Script の「デプロイ」で出てきたウェブアプリの URL（…/exec で終わるもの）を、
   "" の間に貼ります。
   合言葉や鍵はここには書きません（Apps Script の「スクリプト プロパティ」に入れます）。 */
window.S4_CONFIG = {
  gas: "https://script.google.com/macros/s/AKfycbyCHyEa-mcktHi9GGw-DnXzoOT9MxlP1bGjB99cguH_lIW6zbK9VvP6HzegC3Z_ASj_/exec",
  gasVersion: "v0.7（ワーク2の欄を整理）",   /* この画面に合う Apps Script の版。接続テストとKin画面が見くらべる */
  pollSec: 3          /* 各画面が状態を読みに行く間隔（秒） */
};
