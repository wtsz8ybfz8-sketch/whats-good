/**
 * Photos a venue's site shares that are not of the food or the place.
 *
 * A venue that runs its site on an online shop (Shopify serves every image from /cdn/shop/ or
 * cdn.shopify.com) nearly always shares a product shot: a bag of beans, a gift card, or, at a
 * café that is also a clothing store, a model in a shirt. On a food list those read as wrong.
 * They are dropped here and the card falls back to its no-photo plate, or a street photo.
 */
export const STORE_PHOTO = /\/cdn\/shop\/|cdn\.shopify\.com|\/products?\//i;

export const isStorePhoto = (url?: string | null): boolean => !!url && STORE_PHOTO.test(url);

/**
 * Promotions and printed matter: "2-for-1-Falafel-Sandwich.png", a specials board, a menu
 * scan. A venue puts these on its homepage, so they come back as its share photo, and on a
 * card they read as an advert, not a place. Read from the file's own name only, so a domain
 * or a folder can never trip it.
 */
export const FLYER_PHOTO = /(^|[-_ .])(\d+-?for-?\d+|two-?for-?one|bogo|specials?|promos?|promotion|deals?|offers?|flyer|poster|voucher|discount|combo|menus?|price-?list|pricelist|banner|sale|special-?offer|competition|giveaway|hiring|vacancy|closed|notice|qr)([-_ .]|$)/i;

const fileName = (url: string): string => {
  try { return decodeURIComponent(new URL(url).pathname.split('/').pop() || ''); } catch { return url.split('/').pop() || ''; }
};

export const isFlyerPhoto = (url?: string | null): boolean => !!url && FLYER_PHOTO.test(fileName(url));

/** True for any photo that should not stand for the place on a card or a page. */
// Hijacked restaurant domains now serving slot and casino adverts. Mirrors SPAM in scripts/build_venues.py.
export const SPAM_PHOTO = /gacor|togel|judi|bahis|casino|kasino|1xbet|sbobet|toto-?4d|toto-?macau|slot-?online|situs|maxwin|megabet|bandar/i;
export const isSpamPhoto = (url?: string | null): boolean => !!url && SPAM_PHOTO.test(url);

/**
 * Pictures of the business, not the food or the room: a chain's "our story" staff shot, its
 * FAQ or customer-care banner, a logo (WordPress names a cropped site logo "cropped-…"), an
 * award or "recommended" badge. Read from the file's own name only. Mirrors NOT_PLACE in
 * scripts/build_venues.py.
 */
export const NOT_PLACE_PHOTO = /(^cropped-|(^|[-_ .])(our-?story|history|faqs?|customer-?care|contact(-?us)?|careers?|franchis\w*|logos?|favicon|icon|untitled(-?design)?|lux-?life|awards?|badges?|winners?|recommended|team|staff|opengraph|og-?image|share-?image|chatgpt(-?image)?|dall-?e|midjourney|ai-?generated|type|title|wordmark|symbol|call-?cent(er|re)|signage)([-_ .\d]|$))/i;
export const isNotPlacePhoto = (url?: string | null): boolean => !!url && NOT_PLACE_PHOTO.test(fileName(url));

export const isUntrustedPhoto = (url?: string | null): boolean => isStorePhoto(url) || isFlyerPhoto(url) || isSpamPhoto(url) || isNotPlacePhoto(url);

/**
 * A PNG, SVG or GIF is almost always a graphic: a quarter of all card photos were PNGs, and a
 * sample of them was logos, wordmarks, promo tiles and call-centre banners. Such a file may sit
 * in a place's gallery once its name passes the checks above, but it never leads a card, a
 * page or a shared list. A real photograph is a JPEG, WebP or AVIF.
 */
export const isGraphicFile = (url?: string | null): boolean =>
  !!url && /\.(png|svg|gif)$/i.test(fileName(url).replace(/[?#].*$/, ''));
export const heroOk = (url?: string | null): boolean => !!url && !isUntrustedPhoto(url) && !isGraphicFile(url);
