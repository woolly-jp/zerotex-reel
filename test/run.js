const assert = require('assert');
const { load, world, rootDrive } = require('./mock');
const { products } = require('./products');
const api = load();
let aiCalls = 0, aiReply = null, rawCalls = [];
world.now = new Date('2026-11-30T00:00:00Z'); // 月曜 9:00 JST
world.fetch = (url, opt) => {
  if (url.includes('/products.json')) return { body: { products } };
  if (url.includes('api.anthropic.com')) { aiCalls++; return { body: { content: [{ type: 'text', text: JSON.stringify(aiReply(JSON.parse(opt.payload))) }] } }; }
  if (url.includes('drive.google.com/thumbnail') || url.includes('/img/')) return { bytes: Buffer.from('img'), body: '', headers: { 'Content-Type': 'image/jpeg' } };
  if (url.includes('raw.example/')) { rawCalls.push(url); if (url.includes('missing')) return { code: 404, body: 'Not Found' };
    return { bytes: Buffer.from('media:' + url), body: '', headers: { 'Content-Type': /\.mp4$/.test(url) ? 'video/mp4' : 'image/jpeg' } }; }
  if (url.includes('instagram')) throw new Error('Instagramには接続しない: ' + url);
  throw new Error('想定外のURL: ' + url);
};
const T = k => api.table_(k).rows;
const ok = m => console.log('  ✓ ' + m);
const P = h => T('prod').find(r => r.handle === h);
const setP = (h, o) => { const t = api.table_('prod'); const r = t.rows.find(x => x.handle === h); Object.assign(r, o); t.sh.getRange(r._row, 1, 1, t.head.length).setValues([t.head.map(k => r[k] === undefined ? '' : r[k])]); };
const setConf = (k, v) => { const t = api.table_('conf'); const r = t.rows.find(x => x['項目'] === k); r['値'] = v; t.sh.getRange(r._row, 1, 1, 3).setValues([[r['項目'], v, r['説明']]]); };
const subs = f => f.folders.map(x => x.name).sort();
const post = o => JSON.parse(api.doPost({ postData: { contents: JSON.stringify(Object.assign({ key: world.props.WEBAPP_KEY }, o)) } }).text);

assert.strictEqual(api.limitHashtags_('本文\n\n#a #b ＃c #d #e #f #g', 6), '本文\n\n#a #b ＃c #d #e #f');
console.log('1. 準備、商品名の読み取り、選んだ商品だけのフォルダ');
api.setup();
assert.strictEqual(api.conf_()['投稿の形式'], '交互');
setConf('投稿の形式', 'リールのみ');   // 1〜9はリールだけで確かめる。交互は10で
const root = rootDrive.folders[0];
assert.strictEqual(root.name, 'ZERO-TEX投稿素材');
assert.strictEqual(T('prod').length, 8);
assert.deepStrictEqual(subs(root), ['できあがり', '着こなし・シーン'].sort(), '最初は商品フォルダを作らない');
const doneRoot = root.folders.find(f => f.name === 'できあがり');
assert.strictEqual(api.conf_()['投稿曜日'], '', '動作チェックまでは投稿曜日が空');
assert.strictEqual(api.conf_()['サイトURL'], 'https://zero-tex.com');
assert.strictEqual(api.conf_()['基本ハッシュタグ'], '#zerotex #ゼロテックス');
assert.ok(!('Instagram API版' in api.conf_()), 'Instagramの設定項目はない');
const show = h => [P(h)['表示名'], P(h)['品番'], P(h)['シリーズ'], P(h)['分類'], P(h)['季節']];
assert.deepStrictEqual(show('zto-2109p-shirt001'), ["Men's 5GUARD White Shirt (Light weight)", 'ZTO-2109P-SHIRT001', '5GUARD WHITE SHIRT', 'TOPS', '通年']);
assert.deepStrictEqual(show('zto-2109p-shirt002').slice(2), ['5GUARD WHITE SHIRT', 'TOPS', '通年'], 'メンズ・レディースは同じシリーズ');
assert.deepStrictEqual(show('zto-2503-pt001w'), ['DWR Sizeless Pants', 'ZTO-2503-PT001W', 'DWR SIZELESS PANTS', 'PANTS', '通年'], '【】の後ろの空白を取る');
assert.strictEqual(P('zto-2900-short001')['季節'], '春夏'); assert.strictEqual(P('zto-2109p-shirt001')['価格'], '¥15,400');
assert.strictEqual(P('zto-2804-bag001')['在庫'], false);
assert.strictEqual(P('zto-2109p-shirt001')['商品ページURL'], 'https://zero-tex.com/products/zto-2109p-shirt001');
setP('zto-2109p-shirt001', { 'フォルダを作る': true }); setP('zto-2116pa-pk001', { 'フォルダを作る': 'TRUE' });
api.syncProducts();
assert.deepStrictEqual(subs(root), ["【ZTO-2109P-SHIRT001】Men's 5GUARD White Shirt (Light weight)", '【ZTO-2116PA-PK001】 DWR Air Parka', 'できあがり', '着こなし・シーン'].sort());
root.folders.filter(f => f.name !== 'できあがり').forEach(f => assert.deepStrictEqual(subs(f), ['使用済み', '未使用', '次に使う'].sort()));
api.syncProducts(); assert.strictEqual(T('prod').length, 8); assert.strictEqual(root.folders.length, 4);
assert.strictEqual(world.triggers.length, 2);
assert.ok(T('facts').length >= 4 && T('facts').every(r => r['事実(日本語)'] && /^[\x00-\x7F]+$/.test(r['事実(英語)'])), 'ブランドの事実は日本語と英語');
ok('商品8件、品番とシリーズの分解、季節、チェックした2商品だけフォルダ、できあがりフォルダ、再同期で増えない');

console.log('2. 素材も使用シーンの写真もない → ディテール型で静かに作る(AIなし)');
world.props.PILLAR_IDX = '0';
let id = api.makeNow();
let row = T('log').find(r => r.ID === id);
assert.strictEqual(row['テンプレート'], 'detail');
assert.ok(row['メモ'].includes('AI未設定') && row['メモ'].includes('ディテール型'));
assert.ok(row['キャプション'].includes('#zerotex') && row['キャプション'].includes('プロフィールのリンク') && row['キャプション'].includes('Shop via the link in our bio.'), 'AIなしでも日英の定型文');
assert.ok(!P(row.handle)['商品名'].includes('Shorts'), '11月に春夏の商品(ショーツ)は選ばない');
assert.strictEqual(JSON.parse(row['設定JSON']).config.variant, P(row.handle)['品番'], '動画には品番を小さく');
assert.strictEqual(JSON.parse(row['設定JSON']).config.brand, 'ZERO-TEX');
ok('フォルダが空でも止まらない');

console.log('2b. フォルダのない商品も、サイトの写真で作る / AIによる着用写真の番号の提案');
{ setP('zto-2503-pt001w', { '使用シーンの写真番号': 3, '寄りの写真番号': 3 });
  world.props.PILLAR_IDX = '0';
  const jid = api.makeNow(); const jr = T('log').find(r => r.ID === jid); const sp = JSON.parse(jr['設定JSON']);
  assert.strictEqual(jr['テンプレート'], 'slide'); assert.strictEqual(jr.handle, 'zto-2503-pt001w');
  assert.ok(sp.files.wear_image.url.includes('zto-2503-pt001w2')); { const u = Object.values(sp.files).map(f => f.url); assert.strictEqual(new Set(u).size, u.length, '同じ写真は使わない'); }
  assert.strictEqual(sp.config.ai_image, false); assert.strictEqual(sp.config.name, 'DWR Sizeless Pants');
  setP('zto-2503-pt001w', { '使用シーンの写真番号': '', '寄りの写真番号': 2 });
  world.props.ANTHROPIC_API_KEY = 'k';
  aiReply = req => { const c = req.messages[0].content; return { n: c.filter(x => x.type === 'image').length >= 5 ? 2 : 0 }; };
  api.suggestScenePhotos();
  assert.strictEqual(P('zto-2109p-shirt001')['使用シーンの写真番号'], 2); assert.strictEqual(P('zto-2804-shoes001')['使用シーンの写真番号'], 0);
  const n = aiCalls; api.suggestScenePhotos(); assert.strictEqual(aiCalls, n, '判定済みはやり直さない');
  T('prod').forEach(r => setP(r.handle, { '使用シーンの写真番号': 0 }));
  delete world.props.ANTHROPIC_API_KEY; }
ok('サイトの写真で作成(札なし)、着用写真の番号の提案');

console.log('3. 柱を順に回す(AIあり、素材あり)');
world.props.ANTHROPIC_API_KEY = 'k'; world.props.PILLAR_IDX = '0';
T('prod').forEach(r => setP(r.handle, { '最終投稿日': '' }));
const fShirt = root.folders.find(f => f.name.includes('SHIRT001'));
const u = fShirt.folders.find(f => f.name === '未使用');
const a = u.add('a.jpg', 'image/jpeg'), b = u.add('b.png', 'image/png'); u.add('memo.heic', 'image/heic');
const fParka = root.folders.find(f => f.name.includes('Air Parka'));
const vid = fParka.folders.find(f => f.name === '未使用').add('実写_rain.mp4', 'video/mp4');
fParka.folders.find(f => f.name === '未使用').add('big.mov', 'video/quicktime', Buffer.alloc(31 * 1024 * 1024));
let sawImages = 0, sawPrompt = '', want = null;
aiReply = req => { const c = req.messages[0].content; sawImages = c.filter(x => x.type === 'image').length; sawPrompt = c.filter(x => x.type === 'text' && x.text.includes('Return ONLY JSON')).pop().text;
  want = JSON.parse(sawPrompt.split('Return ONLY JSON with these keys:\n')[1] || '{}');
  return { pick: 2, copy: '白シャツの、その先へ。', copy_lines: ['A white shirt for busy days', 'Less see-through, less stuffy', 'third', 'fourth line is dropped'],
    point: '撥水と防汚', point_lines: 'Water-repellent finish\nResists stains',
    caption: '朝の通勤も、白シャツで軽やかに。透けにくく、撥水と防汚の機能つきです。\n\nA white shirt for your commute. Less see-through, with a water-repellent, stain-resistant finish.\n\nMen\'s 5GUARD White Shirt\nプロフィールのリンクからご覧いただけます。\nShop via the link in our bio.\n\n#zerotex #ゼロテックス #撥水 #透けない白シャツ #通勤コーデ #functionalwear #waterrepellent',
    tagline: 'Toward zero stress', notice_title: 'ストレス、ゼロへ。', notice_lines: ['環境負荷、ゼロへ。', 'Toward zero environmental impact'] }; };
setP('zto-2109p-shirt001', { '次に投稿する': true });
const ids = [], seen = [];
for (let i = 0; i < 5; i++) { id = api.makeNow(); ids.push(id); row = T('log').find(r => r.ID === id); const spec = JSON.parse(row['設定JSON']);
  seen.push(row['柱'] + ':' + row['テンプレート'] + ':' + row.handle);
  { const u2 = Object.values(spec.files).map(f => f.url).filter(Boolean); assert.strictEqual(new Set(u2).size, u2.length, '同じ写真を2回使わない: ' + row['テンプレート']); }
  setP(row.handle, { '最終投稿日': new Date(world.now.getTime() + i * 1000) });
  if (i === 0) { assert.strictEqual(spec.config.price, ''); assert.deepStrictEqual(spec.config.copy_lines, ['A white shirt for busy days', 'Less see-through, less stuffy', 'third']);
    assert.deepStrictEqual(spec.config.point_lines, ['Water-repellent finish', 'Resists stains']);
    assert.strictEqual((row['キャプション'].match(/#/g) || []).length, 6, 'ハッシュタグは6個に削る'); assert.ok(!row['キャプション'].includes('#waterrepellent'));
    assert.ok(sawPrompt.includes('[Writing policy]') && sawPrompt.includes('日本語の本文') && sawPrompt.includes('ZERO-TEX') && sawPrompt.includes('bilingual') && sawPrompt.includes('NOT waterproof'), '方針と日英のルールがAIに渡る');
    assert.ok(/Japanese/.test(want.copy) && /English/.test(want.copy_lines) && !('caption_ja' in want), '動画の大きい文字は日本語、添える行は英語');
    assert.strictEqual(row.handle, 'zto-2109p-shirt001', '素材のある商品を選ぶ'); assert.strictEqual(spec.files.wear_image.drive_id, b.id, 'AIが2番を選ぶ'); assert.strictEqual(sawImages, 4); assert.strictEqual(spec.config.ai_image, true);
    assert.ok(!row['メモ'].includes('要確認'), '商品ページにある機能(透け・撥水・防汚)は要確認にしない: ' + row['メモ']); }
  if (i === 1) { assert.strictEqual(spec.config.template, 'zoom'); assert.strictEqual(row['柱'], '着こなし・シーン'); assert.strictEqual(spec.files.wear_image.drive_id, vid.id, '動画が優先される'); assert.strictEqual(spec.config.ai_image, false, '実写_は札なし'); }
  if (i === 2) { assert.strictEqual(row['柱'], 'ブランドの考え'); assert.deepStrictEqual(spec.config.copy_lines, []); assert.deepStrictEqual(spec.config.notice_lines, ['環境負荷、ゼロへ。', 'Toward zero environmental impact']);
    assert.ok(sawPrompt.includes('Theme (brand fact, Japanese): ストレス、ゼロへ。') && sawPrompt.includes('Theme (brand fact, English)')); assert.ok(!spec.files.wear_image);
    assert.ok(!/[(、]環境/.test(row['メモ']), 'ブランドの事実にある環境の話は要確認にしない: ' + row['メモ']); }
  if (i === 3) { assert.strictEqual(row['柱'], '機能のしくみ'); assert.ok(!spec.files.wear_image, 'AI画像は使わない'); assert.ok(sawPrompt.includes('ONE function'));
    assert.ok(spec.files.extra_image.url !== spec.files.detail_image.url && spec.files.extra_image.url !== spec.files.product_image.url); }
}
console.log('    ' + seen.join('\n    '));
{ const bi = ids.map(x => JSON.parse(T('log').find(r => r.ID === x)['設定JSON']).config.bgm_index); for (let i = 1; i < bi.length; i++) assert.strictEqual(bi[i], bi[i - 1] + 1, '曲の番号が1つずつ進む'); }
assert.deepStrictEqual(seen.map(s => s.split(':')[1]), ['slide', 'zoom', 'notice', 'detail', 'slide']);
assert.ok(!seen.some(s => /bag001|short001/.test(s)), '在庫切れと季節外は選ばない');
assert.strictEqual(world.props.PILLAR_IDX, '0');
ok('5つの柱が順に回る、日英の注文、動画優先、AIのトンマナ選択、HEICと30MB超は対象外');

console.log('3b. 機能・環境の言い方の確認(商品ページにないものは書き直させ、残れば要確認)');
assert.deepStrictEqual([...api.claimGaps_('撥水加工で、雨の日も気にならない。Water-repellent.', '撥水加工のパンツ')], []);
assert.deepStrictEqual([...api.claimGaps_('完全に防水です。Waterproof.', '撥水加工のパンツ')], ['防水'], '撥水を防水と書かない');
assert.deepStrictEqual([...api.claimGaps_('サステナブルな素材です', '撥水加工のパンツ')], ['環境']);
assert.deepStrictEqual([...api.claimGaps_('A see-through-free white shirt', '透けにくい白シャツ')], [], '日本語の説明でも英語の言い方を判定できる');
{ let calls = 0; aiReply = () => { calls++; return { copy: '最高の一枚。', caption: '最高の白シャツ。完全防水でサステナブル。\nThe best shirt. Waterproof.\n#zerotex' }; };
  world.props.PILLAR_IDX = '0'; const jid = api.makeNow(); const jr = T('log').find(r => r.ID === jid);
  assert.strictEqual(calls, 2, '1回だけ書き直させる'); assert.ok(jr['メモ'].includes('要確認: 最上級')); assert.ok(jr['メモ'].includes('防水') && jr['メモ'].includes('環境'), jr['メモ']); }
for (const bad of ['最高の白シャツ', '日本一の撥水', 'The best shirt.', 'World-class quality.', 'Perfect fit.', '完全防水', 'It will never stain.', '血行がよくなる']) assert.ok(api.ngHits_(bad).length, bad);
assert.strictEqual(api.ngHits_('撥水と防汚の機能つき。透けにくい白シャツ。Water-repellent and stain-resistant. #zerotex').length, 0, 'ふつうの機能の文は止めない');
ok('撥水→防水の言いすぎ、商品ページにない環境の言い方、最上級を検出');

console.log('4. 動画づくりとの受け渡し、ドライブとメールで届ける');
const key = world.props.WEBAPP_KEY;
assert.strictEqual(JSON.parse(api.doGet({ parameter: { action: 'peek', key: 'x' } }).text).error, 'forbidden');
const pending = JSON.parse(api.doGet({ parameter: { action: 'peek', key } }).text).pending; assert.strictEqual(pending, 8);
const job = JSON.parse(api.doGet({ parameter: { action: 'job', key } }).text);
assert.ok(job.id && /^\d{8}-[0-9a-f]{40}\.mp4$/.test(job.file_name) && job.config.template);
const fileRes = JSON.parse(api.doGet({ parameter: { action: 'file', key, id: a.id } }).text); assert.strictEqual(fileRes.name, 'a.jpg');
world.mails.length = 0;
assert.ok(post({ action: 'done', id: ids[1], video_url: 'https://u.github.io/zerotex-reel/v/x.mp4', raw_urls: ['https://raw.example/docs/v/x.mp4'] }).ok);
{ const r1 = T('log').find(r => r.ID === ids[1]); assert.strictEqual(r1['状態'], '投稿待ち');
  const f = doneRoot.folders[0]; assert.ok(f && f.name.startsWith('20261130 リール') && f.name.includes('Air Parka'), f && f.name);
  assert.deepStrictEqual(f.files.map(x => x.name).sort(), ['キャプション.txt', '動画.mp4'].sort());
  assert.strictEqual(f.files.find(x => x.name === '動画.mp4').bytes.toString(), 'media:https://raw.example/docs/v/x.mp4');
  assert.strictEqual(f.files.find(x => x.name === 'キャプション.txt').bytes.toString(), r1['キャプション']);
  const m = world.mails[0]; assert.ok(m.subject.startsWith('【ZERO-TEX投稿】') && m.subject.includes('投稿候補ができました'));
  assert.ok(m.body.includes(f.getUrl()) && m.body.includes('?t=' + ids[1]) && m.body.includes('── キャプション ──') && m.body.includes('Shop via the link in our bio.') && m.body.includes('投稿済みにする'));
  const rv = api.getReview(ids[1]); assert.strictEqual(rv.folder, f.getUrl()); assert.strictEqual(rv.state, '投稿待ち'); }
assert.strictEqual(api.doGet({ parameter: { t: ids[1] } }).token, ids[1]);
ok('合言葉なしは拒否、注文の受け渡し、ドライブに動画とキャプション.txt、メールに保存先とキャプション');

console.log('4b. ドライブに保存できなくても、メールは届く');
world.mails.length = 0;
post({ action: 'done', id: ids[2], video_url: 'https://u.github.io/zerotex-reel/v/m.mp4', raw_urls: ['https://raw.example/docs/v/missing.mp4'] });
{ const r2 = T('log').find(r => r.ID === ids[2]); assert.strictEqual(r2['状態'], '投稿待ち'); assert.ok(r2['メモ'].includes('ドライブに保存できませんでした'));
  assert.ok(world.mails[0].body.includes('確認画面から保存してください')); assert.ok(rawCalls.filter(x => x.includes('missing')).length >= 2, 'やり直してから諦める'); }
ok('保存の失敗をメモとメールで伝える');

console.log('5. 投稿済みにする、キャプションを直す');
let r = api.saveCaption(ids[1], '直したキャプション\n#zerotex'); assert.ok(r.ok);
{ const f = doneRoot.folders[0]; assert.strictEqual(f.files.find(x => x.name === 'キャプション.txt').bytes.toString(), '直したキャプション\n#zerotex', 'ドライブのキャプション.txt も直る'); }
r = api.markPosted(ids[1], 'https://www.instagram.com/reel/abc/'); assert.ok(r.ok, r.message);
{ const rv = api.getReview(ids[1]); assert.strictEqual(rv.state, '投稿済み'); assert.strictEqual(rv.permalink, 'https://www.instagram.com/reel/abc/'); }
assert.strictEqual(vid.parent.name, '使用済み'); assert.strictEqual(vid.parent.parent, fParka); assert.strictEqual(a.parent.name, '未使用'); assert.strictEqual(b.parent.name, '未使用');
assert.ok(P('zto-2116pa-pk001')['最終投稿日']);
r = api.markPosted(ids[1], ''); assert.ok(!r.ok, '二重に記録しない');
r = api.markPosted(ids[2], 'not a url'); assert.ok(r.ok); assert.strictEqual(T('log').find(x => x.ID === ids[2])['投稿URL'], '', 'URLでなければ空');
{ const f = T('facts').find(x => x['使用日']); assert.ok(f, 'ブランドの事実の使用日が入る'); }
ok('投稿済みで素材を使用済みへ、最終投稿日、ネタの使用日、二重記録なし');

console.log('6. 見送る → 別の素材で作り直し');
post({ action: 'done', id: ids[0], video_url: 'https://u.github.io/zerotex-reel/v/y.mp4', raw_urls: ['https://raw.example/docs/v/y.mp4'] });
const before = T('log').length;
r = api.skip(ids[0]); assert.ok(r.ok);
const remake = T('log')[before]; assert.strictEqual(remake['テンプレート'], 'slide'); assert.notStrictEqual(remake['素材ID'], b.id); assert.ok(remake['素材ID']); assert.ok(remake['メモ'].includes('見送りの作り直し'));
assert.strictEqual(b.parent.name, '未使用');
ok('見送った素材を避けて作り直す(素材は未使用に残る)');

console.log('7. 失敗の通知、催促、お知らせの差し込み、投稿曜日');
world.mails.length = 0;
post({ action: 'failed', id: ids[3], error: 'cannot identify image file' });
assert.ok(world.mails[0].subject.includes('動画を作れませんでした') && world.mails[0].to.includes('owner@example.com'));
post({ action: 'done', id: ids[4], video_url: 'https://u.github.io/zerotex-reel/v/z.mp4', raw_urls: ['https://raw.example/docs/v/z.mp4'] });
world.now = new Date(world.now.getTime() + 26 * 3600000); world.mails.length = 0;
api.dailyChores();
assert.ok(world.mails.some(m => m.subject.includes('投稿をお願いします') && m.body.includes('投稿済みにする')));
assert.ok(world.mails.some(m => m.body.includes('動画がまだできていません')));
world.mails.length = 0; api.dailyChores(); assert.ok(!world.mails.some(m => m.subject.includes('投稿をお願いします')), '催促は1回だけ');
api.table_('news').sh.appendRow(['年末年始のお届け', '12/26までのご注文で年内発送', 'Order by Dec 26 to ship this year', 'Sneaker', '']);
const pi = world.props.PILLAR_IDX; id = api.makeNow(); row = T('log').find(x => x.ID === id); const sp = JSON.parse(row['設定JSON']);
assert.strictEqual(row['柱'], 'お知らせ'); assert.strictEqual(sp.config.notice_title, '年末年始のお届け'); assert.ok(row['商品名'].includes('Sneaker')); assert.strictEqual(world.props.PILLAR_IDX, pi);
const nid2 = api.makeNow(); assert.notStrictEqual(T('log').find(x => x.ID === nid2)['柱'], 'お知らせ', 'お知らせは1回だけ');
post({ action: 'done', id, video_url: 'https://u.github.io/zerotex-reel/v/n.mp4', raw_urls: ['https://raw.example/docs/v/n.mp4'] });
const nb = T('log').length; assert.ok(api.skip(id).ok); assert.strictEqual(T('log')[nb]['柱'], 'お知らせ', '見送りの作り直しもお知らせ');
world.now = new Date('2026-12-04T00:00:00Z'); const n0 = T('log').length; api.scheduledCreate(); assert.strictEqual(T('log').length, n0, '投稿曜日が空なら作らない');
setConf('投稿曜日', '月,水,金');
world.now = new Date('2026-12-03T00:00:00Z'); api.scheduledCreate(); assert.strictEqual(T('log').length, n0, '木曜は作らない');
world.now = new Date('2026-12-04T00:00:00Z'); api.scheduledCreate(); assert.strictEqual(T('log').length, n0 + 1, '金曜は作る');
world.now = new Date('2026-12-07T00:00:00Z'); api.scheduledCreate(); assert.strictEqual(T('log').length, n0 + 2, '月曜は作る');
ok('失敗メール、投稿の催促は1回、お知らせ優先、投稿曜日が空なら作らない、月・水・金だけ作成');

console.log('8. 「次に投稿する」で商品を指名する');
for (const idx of ['0', '2', '3']) {
  setP('zto-2900-short001', { '次に投稿する': true }); world.props.PILLAR_IDX = idx;
  id = api.makeNow(); row = T('log').find(x => x.ID === id);
  assert.strictEqual(row.handle, 'zto-2900-short001', '季節外でもフォルダなしでも、指名した商品で作る(柱' + idx + ')'); assert.ok(row['メモ'].includes('次に投稿する'));
  assert.strictEqual(P('zto-2900-short001')['次に投稿する'], false, '指名は1回で外れる');
}
id = api.makeNow(); assert.notStrictEqual(T('log').find(x => x.ID === id).handle, 'zto-2900-short001', '次の回は通常の順番に戻る');
ok('指名した商品が最優先、使ったらチェックが外れる');

console.log('9. 同じシリーズ・同じ分類が続かない');
{ T('prod').forEach(x => setP(x.handle, { '最終投稿日': '' }));
  const seq = []; for (let i = 0; i < 5; i++) { world.props.PILLAR_IDX = '3'; id = api.makeNow(); const h = T('log').find(x => x.ID === id).handle; seq.push(P(h)['シリーズ'] + '/' + P(h)['分類']); setP(h, { '最終投稿日': new Date(world.now.getTime() + i * 1000) }); }
  for (let i = 1; i < seq.length; i++) assert.notStrictEqual(seq[i].split('/')[0], seq[i - 1].split('/')[0], 'シリーズが連続: ' + seq.join(' → '));
  console.log('    ' + seq.join(' → ')); }
ok('メンズ・レディース違いの同じシリーズを続けない');

console.log('10. リールとカルーセルを交互に');
{ setConf('投稿の形式', '交互'); world.props.FORMAT_IDX = '0'; world.props.PILLAR_IDX = '0';
  T('prod').forEach(x => setP(x.handle, { '最終投稿日': '' }));
  let lastWant = null;
  aiReply = req => { const c = req.messages[0].content; lastWant = JSON.parse(c[c.length - 1].text.split('Return ONLY JSON with these keys:\n')[1]);
    return { caption: '雨の日も、軽やかに。\n\nLight on rainy days.\n\nプロフィールのリンクからご覧いただけます。\nShop via the link in our bio.\n\n#zerotex #ゼロテックス', copy: '雨の日も。', tagline: 't' }; };
  const fm = []; const made = [];
  for (let i = 0; i < 4; i++) { const jid = api.makeNow(); made.push(jid); fm.push(T('log').find(x => x.ID === jid)['形式']); }
  assert.deepStrictEqual(fm, ['リール', 'カルーセル', 'リール', 'カルーセル'], '投稿ごとに交互: ' + fm.join(' → '));
  const cs = JSON.parse(T('log').find(x => x.ID === made[3])['設定JSON']);
  assert.strictEqual(cs.format, 'carousel'); assert.strictEqual(cs.config.template, 'carousel'); assert.ok(!/\.mp4$/.test(cs.file_name));
  assert.ok(cs.config.images.length >= 3 && cs.config.images.length <= 5, '写真は3〜5枚: ' + cs.config.images.length);
  assert.ok(!('copy' in lastWant) && !('tagline' in lastWant), 'カルーセルはキャプションだけ頼む');
  let cjob = JSON.parse(api.doGet({ parameter: { action: 'job', key } }).text); while (cjob.id && cjob.id !== made[3]) cjob = JSON.parse(api.doGet({ parameter: { action: 'job', key } }).text);
  assert.strictEqual(cjob.config.template, 'carousel');
  const names = cjob.config.images.map((k, i) => `${cjob.file_name}-${i + 1}.jpg`);
  world.mails.length = 0; const nf = doneRoot.folders.length;
  post({ action: 'done', id: made[3], image_urls: names.map(n => 'https://u.github.io/zerotex-reel/v/' + n), raw_urls: names.map(n => 'https://raw.example/docs/v/' + n) });
  const f = doneRoot.folders[nf]; assert.ok(f.name.includes('カルーセル'));
  assert.deepStrictEqual(f.files.map(x => x.name), [...names.map((n, i) => (i + 1) + '.jpg'), 'キャプション.txt'], '写真は 1.jpg, 2.jpg … の順');
  assert.ok(world.mails[0].body.includes('写真とキャプション') && world.mails[0].body.includes('形式: カルーセル'));
  const rv2 = api.getReview(made[3]); assert.strictEqual(rv2.format, 'カルーセル'); assert.strictEqual(rv2.images.length, names.length);
  assert.ok(api.markPosted(made[3], '').ok);
  setConf('投稿の形式', 'リールのみ'); { const j2 = api.makeNow(); assert.strictEqual(T('log').find(x => x.ID === j2)['形式'], 'リール'); } }
ok('投稿ごとに交互、カルーセルの写真を番号順にドライブへ、投稿済みにする');
console.log('\nすべて通りました');
