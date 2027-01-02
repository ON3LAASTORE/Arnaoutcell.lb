import { Category, Language, Product } from '../types';

export interface HomeProductCategoryTab {
  key: string;
  label: string;
  count: number;
}

function normalizeCategoryKey(value: string): string {
  return value.trim().toLowerCase();
}

export function getPublishedHomeProducts(products: readonly Product[]): Product[] {
  const published = products.filter((product) => product.isPublished !== false);
  // Keep original relative order while placing in-stock items ahead of out-of-stock ones.
  const inStock: Product[] = [];
  const outOfStock: Product[] = [];
  for (const product of published) {
    if (product.stock > 0) {
      inStock.push(product);
    } else {
      outOfStock.push(product);
    }
  }
  return [...inStock, ...outOfStock];
}

export function buildHomeCategoryTabs(
  products: readonly Product[],
  categories: readonly Category[],
  lang: Language,
  maxCategoryTabs = 5
): HomeProductCategoryTab[] {
  const counts = new Map<string, { displayRaw: string; count: number }>();

  for (const product of products) {
    const raw = (product.category || '').trim();
    if (!raw) continue;
    const key = normalizeCategoryKey(raw);
    const existing = counts.get(key);
    if (existing) {
      existing.count += 1;
    } else {
      counts.set(key, { displayRaw: raw, count: 1 });
    }
  }

  const categoryByKey = new Map<string, Category>();
  for (const cat of categories) {
    if (cat.slug) categoryByKey.set(normalizeCategoryKey(cat.slug), cat);
    if (cat.name) categoryByKey.set(normalizeCategoryKey(cat.name), cat);
  }

  const sortedCategories = Array.from(counts.entries())
    .sort((a, b) => b[1].count - a[1].count || a[1].displayRaw.localeCompare(b[1].displayRaw))
    .slice(0, Math.max(0, maxCategoryTabs))
    .map(([key, info]) => {
      const matched = categoryByKey.get(key);
      const label = matched
        ? (lang === 'ar' ? matched.nameAr || matched.name : matched.name)
        : info.displayRaw;
      return {
        key,
        label,
        count: info.count,
      };
    });

  return [
    {
      key: 'all',
      label: lang === 'ar' ? 'الكل' : 'All',
      count: products.length,
    },
    ...sortedCategories,
  ];
}

export function filterHomeProductsByCategory(
  products: readonly Product[],
  activeCategoryKey: string,
  categories: readonly Category[] = []
): Product[] {
  const normalizedActive = normalizeCategoryKey(activeCategoryKey || 'all');
  if (!normalizedActive || normalizedActive === 'all') {
    return products.slice();
  }

  const matchingKeys = new Set<string>([normalizedActive]);
  for (const cat of categories) {
    const slugKey = cat.slug ? normalizeCategoryKey(cat.slug) : '';
    const nameKey = cat.name ? normalizeCategoryKey(cat.name) : '';
    if (slugKey === normalizedActive || nameKey === normalizedActive) {
      if (slugKey) matchingKeys.add(slugKey);
      if (nameKey) matchingKeys.add(nameKey);
    }
  }

  return products.filter((product) => {
    const prodKey = normalizeCategoryKey(product.category || '');
    return prodKey.length > 0 && matchingKeys.has(prodKey);
  });
}
