/**
 * The trade-offer bundle's marker icons (images/icons/*.svg), as text, for
 * shared.js's getIconURL to turn into data: images. Embedded instead of
 * pointing pages at the extension's own files: an extension-file address in
 * a page tells every script on it the add-on's per-install random id, which
 * Firefox keeps secret so sites can't use it to recognize the user.
 *
 * Each value must equal its file in images/icons/ (a test checks). Must load
 * before shared.js (see manifest.json's content_scripts order).
 */
(function () {
'use strict';

window.__tf2teIconImages__ = {
    "killstreak-1.svg": "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 28 30\" width=\"28\" height=\"30\">\n  <g stroke=\"#1e1a16\" stroke-width=\"1.6\" stroke-linejoin=\"round\">\n    <path d=\"M6.5 3 H13.5 L21.5 15 L13.5 27 H6.5 L14.5 15 Z\" fill=\"#b5afa2\"/>\n  </g>\n</svg>\n",
    "killstreak-2.svg": "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 28 30\" width=\"28\" height=\"30\">\n  <g stroke=\"#1e1a16\" stroke-width=\"1.6\" stroke-linejoin=\"round\">\n    <path d=\"M11 3 H18 L26 15 L18 27 H11 L19 15 Z\" fill=\"#e8862a\"/>\n    <path d=\"M2 3 H9 L17 15 L9 27 H2 L10 15 Z\" fill=\"#b5afa2\"/>\n  </g>\n</svg>\n",
    "killstreak-3.svg": "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 36 30\" width=\"36\" height=\"30\">\n  <g stroke=\"#1e1a16\" stroke-width=\"1.6\" stroke-linejoin=\"round\">\n    <path d=\"M19 3 H26 L34 15 L26 27 H19 L27 15 Z\" fill=\"#f4c542\"/>\n    <path d=\"M10 3 H17 L25 15 L17 27 H10 L18 15 Z\" fill=\"#e8862a\"/>\n    <path d=\"M1 3 H8 L16 15 L8 27 H1 L9 15 Z\" fill=\"#b5afa2\"/>\n  </g>\n</svg>\n",
    "spell.svg": "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 28 40\" width=\"28\" height=\"40\">\n  <rect x=\"10.5\" y=\"1.5\" width=\"7\" height=\"6\" rx=\"1.5\" fill=\"#c08a52\" stroke=\"#2a2018\" stroke-width=\"1.4\"/>\n  <path d=\"M11.5 7.5 H16.5 V14 A11 11 0 1 1 11.5 14 Z\" fill=\"#d9e2ea\" fill-opacity=\"0.35\" stroke=\"#e8eef3\" stroke-width=\"1.6\" stroke-linejoin=\"round\"/>\n  <path d=\"M4.2 26 A10 10 0 0 0 23.8 26 Q19 23.5 14 26 Q9 28.5 4.2 26 Z\" fill=\"#9b5de5\"/>\n  <path d=\"M4.6 28 A10 10 0 0 0 23.4 28\" fill=\"none\" stroke=\"#c49bff\" stroke-width=\"0.8\" opacity=\"0.8\"/>\n  <circle cx=\"10\" cy=\"19\" r=\"1.6\" fill=\"#fff\" opacity=\"0.85\"/>\n  <circle cx=\"17.5\" cy=\"30.5\" r=\"1.1\" fill=\"#7dff9a\"/>\n  <circle cx=\"12\" cy=\"32\" r=\"0.9\" fill=\"#7dff9a\" opacity=\"0.8\"/>\n</svg>\n",
    "strange-parts.svg": "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 28 40\" width=\"28\" height=\"40\">\n  <defs>\n    <mask id=\"jaw\">\n      <rect x=\"-20\" y=\"-20\" width=\"80\" height=\"80\" fill=\"#fff\"/>\n      <path d=\"M11 -2 H17 V9 Q14 11.5 11 9 Z\" fill=\"#000\"/>\n    </mask>\n  </defs>\n  <g transform=\"rotate(32 14 21) translate(0 2)\">\n    <g mask=\"url(#jaw)\" stroke=\"#2a2420\" stroke-width=\"1.6\" stroke-linejoin=\"round\">\n      <circle cx=\"14\" cy=\"8.5\" r=\"7.5\" fill=\"#e6d8c8\"/>\n      <rect x=\"10.8\" y=\"12.5\" width=\"6.4\" height=\"23\" rx=\"3.2\" fill=\"#e6d8c8\"/>\n    </g>\n    <rect x=\"11.9\" y=\"14\" width=\"4.2\" height=\"20.3\" rx=\"2.1\" fill=\"#e6d8c8\"/>\n    <circle cx=\"14\" cy=\"32\" r=\"1.2\" fill=\"#2a2420\"/>\n  </g>\n</svg>\n",
};
})();
