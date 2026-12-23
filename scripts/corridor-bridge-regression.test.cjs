/* eslint-disable @typescript-eslint/no-require-imports */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const root = path.resolve(__dirname, '..');
const cache = new Map();
function load(file) {
  const absolute = path.resolve(root, file);
  if (absolute.endsWith('.json')) return JSON.parse(fs.readFileSync(absolute, 'utf8'));
  if (cache.has(absolute)) return cache.get(absolute).exports;
  const mod = { exports: {} }; cache.set(absolute, mod);
  const compiled = ts.transpileModule(fs.readFileSync(absolute, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText;
  const resolve = name => {
    const base = name.startsWith('@/') ? path.join(root, 'src', name.slice(2)) : path.resolve(path.dirname(absolute), name);
    const resolved = [base, base + '.ts', base + '.tsx'].find(candidate => fs.existsSync(candidate) && fs.statSync(candidate).isFile());
    assert.ok(resolved, `Missing local dependency ${name}`);
    return load(resolved);
  };
  vm.runInThisContext(`(function(require,module,exports){${compiled}\n})`, { filename: absolute })(resolve, mod, mod.exports);
  return mod.exports;
}
const { parseCorridorEvent, buildCorridorCatalog, isPurchasableProduct, CORRIDOR_CHANNEL } = load('src/lib/storefront/corridorBridge.ts');
const makeProduct = (overrides = {}) => ({ id: 'new-product', name: 'Test Shirt', category: '셔츠', price: 170000, image: 'https://images.example.com/a.jpg', images: ['https://images.example.com/a.jpg'], description: 'Original full description', isSoldOut: false, ...overrides });

test('malformed and unrelated messages cannot invoke storefront commands', () => {
  for (const data of [null, {}, 'open-cart', { type: 'open-cart' }, { channel: 'other', type: 'open-cart' }, { channel: CORRIDOR_CHANNEL, type: 'open-info', info: 'admin' }, { channel: CORRIDOR_CHANNEL, type: 'open-product', id: 'a', imageIndex: -1 }, { channel: CORRIDOR_CHANNEL, type: 'open-product', id: 'a', imageIndex: 1.2 }, { channel: CORRIDOR_CHANNEL, type: 'add-to-cart', id: '' }]) assert.equal(parseCorridorEvent(data), null);
});

test('cart commands discard client-supplied prices, names, and availability', () => {
  assert.deepEqual(parseCorridorEvent({ channel: CORRIDOR_CHANNEL, type: 'add-to-cart', id: 'a', price: 1, name: 'forged', isSoldOut: false }), { type: 'add-to-cart', id: 'a' });
  assert.deepEqual(parseCorridorEvent({ channel: CORRIDOR_CHANNEL, type: 'checkout', id: 'a', price: 1, name: 'forged', isSoldOut: false }), { type: 'checkout', id: 'a' });
  assert.deepEqual(parseCorridorEvent({ channel: CORRIDOR_CHANNEL, type: 'open-product', id: 'a', imageIndex: 3 }), { type: 'open-product', id: 'a', imageIndex: 3 });
});

test('sold-out, missing, test and invalid-price products cannot be purchased', () => {
  assert.equal(isPurchasableProduct(makeProduct()), true);
  for (const product of [undefined, makeProduct({ isSoldOut: true }), makeProduct({ price: 0 }), makeProduct({ price: NaN }), makeProduct({ price: 1.2 }), makeProduct({ price: -1 }), makeProduct({ id: 'manual-nicepay-test-10krw' })]) assert.equal(isPurchasableProduct(product), false);
});

test('asset geometry follows the product ID while sold-out products are lined up at the end', () => {
  const film = makeProduct({ id: 'f8958fbd-4c5d-47b8-8ff8-f0906710af77', name: 'FILM PANTS 블랙 팬츠', category: '팬츠', isSoldOut: true, price: 150000 });
  const shirt = makeProduct({ id: '0bd32ac1-282a-4d1f-bc96-e448e5147975', isSoldOut: false });
  const jacket = makeProduct({ id: '7cd29c56-20a4-4677-813e-adbf1043b256', name: 'Re: flower of evil jacket', category: '아우터', isSoldOut: true, price: 220000 });
  const first = buildCorridorCatalog([film, jacket, shirt], []).pieces;
  const reordered = buildCorridorCatalog([shirt, film, jacket], []).pieces;
  assert.deepEqual(first, reordered);
  assert.equal(first[0].id, shirt.id);
  assert.equal(first[0].isSoldOut, false);
  assert.match(first[0].cutoutImg, /garment_01.webp$/);
  assert.equal(first[0].mountStyle, 'existing');
  assert.equal(first[1].id, film.id);
  assert.equal(first[1].isSoldOut, true);
  assert.match(first[1].cutoutImg, /garment_00.webp$/);
  assert.equal(first[1].price, 150000);
  assert.equal(first[1].priceText, '150,000원');
  assert.equal(first[2].id, jacket.id);
  assert.equal(first[2].isSoldOut, true);
  assert.match(first[2].cutoutImg, /garment_12.webp$/);
});

test('sold-out archive collections with zero price line up at the end as non-purchasable archive pieces', () => {
  const active = makeProduct({ id: '0bd32ac1-282a-4d1f-bc96-e448e5147975', name: 'CAMERA SHIRT', isSoldOut: false, price: 170000 });
  const berserk = makeProduct({ id: 'eade6ef2-0a1c-4a68-ae97-e5ec44a8fa00', name: 'BERSERK Jacket', category: '아우터', isSoldOut: true, price: 0 });
  const doll = makeProduct({ id: '094e4661-e7e5-4609-8c84-291c35c245d7', name: 'Check Kitty', category: '인형', isSoldOut: true, price: 28000 });
  const pieces = buildCorridorCatalog([doll, berserk, active], []).pieces;
  assert.deepEqual(pieces.map(piece => piece.id), [active.id, berserk.id, doll.id]);
  assert.equal(pieces[1].priceText, 'ARCHIVE');
  assert.equal(pieces[1].isSoldOut, true);
  assert.equal(isPurchasableProduct(berserk), false);
});

test('new actual products use their own image; hidden payment fixtures never enter the scene', () => {
  const result = buildCorridorCatalog([makeProduct(), makeProduct({ id: 'manual-nicepay-test-10krw' })], []);
  assert.equal(result.pieces.length, 1);
  assert.equal(result.pieces[0].cutoutImg, 'https://images.example.com/a.jpg');
  assert.deepEqual(result.pieces[0].gallery, ['https://images.example.com/a.jpg']);
});

test('a garment with a 3D model points at files that exist, and every other garment stays a photo', () => {
  const read = file => fs.readFileSync(path.join(root, file), 'utf8');
  const models = {
    '982b4666-41dd-4002-937f-f49e692721ee': { src: '/corridor/assets/models/blueprint-jacket-v2', height: 3.2, cloth: 'denim' },
    '9bb618c6-f95d-4058-b0bc-101f6e701603': { src: '/corridor/assets/models/corduroy-fishtail-v1', height: 4.8, cloth: 'corduroy' },
  };
  const pieces = buildCorridorCatalog([...Object.keys(models).map(id => makeProduct({ id, category: '아우터' })), makeProduct()], []).pieces;
  assert.equal(pieces.find(piece => piece.id === 'new-product').model3d, null);
  for (const [id, model] of Object.entries(models)) {
    const piece = pieces.find(entry => entry.id === id);
    assert.deepEqual(piece.model3d, model);
    assert.ok(piece.cutoutImg, 'the photo remains as the fallback');
    const loader = read('public/corridor/garment3d.js') + read(`public/corridor/garment-${model.cloth}.js`);
    assert.match(loader, new RegExp(`${model.cloth}: \\(\\) => import`));
    const files = [...loader.matchAll(/`\$\{src\}\/([a-z-]+)(\$\{size\})?\.(webp|bin)`/g)];
    assert.ok(files.length >= 6);
    for (const [, name, sized, extension] of files) for (const size of sized ? ['', '-small'] : ['']) {
      assert.ok(fs.existsSync(path.join(root, 'public', model.src, `${name}${size}.${extension}`)), `${name}${size}.${extension}`);
    }
  }
});

test('the corridor page, its modules and the iframe share one cache version', () => {
  const read = file => fs.readFileSync(path.join(root, file), 'utf8');
  const version = read('src/app/components/subculture/CorridorShowroom.tsx').match(/corridor\/index\.html\?v=([\w-]+)/)[1];
  const modules = fs.readdirSync(path.join(root, 'public/corridor')).filter(file => file.endsWith('.js')).map(file => read(`public/corridor/${file}`)).join('\n');
  const tags = [...(read('public/corridor/index.html') + modules).matchAll(/\.(?:js|css)\?v=([\w-]+)/g)].map(match => match[1]);
  assert.ok(tags.length >= 4);
  assert.deepEqual([...new Set(tags)], [version]);
});
