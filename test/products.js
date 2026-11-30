// サイト(zero-tex.com)の /products.json と同じ形の仮データ。商品名・タグの形はサイトの実例に合わせた
const img = (h, n) => Array.from({ length: n }, (_, i) => ({ src: `http://127.0.0.1:8765/img/${i === 0 ? 'product' : 'detail'}_placeholder.jpg?p=${h}${i}` }));
const P = (handle, title, type, tags, n, body, available, price) => ({ handle, title, vendor: 'ZERO-TEX', product_type: type, tags, body_html: `<p>${body || title}</p>`,
  variants: [{ title: 'M / WHITE', price: String(price || 9350), available: available !== false }], images: img(handle, n) });
module.exports = { products: [
  P('zto-2109p-shirt001', "【ZTO-2109P-SHIRT001】Men's 5GUARD White Shirt (Light weight)", 'TOPS', ['2026S/S', 'Men', 'See-through Prevention'], 6,
    '透けにくく、蒸れにくい白シャツ。撥水と防汚、シワになりにくい5つの機能をひとつに。', true, 15400),
  P('zto-2109p-shirt002', "【ZTO-2109P-SHIRT002】Women's 5GUARD White Shirt (Light weight)", 'TOPS', ['2026S/S', 'See-through Prevention', 'Women'], 7,
    '透けにくい白シャツ。撥水と防汚の機能つき。'),
  P('zto-2503-pt001w', '【ZTO-2503-PT001W】 DWR Sizeless Pants', 'PANTS', ['2025F/W', 'Utility', 'Women'], 5, '撥水加工のイージーパンツ。サイズを選ばないゆったりした形。', true, 6600),
  P('zto-2503-pt001', '【ZTO-2503-PT001M】 DWR Sizeless Pants', 'PANTS', ['2025F/W', 'Men', 'Utility'], 5, '撥水加工のイージーパンツ。', true, 6600),
  P('zto-2804-shoes001', '【ZTO-2804-SHOES001】 Water protect&repellent Sneaker', 'FOOTWEAR', ['2025F/W', 'UNISEX'], 4, '雨の日も履ける、撥水のスニーカー。', true, 6600),
  P('zto-2116pa-pk001', '【ZTO-2116PA-PK001】 DWR Air Parka', 'OUTERWEAR', ['2025F/W', 'Light and breathable', 'UNISEX'], 5, '軽くて通気性のよい撥水パーカー。', true, 9900),
  P('zto-2804-bag001', '【ZTO-2804-BAG001】 DWR Shopping Tote Bag', 'ACCESSORY', ['2025F/W', 'UNISEX', 'Utility'], 2, '', false, 3300),
  P('zto-2900-short001', '【ZTO-2900-SHORT001】 DWR Shorts', 'PANTS', 'UNISEX, Utility', 3, '撥水のショートパンツ。'),
] };
