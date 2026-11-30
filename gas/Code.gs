/**
 * ZERO-TEX Instagram 投稿づくり — Google側の仕組み(Apps Script)
 *
 * 投稿(キャプション)は日本語と英語の両方。動画の文字は、大きい一行が日本語、小さく添える行が英語。
 * 確認画面、メール、管理シートは日本語。
 * Instagramへの投稿は自動ではしない。できた動画(または写真)とキャプションを、Googleドライブとメールで届ける。
 *
 * やること:
 *   1. サイトの商品を「商品」シートに読み込む。「フォルダを作る」にチェックした商品だけ、素材フォルダを作る
 *   2. 週3回、柱を順に回して「次の投稿」を組み立てる(商品・素材・文章)
 *   3. 動画づくり(GitHub側)に注文を渡し、できた動画を受け取る
 *   4. 動画とキャプションを「できあがり」フォルダに保存し、メールで知らせる
 *   5. Instagramに手で投稿したら、確認画面の「投稿済みにする」を押す(素材が「使用済み」へ動く)
 *   6. 失敗や投稿忘れをメールで知らせる
 *
 * 最初に1回だけ setup を実行する。
 */

const ROOT_NAME = 'ZERO-TEX投稿素材';
const LIFE = '着こなし・シーン';
const DONE = 'できあがり';
const SUB = { unused: '未使用', next: '次に使う', used: '使用済み' };
const SHEETS = { conf: '設定', prod: '商品', log: '記録', facts: 'ブランドの考え', news: 'お知らせ' };
const HEAD = {
  conf: ['項目', '値', '説明'],
  prod: ['handle', '商品名', '分類', 'フォルダを作る', '次に投稿する', 'フォルダ名', 'フォルダID', '表示名', '品番', 'シリーズ', '価格', '在庫', '季節',
    '寄りの写真番号', '使用シーンの写真番号', '最終投稿日', '全体写真URL', '写真URL一覧', '商品ページURL', '説明', 'タグ'],
  log: ['ID', '作成日時', '柱', 'テンプレート', '形式', 'handle', '商品名', '状態', '動画URL', '画像URL', 'キャプション',
    '設定JSON', '素材ID', '確認URL', 'できあがりフォルダ', '通知日時', '投稿日時', '投稿URL', 'メモ'],
  facts: ['テーマ', '事実(日本語)', '事実(英語)', '使用日'],  // サイトや資料に書いてある事実だけを入れる
  news: ['タイトル', '1行目', '2行目', '関連商品名', '使用日'],
};
const PILLARS = [
  { name: '商品紹介', template: 'slide' },
  { name: '着こなし・シーン', template: 'zoom' },
  { name: 'ブランドの考え', template: 'notice' },
  { name: '機能のしくみ', template: 'detail' },
  { name: '商品紹介', template: 'slide' },
];
// 柱ごとの書き方(AIへの注文)
const PILLAR_NOTES = {
  '商品紹介': 'Open with the everyday scene in the photo (commute, rain, work, travel), then what the piece does for the wearer, as far as the product description says.',
  '着こなし・シーン': 'Write from the scene and how the piece is worn or styled in the photo. Function can appear in one sentence, only as described.',
  'ブランドの考え': 'Use ONLY the brand fact given as "Theme". Tell it plainly and calmly. No product claims beyond it.',
  '機能のしくみ': 'Explain ONE function of this product (e.g. water repellency, see-through prevention, stain resistance, light weight) in simple words, ONLY as the product description says. No numbers or test results that are not written there.',
};
// 「機能のしくみ」の柱で優先する商品(説明やタグに機能の話がある商品)
const FUNC_WORDS = /撥水|はっ水|防水|透け|防汚|汚れ|シワ|しわ|ストレッチ|通気|軽量|軽い|速乾|乾き|5GUARD|DWR|water|repell|stain|wrinkle|see-through|breathab|stretch|light ?weight/i;
// キャプションに入れない表現(根拠のない最上級、健康・医療の効果)。英語は語の区切りで判定する
const NG = [
  /\b(best|finest|greatest|unbeatable|unmatched|unrivall?ed|ultimate|perfect|flawless)\b/i,
  /(^|[^\w#])#1(?!\d)/,
  /\b(no\.?\s?1|number one|world[- ]class|highest[- ]quality|top[- ]quality|best[- ]in[- ]class)\b/i,
  /\b(heal(s|ing)?|therapeutic|cure[sd]?|posture|circulation|medical|immun\w*)\b/i,
  /\b(never (fades?|stains?|wrinkles?|gets? wet)|lasts? (forever|a lifetime)|lifetime guarantee|indestructible|guaranteed|100% (waterproof|stain[- ]?proof))\b/i,
  /免疫|治[るりっ]|治療|医療|血行|日本一|世界一|最高|最強|究極|完璧|ナンバーワン|No\.?1|業界初|絶対|完全防水|一生/,
];
// 機能・環境の言い方。キャプションに出てきた言い方が、商品ページ(説明・タグ・商品名)やブランドの事実にないときは「要確認」にする
// (止めはしない。担当者が商品ページと見比べる)
const CLAIMS = [
  { name: '防水', re: /防水|water ?proof/i },
  { name: '撥水', re: /撥水|はっ水|水をはじ|water[- ]?(repell|resist)|DWR/i },
  { name: '透け防止', re: /透け|see[- ]?through|sheer/i },
  { name: '防汚', re: /防汚|汚れ|stain/i },
  { name: 'シワ', re: /シワ|しわ|wrinkle|crease/i },
  { name: '通気', re: /通気|蒸れ|breathab|airflow|stuff/i },
  { name: '速乾', re: /速乾|乾きやす|quick[- ]?dry|dries/i },
  { name: 'ストレッチ', re: /ストレッチ|伸縮|stretch/i },
  { name: 'UV', re: /UV|紫外線|SPF/i },
  { name: '抗菌・消臭', re: /抗菌|防臭|消臭|anti[- ]?(bacterial|microbial|odou?r)|deodori[sz]/i },
  { name: '環境', re: /環境|サステナ|エコ|地球|循環|リサイクル|回収|CO2|二酸化炭素|カーボン|sustainab|eco[- ]?friendly|environment|planet|recycl|circular|carbon/i },
];
const MAX_VIDEO_BYTES = 30 * 1024 * 1024;
const ST = { wait: '動画待ち', making: '作成中', ready: '投稿待ち', posted: '投稿済み', skipped: '見送り', failed: '失敗' };

/* ───────── 共通の道具 ───────── */

function props_() { return PropertiesService.getScriptProperties(); }
function ss_() { return SpreadsheetApp.openById(props_().getProperty('SHEET_ID')); }

function table_(key) {
  const sh = ss_().getSheetByName(SHEETS[key]);
  const v = sh.getDataRange().getValues();
  const head = v[0];
  const rows = v.slice(1).map(function (r, i) {
    const o = { _row: i + 2 };
    head.forEach(function (h, j) { o[h] = r[j]; });
    return o;
  });
  return { sh: sh, head: head, rows: rows };
}

function saveRow_(t, o) {
  t.sh.getRange(o._row, 1, 1, t.head.length)
    .setValues([t.head.map(function (h) { return o[h] === undefined ? '' : o[h]; })]);
}

function addRow_(key, o) {
  ss_().getSheetByName(SHEETS[key])
    .appendRow(HEAD[key].map(function (h) { return o[h] === undefined ? '' : o[h]; }));
}

const CONF_ROWS = [
  ['スタッフのメール', '', 'できあがりのメールを受け取る人(投稿する人)。複数はカンマ区切り'],
  ['管理者のメール', '', '失敗の通知を一緒に受け取る人'],
  ['投稿曜日', '', '投稿候補を作る曜日(朝8時台に作る)。最初の動作チェックが済むまでは空のまま。済んだら「月,水,金」を入れる'],
  ['サイトURL', 'https://zero-tex.com', '商品情報を読むサイト'],
  ['ブランド名', 'ZERO-TEX', '動画に入れる名前(ロゴの画像がないときに文字で出す)'],
  ['基本ハッシュタグ', '#zerotex #ゼロテックス', '毎回入れるハッシュタグ。残りの枠は、商品に合わせてAIが日本語と英語で選ぶ'],
  ['AIモデル', 'claude-haiku-4-5-20251001', '文章づくりに使うモデル'],
  ['確認画面URL', '', 'ウェブアプリとして公開したあとのURL(…/exec)'],
  ['投稿の形式', '交互', '「交互」はリールとカルーセル(写真だけの通常投稿)を1本ずつ交互に。「リールのみ」「カルーセルのみ」も選べる'],
  ['ハッシュタグの上限', '6', 'キャプションに入れるハッシュタグの数。超えた分は自動で削る'],
  ['動画に価格を入れる', 'いいえ', '「はい」にすると、動画の最後の画面に価格が出る'],
  ['文章の方針', '日本語の本文は2〜4文。写真の場面(通勤、雨の日、仕事、旅行など)から入り、商品の機能を商品ページに書いてある範囲で、やさしい言葉で伝える。英語の本文は日本語と同じ内容を2〜3文で、海外の読み手にわかる平易な英語で。売り込みすぎない。',
    'AIへの注文(日本語でも英語でも可)。長さ、内容、言い回しを、ここを書き換えるだけで調整できる'],
];

/** プログラムの更新で増えた設定の項目を、「設定」シートの下に足す */
function ensureConf_() {
  const sh = ss_().getSheetByName(SHEETS.conf);
  const have = sh.getDataRange().getValues().map(function (r) { return r[0]; });
  CONF_ROWS.forEach(function (r) { if (have.indexOf(r[0]) < 0) sh.appendRow(r); });
}

/** プログラムの更新で増えた列を、既存のシートの右端に足す */
function ensureColumns_(key) {
  const sh = ss_().getSheetByName(SHEETS[key]);
  const head = sh.getDataRange().getValues()[0];
  HEAD[key].forEach(function (h) {
    if (head.indexOf(h) < 0) { head.push(h); sh.getRange(1, head.length).setValue(h); }
  });
}

function conf_() {
  const m = {};
  table_('conf').rows.forEach(function (r) { m[r['項目']] = String(r['値']).trim(); });
  return m;
}

function emails_(c, withOwner) {
  const list = (c['スタッフのメール'] || '').split(/[,\s、]+/).filter(String);
  if (withOwner || !list.length) (c['管理者のメール'] || '').split(/[,\s、]+/).filter(String).forEach(function (a) { list.push(a); });
  return list.filter(function (a, i) { return list.indexOf(a) === i; });
}

function notify_(subject, body, withOwner) {
  const to = emails_(conf_(), withOwner);
  if (!to.length) { Logger.log('メールの宛先が未設定: ' + subject); return; }
  MailApp.sendEmail(to.join(','), '【ZERO-TEX投稿】' + subject, body);
}

function now_() { return new Date(); }
function today_() { return Utilities.formatDate(now_(), 'Asia/Tokyo', 'yyyy/MM/dd'); }
function isTrue_(v) { return v === true || String(v).toUpperCase() === 'TRUE'; }
function strip_(html) { return String(html || '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim(); }
function yen_(n) { return '¥' + String(Math.round(Number(n))).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function ensureSub_(parent, name) {
  const it = parent.getFoldersByName(name);
  return it.hasNext() ? it.next() : parent.createFolder(name);
}
function reviewBase_(c) { return c['確認画面URL'] || ScriptApp.getService().getUrl(); }

/* ───────── 最初の準備 ───────── */

/** 最初に1回だけ実行する。フォルダ、管理シート、定期実行をすべて用意する */
function setup() {
  const p = props_();
  let root;
  if (p.getProperty('ROOT_ID')) root = DriveApp.getFolderById(p.getProperty('ROOT_ID'));
  else { root = DriveApp.createFolder(ROOT_NAME); p.setProperty('ROOT_ID', root.getId()); }

  if (!p.getProperty('SHEET_ID')) {
    const ss = SpreadsheetApp.create('ZERO-TEX投稿づくり 管理シート');
    p.setProperty('SHEET_ID', ss.getId());
    DriveApp.getFileById(ss.getId()).moveTo(root);
    Object.keys(SHEETS).forEach(function (k, i) {
      const sh = i === 0 ? ss.getSheets()[0].setName(SHEETS[k]) : ss.insertSheet(SHEETS[k]);
      sh.getRange(1, 1, 1, HEAD[k].length).setValues([HEAD[k]]);
      sh.setFrozenRows(1);
    });
    const me = Session.getActiveUser().getEmail();
    CONF_ROWS.forEach(function (r) {
      ss.getSheetByName(SHEETS.conf).appendRow(r[0] === '管理者のメール' ? [r[0], me, r[2]] : r);
    });
    [
      // サイト(https://zero-tex.com/pages/about)に書かれている事実。足すときも、サイトや資料にある事実だけ
      ['ブランドのことば', 'ストレス、ゼロへ。環境負荷、ゼロへ。', 'Toward zero stress. Toward zero environmental impact.', ''],
      ['カイタックグループ', 'ZERO-TEXは、1948年創業の総合アパレルメーカー、カイタックグループの一社です。', 'ZERO-TEX is part of the Caitac Group, an apparel maker founded in 1948.', ''],
      ['機能性・快適性', '軽さや通気性など、着ているときの不快を減らす機能素材をつくっています。', 'We make functional fabrics, light and breathable, to reduce discomfort while you wear them.', ''],
      ['循環のしくみ', '糸、生地、衣類から製品の回収までをつなぐ、循環のしくみをつくっています。', 'We are building a circular system that links yarn, fabric, garments and product collection.', ''],
      ['海外からも', '海外のお客さまも、オンラインストアで購入できるようになりました。', 'Customers outside Japan can now shop our online store.', ''],
    ].forEach(function (r) { ss.getSheetByName(SHEETS.facts).appendRow(r); });
  }
  if (!p.getProperty('WEBAPP_KEY')) {
    p.setProperty('WEBAPP_KEY', (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, ''));
  }
  p.setProperty('DONE_ID', ensureSub_(root, DONE).getId());
  const life = ensureSub_(root, LIFE);
  Object.keys(SUB).forEach(function (k) { ensureSub_(life, SUB[k]); });
  p.setProperty('LIFE_ID', life.getId());

  ScriptApp.getProjectTriggers().forEach(function (t) { ScriptApp.deleteTrigger(t); });
  // 朝8時台に作る → 動画ができたらメールが届き、その日のうちに投稿できる
  ScriptApp.newTrigger('scheduledCreate').timeBased().everyDays(1).atHour(8).create();
  ScriptApp.newTrigger('dailyChores').timeBased().everyDays(1).atHour(6).create();

  const n = syncProducts();
  Logger.log('準備ができました。商品: ' + n + '件(フォルダは「商品」シートの「フォルダを作る」にチェックした商品だけ作られます)');
  Logger.log('素材フォルダ(できあがりもここ): ' + root.getUrl());
  Logger.log('管理シート: ' + ss_().getUrl());
  Logger.log('合言葉(GitHubの WEBAPP_KEY に入れる): ' + p.getProperty('WEBAPP_KEY'));
}

/* ───────── 商品ページとフォルダの同期 ───────── */

/**
 * 商品名から、動画に出す名前・品番・シリーズを取り出す。
 * ZERO-TEX の商品名は「【品番】名前」の形。
 *   「【ZTO-2109P-SHIRT001】Men's 5GUARD White Shirt (Light weight)」
 *      → 表示名「Men's 5GUARD White Shirt (Light weight)」、品番「ZTO-2109P-SHIRT001」、シリーズ「5GUARD WHITE SHIRT」
 *   「【ZTO-2503-PT001W】 DWR Sizeless Pants」→「DWR Sizeless Pants」「ZTO-2503-PT001W」「DWR SIZELESS PANTS」
 * シリーズは、メンズ・レディースや厚さ違いをまとめた名前。同じシリーズが続けて投稿されないようにするために使う。
 */
function folderNames_(products) {
  const used = {};
  const out = {};
  products.forEach(function (p) {
    const title = String(p.title || '').trim();
    const m = title.match(/^[【\[]\s*([^】\]]+?)\s*[】\]]\s*(.*)$/);
    const display = (m ? m[2] : title).replace(/\s+/g, ' ').trim() || title;
    const series = display.replace(/\([^)]*\)|（[^）]*）/g, ' ').replace(/\b(men'?s|women'?s|ladies'?|unisex)\b/ig, ' ')
      .replace(/\s+/g, ' ').trim().toUpperCase();
    let folder = title;
    if (used[folder]) folder = folder + '(' + p.handle + ')';
    used[folder] = true;
    out[p.handle] = { folder: folder, display: display, code: m ? m[1].trim().toUpperCase() : '', series: series };
  });
  return out;
}

/** 季節の初期値。機能服は通年で着るものが多いので、はっきりしたものだけ分ける */
function guessSeason_(title, category, tags) {
  const t = [title, category].join(' ');
  if (/shorts?\b|sandal|サンダル|半袖|short[- ]sleeve|ノースリーブ/i.test(t)) return '春夏';
  if (/\bdown\b|fleece|boa|ダウン|フリース|ボア|ニット|knit|wool|ウール/i.test(t)) return '秋冬';
  return '通年';
}

/** 分類(TOPS、PANTS、OUTERWEAR など)。サイトの商品タイプを使う */
function category_(p) {
  return String(p.product_type || p.vendor || '').replace(/\s*\/\s*/g, ' / ').replace(/\s+/g, ' ').trim();
}

/** サイトの商品ページを読み、フォルダと「商品」シートをそろえる(毎朝自動で実行) */
function syncProducts() {
  const c = conf_();
  const site = c['サイトURL'].replace(/\/$/, '');
  let all = [];
  for (let page = 1; page <= 10; page++) {
    const res = UrlFetchApp.fetch(site + '/products.json?limit=250&page=' + page, { muteHttpExceptions: true });
    if (res.getResponseCode() !== 200) throw new Error('商品一覧を取得できません(' + res.getResponseCode() + ')');
    const ps = JSON.parse(res.getContentText()).products || [];
    all = all.concat(ps);
    if (ps.length < 250) break;
  }
  const names = folderNames_(all);
  ensureColumns_('prod');
  const t = table_('prod');
  const root = DriveApp.getFolderById(props_().getProperty('ROOT_ID'));
  const byHandle = {};
  t.rows.forEach(function (r) { byHandle[r.handle] = r; });

  all.forEach(function (p) {
    const info = names[p.handle];
    let r = byHandle[p.handle];
    const isNew = !r;
    if (isNew) r = { handle: p.handle, 'フォルダを作る': false, '次に投稿する': false, '季節': guessSeason_(p.title, p.vendor, p.tags), '寄りの写真番号': 2, '最終投稿日': '', '使用シーンの写真番号': '' };
    r['分類'] = category_(p);
    // フォルダは、「フォルダを作る」にチェックした商品だけ作る
    if (isTrue_(r['フォルダを作る']) && !r['フォルダID']) {
      const f = ensureSub_(root, info.folder);
      Object.keys(SUB).forEach(function (k) { ensureSub_(f, SUB[k]); });
      r['フォルダID'] = f.getId();
      r['フォルダ名'] = info.folder;
    }
    const prices = (p.variants || []).map(function (v) { return Number(v.price); }).filter(function (x) { return !isNaN(x); });
    const imgs = (p.images || []).map(function (i) { return i.src; });
    r['商品名'] = p.title;
    r['表示名'] = info.display;
    r['品番'] = info.code;
    r['シリーズ'] = info.series;
    r['タグ'] = [].concat(p.tags || []).join(', ');
    r['価格'] = prices.length ? yen_(Math.min.apply(null, prices)) : '';
    r['在庫'] = (p.variants || []).some(function (v) { return v.available; });
    r['全体写真URL'] = imgs[0] || '';
    r['写真URL一覧'] = imgs.join('\n');
    r['商品ページURL'] = site + '/products/' + p.handle;
    r['説明'] = strip_(p.body_html).slice(0, 1500);
    if (isNew) addRow_('prod', r); else saveRow_(t, r);
  });
  const live = {};
  all.forEach(function (p) { live[p.handle] = true; });
  t.rows.forEach(function (r) {
    if (!live[r.handle] && isTrue_(r['在庫'])) { r['在庫'] = false; saveRow_(t, r); }
  });
  checkboxes_();
  return all.length;
}

/** 「フォルダを作る」「次に投稿する」の列を、チェックボックスにする */
function checkboxes_() {
  try {
    const t = table_('prod');
    const n = t.sh.getLastRow() - 1;
    if (n < 1) return;
    ['フォルダを作る', '次に投稿する'].forEach(function (h) {
      const col = t.head.indexOf(h) + 1;
      const rng = col ? t.sh.getRange(2, col, n, 1) : null;
      if (rng && rng.insertCheckboxes) rng.insertCheckboxes();
    });
  } catch (e) { Logger.log('チェックボックスにできませんでした: ' + e); }
}

/* ───────── 素材を選ぶ ───────── */

function isVideo_(f) { return /^video\//.test(f.getMimeType()); }

function listFiles_(folder) {
  const out = [];
  const it = folder.getFiles();
  while (it.hasNext()) {
    const f = it.next();
    const mt = f.getMimeType();
    if (/^image\/(jpeg|png|webp)$/.test(mt) || /^video\//.test(mt)) out.push(f);
  }
  out.sort(function (a, b) { return a.getDateCreated() - b.getDateCreated(); });
  return out;
}

/**
 * フォルダから使用シーンの素材を選ぶ。
 * 「次に使う」が最優先、次に動画、残りは候補(最大6枚)を返してAIがトンマナで選ぶ。
 */
function pickWear_(folderId, exclude, imagesOnly) {
  const f = DriveApp.getFolderById(folderId);
  const ok = function (x) { return exclude.indexOf(x.getId()) < 0 && (!isVideo_(x) || (!imagesOnly && x.getSize() <= MAX_VIDEO_BYTES)); };
  const next = listFiles_(ensureSub_(f, SUB.next)).filter(ok);
  if (next.length) return { file: next[0] };
  const unused = listFiles_(ensureSub_(f, SUB.unused)).filter(ok);
  if (!unused.length) return null;
  const vids = unused.filter(isVideo_);
  if (vids.length) return { file: vids[0] };
  if (unused.length === 1) return { file: unused[0] };
  return { cands: unused.slice(0, 6) };
}

function photos_(r) { return String(r['写真URL一覧'] || '').split('\n').filter(String); }

/** 「商品」シートの「使用シーンの写真番号」で指定された、サイト上の写真のURL(なければ空) */
function siteWearUrl_(r) {
  const list = photos_(r);
  const n = parseInt(r['使用シーンの写真番号'], 10);
  return n >= 1 && n <= list.length ? list[n - 1] : '';
}

function seasonScore_(s) {
  const m = Number(Utilities.formatDate(now_(), 'Asia/Tokyo', 'M'));
  const cold = m >= 10 || m <= 3;
  if (s === '秋冬') return cold ? 2 : 0;
  if (s === '春夏') return cold ? 0 : 2;
  return 1;
}

/**
 * 投稿する商品の順番を決める。
 * 「次に投稿する」にチェックした商品が最優先。あとは、直近と同じ商品・同じシリーズ(メンズ・レディース違いなど)・同じ分類を避け、
 * 最後の投稿から一番日が空いているもの、季節に合うものの順。フォルダのない商品も対象。
 */
function rankProducts_(avoid) {
  const all = table_('prod').rows;
  const rows = all.filter(function (r) { return isTrue_(r['在庫']); });
  const asked = function (r) { return isTrue_(r['次に投稿する']); };
  const inSeason = rows.filter(function (r) { return seasonScore_(r['季節']) > 0 || asked(r); });
  const pool = inSeason.length ? inSeason : rows;
  const cat = {}, code = {};
  all.forEach(function (r) { cat[r.handle] = String(r['分類'] || ''); code[r.handle] = String(r['シリーズ'] || ''); });
  const recent = table_('log').rows.slice(-3);
  const recentCats = recent.map(function (r) { return cat[r.handle]; }).filter(String);
  const recentCodes = recent.map(function (r) { return code[r.handle]; }).filter(String);
  const time = function (r) { return r['最終投稿日'] ? new Date(r['最終投稿日']).getTime() : 0; };
  const rank = function (r) {
    return [asked(r) ? 0 : 1, avoid.indexOf(r.handle) >= 0 ? 1 : 0,
      recentCodes.indexOf(String(r['シリーズ'] || '')) >= 0 && r['シリーズ'] ? 1 : 0, recentCats.indexOf(String(r['分類'] || '')) >= 0 ? 1 : 0,
      time(r), -seasonScore_(r['季節'])];
  };
  const keyed = pool.map(function (r, i) { return { r: r, k: rank(r), i: i }; });
  keyed.sort(function (a, b) {
    for (let n = 0; n < a.k.length; n++) if (a.k[n] !== b.k[n]) return a.k[n] - b.k[n];
    return a.i - b.i;
  });
  return keyed.map(function (x) { return x.r; });
}

function driveImage_(file) {
  // AIに見せる用の小さめの画像
  try {
    const res = UrlFetchApp.fetch('https://drive.google.com/thumbnail?id=' + file.getId() + '&sz=w800',
      { headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, muteHttpExceptions: true });
    const type = String(res.getHeaders()['Content-Type'] || '');
    if (res.getResponseCode() === 200 && /^image\//.test(type)) {
      return { media_type: type.split(';')[0], data: Utilities.base64Encode(res.getContent()) };
    }
  } catch (e) { /* 下の方法に切り替える */ }
  if (/^image\//.test(file.getMimeType()) && file.getSize() < 4 * 1024 * 1024) {
    return { media_type: file.getMimeType(), data: Utilities.base64Encode(file.getBlob().getBytes()) };
  }
  return null;
}

function webImage_(url) {
  try {
    const res = UrlFetchApp.fetch(url + (url.indexOf('?') >= 0 ? '&' : '?') + 'width=800', { muteHttpExceptions: true });
    if (res.getResponseCode() !== 200) return null;
    const type = String(res.getHeaders()['Content-Type'] || 'image/jpeg').split(';')[0];
    return { media_type: type, data: Utilities.base64Encode(res.getContent()) };
  } catch (e) { return null; }
}

/* ───────── 文章をつくる(AI) ───────── */

function tagLimit_(c) { return Math.max(0, parseInt(c['ハッシュタグの上限'], 10) || 5); }
function hashtags_(text) { return String(text).match(/[#＃][^\s#＃]+/g) || []; }

/** ハッシュタグが上限を超えていたら、後ろのものから削る */
function limitHashtags_(text, limit) {
  let n = 0;
  return String(text).replace(/[ \t]*[#＃][^\s#＃]+/g, function (m) { return ++n <= limit ? m : ''; })
    .replace(/[ \t]+$/gm, '').replace(/\n{3,}/g, '\n\n').trim();
}

/** AIが返した2〜3行を、行の配列にそろえる */
function lines_(v) {
  if (typeof v === 'string') v = v.split('\n');
  return (Array.isArray(v) ? v : []).map(function (x) { return String(x).trim(); }).filter(String).slice(0, 3);
}

function ngHits_(text) {
  return NG.filter(function (re) { return re.test(text); }).map(function (re) { return String(re); });
}

function claude_(c, content) {
  const key = props_().getProperty('ANTHROPIC_API_KEY');
  if (!key) return null;
  const res = UrlFetchApp.fetch('https://api.anthropic.com/v1/messages', {
    method: 'post',
    contentType: 'application/json',
    headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01' },
    payload: JSON.stringify({ model: c['AIモデル'], max_tokens: 1200, messages: [{ role: 'user', content: content }] }),
    muteHttpExceptions: true,
  });
  if (res.getResponseCode() !== 200) throw new Error('AIの呼び出しに失敗(' + res.getResponseCode() + '): ' + res.getContentText().slice(0, 300));
  const text = JSON.parse(res.getContentText()).content
    .filter(function (b) { return b.type === 'text'; }).map(function (b) { return b.text; }).join('');
  const m = text.match(/\{[\s\S]*\}/);
  if (!m) throw new Error('AIの返事を読めませんでした');
  return JSON.parse(m[0]);
}

// AIへの注文。英語で書く(英語のほうが指示が安定する)。書かせる文章は日本語と英語
const RULES = [
  'You run the Instagram account of ZERO-TEX (@zerotex.official), a Japanese functional apparel brand (part of the Caitac Group). The brand message is "ストレス、ゼロへ。環境負荷、ゼロへ。" (Toward zero stress. Toward zero environmental impact.). Readers are mainly in Japan, and also overseas. Follow these rules strictly.',
  '- The caption is bilingual: Japanese first, then the same content in English. Everything else follows the language noted for each key.',
  '- Japanese: natural, calm, plain. Polite but not stiff (です・ます is fine). English: short, plain sentences that non-native readers understand. No slang, no hype, no pushy sales words.',
  '- Function is the point of this brand, but write functions (water repellency, see-through prevention, stain resistance, wrinkle resistance, breathability, light weight, stretch) ONLY as far as the product description, tags or product name say. Never add a function that is not written there. Water-repellent (撥水) is NOT waterproof (防水): never write waterproof/防水 unless the description says so.',
  '- No numbers, test results, percentages or durations that are not written in the facts below.',
  '- Environmental topics (circular system, product collection, CO2 Fiber, sustainability) ONLY when they appear in the product description or the brand fact given. Never call a product eco-friendly or sustainable on your own.',
  '- No unsupported superlatives: best, No.1, perfect, ultimate, 最高, 日本一, 業界初, 絶対. No health or medical effects.',
  '- Use the product name exactly as given (do not translate it, do not include the product code).',
  '- Do not write any effect, number, place, material or date that is not in the facts below. Never write the price.',
  '- At most one or two emoji, or none.',
  '- caption structure: Japanese body (length and content follow "Writing policy") → blank line → English body → blank line → product name → "プロフィールのリンクからご覧いただけます。" → "Shop via the link in our bio." → blank line → hashtags (put the base hashtags first; total number up to the hashtag limit; mix Japanese and English tags).',
  '- Extra hashtags must describe the product or the scene concretely (e.g. #撥水 #透けない白シャツ #通勤コーデ #雨の日コーデ #functionalwear #waterrepellent). No engagement tags (#follow4follow, #instagood) and no unrelated trending words.',
].join('\n');

/** 文字を n 文字以内に切る(AIが使えないときの定型文用。英語は語の切れ目で切る) */
function clip_(t, n) {
  t = String(t || '').replace(/\s+/g, ' ').trim();
  if (t.length <= n) return t;
  const cut = /^[\x00-\x7F]+$/.test(t) ? t.slice(0, n + 1).replace(/\s+\S*$/, '') : t.slice(0, n);
  return cut || t.slice(0, n);
}

/**
 * キャプションに出てきた機能・環境の言い方のうち、根拠(商品ページやブランドの事実)に出てこないものの名前を返す。
 * 例: 説明に「撥水」しかないのに「防水」と書いた → ['防水']
 */
function claimGaps_(text, source) {
  return CLAIMS.filter(function (c) { return c.re.test(String(text)) && !c.re.test(String(source)); })
    .map(function (c) { return c.name; });
}

/** 根拠として使う文章(商品名、説明、タグ、ブランドの事実、お知らせ) */
function sourceText_(job) {
  const p = job.product || {};
  return [p['商品名'], p['説明'], p['タグ'], job.fact, job.factEn, job.news ? job.news.title + ' ' + job.news.lines.join(' ') : ''].join(' ');
}

/**
 * 動画に載せるひとこと、キャプション(日本語+英語)、(候補が複数あれば)使用シーンの素材の選択をAIに頼む。
 * AIが使えないときは、控えめな定型文にする。
 */
function writeText_(c, job) {
  const p = job.product;
  const facts = [
    'Product name: ' + (p ? p['表示名'] : '(none)'),
    'Full product title on the site: ' + (p ? p['商品名'] : ''),
    'Product description: ' + (p ? p['説明'] : ''),
    p && p['タグ'] ? 'Site tags: ' + p['タグ'] : '',
    job.fact ? 'Theme (brand fact, Japanese): ' + job.fact : '',
    job.factEn ? 'Theme (brand fact, English): ' + job.factEn : '',
    job.news ? 'Announcement: ' + job.news.title + ' / ' + job.news.lines.join(' ') : '',
    'Content pillar: ' + job.pillar,
    PILLAR_NOTES[job.pillar] ? 'Pillar direction: ' + PILLAR_NOTES[job.pillar] : '',
    'Today: ' + today_(),
    'Base hashtags: ' + c['基本ハッシュタグ'],
    'Hashtag limit: ' + tagLimit_(c),
  ].filter(String).join('\n');

  const want = { caption: 'The Instagram caption: Japanese, then English (see the caption structure)',
    tagline: 'A short line in English shown small under the product name at the end of the video (max 30 characters, no period). Stay within the facts.' };
  if (job.format === 'carousel') {
    delete want.tagline;   // カルーセルは写真だけ。文字は載せない
  } else if (job.template === 'notice' && !job.news) {
    want.notice_title = 'Big headline on the screen, in Japanese (max 14 characters)';
    want.notice_lines = 'Array of 2 lines under the headline: line 1 in Japanese (max 20 characters), line 2 in English (max 32 characters). Only the brand fact.';
  } else if (job.template !== 'notice') {
    want.copy = 'The main line over the first photo, in Japanese (max 16 characters, ends with 。)';
    want.copy_lines = 'Array of 1-2 short lines in English shown small right under the main line (each max 32 characters, no period). The scene or what the piece does, concrete and calm.';
    if (job.template !== 'detail') {
      want.point = 'One line in Japanese over the 2nd (close-up) photo about a function or detail (max 16 characters, no 。, only what the facts say)';
      want.point_lines = 'Array of 1-2 short lines in English under that line (each max 32 characters, no period). Only what the facts say.';
    }
  }
  const content = [];
  const cands = job.cands || [];
  const show = function (label, img) {
    if (!img) return;
    content.push({ type: 'text', text: label + ':' });
    content.push({ type: 'image', source: { type: 'base64', media_type: img.media_type, data: img.data } });
  };
  const onCopy = ' (the main line goes over this photo)';
  // 動画に使う写真そのものを見せて、写真に合った文章を書いてもらう
  if (cands.length) {
    want.pick = 'Number (1-based) of the candidate whose color and brightness are closest to the real product photo and whose tone is calm natural light';
    cands.forEach(function (f, i) { show('Scene candidate ' + (i + 1), driveImage_(f)); });
  } else if (job.wearFile) {
    show('Scene' + onCopy, driveImage_(job.wearFile));
  } else if (job.wearUrl) {
    show('Scene' + onCopy, webImage_(job.wearUrl));
  }
  if (p) show('Real product photo', webImage_(p['全体写真URL']));
  if (job.detailUrl) show('Close-up photo' + (job.template === 'detail' ? onCopy : (job.template === 'notice' ? '' : ' (the "point" line goes over this photo)')), webImage_(job.detailUrl));
  if (job.extraUrl) show('Another photo', webImage_(job.extraUrl));
  if (job.moreUrl) show('Another photo', webImage_(job.moreUrl));
  const photoRules = content.length ? [
    '',
    '[About the photos]',
    job.format === 'carousel' ? '- The photos above are posted as a carousel (a normal feed post, photos only, no text on them). Write only the caption.' : '- The photos above are used in the video (12 seconds, 3 photos).',
    '- The main line (copy) must match what is in the photo it goes over: the subject, light, scene and texture. If there are several candidates, match the one you pick.',
    '- The caption must also follow the photos. Do not write about things that are not in the photos (people, places, weather, seasonal items) as if they were.',
  ].join('\n') : '';
  content.push({
    type: 'text',
    text: RULES + photoRules + '\n\n[Writing policy]\n' + (c['文章の方針'] || '') + '\n\n[Facts]\n' + facts + '\n\nReturn ONLY JSON with these keys:\n' + JSON.stringify(want, null, 1),
  });

  const name = p ? p['表示名'] : '';
  const fallback = {
    pick: 1,
    copy: 'ストレス、ゼロへ。',
    point: '',
    tagline: '',
    caption: (name ? name + '\n' : '') + 'プロフィールのリンクからご覧いただけます。\nShop via the link in our bio.\n\n' + c['基本ハッシュタグ'],
    notice_title: job.fact ? clip_(job.factTheme || 'ZERO-TEX', 14) : '',
    notice_lines: job.fact ? [clip_(job.fact, 20), clip_(job.factEn || '', 32)].filter(String) : [],
  };
  const source = sourceText_(job);
  const allText = function (o) {
    return [o.caption, o.copy, o.point, o.tagline, lines_(o.copy_lines).join(' '), lines_(o.point_lines).join(' '), o.notice_title, (o.notice_lines || []).join(' ')].join(' ');
  };
  let out = null;
  const notes = [];
  try {
    const only = function (o) {   // 頼んでいない項目は使わない
      if (o) Object.keys(o).forEach(function (k) { if (!(k in want)) delete o[k]; });
      return o;
    };
    out = only(claude_(c, content));
    if (out) {
      const problems = function (o) {
        const ng = ngHits_(allText(o));
        const gaps = claimGaps_(allText(o), source);
        return { ng: ng, gaps: gaps, any: ng.length + gaps.length > 0 };
      };
      let pr = problems(out);
      if (pr.any) {
        content.push({ type: 'text', text: 'Your previous draft has problems. ' +
          (pr.ng.length ? 'Banned expressions: ' + pr.ng.join(' ') + '. ' : '') +
          (pr.gaps.length ? 'Claims not supported by the product description or the brand fact: ' + pr.gaps.join(', ') + '. ' : '') +
          'Rewrite it without them. Return ONLY the JSON.' });
        out = only(claude_(c, content)) || out;
        pr = problems(out);
      }
      if (pr.ng.length) notes.push('要確認: 最上級や効果の言い切りが残っている可能性があります');
      if (pr.gaps.length) notes.push('要確認: 商品ページにない機能・環境の言い方があります(' + pr.gaps.join('、') + ')。商品ページと見比べてください');
    } else {
      notes.push('AI未設定のため定型文です');
    }
  } catch (e) {
    notes.push('AIが使えなかったため定型文です(' + e.message + ')');
    out = null;
  }
  const r = Object.assign({}, fallback, out || {});
  r.pick = Math.min(Math.max(1, parseInt(r.pick, 10) || 1), Math.max(1, cands.length));
  r.caption = limitHashtags_(String(r.caption || ''), tagLimit_(c));
  r.note = notes.join(' / ');
  return r;
}

/* ───────── 次の投稿を組み立てる ───────── */

function recentHandles_() {
  const rows = table_('log').rows;
  return rows.slice(-2).map(function (r) { return r.handle; }).filter(String);
}

/** カルーセル(写真だけの通常投稿)の注文。写真は4:5に切り出す。文字は載せず、AI生成の写真にだけ札を付ける */
function carouselConfig_(c, job, p, wearFile) {
  return { template: 'carousel', brand: c['ブランド名'] || 'ZERO-TEX', name: p['表示名'],
    ai_image: wearFile ? !/^実写/.test(wearFile.getName()) : false };
}

/**
 * 投稿候補を1つ組み立てて「記録」に追加する。
 * opt: { pillarIdx, format('reel'|'carousel'), excludeMaterials[], avoidHandles[], news{row,title,lines,related}, memo }
 */
function createJob_(opt) {
  ensureColumns_('prod');
  ensureConf_();
  const c = conf_();
  const pillar = PILLARS[opt.pillarIdx % PILLARS.length];
  const excl = opt.excludeMaterials || [];
  const ranked = rankProducts_((opt.avoidHandles || []).concat(recentHandles_()));
  if (!ranked.length) throw new Error('投稿できる商品がありません(在庫と「商品」シートを確認してください)');

  const job = { pillar: opt.news ? 'お知らせ' : pillar.name, template: opt.news ? 'notice' : pillar.template, memo: opt.memo || '',
    format: opt.news ? 'reel' : (opt.format === 'carousel' ? 'carousel' : 'reel') };  // お知らせは文字が要るので必ずリール
  const photoOnly = job.format === 'carousel';
  let wear = null;

  // 「次に投稿する」にチェックした商品があれば、その商品で作る
  const asked = isTrue_(ranked[0]['次に投稿する']) ? ranked[0] : null;
  const pool = asked ? [asked] : ranked;
  if (asked) job.memo = (job.memo + ' 「次に投稿する」の商品').trim();

  if (job.template === 'slide' || job.template === 'zoom') {
    if (job.template === 'zoom') {
      wear = pickWear_(props_().getProperty('LIFE_ID'), excl, photoOnly);
      if (wear) job.product = ranked[0];
    }
    for (let i = 0; !wear && i < pool.length; i++) {
      if (!pool[i]['フォルダID']) continue;
      wear = pickWear_(pool[i]['フォルダID'], excl, photoOnly);
      if (wear) job.product = pool[i];
    }
    for (let i = 0; !wear && !job.wearUrl && i < pool.length; i++) {
      // フォルダに素材がなければ、サイトの商品ページにある使用シーンの写真を使う
      job.wearUrl = siteWearUrl_(pool[i]);
      if (job.wearUrl) { job.product = pool[i]; job.memo = (job.memo + ' サイトの写真を使用').trim(); }
    }
    if (!wear && !job.wearUrl) {
      // 使用シーンの写真がひとつもない → 商品写真だけで作れるディテール型に切り替える
      job.template = 'detail';
      job.memo = (job.memo + ' 使用シーンの写真がないためディテール型に変更').trim();
    }
  }
  if (job.template === 'detail') {
    const many = function (r) { return photos_(r).length >= 2; };
    // 機能の話が商品ページにある商品を優先する。ただし直近に出した商品・シリーズは続けない
    const recentRows = table_('log').rows.slice(-3);
    const recentH = (opt.avoidHandles || []).concat(recentRows.map(function (r) { return r.handle; }));
    const seriesOf = {};
    table_('prod').rows.forEach(function (r) { seriesOf[r.handle] = String(r['シリーズ'] || ''); });
    const recentS = recentRows.map(function (r) { return seriesOf[r.handle]; }).filter(String);
    const fresh_ = function (r) { return recentH.indexOf(r.handle) < 0 && (!r['シリーズ'] || recentS.indexOf(String(r['シリーズ'])) < 0); };
    const func = pillar.name === '機能のしくみ' && !opt.news
      ? ranked.slice(0, 40).filter(function (r) { return many(r) && fresh_(r) && FUNC_WORDS.test(String(r['説明']) + ' ' + r['タグ'] + ' ' + r['商品名']); })[0] : null;
    job.product = asked || func || ranked.filter(many)[0] || ranked[0];
  }
  if (job.template === 'notice') {
    if (opt.news) {
      job.news = opt.news;
      job.product = ranked.filter(function (r) { return opt.news.related && String(r['商品名']).indexOf(opt.news.related) >= 0; })[0] || ranked[0];
    } else {
      const ft = table_('facts');
      const facts = ft.rows.filter(function (r) { return r['事実(日本語)']; });
      if (!facts.length) throw new Error('「ブランドの考え」シートが空です');
      facts.sort(function (a, b) { return (a['使用日'] ? new Date(a['使用日']).getTime() : 0) - (b['使用日'] ? new Date(b['使用日']).getTime() : 0); });
      job.fact = facts[0]['事実(日本語)'];
      job.factEn = facts[0]['事実(英語)'];
      job.factTheme = facts[0]['テーマ'];
      job.factRow = facts[0]._row;
      job.product = ranked[0];
    }
  }

  const p = job.product;
  const imgs = photos_(p);
  // 3枚構成: 同じ写真が2回出ないように、まだ使っていない写真から順に割り当てる
  const same = function (a, b) { return !!a && !!b && String(a).trim() === String(b).trim(); };
  const taken = [p['全体写真URL']];
  if (job.wearUrl) taken.push(job.wearUrl);
  const fresh = function (prefer) {
    const free = function (u) { return u && !taken.some(function (t) { return same(t, u); }); };
    const u = free(prefer) ? prefer : imgs.filter(free)[0];
    if (u) taken.push(u);
    return u || '';
  };
  const detailNo = Math.min(Math.max(1, parseInt(p['寄りの写真番号'], 10) || 2), imgs.length);
  job.detailUrl = fresh(imgs[detailNo - 1]);
  if (job.template === 'detail') job.extraUrl = fresh('');
  if (!job.detailUrl || (job.template === 'detail' && !job.extraUrl)) {
    // サイトの写真が足りない商品は、やむをえず同じ写真を使い、メモに残す
    job.detailUrl = job.detailUrl || imgs[detailNo - 1] || imgs[0];
    if (job.template === 'detail') job.extraUrl = job.extraUrl || imgs[0];
    job.memo = (job.memo + ' サイトの写真が少ないため同じ写真を使用').trim();
  }
  if (job.format === 'carousel') {
    // カルーセル: 着用写真 → 寄り → 商品 → 別カット(最大5枚)。写真が2枚に満たない商品はリールにする
    if (job.template !== 'detail') job.extraUrl = fresh('');
    job.moreUrl = fresh('');
    const n = (wear || job.wearUrl ? 1 : 0) + [job.detailUrl, p['全体写真URL'], job.extraUrl, job.moreUrl]
      .filter(function (u, i, a) { return u && a.indexOf(u) === i; }).length;
    if (n < 2) { job.format = 'reel'; job.extraUrl = job.template === 'detail' ? job.extraUrl : ''; job.moreUrl = ''; job.memo = (job.memo + ' 写真が足りないためリールに変更').trim(); }
  }
  job.cands = wear && wear.cands ? wear.cands : [];
  job.wearFile = wear && wear.file ? wear.file : null;
  const text = writeText_(c, job);
  const wearFile = wear ? (wear.file || wear.cands[text.pick - 1] || wear.cands[0]) : null;

  const config = job.format === 'carousel' ? carouselConfig_(c, job, p, wearFile) : {
    template: job.template, brand: c['ブランド名'] || 'ZERO-TEX',
    name: p['表示名'], variant: String(p['品番'] || ''), price: /^(はい|TRUE|yes)$/i.test(String(c['動画に価格を入れる'] || '').trim()) ? p['価格'] : '', copy: text.copy,
    point: (job.template === 'slide' || job.template === 'zoom') ? String(text.point || '') : '',
    tagline: String(text.tagline || ''),
    copy_lines: job.template === 'notice' ? [] : lines_(text.copy_lines),
    point_lines: (job.template === 'slide' || job.template === 'zoom') ? lines_(text.point_lines) : [],
    ai_image: wearFile ? !/^実写/.test(wearFile.getName()) : false,
    bgm_index: table_('log').rows.length,   // 何本目か。動画づくり側が、この番号で曲を順に切り替える
  };
  const files = { product_image: { url: p['全体写真URL'] } };
  if (wearFile) files.wear_image = { drive_id: wearFile.getId() };
  else if (job.wearUrl) files.wear_image = { url: job.wearUrl };
  files.detail_image = { url: job.detailUrl };
  if (job.extraUrl) files.extra_image = { url: job.extraUrl };
  if (job.format === 'carousel' && job.moreUrl) files.more_image = { url: job.moreUrl };
  if (job.format === 'carousel') config.images = ['wear_image', 'detail_image', 'product_image', 'extra_image', 'more_image'].filter(function (k) { return files[k]; });
  if (job.format === 'reel' && job.template === 'notice') {
    config.notice_title = job.news ? job.news.title : text.notice_title;
    config.notice_lines = [].concat(job.news ? job.news.lines : (text.notice_lines || [])).map(String).slice(0, 3);
  }

  const id = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '').slice(0, 40);
  const stamp = Utilities.formatDate(now_(), 'Asia/Tokyo', 'yyyyMMdd');
  addRow_('log', {
    'ID': id, '作成日時': now_(), '柱': job.pillar, 'テンプレート': job.template, '形式': job.format === 'carousel' ? 'カルーセル' : 'リール',
    'handle': p.handle, '商品名': p['商品名'], '状態': ST.wait, 'キャプション': text.caption,
    '設定JSON': JSON.stringify({ file_name: stamp + '-' + id + (job.format === 'carousel' ? '' : '.mp4'), format: job.format, config: config, files: files,
      pillarIdx: opt.pillarIdx, factRow: job.factRow || '', newsRow: opt.news ? opt.news.row : '' }),
    '素材ID': wearFile ? wearFile.getId() : '',
    '確認URL': reviewBase_(c) + '?t=' + id,
    'メモ': [job.memo, text.note].filter(String).join(' / '),
  });
  if (isTrue_(p['次に投稿する'])) {  // 指名は1回で外す
    const pt = table_('prod');
    const pr = pt.rows.filter(function (x) { return x.handle === p.handle; })[0];
    if (pr) { pr['次に投稿する'] = false; saveRow_(pt, pr); }
  }
  return id;
}

/** 「お知らせ」シートの1行を読む。row を省くと、まだ使っていない最初の行 */
function news_(row) {
  const t = table_('news');
  const r = t.rows.filter(function (x) { return row ? x._row === row : (x['タイトル'] && !x['使用日']); })[0];
  if (!r || !r['タイトル']) return null;
  return { row: r._row, title: String(r['タイトル']), lines: [r['1行目'], r['2行目']].filter(String).map(String), related: String(r['関連商品名'] || '') };
}

/** 毎日8時台に動く。投稿曜日なら、次の柱で投稿候補を作る */
function scheduledCreate() {
  try {
    const c = conf_();
    const day = '日月火水木金土'.charAt(Number(Utilities.formatDate(now_(), 'Asia/Tokyo', 'u')) % 7);
    if ((c['投稿曜日'] || '').indexOf(day) < 0) return;
    makeNow();
  } catch (e) {
    notify_('投稿候補を作れませんでした', String(e && e.stack || e), true);
  }
}

/** 曜日に関係なく、いますぐ投稿候補を1つ作る(動作チェック用にも使う) */
function makeNow() {
  const p = props_();
  const news = news_();
  const idx = Number(p.getProperty('PILLAR_IDX') || 0);
  const mode = String(conf_()['投稿の形式'] || '交互');
  const fi = Number(p.getProperty('FORMAT_IDX') || 0);
  const format = /カルーセル/.test(mode) ? 'carousel' : (/リール/.test(mode) ? 'reel' : (fi % 2 ? 'carousel' : 'reel'));
  const id = createJob_({ pillarIdx: idx, news: news, format: format });
  // お知らせは1回だけ差し込む(柱の順番も、リール/カルーセルの順番も進めない)
  if (news) table_('news').sh.getRange(news.row, 5).setValue(now_());
  else {
    p.setProperty('PILLAR_IDX', String((idx + 1) % PILLARS.length));
    p.setProperty('FORMAT_IDX', String((fi + 1) % 2));
  }
  return id;
}

/* ───────── 動画づくり(GitHub側)とのやりとり ───────── */

function findJob_(id) {
  const t = table_('log');
  const r = t.rows.filter(function (x) { return x['ID'] === id; })[0];
  return r ? { t: t, r: r, spec: JSON.parse(r['設定JSON'] || '{}') } : null;
}

function doGet(e) {
  const q = (e && e.parameter) || {};
  if (!q.action) {
    const tpl = HtmlService.createTemplateFromFile('Review');
    tpl.token = q.t || '';
    return tpl.evaluate().setTitle('ZERO-TEX 投稿の確認').addMetaTag('viewport', 'width=device-width, initial-scale=1');
  }
  if (q.key !== props_().getProperty('WEBAPP_KEY')) return json_({ error: 'forbidden' });
  if (q.action === 'peek') {
    return json_({ pending: table_('log').rows.filter(function (r) { return r['状態'] === ST.wait; }).length });
  }
  if (q.action === 'job') {
    const lock = LockService.getScriptLock();
    lock.waitLock(20000);
    try {
      const t = table_('log');
      const r = t.rows.filter(function (x) { return x['状態'] === ST.wait; })[0];
      if (!r) return json_({});
      r['状態'] = ST.making;
      saveRow_(t, r);
      const spec = JSON.parse(r['設定JSON']);
      return json_({ id: r['ID'], file_name: spec.file_name, config: spec.config, files: spec.files });
    } finally { lock.releaseLock(); }
  }
  if (q.action === 'file') {
    try {
      const f = DriveApp.getFileById(q.id);
      if (f.getSize() > MAX_VIDEO_BYTES) return json_({ error: 'ファイルが大きすぎます(30MBまで)' });
      return json_({ name: f.getName(), mime: f.getMimeType(), b64: Utilities.base64Encode(f.getBlob().getBytes()) });
    } catch (err) { return json_({ error: String(err) }); }
  }
  return json_({ error: 'unknown action' });
}

function doPost(e) {
  let d = {};
  try { d = JSON.parse(e.postData.contents); } catch (err) { return json_({ error: 'bad request' }); }
  if (d.key !== props_().getProperty('WEBAPP_KEY')) return json_({ error: 'forbidden' });
  const j = findJob_(d.id);
  if (!j) return json_({ error: 'not found' });
  if (d.action === 'done') {
    if (d.image_urls) j.r['画像URL'] = [].concat(d.image_urls).join('\n');
    else j.r['動画URL'] = d.video_url;
    let folderUrl = '', saveNote = '';
    try { folderUrl = deliver_(j, [].concat(d.raw_urls || d.image_urls || d.video_url || [])); }
    catch (err) { saveNote = 'ドライブに保存できませんでした: ' + err.message; j.r['メモ'] = (j.r['メモ'] + ' / ' + saveNote).replace(/^ \/ /, ''); }
    j.r['状態'] = ST.ready;
    j.r['通知日時'] = now_();
    saveRow_(j.t, j.r);
    const kind = d.image_urls ? '写真' : '動画';
    notify_('投稿候補ができました(' + j.r['柱'] + ')',
      kind + 'とキャプションができました。Instagramに投稿したら、確認画面の「投稿済みにする」を押してください。\n\n' +
      '形式: ' + (j.r['形式'] || 'リール') + '\n柱: ' + j.r['柱'] + '\n商品: ' + j.r['商品名'] + '\n\n' +
      (folderUrl ? kind + 'の保存先(Googleドライブ):\n' + folderUrl + '\n\n' : (saveNote ? '※' + saveNote + '。確認画面から保存してください\n\n' : '')) +
      '確認画面(キャプションのコピー、投稿済みにする):\n' + j.r['確認URL'] + '\n\n' +
      (j.r['メモ'] ? 'メモ: ' + j.r['メモ'] + '\n\n' : '') +
      '── キャプション ──\n' + j.r['キャプション'], false);
    return json_({ ok: true });
  }
  if (d.action === 'failed') {
    j.r['状態'] = ST.failed;
    j.r['メモ'] = (j.r['メモ'] + ' / 動画を作れませんでした: ' + String(d.error || '').slice(0, 300)).replace(/^ \/ /, '');
    saveRow_(j.t, j.r);
    notify_('動画を作れませんでした', '商品: ' + j.r['商品名'] + '\n\nよくある原因: 画像の形式(JPEGかPNGにする)、動画が長すぎる・大きすぎる。\n' +
      '素材を入れ直すと、次の回で作り直されます。\n\n詳細:\n' + d.error, true);
    return json_({ ok: true });
  }
  return json_({ error: 'unknown action' });
}

/* ───────── 確認画面から呼ばれる処理 ───────── */

function getReview(token) {
  const j = findJob_(token);
  if (!j) return { state: 'なし' };
  return { state: j.r['状態'], pillar: j.r['柱'], product: j.r['商品名'], video: j.r['動画URL'],
    format: j.r['形式'] || 'リール', images: String(j.r['画像URL'] || '').split('\n').filter(String),
    caption: j.r['キャプション'], memo: j.r['メモ'], folder: j.r['できあがりフォルダ'] || '', permalink: j.r['投稿URL'] };
}

/**
 * できた動画(または写真)とキャプションを、ドライブの「できあがり」フォルダに保存する。
 * 「できあがり/日付 商品名/」の中に、動画か写真と、キャプション.txt を置く。フォルダのURLを返す。
 */
function deliver_(j, urls) {
  const root = DriveApp.getFolderById(props_().getProperty('ROOT_ID'));
  const done = props_().getProperty('DONE_ID') ? DriveApp.getFolderById(props_().getProperty('DONE_ID')) : ensureSub_(root, DONE);
  const stamp = Utilities.formatDate(now_(), 'Asia/Tokyo', 'yyyyMMdd');
  const name = (stamp + ' ' + (j.r['形式'] || 'リール') + ' ' + String(j.r['商品名'] || '').replace(/[\\/:*?"<>|]/g, ' ')).trim().slice(0, 100);
  const f = ensureSub_(done, name);
  urls.forEach(function (u, i) {
    let res = null;
    for (let k = 0; k < 4; k++) {   // 置いた直後は取れないことがあるので、少し待ってやり直す
      res = UrlFetchApp.fetch(u, { muteHttpExceptions: true });
      if (res.getResponseCode() === 200) break;
      Utilities.sleep(15000);
    }
    if (res.getResponseCode() !== 200) throw new Error('ファイルを取得できません(' + res.getResponseCode() + ')');
    const ext = /\.mp4(\?|$)/.test(u) ? '.mp4' : '.jpg';
    const blob = res.getBlob().setName(urls.length > 1 ? (i + 1) + ext : (ext === '.mp4' ? '動画.mp4' : '写真.jpg'));
    f.createFile(blob);
  });
  f.createFile('キャプション.txt', String(j.r['キャプション'] || ''), 'text/plain');
  j.r['できあがりフォルダ'] = f.getUrl();
  return f.getUrl();
}

/**
 * 「投稿済みにする」ボタン。Instagramに手で投稿したあとに押す。
 * 使った素材を「使用済み」へ動かし、商品の最終投稿日、ネタの使用日を記録する。投稿のURLは入れなくてもよい。
 */
function markPosted(token, link) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const j = findJob_(token);
    if (!j) return { ok: false, message: '投稿候補が見つかりません' };
    if (j.r['状態'] !== ST.ready) return { ok: false, message: 'この投稿は「' + j.r['状態'] + '」です' };
    j.r['状態'] = ST.posted;
    j.r['投稿日時'] = now_();
    j.r['投稿URL'] = /^https:\/\//.test(String(link || '').trim()) ? String(link).trim() : '';
    saveRow_(j.t, j.r);

    const pt = table_('prod');
    const pr = pt.rows.filter(function (x) { return x.handle === j.r.handle; })[0];
    if (pr) { pr['最終投稿日'] = now_(); saveRow_(pt, pr); }
    if (j.r['素材ID']) {
      try {
        const f = DriveApp.getFileById(j.r['素材ID']);
        const parent = f.getParents().next();
        const home = parent.getName() === SUB.used ? null : parent.getParents().next();
        if (home) f.moveTo(ensureSub_(home, SUB.used));
      } catch (e) { Logger.log('素材を移動できませんでした: ' + e); }
    }
    if (j.spec.factRow) table_('facts').sh.getRange(j.spec.factRow, 4).setValue(now_());
    return { ok: true, message: '投稿済みにしました。おつかれさまでした', permalink: j.r['投稿URL'] };
  } finally { lock.releaseLock(); }
}

/** 確認画面でキャプションを直したら、記録とドライブのキャプション.txt も直す */
function saveCaption(token, caption) {
  const j = findJob_(token);
  if (!j) return { ok: false, message: '投稿候補が見つかりません' };
  j.r['キャプション'] = String(caption || '');
  saveRow_(j.t, j.r);
  try {
    const m = String(j.r['できあがりフォルダ'] || '').match(/folders\/([\w-]+)/);
    if (m) {
      const it = DriveApp.getFolderById(m[1]).getFilesByName('キャプション.txt');
      if (it.hasNext()) it.next().setContent(j.r['キャプション']);
    }
  } catch (e) { Logger.log('キャプション.txt を直せませんでした: ' + e); }
  const warn = ngHits_(caption).length ? '最上級や効果の言い切りがないか確認してください' : '';
  return { ok: true, message: '保存しました' + (warn ? '(' + warn + ')' : '') };
}

/** 「見送る」ボタン。別の素材で作り直す */
function skip(token) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const j = findJob_(token);
    if (!j) return { ok: false, message: '投稿候補が見つかりません' };
    if (j.r['状態'] !== ST.ready) return { ok: false, message: 'この投稿は「' + j.r['状態'] + '」です' };
    j.r['状態'] = ST.skipped;
    saveRow_(j.t, j.r);
    // 同じ柱で見送った素材は、今回の作り直しでは使わない
    const skipped = j.t.rows.filter(function (r) { return r['状態'] === ST.skipped && r['素材ID']; }).slice(-6).map(function (r) { return r['素材ID']; });
    try {
      createJob_({ pillarIdx: Number(j.spec.pillarIdx || 0), format: j.spec.format || 'reel', excludeMaterials: skipped,
        avoidHandles: j.r['素材ID'] ? [] : [j.r.handle], memo: '見送りの作り直し',
        news: j.spec.newsRow ? news_(Number(j.spec.newsRow)) : null });
      return { ok: true, message: '見送りました。別の素材で作り直します(最長2時間ほどでメールが届きます)。ドライブの「できあがり」に入ったものは使わないでください' };
    } catch (e) {
      return { ok: true, message: '見送りました。作り直しはできませんでした: ' + e.message };
    }
  } finally { lock.releaseLock(); }
}

/* ───────── 毎朝の見回り ───────── */

function dailyChores() {
  const errors = [];
  try { syncProducts(); } catch (e) { errors.push('商品の同期: ' + e.message); }
  try { if (props_().getProperty('ANTHROPIC_API_KEY')) scenePhotos_(12, false); } catch (e) { Logger.log('使用シーンの写真の判定: ' + e); }
  try {
    const t = table_('log');
    const hours = function (d) { return d ? (now_().getTime() - new Date(d).getTime()) / 3600000 : 0; };
    t.rows.forEach(function (r) {
      if (r['状態'] === ST.ready && hours(r['通知日時']) > 20 && String(r['メモ']).indexOf('催促済み') < 0) {
        notify_('投稿をお願いします(まだ「投稿済み」になっていません)', '商品: ' + r['商品名'] + '\n' +
          (r['できあがりフォルダ'] ? '保存先: ' + r['できあがりフォルダ'] + '\n' : '') + '確認画面:\n' + r['確認URL'] +
          '\n\n投稿したら、確認画面の「投稿済みにする」を押してください。使わない場合は「見送る」を押してください。', false);
        r['メモ'] = (r['メモ'] + ' / 催促済み').replace(/^ \/ /, '');
        saveRow_(t, r);
      }
      if ((r['状態'] === ST.wait || r['状態'] === ST.making) && hours(r['作成日時']) > 6 && String(r['メモ']).indexOf('遅延通知済み') < 0) {
        errors.push('動画がまだできていません(' + r['商品名'] + ')。GitHubの「Actions」が止まっていないか確認してください');
        r['状態'] = ST.wait;
        r['メモ'] = (r['メモ'] + ' / 遅延通知済み').replace(/^ \/ /, '');
        saveRow_(t, r);
      }
    });
  } catch (e) { errors.push('見回り: ' + e.message); }
  if (errors.length) notify_('確認が必要なことがあります', errors.join('\n\n'), true);
}

/* ───────── 接続の設定と動作チェック用 ───────── */

/** AIの接続を確かめる(スクリプト プロパティ ANTHROPIC_API_KEY を入れたあとに実行) */
function testAI() {
  const out = claude_(conf_(), [{ type: 'text', text: '次のJSONだけを返してください: {"ok": true}' }]);
  Logger.log(out ? 'AIに接続できました' : 'ANTHROPIC_API_KEY が未設定です');
}

/**
 * サイトの商品写真をAIが見て、「使用シーンの写真番号」が空の商品に番号を入れる。
 * 人が着ている場面(着用写真)がない商品には 0 が入る。入った番号は「商品」シートで直せる。
 * 商品が多いと1回では終わらない。「残り0件」と出るまで、くり返し実行する(毎朝、少しずつ自動でも進む)。
 */
function suggestScenePhotos() { scenePhotos_(1000, true); }

function scenePhotos_(limit, verbose) {
  ensureColumns_('prod');
  const c = conf_();
  const t = table_('prod');
  const start = new Date().getTime();
  const empty = function (r) { return r['使用シーンの写真番号'] === '' || r['使用シーンの写真番号'] === undefined; };
  const todo = t.rows.filter(empty);
  let done = 0;
  for (let k = 0; k < todo.length && done < limit; k++) {
    if (new Date().getTime() - start > 4 * 60 * 1000) break;   // 実行時間の上限の手前で止める
    const r = todo[k];
    const list = photos_(r).slice(0, 6);
    const content = [];
    list.forEach(function (u, i) {
      const img = webImage_(u);
      if (!img) return;
      content.push({ type: 'text', text: '写真' + (i + 1) + ':' });
      content.push({ type: 'image', source: { type: 'base64', media_type: img.media_type, data: img.data } });
    });
    if (!content.length) continue;
    content.push({ type: 'text', text: 'Pick the photo where a person is wearing the product (full or upper body, a styled scene) that works best as the first shot of a vertical video. ' +
      'Do not pick product-only shots on a plain background, flat lays, or close-ups of details. If there is none, answer 0. Return ONLY this JSON: {"n": number}' });
    try {
      const out = claude_(c, content);
      if (!out) { Logger.log('ANTHROPIC_API_KEY が未設定です'); return; }
      const n = parseInt(out.n, 10);
      r['使用シーンの写真番号'] = n >= 1 && n <= list.length ? n : 0;
      saveRow_(t, r);
      done++;
      if (verbose) Logger.log(r['商品名'] + ': ' + (n >= 1 ? n + '番' : '使用シーンの写真なし'));
    } catch (e) { Logger.log(r['商品名'] + ': 判定できませんでした(' + e.message + ')'); }
  }
  Logger.log('今回 ' + done + '件、残り ' + (todo.length - done) + '件' + (todo.length - done > 0 ? '(もう一度実行してください)' : ''));
}

/** メールが届くか確かめる */
function testMail() { notify_('テスト', 'このメールが届けば、通知の設定はできています。', true); }
