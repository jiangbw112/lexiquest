const { statusBoxes } = require("./layout.js");

function firstSubpackageLine() {
  const bag = globalThis.__LEXI_SUBPACKAGE__;
  if (!Array.isArray(bag) || bag.length === 0) return "";
  return String(bag[0]);
}

function pointInStatusBand(view, safe, x, y) {
  const band = statusBoxes(safe);
  const width = view && view.w > 0 ? view.w : 0;
  return x >= band.origin.x && x <= width && y >= band.origin.y && y < band.origin.y + band.failure.h;
}

function retrySubpackageOnce(state) {
  if (!state || state.used) return false;
  const line = firstSubpackageLine();
  if (!line) return false;
  const match = /subpackage\s+(\S+)\s+(?:failed|not preloaded)/.exec(line);
  const name = match ? match[1] : "";
  const bag = globalThis.__LEXI_SUBPACKAGE__;
  if (Array.isArray(bag)) bag.splice(0, bag.length);
  state.used = true;
  const ensure = globalThis.__LEXI_ENSURE_PACKS__;
  if (name && typeof ensure === "function") {
    if (typeof ensure.expose === "function") ensure.expose([name]);
    else ensure([name]);
  }
  return true;
}

module.exports = { firstSubpackageLine, pointInStatusBand, retrySubpackageOnce };
