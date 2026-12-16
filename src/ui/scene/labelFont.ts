/**
 * The font of every text in the 3D scene (card names, relation labels): Noto Sans Regular, latin
 * subset (`public/fonts/`, SIL OFL 1.1). It is the very file troika-three-text used to fetch from a
 * CDN (unicode-font-resolver data on jsDelivr) when no font was given, so the labels look the same.
 *
 * Served with the app because drei's <Text> suspends the WHOLE scene until its font is loaded:
 * offline, the 3D view never appeared at all (2026-12-14). Given explicitly, it also spares the
 * Thin weight troika's preload fetched for nothing (its default weight is 1). Characters outside
 * this subset (other scripts, emoji) still fall back to troika's CDN and need the network.
 */
export const LABEL_FONT = `${import.meta.env.BASE_URL}fonts/NotoSans-Regular-latin.woff`;
