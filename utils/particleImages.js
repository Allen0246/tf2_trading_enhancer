/*
@description: Where Unusual effect (particle) images come from. They are
backpack.tf's renders (credited in the popup and README), hosted on our own
Cloudflare static site at backpack.tf's request, in
94, 188 and 380 px. The 94 px set also ships with the extension
(images/particles/94/), so grid tiles need no requests; pages get it as a
data: image (bundledParticleImage).

steamcommunity.com/tradeOffer/shared.js (MAIN world, can't import this) keeps
its own copy of PARTICLE_HOST_URL; a test keeps the two equal.
*/

export const PARTICLE_HOST_URL = "https://tf2te-assets.allen0246.workers.dev/particles";
export const PARTICLE_SIZES = [94, 188, 380];

export function hostedParticleUrl(effectId, size) {
  return `${PARTICLE_HOST_URL}/${size}/${effectId}.png`;
}

// steamcommunity.com/tradeOffer/effectImageBridge.js's request event and CSS
// custom property prefix; shared.js (MAIN world) uses the same two names (a
// test keeps all three equal).
export const EFFECT_IMAGE_REQUEST_EVENT = "tf2te-effect-image-request";
export const EFFECT_IMAGE_PROPERTY_PREFIX = "--tf2te-effect-";

/*
@description: The 94 px image shipped with the extension, as a CSS image
value to use as is (not inside url()): var(--tf2te-effect-{id}, none), after
asking effectImageBridge.js to fill that variable with a data: image. Never
the extension's own address, which would tell the page's scripts Firefox's
per-install random id (see that file). Only bundled effects have a file
(steamcommunity.com/tradeOffer/bundledParticleIds.js); for any other the
variable stays unset, so the layer is empty.
*/
export function bundledParticleImage(effectId) {
  const id = Number(effectId);
  // Optional, so a missing request costs only this image, never the caller.
  globalThis.document?.dispatchEvent?.(new CustomEvent(EFFECT_IMAGE_REQUEST_EVENT, { detail: id }));
  return `var(${EFFECT_IMAGE_PROPERTY_PREFIX}${id}, none)`;
}
