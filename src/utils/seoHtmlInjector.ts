import { Language, Product, ProductVariant } from '../types';
import { RouteSeoMetadata, truncateMetaDescription } from './seoMetaHelpers';

export function escapeHtmlText(value: string): string {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function escapeHtmlAttr(value: string): string {
  return escapeHtmlText(value)
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function upsertMetaTagInHead(
  html: string,
  attr: 'name' | 'property' | 'http-equiv',
  key: string,
  content: string
): string {
  const escapedContent = escapeHtmlAttr(content);
  const tagMarkup = `<meta ${attr}="${key}" content="${escapedContent}" />`;
  const existingRegex = new RegExp(
    `<meta\\b[^>]*\\b${escapeRegExp(attr)}\\s*=\\s*["']${escapeRegExp(key)}["'][^>]*>`,
    'i'
  );

  if (existingRegex.test(html)) {
    return html.replace(existingRegex, tagMarkup);
  }

  return html.replace(/<\/head>/i, `    ${tagMarkup}\n  </head>`);
}

export function removeMetaTagFromHead(
  html: string,
  attr: 'name' | 'property' | 'http-equiv',
  key: string
): string {
  const existingRegex = new RegExp(
    `\\s*<meta\\b[^>]*\\b${escapeRegExp(attr)}\\s*=\\s*["']${escapeRegExp(key)}["'][^>]*>\\s*`,
    'gi'
  );
  return html.replace(existingRegex, '\n');
}

export function upsertCanonicalLinkInHead(html: string, href: string): string {
  const escapedHref = escapeHtmlAttr(href);
  const linkMarkup = `<link rel="canonical" href="${escapedHref}" />`;
  const existingRegex = /<link\b[^>]*\brel\s*=\s*["']canonical["'][^>]*>/i;

  if (existingRegex.test(html)) {
    return html.replace(existingRegex, linkMarkup);
  }
  return html.replace(/<\/head>/i, `    ${linkMarkup}\n  </head>`);
}

export function upsertJsonLdScriptInHead(
  html: string,
  scriptId: string,
  schemaGraph: Record<string, unknown>
): string {
  const safeJson = JSON.stringify(schemaGraph).replace(/<\//g, '<\\/');
  const scriptMarkup = `<script id="${escapeHtmlAttr(scriptId)}" type="application/ld+json">${safeJson}</script>`;
  const existingRegex = new RegExp(
    `<script\\b[^>]*\\bid\\s*=\\s*["']${escapeRegExp(scriptId)}["'][^>]*>[\\s\\S]*?<\\/script>`,
    'i'
  );

  if (existingRegex.test(html)) {
    return html.replace(existingRegex, scriptMarkup);
  }
  return html.replace(/<\/head>/i, `    ${scriptMarkup}\n  </head>`);
}

export function removeScriptFromHead(html: string, scriptId: string): string {
  const existingRegex = new RegExp(
    `\\s*<script\\b[^>]*\\bid\\s*=\\s*["']${escapeRegExp(scriptId)}["'][^>]*>[\\s\\S]*?<\\/script>\\s*`,
    'gi'
  );
  return html.replace(existingRegex, '\n');
}

/**
 * Injects dynamically generated SEO `<title>`, `<meta name="description">`, Open Graph,
 * Twitter Card, `product:*` metadata, canonical URL, and JSON-LD structured data directly
 * into server-rendered HTML so search crawlers and social share bots receive product-specific
 * metadata immediately without waiting for client hydration.
 */
export function injectRouteSeoIntoHtml(
  htmlTemplate: string,
  seo: RouteSeoMetadata,
  structuredDataGraph: Record<string, unknown>,
  storeName: string,
  lang: Language
): string {
  let html = htmlTemplate;

  // Update <html lang="..." dir="...">
  const dir = lang === 'ar' ? 'rtl' : 'ltr';
  html = html.replace(
    /<html\b([^>]*)>/i,
    (_full, attrs: string) => {
      let nextAttrs = attrs
        .replace(/\blang\s*=\s*["'][^"']*["']/i, `lang="${lang}"`)
        .replace(/\bdir\s*=\s*["'][^"']*["']/i, `dir="${dir}"`);
      if (!/\blang\s*=/i.test(nextAttrs)) nextAttrs += ` lang="${lang}"`;
      if (!/\bdir\s*=/i.test(nextAttrs)) nextAttrs += ` dir="${dir}"`;
      return `<html${nextAttrs}>`;
    }
  );

  // Update <title>
  const escapedTitle = escapeHtmlText(seo.pageTitle);
  if (/<title>[\s\S]*?<\/title>/i.test(html)) {
    html = html.replace(/<title>[\s\S]*?<\/title>/i, `<title>${escapedTitle}</title>`);
  } else {
    html = html.replace(/<\/head>/i, `    <title>${escapedTitle}</title>\n  </head>`);
  }

  // Standard Meta & Robots
  html = upsertMetaTagInHead(html, 'http-equiv', 'content-language', lang);
  html = upsertMetaTagInHead(html, 'name', 'robots', seo.robots);
  html = upsertMetaTagInHead(html, 'name', 'description', seo.metaDescription);

  // Open Graph Tags
  const primaryLocale = seo.ogLocale || (lang === 'ar' ? 'ar_LB' : 'en_US');
  const alternateLocale = seo.ogAlternateLocale || (primaryLocale === 'ar_LB' ? 'en_US' : 'ar_LB');
  html = upsertMetaTagInHead(html, 'property', 'og:site_name', storeName);
  html = upsertMetaTagInHead(html, 'property', 'og:locale', primaryLocale);
  html = upsertMetaTagInHead(html, 'property', 'og:locale:alternate', alternateLocale);
  html = upsertMetaTagInHead(html, 'property', 'og:type', seo.ogType);
  html = upsertMetaTagInHead(html, 'property', 'og:title', seo.pageTitle);
  html = upsertMetaTagInHead(html, 'property', 'og:description', seo.metaDescription);
  html = upsertMetaTagInHead(html, 'property', 'og:url', seo.canonicalUrl);
  html = upsertMetaTagInHead(html, 'property', 'og:image', seo.ogImage);
  html = upsertMetaTagInHead(html, 'property', 'og:image:alt', seo.ogImageAlt);

  if (seo.ogImage.startsWith('https://')) {
    html = upsertMetaTagInHead(html, 'property', 'og:image:secure_url', seo.ogImage);
  } else {
    html = removeMetaTagFromHead(html, 'property', 'og:image:secure_url');
  }

  if (seo.ogImageType) {
    html = upsertMetaTagInHead(html, 'property', 'og:image:type', seo.ogImageType);
  } else {
    html = removeMetaTagFromHead(html, 'property', 'og:image:type');
  }

  if (seo.ogImageWidth && seo.ogImageHeight) {
    html = upsertMetaTagInHead(html, 'property', 'og:image:width', seo.ogImageWidth);
    html = upsertMetaTagInHead(html, 'property', 'og:image:height', seo.ogImageHeight);
  } else {
    html = removeMetaTagFromHead(html, 'property', 'og:image:width');
    html = removeMetaTagFromHead(html, 'property', 'og:image:height');
  }

  if (seo.ogSeeAlso) {
    html = upsertMetaTagInHead(html, 'property', 'og:see_also', seo.ogSeeAlso);
  } else {
    html = removeMetaTagFromHead(html, 'property', 'og:see_also');
  }

  if (seo.businessContact) {
    html = upsertMetaTagInHead(html, 'property', 'business:contact_data:locality', seo.businessContact.locality);
    html = upsertMetaTagInHead(html, 'property', 'business:contact_data:region', seo.businessContact.region);
    html = upsertMetaTagInHead(html, 'property', 'business:contact_data:country_name', seo.businessContact.countryName);
    html = upsertMetaTagInHead(html, 'property', 'business:contact_data:phone_number', seo.businessContact.phoneNumber);
  } else {
    html = removeMetaTagFromHead(html, 'property', 'business:contact_data:locality');
    html = removeMetaTagFromHead(html, 'property', 'business:contact_data:region');
    html = removeMetaTagFromHead(html, 'property', 'business:contact_data:country_name');
    html = removeMetaTagFromHead(html, 'property', 'business:contact_data:phone_number');
  }

  // Twitter Cards
  html = upsertMetaTagInHead(html, 'name', 'twitter:card', seo.twitterCard || 'summary_large_image');
  html = upsertMetaTagInHead(html, 'name', 'twitter:site', seo.twitterSite || '@ONAlAAStore');
  html = upsertMetaTagInHead(html, 'name', 'twitter:creator', seo.twitterCreator || '@ONAlAAStore');
  html = upsertMetaTagInHead(html, 'name', 'twitter:url', seo.canonicalUrl);
  html = upsertMetaTagInHead(html, 'name', 'twitter:title', seo.pageTitle);
  html = upsertMetaTagInHead(html, 'name', 'twitter:description', seo.metaDescription);
  html = upsertMetaTagInHead(html, 'name', 'twitter:image', seo.ogImage);
  html = upsertMetaTagInHead(html, 'name', 'twitter:image:alt', seo.ogImageAlt);

  if (seo.twitterLabels?.[0]) {
    html = upsertMetaTagInHead(html, 'name', 'twitter:label1', seo.twitterLabels[0].label);
    html = upsertMetaTagInHead(html, 'name', 'twitter:data1', seo.twitterLabels[0].data);
  } else {
    html = removeMetaTagFromHead(html, 'name', 'twitter:label1');
    html = removeMetaTagFromHead(html, 'name', 'twitter:data1');
  }

  if (seo.twitterLabels?.[1]) {
    html = upsertMetaTagInHead(html, 'name', 'twitter:label2', seo.twitterLabels[1].label);
    html = upsertMetaTagInHead(html, 'name', 'twitter:data2', seo.twitterLabels[1].data);
  } else {
    html = removeMetaTagFromHead(html, 'name', 'twitter:label2');
    html = removeMetaTagFromHead(html, 'name', 'twitter:data2');
  }

  // Product-specific OG Properties
  if (seo.productMeta) {
    html = upsertMetaTagInHead(html, 'property', 'product:price:amount', seo.productMeta.priceAmount);
    html = upsertMetaTagInHead(html, 'property', 'product:price:currency', seo.productMeta.priceCurrency);
    if (seo.productMeta.salePriceAmount && seo.productMeta.salePriceCurrency) {
      html = upsertMetaTagInHead(html, 'property', 'product:sale_price:amount', seo.productMeta.salePriceAmount);
      html = upsertMetaTagInHead(html, 'property', 'product:sale_price:currency', seo.productMeta.salePriceCurrency);
    } else {
      html = removeMetaTagFromHead(html, 'property', 'product:sale_price:amount');
      html = removeMetaTagFromHead(html, 'property', 'product:sale_price:currency');
    }
    if (seo.productMeta.originalPriceAmount && seo.productMeta.originalPriceCurrency) {
      html = upsertMetaTagInHead(html, 'property', 'product:original_price:amount', seo.productMeta.originalPriceAmount);
      html = upsertMetaTagInHead(html, 'property', 'product:original_price:currency', seo.productMeta.originalPriceCurrency);
    } else {
      html = removeMetaTagFromHead(html, 'property', 'product:original_price:amount');
      html = removeMetaTagFromHead(html, 'property', 'product:original_price:currency');
    }
    html = upsertMetaTagInHead(html, 'property', 'product:availability', seo.productMeta.availability);
    html = upsertMetaTagInHead(html, 'property', 'product:brand', seo.productMeta.brand);
    html = upsertMetaTagInHead(html, 'property', 'product:category', seo.productMeta.category);
    html = upsertMetaTagInHead(html, 'property', 'product:condition', seo.productMeta.condition);
    if (seo.productMeta.sku) {
      html = upsertMetaTagInHead(html, 'property', 'product:retailer_item_id', seo.productMeta.sku);
    } else {
      html = removeMetaTagFromHead(html, 'property', 'product:retailer_item_id');
    }
    if (seo.productMeta.itemGroupId) {
      html = upsertMetaTagInHead(html, 'property', 'product:item_group_id', seo.productMeta.itemGroupId);
    } else {
      html = removeMetaTagFromHead(html, 'property', 'product:item_group_id');
    }
  } else {
    html = removeMetaTagFromHead(html, 'property', 'product:price:amount');
    html = removeMetaTagFromHead(html, 'property', 'product:price:currency');
    html = removeMetaTagFromHead(html, 'property', 'product:sale_price:amount');
    html = removeMetaTagFromHead(html, 'property', 'product:sale_price:currency');
    html = removeMetaTagFromHead(html, 'property', 'product:original_price:amount');
    html = removeMetaTagFromHead(html, 'property', 'product:original_price:currency');
    html = removeMetaTagFromHead(html, 'property', 'product:availability');
    html = removeMetaTagFromHead(html, 'property', 'product:brand');
    html = removeMetaTagFromHead(html, 'property', 'product:category');
    html = removeMetaTagFromHead(html, 'property', 'product:condition');
    html = removeMetaTagFromHead(html, 'property', 'product:retailer_item_id');
    html = removeMetaTagFromHead(html, 'property', 'product:item_group_id');
  }

  html = upsertCanonicalLinkInHead(html, seo.canonicalUrl);
  html = upsertJsonLdScriptInHead(html, 'schema-structured-data', structuredDataGraph);

  const graphNodes = Array.isArray(structuredDataGraph?.['@graph'])
    ? (structuredDataGraph['@graph'] as Array<Record<string, unknown>>)
    : [];
  const productNode = graphNodes.find((node) => node && node['@type'] === 'Product');
  const breadcrumbNode = graphNodes.find((node) => node && node['@type'] === 'BreadcrumbList');
  if (seo.productMeta && productNode) {
    html = upsertJsonLdScriptInHead(html, 'product-json-ld-schema', {
      '@context': 'https://schema.org',
      '@type': 'Product',
      ...productNode,
    });
  } else {
    html = removeScriptFromHead(html, 'product-json-ld-schema');
  }
  if (seo.productMeta && breadcrumbNode) {
    html = upsertJsonLdScriptInHead(html, 'product-breadcrumb-json-ld-schema', {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      ...breadcrumbNode,
    });
  } else {
    html = removeScriptFromHead(html, 'product-breadcrumb-json-ld-schema');
  }

  return html;
}

/**
 * Extracts and decodes an inline `data:image/...;base64,...` photo from a product or variant
 * so `/api/seo/og-image/:id` can serve binary raster image bytes to social crawlers.
 */
export function extractInlineProductDataImage(
  product: Product,
  variant?: ProductVariant
): { mimeType: string; buffer: Buffer } | null {
  const candidates: string[] = [];
  if (variant?.image) candidates.push(variant.image);
  if (Array.isArray(product.images)) candidates.push(...product.images);
  if (product.colorImages && typeof product.colorImages === 'object') {
    candidates.push(...Object.values(product.colorImages));
  }

  for (const raw of candidates) {
    if (typeof raw !== 'string') continue;
    const match = raw.trim().match(/^data:(image\/(?:png|jpeg|jpg|webp));base64,([A-Za-z0-9+/=\s]+)$/i);
    if (!match) continue;
    const mimeType = match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase();
    const base64Clean = match[2].replace(/\s+/g, '');
    try {
      const buffer = Buffer.from(base64Clean, 'base64');
      if (buffer.length > 0) {
        return { mimeType, buffer };
      }
    } catch {
      // Continue checking next image candidate
    }
  }
  return null;
}

function wrapLines(text: string, maxCharsPerLine: number, maxLines: number): string[] {
  const words = text.replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length <= maxCharsPerLine) {
      current = candidate;
    } else {
      if (current) {
        lines.push(current);
        current = word;
      } else {
        lines.push(word.slice(0, maxCharsPerLine - 1) + '…');
        current = '';
      }
      if (lines.length === maxLines) break;
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  }
  if (lines.length === maxLines && words.join(' ').length > lines.join(' ').length) {
    lines[maxLines - 1] = truncateMetaDescription(lines[maxLines - 1], maxCharsPerLine);
  }
  return lines;
}

/**
 * Generates a high-contrast 1200x630 branded SVG Open Graph social card for products
 * lacking an external or disk raster photo.
 */
export function generateProductOgSvgCard(
  product: Product,
  storeName: string,
  lang: Language,
  variant?: ProductVariant
): string {
  const title = lang === 'ar' ? product.nameAr || product.name : product.name;
  const price = variant && Number.isFinite(variant.price) ? variant.price : product.price;
  const stock = variant && typeof variant.stock === 'number' ? variant.stock : product.stock;
  const sku = (variant?.sku || product.sku || '').trim();
  const hasDiscount = Number(product.originalPrice) > Number(price);
  const discountPct = hasDiscount
    ? (!variant && product.discountPercentage) ||
      Math.round(((product.originalPrice - price) / product.originalPrice) * 100)
    : 0;

  const titleLines = wrapLines(title, 30, 2);
  const summary = truncateMetaDescription(
    (lang === 'ar' ? product.descriptionAr || product.description : product.description) ||
      `${product.brand} ${product.category} — Genuine warranty & fast delivery across Lebanon.`,
    110
  );

  const priceStr = `$${Number.isInteger(price) ? price : Number(price).toFixed(2)} USD`;
  const origPriceStr = hasDiscount
    ? `$${Number.isInteger(product.originalPrice) ? product.originalPrice : Number(product.originalPrice).toFixed(2)}`
    : '';
  const stockText = stock > 0 ? 'IN STOCK • READY TO SHIP' : 'CHECK AVAILABILITY';
  const warrantyText =
    product.warrantyMonths > 0 ? `${product.warrantyMonths}-MO WARRANTY` : '100% AUTHENTIC';

  const titleSvg = titleLines
    .map(
      (line, idx) =>
        `<text x="72" y="${250 + idx * 62}" fill="#FFFFFF" font-family="system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif" font-size="48" font-weight="800">${escapeHtmlText(line)}</text>`
    )
    .join('\n  ');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630" role="img" aria-label="${escapeHtmlAttr(title)}">
  <defs>
    <linearGradient id="bgGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#070B16" />
      <stop offset="55%" stop-color="#0F172A" />
      <stop offset="100%" stop-color="#0A2540" />
    </linearGradient>
    <radialGradient id="accentGlow" cx="85%" cy="22%" r="48%">
      <stop offset="0%" stop-color="#007AFF" stop-opacity="0.34" />
      <stop offset="100%" stop-color="#007AFF" stop-opacity="0" />
    </radialGradient>
  </defs>
  <rect width="1200" height="630" fill="url(#bgGrad)" />
  <rect width="1200" height="630" fill="url(#accentGlow)" />
  <rect x="40" y="40" width="1120" height="550" rx="28" fill="none" stroke="rgba(255,255,255,0.12)" stroke-width="2" />

  <rect x="72" y="76" width="230" height="40" rx="20" fill="#007AFF" />
  <text x="187" y="102" text-anchor="middle" fill="#FFFFFF" font-family="system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif" font-size="16" font-weight="800" letter-spacing="1.2">${escapeHtmlText(storeName.toUpperCase())}</text>

  <text x="322" y="102" fill="#94A3B8" font-family="system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif" font-size="18" font-weight="600">${escapeHtmlText(`${product.brand.toUpperCase()}  •  ${product.category.toUpperCase()}`)}</text>

  ${titleSvg}

  <text x="72" y="390" fill="#CBD5E1" font-family="system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif" font-size="24" font-weight="400">${escapeHtmlText(summary)}</text>

  <text x="72" y="492" fill="#38BDF8" font-family="system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif" font-size="56" font-weight="900">${escapeHtmlText(priceStr)}</text>
  ${
    hasDiscount
      ? `<text x="395" y="490" fill="#94A3B8" font-family="system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif" font-size="30" font-weight="600" text-decoration="line-through">${escapeHtmlText(origPriceStr)}</text>
  <rect x="520" y="454" width="132" height="42" rx="10" fill="#16A34A" />
  <text x="586" y="482" text-anchor="middle" fill="#FFFFFF" font-family="system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif" font-size="20" font-weight="800">-${discountPct}% OFF</text>`
      : ''
  }

  <line x1="72" y1="532" x2="1128" y2="532" stroke="rgba(255,255,255,0.12)" stroke-width="1.5" />
  <text x="72" y="566" fill="#10B981" font-family="system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif" font-size="16" font-weight="700">${escapeHtmlText(stockText)}</text>
  <text x="380" y="566" fill="#E2E8F0" font-family="system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif" font-size="16" font-weight="600">${escapeHtmlText(warrantyText)}</text>
  ${sku ? `<text x="1128" y="566" text-anchor="end" fill="#94A3B8" font-family="monospace" font-size="16" font-weight="600">SKU: ${escapeHtmlText(sku)}</text>` : ''}
</svg>`;
}
