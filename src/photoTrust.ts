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
