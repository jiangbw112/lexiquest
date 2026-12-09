/**
 * 横屏等待画面。逻辑画幅 844×390。
 * 背景、木牌、叶子在这一份里画完。「载入中」用主包字形小图，不读分包字体，也不读分包图片。
 * 只有叶子动：dy = 5·sin(2π·t/3 − i·120°)，单位是逻辑像素，正值向下。牌、字、背景不动。
 */

const DESIGN_W = 844;
const DESIGN_H = 390;
const PERIOD = 3;
const AMP = 5;
const INK = "#3B2A20";
const CREAM = "#FFF4DC";
const WOOD = "#9A6B47";
const WOOD_DARK = "#6B4630";
const GOLD = "#E9C46A";
const LEAF = "rgb(124, 179, 66)";
const LEAF_DARK = "rgb(83, 150, 70)";
const VEIN = "rgb(236, 232, 170)";
const LINE = "rgb(200, 175, 125)";
const BG_CENTER = [255, 246, 226];
const BG_EDGE = [236, 214, 178];
const GLYPH_SRC = "/assets/loading/glyph-zaizhong.png";
// 从关键帧 kf_00 裁出的「载入中」墨迹，含 1 逻辑像素奶油边。样张和这一帧不一致，所以不用样张。
const GLYPH = { x: 375, y: 210, w: 93, h: 32 };
const LEAF_X = [378, 422, 466];
const LEAF_TILT = [-32, 0, 32];
const LEAF_Y = 136;

let glyphImage = null;
let glyphState = "empty";

function leafDy(index, time) {
  return AMP * Math.sin((2 * Math.PI * time) / PERIOD - index * (2 * Math.PI / 3));
}

function phaseSeconds(frame) {
  if (frame && typeof frame.t === "number" && Number.isFinite(frame.t)) {
    const wrapped = frame.t % PERIOD;
    return wrapped < 0 ? wrapped + PERIOD : wrapped;
  }
  return (Date.now() % (PERIOD * 1000)) / 1000;
}

function fit(frame) {
  const w = frame && frame.w > 0 ? frame.w : DESIGN_W;
  const h = frame && frame.h > 0 ? frame.h : DESIGN_H;
  const s = Math.min(w / DESIGN_W, h / DESIGN_H);
  return {
    w,
    h,
    s,
    ox: (w - DESIGN_W * s) / 2,
    oy: (h - DESIGN_H * s) / 2,
  };
}

function gradientColor(radius) {
  const t = Math.pow(Math.min(1, Math.max(0, radius)), 1.4);
  const channels = [0, 1, 2].map((index) => Math.round(BG_CENTER[index] + (BG_EDGE[index] - BG_CENTER[index]) * t));
  return `rgb(${channels[0]}, ${channels[1]}, ${channels[2]})`;
}

function has(ctx, name) {
  return Boolean(ctx && typeof ctx[name] === "function");
}

function paintGradient(ctx, place) {
  if (!has(ctx, "createRadialGradient") || !has(ctx, "translate") || !has(ctx, "scale") || !has(ctx, "save")) return;
  const cx = place.ox + 422 * place.s;
  const cy = place.oy + 195 * place.s;
  const rx = 520 * place.s;
  const ry = 300 * place.s;
  if (!(rx > 0) || !(ry > 0)) return;
  ctx.save();
  try {
    ctx.translate(cx, cy);
    ctx.scale(rx, ry);
    const gradient = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    const steps = 16;
    for (let step = 0; step <= steps; step += 1) {
      gradient.addColorStop(step / steps, gradientColor(step / steps));
    }
    ctx.fillStyle = gradient;
    ctx.fillRect(-cx / rx, -cy / ry, place.w / rx, place.h / ry);
  } finally {
    ctx.restore();
  }
}

function traceRound(ctx, x, y, w, h, radius) {
  const r = Math.max(0, Math.min(radius, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.arcTo(x + w, y, x + w, y + r, r);
  ctx.lineTo(x + w, y + h - r);
  ctx.arcTo(x + w, y + h, x + w - r, y + h, r);
  ctx.lineTo(x + r, y + h);
  ctx.arcTo(x, y + h, x, y + h - r, r);
  ctx.lineTo(x, y + r);
  ctx.arcTo(x, y, x + r, y, r);
  ctx.closePath();
}

function fillRound(ctx, x, y, w, h, radius, fill, stroke, width) {
  if (!has(ctx, "beginPath") || !has(ctx, "arcTo") || !has(ctx, "fill")) return;
  traceRound(ctx, x, y, w, h, radius);
  ctx.fillStyle = fill;
  ctx.fill();
  if (!stroke || !has(ctx, "stroke")) return;
  ctx.strokeStyle = stroke;
  ctx.lineWidth = width;
  ctx.stroke();
}

function paintPlaque(ctx) {
  if (!has(ctx, "beginPath")) return;
  const x = 292;
  const y = 178;
  const w = 260;
  const h = 96;
  const lip = 5;
  const radius = 22;
  if (has(ctx, "stroke")) ctx.lineJoin = "round";
  fillRound(ctx, x, y + lip, w, h, radius, WOOD_DARK, INK, 2.5);
  fillRound(ctx, x, y, w, h, radius, WOOD, INK, 2.5);
  const inset = 9;
  const paperRadius = radius - inset + 2;
  fillRound(ctx, x + inset, y + inset, w - inset * 2, h - inset * 2, paperRadius, CREAM, INK, 1.5);
  const line = 4;
  fillRound(ctx, x + inset + line, y + inset + line, w - (inset + line) * 2, h - (inset + line) * 2, paperRadius - line + 1, CREAM, LINE, 1.25);
  if (!has(ctx, "arc")) return;
  const rivetY = y + inset + (h - inset * 2) / 2;
  for (const rivetX of [x + inset + 13, x + w - inset - 13]) {
    ctx.beginPath();
    ctx.arc(rivetX, rivetY, 3.5, 0, Math.PI * 2);
    ctx.fillStyle = GOLD;
    ctx.fill();
    if (!has(ctx, "stroke")) continue;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.25;
    ctx.stroke();
  }
}

function paintLeaf(ctx) {
  if (!has(ctx, "bezierCurveTo") || !has(ctx, "fill")) return;
  const length = 40;
  const width = 21;
  const tipY = -length / 2;
  const baseY = length / 2;
  ctx.beginPath();
  ctx.moveTo(0, baseY);
  ctx.bezierCurveTo(width * 0.62, length * 0.3, width * 0.58, -length * 0.22, 0, tipY);
  ctx.bezierCurveTo(-width * 0.58, -length * 0.22, -width * 0.62, length * 0.3, 0, baseY);
  ctx.closePath();
  ctx.fillStyle = LEAF;
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(0, baseY);
  ctx.bezierCurveTo(width * 0.62, length * 0.3, width * 0.58, -length * 0.22, 0, tipY);
  ctx.lineTo(0, baseY);
  ctx.closePath();
  ctx.fillStyle = LEAF_DARK;
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(0, tipY);
  ctx.bezierCurveTo(-width * 0.58, -length * 0.22, -width * 0.62, length * 0.3, 0, baseY);
  ctx.closePath();
  ctx.fillStyle = LEAF;
  ctx.fill();
  if (!has(ctx, "stroke")) return;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.strokeStyle = VEIN;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(0, baseY - 1);
  ctx.lineTo(0, tipY + 2);
  ctx.stroke();
  ctx.lineWidth = 0.9;
  const veins = [[0.15, 1], [0.15, -1], [-0.15, 1], [-0.15, -1]];
  for (const pair of veins) {
    const along = pair[0] * length;
    const side = pair[1];
    ctx.beginPath();
    ctx.moveTo(0, along + length * 0.1);
    ctx.lineTo(side * width * 0.34, along - length * 0.06);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(0, baseY);
  ctx.bezierCurveTo(width * 0.62, length * 0.3, width * 0.58, -length * 0.22, 0, tipY);
  ctx.bezierCurveTo(-width * 0.58, -length * 0.22, -width * 0.62, length * 0.3, 0, baseY);
  ctx.closePath();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(0, baseY - 0.5);
  ctx.lineTo(0, baseY + 4);
  ctx.stroke();
}

function paintLeaves(ctx, time) {
  if (!has(ctx, "save") || !has(ctx, "translate") || !has(ctx, "rotate")) return;
  for (let index = 0; index < LEAF_X.length; index += 1) {
    ctx.save();
    try {
      ctx.translate(LEAF_X[index], LEAF_Y + leafDy(index, time));
      const tilt = LEAF_TILT[index];
      if (tilt) ctx.rotate((tilt * Math.PI) / 180);
      paintLeaf(ctx);
    } finally {
      ctx.restore();
    }
  }
}

function preloadGlyph(canvas, src) {
  if (glyphState === "ready" || glyphState === "loading" || glyphState === "failed") return;
  if (!canvas || typeof canvas.createImage !== "function") return;
  let image = null;
  try {
    image = canvas.createImage();
  } catch (err) {
    glyphState = "failed";
    return;
  }
  if (!image) {
    glyphState = "failed";
    return;
  }
  glyphState = "loading";
  image.onload = () => {
    glyphImage = image;
    glyphState = "ready";
  };
  image.onerror = () => {
    glyphState = "failed";
  };
  try {
    image.src = src || GLYPH_SRC;
  } catch (err) {
    glyphState = "failed";
  }
}

function paintGlyphFallback(ctx) {
  if (!has(ctx, "fillText")) return;
  ctx.fillStyle = INK;
  ctx.font = "34px sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("载入中", 422, 226);
}

function paintGlyph(ctx, options) {
  const passed = options && options.glyph;
  if (passed && has(ctx, "drawImage")) {
    ctx.drawImage(passed, GLYPH.x, GLYPH.y, GLYPH.w, GLYPH.h);
    return;
  }
  if (options && options.canvas) preloadGlyph(options.canvas, options.glyphSrc);
  if (glyphState === "ready" && glyphImage && has(ctx, "drawImage")) {
    ctx.drawImage(glyphImage, GLYPH.x, GLYPH.y, GLYPH.w, GLYPH.h);
    return;
  }
  if (glyphState === "failed") paintGlyphFallback(ctx);
}

function paint(ctx, frame, options) {
  const place = fit(frame);
  if (!has(ctx, "fillRect")) return place;
  const time = phaseSeconds(frame);
  const restore = has(ctx, "save") && has(ctx, "restore");
  if (restore) ctx.save();
  try {
    ctx.fillStyle = "#ecd6b2";
    ctx.fillRect(0, 0, place.w, place.h);
    paintGradient(ctx, place);
    if (has(ctx, "translate") && has(ctx, "scale")) {
      ctx.translate(place.ox, place.oy);
      ctx.scale(place.s, place.s);
      paintPlaque(ctx);
      paintGlyph(ctx, options || {});
      paintLeaves(ctx, time);
    }
  } catch (err) {
    // 缺方法的检查用画布只需要暖色底，不能把整帧画崩。
  } finally {
    if (restore) ctx.restore();
  }
  return place;
}

function textMark(frame) {
  const place = fit(frame);
  return {
    text: "载入中",
    x: place.ox + GLYPH.x * place.s,
    y: place.oy + GLYPH.y * place.s,
  };
}

const api = {
  paint,
  textMark,
  leafDy,
  preloadGlyph,
  // 占位页要用：它不知道字形图有没有到，所以需要知道当前状态，好在没到时补一次文字。
  // 只读，不改任何画法。
  glyphState: () => glyphState,
  paintGlyphFallback,
  DESIGN_W,
  DESIGN_H,
  PERIOD,
  GLYPH,
  GLYPH_SRC,
};

if (typeof module !== "undefined" && module.exports) module.exports = api;
else if (typeof globalThis !== "undefined") globalThis.LexiLoadingScreen = api;
