// SPDX-License-Identifier: GPL-3.0-or-later
// The Windows app's offline Tools window shows the utility pages from a static export built with DROPFLOW_DESKTOP_EXPORT=1
// (scripts/desktop-tools.mjs). In that build the pages leave out what only makes sense on the website (the site header and footer,
// the site-wide Ctrl+K palette, the "convert files" button: the app has its own). Read on the server at build time only; the normal
// website build never sets the variable, so its pages are unchanged.
export const DESKTOP_EXPORT = process.env.DROPFLOW_DESKTOP_EXPORT === "1";
