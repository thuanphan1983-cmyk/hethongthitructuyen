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
  return luma < 234 || satDelta > 20;
}

export interface RefinedBboxResult {
  bbox: [number, number, number, number];
  pixelBox: { sx: number; sy: number; sw: number; sh: number };
}

/**
 * Hiệu chỉnh thông minh tọa độ khung bao [ymin, xmin, ymax, xmax] (thang 0..1000) trực tiếp trên pixel gốc:
 * - Cứu các nét mảnh, đầu mũi tên, nhãn trục (x, y, O), số hoặc đỉnh ló nhẹ ra sát viền bbox AI.
 * - Kẹp ranh giới không lẹm sang vùng hình/câu hỏi lân cận trên cùng trang.
 * - Tự động chừa vùng đệm trắng (padding) cân đối để không bao giờ mất nét biên.
 */
export function refineFigureBboxOnRgba(
  data: Uint8ClampedArray,
  pageW: number,
  pageH: number,
  rawBbox: [number, number, number, number],
  peerBboxes: Array<[number, number, number, number]> = []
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

  // Giới hạn cứng theo các hình khác cùng trang để tránh mở rộng lẹm sang câu trên/dưới/bên cạnh
  let limitYmin = 0;
  let limitYmax = 1000;
  let limitXmin = 0;
  let limitXmax = 1000;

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

  const halo = 16; // Quét mở rộng 1.6% quanh hộp AI để cứu mũi tên & nhãn sát viền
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

  const hasInkAtPixel = (x: number, y: number): boolean => {
    const o = (y * pageW + x) * 4;
    return isInkPixel(data[o], data[o + 1], data[o + 2], data[o + 3]);
  };

  const rowHasInk = (y: number, xStart: number, xEnd: number): boolean => {
    for (let x = xStart; x <= xEnd; x += 1) {
      if (hasInkAtPixel(x, y)) return true;
    }
    return false;
  };

  const colHasInk = (x: number, yStart: number, yEnd: number): boolean => {
    for (let y = yStart; y <= yEnd; y += 1) {
      if (hasInkAtPixel(x, y)) return true;
    }
    return false;
  };

  // Mở rộng nhẹ từng cạnh chỉ khi đường nét hình thật sự chạm/sát biên, và dừng ngay tại rãnh trắng
  const gutterStopPx = Math.max(5, Math.round(Math.min(pageW, pageH) * 0.004));

  const scanOutwardTop = (): number => {
    let curY = coreSy;
    const bandTouch = rowHasInk(Math.max(0, coreSy), coreSx, coreEx) || rowHasInk(Math.min(pageH - 1, coreSy + 2), coreSx, coreEx);
    if (!bandTouch) return coreSy;
    let cleanStreak = 0;
    let lastInkY = coreSy;
    for (let y = coreSy - 1; y >= scanSy; y -= 1) {
      if (rowHasInk(y, Math.max(scanSx, coreSx - 6), Math.min(scanEx, coreEx + 6))) {
        lastInkY = y;
        cleanStreak = 0;
      } else {
        cleanStreak += 1;
        if (cleanStreak >= gutterStopPx) break;
      }
    }
    curY = lastInkY;
    return curY;
  };

  const scanOutwardBottom = (): number => {
    let curY = coreEy;
    const bandTouch = rowHasInk(Math.min(pageH - 1, coreEy), coreSx, coreEx) || rowHasInk(Math.max(0, coreEy - 2), coreSx, coreEx);
    if (!bandTouch) return coreEy;
    let cleanStreak = 0;
    let lastInkY = coreEy;
    for (let y = coreEy + 1; y <= scanEy; y += 1) {
      if (rowHasInk(y, Math.max(scanSx, coreSx - 6), Math.min(scanEx, coreEx + 6))) {
        lastInkY = y;
        cleanStreak = 0;
      } else {
        cleanStreak += 1;
        if (cleanStreak >= gutterStopPx) break;
      }
    }
    curY = lastInkY;
    return curY;
  };

  const scanOutwardLeft = (): number => {
    let curX = coreSx;
    const bandTouch = colHasInk(Math.max(0, coreSx), coreSy, coreEy) || colHasInk(Math.min(pageW - 1, coreSx + 2), coreSy, coreEy);
    if (!bandTouch) return coreSx;
    let cleanStreak = 0;
    let lastInkX = coreSx;
    for (let x = coreSx - 1; x >= scanSx; x -= 1) {
      if (colHasInk(x, Math.max(scanSy, coreSy - 6), Math.min(scanEy, coreEy + 6))) {
        lastInkX = x;
        cleanStreak = 0;
      } else {
        cleanStreak += 1;
        if (cleanStreak >= gutterStopPx) break;
      }
    }
    curX = lastInkX;
    return curX;
  };

  const scanOutwardRight = (): number => {
    let curX = coreEx;
    const bandTouch = colHasInk(Math.min(pageW - 1, coreEx), coreSy, coreEy) || colHasInk(Math.max(0, coreEx - 2), coreSy, coreEy);
    if (!bandTouch) return coreEx;
    let cleanStreak = 0;
    let lastInkX = coreEx;
    for (let x = coreEx + 1; x <= scanEx; x += 1) {
      if (colHasInk(x, Math.max(scanSy, coreSy - 6), Math.min(scanEy, coreEy + 6))) {
        lastInkX = x;
        cleanStreak = 0;
      } else {
        cleanStreak += 1;
        if (cleanStreak >= gutterStopPx) break;
      }
    }
    curX = lastInkX;
    return curX;
  };

  const inkTop = scanOutwardTop();
  const inkBottom = scanOutwardBottom();
  const inkLeft = scanOutwardLeft();
  const inkRight = scanOutwardRight();

  // Thêm vùng đệm trắng cân đối quanh biên nét mực thật, nhưng vẫn tôn trọng giới hạn giữa các câu
  const padPx = Math.max(10, Math.round(Math.min(pageW, pageH) * 0.008));
  const minBoundSx = Math.floor((limitXmin / 1000) * pageW);
  const minBoundSy = Math.floor((limitYmin / 1000) * pageH);
  const maxBoundEx = Math.min(pageW, Math.ceil((limitXmax / 1000) * pageW));
  const maxBoundEy = Math.min(pageH, Math.ceil((limitYmax / 1000) * pageH));

  const finalSx = Math.max(minBoundSx, inkLeft - padPx);
  const finalSy = Math.max(minBoundSy, inkTop - padPx);
  const finalEx = Math.min(maxBoundEx, inkRight + 1 + padPx);
  const finalEy = Math.min(maxBoundEy, inkBottom + 1 + padPx);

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
 */
export function cleanEdgeArtifactsOnRgba(
  data: Uint8ClampedArray,
  width: number,
  height: number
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
  const minMainPixels = Math.max(85, Math.round(totalPixels * 0.0022));
  const minMainSpanW = width * 0.16;
  const minMainSpanH = height * 0.16;

  let mainCount = 0;
  let largestComp = components[0];
  for (const c of components) {
    if (c.pixelCount > largestComp.pixelCount) {
      largestComp = c;
    }
    const bw = c.maxX - c.minX + 1;
    const bh = c.maxY - c.minY + 1;
    if (
      c.pixelCount >= minMainPixels ||
      bw >= minMainSpanW ||
      bh >= minMainSpanH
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
  const edgeX = Math.min(Math.round(width * 0.18), Math.round(28 * scaleFactor));
  const edgeRightX = Math.min(Math.round(width * 0.18), Math.round(28 * scaleFactor));
  const edgeTopY = Math.min(Math.round(height * 0.24), Math.round(36 * scaleFactor));
  const edgeBottomY = Math.min(Math.round(height * 0.24), Math.round(36 * scaleFactor));
  const borderTouchPx = Math.max(1, Math.round(1.5 * scaleFactor));
  const borderClipGapPx = Math.round(9 * scaleFactor);
  const maxStrayGlyphW = Math.min(width * 0.3, Math.round(34 * scaleFactor));
  const maxStrayGlyphH = Math.min(height * 0.22, Math.round(26 * scaleFactor));

  const toErase = new Set<number>();

  // Nhóm các cụm chữ nhỏ nằm hẳn trong dải lề top / bottom / left / right để phát hiện dòng chữ câu lân cận
  const topStripCandidates: ConnectedComponent[] = [];
  const bottomStripCandidates: ConnectedComponent[] = [];
  const leftStripCandidates: ConnectedComponent[] = [];
  const rightStripCandidates: ConnectedComponent[] = [];

  for (const c of components) {
    if (c.isMain) continue;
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
    const maxSliceArea = Math.round(180 * scaleFactor * scaleFactor);
    const maxSliceW = Math.round(28 * scaleFactor);
    const maxSliceH = Math.round(24 * scaleFactor);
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

  // 2. Phát hiện dòng chữ câu trên/câu dưới (từ >= 4 glyph xếp cùng hàng ngang, trải >= 26% bề rộng, có khe trắng rõ ngăn hình chính)
  const checkHorizontalTextRun = (list: ConnectedComponent[], isTop: boolean) => {
    if (list.length < 4) return;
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
      if (row.length < 4) continue;
      let spanMinX = width;
      let spanMaxX = -1;
      for (const c of row) {
        if (c.minX < spanMinX) spanMinX = c.minX;
        if (c.maxX > spanMaxX) spanMaxX = c.maxX;
      }
      if (spanMaxX - spanMinX < width * 0.26) continue;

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
      }
    }
  };

  checkHorizontalTextRun(topStripCandidates, true);
  checkHorizontalTextRun(bottomStripCandidates, false);

  // 3. Phát hiện cột chữ Wrap Text dọc sát mép trái hoặc mép phải tách biệt bằng khe trắng dọc rộng (>= 9px)
  const checkVerticalWrapColumn = (list: ConnectedComponent[], isLeft: boolean) => {
    if (list.length < 3) return;
    const minCY = Math.min(...list.map((c) => c.minY));
    const maxCY = Math.max(...list.map((c) => c.maxY));
    if (maxCY - minCY < height * 0.18) return;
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

  checkVerticalWrapColumn(leftStripCandidates, true);
  checkVerticalWrapColumn(rightStripCandidates, false);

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

  const trimPad = Math.max(10, Math.round(10 * scaleFactor));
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
  sourceCanvas: HTMLCanvasElement
): HTMLCanvasElement {
  const ctx = sourceCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx || sourceCanvas.width < 40 || sourceCanvas.height < 40) {
    return sourceCanvas;
  }

  const imageData = ctx.getImageData(0, 0, sourceCanvas.width, sourceCanvas.height);
  const stats = cleanEdgeArtifactsOnRgba(
    imageData.data,
    sourceCanvas.width,
    sourceCanvas.height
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

export function refineFigureBboxOnCanvas(
  hiResCanvas: HTMLCanvasElement,
  rawBbox: [number, number, number, number],
  peerBboxes: Array<[number, number, number, number]> = []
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
    peerBboxes
  ).bbox;
}
