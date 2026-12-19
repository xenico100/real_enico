import {
  DEFAULT_PRODUCT_CATEGORY,
  isProductCategory,
  type ProductCategory,
} from '@/app/constants/productCategories';
import { buildUnifiedProductDescription } from '@/lib/storefront/productDescription';
import {
  isProductTitleMarkedSoldOut,
  isProductMarkedSoldOut,
  isProductMarkedAvailable,
} from '@/lib/storefront/productAvailability';
import type { StorefrontProductRow } from '@/lib/storefront/shared';
import {
  isArchivedSoldOutProduct,
  isStorefrontProductVisible,
} from '@/lib/storefront/productDisplay';

export type ProductModelVariantKey = 'm_168' | 'm_182' | 'f_std' | 'f_tall' | 'garment';
export type ProductModelVariants = Partial<Record<ProductModelVariantKey, string>>;

export interface Product {
  id: string;
  name: string;
  category: string;
  price: number;
  image: string;
  images: string[];
  description: string;
  createdAt?: string | null;
  updatedAt?: string | null;
  isSoldOut?: boolean;
  smartstoreUrl?: string;
  detailImageUrl?: string;
  modelUrl?: string;
  modelVariants?: ProductModelVariants;
}

const FALLBACK_IMAGE_URL =
  'https://dummyimage.com/600x800/101010/8a8a8a&text=ENICO+VECK';
export const NICEPAY_TEST_PRODUCT_ID = 'manual-nicepay-test-10krw';
const NICEPAY_TEST_PRODUCT: Product = {
  id: NICEPAY_TEST_PRODUCT_ID,
  name: 'NICE Payments 1000Won Test',
  category: '악세사리',
  price: 1000,
  image: 'https://dummyimage.com/600x800/031a17/00ffd1&text=NICE+1000WON+TEST',
  images: ['https://dummyimage.com/600x800/031a17/00ffd1&text=NICE+1000WON+TEST'],
  description:
    '1000원 결제창 동작 확인용 테스트 상품입니다. 실제 운영 상품이 아니라 NICE Payments 승인 흐름만 점검할 때 사용합니다.',
  createdAt: '2026-03-11T15:25:00.000Z',
  updatedAt: '2026-03-11T15:25:00.000Z',
};

const UPLOAD_TITLE_CATEGORY_HINTS: Array<{ title: string; category: ProductCategory }> = [
  { title: 'enico MIX shirts', category: '셔츠' },
  { title: 'INFINITY CASTLE Crop Shirts', category: '셔츠' },
  { title: 'Ben’s Shirts', category: '셔츠' },
  { title: 'Re: kevin shirts', category: '셔츠' },
  { title: 'Flannel double-label shirt', category: '셔츠' },
  { title: 'enico damm denim jacket', category: '아우터' },
  { title: 'Enico Veck 1st Linen Jacket', category: '아우터' },
  { title: 'enico veck’s denim hood jacket', category: '아우터' },
  { title: 'enico veck 2025 denim jacket', category: '아우터' },
  { title: 'BERSERK Jacket', category: '아우터' },
  { title: 'INFINITY CASTLE Kimono', category: '아우터' },
  { title: 'Mononoke Jacket', category: '아우터' },
  { title: 'Roronoa Coat', category: '아우터' },
  { title: 'Akira Jacket', category: '아우터' },
  { title: 'EVA-JACEKT', category: '아우터' },
  { title: 'Re: flower of evil jacket', category: '아우터' },
  { title: 'enico MIX pants', category: '팬츠' },
  { title: 'BERSERK Pants', category: '팬츠' },
  { title: 'INFINITY CASTLE Shorts', category: '팬츠' },
  { title: 'Ben’s Cago Pants', category: '팬츠' },
  { title: 'Mononoke Pants', category: '팬츠' },
  { title: "Re: kevin's pants", category: '팬츠' },
  { title: 'BOMB DEVIL Dress+Choker', category: '드레스' },
  { title: '퍼펙트 블루의 가면', category: '악세사리' },
  { title: 'Mononoke Bolero', category: '악세사리' },
  { title: '가치아쿠타의 장갑', category: '악세사리' },
  { title: 'Knit Shark', category: '인형' },
  { title: 'Night Kitty', category: '인형' },
  { title: 'Night Face', category: '인형' },
  { title: 'Night Dee', category: '인형' },
  { title: 'Check Shark', category: '인형' },
  { title: 'Check Kitty', category: '인형' },
  { title: 'Desert Bat', category: '인형' },
  { title: 'Desert Dee', category: '인형' },
  { title: 'Desert Angry Shark', category: '인형' },
  { title: 'Enico Dee', category: '인형' },
  { title: '2Face Shark', category: '인형' },
  { title: 'Where GA-O-RI', category: '인형' },
];

const IMAGE_PATH_CATEGORY_HINTS: Array<{ markers: string[]; category: ProductCategory }> = [
  { markers: ['/manual-upload/outer/', '/manual-jackets/'], category: '아우터' },
  { markers: ['/manual-upload/shirts/'], category: '셔츠' },
  { markers: ['/manual-upload/pants/'], category: '팬츠' },
  { markers: ['/manual-upload/bags/'], category: '가방' },
  {
    markers: ['/manual-upload/accessories/', '/manual-upload/accessory/'],
    category: '악세사리',
  },
  { markers: ['/manual-upload/dolls/', '/manual-dolls/'], category: '인형' },
  { markers: ['/manual-upload/dresses/'], category: '드레스' },
];

const EDITORIAL_PRODUCT_ORDER = [
  'Re: Chainsaw Coat',
  'Re: Femto jacket',
  'Re: Gantz pants',
  'Re: rem two-piece dress',
  'Re: flower of evil jacket',
  'Re: kevin shirts',
  "Re: kevin's pants",
  'Roronoa Coat',
  '가치아쿠타의 장갑',
  'Mononoke Jacket',
  'Mononoke Pants',
  'Mononoke Bolero',
  '퍼펙트 블루의 가면',
  'enico MIX shirts',
  'Knit Shark',
  'enico veck 2025 denim jacket',
  'enico veck’s denim hood jacket',
  'enico damm denim jacket',
  'BOMB DEVIL Dress+Choker',
  'Ben’s Shirts',
  'Ben’s Cago Pants',
  'INFINITY CASTLE Shorts',
  'INFINITY CASTLE Crop Shirts',
  'INFINITY CASTLE Kimono',
  'BERSERK Jacket',
  'Night Kitty',
  'Night Dee',
  'Check Kitty',
  'Enico Dee',
  'Where GA-O-RI',
] as const;

export const SMARTSTORE_HOME_URL = 'https://smartstore.naver.com/xenicolack';

const SMARTSTORE_LINK_ENTRIES = [
  ['CORDUROY FISHTAIL COOKIE 코듀로이 피쉬테일 쿠키 Post-credits 자켓', 'https://smartstore.naver.com/xenicolack/products/13963755850'],
  ['CORDUROY FISHTAIL COOKIE', 'https://smartstore.naver.com/xenicolack/products/13963755850'],
  ['에니코 벡 CORDUROY FISHTAIL COOKIE 코듀로이 피쉬테일 파카 자켓', 'https://smartstore.naver.com/xenicolack/products/13963755850'],
  ['DEEP BLACK EP. 02 JACKET 딥블랙 자켓', 'https://smartstore.naver.com/xenicolack/products/13894012008'],
  ['DEEP BLACK EP.02 JACKET', 'https://smartstore.naver.com/xenicolack/products/13894012008'],
  ['에니코 벡 DEEP BLACK EP.02 JACKET 딥블랙 자켓', 'https://smartstore.naver.com/xenicolack/products/13894012008'],
  ['BLUEPRINT DENIM JACKET 오가닉 생지 데님 자켓', 'https://smartstore.naver.com/xenicolack/products/13774850889'],
  ['BLUEPRINT DENIM JACKET', 'https://smartstore.naver.com/xenicolack/products/13774850889'],
  ['Blueprint Jacket', 'https://smartstore.naver.com/xenicolack/products/13774850889'],
  ['BLUEPRINT DENIM PANTS 오가닉 생지 데님 팬츠', 'https://smartstore.naver.com/xenicolack/products/13774847639'],
  ['BLUEPRINT DENIM PANTS', 'https://smartstore.naver.com/xenicolack/products/13774847639'],
  ['Blueprint Pants', 'https://smartstore.naver.com/xenicolack/products/13774847639'],
  ['CAMERA SHIRT 오가닉 트윌 셔츠', 'https://smartstore.naver.com/xenicolack/products/13774779024'],
  ['CAMERA SHIRT', 'https://smartstore.naver.com/xenicolack/products/13774779024'],
  ['FILM PANTS 블랙 스트레치 데님 & 헤링본 체크 팬츠', 'https://smartstore.naver.com/xenicolack/products/13774773768'],
  ['FILM PANTS', 'https://smartstore.naver.com/xenicolack/products/13774773768'],
  ['Re: SEGIMAL DUFFEL BAG', 'https://smartstore.naver.com/xenicolack/products/13508428414'],
  ['Re: SEGIMAL SHORTS', 'https://smartstore.naver.com/xenicolack/products/13508418285'],
  ['Re: SEGIMAL JACKET', 'https://smartstore.naver.com/xenicolack/products/13508409018'],
  ['Re: Chainsaw Coat', 'https://smartstore.naver.com/xenicolack/products/13349883091'],
  ['Re: Femto jacket', 'https://smartstore.naver.com/xenicolack/products/13251322498'],
  ['Re: Gantz pants', 'https://smartstore.naver.com/xenicolack/products/13251319869'],
  ['Re: rem two-piece dress', 'https://smartstore.naver.com/xenicolack/products/13251314323'],
  ['Re: flower of evil jacket', 'https://smartstore.naver.com/xenicolack/products/12987517638'],
  ['Re: kevin shirts', 'https://smartstore.naver.com/xenicolack/products/12954569209'],
  ['EVA-JACEKT', 'https://smartstore.naver.com/xenicolack/products/12750665896'],
  ['Akira Jacket', 'https://smartstore.naver.com/xenicolack/products/12750550748'],
  ['Roronoa Coat', 'https://smartstore.naver.com/xenicolack/products/12750370101'],
  ['가치아쿠타의 장갑', 'https://smartstore.naver.com/xenicolack/products/12750289181'],
  ['Mononoke Jacket', 'https://smartstore.naver.com/xenicolack/products/12484352509'],
  ['Mononoke Pants', 'https://smartstore.naver.com/xenicolack/products/12484330301'],
  ['Mononoke Bolero', 'https://smartstore.naver.com/xenicolack/products/12484310979'],
  ['enico MIX shirts', 'https://smartstore.naver.com/xenicolack/products/12483153706'],
  ['Knit Shark', 'https://smartstore.naver.com/xenicolack/products/12483114304'],
  ['Flannel double-label shirt', 'https://smartstore.naver.com/xenicolack/products/12419625593'],
  ['enico veck 2025 denim jacket', 'https://smartstore.naver.com/xenicolack/products/12419570574'],
  ['enico vecks denim hood jacket', 'https://smartstore.naver.com/xenicolack/products/12419532271'],
  ['enico veck’s denim hood jacket', 'https://smartstore.naver.com/xenicolack/products/12419532271'],
  ['enico MIX pants', 'https://smartstore.naver.com/xenicolack/products/12411038354'],
  ['enico damm denim jacket', 'https://smartstore.naver.com/xenicolack/products/12411009689'],
  ['BOMB DEVIL Dress+Choker', 'https://smartstore.naver.com/xenicolack/products/12400272864'],
  ['Bens Shirts', 'https://smartstore.naver.com/xenicolack/products/12400120212'],
  ['Ben’s Shirts', 'https://smartstore.naver.com/xenicolack/products/12400120212'],
  ['Bens Cago Pants', 'https://smartstore.naver.com/xenicolack/products/12400111093'],
  ['Ben’s Cago Pants', 'https://smartstore.naver.com/xenicolack/products/12400111093'],
  ['INFINITY CASTLE Shorts', 'https://smartstore.naver.com/xenicolack/products/12400056381'],
  ['INFINITY CASTLE Crop Shirts', 'https://smartstore.naver.com/xenicolack/products/12400039037'],
  ['INFINITY CASTLE Kimono', 'https://smartstore.naver.com/xenicolack/products/12400001309'],
  ['BERSERK Pants', 'https://smartstore.naver.com/xenicolack/products/12398151386'],
  ['BERSERK Jacket', 'https://smartstore.naver.com/xenicolack/products/12398123187'],
  ['Night Kitty', 'https://smartstore.naver.com/xenicolack/products/13774716887'],
  ['Night Face', 'https://smartstore.naver.com/xenicolack/products/11985887749'],
  ['Night Dee', 'https://smartstore.naver.com/xenicolack/products/11985873950'],
  ['Check Shark', 'https://smartstore.naver.com/xenicolack/products/11985589156'],
  ['Check Kitty', 'https://smartstore.naver.com/xenicolack/products/13774734916'],
  ['Desert Bat', 'https://smartstore.naver.com/xenicolack/products/11985539433'],
  ['Desert Dee', 'https://smartstore.naver.com/xenicolack/products/11985527327'],
  ['Desert Angry Shark', 'https://smartstore.naver.com/xenicolack/products/11985513043'],
  ['Enico Dee', 'https://smartstore.naver.com/xenicolack/products/11985483562'],
  ['2Face Shark', 'https://smartstore.naver.com/xenicolack/products/11985452653'],
  ['Where GA-O-RI', 'https://smartstore.naver.com/xenicolack/products/13774745521'],
  ['Enico Veck 1st Linen Jacket', 'https://smartstore.naver.com/xenicolack/products/11187002300'],
  ["Re: kevin's pants", 'https://smartstore.naver.com/xenicolack/products/12898733412'],
] as const;

function normalizeCategoryHintKey(value: string) {
  return value
    .normalize('NFKC')
    .toLowerCase()
    .replace(/['’`"“”]/g, '')
    .replace(/[^a-z0-9가-힣]+/g, '');
}

const UPLOAD_HINT_KEYWORDS = UPLOAD_TITLE_CATEGORY_HINTS.map(({ title, category }) => ({
  key: normalizeCategoryHintKey(title),
  category,
})).sort((a, b) => b.key.length - a.key.length);

const EDITORIAL_PRODUCT_ORDER_INDEX = new Map(
  EDITORIAL_PRODUCT_ORDER.map((title, index) => [normalizeCategoryHintKey(title), index] as const),
);

const SMARTSTORE_LINK_MAP = new Map<string, string>(
  SMARTSTORE_LINK_ENTRIES.map(([title, url]) => [normalizeCategoryHintKey(title), url]),
);

function getSmartstoreUrlByTitle(title: string) {
  return SMARTSTORE_LINK_MAP.get(normalizeCategoryHintKey(title));
}

const CINEMA_DETAIL_PAGE_MAP = new Map<string, string>([
  [
    'blueprintjacket',
    'https://pub-11768089b4c8464da58cf12287bef2fa.r2.dev/%EC%94%A8%EB%84%A4%EB%A7%88%EC%BB%AC%EB%A0%89%EC%85%98/%EC%83%81%EC%84%B8%ED%8E%98%EC%9D%B4%EC%A7%80/detail_blueprint_jacket.jpg',
  ],
  [
    '블루프린트자켓',
    'https://pub-11768089b4c8464da58cf12287bef2fa.r2.dev/%EC%94%A8%EB%84%A4%EB%A7%88%EC%BB%AC%EB%A0%89%EC%85%98/%EC%83%81%EC%84%B8%ED%8E%98%EC%9D%B4%EC%A7%80/detail_blueprint_jacket.jpg',
  ],
  [
    'blueprintpants',
    'https://pub-11768089b4c8464da58cf12287bef2fa.r2.dev/%EC%94%A8%EB%84%A4%EB%A7%88%EC%BB%AC%EB%A0%89%EC%85%98/%EC%83%81%EC%84%B8%ED%8E%98%EC%9D%B4%EC%A7%80/detail_blueprint_pants.jpg',
  ],
  [
    '블루프린트팬츠',
    'https://pub-11768089b4c8464da58cf12287bef2fa.r2.dev/%EC%94%A8%EB%84%A4%EB%A7%88%EC%BB%AC%EB%A0%89%EC%85%98/%EC%83%81%EC%84%B8%ED%8E%98%EC%9D%B4%EC%A7%80/detail_blueprint_pants.jpg',
  ],
  [
    'camerashirt',
    'https://pub-11768089b4c8464da58cf12287bef2fa.r2.dev/%EC%94%A8%EB%84%A4%EB%A7%88%EC%BB%AC%EB%A0%89%EC%85%98/%EC%83%81%EC%84%B8%ED%8E%98%EC%9D%B4%EC%A7%80/detail_camera_shirt.jpg',
  ],
  [
    '카메라셔츠',
    'https://pub-11768089b4c8464da58cf12287bef2fa.r2.dev/%EC%94%A8%EB%84%A4%EB%A7%88%EC%BB%AC%EB%A0%89%EC%85%98/%EC%83%81%EC%84%B8%ED%8E%98%EC%9D%B4%EC%A7%80/detail_camera_shirt.jpg',
  ],
  [
    'filmpants',
    'https://pub-11768089b4c8464da58cf12287bef2fa.r2.dev/%EC%94%A8%EB%84%A4%EB%A7%88%EC%BB%AC%EB%A0%89%EC%85%98/%EC%83%81%EC%84%B8%ED%8E%98%EC%9D%B4%EC%A7%80/detail_film_pants.jpg',
  ],
  [
    '필름팬츠',
    'https://pub-11768089b4c8464da58cf12287bef2fa.r2.dev/%EC%94%A8%EB%84%A4%EB%A7%88%EC%BB%AC%EB%A0%89%EC%85%98/%EC%83%81%EC%84%B8%ED%8E%98%EC%9D%B4%EC%A7%80/detail_film_pants.jpg',
  ],
]);

function getCinemaDetailImageUrl(title: string) {
  return CINEMA_DETAIL_PAGE_MAP.get(normalizeCategoryHintKey(title));
}

function normalizeStringArray(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value
      .filter((item): item is string => typeof item === 'string')
      .map((item) => item.trim())
      .filter((item) => item.length > 0);
  }

  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) return [];

    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) {
        return parsed
          .filter((item): item is string => typeof item === 'string')
          .map((item) => item.trim())
          .filter((item) => item.length > 0);
      }
    } catch {
      return [trimmed];
    }
  }

  return [];
}

function extractRawText(raw: unknown, keys: string[]) {
  if (!raw || typeof raw !== 'object') return '';
  const target = raw as Record<string, unknown>;

  for (const key of keys) {
    const value = target[key];
    if (typeof value === 'string' && value.trim()) {
      return value.trim();
    }
  }

  return '';
}

function normalizeModelUrl(value: unknown) {
  if (typeof value !== 'string') return undefined;
  const modelUrl = value.trim();
  if (!modelUrl) return undefined;

  if (modelUrl.startsWith('/')) {
    return modelUrl.startsWith('/3d/') ? modelUrl : undefined;
  }

  try {
    const parsed = new URL(modelUrl);
    return parsed.protocol === 'https:' ? parsed.toString() : undefined;
  } catch {
    return undefined;
  }
}

function extractRawModelVariants(raw: unknown): ProductModelVariants | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const target = raw as Record<string, unknown>;
  const candidate = target.modelVariants ?? target.model_variants ?? target['3dVariants'];
  if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) return undefined;

  const record = candidate as Record<string, unknown>;
  const result: ProductModelVariants = {};
  const keys: ProductModelVariantKey[] = ['m_168', 'm_182', 'f_std', 'f_tall', 'garment'];

  for (const key of keys) {
    const modelUrl = normalizeModelUrl(record[key]);
    if (modelUrl) result[key] = modelUrl;
  }

  return Object.keys(result).length > 0 ? result : undefined;
}

function extractRawImages(raw: unknown): string[] {
  if (!raw || typeof raw !== 'object') return [];
  const target = raw as Record<string, unknown>;
  const candidates: string[] = [];

  const push = (value: unknown) => {
    candidates.push(...normalizeStringArray(value));
  };

  push(target.images);
  push(target.image_urls);
  push(target.imageUrls);
  push(target.productImages);
  push(target.additionalImages);
  push(target.optionalImages);
  push(target.detailImages);

  const singleKeys = [
    'thumbnail_url',
    'thumbnailUrl',
    'representImageUrl',
    'represent_image_url',
    'imageUrl',
    'image_url',
    'originImageUrl',
  ];

  for (const key of singleKeys) {
    const value = target[key];
    if (typeof value === 'string' && value.trim()) {
      candidates.push(value.trim());
    }
  }

  return candidates;
}

function normalizeImagesForProduct(
  imagesValue: unknown,
  thumbnailUrl: string | null,
  raw: unknown,
) {
  const merged = [
    ...normalizeStringArray(imagesValue),
    ...extractRawImages(raw),
    ...(thumbnailUrl ? [thumbnailUrl.trim()] : []),
  ].filter((item) => item.length > 0);

  return Array.from(new Set(merged));
}

function htmlToPlainText(value: string | null) {
  if (!value) return '';
  return value
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/\s+/g, ' ')
    .trim();
}

function inferCategory(text: string): ProductCategory {
  const normalized = text.toLowerCase();

  if (
    normalized.includes('셔츠') ||
    normalized.includes('남방') ||
    normalized.includes('블라우스') ||
    normalized.includes('shirt')
  ) {
    return '셔츠';
  }

  if (
    normalized.includes('아우터') ||
    normalized.includes('자켓') ||
    normalized.includes('점퍼') ||
    normalized.includes('코트') ||
    normalized.includes('베스트') ||
    normalized.includes('outer') ||
    normalized.includes('jacket') ||
    normalized.includes('coat') ||
    normalized.includes('vest')
  ) {
    return '아우터';
  }

  if (
    normalized.includes('팬츠') ||
    normalized.includes('바지') ||
    normalized.includes('슬랙스') ||
    normalized.includes('데님') ||
    normalized.includes('쇼츠') ||
    normalized.includes('shorts') ||
    normalized.includes('pants') ||
    normalized.includes('jean')
  ) {
    return '팬츠';
  }

  if (
    normalized.includes('악세사리') ||
    normalized.includes('액세서리') ||
    normalized.includes('장갑') ||
    normalized.includes('mask') ||
    normalized.includes('glove') ||
    normalized.includes('acc') ||
    normalized.includes('accessory') ||
    normalized.includes('볼레로') ||
    normalized.includes('bolero')
  ) {
    return '악세사리';
  }

  if (
    normalized.includes('가방') ||
    normalized.includes('백') ||
    normalized.includes('bag') ||
    normalized.includes('backpack') ||
    normalized.includes('토트')
  ) {
    return '가방';
  }

  if (
    normalized.includes('인형') ||
    normalized.includes('doll') ||
    normalized.includes('toy') ||
    normalized.includes('plush')
  ) {
    return '인형';
  }

  if (
    normalized.includes('드레스') ||
    normalized.includes('원피스') ||
    normalized.includes('dress') ||
    normalized.includes('skirt')
  ) {
    return '드레스';
  }

  if (
    normalized.includes('아우터') ||
    normalized.includes('자켓') ||
    normalized.includes('점퍼') ||
    normalized.includes('코트') ||
    normalized.includes('베스트') ||
    normalized.includes('outer') ||
    normalized.includes('jacket') ||
    normalized.includes('coat') ||
    normalized.includes('vest')
  ) {
    return '아우터';
  }

  return DEFAULT_PRODUCT_CATEGORY;
}

function inferCategoryFromUploadHints(title: string | null | undefined): ProductCategory | null {
  const normalizedTitle = normalizeCategoryHintKey(title || '');
  if (!normalizedTitle) return null;

  for (const hint of UPLOAD_HINT_KEYWORDS) {
    if (!hint.key) continue;
    if (normalizedTitle === hint.key || normalizedTitle.includes(hint.key)) {
      return hint.category;
    }
  }

  return null;
}

function inferCategoryFromImagePath(row: StorefrontProductRow): ProductCategory | null {
  const imageCandidates = normalizeImagesForProduct(row.images, row.thumbnail_url ?? null, row.raw)
    .map((item) => item.toLowerCase());

  for (const url of imageCandidates) {
    for (const hint of IMAGE_PATH_CATEGORY_HINTS) {
      if (hint.markers.some((marker) => url.includes(marker))) {
        return hint.category;
      }
    }
  }

  return null;
}

function resolveCategory(row: StorefrontProductRow) {
  if (row.category && isProductCategory(row.category)) {
    return row.category;
  }

  const explicit = extractRawText(row.raw, [
    'category',
    'category_name',
    'categoryName',
    'wholeCategoryName',
    'firstCategoryName',
    'secondCategoryName',
    'leafCategoryName',
  ]);

  if (isProductCategory(explicit)) {
    return explicit;
  }

  const imageHint = inferCategoryFromImagePath(row);
  if (imageHint) {
    return imageHint;
  }

  const hintedCategory = inferCategoryFromUploadHints(row.title);
  if (hintedCategory) {
    return hintedCategory;
  }

  return inferCategory(`${explicit} ${row.title || ''}`);
}

function mapDbRowToProduct(row: StorefrontProductRow): Product | null {
  const images = normalizeImagesForProduct(
    row.images,
    row.thumbnail_url ?? null,
    row.raw,
  );
  const plainDetail = htmlToPlainText(row.detail_html ?? null);
  const explicitDescription = (row.description || '').trim();
  const rawDescription = extractRawText(row.raw, [
    'description',
    'summary',
    'content',
    'detail',
    'detailSummary',
  ]);
  const rawSpecs = extractRawText(row.raw, [
    'specs',
    'spec',
    'apparelSpecs',
    'materialInfo',
    'sizeSpec',
  ]);

  const title = row.title?.trim() || `상품 ${row.id}`;
  const isSoldOut =
    isArchivedSoldOutProduct(row) ||
    isProductMarkedSoldOut(row.raw) ||
    (isProductTitleMarkedSoldOut(title) && !isProductMarkedAvailable(row.raw));
  const numericPrice = Number(row.price);
  const basePrice = Number.isFinite(numericPrice) ? numericPrice : 0;
  const price = basePrice;
  const rawSpecsString = typeof row.specs === 'string' ? row.specs.trim() : '';
  const isSpecsUrl = rawSpecsString.startsWith('https://');
  const storedSpecs = !isSpecsUrl ? rawSpecsString : '';
  const detailImageUrl = (isSpecsUrl ? rawSpecsString : undefined) || getCinemaDetailImageUrl(title);
  const description = buildUnifiedProductDescription(
    [explicitDescription, plainDetail, rawDescription, storedSpecs, rawSpecs],
    { title },
  );

  return {
    id: row.id,
    name: title,
    category: resolveCategory(row),
    price,
    image: images[0] || FALLBACK_IMAGE_URL,
    images: images.length > 0 ? images : [FALLBACK_IMAGE_URL],
    description,
    detailImageUrl,
    createdAt: row.created_at ?? null,
    updatedAt: row.updated_at ?? row.created_at ?? null,
    isSoldOut,
    smartstoreUrl: getSmartstoreUrlByTitle(title),
    modelUrl: normalizeModelUrl(extractRawText(row.raw, ['modelUrl', 'model_url', 'clo3dUrl', '3dUrl'])),
    modelVariants: extractRawModelVariants(row.raw),
  };
}

function sortProductsByLatest(products: Product[]) {
  return [...products].sort((a, b) => {
    const soldOutDiff = Number(Boolean(a.isSoldOut)) - Number(Boolean(b.isSoldOut));
    if (soldOutDiff !== 0) {
      return soldOutDiff;
    }

    const aCreatedTime = new Date(a.createdAt || 0).getTime();
    const bCreatedTime = new Date(b.createdAt || 0).getTime();
    const createdTimeDiff = bCreatedTime - aCreatedTime;

    if (createdTimeDiff !== 0) {
      return createdTimeDiff;
    }

    const aEditorialIdx = EDITORIAL_PRODUCT_ORDER_INDEX.get(normalizeCategoryHintKey(a.name));
    const bEditorialIdx = EDITORIAL_PRODUCT_ORDER_INDEX.get(normalizeCategoryHintKey(b.name));

    if (typeof aEditorialIdx === 'number' && typeof bEditorialIdx === 'number') {
      return aEditorialIdx - bEditorialIdx;
    }

    const aUpdatedTime = new Date(a.updatedAt || 0).getTime();
    const bUpdatedTime = new Date(b.updatedAt || 0).getTime();
    const updatedTimeDiff = bUpdatedTime - aUpdatedTime;

    if (updatedTimeDiff !== 0) {
      return updatedTimeDiff;
    }

    return a.name.localeCompare(b.name, 'ko');
  });
}

function injectManualProducts(products: Product[]) {
  const filteredProducts = products.filter((product) => product.id !== NICEPAY_TEST_PRODUCT_ID);
  return [...filteredProducts, NICEPAY_TEST_PRODUCT];
}

function buildDbBackedProductCatalog(rows: StorefrontProductRow[]) {
  const seen = new Set<string>();

  return sortProductsByLatest(
    rows
      .filter(isStorefrontProductVisible)
      .map(mapDbRowToProduct)
      .filter((item): item is Product => Boolean(item)),
  ).filter((product) => {
    const key = normalizeCategoryHintKey(product.name);
    if (seen.has(key)) {
      return false;
    }
    seen.add(key);
    return true;
  });
}

export function buildProductCatalog(rows: StorefrontProductRow[]) {
  return injectManualProducts(buildDbBackedProductCatalog(rows));
}

export function resolveInitialProductCatalog(rows: StorefrontProductRow[]) {
  const dbProducts = buildDbBackedProductCatalog(rows);
  const products = injectManualProducts(dbProducts);

  return {
    products,
    usingFallbackCatalog: dbProducts.length === 0,
  };
}
