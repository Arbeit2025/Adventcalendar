'use strict';
// index.html 内の LOGIC-START..LOGIC-END を抽出して純粋ロジックを検証する
const fs = require('fs');
const path = require('path');
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const m = html.match(/\/\/ LOGIC-START([\s\S]*?)\/\/ LOGIC-END/);
if (!m) { console.error('FAIL: LOGIC block not found'); process.exit(1); }
const api = new Function(m[1] +
  '; return { PRESETS, isUnlocked, daysUntilChristmas, openedCount,' +
  ' sanitizeCustom, serializeExport, parseImport, effectiveContent };')();
const { PRESETS, isUnlocked, daysUntilChristmas, openedCount,
  sanitizeCustom, serializeExport, parseImport, effectiveContent } = api;

let failures = 0;
function eq(actual, expected, label) {
  const a = JSON.stringify(actual), e = JSON.stringify(expected);
  if (a === e) console.log('ok - ' + label);
  else { failures++; console.error(`FAIL - ${label}: got ${a}, want ${e}`); }
}
function ok(cond, label) {
  if (cond) console.log('ok - ' + label);
  else { failures++; console.error('FAIL - ' + label); }
}
const D = (y, mo, d) => new Date(y, mo - 1, d);

// プリセット
eq(PRESETS.length, 25, 'プリセットは25日分');
eq(PRESETS.map(p => p.day), Array.from({ length: 25 }, (_, i) => i + 1), 'dayは1..25');
ok(PRESETS.every(p => p.title && p.body && p.type), '全日タイトル・本文・種別あり');
ok(new Set(PRESETS.map(p => p.type)).size >= 4, '種別にバリエーションがある');
ok(PRESETS.filter(p => p.type === 'クイズ').every(p => p.answer), 'クイズには答えがある');

// 開封可否
eq(isUnlocked(1, D(2026, 12, 1), false), true, '12/1に1日は開けられる');
eq(isUnlocked(2, D(2026, 12, 1), false), false, '12/1に2日はまだ開けられない');
eq(isUnlocked(1, D(2026, 12, 25), false), true, '過ぎた日は開け直せる');
eq(isUnlocked(25, D(2026, 12, 25), false), true, '12/25に25日は開けられる');
eq(isUnlocked(1, D(2026, 11, 30), false), false, '11月は開けられない');
eq(isUnlocked(1, D(2026, 6, 15), false), false, '6月は開けられない');
eq(isUnlocked(25, D(2026, 6, 15), true), true, 'プレビューなら12月以外でも開けられる');
eq(isUnlocked(10, D(2026, 12, 3), true), true, 'プレビューなら未来日も開けられる');

// カウントダウン
eq(daysUntilChristmas(D(2026, 12, 25)), 0, '12/25は0日');
eq(daysUntilChristmas(D(2026, 12, 24)), 1, '12/24はあと1日');
eq(daysUntilChristmas(D(2026, 12, 1)), 24, '12/1はあと24日');
eq(daysUntilChristmas(D(2026, 12, 26)), 364, '12/26は翌年まで364日（2027年はうるう年でない）');
eq(daysUntilChristmas(D(2026, 1, 1)), 358, '1/1から12/25まで358日');

// 開封カウント
eq(openedCount([1, 2, 3]), 3, '開封数3');
eq(openedCount([1, 1, 2]), 2, '重複は数えない');
eq(openedCount([0, 26, 5]), 1, '範囲外は数えない');
eq(openedCount([]), 0, '空は0');
eq(openedCount(null), 0, 'nullは0');

// 編集データの検証・保存/復元
eq(sanitizeCustom({ days: { 3: { title: ' A ', body: ' B ' } } }), { 3: { title: 'A', body: 'B' } }, '前後空白を除去');
eq(sanitizeCustom({ days: { 0: { title: 'x', body: 'y' }, 26: { title: 'x', body: 'y' } } }), {}, '範囲外の日は捨てる');
eq(sanitizeCustom({ days: { 5: { title: '', body: '' } } }), {}, '空の項目は捨てる');
eq(sanitizeCustom(null), {}, 'nullは空');
eq(sanitizeCustom({ days: { 7: { title: 123, body: 'ok' } } }), { 7: { title: '', body: 'ok' } }, '文字列でないタイトルは空に');

// JSON入出力
const custom = { 2: { title: 'カスタム', body: '本文です' } };
const exported = serializeExport(custom, [1, 2]);
const parsedBack = JSON.parse(exported);
eq(parsedBack.app, 'adventcalendar', 'エクスポートにapp識別子');
eq(parsedBack.opened, [1, 2], 'エクスポートに開封状態');
eq(parseImport(exported), custom, 'エクスポート→インポートで復元できる');
let threw = false;
try { parseImport('{not json'); } catch (e) { threw = true; }
ok(threw, '壊れたJSONはエラーになる');
threw = false;
try { parseImport('{"app":"other","days":{}}'); } catch (e) { threw = true; }
ok(threw, '他ツールのデータはエラーになる');

// 実効コンテンツ
eq(effectiveContent(1, {}).title, PRESETS[0].title, '未編集はプリセット');
eq(effectiveContent(2, custom).title, 'カスタム', '編集済みはカスタム優先');
eq(effectiveContent(2, custom).edited, true, '編集済みフラグ');
eq(effectiveContent(2, { 2: { title: '', body: '本文だけ' } }).title, PRESETS[1].title, 'タイトル空ならプリセットにフォールバック');
eq(effectiveContent(99, {}), null, '範囲外の日はnull');

console.log(failures === 0 ? '\nALL TESTS PASSED' : `\n${failures} FAILURES`);
process.exit(failures === 0 ? 0 : 1);
