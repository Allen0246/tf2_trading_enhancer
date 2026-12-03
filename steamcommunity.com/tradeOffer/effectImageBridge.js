/*
@description: Hands Steam pages the Unusual effect images bundled with the
extension (images/particles/94/) without ever showing them the extension's
own address. A moz-extension:// address in a page tells every script on it
the add-on's per-install random id, which Firefox keeps secret so sites
can't use it to recognize the user; this bridge used to write that address
onto <html> for the MAIN-world bundle.

Instead, a page-side script asks for an effect by dispatching
REQUEST_EVENT on document with the effect id as its detail (shared.js's
getEffectImage, ../shared/itemEffectBackground.js), and uses
var(--tf2te-effect-{id}) as the CSS image. This script reads the bundled
PNG and sets that custom property on <html> to a data: image, so every
element using it draws the image as soon as it's ready, however it was
built (tile HTML is assembled as text, synchronously). Set through CSSOM
(style.setProperty), which pages' CSP doesn't restrict; data: images are
allowed on the Steam pages that show effects (inventory, trade offer,
Market listing: default-src includes data:, confirmed live 2026-12-03).

Runs at document_start, before the MAIN-world bundle (document_end). Any
script on the page can ask too; all it gets is a public effect picture.
*/
(function () {
  "use strict";

  const REQUEST_EVENT = "tf2te-effect-image-request";
  const PROPERTY_PREFIX = "--tf2te-effect-";
  const requested = new Set();

  /*
  The file as a data: URL string, made by the browser (FileReader), not by
  slicing its bytes here. Confirmed live (Firefox 2026-12-03): a content
  script's fetch is made as the page, so the bytes come back in a page-side
  ArrayBuffer, and slicing it (Uint8Array.subarray) failed with "Permission
  denied to access property "constructor"" (the slice looks up the buffer's
  constructor across the page/extension boundary). Only the base64 part is
  kept: the PNG type is set below, whatever type the response carried.
  */
  function readAsBase64(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result).replace(/^data:[^,]*,/, ""));
      reader.onerror = () => reject(reader.error || new Error("FileReader failed"));
      reader.readAsDataURL(blob);
    });
  }

  async function provide(effectId) {
    let step = "start";
    try {
      step = "fetch";
      const response = await fetch(chrome.runtime.getURL(`images/particles/94/${effectId}.png`));
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      step = "read";
      const blob = await response.blob();
      step = "encode";
      const base64 = await readAsBase64(blob);
      if (!base64) throw new Error("empty image");
      step = "set";
      document.documentElement.style.setProperty(`${PROPERTY_PREFIX}${effectId}`, `url("data:image/png;base64,${base64}")`);
    } catch (error) {
      // Not bundled (a newer effect) or unreadable: the property stays unset,
      // so the image is "none". A later request may try again.
      requested.delete(effectId);
      console.warn(`[TF2 Trading Enhancer] effectImageBridge: couldn't load effect ${effectId}'s image (step: ${step})`, error);
    }
  }

  document.addEventListener(REQUEST_EVENT, (event) => {
    let effectId;
    try {
      // Only a plain positive integer can name a file: the id goes into a path.
      effectId = Number(event.detail);
    } catch (error) {
      console.warn("[TF2 Trading Enhancer] effectImageBridge: couldn't read a request's effect id", error);
      return;
    }
    if (!Number.isInteger(effectId) || effectId <= 0 || requested.has(effectId)) return;
    requested.add(effectId);
    // Its own task, outside the page's dispatchEvent call: nothing the page
    // started is on the stack while the file is read.
    setTimeout(() => provide(effectId), 0);
  });
})();
