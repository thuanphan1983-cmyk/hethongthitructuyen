import { mathjax } from 'mathjax-full/js/mathjax.js';
import { TeX } from 'mathjax-full/js/input/tex.js';
import { SVG } from 'mathjax-full/js/output/svg.js';
import { liteAdaptor } from 'mathjax-full/js/adaptors/liteAdaptor.js';
import { RegisterHTMLHandler } from 'mathjax-full/js/handlers/html.js';
import { AllPackages } from 'mathjax-full/js/input/tex/AllPackages.js';
import { normalizeLatexForMathType } from './latexToOmml';

export interface RenderedWmfEquation {
  wmfBuffer: Buffer;
  widthPt: number;
  heightPt: number;
  dxaOrig: number;
  dyaOrig: number;
  baselinePosHalfPts: number;
}

type Mat2D = [number, number, number, number, number, number];
type Point2D = [number, number];

let cachedMjState: {
  adaptor: ReturnType<typeof liteAdaptor>;
  doc: ReturnType<typeof mathjax.document>;
} | null = null;

function getMathJaxInstance() {
  if (cachedMjState) return cachedMjState;
  const adaptor = liteAdaptor();
  RegisterHTMLHandler(adaptor);
  const tex = new TeX({ packages: AllPackages });
  const svgOut = new SVG({ fontCache: 'none' });
  const doc = mathjax.document('', { InputJax: tex, OutputJax: svgOut });
  cachedMjState = { adaptor, doc };
  return cachedMjState;
}

function mulMat(m1: Mat2D, m2: Mat2D): Mat2D {
  return [
    m1[0] * m2[0] + m1[2] * m2[1],
    m1[1] * m2[0] + m1[3] * m2[1],
    m1[0] * m2[2] + m1[2] * m2[3],
    m1[1] * m2[2] + m1[3] * m2[3],
    m1[0] * m2[4] + m1[2] * m2[5] + m1[4],
    m1[1] * m2[4] + m1[3] * m2[5] + m1[5],
  ];
}

function applyMat(m: Mat2D, x: number, y: number): Point2D {
  return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
}

function parseSvgTransform(attr: string): Mat2D {
  let m: Mat2D = [1, 0, 0, 1, 0, 0];
  if (!attr) return m;
  const re = /(translate|scale|matrix|rotate)\s*\(([^)]+)\)/gi;
  let match: RegExpExecArray | null;
  while ((match = re.exec(attr)) !== null) {
    const fn = match[1].toLowerCase();
    const nums = match[2]
      .trim()
      .split(/[\s,]+/)
      .filter(Boolean)
      .map(Number);
    let step: Mat2D = [1, 0, 0, 1, 0, 0];
    if (fn === 'translate') {
      step = [1, 0, 0, 1, nums[0] || 0, nums[1] || 0];
    } else if (fn === 'scale') {
      const sx = nums[0] ?? 1;
      const sy = nums.length > 1 ? nums[1] : sx;
      step = [sx, 0, 0, sy, 0, 0];
    } else if (fn === 'matrix' && nums.length >= 6) {
      step = [nums[0], nums[1], nums[2], nums[3], nums[4], nums[5]];
    } else if (fn === 'rotate' && nums.length >= 1) {
      const rad = (nums[0] * Math.PI) / 180;
      const c = Math.cos(rad);
      const s = Math.sin(rad);
      step = [c, s, -s, c, 0, 0];
    }
    m = mulMat(m, step);
  }
  return m;
}

function flattenSvgPathToSubpaths(d: string, mat: Mat2D): Point2D[][] {
  const tokens =
    d.match(/[a-zA-Z]|[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/g) || [];
  const subpaths: Point2D[][] = [];
  let current: Point2D[] = [];
  let idx = 0;
  let cmd = '';
  let cx = 0;
  let cy = 0;
  let sx = 0;
  let sy = 0;
  let prevCtrlX = 0;
  let prevCtrlY = 0;
  let prevCmd = '';

  const isNum = (tok: string | undefined) => tok !== undefined && !/^[a-zA-Z]$/.test(tok);
  const nextNum = () => Number(tokens[idx++] || 0);
  const pushPt = (x: number, y: number) => {
    const [tx, ty] = applyMat(mat, x, y);
    if (
      current.length === 0 ||
      Math.abs(current[current.length - 1][0] - tx) > 0.05 ||
      Math.abs(current[current.length - 1][1] - ty) > 0.05
    ) {
      current.push([tx, ty]);
    }
  };
  const closeCurrent = () => {
    if (current.length >= 3) {
      subpaths.push(current);
    }
    current = [];
  };

  while (idx < tokens.length) {
    if (/^[a-zA-Z]$/.test(tokens[idx])) {
      cmd = tokens[idx++];
      if (cmd === 'Z' || cmd === 'z') {
        cx = sx;
        cy = sy;
        closeCurrent();
        prevCmd = cmd;
        continue;
      }
    }
    const rel = cmd === cmd.toLowerCase();
    const C = cmd.toUpperCase();

    if (C === 'M') {
      if (current.length > 0) closeCurrent();
      const x = (rel ? cx : 0) + nextNum();
      const y = (rel ? cy : 0) + nextNum();
      cx = x;
      cy = y;
      sx = x;
      sy = y;
      pushPt(cx, cy);
      cmd = rel ? 'l' : 'L';
      prevCmd = rel ? 'm' : 'M';
    } else if (C === 'L') {
      if (!isNum(tokens[idx])) break;
      cx = (rel ? cx : 0) + nextNum();
      cy = (rel ? cy : 0) + nextNum();
      pushPt(cx, cy);
      prevCmd = cmd;
    } else if (C === 'H') {
      if (!isNum(tokens[idx])) break;
      cx = (rel ? cx : 0) + nextNum();
      pushPt(cx, cy);
      prevCmd = cmd;
    } else if (C === 'V') {
      if (!isNum(tokens[idx])) break;
      cy = (rel ? cy : 0) + nextNum();
      pushPt(cx, cy);
      prevCmd = cmd;
    } else if (C === 'Q' || C === 'T') {
      if (!isNum(tokens[idx])) break;
      let qx: number;
      let qy: number;
      if (C === 'Q') {
        qx = (rel ? cx : 0) + nextNum();
        qy = (rel ? cy : 0) + nextNum();
      } else if (prevCmd.toUpperCase() === 'Q' || prevCmd.toUpperCase() === 'T') {
        qx = 2 * cx - prevCtrlX;
        qy = 2 * cy - prevCtrlY;
      } else {
        qx = cx;
        qy = cy;
      }
      const x2 = (rel ? cx : 0) + nextNum();
      const y2 = (rel ? cy : 0) + nextNum();
      const steps = 6;
      for (let s = 1; s <= steps; s += 1) {
        const t = s / steps;
        const mt = 1 - t;
        pushPt(
          mt * mt * cx + 2 * mt * t * qx + t * t * x2,
          mt * mt * cy + 2 * mt * t * qy + t * t * y2
        );
      }
      prevCtrlX = qx;
      prevCtrlY = qy;
      cx = x2;
      cy = y2;
      prevCmd = cmd;
    } else if (C === 'C' || C === 'S') {
      if (!isNum(tokens[idx])) break;
      let x1: number;
      let y1: number;
      if (C === 'C') {
        x1 = (rel ? cx : 0) + nextNum();
        y1 = (rel ? cy : 0) + nextNum();
      } else if (prevCmd.toUpperCase() === 'C' || prevCmd.toUpperCase() === 'S') {
        x1 = 2 * cx - prevCtrlX;
        y1 = 2 * cy - prevCtrlY;
      } else {
        x1 = cx;
        y1 = cy;
      }
      const x2 = (rel ? cx : 0) + nextNum();
      const y2 = (rel ? cy : 0) + nextNum();
      const x3 = (rel ? cx : 0) + nextNum();
      const y3 = (rel ? cy : 0) + nextNum();
      const steps = 8;
      for (let s = 1; s <= steps; s += 1) {
        const t = s / steps;
        const mt = 1 - t;
        pushPt(
          mt * mt * mt * cx + 3 * mt * mt * t * x1 + 3 * mt * t * t * x2 + t * t * t * x3,
          mt * mt * mt * cy + 3 * mt * mt * t * y1 + 3 * mt * t * t * y2 + t * t * t * y3
        );
      }
      prevCtrlX = x2;
      prevCtrlY = y2;
      cx = x3;
      cy = y3;
      prevCmd = cmd;
    } else {
      idx += 1;
    }
  }
  if (current.length >= 3) closeCurrent();
  return subpaths;
}

function collectSvgFilledShapes(
  adaptor: ReturnType<typeof liteAdaptor>,
  svgEl: unknown
): Point2D[][][] {
  const shapes: Point2D[][][] = [];
  const walk = (node: unknown, mat: Mat2D) => {
    const kind = adaptor.kind(node as never);
    if (!kind || kind === '#text' || kind === '#comment') return;
    const attrs = adaptor.allAttributes(node as never);
    const attrMap: Record<string, string> = {};
    for (const a of attrs) {
      attrMap[a.name] = a.value;
    }
    const nextMat = attrMap.transform ? mulMat(mat, parseSvgTransform(attrMap.transform)) : mat;

    if (kind === 'path' && attrMap.d) {
      const subpaths = flattenSvgPathToSubpaths(attrMap.d, nextMat);
      if (subpaths.length > 0) shapes.push(subpaths);
    } else if (kind === 'rect') {
      const x = Number(attrMap.x || 0);
      const y = Number(attrMap.y || 0);
      const w = Number(attrMap.width || 0);
      const h = Number(attrMap.height || 0);
      if (w > 0 && h > 0) {
        shapes.push([
          [
            applyMat(nextMat, x, y),
            applyMat(nextMat, x + w, y),
            applyMat(nextMat, x + w, y + h),
            applyMat(nextMat, x, y + h),
          ],
        ]);
      }
    }

    for (const ch of adaptor.childNodes(node as never)) {
      walk(ch, nextMat);
    }
  };
  walk(svgEl, [1, 0, 0, 1, 0, 0]);
  return shapes;
}

function buildPlaceableWmfBuffer(
  vb: { x: number; y: number; w: number; h: number },
  shapes: Point2D[][][],
  widthTwips: number
): Buffer {
  const safeW = Math.max(1, vb.w);
  const safeH = Math.max(1, vb.h);
  const scale = Math.min(28000 / safeW, 28000 / safeH);
  const toIntX = (x: number) =>
    Math.max(-32000, Math.min(32000, Math.round((x - vb.x) * scale)));
  const toIntY = (y: number) =>
    Math.max(-32000, Math.min(32000, Math.round((y - vb.y) * scale)));
  const extX = Math.max(10, Math.round(safeW * scale));
  const extY = Math.max(10, Math.round(safeH * scale));

  const records: Buffer[] = [];
  const pushRec = (fn: number, words: number[]) => {
    const sizeWords = 3 + words.length;
    const b = Buffer.alloc(sizeWords * 2);
    b.writeUInt32LE(sizeWords, 0);
    b.writeUInt16LE(fn, 4);
    for (let i = 0; i < words.length; i += 1) {
      b.writeInt16LE(words[i], 6 + i * 2);
    }
    records.push(b);
  };

  pushRec(0x0103, [8]); // META_SETMAPMODE (ANISOTROPIC)
  pushRec(0x020b, [0, 0]); // META_SETWINDOWORG
  pushRec(0x020c, [extY, extX]); // META_SETWINDOWEXT (Y, X)
  pushRec(0x0106, [2]); // META_SETPOLYFILLMODE (WINDING)
  pushRec(0x02fa, [5, 0, 0, 0, 0]); // NULL_PEN (obj 0)
  pushRec(0x012d, [0]); // SELECTOBJECT(0)
  pushRec(0x02fc, [0, 0, 0, 0]); // SOLID BLACK BRUSH (obj 1)
  pushRec(0x012d, [1]); // SELECTOBJECT(1)

  for (const subpaths of shapes) {
    const polyPts = subpaths.map((sp) => sp.map(([x, y]) => [toIntX(x), toIntY(y)]));
    if (polyPts.length === 1) {
      const pts = polyPts[0];
      const words = [pts.length];
      for (const [x, y] of pts) words.push(x, y);
      if (words.length < 30000) pushRec(0x0324, words); // META_POLYGON
    } else if (polyPts.length > 1) {
      const words = [polyPts.length];
      for (const pts of polyPts) words.push(pts.length);
      for (const pts of polyPts) {
        for (const [x, y] of pts) words.push(x, y);
      }
      if (words.length < 30000) pushRec(0x0538, words); // META_POLYPOLYGON
    }
  }

  pushRec(0x0000, []); // META_EOF

  const recBuf = Buffer.concat(records);
  const wmfHeader = Buffer.alloc(18);
  wmfHeader.writeUInt16LE(1, 0);
  wmfHeader.writeUInt16LE(9, 2);
  wmfHeader.writeUInt16LE(0x0300, 4);
  wmfHeader.writeUInt32LE((18 + recBuf.length) / 2, 6);
  wmfHeader.writeUInt16LE(2, 10);
  const maxRecWords = records.reduce((m, r) => Math.max(m, r.length / 2), 9);
  wmfHeader.writeUInt32LE(maxRecWords, 12);
  wmfHeader.writeUInt16LE(0, 16);

  const aldus = Buffer.alloc(22);
  aldus.writeUInt32LE(0x9ac6cdd7, 0);
  aldus.writeUInt16LE(0, 4);
  aldus.writeInt16LE(0, 6);
  aldus.writeInt16LE(0, 8);
  aldus.writeInt16LE(extX, 10);
  aldus.writeInt16LE(extY, 12);
  const widthInches = Math.max(0.05, widthTwips / 1440);
  aldus.writeUInt16LE(Math.max(72, Math.min(65000, Math.round(extX / widthInches))), 14);
  aldus.writeUInt32LE(0, 16);
  let checksum = 0;
  for (let i = 0; i < 20; i += 2) {
    checksum ^= aldus.readUInt16LE(i);
  }
  aldus.writeUInt16LE(checksum, 20);

  return Buffer.concat([aldus, wmfHeader, recBuf]);
}

/**
 * Kết xuất công thức LaTeX sang ảnh vector Windows Metafile (.wmf) kèm kích thước pt
 * và độ lệch đường cơ sở (baseline) chuẩn xác cho thẻ `<w:object>` của MathType trong Word.
 */
export function renderLatexToWmfEquation(
  rawLatex: string,
  options?: { displayMode?: boolean; fontSizePt?: number }
): RenderedWmfEquation {
  const fontSizePt = Math.max(8, Math.min(20, options?.fontSizePt ?? 12));
  const ptPerEx = 5.2 * (fontSizePt / 12);
  const texInput = normalizeLatexForMathType(rawLatex) || '\\;';

  const { adaptor, doc } = getMathJaxInstance();
  const container = doc.convert(texInput, { display: Boolean(options?.displayMode) });
  const containerHtml = adaptor.innerHTML(container);
  const svgEl = adaptor.firstChild(container);

  const vbMatch = containerHtml.match(/\bviewBox="([^"]+)"/i);
  const vbNums = vbMatch ? vbMatch[1].trim().split(/[\s,]+/).map(Number) : [0, -700, 1000, 1000];
  const vb = {
    x: Number.isFinite(vbNums[0]) ? vbNums[0] : 0,
    y: Number.isFinite(vbNums[1]) ? vbNums[1] : -700,
    w: Number.isFinite(vbNums[2]) && vbNums[2] > 0 ? vbNums[2] : 1000,
    h: Number.isFinite(vbNums[3]) && vbNums[3] > 0 ? vbNums[3] : 1000,
  };

  const wMatch = containerHtml.match(/\bwidth="([\d.]+)ex"/i);
  const hMatch = containerHtml.match(/\bheight="([\d.]+)ex"/i);
  const valignMatch = containerHtml.match(/vertical-align:\s*([+-]?[\d.]+)ex/i);

  let widthPt = Math.max(4, (wMatch ? Number(wMatch[1]) : 2) * ptPerEx);
  let heightPt = Math.max(6, (hMatch ? Number(hMatch[1]) : 2) * ptPerEx);
  const valignEx = valignMatch ? Number(valignMatch[1]) : 0;
  let baselinePosHalfPts = Math.round(valignEx * ptPerEx * 2);

  // Giới hạn chiều rộng tối đa khớp vùng in A4 (~450pt) để công thức quá dài không bị tràn lề
  const maxWidthPt = 450;
  if (widthPt > maxWidthPt) {
    const shrink = maxWidthPt / widthPt;
    widthPt = maxWidthPt;
    heightPt = Math.max(6, heightPt * shrink);
    baselinePosHalfPts = Math.round(baselinePosHalfPts * shrink);
  }

  widthPt = Math.round(widthPt * 100) / 100;
  heightPt = Math.round(heightPt * 100) / 100;
  const dxaOrig = Math.max(40, Math.round(widthPt * 20));
  const dyaOrig = Math.max(40, Math.round(heightPt * 20));

  const shapes = collectSvgFilledShapes(adaptor, svgEl);
  const wmfBuffer = buildPlaceableWmfBuffer(vb, shapes, dxaOrig);

  return {
    wmfBuffer,
    widthPt,
    heightPt,
    dxaOrig,
    dyaOrig,
    baselinePosHalfPts,
  };
}
