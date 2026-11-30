// 動画づくり側(run_job.py)との通しテスト用: Google側の代役をHTTPで立てる
const http = require('http'), fs = require('fs'), path = require('path');
const { load, world, rootDrive } = require('./mock');
const { products } = require('./products');
const api = load();
const A = f => fs.readFileSync(path.join(__dirname, '../assets', f));
world.now = new Date('2026-11-30T00:00:00Z');
// SAMPLE_AI=1 のときは、AIの代わりに見本の文章を返す(見本動画用)
const SAMPLE = {
  copy: '白シャツの、その先へ。', copy_lines: ['A white shirt for busy days', 'Less see-through, less stuffy'],
  point: '撥水と防汚のちから', point_lines: ['Water-repellent finish', 'Resists everyday stains'],
  tagline: 'Toward zero stress', notice_title: 'ストレス、ゼロへ。', notice_lines: ['環境負荷、ゼロへ。', 'Toward zero environmental impact'],
  caption: '朝の通勤も、白シャツで軽やかに。透けにくく、撥水と防汚の機能つきです。\n\nA white shirt for your commute. Less see-through, with a water-repellent, stain-resistant finish.\n\nプロフィールのリンクからご覧いただけます。\nShop via the link in our bio.\n\n#zerotex #ゼロテックス #撥水 #透けない白シャツ',
  pick: 1 };
if (process.env.SAMPLE_AI) world.props.ANTHROPIC_API_KEY = 'sample';
world.fetch = (url, opt) => {
  if (url.includes('/products.json')) return { body: { products } };
  if (url.includes('api.anthropic.com')) { const want = JSON.parse(JSON.parse(opt.payload).messages[0].content.filter(c => c.type === 'text' && c.text.includes('Return ONLY JSON with these keys:\n')).pop().text.split('Return ONLY JSON with these keys:\n')[1]);
    const o = {}; Object.keys(want).forEach(k => { o[k] = SAMPLE[k]; }); return { body: { content: [{ type: 'text', text: JSON.stringify(o) }] } }; }
  if (url.startsWith('http://raw.local/')) {   // できた動画・写真(run_job.py が docs/v に置いたもの)
    const f = path.join(__dirname, '..', 'docs', url.replace('http://raw.local/', ''));
    return fs.existsSync(f) ? { bytes: fs.readFileSync(f), body: '', headers: { 'Content-Type': /\.mp4$/.test(f) ? 'video/mp4' : 'image/jpeg' } } : { code: 404, body: 'Not Found' }; }
  return { bytes: Buffer.from('x'), body: '', headers: { 'Content-Type': 'image/jpeg' } }; };
api.setup();
{ const t = api.table_('conf'); const r = t.rows.find(x => x['項目'] === '投稿の形式'); t.sh.getRange(r._row, 2).setValue(process.env.FORMAT || '交互'); }
const root = rootDrive.folders[0];
{ const t = api.table_('prod'); const col = t.head.indexOf('フォルダを作る') + 1;   // 2商品だけフォルダを作る
  t.rows.filter(r => ['zto-2109p-shirt001', 'zto-2116pa-pk001'].includes(r.handle)).forEach(r => t.sh.getRange(r._row, col).setValue(true));
  api.syncProducts(); }
const un = n => root.folders.find(f => f.name.includes(n)).folders.find(f => f.name === '未使用');
un('SHIRT001').add('wear1.jpg', 'image/jpeg', A('wear_placeholder.jpg'));
un('着こなし・シーン').add('life.jpg', 'image/jpeg', A('wear_placeholder.jpg'));
un('Air Parka').add('実写_clip.mp4', 'video/mp4', fs.readFileSync(process.argv[2]));
api.table_('news').sh.appendRow(['年末年始のお届け', '12/26までのご注文で年内発送', 'Order by Dec 26 to ship this year', '', '']);
api.makeNow();                       // お知らせ(告知型)
for (let i = 0; i < 5; i++) { world.props.PILLAR_IDX = String(i); if (i !== 2) api.makeNow(); }
console.log(api.table_('log').rows.map(r => r['柱'] + ':' + r['テンプレート'] + ':' + r['商品名']).join('\n'));
const reports = [];
http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  if (u.pathname.startsWith('/img/')) { res.writeHead(200, { 'Content-Type': 'image/jpeg' }); return res.end(A(path.basename(u.pathname))); }
  if (req.method === 'POST') { let b = ''; req.on('data', d => b += d); req.on('end', () => { const out = api.doPost({ postData: { contents: b } }); reports.push(JSON.parse(b)); // Apps Script と同じく 302 で返す
      res.writeHead(302, { Location: '/echo?d=' + encodeURIComponent(out.text) }); res.end(); }); return; }
  if (u.pathname === '/echo') { res.writeHead(200); return res.end(u.searchParams.get('d')); }
  if (u.pathname === '/state') { res.writeHead(200); return res.end(JSON.stringify({ rows: api.table_('log').rows.map(r => [r['状態'], r['柱'], r['形式'], r['できあがりフォルダ'], r['メモ']]),
    done: rootDrive.folders[0].folders.find(f => f.name === 'できあがり').folders.map(f => [f.name, f.files.map(x => x.name + ':' + x.bytes.length)]), mails: world.mails.map(m => m.subject) }, null, 1)); }
  const out = api.doGet({ parameter: Object.fromEntries(u.searchParams) }); res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(out.text);
}).listen(8765, () => { require('fs').writeFileSync(process.env.KEYFILE || '/dev/null', world.props.WEBAPP_KEY); console.log('合言葉: ' + world.props.WEBAPP_KEY); });
