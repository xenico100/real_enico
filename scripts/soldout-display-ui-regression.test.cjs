/* eslint-disable @typescript-eslint/no-require-imports */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createRequire } = require('node:module');
const ts = require('typescript');

const root = path.resolve(__dirname, '..');
const nativeRequire = createRequire(path.join(root, 'package.json'));
const React = nativeRequire('react');
const { renderToStaticMarkup } = nativeRequire('react-dom/server');
const cache = new Map();

// Keep the real React hooks, cart provider, motion components and catalog rules.
// Only browser/Next.js adapters are stubbed; rendering never contacts a service.
function load(file) {
  const absolute = path.resolve(root, file);
  if (cache.has(absolute)) return cache.get(absolute).exports;
  const loaded = { exports: {} };
  cache.set(absolute, loaded);
  const compiled = ts.transpileModule(fs.readFileSync(absolute, 'utf8'), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.ReactJSX,
      esModuleInterop: true,
    },
    fileName: absolute,
  }).outputText;

  function mockRequire(name) {
    if (name.endsWith('.module.css')) {
      return { __esModule: true, default: new Proxy({}, { get: (_target, key) => String(key) }) };
    }
    if (name === 'next/image') {
      return {
        __esModule: true,
        default: function Image({ fill, unoptimized, priority, ...props }) {
          void fill;
          void unoptimized;
          void priority;
          return React.createElement('img', props);
        },
      };
    }
    if (name === 'next/dynamic') {
      return { __esModule: true, default: () => () => null };
    }
    if (name === '@/app/context/AuthContext') {
      return { useAuth: () => ({ isAuthenticated: false, user: null }) };
    }
    if (name === '@/lib/supabase/client') {
      return {
        getSupabaseBrowserClient() {
          throw new Error('UI regression tests must not access Supabase');
        },
      };
    }
    if (name.startsWith('@/') || name.startsWith('.')) {
      const base = name.startsWith('@/')
        ? path.join(root, 'src', name.slice(2))
        : path.resolve(path.dirname(absolute), name);
      const resolved = ['.ts', '.tsx'].map(extension => base + extension).find(fs.existsSync);
      assert.ok(resolved, `Unable to resolve local test module: ${name}`);
      return load(resolved);
    }
    return nativeRequire(name);
  }

  vm.runInThisContext(`(function(require,module,exports){${compiled}\n})`, {
    filename: absolute,
  })(mockRequire, loaded, loaded.exports);
  return loaded.exports;
}

const { FashionCartProvider } = load('src/app/context/FashionCartContext.tsx');
const { buildProductCatalog } = load('src/lib/storefront/productCatalog.ts');
const { ProductShowcase } = load('src/app/components/subculture/ProductShowcase.tsx');
const { ProductDetailPopup } = load('src/app/components/subculture/ProductDetailPopup.tsx');

const JACKET_ID = '7cd29c56-20a4-4677-813e-adbf1043b256';
const KITTY_ID = 'a75022d3-acae-4321-8b8c-4f896237193a';
const products = buildProductCatalog([
  {
    id: JACKET_ID,
    title: 'Re: flower of evil jacket',
    price: 220000,
    category: '아우터',
    images: ['https://images.example.com/jacket.jpg'],
    is_published: false,
  },
  {
    id: KITTY_ID,
    title: 'Night Kitty',
    price: 28000,
    category: '인형',
    images: ['https://images.example.com/kitty.jpg'],
    is_published: true,
  },
  {
    id: '11111111-1111-4111-8111-111111111111',
    title: 'PRIVATE_DRAFT_MUST_NOT_RENDER',
    price: 150000,
    images: ['https://images.example.com/private.jpg'],
    is_published: false,
  },
]);
const jacket = products.find(product => product.id === JACKET_ID);
const kitty = products.find(product => product.id === KITTY_ID);
assert.ok(jacket, 'The approved sold-out jacket must survive catalog projection');
assert.ok(kitty, 'The available Night Kitty must survive catalog projection');

function render(element) {
  return renderToStaticMarkup(React.createElement(FashionCartProvider, null, element));
}

function renderShowcase(initialProducts) {
  return render(React.createElement(ProductShowcase, {
    initialProducts,
    onProductClick() {},
  }));
}

function renderDetail(product, props = {}) {
  return render(React.createElement(ProductDetailPopup, { product, onClose() {}, ...props }));
}

function buttons(markup) {
  return Array.from(markup.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/g), match => ({
    attributes: match[1],
    text: match[2].replace(/<[^>]*>/g, '').replace(/\s+/g, ''),
    disabled: /\bdisabled(?:="[^"]*")?(?:\s|$)/.test(match[1]),
  }));
}

function links(markup) {
  return Array.from(markup.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/g), match => ({
    attributes: match[1],
    href: (match[1].match(/\bhref="([^"]*)"/) || [])[1] || '',
    text: match[2].replace(/<[^>]*>/g, '').replace(/\s+/g, ''),
  }));
}

function findLink(markup, predicate, label) {
  const matches = links(markup).filter(predicate);
  assert.equal(matches.length, 1, `Expected exactly one ${label} link`);
  return matches[0];
}

function findButton(markup, predicate, label) {
  const matches = buttons(markup).filter(predicate);
  assert.equal(matches.length, 1, `Expected exactly one ${label} button`);
  return matches[0];
}

test('the real showcase keeps the sold jacket and available doll without exposing private drafts', () => {
  const markup = renderShowcase(products);
  assert.match(markup, /Re: flower of evil jacket 상세 보기/);
  assert.match(markup, /Night Kitty 상세 보기/);
  assert.match(markup, /220,000원/);
  assert.match(markup, /28,000원/);
  assert.equal((markup.match(/SOLD OUT/g) || []).length, 1);
  assert.doesNotMatch(markup, /PRIVATE_DRAFT_MUST_NOT_RENDER|NICE Payments 1000Won Test|>0원</);
});

test('the sold jacket thumbnail has an accessible noninteractive sticker and a disabled cart button', () => {
  const markup = renderShowcase([jacket]);
  assert.match(markup, /<span[^>]*class="[^"]*pointer-events-none[^>]*>\s*<span aria-hidden="true">SOLD OUT<\/span>/);
  assert.match(markup, /<span class="sr-only">품절 상품<\/span>/);
  assert.equal(findButton(markup, button => button.text === '품절', 'jacket cart').disabled, true);
  assert.match(markup, /220,000원/);
  assert.doesNotMatch(markup, />0원</);
});

test('Night Kitty has no sold-out sticker and its card can still add to cart', () => {
  const markup = renderShowcase([kitty]);
  assert.doesNotMatch(markup, /SOLD OUT|품절 상품/);
  assert.equal(findButton(markup, button => button.text === '장바구니담기', 'Night Kitty cart').disabled, false);
  assert.match(markup, /28,000원/);
});

test('an unrelated sold-out product remains hidden even if passed directly to the showcase', () => {
  const markup = renderShowcase([{
    ...jacket,
    id: '22222222-2222-4222-8222-222222222222',
    name: 'UNAPPROVED_SOLD_PRODUCT',
  }]);
  assert.doesNotMatch(markup, /UNAPPROVED_SOLD_PRODUCT|SOLD OUT/);
});

test('the sold jacket detail remains viewable while both purchase buttons are disabled', () => {
  const markup = renderDetail(jacket);
  assert.match(markup, /role="dialog"/);
  assert.match(markup, /Re: flower of evil jacket/);
  assert.match(markup, /₩220,000/);
  assert.match(markup, /SOLD OUT/);
  assert.doesNotMatch(markup, />₩0<|>0원</);
  assert.doesNotMatch(markup, new RegExp(JACKET_ID));
  assert.equal(findButton(markup, button => button.text === '품절', 'jacket cart').disabled, true);
  const naver = findButton(markup, button => /구매하기|스마트스토어/.test(button.text), 'jacket Naver purchase');
  assert.equal(naver.disabled, true);
  assert.equal(links(markup).filter(link => link.href.includes('smartstore.naver.com')).length, 0);
});

test('Night Kitty detail keeps its original price and links directly to its active Smartstore product', () => {
  const markup = renderDetail(kitty);
  assert.match(markup, /role="dialog"/);
  assert.match(markup, /Night Kitty/);
  assert.match(markup, /₩28,000/);
  assert.doesNotMatch(markup, /SOLD OUT/);
  assert.equal(findButton(markup, button => button.text === '장바구니담기', 'Night Kitty cart').disabled, false);
  const naver = findLink(markup, link => link.text === '구매하기', 'Night Kitty Naver purchase');
  assert.equal(naver.href, 'https://smartstore.naver.com/xenicolack/products/13774716887');
  assert.match(naver.attributes, /target="_blank"/);
  assert.match(naver.attributes, /rel="noopener noreferrer"/);
});

test('parent-owned checkout is enabled only for available products', () => {
  const checkout = { onCheckout: async () => {} };
  const available = renderDetail(kitty, checkout);
  assert.equal(findButton(available, button => button.text === '바로구매', 'available checkout').disabled, false);
  const sold = renderDetail(jacket, checkout);
  const blocked = buttons(sold).filter(button => button.text === '품절');
  assert.equal(blocked.length, 2, 'Both cart and direct checkout must be blocked');
  assert.ok(blocked.every(button => button.disabled));
});

test('sold-out archive detail with zero price displays ARCHIVE instead of ₩0 and keeps purchase disabled', () => {
  const markup = renderDetail({ ...jacket, name: 'BERSERK Jacket', price: 0, isSoldOut: true });
  assert.match(markup, /ARCHIVE/);
  assert.match(markup, /SOLD OUT/);
  assert.doesNotMatch(markup, />₩0<|>0원</);
  assert.equal(findButton(markup, button => button.text === '품절', 'archive cart').disabled, true);
});

test('the detail renders a real anchor link for product Smartstore URLs and falls back to the store home', () => {
  const productLink = renderDetail({ ...kitty, smartstoreUrl: 'https://smartstore.naver.com/xenicolack/products/1234567890' });
  const direct = findLink(productLink, link => link.text === '구매하기', 'product Smartstore');
  assert.equal(direct.href, 'https://smartstore.naver.com/xenicolack/products/1234567890');
  const storeHome = renderDetail({ ...kitty, smartstoreUrl: undefined });
  const fallback = findLink(storeHome, link => link.text === '스마트스토어', 'store-home');
  assert.equal(fallback.href, 'https://smartstore.naver.com/xenicolack');
});

test('all active Cinema and Re: catalog items resolve to their exact Smartstore product URLs', () => {
  const expected = [
    ['CORDUROY FISHTAIL COOKIE 코듀로이 피쉬테일 쿠키 Post-credits 자켓', 'https://smartstore.naver.com/xenicolack/products/13963755850'],
    ['DEEP BLACK EP. 02 JACKET 딥블랙 자켓', 'https://smartstore.naver.com/xenicolack/products/13894012008'],
    ['BLUEPRINT DENIM JACKET 오가닉 생지 데님 자켓', 'https://smartstore.naver.com/xenicolack/products/13774850889'],
    ['BLUEPRINT DENIM PANTS 오가닉 생지 데님 팬츠', 'https://smartstore.naver.com/xenicolack/products/13774847639'],
    ['CAMERA SHIRT 오가닉 트윌 셔츠', 'https://smartstore.naver.com/xenicolack/products/13774779024'],
    ['FILM PANTS 블랙 스트레치 데님 & 헤링본 체크 팬츠', 'https://smartstore.naver.com/xenicolack/products/13774773768'],
    ['Re: SEGIMAL DUFFEL BAG', 'https://smartstore.naver.com/xenicolack/products/13508428414'],
    ['Re: SEGIMAL SHORTS', 'https://smartstore.naver.com/xenicolack/products/13508418285'],
    ['Re: SEGIMAL JACKET', 'https://smartstore.naver.com/xenicolack/products/13508409018'],
    ['Re: Chainsaw Coat', 'https://smartstore.naver.com/xenicolack/products/13349883091'],
    ['Re: Femto jacket', 'https://smartstore.naver.com/xenicolack/products/13251322498'],
    ['Re: Gantz pants', 'https://smartstore.naver.com/xenicolack/products/13251319869'],
    ['Re: rem two-piece dress', 'https://smartstore.naver.com/xenicolack/products/13251314323'],
    ['Night Kitty', 'https://smartstore.naver.com/xenicolack/products/13774716887'],
    ['Check Kitty', 'https://smartstore.naver.com/xenicolack/products/13774734916'],
    ['Where GA-O-RI', 'https://smartstore.naver.com/xenicolack/products/13774745521'],
    ['가치아쿠타의 장갑', 'https://smartstore.naver.com/xenicolack/products/12750289181'],
  ];
  const mapped = buildProductCatalog(expected.map(([title], index) => ({
    id: `00000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`,
    title,
    price: 100000,
    images: ['https://images.example.com/item.jpg'],
    is_published: true,
  })));
  for (const [title, url] of expected) {
    const found = mapped.find(item => item.name === title);
    assert.ok(found, `Expected catalog entry for ${title}`);
    assert.equal(found.smartstoreUrl, url, `Expected Smartstore URL for ${title}`);
  }
});
