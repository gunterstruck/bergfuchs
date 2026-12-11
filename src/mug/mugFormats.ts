/**
 * Formats of the mug print and the shops it can be ordered from. Pure data and functions, no DOM.
 *
 * The print is defined in millimetres and DPI; the pixels follow from that. The sizes are those CEWE
 * gives as „Bedruckbare Fläche“ (product pages read on 11 December 2026): Panorama-Fototasse 19 × 8 cm,
 * Fototasse 9,6 × 8 cm. A picture of another shape is filled in by CEWE's editor and cut at the sides,
 * as a first order showed with the earlier 21 × 8,5 cm. CEWE gives no print area for the enamel mug:
 * it has the size of the one-sided photo mug, which its editor has to confirm.
 */

export type MugFormat = 'panorama' | 'emaille';

export interface MugFormatSpec {
  id: MugFormat;
  /** „Panorama-Keramiktasse“ */
  name: string;
  /** One line under the name: what is printed where. */
  summary: string;
  /** Size of the print in millimetres. */
  printMm: { width: number; height: number };
  /** Margin in pixels that stays free of text, lines and pictures (the printer cuts and wraps there). */
  safePx: number;
  /** The mug in the 3D preview, in millimetres: an illustration, not the shop's measures. */
  mug: { kind: 'keramik' | 'emaille'; diameter: number; height: number };
}

/** Print resolution of all formats. */
export const MUG_DPI = 300;

export const MUG_FORMATS: Record<MugFormat, MugFormatSpec> = {
  panorama: {
    id: 'panorama',
    name: 'Panorama-Keramiktasse',
    summary: 'Rundum: Route, Profil, Foto oder Stempel',
    printMm: { width: 190, height: 80 },
    safePx: 50,
    mug: { kind: 'keramik', diameter: 80, height: 95 },
  },
  emaille: {
    id: 'emaille',
    name: 'Emaille-Becher',
    summary: 'Eine Seite: Route oben, Profil darunter',
    printMm: { width: 96, height: 80 },
    safePx: 50,
    mug: { kind: 'emaille', diameter: 87, height: 90 },
  },
};

/** Millimetres to whole pixels at the given resolution. */
export function mmToPx(mm: number, dpi = MUG_DPI): number {
  return Math.round((mm / 25.4) * dpi);
}

/** Size of the print in pixels. */
export function printSize(spec: MugFormatSpec, dpi = MUG_DPI): { width: number; height: number } {
  return { width: mmToPx(spec.printMm.width, dpi), height: mmToPx(spec.printMm.height, dpi) };
}

/** „2244 × 945 px“ */
export function pixelLabel(spec: MugFormatSpec): string {
  const { width, height } = printSize(spec);
  return `${width} × ${height} px`;
}

/** „19 × 8 cm“ */
export function sizeLabel(spec: MugFormatSpec): string {
  const cm = (mm: number) => (mm / 10).toLocaleString('de-DE', { maximumFractionDigits: 1 });
  return `${cm(spec.printMm.width)} × ${cm(spec.printMm.height)} cm`;
}

/** Share of the mug's circumference that the print covers (at most all of it). */
export function wrapShare(spec: MugFormatSpec): number {
  return Math.min(1, spec.printMm.width / (Math.PI * spec.mug.diameter));
}

// ---------- shops ----------

export interface ShopProduct {
  url: string;
  /** Text of the button, e.g. „Fototassen bei CEWE“. */
  label: string;
}

export interface Shop {
  id: string;
  name: string;
  /**
   * True only for a paid partner link (affiliate). Then the button says „Werbung“, as German law asks
   * for advertising, and `refParam` carries the chosen format. Plain links stay false.
   */
  isAffiliate: boolean;
  /** Query parameter for the format in a partner link (e.g. „clickref“), only used with isAffiliate. */
  refParam?: string;
  /**
   * A redirect of one's own in between (e.g. „/api/go“ as a serverless function that counts clicks).
   * Not set: the button leads straight to the shop. Changing it is a decision about privacy and the
   * deployment, never a side effect.
   */
  redirect?: string;
  products: Record<MugFormat, ShopProduct>;
}

/**
 * The shops. CEWE pages read on 11 December 2026: the panorama photo mug („Bedruckbare Fläche: 19 x 8
 * cm“) and the enamel mug. Ordinary links, no partner programme.
 */
export const SHOPS = {
  cewe: {
    id: 'cewe',
    name: 'CEWE',
    isAffiliate: false,
    products: {
      panorama: { url: 'https://www.cewe.de/fotogeschenke/panorama-fototasse.html', label: 'Panorama-Tasse bei CEWE' },
      emaille: { url: 'https://www.cewe.de/fotogeschenke/emaille-becher.html', label: 'Emaille-Becher bei CEWE' },
    },
  },
} satisfies Record<string, Shop>;

export interface ShopLink {
  href: string;
  /** Text of the button. */
  text: string;
  /** Advertising: the page shows „Werbung“ next to the button. */
  advert: boolean;
}

/** The link for a format: straight to the shop, through the own redirect, or as a marked partner link. */
export function shopLink(shop: Shop, format: MugFormat): ShopLink {
  const product = shop.products[format];
  let href = product.url;
  if (shop.redirect) {
    href = `${shop.redirect}?${new URLSearchParams({ shop: shop.id, typ: format })}`;
  } else if (shop.isAffiliate && shop.refParam) {
    const url = new URL(product.url);
    url.searchParams.set(shop.refParam, format);
    href = url.href;
  }
  return { href, text: product.label, advert: shop.isAffiliate };
}
