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
  return luma < 228 || satDelta > 24;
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

  // Độ sâu vùng lề ngoài theo tỷ lệ phân giải (tối thiểu 12-15px ở kích thước chuẩn, mở rộng theo Hi-Res)
  const scaleFactor = Math.max(1, Math.min(2.2, Math.max(width, height) / 420));
  const edgeX = Math.min(Math.round(width * 0.14), Math.round(15 * scaleFactor));
  const edgeRightX = Math.min(Math.round(width * 0.12), Math.round(13 * scaleFactor));
  const edgeY = Math.min(Math.round(height * 0.14), Math.round(15 * scaleFactor));
  const borderTouchPx = Math.max(2, Math.round(2 * scaleFactor));
  const attachedLabelGapPx = Math.round(9 * scaleFactor);
  const borderClipGapPx = Math.round(5 * scaleFactor);
  const maxStrayGlyphW = width * 0.35;
  const maxStrayGlyphH = height * 0.35;

  const toErase = new Set<number>();

  // Nhóm các cụm chữ nhỏ nằm hẳn trong dải lề top / bottom / left để phát hiện dòng chữ nối tiếp nhau
  const topStripCandidates: ConnectedComponent[] = [];
  const bottomStripCandidates: ConnectedComponent[] = [];
  const leftStripCandidates: ConnectedComponent[] = [];

  for (const c of components) {
    if (c.isMain) continue;
    const bw = c.maxX - c.minX + 1;
    const bh = c.maxY - c.minY + 1;
    if (bw > maxStrayGlyphW || bh > maxStrayGlyphH) continue;

    const inTopStrip = c.maxY <= edgeY;
    const inBottomStrip = c.minY >= height - edgeY;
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

    const searchRadius = attachedLabelGapPx + 4;
    const distToMain = distanceToMaskWithinRadius(
      c,
      isMainMask,
      width,
      height,
      searchRadius
    );

    // 1. Ký tự/vết chữ bị cắt ngang ngay sát biên ảnh (thường là chữ câu bên cạnh hoặc dòng câu trên/dưới)
    if (touchesBorder && distToMain > borderClipGapPx) {
      toErase.add(c.id);
      continue;
    }

    // 2. Điểm ảnh nhỏ nằm hẳn trong dải lề ngoài và tách biệt hoàn toàn khỏi khối hình vẽ chính
    if (distToMain > attachedLabelGapPx) {
      toErase.add(c.id);
      continue;
    }

    if (inTopStrip) topStripCandidates.push(c);
    if (inBottomStrip) bottomStripCandidates.push(c);
    if (inLeftStrip) leftStripCandidates.push(c);
  }

  // 3. Nếu có từ 3 ký tự rời rạc trở lên chạy thành dòng chữ ở mép trên / mép dưới (không phải nhãn đỉnh đơn lẻ như S hay y)
  const checkHorizontalTextRun = (list: ConnectedComponent[], isTop: boolean) => {
    if (list.length < 3) return;
    let spanMinX = width;
    let spanMaxX = -1;
    for (const c of list) {
      if (c.minX < spanMinX) spanMinX = c.minX;
      if (c.maxX > spanMaxX) spanMaxX = c.maxX;
    }
    if (spanMaxX - spanMinX < width * 0.14) return;

    // Kiểm tra xem có khe hở trắng (hoặc gần trắng) ngăn giữa hàng chữ này với khối hình chính hay không
    const bandBorderY = isTop
      ? Math.max(...list.map((c) => c.maxY))
      : Math.min(...list.map((c) => c.minY));
    const checkStart = isTop ? bandBorderY + 1 : Math.max(0, bandBorderY - 5);
    const checkEnd = isTop ? Math.min(height - 1, bandBorderY + 5) : bandBorderY - 1;
    let hasClearGap = false;
    for (let y = checkStart; y <= checkEnd; y += 1) {
      let rowInk = 0;
      const off = y * width;
      for (let x = spanMinX; x <= spanMaxX; x += 1) {
        if (isMainMask[off + x]) rowInk += 1;
      }
      if (rowInk === 0) {
        hasClearGap = true;
        break;
      }
    }
    if (hasClearGap) {
      for (const c of list) toErase.add(c.id);
    }
  };

  checkHorizontalTextRun(topStripCandidates, true);
  checkHorizontalTextRun(bottomStripCandidates, false);

  // 4. Nếu có >= 2 chữ cái xếp dọc sát lề trái (dính chữ Wrap Text) tách khỏi hình chính bằng khe dọc
  if (leftStripCandidates.length >= 2) {
    const minCY = Math.min(...leftStripCandidates.map((c) => c.minY));
    const maxCY = Math.max(...leftStripCandidates.map((c) => c.maxY));
    if (maxCY - minCY >= height * 0.16) {
      const stripRight = Math.max(...leftStripCandidates.map((c) => c.maxX));
      let hasVertGap = false;
      for (
        let x = stripRight + 1;
        x <= Math.min(width - 1, stripRight + Math.round(5 * scaleFactor));
        x += 1
      ) {
        let colMainInk = 0;
        for (let y = minCY; y <= maxCY; y += 1) {
          if (isMainMask[y * width + x]) colMainInk += 1;
        }
        if (colMainInk === 0) {
          hasVertGap = true;
          break;
        }
      }
      if (hasVertGap) {
        for (const c of leftStripCandidates) toErase.add(c.id);
      }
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
  }

  // Tính khung cắt gọn sau khi đã tẩy sạch chữ rìa (chừa lề trắng cân đối 6px * scale)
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

  const trimPad = Math.max(6, Math.round(6 * scaleFactor));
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
