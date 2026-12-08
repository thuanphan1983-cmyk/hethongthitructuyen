/**
 * Tiện ích làm sạch các cụm điểm ảnh chữ thừa ở dải lề ngoài (Edge Text / Artifact Cleanup)
 * khi cắt ảnh hình minh họa từ đề thi PDF/Ảnh (chữ Wrap Text sát mép trái,
 * dòng chữ câu trên/dưới lọt vào mép trên/mép dưới hoặc nét chữ bị cắt cụt ở biên).
 */

interface ConnectedComponent {
  id: number;
  pixels: number[];
  pixelCount: number;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  isMain: boolean;
}

export interface CleanupStats {
  totalComponents: number;
  removedComponents: number;
  removedPixels: number;
  trimmedBox: { sx: number; sy: number; sw: number; sh: number };
}

function isInkPixel(
  r: number,
  g: number,
  b: number,
  a: number
): boolean {
  if (a <= 20) return false;
  const luma = (77 * r + 150 * g + 29 * b) >> 8;
  const maxC = Math.max(r, g, b);
  const minC = Math.min(r, g, b);
  const satDelta = maxC - minC;
  return luma < 240 || satDelta > 16;
}

export interface RefinedBboxResult {
  bbox: [number, number, number, number];
  pixelBox: { sx: number; sy: number; sw: number; sh: number };
}

export interface FigureTextLineBarrier {
  text: string;
  bbox: [number, number, number, number]; // [ymin, xmin, ymax, xmax] thang 0..1000
  isProseBoundary?: boolean;
  isStrictQuestionOrOption?: boolean;
}

export function hasBarrierBetweenNormBoxes(
  a: [number, number, number, number],
  b: [number, number, number, number],
  barriers: FigureTextLineBarrier[] = []
): boolean {
  if (!barriers || barriers.length === 0) return false;
  const minY = Math.min(a[0], b[0]);
  const maxY = Math.max(a[2], b[2]);
  const minX = Math.min(a[1], b[1]);
  const maxX = Math.max(a[3], b[3]);
  const verticalGapTop = Math.min(a[2], b[2]);
  const verticalGapBot = Math.max(a[0], b[0]);
  const horizGapLeft = Math.min(a[3], b[3]);
  const horizGapRight = Math.max(a[1], b[1]);

  for (const bar of barriers) {
    if (!bar?.isProseBoundary && !bar?.isStrictQuestionOrOption) continue;
    const [by0, bx0, by1, bx1] = bar.bbox;
    if (verticalGapBot > verticalGapTop + 2) {
      const bCy = (by0 + by1) / 2;
      const xOv = Math.min(maxX, bx1) - Math.max(minX, bx0);
      if (
        bCy >= verticalGapTop - 2 &&
        bCy <= verticalGapBot + 2 &&
        (bar.isStrictQuestionOrOption ? xOv >= 4 : xOv >= 14)
      ) {
        return true;
      }
    }
    if (horizGapRight > horizGapLeft + 2) {
      const bCx = (bx0 + bx1) / 2;
      const yOv = Math.min(maxY, by1) - Math.max(minY, by0);
      if (
        bCx >= horizGapLeft - 2 &&
        bCx <= horizGapRight + 2 &&
        (bar.isStrictQuestionOrOption ? yOv >= 4 : yOv >= 8)
      ) {
        return true;
      }
    }
  }
  return false;
}

export function doesBoxContainStrictBarrier(
  box: [number, number, number, number],
  barriers: FigureTextLineBarrier[] = []
): boolean {
  if (!barriers || barriers.length === 0) return false;
  for (const bar of barriers) {
    if (!bar?.isStrictQuestionOrOption) continue;
    const [by0, bx0, by1, bx1] = bar.bbox;
    const bCy = (by0 + by1) / 2;
    const bCx = (bx0 + bx1) / 2;
    if (bCy >= box[0] - 2 && bCy <= box[2] + 2 && bCx >= box[1] - 2 && bCx <= box[3] + 2) {
      return true;
    }
  }
  return false;
}

export interface FigureCorridorContext {
  stemBottomY?: number | null;
  nextBarrierTopY?: number | null;
  territoryTopY?: number | null;
  territoryBottomY?: number | null;
  colXmin?: number | null;
  colXmax?: number | null;
}

export interface EdgeCleanupOptions {
  hasTextLayer?: boolean;
  explicitEraseMasks?: Array<{ sx: number; sy: number; ex: number; ey: number }>;
  topPx?: number;
  rightPx?: number;
  bottomPx?: number;
  leftPx?: number;
}

/**
 * Hiệu chỉnh thông minh tọa độ khung bao [ymin, xmin, ymax, xmax] (thang 0..1000) trực tiếp trên pixel gốc:
 * - Cắt bỏ các dòng đề/đáp án/câu khác nếu AI khoanh hơi lẹm vào biên trên/dưới/trái/phải (dựa trên ranh giới chữ PDF + cụm chữ pixel).
 * - Kẹp ranh giới cứng theo textBarriers (ranh giới câu hỏi PDF), hành lang cột & peerBboxes (các hình khác cùng trang).
 * - Dùng flood-fill vùng lân cận để cứu trọn vẹn nét vẽ, mũi tên, nhãn đỉnh (S, A, B, C...), nhãn trục (x, y, O), chú giải biểu đồ, ±∞ sát viền.
 * - Tự động chừa vùng đệm trắng (padding) cân đối để không bao giờ mất nét biên.
 */
export function refineFigureBboxOnRgba(
  data: Uint8ClampedArray,
  pageW: number,
  pageH: number,
  rawBbox: [number, number, number, number],
  peerBboxes: Array<[number, number, number, number]> = [],
  textBarriers: FigureTextLineBarrier[] = [],
  corridorContext?: FigureCorridorContext
): RefinedBboxResult {
  let [ymin, xmin, ymax, xmax] = rawBbox;
  if (ymin > ymax) [ymin, ymax] = [ymax, ymin];
  if (xmin > xmax) [xmin, xmax] = [xmax, xmin];
  ymin = Math.max(0, Math.min(1000, ymin));
  xmin = Math.max(0, Math.min(1000, xmin));
  ymax = Math.max(0, Math.min(1000, ymax));
  xmax = Math.max(0, Math.min(1000, xmax));

  const clampDefault = (): RefinedBboxResult => {
    const sx = Math.max(0, Math.floor((xmin / 1000) * pageW));
    const sy = Math.max(0, Math.floor((ymin / 1000) * pageH));
    const ex = Math.min(pageW, Math.ceil((xmax / 1000) * pageW));
    const ey = Math.min(pageH, Math.ceil((ymax / 1000) * pageH));
    return {
      bbox: [Math.round(ymin), Math.round(xmin), Math.round(ymax), Math.round(xmax)],
      pixelBox: { sx, sy, sw: Math.max(12, ex - sx), sh: Math.max(12, ey - sy) },
    };
  };

  if (pageW < 40 || pageH < 40 || data.length < pageW * pageH * 4) {
    return clampDefault();
  }

  // Giới hạn cứng (hành lang giữa các dòng văn bản, cột câu hỏi & các hình khác cùng trang)
  let limitYmin = corridorContext?.territoryTopY != null ? Math.max(0, corridorContext.territoryTopY) : 0;
  let limitYmax = corridorContext?.territoryBottomY != null ? Math.min(1000, corridorContext.territoryBottomY) : 1000;
  let limitXmin = corridorContext?.colXmin != null ? Math.max(0, corridorContext.colXmin) : 0;
  let limitXmax = corridorContext?.colXmax != null ? Math.min(1000, corridorContext.colXmax) : 1000;
  if (limitYmin > ymin && ymin > 0) limitYmin = Math.max(0, ymin - 12);
  if (limitYmax < ymax && ymax < 1000) limitYmax = Math.min(1000, ymax + 12);
  if (limitXmin > xmin && xmin > 0) limitXmin = Math.max(0, xmin - 12);
  if (limitXmax < xmax && xmax < 1000) limitXmax = Math.min(1000, xmax + 12);

  // Pha 1a: Nếu AI khoanh hơi lẹm vào (hoặc cắt ngang qua) dòng chữ "Câu k:", đáp án A/B/C/D hoặc đoạn văn câu lân cận ở mép hộp, gọt gọn biên trước
  const activeBarriers = (textBarriers || []).filter(
    (b) => b && Array.isArray(b.bbox) && b.bbox.length === 4 && (b.isStrictQuestionOrOption || b.isProseBoundary)
  );
  const normBarriers = activeBarriers.map((barrier) => {
    let [by0, bx0, by1, bx1] = barrier.bbox;
    if (by0 > by1) [by0, by1] = [by1, by0];
    if (bx0 > bx1) [bx0, bx1] = [bx1, bx0];
    return { barrier, by0, bx0, by1, bx1 };
  });

  // Gọt biên trên theo thứ tự từ trên xuống để loại bỏ cả các dòng đề liên tiếp bị lẹm (kể cả nhãn ngắn như "D.", "A.", "KQ:")
  const isStrictColResultOrQuestion = (barrier: FigureTextLineBarrier, bx0: number, bx1: number) => {
    if (!barrier.isStrictQuestionOrOption) return false;
    const bCx = (bx0 + bx1) / 2;
    const inCol = bCx >= limitXmin - 8 && bCx <= limitXmax + 8;
    return (
      inCol &&
      /^\[?\s*(?:KQ|K\s*\.\s*Q|Kết\s*quả|ĐS|Đ\s*\.\s*S|Đáp\s*số|Trả\s*lời|Câu|Bài)\b/i.test(
        (barrier.text || '').trim()
      )
    );
  };
  const isVerticalBarrierEligible = (
    barrier: FigureTextLineBarrier,
    bx0: number,
    bx1: number,
    xOverlap: number,
    curW: number
  ) =>
    barrier.isStrictQuestionOrOption
      ? xOverlap >= 4 || isStrictColResultOrQuestion(barrier, bx0, bx1)
      : xOverlap > 0 && (bx1 - bx0 >= 220 || xOverlap / Math.max(1, curW) >= 0.34);

  const trimmedTopBands: Array<[number, number]> = [];
  for (const { barrier, by0, bx0, by1, bx1 } of [...normBarriers].sort((a, b) => a.by1 - b.by1)) {
    const curH = ymax - ymin;
    const curW = xmax - xmin;
    const xOverlap = Math.min(xmax, bx1) - Math.max(xmin, bx0);
    const sameBandAsTrimmed = trimmedTopBands.some(
      ([ty0, ty1]) => by0 <= ty1 + 4 && by1 >= ty0 - 4 && xOverlap >= 4
    );
    const eligible =
      sameBandAsTrimmed || isVerticalBarrierEligible(barrier, bx0, bx1, xOverlap, curW);
    const minRemH = barrier.isStrictQuestionOrOption ? 22 : 40;
    if (
      eligible &&
      by1 > ymin - 4 &&
      by1 <= ymin + Math.min(220, curH * 0.5) &&
      by1 - by0 <= 60 &&
      ymax - (by1 + 4) >= minRemH
    ) {
      ymin = Math.max(ymin, by1 + 5);
      limitYmin = Math.max(limitYmin, Math.ceil(by1) + 4);
      trimmedTopBands.push([by0, by1]);
    }
  }

  // Gọt biên dưới theo thứ tự từ dưới lên (chỉ gọt theo dòng câu/phương án hoặc văn bản rộng, không gọt nhãn chú giải hẹp cạnh biểu đồ)
  const trimmedBottomBands: Array<[number, number]> = [];
  for (const { barrier, by0, bx0, by1, bx1 } of [...normBarriers].sort((a, b) => b.by0 - a.by0)) {
    const curH = ymax - ymin;
    const curW = xmax - xmin;
    const xOverlap = Math.min(xmax, bx1) - Math.max(xmin, bx0);
    const sameBandAsTrimmed = trimmedBottomBands.some(
      ([ty0, ty1]) => by0 <= ty1 + 4 && by1 >= ty0 - 4 && xOverlap >= 4
    );
    const eligible =
      sameBandAsTrimmed || isVerticalBarrierEligible(barrier, bx0, bx1, xOverlap, curW);
    const minRemH = barrier.isStrictQuestionOrOption ? 22 : 40;
    if (
      eligible &&
      by0 < ymax + 4 &&
      by0 >= ymax - Math.min(220, curH * 0.5) &&
      by1 - by0 <= 60 &&
      by0 - 4 - ymin >= minRemH
    ) {
      ymax = Math.min(ymax, by0 - 5);
      limitYmax = Math.min(limitYmax, Math.floor(by0) - 4);
      trimmedBottomBands.push([by0, by1]);
    }
  }

  // Gọt biên trái / phải (Wrap Text hoặc cột bên cạnh) và khóa chặt ranh giới
  for (const { barrier, by0, bx0, by1, bx1 } of [...normBarriers].sort((a, b) => a.bx1 - b.bx1)) {
    const curH = ymax - ymin;
    const curW = xmax - xmin;
    const yOverlap = Math.min(ymax, by1) - Math.max(ymin, by0);
    const hasVertOverlap =
      yOverlap > 0 &&
      (barrier.isStrictQuestionOrOption ? yOverlap >= 5 : yOverlap / Math.max(1, curH) >= 0.14 || yOverlap >= 30);
    if (
      hasVertOverlap &&
      bx1 > xmin - 4 &&
      bx1 <= xmin + Math.min(180, curW * 0.42) &&
      by1 - by0 <= 55 &&
      xmax - (bx1 + 4) >= 48
    ) {
      xmin = Math.max(xmin, bx1 + 5);
      limitXmin = Math.max(limitXmin, Math.ceil(bx1) + 4);
    }
  }
  for (const { barrier, by0, bx0, by1, bx1 } of [...normBarriers].sort((a, b) => b.bx0 - a.bx0)) {
    const curH = ymax - ymin;
    const curW = xmax - xmin;
    const yOverlap = Math.min(ymax, by1) - Math.max(ymin, by0);
    const hasVertOverlap =
      yOverlap > 0 &&
      (barrier.isStrictQuestionOrOption ? yOverlap >= 5 : yOverlap / Math.max(1, curH) >= 0.14 || yOverlap >= 30);
    if (
      hasVertOverlap &&
      bx0 < xmax + 4 &&
      bx0 >= xmax - Math.min(180, curW * 0.42) &&
      by1 - by0 <= 55 &&
      bx0 - 4 - xmin >= 48
    ) {
      xmax = Math.min(xmax, bx0 - 5);
      limitXmax = Math.min(limitXmax, Math.floor(bx0) - 4);
    }
  }

  // Pha 1b: Giới hạn cứng theo các hình khác cùng trang và các dòng văn bản đề bài bên ngoài

  for (const peer of peerBboxes) {
    const [py0, px0, py1, px1] = peer;
    const xOverlap = Math.min(xmax, px1) - Math.max(xmin, px0);
    const yOverlap = Math.min(ymax, py1) - Math.max(ymin, py0);
    const minW = Math.max(1, Math.min(xmax - xmin, px1 - px0));
    const minH = Math.max(1, Math.min(ymax - ymin, py1 - py0));

    if (xOverlap / minW >= 0.2) {
      if (py1 <= ymin + 18) {
        limitYmin = Math.max(limitYmin, Math.min(ymin, Math.round((py1 + ymin) / 2) + 1));
      } else if (py0 >= ymax - 18) {
        limitYmax = Math.min(limitYmax, Math.max(ymax, Math.round((ymax + py0) / 2) - 1));
      }
    }
    if (yOverlap / minH >= 0.2) {
      if (px1 <= xmin + 18) {
        limitXmin = Math.max(limitXmin, Math.min(xmin, Math.round((px1 + xmin) / 2) + 1));
      } else if (px0 >= xmax - 18) {
        limitXmax = Math.min(limitXmax, Math.max(xmax, Math.round((xmax + px0) / 2) - 1));
      }
    }
  }

  for (const barrier of activeBarriers) {
    let [by0, bx0, by1, bx1] = barrier.bbox;
    if (by0 > by1) [by0, by1] = [by1, by0];
    if (bx0 > bx1) [bx0, bx1] = [bx1, bx0];
    const xOverlap = Math.min(xmax + 24, bx1) - Math.max(xmin - 24, bx0);
    const yOverlap = Math.min(ymax + 24, by1) - Math.max(ymin - 24, by0);
    const hasHorizOverlap =
      (xOverlap > 0 &&
        (barrier.isStrictQuestionOrOption
          ? xOverlap >= 4
          : bx1 - bx0 >= 220 || xOverlap / Math.max(1, xmax - xmin) >= 0.34)) ||
      isStrictColResultOrQuestion(barrier, bx0, bx1);
    const hasVertOverlap = yOverlap > 0 && (yOverlap / Math.max(1, ymax - ymin) >= 0.14 || yOverlap >= 30);

    if (hasHorizOverlap) {
      if (by1 <= ymin + 14) {
        limitYmin = Math.max(limitYmin, Math.min(ymin, Math.ceil(by1) + 4));
      } else if (by0 >= ymax - 14) {
        limitYmax = Math.min(limitYmax, Math.max(ymax, Math.floor(by0) - 4));
      }
    }
    if (hasVertOverlap) {
      if (bx1 <= xmin + 14) {
        limitXmin = Math.max(limitXmin, Math.min(xmin, Math.ceil(bx1) + 4));
      } else if (bx0 >= xmax - 14) {
        limitXmax = Math.min(limitXmax, Math.max(xmax, Math.floor(bx0) - 4));
      }
    }
  }

  // Pha 2: Quét vùng halo xung quanh hộp AI trong ranh giới an toàn [limitYmin..limitYmax, limitXmin..limitXmax]
  const halo = 104; // ~10.4% mỗi chiều để cứu trọn chú giải biểu đồ, mũi tên, nhãn đỉnh, ±∞ bị cắt hụt mà không vượt hành lang text
  const scanYmin = Math.max(limitYmin, ymin - halo);
  const scanXmin = Math.max(limitXmin, xmin - halo);
  const scanYmax = Math.min(limitYmax, ymax + halo);
  const scanXmax = Math.min(limitXmax, xmax + halo);

  const coreSx = Math.max(0, Math.floor((xmin / 1000) * pageW));
  const coreSy = Math.max(0, Math.floor((ymin / 1000) * pageH));
  const coreEx = Math.min(pageW - 1, Math.ceil((xmax / 1000) * pageW));
  const coreEy = Math.min(pageH - 1, Math.ceil((ymax / 1000) * pageH));

  const scanSx = Math.max(0, Math.floor((scanXmin / 1000) * pageW));
  const scanSy = Math.max(0, Math.floor((scanYmin / 1000) * pageH));
  const scanEx = Math.min(pageW - 1, Math.ceil((scanXmax / 1000) * pageW));
  const scanEy = Math.min(pageH - 1, Math.ceil((scanYmax / 1000) * pageH));

  const scanW = scanEx - scanSx + 1;
  const scanH = scanEy - scanSy + 1;
  if (scanW < 16 || scanH < 16) {
    return clampDefault();
  }

  const totalScanPx = scanW * scanH;
  const inkMask = new Uint8Array(totalScanPx);
  for (let ly = 0; ly < scanH; ly += 1) {
    const py = scanSy + ly;
    const pageRow = py * pageW;
    const scanRow = ly * scanW;
    for (let lx = 0; lx < scanW; lx += 1) {
      const px = scanSx + lx;
      const o = (pageRow + px) * 4;
      if (isInkPixel(data[o], data[o + 1], data[o + 2], data[o + 3])) {
        inkMask[scanRow + lx] = 1;
      }
    }
  }

  const labels = new Int32Array(totalScanPx);
  const queue = new Int32Array(totalScanPx);
  interface LocalComp {
    id: number;
    minX: number;
    maxX: number;
    minY: number;
    maxY: number;
    pixelCount: number;
    touchesCore: boolean;
  }
  const comps: LocalComp[] = [];
  const locCoreSx = Math.max(0, coreSx - scanSx);
  const locCoreSy = Math.max(0, coreSy - scanSy);
  const locCoreEx = Math.min(scanW - 1, coreEx - scanSx);
  const locCoreEy = Math.min(scanH - 1, coreEy - scanSy);

  for (let idx = 0; idx < totalScanPx; idx += 1) {
    if (!inkMask[idx] || labels[idx] !== 0) continue;
    const compId = comps.length + 1;
    let qHead = 0;
    let qTail = 0;
    queue[qTail++] = idx;
    labels[idx] = compId;

    let minX = scanW;
    let maxX = -1;
    let minY = scanH;
    let maxY = -1;
    let count = 0;
    let touchesCore = false;

    while (qHead < qTail) {
      const curr = queue[qHead++];
      count += 1;
      const cx = curr % scanW;
      const cy = (curr - cx) / scanW;
      if (cx < minX) minX = cx;
      if (cx > maxX) maxX = cx;
      if (cy < minY) minY = cy;
      if (cy > maxY) maxY = cy;
      if (cx >= locCoreSx && cx <= locCoreEx && cy >= locCoreSy && cy <= locCoreEy) {
        touchesCore = true;
      }

      for (let dy = -1; dy <= 1; dy += 1) {
        const ny = cy + dy;
        if (ny < 0 || ny >= scanH) continue;
        const rowOff = ny * scanW;
        for (let dx = -1; dx <= 1; dx += 1) {
          if (dx === 0 && dy === 0) continue;
          const nx = cx + dx;
          if (nx < 0 || nx >= scanW) continue;
          const nIdx = rowOff + nx;
          if (inkMask[nIdx] && labels[nIdx] === 0) {
            labels[nIdx] = compId;
            queue[qTail++] = nIdx;
          }
        }
      }
    }

    comps.push({ id: compId, minX, maxX, minY, maxY, pixelCount: count, touchesCore });
  }

  // Xác định khung mực cốt lõi bên trong vùng AI khoanh
  const scaleFactor = Math.max(1, Math.min(2.6, Math.max(scanW, scanH) / 420));
  const maxGlyphW = Math.min(scanW * 0.25, Math.round(36 * scaleFactor));
  const maxGlyphH = Math.min(scanH * 0.22, Math.round(28 * scaleFactor));

  // Phát hiện dải chữ câu khác ở ngoài vùng lõi (quan trọng cho PDF scan không có text layer)
  const coreTouchComps = comps.filter((c) => c.touchesCore);
  let coreInkMinX = locCoreEx;
  let coreInkMaxX = locCoreSx;
  let coreInkMinY = locCoreEy;
  let coreInkMaxY = locCoreSy;
  if (coreTouchComps.length > 0) {
    coreInkMinX = scanW;
    coreInkMaxX = -1;
    coreInkMinY = scanH;
    coreInkMaxY = -1;
    for (const c of coreTouchComps) {
      if (c.minX < coreInkMinX) coreInkMinX = c.minX;
      if (c.maxX > coreInkMaxX) coreInkMaxX = c.maxX;
      if (c.minY < coreInkMinY) coreInkMinY = c.minY;
      if (c.maxY > coreInkMaxY) coreInkMaxY = c.maxY;
    }
  }

  // Gom các glyph rời nằm ngoài vùng đồ họa chính theo hàng ngang để loại bỏ dòng chữ đề bài câu khác
  // - Trên PDF có lớp text chuẩn (`normBarriers.length > 0`), chỉ xét các hàng nằm ngoài vùng lõi nhằm bảo toàn tuyệt đối tiêu đề/nhãn trục bên trong hình.
  // - Trên ảnh chụp/scan (`normBarriers.length === 0`), kiểm tra thêm dải chữ nằm cách biệt rõ rệt phía trên/dưới khối đồ họa chính kể cả khi lọt vào mép hộp AI.
  const bigGraphics = comps.filter((c) => {
    const bw = c.maxX - c.minX + 1;
    const bh = c.maxY - c.minY + 1;
    return (
      bw >= scanW * 0.22 ||
      bh >= scanH * 0.22 ||
      c.pixelCount >= Math.max(180, Math.round(totalScanPx * 0.012))
    );
  });
  const bigMinY = bigGraphics.length > 0 ? Math.min(...bigGraphics.map((c) => c.minY)) : scanH;
  const bigMaxY = bigGraphics.length > 0 ? Math.max(...bigGraphics.map((c) => c.maxY)) : -1;
  const proseRowClearGapPx = Math.max(7, Math.round(5.5 * scaleFactor));
  const maxProseWordW = Math.min(scanW * 0.18, Math.round(maxGlyphW * 1.9));

  const candidateProseGlyphs = comps.filter((c) => {
    const bw = c.maxX - c.minX + 1;
    const bh = c.maxY - c.minY + 1;
    if (bh > maxGlyphH) return false;
    if (!c.touchesCore) return bw <= maxGlyphW;
    if (normBarriers.length === 0 && bigGraphics.length > 0) {
      const outsideBig =
        c.maxY <= bigMinY - proseRowClearGapPx || c.minY >= bigMaxY + proseRowClearGapPx;
      return outsideBig && bw <= maxProseWordW;
    }
    return false;
  });
  const proseRowBuckets: LocalComp[][] = [];
  const maxCenterDiff = Math.max(10, Math.round(9 * scaleFactor));
  for (const c of [...candidateProseGlyphs].sort((a, b) => (a.minY + a.maxY) / 2 - (b.minY + b.maxY) / 2)) {
    const cy = (c.minY + c.maxY) / 2;
    const bucket = proseRowBuckets.find((b) => {
      const ref = b[0];
      return Math.abs(cy - (ref.minY + ref.maxY) / 2) <= maxCenterDiff;
    });
    if (bucket) bucket.push(c);
    else proseRowBuckets.push([c]);
  }
  const outerProseCompIds = new Set<number>();
  for (const row of proseRowBuckets) {
    if (row.length < 3) continue;
    const rowMinY = Math.min(...row.map((c) => c.minY));
    const rowMaxY = Math.max(...row.map((c) => c.maxY));
    const spanW = Math.max(...row.map((c) => c.maxX)) - Math.min(...row.map((c) => c.minX));
    const strictlyOutsideBig =
      bigGraphics.length > 0 &&
      (rowMaxY <= bigMinY - proseRowClearGapPx || rowMinY >= bigMaxY + proseRowClearGapPx);
    const gapToBig =
      bigGraphics.length > 0
        ? rowMaxY < bigMinY
          ? bigMinY - rowMaxY
          : rowMinY > bigMaxY
          ? rowMinY - bigMaxY
          : 0
        : 0;
    const hasWideWordToken = row.some((c) => c.maxX - c.minX + 1 >= Math.round(28 * scaleFactor));
    // Bảo vệ các hàng nhãn đỉnh đơn (S, A, B, C, H, O...) hoặc số trục sát mép dưới/phải của hình vẽ/biểu đồ
    const hitsNormBarrier =
      normBarriers.length > 0 &&
      row.some((rc) => {
        const rx0 = ((scanSx + rc.minX) / pageW) * 1000;
        const ry0 = ((scanSy + rc.minY) / pageH) * 1000;
        const rx1 = ((scanSx + rc.maxX) / pageW) * 1000;
        const ry1 = ((scanSy + rc.maxY) / pageH) * 1000;
        return normBarriers.some(
          ({ by0, bx0, by1, bx1 }) =>
            Math.min(rx1, bx1) - Math.max(rx0, bx0) > 2 &&
            Math.min(ry1, by1) - Math.max(ry0, by0) > 2
        );
      });
    const isLikelyAxisTickRow =
      !hitsNormBarrier &&
      strictlyOutsideBig &&
      gapToBig < Math.round(32 * scaleFactor) &&
      !hasWideWordToken &&
      row.length <= 7;
    if (isLikelyAxisTickRow) continue;

    const minReqSpan =
      normBarriers.length > 0
        ? scanW * 0.22
        : strictlyOutsideBig
        ? row.length >= 4
          ? scanW * 0.14
          : scanW * 0.22
        : scanW * 0.18;
    if ((row.length >= 4 || (normBarriers.length === 0 && strictlyOutsideBig)) && spanW >= minReqSpan) {
      for (const c of row) outerProseCompIds.add(c.id);
    }
  }

  // Giữ toàn bộ thành phần chạm vùng lõi + cứu các nhãn/đỉnh/mũi tên/chú giải tách rời sát mép (ưu tiên đáy & phải)
  const topLeftRescueGapPx = Math.max(18, Math.round(Math.min(pageW, pageH) * 0.022));
  const bottomRightRescueGapPx = Math.max(26, Math.round(Math.min(pageW, pageH) * 0.032));
  const maxRescueLabelW = Math.max(190, Math.round(scanW * 0.42));
  const maxRescueLabelH = Math.max(110, Math.round(scanH * 0.34));
  const maxCompactVertexW = Math.round(85 * scaleFactor);
  const maxCompactVertexH = Math.round(62 * scaleFactor);

  const compTouchesActiveBarrier = (c: LocalComp): boolean => {
    if (normBarriers.length === 0) return false;
    const rx0 = ((scanSx + c.minX) / pageW) * 1000;
    const ry0 = ((scanSy + c.minY) / pageH) * 1000;
    const rx1 = ((scanSx + c.maxX) / pageW) * 1000;
    const ry1 = ((scanSy + c.maxY) / pageH) * 1000;
    const coreNorm: [number, number, number, number] = [
      (coreSy / pageH) * 1000,
      (coreSx / pageW) * 1000,
      (coreEy / pageH) * 1000,
      (coreEx / pageW) * 1000,
    ];
    if (hasBarrierBetweenNormBoxes(coreNorm, [ry0, rx0, ry1, rx1], activeBarriers)) {
      return true;
    }
    return normBarriers.some(({ by0, bx0, by1, bx1 }) => {
      const xOv = Math.min(rx1, bx1) - Math.max(rx0, bx0);
      const yOv = Math.min(ry1, by1) - Math.max(ry0, by0);
      return xOv > 2 && yOv > 2;
    });
  };

  let inkLeft = scanW;
  let inkRight = -1;
  let inkTop = scanH;
  let inkBottom = -1;
  let keptAny = false;

  for (const c of comps) {
    if (outerProseCompIds.has(c.id)) continue;
    let keep = c.touchesCore;
    if (!keep && coreTouchComps.length > 0 && !compTouchesActiveBarrier(c)) {
      const bw = c.maxX - c.minX + 1;
      const bh = c.maxY - c.minY + 1;
      if (bw <= maxRescueLabelW && bh <= maxRescueLabelH && c.pixelCount >= 2) {
        const dx =
          c.maxX < locCoreSx
            ? locCoreSx - c.maxX
            : c.minX > locCoreEx
            ? c.minX - locCoreEx
            : 0;
        const dy =
          c.maxY < locCoreSy
            ? locCoreSy - c.maxY
            : c.minY > locCoreEy
            ? c.minY - locCoreEy
            : 0;
        const distToCoreBox = Math.hypot(dx, dy);
        // Khoảng cách đến hình mực thật sự bên trong
        const dxInk =
          c.maxX < coreInkMinX
            ? coreInkMinX - c.maxX
            : c.minX > coreInkMaxX
            ? c.minX - coreInkMaxX
            : 0;
        const dyInk =
          c.maxY < coreInkMinY
            ? coreInkMinY - c.maxY
            : c.minY > coreInkMaxY
            ? c.minY - coreInkMaxY
            : 0;
        const distToCoreInk = Math.hypot(dxInk, dyInk);
        const sitsBelowOrRight = c.minY >= coreInkMaxY - 4 || c.minX >= coreInkMaxX - 4;
        const allowedGap =
          sitsBelowOrRight && bw <= maxCompactVertexW && bh <= maxCompactVertexH
            ? bottomRightRescueGapPx
            : topLeftRescueGapPx;
        if (distToCoreBox <= allowedGap && distToCoreInk <= allowedGap * 1.25) {
          keep = true;
        }
      }
    }
    if (keep) {
      keptAny = true;
      if (c.minX < inkLeft) inkLeft = c.minX;
      if (c.maxX > inkRight) inkRight = c.maxX;
      if (c.minY < inkTop) inkTop = c.minY;
      if (c.maxY > inkBottom) inkBottom = c.maxY;
    }
  }

  const absLeft = keptAny ? scanSx + inkLeft : coreSx;
  const absRight = keptAny ? scanSx + inkRight : coreEx;
  const absTop = keptAny ? scanSy + inkTop : coreSy;
  const absBottom = keptAny ? scanSy + inkBottom : coreEy;

  // Biên đệm mảnh 8–12px quanh biên nét mực thật (ưu tiên cạnh dưới/phải chứa nhãn đỉnh), khóa cứng trong ranh giới văn bản
  const padTopLeftPx = Math.max(8, Math.min(10, Math.round(Math.min(pageW, pageH) * 0.004)));
  const padBottomRightPx = Math.max(10, Math.min(12, Math.round(Math.min(pageW, pageH) * 0.0052)));
  const minBoundSx = Math.floor((limitXmin / 1000) * pageW);
  const minBoundSy = Math.floor((limitYmin / 1000) * pageH);
  const maxBoundEx = Math.min(pageW, Math.ceil((limitXmax / 1000) * pageW));
  const maxBoundEy = Math.min(pageH, Math.ceil((limitYmax / 1000) * pageH));

  const finalSx = Math.max(minBoundSx, absLeft - padTopLeftPx);
  const finalSy = Math.max(minBoundSy, absTop - padTopLeftPx);
  const finalEx = Math.min(maxBoundEx, absRight + 1 + padBottomRightPx);
  const finalEy = Math.min(maxBoundEy, absBottom + 1 + padBottomRightPx);

  if (finalEx - finalSx < 12 || finalEy - finalSy < 12) {
    return clampDefault();
  }

  return {
    bbox: [
      Math.max(0, Math.min(1000, Math.round((finalSy / pageH) * 1000))),
      Math.max(0, Math.min(1000, Math.round((finalSx / pageW) * 1000))),
      Math.max(0, Math.min(1000, Math.round((finalEy / pageH) * 1000))),
      Math.max(0, Math.min(1000, Math.round((finalEx / pageW) * 1000))),
    ],
    pixelBox: {
      sx: finalSx,
      sy: finalSy,
      sw: finalEx - finalSx,
      sh: finalEy - finalSy,
    },
  };
}

function distanceToMaskWithinRadius(
  comp: ConnectedComponent,
  isMainMask: Uint8Array,
  width: number,
  height: number,
  maxRadius: number
): number {
  const minSearchX = Math.max(0, comp.minX - maxRadius);
  const maxSearchX = Math.min(width - 1, comp.maxX + maxRadius);
  const minSearchY = Math.max(0, comp.minY - maxRadius);
  const maxSearchY = Math.min(height - 1, comp.maxY + maxRadius);

  let bestDistSq = Infinity;
  // Lấy mẫu bước 1px nếu vùng nhỏ, hoặc kiểm tra toàn bộ biên component
  const sampleStep = comp.pixels.length > 400 ? 2 : 1;

  for (let i = 0; i < comp.pixels.length; i += sampleStep) {
    const pIdx = comp.pixels[i];
    const px = pIdx % width;
    const py = (pIdx - px) / width;

    const x0 = Math.max(minSearchX, px - maxRadius);
    const x1 = Math.min(maxSearchX, px + maxRadius);
    const y0 = Math.max(minSearchY, py - maxRadius);
    const y1 = Math.min(maxSearchY, py + maxRadius);

    for (let ny = y0; ny <= y1; ny += 1) {
      const rowOffset = ny * width;
      for (let nx = x0; nx <= x1; nx += 1) {
        if (!isMainMask[rowOffset + nx]) continue;
        const dx = nx - px;
        const dy = ny - py;
        const distSq = dx * dx + dy * dy;
        if (distSq < bestDistSq) {
          bestDistSq = distSq;
          if (bestDistSq <= 4) return Math.sqrt(bestDistSq);
        }
      }
    }
  }

  return bestDistSq === Infinity ? Infinity : Math.sqrt(bestDistSq);
}

/**
 * Quét dải lề ngoài cùng của ảnh RGBA đã cắt và tô trắng (#ffffff)
 * các cụm điểm ảnh chữ thừa nằm rời rạc khỏi khối hình vẽ chính.
 * Khi PDF có lớp text sạch (`hasTextLayer = true`), chỉ xóa các vùng chữ lẹm xác định từ `explicitEraseMasks`,
 * mẩu bị dao cắt ở biên và đường kẻ viền trang, tuyệt đối bảo toàn chú giải / tiêu đề / số trục biểu đồ.
 */
export function cleanEdgeArtifactsOnRgba(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  options?: EdgeCleanupOptions
): CleanupStats {
  const totalPixels = width * height;
  if (width < 40 || height < 40 || data.length < totalPixels * 4) {
    return {
      totalComponents: 0,
      removedComponents: 0,
      removedPixels: 0,
      trimmedBox: { sx: 0, sy: 0, sw: width, sh: height },
    };
  }

  const inkMask = new Uint8Array(totalPixels);
  for (let i = 0; i < totalPixels; i += 1) {
    const o = i * 4;
    if (isInkPixel(data[o], data[o + 1], data[o + 2], data[o + 3])) {
      inkMask[i] = 1;
    }
  }

  const labels = new Int32Array(totalPixels);
  const queue = new Int32Array(totalPixels);
  const components: ConnectedComponent[] = [];

  for (let idx = 0; idx < totalPixels; idx += 1) {
    if (!inkMask[idx] || labels[idx] !== 0) continue;

    const compId = components.length + 1;
    let qHead = 0;
    let qTail = 0;
    queue[qTail++] = idx;
    labels[idx] = compId;

    const pixels: number[] = [];
    let minX = width;
    let maxX = -1;
    let minY = height;
    let maxY = -1;

    while (qHead < qTail) {
      const curr = queue[qHead++];
      pixels.push(curr);

      const cx = curr % width;
      const cy = (curr - cx) / width;
      if (cx < minX) minX = cx;
      if (cx > maxX) maxX = cx;
      if (cy < minY) minY = cy;
      if (cy > maxY) maxY = cy;

      for (let dy = -1; dy <= 1; dy += 1) {
        const ny = cy + dy;
        if (ny < 0 || ny >= height) continue;
        const rowOff = ny * width;
        for (let dx = -1; dx <= 1; dx += 1) {
          if (dx === 0 && dy === 0) continue;
          const nx = cx + dx;
          if (nx < 0 || nx >= width) continue;
          const nIdx = rowOff + nx;
          if (inkMask[nIdx] && labels[nIdx] === 0) {
            labels[nIdx] = compId;
            queue[qTail++] = nIdx;
          }
        }
      }
    }

    components.push({
      id: compId,
      pixels,
      pixelCount: pixels.length,
      minX,
      maxX,
      minY,
      maxY,
      isMain: false,
    });
  }

  if (components.length === 0) {
    return {
      totalComponents: 0,
      removedComponents: 0,
      removedPixels: 0,
      trimmedBox: { sx: 0, sy: 0, sw: width, sh: height },
    };
  }

  // Xác định các thành phần cấu thành hình vẽ chính (khung bảng, trục tọa độ, đồ thị, hình khối...)
  // Lưu ý: đường kẻ phân cách mảnh 1–4px nằm sát rìa ngoài không được xếp vào main để tránh tự bảo vệ ở Bước 4
  const minMainPixels = Math.max(85, Math.round(totalPixels * 0.0022));
  const minMainSpanW = width * 0.16;
  const minMainSpanH = height * 0.16;
  const preScaleFactor = Math.max(1, Math.min(2.6, Math.max(width, height) / 420));
  const thinDividerWidthLimit = Math.max(3, Math.round(3.5 * preScaleFactor));
  const outerDividerBandX = Math.max(8, Math.round(Math.min(width * 0.045, 18 * preScaleFactor)));
  const outerDividerBandY = Math.max(8, Math.round(Math.min(height * 0.045, 18 * preScaleFactor)));

  let mainCount = 0;
  let largestComp = components[0];
  for (const c of components) {
    if (c.pixelCount > largestComp.pixelCount) {
      largestComp = c;
    }
    const bw = c.maxX - c.minX + 1;
    const bh = c.maxY - c.minY + 1;
    const isOuterThinVertDivider =
      bw <= thinDividerWidthLimit &&
      bh >= height * 0.35 &&
      (c.maxX <= outerDividerBandX || c.minX >= width - 1 - outerDividerBandX);
    const isOuterThinHorizDivider =
      bh <= thinDividerWidthLimit &&
      bw >= width * 0.35 &&
      (c.maxY <= outerDividerBandY || c.minY >= height - 1 - outerDividerBandY);
    const isSmallWordLikeBlock =
      bw < minMainSpanW &&
      bh < minMainSpanH &&
      bw <= width * 0.14 &&
      bh <= Math.round(26 * preScaleFactor);
    if (
      !isOuterThinVertDivider &&
      !isOuterThinHorizDivider &&
      !isSmallWordLikeBlock &&
      (c.pixelCount >= minMainPixels || bw >= minMainSpanW || bh >= minMainSpanH)
    ) {
      c.isMain = true;
      mainCount += 1;
    }
  }
  if (mainCount === 0) {
    largestComp.isMain = true;
  }

  const isMainMask = new Uint8Array(totalPixels);
  for (const c of components) {
    if (!c.isMain) continue;
    for (const pIdx of c.pixels) {
      isMainMask[pIdx] = 1;
    }
  }

  // Độ sâu dải biên kiểm tra chữ câu lân cận & wrap-text: chỉ xóa thành phần chữ/mẩu thừa thật sự tách rời,
  // TUYỆT ĐỐI bảo toàn nhãn đỉnh đơn lẻ (S, A, B, C), nhãn trục (x, y, O), số (-1, 2) và ±∞ gần hình.
  const scaleFactor = Math.max(1, Math.min(2.6, Math.max(width, height) / 420));
  const edgeX = Math.min(Math.round(width * 0.22), Math.round(36 * scaleFactor));
  const edgeRightX = Math.min(Math.round(width * 0.22), Math.round(36 * scaleFactor));
  const edgeTopY = Math.min(Math.round(height * 0.28), Math.round(46 * scaleFactor));
  const edgeBottomY = Math.min(Math.round(height * 0.28), Math.round(46 * scaleFactor));
  const borderTouchPx = Math.max(1, Math.round(1.5 * scaleFactor));
  const borderClipGapPx = Math.round(9 * scaleFactor);
  const maxStrayGlyphW = Math.min(width * 0.3, Math.round(48 * scaleFactor));
  const maxStrayGlyphH = Math.min(height * 0.22, Math.round(26 * scaleFactor));

  const toErase = new Set<number>();

  // 0. Nếu có danh sách vùng chữ đề/đáp án lẹm từ lớp văn bản PDF (`explicitEraseMasks`), tẩy các thành phần chữ nhỏ nằm trong vùng đó
  const explicitMasks = options?.explicitEraseMasks || [];
  if (explicitMasks.length > 0) {
    for (const c of components) {
      if (c === largestComp) continue;
      const bw = c.maxX - c.minX + 1;
      const bh = c.maxY - c.minY + 1;
      if (bw > width * 0.65 || bh > Math.round(44 * scaleFactor)) continue;
      const cArea = Math.max(1, bw * bh);
      const hitsProseMask = explicitMasks.some((m) => {
        const ix0 = Math.max(c.minX, m.sx);
        const iy0 = Math.max(c.minY, m.sy);
        const ix1 = Math.min(c.maxX, m.ex);
        const iy1 = Math.min(c.maxY, m.ey);
        if (ix1 < ix0 || iy1 < iy0) return false;
        const interArea = (ix1 - ix0 + 1) * (iy1 - iy0 + 1);
        if (c.isMain) {
          return (
            c.pixelCount < largestComp.pixelCount * 0.25 &&
            bh <= Math.round(38 * scaleFactor) &&
            bw <= width * 0.45 &&
            interArea >= cArea * 0.85
          );
        }
        return interArea >= cArea * 0.55;
      });
      if (hitsProseMask) {
        toErase.add(c.id);
      }
    }
  }

  // Nhóm các cụm chữ nhỏ nằm hẳn trong dải lề top / bottom / left / right để phát hiện dòng chữ câu lân cận
  const topStripCandidates: ConnectedComponent[] = [];
  const bottomStripCandidates: ConnectedComponent[] = [];
  const leftStripCandidates: ConnectedComponent[] = [];
  const rightStripCandidates: ConnectedComponent[] = [];

  const hasTextLayer = Boolean(options?.hasTextLayer);

  for (const c of components) {
    if (c.isMain || toErase.has(c.id)) continue;
    const bw = c.maxX - c.minX + 1;
    const bh = c.maxY - c.minY + 1;
    if (bw > maxStrayGlyphW || bh > maxStrayGlyphH) continue;

    const inTopStrip = c.maxY <= edgeTopY;
    const inBottomStrip = c.minY >= height - edgeBottomY;
    const inLeftStrip = c.maxX <= edgeX;
    const inRightStrip = c.minX >= width - edgeRightX;

    if (!inTopStrip && !inBottomStrip && !inLeftStrip && !inRightStrip) {
      continue;
    }

    const touchesBorder =
      c.minX <= borderTouchPx ||
      c.minY <= borderTouchPx ||
      c.maxX >= width - 1 - borderTouchPx ||
      c.maxY >= height - 1 - borderTouchPx;

    // 1. Chỉ xóa các mẩu ký tự bị dao cắt ngang sát mép ảnh (nhỏ, tách rời rõ ràng với hình chính)
    const maxSliceArea = Math.round((hasTextLayer ? 95 : 180) * scaleFactor * scaleFactor);
    const maxSliceW = Math.round((hasTextLayer ? 18 : 28) * scaleFactor);
    const maxSliceH = Math.round((hasTextLayer ? 14 : 24) * scaleFactor);
    if (touchesBorder && c.pixelCount < maxSliceArea && bw <= maxSliceW && bh <= maxSliceH) {
      const distToMain = distanceToMaskWithinRadius(
        c,
        isMainMask,
        width,
        height,
        borderClipGapPx + 4
      );
      if (distToMain > borderClipGapPx) {
        toErase.add(c.id);
      }
    }

    if (inTopStrip) topStripCandidates.push(c);
    if (inBottomStrip) bottomStripCandidates.push(c);
    if (inLeftStrip) leftStripCandidates.push(c);
    if (inRightStrip) rightStripCandidates.push(c);
  }

  // 2. Phát hiện dòng chữ câu trên/câu dưới (CHỈ chạy trên ảnh scan không có lớp văn bản để tránh xóa nhầm chú giải/số trục biểu đồ)
  const checkHorizontalTextRun = (list: ConnectedComponent[], isTop: boolean) => {
    if (list.length < 3) return;
    // Phân cụm theo cao độ tâm Y để tránh xóa nhầm 2 nhãn trục xa nhau
    const rowBuckets: ConnectedComponent[][] = [];
    const sorted = [...list].sort((a, b) => (a.minY + a.maxY) / 2 - (b.minY + b.maxY) / 2);
    const maxCenterDiff = Math.max(10, Math.round(9 * scaleFactor));
    for (const c of sorted) {
      const cy = (c.minY + c.maxY) / 2;
      const bucket = rowBuckets.find((b) => {
        const ref = b[0];
        return Math.abs(cy - (ref.minY + ref.maxY) / 2) <= maxCenterDiff;
      });
      if (bucket) bucket.push(c);
      else rowBuckets.push([c]);
    }

    const minClearRows = Math.max(4, Math.round(4 * scaleFactor));
    for (const row of rowBuckets) {
      if (row.length < 3) continue;
      let spanMinX = width;
      let spanMaxX = -1;
      for (const c of row) {
        if (c.minX < spanMinX) spanMinX = c.minX;
        if (c.maxX > spanMaxX) spanMaxX = c.maxX;
      }
      const spanW = spanMaxX - spanMinX;
      const isLine =
        (row.length >= 4 && spanW >= width * 0.15) ||
        (row.length >= 3 && spanW >= width * 0.22);
      if (!isLine) continue;

      const bandBorderY = isTop
        ? Math.max(...row.map((c) => c.maxY))
        : Math.min(...row.map((c) => c.minY));
      const checkStart = isTop ? bandBorderY + 1 : Math.max(0, bandBorderY - Math.round(14 * scaleFactor));
      const checkEnd = isTop ? Math.min(height - 1, bandBorderY + Math.round(14 * scaleFactor)) : bandBorderY - 1;
      let cleanRowStreak = 0;
      let hasClearGap = false;
      for (let y = checkStart; y <= checkEnd; y += 1) {
        let rowInk = 0;
        const off = y * width;
        for (let x = spanMinX; x <= spanMaxX; x += 1) {
          if (isMainMask[off + x]) rowInk += 1;
        }
        if (rowInk === 0) {
          cleanRowStreak += 1;
          if (cleanRowStreak >= minClearRows) {
            hasClearGap = true;
            break;
          }
        } else {
          cleanRowStreak = 0;
        }
      }
      if (hasClearGap) {
        for (const c of row) toErase.add(c.id);
        // Xóa nốt ký tự đơn cùng hàng ngang (như "D." hoặc "A." đứng tách khỏi phần chữ bên phải) nếu cũng cách biệt với hình chính
        const avgRowCy =
          row.reduce((acc, c) => acc + (c.minY + c.maxY) / 2, 0) / Math.max(1, row.length);
        for (const cand of list) {
          if (toErase.has(cand.id)) continue;
          const cy = (cand.minY + cand.maxY) / 2;
          if (Math.abs(cy - avgRowCy) <= maxCenterDiff * 1.45) {
            const dMain = distanceToMaskWithinRadius(cand, isMainMask, width, height, Math.max(4, minClearRows));
            if (dMain >= minClearRows) {
              toErase.add(cand.id);
            }
          }
        }
      }
    }
  };

  if (!hasTextLayer) {
    checkHorizontalTextRun(topStripCandidates, true);
    checkHorizontalTextRun(bottomStripCandidates, false);
  }

  // 3. Phát hiện cột chữ Wrap Text dọc sát mép trái hoặc mép phải tách biệt bằng khe trắng dọc rộng (>= 9px)
  const checkVerticalWrapColumn = (list: ConnectedComponent[], isLeft: boolean) => {
    if (list.length < 3) return;
    const minCY = Math.min(...list.map((c) => c.minY));
    const maxCY = Math.max(...list.map((c) => c.maxY));
    if (maxCY - minCY < height * 0.12) return;
    const innerBoundX = isLeft
      ? Math.max(...list.map((c) => c.maxX))
      : Math.min(...list.map((c) => c.minX));
    const maxGutterScan = Math.round(24 * scaleFactor);
    const scanStartX = isLeft ? innerBoundX + 1 : Math.max(0, innerBoundX - maxGutterScan);
    const scanEndX = isLeft ? Math.min(width - 1, innerBoundX + maxGutterScan) : innerBoundX - 1;
    const minClearCols = Math.max(9, Math.round(9 * scaleFactor));
    let cleanColStreak = 0;
    let hasVertGap = false;
    for (let x = scanStartX; x <= scanEndX; x += 1) {
      let colMainInk = 0;
      for (let y = minCY; y <= maxCY; y += 1) {
        if (isMainMask[y * width + x]) colMainInk += 1;
      }
      if (colMainInk === 0) {
        cleanColStreak += 1;
        if (cleanColStreak >= minClearCols) {
          hasVertGap = true;
          break;
        }
      } else {
        cleanColStreak = 0;
      }
    }
    if (hasVertGap) {
      for (const c of list) toErase.add(c.id);
    }
  };

  if (!hasTextLayer) {
    checkVerticalWrapColumn(leftStripCandidates, true);
    checkVerticalWrapColumn(rightStripCandidates, false);
  }

  // 4. Xóa các vạch kẻ mảnh 1–4px trơ trọi sát hẳn lề ngoài (đường phân cách trang/cột tách biệt hoàn toàn hình chính)
  const lineGutterPx = Math.max(12, Math.round(14 * scaleFactor));
  for (const c of components) {
    if (c.isMain) continue;
    const bw = c.maxX - c.minX + 1;
    const bh = c.maxY - c.minY + 1;
    const isVertDivider =
      bw <= thinDividerWidthLimit &&
      bh >= height * 0.35 &&
      (c.maxX <= outerDividerBandX || c.minX >= width - 1 - outerDividerBandX);
    const isHorizDivider =
      bh <= thinDividerWidthLimit &&
      bw >= width * 0.35 &&
      (c.maxY <= outerDividerBandY || c.minY >= height - 1 - outerDividerBandY);
    if (!isVertDivider && !isHorizDivider) continue;
    const dist = distanceToMaskWithinRadius(c, isMainMask, width, height, lineGutterPx + 2);
    if (dist > lineGutterPx) {
      toErase.add(c.id);
    }
  }

  let removedPixels = 0;
  for (const c of components) {
    if (!toErase.has(c.id)) continue;
    for (const pIdx of c.pixels) {
      const o = pIdx * 4;
      data[o] = 255;
      data[o + 1] = 255;
      data[o + 2] = 255;
      data[o + 3] = 255;
      inkMask[pIdx] = 0;
      removedPixels += 1;
    }
    // Tẩy nốt viền mờ anti-alias quanh các chữ rìa vừa xóa để không còn bóng chữ ("Vì ... nên ...")
    const hx0 = Math.max(0, c.minX - 1);
    const hx1 = Math.min(width - 1, c.maxX + 1);
    const hy0 = Math.max(0, c.minY - 1);
    const hy1 = Math.min(height - 1, c.maxY + 1);
    for (let hy = hy0; hy <= hy1; hy += 1) {
      const rowOff = hy * width;
      for (let hx = hx0; hx <= hx1; hx += 1) {
        const pIdx = rowOff + hx;
        if (isMainMask[pIdx]) continue;
        const o = pIdx * 4;
        const luma = (77 * data[o] + 150 * data[o + 1] + 29 * data[o + 2]) >> 8;
        if (luma < 252) {
          data[o] = 255;
          data[o + 1] = 255;
          data[o + 2] = 255;
          data[o + 3] = 255;
        }
      }
    }
  }

  // Tính khung cắt gọn sau khi đã tẩy sạch chữ rìa (chừa vùng đệm trắng cân đối >= 10px * scale)
  let remMinX = width;
  let remMaxX = -1;
  let remMinY = height;
  let remMaxY = -1;
  for (let y = 0; y < height; y += 1) {
    const off = y * width;
    for (let x = 0; x < width; x += 1) {
      if (!inkMask[off + x]) continue;
      if (x < remMinX) remMinX = x;
      if (x > remMaxX) remMaxX = x;
      if (y < remMinY) remMinY = y;
      if (y > remMaxY) remMaxY = y;
    }
  }

  const trimPad = Math.max(8, Math.min(12, Math.round(7 * scaleFactor)));
  let trimmedBox = { sx: 0, sy: 0, sw: width, sh: height };
  if (remMaxX > remMinX && remMaxY > remMinY) {
    const sx = Math.max(0, remMinX - trimPad);
    const sy = Math.max(0, remMinY - trimPad);
    const ex = Math.min(width, remMaxX + 1 + trimPad);
    const ey = Math.min(height, remMaxY + 1 + trimPad);
    if (ex - sx >= 24 && ey - sy >= 24) {
      trimmedBox = { sx, sy, sw: ex - sx, sh: ey - sy };
    }
  }

  return {
    totalComponents: components.length,
    removedComponents: toErase.size,
    removedPixels,
    trimmedBox,
  };
}

/**
 * Chạy xử lý làm sạch viền ảnh trực tiếp trên HTML5 Canvas trình duyệt.
 */
export function cleanEdgeArtifactsOnCanvas(
  sourceCanvas: HTMLCanvasElement,
  options?: EdgeCleanupOptions
): HTMLCanvasElement {
  const ctx = sourceCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx || sourceCanvas.width < 40 || sourceCanvas.height < 40) {
    return sourceCanvas;
  }

  const imageData = ctx.getImageData(0, 0, sourceCanvas.width, sourceCanvas.height);
  const stats = cleanEdgeArtifactsOnRgba(
    imageData.data,
    sourceCanvas.width,
    sourceCanvas.height,
    options
  );

  if (stats.removedPixels > 0) {
    ctx.putImageData(imageData, 0, 0);
  }

  const { sx, sy, sw, sh } = stats.trimmedBox;
  if (
    stats.removedPixels > 0 &&
    sw >= 24 &&
    sh >= 24 &&
    (sx > 0 || sy > 0 || sw < sourceCanvas.width || sh < sourceCanvas.height)
  ) {
    const trimmed = document.createElement('canvas');
    trimmed.width = sw;
    trimmed.height = sh;
    const tCtx = trimmed.getContext('2d');
    if (tCtx) {
      tCtx.fillStyle = '#ffffff';
      tCtx.fillRect(0, 0, sw, sh);
      tCtx.drawImage(sourceCanvas, sx, sy, sw, sh, 0, 0, sw, sh);
      return trimmed;
    }
  }

  return sourceCanvas;
}

export function detectGraphicRegionInCorridorOnRgba(
  data: Uint8ClampedArray,
  pageW: number,
  pageH: number,
  corridorNorm: [number, number, number, number],
  peerBboxes: Array<[number, number, number, number]> = [],
  textBarriers: FigureTextLineBarrier[] = []
): [number, number, number, number] | null {
  if (pageW < 40 || pageH < 40 || data.length < pageW * pageH * 4) return null;

  const cY0 = Math.max(0, Math.min(990, corridorNorm[0]));
  const cX0 = Math.max(0, Math.min(990, corridorNorm[1]));
  const cY1 = Math.max(cY0 + 25, Math.min(1000, corridorNorm[2]));
  const cX1 = Math.max(cX0 + 40, Math.min(1000, corridorNorm[3]));

  const step = Math.max(1, Math.min(3, Math.round(Math.min(pageW, pageH) / 800)));
  const sx = Math.floor((cX0 / 1000) * pageW);
  const sy = Math.floor((cY0 / 1000) * pageH);
  const ex = Math.min(pageW - 1, Math.ceil((cX1 / 1000) * pageW));
  const ey = Math.min(pageH - 1, Math.ceil((cY1 / 1000) * pageH));

  const gw = Math.max(1, Math.floor((ex - sx) / step));
  const gh = Math.max(1, Math.floor((ey - sy) / step));
  if (gw < 16 || gh < 12) return null;

  const activeBarriers = (textBarriers || []).filter(
    (b) =>
      b &&
      Array.isArray(b.bbox) &&
      b.bbox.length === 4 &&
      (b.isStrictQuestionOrOption || b.isProseBoundary)
  );
  const maskedRects = [
    ...activeBarriers.map((b) => b.bbox),
    ...peerBboxes,
  ].map((b) => {
    const [r0, c0, r1, c1] = b;
    return [
      Math.floor((Math.min(r0, r1) / 1000) * pageH),
      Math.floor((Math.min(c0, c1) / 1000) * pageW),
      Math.ceil((Math.max(r0, r1) / 1000) * pageH),
      Math.ceil((Math.max(c0, c1) / 1000) * pageW),
    ] as const;
  });

  // Quét OR-pooling trong từng ô step x step để không bỏ sót nét mảnh 1px (cung tròn biểu đồ, viền bảng, nét đứt)
  const grid = new Uint8Array(gw * gh);
  for (let gy = 0; gy < gh; gy += 1) {
    const py0 = sy + gy * step;
    const py1 = Math.min(ey, py0 + step - 1);
    const cy = (py0 + py1) >> 1;
    for (let gx = 0; gx < gw; gx += 1) {
      const px0 = sx + gx * step;
      const px1 = Math.min(ex, px0 + step - 1);
      const cx = (px0 + px1) >> 1;
      let blocked = false;
      for (const [ry0, rx0, ry1, rx1] of maskedRects) {
        if (cy >= ry0 && cy <= ry1 && cx >= rx0 && cx <= rx1) {
          blocked = true;
          break;
        }
      }
      if (blocked) continue;
      let hit = false;
      for (let py = py0; py <= py1 && !hit; py += 1) {
        const rowOff = py * pageW;
        for (let px = px0; px <= px1; px += 1) {
          const o = (rowOff + px) * 4;
          if (isInkPixel(data[o], data[o + 1], data[o + 2], data[o + 3])) {
            hit = true;
            break;
          }
        }
      }
      if (hit) {
        grid[gy * gw + gx] = 1;
      }
    }
  }

  const visited = new Uint8Array(gw * gh);
  const queue = new Int32Array(gw * gh);
  interface GraphicCluster {
    minGx: number;
    maxGx: number;
    minGy: number;
    maxGy: number;
    count: number;
  }
  const clusters: GraphicCluster[] = [];

  for (let idx = 0; idx < gw * gh; idx += 1) {
    if (!grid[idx] || visited[idx]) continue;
    let qH = 0;
    let qT = 0;
    queue[qT++] = idx;
    visited[idx] = 1;
    let minGx = gw;
    let maxGx = -1;
    let minGy = gh;
    let maxGy = -1;
    let count = 0;
    const connectRadius = step >= 3 ? 2 : 3;
    while (qH < qT) {
      const cur = queue[qH++];
      count += 1;
      const gx = cur % gw;
      const gy = (cur - gx) / gw;
      if (gx < minGx) minGx = gx;
      if (gx > maxGx) maxGx = gx;
      if (gy < minGy) minGy = gy;
      if (gy > maxGy) maxGy = gy;
      for (let dy = -connectRadius; dy <= connectRadius; dy += 1) {
        const ny = gy + dy;
        if (ny < 0 || ny >= gh) continue;
        const nRow = ny * gw;
        for (let dx = -connectRadius; dx <= connectRadius; dx += 1) {
          const nx = gx + dx;
          if (nx < 0 || nx >= gw) continue;
          const nIdx = nRow + nx;
          if (grid[nIdx] && !visited[nIdx]) {
            visited[nIdx] = 1;
            queue[qT++] = nIdx;
          }
        }
      }
    }
    clusters.push({ minGx, maxGx, minGy, maxGy, count });
  }

  const realGraphics = clusters
    .map((c) => {
      const x0 = ((sx + c.minGx * step) / pageW) * 1000;
      const x1 = ((sx + Math.min(ex, c.maxGx * step + step)) / pageW) * 1000;
      const y0 = ((sy + c.minGy * step) / pageH) * 1000;
      const y1 = ((sy + Math.min(ey, c.maxGy * step + step)) / pageH) * 1000;
      return { y0, x0, y1, x1, bw: x1 - x0, bh: y1 - y0, count: c.count };
    })
    .filter((g) => g.bh >= 36 && g.bw >= 44 && g.count >= 16)
    .sort((a, b) => b.bw * b.bh - a.bw * a.bh);

  const validGraphics = realGraphics.filter(
    (g) => !doesBoxContainStrictBarrier([g.y0, g.x0, g.y1, g.x1], activeBarriers)
  );
  const candidatesList = validGraphics.length > 0 ? validGraphics : realGraphics;
  if (candidatesList.length === 0) return null;

  // Chọn khối đồ họa chính lớn nhất trong hành lang và mở rộng ôm kèm các khối phụ / chú giải sát bên (chặn tuyệt đối trước text/KQ:)
  const primary = candidatesList[0];
  let outY0 = primary.y0;
  let outX0 = primary.x0;
  let outY1 = primary.y1;
  let outX1 = primary.x1;

  for (let pass = 0; pass < 2; pass += 1) {
    for (const g of candidatesList.slice(1)) {
      const dx = g.x1 < outX0 ? outX0 - g.x1 : g.x0 > outX1 ? g.x0 - outX1 : 0;
      const dy = g.y1 < outY0 ? outY0 - g.y1 : g.y0 > outY1 ? g.y0 - outY1 : 0;
      const gBox: [number, number, number, number] = [g.y0, g.x0, g.y1, g.x1];
      if (
        dx <= 135 &&
        dy <= 55 &&
        !hasBarrierBetweenNormBoxes([outY0, outX0, outY1, outX1], gBox, activeBarriers)
      ) {
        outY0 = Math.min(outY0, g.y0);
        outX0 = Math.min(outX0, g.x0);
        outY1 = Math.max(outY1, g.y1);
        outX1 = Math.max(outX1, g.x1);
      }
    }
  }

  // Quét thêm nhãn nhỏ (đỉnh hình, chú giải, số trên trục...) ngay sát rìa mà không vượt qua rào cản chữ / KQ:
  for (let pass = 0; pass < 2; pass += 1) {
    for (const c of clusters) {
      if (c.count < 2) continue;
      const x0 = ((sx + c.minGx * step) / pageW) * 1000;
      const x1 = ((sx + Math.min(ex, c.maxGx * step + step)) / pageW) * 1000;
      const y0 = ((sy + c.minGy * step) / pageH) * 1000;
      const y1 = ((sy + Math.min(ey, c.maxGy * step + step)) / pageH) * 1000;
      const cBox: [number, number, number, number] = [y0, x0, y1, x1];
      if (doesBoxContainStrictBarrier(cBox, activeBarriers)) continue;
      if (hasBarrierBetweenNormBoxes([outY0, outX0, outY1, outX1], cBox, activeBarriers)) continue;
      const dx = x1 < outX0 ? outX0 - x1 : x0 > outX1 ? x0 - outX1 : 0;
      const dy = y1 < outY0 ? outY0 - y1 : y0 > outY1 ? y0 - outY1 : 0;
      if (dy <= 36 && dx <= 115 && y1 - y0 <= 85) {
        outY0 = Math.min(outY0, y0);
        outX0 = Math.min(outX0, x0);
        outY1 = Math.max(outY1, y1);
        outX1 = Math.max(outX1, x1);
      }
    }
  }

  return [
    Math.max(cY0, Math.round(outY0 - 2)),
    Math.max(cX0, Math.round(outX0 - 2)),
    Math.min(cY1, Math.round(outY1 + 3)),
    Math.min(cX1, Math.round(outX1 + 3)),
  ];
}

export function refineFigureBboxOnCanvas(
  hiResCanvas: HTMLCanvasElement,
  rawBbox: [number, number, number, number],
  peerBboxes: Array<[number, number, number, number]> = [],
  textBarriers: FigureTextLineBarrier[] = [],
  corridorContext?: FigureCorridorContext
): [number, number, number, number] {
  const ctx = hiResCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx || hiResCanvas.width < 40 || hiResCanvas.height < 40) {
    return rawBbox;
  }
  const imgData = ctx.getImageData(0, 0, hiResCanvas.width, hiResCanvas.height);
  return refineFigureBboxOnRgba(
    imgData.data,
    hiResCanvas.width,
    hiResCanvas.height,
    rawBbox,
    peerBboxes,
    textBarriers,
    corridorContext
  ).bbox;
}

/**
 * Dò vùng đồ họa thực sự bên trong hành lang câu hỏi (dùng để giải cứu khi AI bỏ sót figure_bbox hoặc gán nhầm sang câu khác).
 */
export function recoverGraphicInTerritoryOnCanvas(
  hiResCanvas: HTMLCanvasElement,
  territoryBox: [number, number, number, number],
  peerBboxes: Array<[number, number, number, number]> = [],
  textBarriers: FigureTextLineBarrier[] = []
): [number, number, number, number] | null {
  const ctx = hiResCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx || hiResCanvas.width < 40 || hiResCanvas.height < 40) return null;
  const pageW = hiResCanvas.width;
  const pageH = hiResCanvas.height;
  const imgData = ctx.getImageData(0, 0, pageW, pageH);
  const found = detectGraphicRegionInCorridorOnRgba(
    imgData.data,
    pageW,
    pageH,
    territoryBox,
    peerBboxes,
    textBarriers
  );
  if (!found) return null;
  return refineFigureBboxOnRgba(
    imgData.data,
    pageW,
    pageH,
    found,
    peerBboxes,
    textBarriers,
    {
      territoryTopY: territoryBox[0],
      colXmin: territoryBox[1],
      territoryBottomY: territoryBox[2],
      colXmax: territoryBox[3],
    }
  ).bbox;
}

/**
 * Phiên bản nâng cao: vừa tinh chỉnh hộp cắt theo pixel vừa tự giải cứu khi hộp AI khoanh nhầm lên dòng chữ đề bài
 * (như cắt mỗi câu chữ "ọc sinh tại một trường") bằng cách dò lại vùng đồ họa thực sự ngay trong hành lang bên dưới đề bài,
 * đồng thời giữ nguyên hình Wrap Text nằm cạnh văn bản.
 */
export function refineOrRecoverFigureBboxOnCanvas(
  hiResCanvas: HTMLCanvasElement,
  rawBbox: [number, number, number, number],
  peerBboxes: Array<[number, number, number, number]> = [],
  textBarriers: FigureTextLineBarrier[] = [],
  corridorContext?: FigureCorridorContext
): [number, number, number, number] | null {
  const ctx = hiResCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx || hiResCanvas.width < 40 || hiResCanvas.height < 40) {
    return rawBbox;
  }
  const pageW = hiResCanvas.width;
  const pageH = hiResCanvas.height;
  const imgData = ctx.getImageData(0, 0, pageW, pageH);

  let candidate = rawBbox;
  const [rY0, rX0, rY1, rX1] = rawBbox;
  const rawH = Math.abs(rY1 - rY0);
  const colX0 = corridorContext?.colXmin != null ? Math.max(0, corridorContext.colXmin) : 35;
  const colX1 = corridorContext?.colXmax != null ? Math.min(1000, corridorContext.colXmax) : 965;

  // Kiểm tra hộp thô có bị kẹt trên các dòng văn bản đề bài hay không (bỏ qua hình Wrap Text nằm lệch hẳn theo trục X!)
  const activeProse = (textBarriers || []).filter(
    (b) =>
      b &&
      Array.isArray(b.bbox) &&
      b.bbox.length === 4 &&
      (b.isStrictQuestionOrOption || b.isProseBoundary)
  );
  let coveredLinesY = 0;
  for (const b of activeProse) {
    const [by0, bx0, by1, bx1] = b.bbox;
    const xOv = Math.min(rX1, bx1) - Math.max(rX0, bx0);
    const yOv = Math.min(rY1, by1) - Math.max(rY0, by0);
    if (xOv > 10 && yOv > 0) {
      coveredLinesY += yOv;
    }
  }
  const uncoveredHeight = rawH - coveredLinesY;
  const overlapsStemInXAndY =
    coveredLinesY >= Math.min(rawH * 0.35, 16) || uncoveredHeight < 25;
  const trappedOnStem =
    corridorContext?.stemBottomY != null &&
    rY0 <= corridorContext.stemBottomY + 4 &&
    rY1 <= corridorContext.stemBottomY + 24 &&
    overlapsStemInXAndY;
  const trappedOnProseLine = rawH <= 85 && uncoveredHeight < 22 && coveredLinesY >= rawH * 0.45;

  if (trappedOnStem || trappedOnProseLine) {
    const searchTop =
      corridorContext?.stemBottomY != null
        ? Math.max(corridorContext?.territoryTopY ?? 0, corridorContext.stemBottomY + 2)
        : Math.max(corridorContext?.territoryTopY ?? 0, Math.min(rY0, rY1));
    const searchBot =
      corridorContext?.nextBarrierTopY != null && corridorContext.nextBarrierTopY > searchTop + 40
        ? corridorContext.nextBarrierTopY - 2
        : Math.min(corridorContext?.territoryBottomY ?? 1000, searchTop + 560);
    const recovered = detectGraphicRegionInCorridorOnRgba(
      imgData.data,
      pageW,
      pageH,
      [searchTop, colX0, searchBot, colX1],
      peerBboxes,
      textBarriers
    );
    if (recovered) {
      candidate = recovered;
    } else if (trappedOnProseLine && rawH <= 55) {
      // Hộp chỉ cắt đúng 1 dòng chữ và phía dưới hành lang không có đồ họa -> hủy bỏ ảnh rác
      return null;
    }
  } else if (corridorContext?.stemBottomY != null || corridorContext?.nextBarrierTopY != null) {
    // Mở rộng chừng mực trong hành lang & cột câu hiện tại để cứu nhãn đỉnh/chú giải sát biên, nhưng chặn cứng trước văn bản / KQ:
    const terTop = corridorContext?.territoryTopY ?? 0;
    const terBot = corridorContext?.territoryBottomY ?? 1000;
    const rawAboveStem =
      corridorContext?.stemBottomY != null && rY1 > corridorContext.stemBottomY + 20;
    const corTop =
      corridorContext?.stemBottomY != null && rawAboveStem && rY0 >= corridorContext.stemBottomY - 6
        ? Math.max(terTop, corridorContext.stemBottomY + 2)
        : Math.max(terTop, Math.min(rY0, rY1) - 40);
    const corBot =
      corridorContext?.nextBarrierTopY != null && corridorContext.nextBarrierTopY > Math.max(corTop + 40, rY1 - 12)
        ? Math.min(terBot, corridorContext.nextBarrierTopY - 2)
        : Math.min(terBot, Math.max(rY0, rY1) + 50);
    const corGraphic =
      corBot > corTop + 28
        ? detectGraphicRegionInCorridorOnRgba(
            imgData.data,
            pageW,
            pageH,
            [corTop, colX0, corBot, colX1],
            peerBboxes,
            textBarriers
          )
        : null;
    if (
      corGraphic &&
      !doesBoxContainStrictBarrier(corGraphic, activeProse) &&
      !hasBarrierBetweenNormBoxes([rY0, rX0, rY1, rX1], corGraphic, activeProse)
    ) {
      const cMinY = Math.min(rY0, rY1);
      const cMaxY = Math.max(rY0, rY1);
      const cMinX = Math.min(rX0, rX1);
      const cMaxX = Math.max(rX0, rX1);
      const gXOv = Math.min(cMaxX, corGraphic[3]) - Math.max(cMinX, corGraphic[1]);
      const gYOv = Math.min(cMaxY, corGraphic[2]) - Math.max(cMinY, corGraphic[0]);
      const xGap = cMaxX < corGraphic[1] ? corGraphic[1] - cMaxX : cMinX > corGraphic[3] ? cMinX - corGraphic[3] : 0;
      const yGap = cMaxY < corGraphic[0] ? corGraphic[0] - cMaxY : cMinY > corGraphic[2] ? cMinY - corGraphic[2] : 0;
      if ((gXOv > 20 || xGap <= 95) && (gYOv > 20 || yGap <= 38)) {
        const uY0 = Math.max(corTop, Math.min(cMinY, corGraphic[0]));
        const uX0 = Math.max(colX0, Math.min(cMinX, corGraphic[1]));
        const uY1 = Math.min(corBot, Math.max(cMaxY, corGraphic[2]));
        const uX1 = Math.min(colX1, Math.max(cMaxX, corGraphic[3]));
        // Tránh phình vô lý sang cột khác (> 740/1000 chiều rộng nếu hộp gốc hẹp < 360)
        if (!(uX1 - uX0 > 740 && cMaxX - cMinX < 360)) {
          candidate = [uY0, uX0, uY1, uX1];
        }
      }
    }
  }

  const refined = refineFigureBboxOnRgba(
    imgData.data,
    pageW,
    pageH,
    candidate,
    peerBboxes,
    textBarriers,
    corridorContext
  ).bbox;

  // Chốt an toàn cuối: nếu kết quả tinh chỉnh vẫn cực dẹt (< 34/1000) và trùng >= 60% lên một dòng chữ prose
  const refH = refined[2] - refined[0];
  if (refH < 34) {
    let refCovered = 0;
    for (const b of activeProse) {
      const xOv = Math.min(refined[3], b.bbox[3]) - Math.max(refined[1], b.bbox[1]);
      const yOv = Math.min(refined[2], b.bbox[2]) - Math.max(refined[0], b.bbox[0]);
      if (xOv > 15 && yOv > 0) refCovered += yOv;
    }
    if (refCovered >= refH * 0.6) {
      return null;
    }
  }

  return refined;
}
