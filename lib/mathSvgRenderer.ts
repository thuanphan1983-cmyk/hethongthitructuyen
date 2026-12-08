import type { FunctionGraphData, VariationTableData } from './types';

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

const SVG_HTML_ENTITY_MAP: Record<string, string> = {
  nbsp: '&#160;',
  deg: '°',
  times: '×',
  middot: '·',
  minus: '−',
  plusmn: '±',
  le: '≤',
  ge: '≥',
  ne: '≠',
  approx: '≈',
  infin: '∞',
  infty: '∞',
  alpha: 'α',
  beta: 'β',
  gamma: 'γ',
  delta: 'δ',
  theta: 'θ',
  pi: 'π',
  phi: 'φ',
  omega: 'ω',
  Omega: 'Ω',
  Delta: 'Δ',
  Sigma: 'Σ',
  rarr: '→',
  larr: '←',
  harr: '↔',
  rArr: '⇒',
  hArr: '⇔',
};

/**
 * Chuẩn hóa HTML named entities và dấu `&` trần thành XML entities hợp lệ
 * để trình duyệt luôn rasterize SVG sang PNG 300 DPI không bị lỗi parse XML.
 */
export function normalizeSvgXmlEntities(svg: string): string {
  if (!svg || typeof svg !== 'string') return '';
  let out = svg.replace(/&([a-zA-Z]+);/g, (full, name: string) => {
    if (name === 'amp' || name === 'lt' || name === 'gt' || name === 'quot' || name === 'apos') {
      return full;
    }
    return SVG_HTML_ENTITY_MAP[name] || '';
  });
  out = out.replace(/&(?!amp;|lt;|gt;|quot;|apos;|#\d+;|#x[0-9a-fA-F]+;)/g, '&amp;');
  // Bảo vệ dấu '<' hoặc '>' trần nằm bên trong text node của <text>...</text> (VD: x < 2) khỏi lỗi parse XML SVG
  out = out.replace(/(<text\b[^>]*>)([\s\S]*?)(<\/text>)/gi, (_full, open: string, body: string, close: string) => {
    const safeBody = body.replace(/<(\/?tspan\b[^>]*>)|<|>/gi, (m, tspanTag: string | undefined) => {
      if (tspanTag) return `<${tspanTag}`;
      return m === '<' ? '&lt;' : '&gt;';
    });
    return `${open}${safeBody}${close}`;
  });
  return out;
}

/**
 * Chuẩn hóa viewBox và bảo đảm <svg> luôn có kích thước pixel gọn gàng, cân đối
 * để không bị sập kích thước 0px trong khung flex trên web và in vừa trang Word A4.
 */
export function normalizeSvgDimensionsAndViewport(svgMarkup: string): string {
  if (!svgMarkup || typeof svgMarkup !== 'string') return '';
  const openTagMatch = svgMarkup.match(/<svg\b([^>]*)>/i);
  if (!openTagMatch) return svgMarkup;

  let attrs = openTagMatch[1] || '';
  const isVariation = /id\s*=\s*["']vt-arrow["']/i.test(svgMarkup);
  const maxBoxW = isVariation ? 560 : 360;
  const maxBoxH = isVariation ? 240 : 250;

  let vx = 0;
  let vy = 0;
  let vw = 0;
  let vh = 0;

  const vbMatch = attrs.match(
    /\bviewBox\s*=\s*["']\s*([+-]?\d+(?:\.\d+)?)[\s,]+([+-]?\d+(?:\.\d+)?)[\s,]+(\d+(?:\.\d+)?)[\s,]+(\d+(?:\.\d+)?)\s*["']/i
  );
  if (vbMatch) {
    vx = parseFloat(vbMatch[1]);
    vy = parseFloat(vbMatch[2]);
    vw = parseFloat(vbMatch[3]);
    vh = parseFloat(vbMatch[4]);
  }

  const wMatch = attrs.match(/\bwidth\s*=\s*["']\s*([^"']+)\s*["']/i);
  const hMatch = attrs.match(/\bheight\s*=\s*["']\s*([^"']+)\s*["']/i);
  const rawWStr = (wMatch?.[1] || '').trim();
  const rawHStr = (hMatch?.[1] || '').trim();
  const numericW = rawWStr && !rawWStr.includes('%') ? parseFloat(rawWStr) : NaN;
  const numericH = rawHStr && !rawHStr.includes('%') ? parseFloat(rawHStr) : NaN;

  if (!Number.isFinite(vw) || vw <= 0 || !Number.isFinite(vh) || vh <= 0) {
    vx = 0;
    vy = 0;
    vw = Number.isFinite(numericW) && numericW > 20 ? numericW : 380;
    vh = Number.isFinite(numericH) && numericH > 20 ? numericH : 250;
  }

  const normalizedVb = `${Number.isInteger(vx) ? vx : vx.toFixed(1)} ${Number.isInteger(vy) ? vy : vy.toFixed(1)} ${Number.isInteger(vw) ? vw : vw.toFixed(1)} ${Number.isInteger(vh) ? vh : vh.toFixed(1)}`;
  if (/\bviewBox\s*=/i.test(attrs)) {
    attrs = attrs.replace(/\bviewBox\s*=\s*["'][^"']*["']/i, `viewBox="${normalizedVb}"`);
  } else {
    attrs += ` viewBox="${normalizedVb}"`;
  }

  if (!/\bxmlns\s*=/i.test(attrs)) {
    attrs += ' xmlns="http://www.w3.org/2000/svg"';
  }

  const needsSizedAttrs =
    !Number.isFinite(numericW) ||
    !Number.isFinite(numericH) ||
    numericW <= 0 ||
    numericH <= 0 ||
    numericW > maxBoxW ||
    numericH > maxBoxH;

  if (needsSizedAttrs) {
    const scale = Math.min(1, maxBoxW / vw, maxBoxH / vh);
    const outW = Math.max(120, Math.round(vw * scale));
    const outH = Math.max(80, Math.round(vh * scale));
    attrs = attrs
      .replace(/\s*\bwidth\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
      .replace(/\s*\bheight\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');
    attrs += ` width="${outW}" height="${outH}"`;
  }

  return svgMarkup.replace(/^<svg\b[^>]*>/i, `<svg${attrs}>`);
}

/**
 * Chuyển đổi biểu thức LaTeX ngắn sang chuỗi ký tự Toán học sạch hiển thị trong SVG thuần
 * (không dùng <foreignObject> để đảm bảo rasterize PNG 300 DPI qua <canvas> hoạt động 100%).
 */
export function formatMathSvgLabel(raw: string): string {
  if (!raw || typeof raw !== 'string') return '';
  let s = raw.trim().replace(/^\$+|\$+$/g, '').trim();

  // Chuyển \frac{a}{b} (1 cấp) sang a/b gọn gàng
  for (let i = 0; i < 3; i += 1) {
    s = s.replace(/\\(?:d|t)?frac\{([^{}]+)\}\{([^{}]+)\}/g, '$1/$2');
  }
  s = s
    .replace(/\\sqrt\{([^{}]+)\}/g, '√($1)')
    .replace(/\\sqrt\s+([a-zA-Z0-9]+)/g, '√$1')
    .replace(/\+\\infty/g, '+∞')
    .replace(/-\\infty/g, '-∞')
    .replace(/\\infty/g, '∞')
    .replace(/\\pi\b/g, 'π')
    .replace(/\\le\b/g, '≤')
    .replace(/\\ge\b/g, '≥')
    .replace(/\\ne\b/g, '≠')
    .replace(/\\cdot/g, '·')
    .replace(/\\times/g, '×')
    .replace(/\\left\s*/g, '')
    .replace(/\\right\s*/g, '')
    .replace(/[{}]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  return s;
}

function normalizeTokenKey(raw: string): string {
  return formatMathSvgLabel(raw).replace(/\s+/g, '').toLowerCase();
}

function parseNumericComparable(raw: string): number | null {
  const s = formatMathSvgLabel(raw).replace(/,/g, '.').replace(/\s+/g, '');
  if (!s) return null;
  if (s === '+∞' || s === '∞') return Number.POSITIVE_INFINITY;
  if (s === '-∞') return Number.NEGATIVE_INFINITY;
  const frac = s.match(/^(-?\d+(?:\.\d+)?)\/(\d+(?:\.\d+)?)$/);
  if (frac) {
    const den = Number(frac[2]);
    return den !== 0 ? Number(frac[1]) / den : null;
  }
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

function splitAsymptotePair(rawVal: string): [string, string] | null {
  if (!rawVal || !rawVal.includes('||')) return null;
  const parts = rawVal.split('||').map((p) => p.trim());
  return [parts[0] || '', parts[1] || ''];
}

function parseIntervalDirection(
  rawSign: string,
  leftVal: string,
  rightVal: string
): { dir: 'up' | 'down'; explicit: boolean } {
  const isMinus = rawSign.includes('-');
  const isPlus = rawSign.includes('+');
  if (isMinus && !isPlus) return { dir: 'down', explicit: true };
  if (isPlus && !isMinus) return { dir: 'up', explicit: true };
  const leftNum = parseNumericComparable(leftVal);
  const rightNum = parseNumericComparable(rightVal);
  if (leftNum !== null && rightNum !== null && rightNum < leftNum) {
    return { dir: 'down', explicit: false };
  }
  return { dir: 'up', explicit: false };
}

interface ParsedVariationTableLayout {
  N: number;
  xValuesRaw: string[];
  intervalSigns: string[];
  nodeMarks: string[];
  isAsymptoteCol: boolean[];
  yLeftAtCol: string[];
  yRightAtCol: string[];
  intervalDirs: Array<'up' | 'down'>;
}

function parseAndSanitizeVariationTable(data: VariationTableData): ParsedVariationTableLayout | null {
  const xValuesRaw = Array.isArray(data?.x_values) ? data.x_values.map((v) => String(v ?? '')) : [];
  if (xValuesRaw.length < 2) {
    return null;
  }

  const N = xValuesRaw.length;
  const asymptoteSet = new Set(
    (Array.isArray(data.asymptotes) ? data.asymptotes : []).map((a) => normalizeTokenKey(String(a)))
  );

  const rawSigns = Array.isArray(data.y_prime_signs)
    ? data.y_prime_signs.map((v) => String(v ?? '').trim())
    : [];

  const intervalSigns: string[] = [];
  const nodeMarks: string[] = new Array(N).fill('');

  if (rawSigns.length >= 2 * N - 3 && N >= 3) {
    for (let i = 0; i < N - 1; i += 1) {
      intervalSigns.push(rawSigns[i * 2] || '');
      if (i < N - 2) {
        nodeMarks[i + 1] = rawSigns[i * 2 + 1] || '';
      }
    }
  } else {
    for (let i = 0; i < N - 1; i += 1) {
      intervalSigns.push(rawSigns[i] || '');
    }
    for (let i = 1; i < N - 1; i += 1) {
      const key = normalizeTokenKey(xValuesRaw[i]);
      nodeMarks[i] = asymptoteSet.has(key) ? '||' : '0';
    }
  }

  const isAsymptoteCol: boolean[] = xValuesRaw.map((xv, i) => {
    if (i === 0 || i === N - 1) return false;
    const key = normalizeTokenKey(xv);
    const mark = (nodeMarks[i] || '').replace(/\s+/g, '');
    return asymptoteSet.has(key) || mark === '||' || mark === 'kxđ';
  });

  const rawY = Array.isArray(data.y_values) ? data.y_values.map((v) => String(v ?? '')) : [];
  const yLeftAtCol: string[] = new Array(N).fill('');
  const yRightAtCol: string[] = new Array(N).fill('');
  const asymCount = isAsymptoteCol.filter(Boolean).length;

  if (asymCount > 0 && rawY.length === N + asymCount) {
    let cursor = 0;
    for (let i = 0; i < N; i += 1) {
      if (isAsymptoteCol[i]) {
        yLeftAtCol[i] = rawY[cursor] || '';
        yRightAtCol[i] = rawY[cursor + 1] || '';
        cursor += 2;
      } else {
        const val = rawY[cursor] || '';
        yLeftAtCol[i] = val;
        yRightAtCol[i] = val;
        cursor += 1;
      }
    }
  } else {
    for (let i = 0; i < N; i += 1) {
      const rawCell = rawY[i] || '';
      const pair = splitAsymptotePair(rawCell);
      if (pair) {
        isAsymptoteCol[i] = true;
        yLeftAtCol[i] = pair[0];
        yRightAtCol[i] = pair[1];
      } else {
        yLeftAtCol[i] = rawCell;
        yRightAtCol[i] = rawCell;
      }
    }
  }

  const dirInfos = [];
  for (let k = 0; k < N - 1; k += 1) {
    dirInfos.push(parseIntervalDirection(intervalSigns[k] || '', yRightAtCol[k], yLeftAtCol[k + 1]));
  }
  const intervalDirs = dirInfos.map((d) => d.dir);

  // Ràng buộc toán học: tại tiệm cận đứng || và hai biên vô cực, giới hạn ±∞ BẮT BUỘC khớp chiều biến thiên của dấu y'
  // (Nếu y' = +: nhánh trái tiệm cận phải -> +∞, nhánh phải xuất phát từ -∞; ngược lại với dấu -)
  for (let i = 0; i < N; i += 1) {
    if (isAsymptoteCol[i]) {
      const leftInfo = dirInfos[i - 1];
      const rightInfo = dirInfos[i];
      if (leftInfo?.explicit) {
        const leftComp = parseNumericComparable(yLeftAtCol[i]);
        if (leftComp === Number.NEGATIVE_INFINITY && leftInfo.dir === 'up') {
          yLeftAtCol[i] = '+\\infty';
        } else if (leftComp === Number.POSITIVE_INFINITY && leftInfo.dir === 'down') {
          yLeftAtCol[i] = '-\\infty';
        }
      }
      if (rightInfo?.explicit) {
        const rightComp = parseNumericComparable(yRightAtCol[i]);
        if (rightComp === Number.POSITIVE_INFINITY && rightInfo.dir === 'up') {
          yRightAtCol[i] = '-\\infty';
        } else if (rightComp === Number.NEGATIVE_INFINITY && rightInfo.dir === 'down') {
          yRightAtCol[i] = '+\\infty';
        }
      }
    } else if (i === 0 && dirInfos[0]?.explicit) {
      const comp0 = parseNumericComparable(yRightAtCol[0]);
      if (comp0 === Number.POSITIVE_INFINITY && dirInfos[0].dir === 'up') {
        yLeftAtCol[0] = '-\\infty';
        yRightAtCol[0] = '-\\infty';
      } else if (comp0 === Number.NEGATIVE_INFINITY && dirInfos[0].dir === 'down') {
        yLeftAtCol[0] = '+\\infty';
        yRightAtCol[0] = '+\\infty';
      }
    } else if (i === N - 1 && dirInfos[N - 2]?.explicit) {
      const compLast = parseNumericComparable(yLeftAtCol[N - 1]);
      if (compLast === Number.NEGATIVE_INFINITY && dirInfos[N - 2].dir === 'up') {
        yLeftAtCol[N - 1] = '+\\infty';
        yRightAtCol[N - 1] = '+\\infty';
      } else if (compLast === Number.POSITIVE_INFINITY && dirInfos[N - 2].dir === 'down') {
        yLeftAtCol[N - 1] = '-\\infty';
        yRightAtCol[N - 1] = '-\\infty';
      }
    }
  }

  return {
    N,
    xValuesRaw,
    intervalSigns,
    nodeMarks,
    isAsymptoteCol,
    yLeftAtCol,
    yRightAtCol,
    intervalDirs,
  };
}

/**
 * Chuẩn hóa dữ liệu VariationTableData (tự sửa chiều vô cực tại tiệm cận || nếu lệch dấu y') trước khi lưu hoặc vẽ.
 */
export function sanitizeVariationTableData(data: VariationTableData): VariationTableData {
  const layout = parseAndSanitizeVariationTable(data);
  if (!layout) return data;
  const { N, isAsymptoteCol, yLeftAtCol, yRightAtCol } = layout;
  const nextYValues = Array.isArray(data.y_values) ? [...data.y_values] : [];
  const asymCount = isAsymptoteCol.filter(Boolean).length;
  if (asymCount > 0 && nextYValues.length === N + asymCount) {
    let cursor = 0;
    for (let i = 0; i < N; i += 1) {
      if (isAsymptoteCol[i]) {
        nextYValues[cursor] = yLeftAtCol[i];
        nextYValues[cursor + 1] = yRightAtCol[i];
        cursor += 2;
      } else {
        nextYValues[cursor] = yLeftAtCol[i];
        cursor += 1;
      }
    }
  } else {
    for (let i = 0; i < N; i += 1) {
      nextYValues[i] = isAsymptoteCol[i]
        ? `${yLeftAtCol[i]}||${yRightAtCol[i]}`
        : yLeftAtCol[i];
    }
  }
  return {
    ...data,
    y_values: nextYValues,
  };
}

/**
 * Sinh chuỗi SVG Bảng biến thiên chuẩn SGK Việt Nam (chỉ 1 vạch dọc sau cột tiêu đề,
 * 3 đường ngang trên/giữa/dưới, vạch kép || tại điểm không xác định và mũi tên chéo ↗ ↘).
 */
export function renderVariationTableSvg(data: VariationTableData): string {
  const layout = parseAndSanitizeVariationTable(data);
  if (!layout) return '';
  const {
    N,
    xValuesRaw,
    intervalSigns,
    nodeMarks,
    isAsymptoteCol,
    yLeftAtCol,
    yRightAtCol,
    intervalDirs,
  } = layout;

  // Tính tọa độ SVG chuẩn SGK (max-w-[560px], hàng x=34, y'=34, y=96 với 3 mức cao độ Đỉnh=20, Giữa=49, Đáy=78)
  const padX = 10;
  const padY = 10;
  const labelColW = 54;
  const firstColMaxW = Math.max(
    estimateSvgMathTextWidth(formatMathSvgLabel(xValuesRaw[0]), 14),
    estimateSvgMathTextWidth(formatMathSvgLabel(yRightAtCol[0] || ''), 14)
  );
  const lastColMaxW = Math.max(
    estimateSvgMathTextWidth(formatMathSvgLabel(xValuesRaw[N - 1]), 14),
    estimateSvgMathTextWidth(formatMathSvgLabel(yLeftAtCol[N - 1] || ''), 14)
  );
  const dataInnerPad = Math.max(
    34,
    Math.ceil(Math.max(firstColMaxW, lastColMaxW) / 2) + 14
  );
  const rowXH = 34;
  const rowYpH = 34;
  const rowYH = 96;
  const boxH = rowXH + rowYpH + rowYH;

  const baseIntervalW = N <= 3 ? 104 : N === 4 ? 90 : N === 5 ? 78 : N === 6 ? 70 : 62;
  let requiredIntervalW = baseIntervalW;
  for (let k = 0; k < N - 1; k += 1) {
    const xW1 = estimateSvgMathTextWidth(formatMathSvgLabel(xValuesRaw[k]), 14);
    const xW2 = estimateSvgMathTextWidth(formatMathSvgLabel(xValuesRaw[k + 1]), 14);
    const needX = xW1 / 2 + xW2 / 2 + 18;

    const yRightW = estimateSvgMathTextWidth(formatMathSvgLabel(yRightAtCol[k]), 14);
    const yLeftW = estimateSvgMathTextWidth(formatMathSvgLabel(yLeftAtCol[k + 1]), 14);
    const leftOverhang = isAsymptoteCol[k] ? 7 + yRightW : yRightW / 2;
    const rightOverhang = isAsymptoteCol[k + 1] ? 7 + yLeftW : yLeftW / 2;
    const needY = leftOverhang + rightOverhang + 46; // 14px rút ngắn hai đầu + tối thiểu 18px mũi tên chéo

    requiredIntervalW = Math.max(requiredIntervalW, Math.ceil(Math.max(needX, needY)));
  }

  const maxAllowedDataW = 560 - padX * 2 - labelColW;
  const maxNaturalIntervalW =
    N > 1 ? Math.floor((maxAllowedDataW - dataInnerPad * 2) / (N - 1)) : baseIntervalW;
  const intervalW =
    N > 1 && requiredIntervalW <= maxNaturalIntervalW
      ? requiredIntervalW
      : Math.max(baseIntervalW, Math.min(requiredIntervalW, Math.max(58, maxNaturalIntervalW)));

  const dataWidth = dataInnerPad * 2 + (N - 1) * intervalW;
  const boxW = labelColW + dataWidth;

  const svgW = padX * 2 + boxW;
  const svgH = padY * 2 + boxH;
  const x0 = padX;
  const y0 = padY;
  const dataStartX = x0 + labelColW;
  const yRowYpTop = y0 + rowXH;
  const yRowYTop = yRowYpTop + rowYpH;
  const yBottom = y0 + boxH;

  const colX = (i: number) => dataStartX + dataInnerPad + i * intervalW;

  const xLabelHeader = 'x';
  const ypLabelHeader = formatMathSvgLabel(data.y_prime_label || "y'");
  const yLabelHeader = formatMathSvgLabel(data.y_label || 'y');

  const elements: string[] = [];

  // Khung ngoài + 1 vạch dọc duy nhất phân tách cột tiêu đề + 2 vạch ngang phân tách hàng (nét mảnh 1.2px)
  elements.push(
    `<rect x="${x0}" y="${y0}" width="${boxW}" height="${boxH}" fill="#ffffff" stroke="#1e293b" stroke-width="1.2"/>`
  );
  elements.push(
    `<line x1="${dataStartX}" y1="${y0}" x2="${dataStartX}" y2="${yBottom}" stroke="#1e293b" stroke-width="1.2"/>`
  );
  elements.push(
    `<line x1="${x0}" y1="${yRowYpTop}" x2="${x0 + boxW}" y2="${yRowYpTop}" stroke="#1e293b" stroke-width="1.2"/>`
  );
  elements.push(
    `<line x1="${x0}" y1="${yRowYTop}" x2="${x0 + boxW}" y2="${yRowYTop}" stroke="#1e293b" stroke-width="1.2"/>`
  );

  // Nhãn cột tiêu đề (x, y', y) chuẩn Times New Roman 14px, căn giữa ngang & dọc
  elements.push(
    `<text x="${x0 + labelColW / 2}" y="${(y0 + rowXH / 2 + 4.8).toFixed(1)}" text-anchor="middle" font-family="Times New Roman, serif" font-style="italic" font-size="14" fill="#0f172a">${escapeXml(xLabelHeader)}</text>`
  );
  elements.push(
    `<text x="${x0 + labelColW / 2}" y="${(yRowYpTop + rowYpH / 2 + 4.8).toFixed(1)}" text-anchor="middle" font-family="Times New Roman, serif" font-style="italic" font-size="14" fill="#0f172a">${escapeXml(ypLabelHeader)}</text>`
  );
  elements.push(
    `<text x="${x0 + labelColW / 2}" y="${(yRowYTop + rowYH / 2 + 4.8).toFixed(1)}" text-anchor="middle" font-family="Times New Roman, serif" font-style="italic" font-size="14" fill="#0f172a">${escapeXml(yLabelHeader)}</text>`
  );

  // Hàng x và ký hiệu 0 / || trên hàng y' (hai gạch đứng cách nhau đúng 4px, kéo xuyên từ y' xuống hết y)
  for (let i = 0; i < N; i += 1) {
    const cx = colX(i);
    const xText = formatMathSvgLabel(xValuesRaw[i]);
    elements.push(
      `<text x="${cx}" y="${(y0 + rowXH / 2 + 4.8).toFixed(1)}" text-anchor="middle" font-family="Times New Roman, serif" font-size="14" fill="#0f172a">${escapeXml(xText)}</text>`
    );

    if (i > 0 && i < N - 1) {
      if (isAsymptoteCol[i]) {
        elements.push(
          `<line x1="${cx - 2}" y1="${yRowYpTop}" x2="${cx - 2}" y2="${yBottom}" stroke="#1e293b" stroke-width="1.2"/>`
        );
        elements.push(
          `<line x1="${cx + 2}" y1="${yRowYpTop}" x2="${cx + 2}" y2="${yBottom}" stroke="#1e293b" stroke-width="1.2"/>`
        );
      } else {
        const markText = formatMathSvgLabel(nodeMarks[i] || '0');
        elements.push(
          `<text x="${cx}" y="${(yRowYpTop + rowYpH / 2 + 4.8).toFixed(1)}" text-anchor="middle" font-family="Times New Roman, serif" font-size="14" fill="#0f172a">${escapeXml(markText)}</text>`
        );
      }
    }
  }

  // Dấu +, - ở chính giữa từng khoảng trên hàng y'
  for (let k = 0; k < N - 1; k += 1) {
    const midX = (colX(k) + colX(k + 1)) / 2;
    const rawSign = (intervalSigns[k] || '').trim();
    const isMinus = rawSign.includes('-');
    const isPlus = rawSign.includes('+');
    const signDisplay = isMinus && !isPlus ? '−' : isPlus && !isMinus ? '+' : formatMathSvgLabel(rawSign);
    if (signDisplay) {
      elements.push(
        `<text x="${midX}" y="${(yRowYpTop + rowYpH / 2 + 4.8).toFixed(1)}" text-anchor="middle" font-family="Times New Roman, serif" font-size="14" fill="#0f172a">${escapeXml(signDisplay)}</text>`
      );
    }
  }

  // 3 mức cao độ chuẩn SGK trong hàng y = 96px: ĐỈNH = 20px, GIỮA = 49px, ĐÁY = 78px
  const yPeak = yRowYTop + 20;
  const yMid = yRowYTop + 49;
  const yValley = yRowYTop + 78;
  const yCenterToBaseline = (centerY: number) => centerY + 4.8;

  const yRightCenterAtCol: number[] = new Array(N).fill(yMid);
  const yLeftCenterAtCol: number[] = new Array(N).fill(yMid);

  // Bước 1: Đặt vị trí các cột bên trong (cực trị / điểm uốn / tiệm cận đứng ||)
  for (let i = 0; i < N; i += 1) {
    if (isAsymptoteCol[i]) {
      const prevDir = i > 0 ? intervalDirs[i - 1] : 'up';
      const nextDir = i < N - 1 ? intervalDirs[i] : 'up';
      const leftComp = parseNumericComparable(yLeftAtCol[i]);
      const rightComp = parseNumericComparable(yRightAtCol[i]);
      yLeftCenterAtCol[i] =
        leftComp === Number.POSITIVE_INFINITY
          ? yPeak
          : leftComp === Number.NEGATIVE_INFINITY
            ? yValley
            : prevDir === 'up'
              ? yPeak
              : yValley;
      yRightCenterAtCol[i] =
        rightComp === Number.POSITIVE_INFINITY
          ? yPeak
          : rightComp === Number.NEGATIVE_INFINITY
            ? yValley
            : nextDir === 'up'
              ? yValley
              : yPeak;
    } else if (i > 0 && i < N - 1) {
      const leftDir = intervalDirs[i - 1];
      const rightDir = intervalDirs[i];
      const comp = parseNumericComparable(yLeftAtCol[i]);
      let cy = yMid;
      if (comp === Number.POSITIVE_INFINITY) cy = yPeak;
      else if (comp === Number.NEGATIVE_INFINITY) cy = yValley;
      else if (leftDir === 'up' && rightDir === 'down') cy = yPeak;
      else if (leftDir === 'down' && rightDir === 'up') cy = yValley;
      else cy = yMid;
      yLeftCenterAtCol[i] = cy;
      yRightCenterAtCol[i] = cy;
    }
  }

  // Bước 2: Đặt hai cột biên (i = 0 và i = N - 1), dùng yMid khi đầu kia là ±∞ hoặc cực trị Đỉnh/Đáy
  if (N >= 2) {
    // Cột trái i = 0
    if (!isAsymptoteCol[0]) {
      const comp0 = parseNumericComparable(yRightAtCol[0]);
      const dir0 = intervalDirs[0];
      const rightPartnerComp = parseNumericComparable(yLeftAtCol[1]);
      const partnerIsInfOrPeakValley =
        N > 2
          ? yLeftCenterAtCol[1] === yPeak || yLeftCenterAtCol[1] === yValley
          : rightPartnerComp === Number.POSITIVE_INFINITY || rightPartnerComp === Number.NEGATIVE_INFINITY;

      let cy0 = yMid;
      if (comp0 === Number.POSITIVE_INFINITY) {
        cy0 = yPeak;
      } else if (comp0 === Number.NEGATIVE_INFINITY) {
        cy0 = yValley;
      } else if (dir0 === 'up') {
        cy0 =
          partnerIsInfOrPeakValley && (N > 2 ? yLeftCenterAtCol[1] === yPeak : rightPartnerComp === Number.POSITIVE_INFINITY)
            ? yMid
            : yValley;
      } else {
        cy0 =
          partnerIsInfOrPeakValley && (N > 2 ? yLeftCenterAtCol[1] === yValley : rightPartnerComp === Number.NEGATIVE_INFINITY)
            ? yMid
            : yPeak;
      }
      yLeftCenterAtCol[0] = cy0;
      yRightCenterAtCol[0] = cy0;
    }

    // Cột phải i = N - 1
    const last = N - 1;
    if (!isAsymptoteCol[last]) {
      const compLast = parseNumericComparable(yLeftAtCol[last]);
      const dirLast = intervalDirs[N - 2];
      const leftPartnerY = yRightCenterAtCol[N - 2];
      const leftPartnerIsExtremum = leftPartnerY === yPeak || leftPartnerY === yValley;

      let cyLast = yMid;
      if (compLast === Number.POSITIVE_INFINITY) {
        cyLast = yPeak;
      } else if (compLast === Number.NEGATIVE_INFINITY) {
        cyLast = yValley;
      } else if (dirLast === 'up') {
        // Nếu đầu trái ở mức ĐÁY (yValley), đặt biên phải ở mức GIỮA (yMid) khi có ±∞/cực tiểu, hoặc ĐỈNH nếu đầu trái là GIỮA
        cyLast = leftPartnerIsExtremum && leftPartnerY === yValley ? yMid : yPeak;
      } else {
        // Nếu đầu trái ở mức ĐỈNH (yPeak), đặt biên phải ở mức GIỮA (yMid) khi có +∞/cực đại, hoặc ĐÁY nếu đầu trái là GIỮA
        cyLast = leftPartnerIsExtremum && leftPartnerY === yPeak ? yMid : yValley;
      }
      yLeftCenterAtCol[last] = cyLast;
      yRightCenterAtCol[last] = cyLast;
    }
  }

  // Bước 3: Ràng buộc cứng — CẤM mũi tên ngang (yStart !== yEnd) & ép đúng dấu y' trên từng khoảng
  for (let k = 0; k < N - 1; k += 1) {
    const dir = intervalDirs[k];
    const startY = yRightCenterAtCol[k];
    const endY = yLeftCenterAtCol[k + 1];
    if (dir === 'up' && !(startY > endY)) {
      if (endY <= yPeak + 1) {
        yRightCenterAtCol[k] = yMid;
        if (!isAsymptoteCol[k]) yLeftCenterAtCol[k] = yMid;
      } else if (startY >= yValley - 1) {
        yLeftCenterAtCol[k + 1] = yMid;
        if (!isAsymptoteCol[k + 1]) yRightCenterAtCol[k + 1] = yMid;
      } else {
        yRightCenterAtCol[k] = yValley;
        yLeftCenterAtCol[k + 1] = yPeak;
        if (!isAsymptoteCol[k]) yLeftCenterAtCol[k] = yValley;
        if (!isAsymptoteCol[k + 1]) yRightCenterAtCol[k + 1] = yPeak;
      }
    } else if (dir === 'down' && !(startY < endY)) {
      if (endY >= yValley - 1) {
        yRightCenterAtCol[k] = yMid;
        if (!isAsymptoteCol[k]) yLeftCenterAtCol[k] = yMid;
      } else if (startY <= yPeak + 1) {
        yLeftCenterAtCol[k + 1] = yMid;
        if (!isAsymptoteCol[k + 1]) yRightCenterAtCol[k + 1] = yMid;
      } else {
        yRightCenterAtCol[k] = yPeak;
        yLeftCenterAtCol[k + 1] = yValley;
        if (!isAsymptoteCol[k]) yLeftCenterAtCol[k] = yPeak;
        if (!isAsymptoteCol[k + 1]) yRightCenterAtCol[k + 1] = yValley;
      }
    }
  }

  // Xuất các nhãn giá trị hàng y theo cao độ chuẩn Đỉnh / Giữa / Đáy đã kiểm định
  for (let i = 0; i < N; i += 1) {
    const cx = colX(i);
    if (isAsymptoteCol[i]) {
      const leftLabel = formatMathSvgLabel(yLeftAtCol[i]);
      const rightLabel = formatMathSvgLabel(yRightAtCol[i]);
      if (leftLabel) {
        elements.push(
          `<text x="${cx - 7}" y="${yCenterToBaseline(yLeftCenterAtCol[i]).toFixed(1)}" text-anchor="end" font-family="Times New Roman, serif" font-size="14" fill="#0f172a">${escapeXml(leftLabel)}</text>`
        );
      }
      if (rightLabel) {
        elements.push(
          `<text x="${cx + 7}" y="${yCenterToBaseline(yRightCenterAtCol[i]).toFixed(1)}" text-anchor="start" font-family="Times New Roman, serif" font-size="14" fill="#0f172a">${escapeXml(rightLabel)}</text>`
        );
      }
    } else {
      const label = formatMathSvgLabel(yLeftAtCol[i]);
      if (label) {
        elements.push(
          `<text x="${cx}" y="${yCenterToBaseline(yLeftCenterAtCol[i]).toFixed(1)}" text-anchor="middle" font-family="Times New Roman, serif" font-size="14" fill="#0f172a">${escapeXml(label)}</text>`
        );
      }
    }
  }

  // Bước 4: Vẽ các mũi tên chéo ↗ / ↘ mảnh 1.3px, rút ngắn >= 14px từ tâm chữ hai đầu
  for (let k = 0; k < N - 1; k += 1) {
    const dir = intervalDirs[k];
    const leftLabel = formatMathSvgLabel(yRightAtCol[k]);
    const rightLabel = formatMathSvgLabel(yLeftAtCol[k + 1]);
    const leftW = leftLabel ? estimateSvgMathTextWidth(leftLabel, 14) : 0;
    const rightW = rightLabel ? estimateSvgMathTextWidth(rightLabel, 14) : 0;

    const xStartCenter = isAsymptoteCol[k] ? colX(k) + 7 + leftW / 2 : colX(k);
    const xEndCenter = isAsymptoteCol[k + 1] ? colX(k + 1) - 7 - rightW / 2 : colX(k + 1);

    let yStartCenter = yRightCenterAtCol[k];
    let yEndCenter = yLeftCenterAtCol[k + 1];
    // Đảm bảo tuyệt đối không bao giờ xảy ra mũi tên ngang yStart === yEnd
    if (dir === 'up' && yStartCenter <= yEndCenter) {
      yStartCenter = yValley;
      yEndCenter = yPeak;
    } else if (dir === 'down' && yStartCenter >= yEndCenter) {
      yStartCenter = yPeak;
      yEndCenter = yValley;
    }

    const dx = xEndCenter - xStartCenter;
    const dy = yEndCenter - yStartCenter;
    const dist = Math.hypot(dx, dy);
    if (dist < 20) continue;

    const ux = dx / dist;
    const uy = dy / dist;

    let trimStart = Math.max(14, leftW / 2 + 10);
    let trimEnd = Math.max(14, rightW / 2 + 10);
    if (dist - trimStart - trimEnd < 18) {
      const budget = Math.max(0, dist - 18);
      const scale = budget / Math.max(1, trimStart + trimEnd);
      trimStart = Math.max(12, trimStart * scale);
      trimEnd = Math.max(12, trimEnd * scale);
    }

    const startX = xStartCenter + ux * trimStart;
    const startY = yStartCenter + uy * trimStart;
    const endX = xEndCenter - ux * trimEnd;
    const endY = yEndCenter - uy * trimEnd;

    if (endX - startX >= 10 && startY !== endY) {
      elements.push(
        `<line x1="${startX.toFixed(1)}" y1="${startY.toFixed(1)}" x2="${endX.toFixed(1)}" y2="${endY.toFixed(1)}" stroke="#1e293b" stroke-width="1.3" marker-end="url(#vt-arrow)"/>`
      );
    }
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${svgW} ${svgH}" width="${svgW}" height="${svgH}">
  <defs>
    <marker id="vt-arrow" markerWidth="7" markerHeight="6" refX="6" refY="3" orient="auto" markerUnits="userSpaceOnUse">
      <path d="M0,0.6 L6.5,3 L0,5.4 L1.4,3 z" fill="#1e293b"/>
    </marker>
  </defs>
  <rect x="0" y="0" width="${svgW}" height="${svgH}" fill="#ffffff"/>
  ${elements.join('\n  ')}
</svg>`;
}

// ============================================================================
// Safe Recursive-Descent Math Expression Parser & Graph SVG Builder
// ============================================================================

type MathToken =
  | { kind: 'num'; val: number }
  | { kind: 'id'; val: string }
  | { kind: 'op'; val: string }
  | { kind: 'lparen' }
  | { kind: 'rparen' };

function preprocessExpressionForTokens(rawExpr: string): string {
  let s = rawExpr.trim();
  s = s.replace(/^[a-zA-Z]\s*(?:\([^)]*\))?\s*=\s*/, '');
  s = s.replace(/^\$+|\$+$/g, '').trim();
  for (let i = 0; i < 3; i += 1) {
    s = s.replace(/\\(?:d|t)?frac\{([^{}]+)\}\{([^{}]+)\}/g, '(($1)/($2))');
  }
  s = s
    .replace(/\\sqrt\{([^{}]+)\}/g, 'sqrt($1)')
    .replace(/\\left\s*/g, '')
    .replace(/\\right\s*/g, '')
    .replace(/\\cdot/g, '*')
    .replace(/\\times/g, '*')
    .replace(/\\ln\b/g, 'ln')
    .replace(/\\log_(\d+)\{([^{}]+)\}/g, '(ln($2)/ln($1))')
    .replace(/\\log\b/g, 'log')
    .replace(/\\sin\b/g, 'sin')
    .replace(/\\cos\b/g, 'cos')
    .replace(/\\tan\b/g, 'tan')
    .replace(/\\pi\b/g, 'pi')
    .replace(/\\exp\b/g, 'exp')
    .replace(/\{/g, '(')
    .replace(/\}/g, ')')
    .replace(/−/g, '-');
  return s;
}

function tokenizeExpression(rawExpr: string): MathToken[] {
  const s = preprocessExpressionForTokens(rawExpr);
  const tokens: MathToken[] = [];
  let i = 0;

  while (i < s.length) {
    const ch = s[i];
    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }
    if (/[0-9.]/.test(ch)) {
      let numStr = '';
      while (i < s.length && /[0-9.]/.test(s[i])) {
        numStr += s[i];
        i += 1;
      }
      const val = Number(numStr);
      if (!Number.isFinite(val)) return [];
      tokens.push({ kind: 'num', val });
      continue;
    }
    if (/[a-zA-Z]/.test(ch)) {
      let id = '';
      while (i < s.length && /[a-zA-Z0-9_]/.test(s[i])) {
        id += s[i];
        i += 1;
      }
      tokens.push({ kind: 'id', val: id.toLowerCase() });
      continue;
    }
    if (ch === '(') {
      tokens.push({ kind: 'lparen' });
      i += 1;
      continue;
    }
    if (ch === ')') {
      tokens.push({ kind: 'rparen' });
      i += 1;
      continue;
    }
    if ('+-*/^'.includes(ch)) {
      tokens.push({ kind: 'op', val: ch });
      i += 1;
      continue;
    }
    i += 1;
  }

  // Chèn phép nhân ngầm định (2x, 3(x-1), (x-1)(x+2), x(x+1))
  const expanded: MathToken[] = [];
  const fnNames = new Set(['sin', 'cos', 'tan', 'sqrt', 'abs', 'ln', 'log', 'log2', 'log10', 'exp']);
  for (let k = 0; k < tokens.length; k += 1) {
    const cur = tokens[k];
    const prev = expanded[expanded.length - 1];
    if (prev) {
      const prevIsVal =
        prev.kind === 'num' ||
        prev.kind === 'rparen' ||
        (prev.kind === 'id' && !fnNames.has(prev.val));
      const curStartsVal =
        cur.kind === 'num' || cur.kind === 'lparen' || cur.kind === 'id';
      if (prevIsVal && curStartsVal) {
        expanded.push({ kind: 'op', val: '*' });
      }
    }
    expanded.push(cur);
  }

  return expanded;
}

export function evaluateMathExpression(rawExpr: string, xVal: number): number | null {
  const tokens = tokenizeExpression(rawExpr);
  if (tokens.length === 0) return null;

  let pos = 0;
  const peek = () => tokens[pos];
  const consume = () => tokens[pos++];

  const parseExpr = (): number => {
    let left = parseTerm();
    while (peek()?.kind === 'op' && (peek() as { val: string }).val.match(/^[+-]$/)) {
      const op = (consume() as { val: string }).val;
      const right = parseTerm();
      left = op === '+' ? left + right : left - right;
    }
    return left;
  };

  const parseTerm = (): number => {
    let left = parseUnary();
    while (peek()?.kind === 'op' && (peek() as { val: string }).val.match(/^[*/]$/)) {
      const op = (consume() as { val: string }).val;
      const right = parseUnary();
      left = op === '*' ? left * right : left / right;
    }
    return left;
  };

  const parseUnary = (): number => {
    if (peek()?.kind === 'op') {
      const op = (peek() as { val: string }).val;
      if (op === '+' || op === '-') {
        consume();
        const v = parseUnary();
        return op === '-' ? -v : v;
      }
    }
    return parsePower();
  };

  const parsePower = (): number => {
    const base = parsePrimary();
    if (peek()?.kind === 'op' && (peek() as { val: string }).val === '^') {
      consume();
      const exp = parseUnary();
      return Math.pow(base, exp);
    }
    return base;
  };

  const parsePrimary = (): number => {
    const tok = peek();
    if (!tok) return Number.NaN;
    if (tok.kind === 'num') {
      consume();
      return tok.val;
    }
    if (tok.kind === 'lparen') {
      consume();
      const val = parseExpr();
      if (peek()?.kind === 'rparen') consume();
      return val;
    }
    if (tok.kind === 'id') {
      consume();
      if (tok.val === 'x') return xVal;
      if (tok.val === 'pi') return Math.PI;
      if (tok.val === 'e') return Math.E;
      if (peek()?.kind === 'lparen') {
        consume();
        const arg = parseExpr();
        if (peek()?.kind === 'rparen') consume();
        switch (tok.val) {
          case 'sin':
            return Math.sin(arg);
          case 'cos':
            return Math.cos(arg);
          case 'tan':
            return Math.tan(arg);
          case 'sqrt':
            return Math.sqrt(arg);
          case 'abs':
            return Math.abs(arg);
          case 'ln':
            return Math.log(arg);
          case 'log':
          case 'log10':
            return Math.log10(arg);
          case 'log2':
            return Math.log2(arg);
          case 'exp':
            return Math.exp(arg);
          default:
            return Number.NaN;
        }
      }
      return Number.NaN;
    }
    return Number.NaN;
  };

  try {
    const result = parseExpr();
    return Number.isFinite(result) ? result : null;
  } catch {
    return null;
  }
}

function chooseNiceTickStep(span: number): number {
  if (span <= 4) return 1;
  if (span <= 10) return 1;
  if (span <= 20) return 2;
  if (span <= 50) return 5;
  return 10;
}

function formatTickNum(v: number): string {
  const rounded = Math.round(v * 100) / 100;
  return Number.isInteger(rounded) ? String(rounded) : String(rounded).replace('.', ',');
}

/**
 * Sinh chuỗi SVG Đồ thị hàm số chuẩn hệ trục tọa độ Oxy (có mũi tên trục, vạch chia,
 * đường tiệm cận nét đứt, nét đứt gióng điểm cực trị/đặc biệt và đường cong mượt).
 */
function estimateSvgMathTextWidth(txt: string, fontSize = 14): number {
  let w = 0;
  for (const ch of txt) {
    if (ch === '∞' || ch === 'W' || ch === 'M') w += fontSize * 0.74;
    else if (ch === '√') w += fontSize * 0.6;
    else if ('−+='.includes(ch)) w += fontSize * 0.56;
    else if (".,/'|!iIl1 ".includes(ch)) w += fontSize * 0.36;
    else w += fontSize * 0.53;
  }
  return Math.max(fontSize * 0.55, w);
}

/**
 * Render Đồ thị hàm số y = f(x) ra SVG chuẩn SGK 300x300 (hệ trục Oxy thanh thoát,
 * chỉ chia vạch tại điểm đặc biệt, tự động tránh đè đường cong và nét đứt).
 */
export function renderFunctionGraphSvg(data: FunctionGraphData): string {
  const expr = String(data?.expression || '').trim();
  if (!expr) return '';

  const keyPoints = Array.isArray(data.key_points)
    ? data.key_points.filter(
        (pt) => pt && Number.isFinite(Number(pt.x)) && Number.isFinite(Number(pt.y))
      )
    : [];

  let xMin = Number.isFinite(Number(data.x_min)) ? Number(data.x_min) : -4;
  let xMax = Number.isFinite(Number(data.x_max)) ? Number(data.x_max) : 4;
  let yMin = Number.isFinite(Number(data.y_min)) ? Number(data.y_min) : -4;
  let yMax = Number.isFinite(Number(data.y_max)) ? Number(data.y_max) : 5;

  if (xMax <= xMin) {
    xMin = -4;
    xMax = 4;
  }
  if (yMax <= yMin) {
    yMin = -4;
    yMax = 5;
  }

  for (const kp of keyPoints) {
    const kx = Number(kp.x);
    const ky = Number(kp.y);
    if (kx <= xMin) xMin = Math.floor(kx) - 1;
    if (kx >= xMax) xMax = Math.ceil(kx) + 1;
    if (ky <= yMin) yMin = Math.floor(ky) - 1;
    if (ky >= yMax) yMax = Math.ceil(ky) + 1;
  }

  const svgW = 320;
  const svgH = 320;
  const pad = { left: 32, right: 30, top: 30, bottom: 28 };
  const plotW = svgW - pad.left - pad.right;
  const plotH = svgH - pad.top - pad.bottom;

  const toPxX = (x: number) => pad.left + ((x - xMin) / (xMax - xMin)) * plotW;
  const toPxY = (y: number) => pad.top + ((yMax - y) / (yMax - yMin)) * plotH;

  const elements: string[] = [];

  // Trục Ox, Oy nét mảnh 1.2px màu #334155 với mũi tên nhọn thanh thoát ở đầu dương
  const xAxisInView = yMin <= 0 && yMax >= 0;
  const yAxisInView = xMin <= 0 && xMax >= 0;
  const axisY = xAxisInView ? toPxY(0) : pad.top + plotH;
  const axisX = yAxisInView ? toPxX(0) : pad.left;

  elements.push(
    `<line x1="${pad.left - 10}" y1="${axisY.toFixed(1)}" x2="${pad.left + plotW + 14}" y2="${axisY.toFixed(1)}" stroke="#334155" stroke-width="1.2" marker-end="url(#fg-arrow)"/>`
  );
  elements.push(
    `<line x1="${axisX.toFixed(1)}" y1="${pad.top + plotH + 10}" x2="${axisX.toFixed(1)}" y2="${pad.top - 14}" stroke="#334155" stroke-width="1.2" marker-end="url(#fg-arrow)"/>`
  );

  // Ghi nhận vùng chiếm chỗ của nhãn x, y, O để tránh đè nhãn số
  interface BBox {
    x1: number;
    y1: number;
    x2: number;
    y2: number;
  }
  const placedLabelBoxes: BBox[] = [];

  const xAxisLblX = Math.min(svgW - 12, pad.left + plotW + 16);
  const xAxisLblY = axisY + 4;
  elements.push(
    `<text x="${xAxisLblX.toFixed(1)}" y="${xAxisLblY.toFixed(1)}" font-family="Times New Roman, serif" font-style="italic" font-size="14" fill="#0f172a">x</text>`
  );
  placedLabelBoxes.push({ x1: xAxisLblX - 1, y1: xAxisLblY - 11, x2: xAxisLblX + 10, y2: xAxisLblY + 2 });

  const yAxisLblX = Math.min(svgW - 14, axisX + 8);
  const yAxisLblY = Math.max(14, pad.top - 9);
  elements.push(
    `<text x="${yAxisLblX.toFixed(1)}" y="${yAxisLblY.toFixed(1)}" font-family="Times New Roman, serif" font-style="italic" font-size="14" fill="#0f172a">y</text>`
  );
  placedLabelBoxes.push({ x1: yAxisLblX - 1, y1: yAxisLblY - 11, x2: yAxisLblX + 10, y2: yAxisLblY + 3 });

  // Tiệm cận đứng / ngang / xiên nét đứt mảnh stroke-dasharray="4,3" màu #64748b
  const clippedElements: string[] = [];
  const dashedSegments: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];

  const asymptotesX = Array.isArray(data.asymptotes_x) ? data.asymptotes_x : [];
  for (const ax of asymptotesX) {
    const val = Number(ax);
    if (!Number.isFinite(val) || val < xMin || val > xMax) continue;
    const px = toPxX(val);
    clippedElements.push(
      `<line x1="${px.toFixed(1)}" y1="${pad.top}" x2="${px.toFixed(1)}" y2="${pad.top + plotH}" stroke="#64748b" stroke-width="1.2" stroke-dasharray="4,3"/>`
    );
    dashedSegments.push({ x1: px, y1: pad.top, x2: px, y2: pad.top + plotH });
  }

  const asymptotesY = Array.isArray(data.asymptotes_y) ? data.asymptotes_y : [];
  for (const ay of asymptotesY) {
    const val = Number(ay);
    if (!Number.isFinite(val) || val < yMin || val > yMax) continue;
    const py = toPxY(val);
    clippedElements.push(
      `<line x1="${pad.left}" y1="${py.toFixed(1)}" x2="${pad.left + plotW}" y2="${py.toFixed(1)}" stroke="#64748b" stroke-width="1.2" stroke-dasharray="4,3"/>`
    );
    dashedSegments.push({ x1: pad.left, y1: py, x2: pad.left + plotW, y2: py });
  }

  if (data.oblique_asymptote) {
    const yL = evaluateMathExpression(data.oblique_asymptote, xMin);
    const yR = evaluateMathExpression(data.oblique_asymptote, xMax);
    if (yL !== null && yR !== null) {
      const lx1 = toPxX(xMin);
      const ly1 = toPxY(yL);
      const lx2 = toPxX(xMax);
      const ly2 = toPxY(yR);
      clippedElements.push(
        `<line x1="${lx1.toFixed(1)}" y1="${ly1.toFixed(1)}" x2="${lx2.toFixed(1)}" y2="${ly2.toFixed(1)}" stroke="#64748b" stroke-width="1.2" stroke-dasharray="4,3"/>`
      );
      dashedSegments.push({ x1: lx1, y1: ly1, x2: lx2, y2: ly2 });
    }
  }

  // Vẽ đường cong hàm số y = f(x) màu #0f172a nét 1.8px với tự động ngắt nhánh tại tiệm cận
  const samples = 480;
  const stepX = (xMax - xMin) / samples;
  const ySpan = yMax - yMin;
  const yPadMargin = ySpan * 0.45;
  const segments: Array<Array<[number, number]>> = [];
  let currentSeg: Array<[number, number]> = [];
  let prevY: number | null = null;

  for (let s = 0; s <= samples; s += 1) {
    const x = xMin + s * stepX;
    const nearAsym = asymptotesX.some(
      (ax) => Math.abs(x - Number(ax)) < stepX * 1.35
    );
    const y = nearAsym ? null : evaluateMathExpression(expr, x);

    if (y === null || !Number.isFinite(y) || y < yMin - yPadMargin || y > yMax + yPadMargin) {
      if (currentSeg.length > 1) segments.push(currentSeg);
      currentSeg = [];
      prevY = null;
      continue;
    }

    if (
      prevY !== null &&
      (Math.abs(y - prevY) > ySpan * 1.1 ||
        (prevY * y < 0 && Math.abs(y - prevY) > ySpan * 0.72))
    ) {
      if (currentSeg.length > 1) segments.push(currentSeg);
      currentSeg = [];
    }

    currentSeg.push([toPxX(x), toPxY(y)]);
    prevY = y;
  }
  if (currentSeg.length > 1) {
    segments.push(currentSeg);
  }

  const curvePxPoints: Array<[number, number]> = [];
  for (const seg of segments) {
    for (let idx = 0; idx < seg.length; idx += 1) {
      const [px, py] = seg[idx];
      if (px >= pad.left - 4 && px <= pad.left + plotW + 4 && py >= pad.top - 4 && py <= pad.top + plotH + 4) {
        curvePxPoints.push([px, py]);
      }
      if (idx + 1 < seg.length) {
        const [nx, ny] = seg[idx + 1];
        const dist = Math.hypot(nx - px, ny - py);
        if (dist > 3.5) {
          const steps = Math.min(20, Math.ceil(dist / 3));
          for (let k = 1; k < steps; k += 1) {
            const t = k / steps;
            curvePxPoints.push([px + (nx - px) * t, py + (ny - py) * t]);
          }
        }
      }
    }
    const d = seg
      .map((pt, idx) => `${idx === 0 ? 'M' : 'L'}${pt[0].toFixed(2)},${pt[1].toFixed(2)}`)
      .join(' ');
    clippedElements.push(
      `<path d="${d}" fill="none" stroke="#0f172a" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>`
    );
  }

  elements.push(`<g clip-path="url(#fg-clip)">${clippedElements.join('\n  ')}</g>`);

  // Gióng nét đứt & chấm tròn tại các điểm đặc biệt (cực trị, giao trục)
  for (const kp of keyPoints) {
    const kx = Number(kp.x);
    const ky = Number(kp.y);
    const px = toPxX(kx);
    const py = toPxY(ky);
    const drawDashed = kp.dashed_to_axes !== false;

    if (drawDashed && Math.abs(kx) > 1e-6 && Math.abs(ky) > 1e-6) {
      if (xAxisInView) {
        elements.push(
          `<line x1="${px.toFixed(1)}" y1="${py.toFixed(1)}" x2="${px.toFixed(1)}" y2="${axisY.toFixed(1)}" stroke="#64748b" stroke-width="1" stroke-dasharray="4,3"/>`
        );
        dashedSegments.push({ x1: px, y1: py, x2: px, y2: axisY });
      }
      if (yAxisInView) {
        elements.push(
          `<line x1="${px.toFixed(1)}" y1="${py.toFixed(1)}" x2="${axisX.toFixed(1)}" y2="${py.toFixed(1)}" stroke="#64748b" stroke-width="1" stroke-dasharray="4,3"/>`
        );
        dashedSegments.push({ x1: px, y1: py, x2: axisX, y2: py });
      }
    }

    elements.push(
      `<circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="3.1" fill="#dc2626" stroke="#ffffff" stroke-width="1"/>`
    );
  }

  // Bộ đặt nhãn số chống va chạm: tuyệt đối không để đường cong hay nét đứt đè lên chữ số
  const boxOverlaps = (a: BBox, b: BBox, margin = 1.5) =>
    a.x1 < b.x2 + margin && a.x2 > b.x1 - margin && a.y1 < b.y2 + margin && a.y2 > b.y1 - margin;

  const segmentHitsBox = (
    seg: { x1: number; y1: number; x2: number; y2: number },
    box: BBox
  ): boolean => {
    const minSx = Math.min(seg.x1, seg.x2);
    const maxSx = Math.max(seg.x1, seg.x2);
    const minSy = Math.min(seg.y1, seg.y2);
    const maxSy = Math.max(seg.y1, seg.y2);
    if (maxSx < box.x1 || minSx > box.x2 || maxSy < box.y1 || minSy > box.y2) return false;
    const steps = Math.max(8, Math.ceil(Math.hypot(seg.x2 - seg.x1, seg.y2 - seg.y1) / 4));
    for (let s = 0; s <= steps; s += 1) {
      const t = s / steps;
      const sx = seg.x1 + (seg.x2 - seg.x1) * t;
      const sy = seg.y1 + (seg.y2 - seg.y1) * t;
      if (sx >= box.x1 && sx <= box.x2 && sy >= box.y1 && sy <= box.y2) {
        return true;
      }
    }
    return false;
  };

  interface LabelCandidate {
    x: number;
    y: number;
    anchor: 'start' | 'middle' | 'end';
    bias: number;
  }

  const placeNonOverlappingAxisLabel = (
    labelText: string,
    candidates: LabelCandidate[],
    fontSize = 11.5,
    fillColor = '#0f172a',
    italic = false
  ) => {
    const w = estimateSvgMathTextWidth(labelText, fontSize);
    let best: { cand: LabelCandidate; box: BBox; score: number } | null = null;

    for (const cand of candidates) {
      const x1 =
        cand.anchor === 'middle'
          ? cand.x - w / 2
          : cand.anchor === 'end'
            ? cand.x - w
            : cand.x;
      const x2 = x1 + w;
      const y1 = cand.y - 9.5;
      const y2 = cand.y + 1.5;
      const box: BBox = { x1, y1, x2, y2 };

      let score = cand.bias;
      if (x1 < 3 || x2 > svgW - 3 || y1 < 3 || y2 > svgH - 3) {
        score += 10000;
      }
      for (const prev of placedLabelBoxes) {
        if (boxOverlaps(box, prev, 2)) score += 600;
      }
      // Không đè lên trục Ox hoặc trục Oy
      if (xAxisInView && y1 - 1 <= axisY && y2 + 1 >= axisY) score += 400;
      if (yAxisInView && x1 - 1 <= axisX && x2 + 1 >= axisX) score += 400;

      // Không để đường cong đồ thị đè lên nhãn số
      const curvePadBox: BBox = { x1: x1 - 2.5, y1: y1 - 2.5, x2: x2 + 2.5, y2: y2 + 2.5 };
      for (const [cx, cy] of curvePxPoints) {
        if (cx >= curvePadBox.x1 && cx <= curvePadBox.x2 && cy >= curvePadBox.y1 && cy <= curvePadBox.y2) {
          score += 320;
          break;
        }
      }

      // Không để nét đứt gióng tọa độ hoặc đường tiệm cận cắt ngang chữ số
      const dashPadBox: BBox = { x1: x1 - 2, y1: y1 - 2, x2: x2 + 2, y2: y2 + 2 };
      for (const seg of dashedSegments) {
        if (segmentHitsBox(seg, dashPadBox)) {
          score += 260;
        }
      }

      if (!best || score < best.score) {
        best = { cand, box, score };
      }
    }

    if (best) {
      placedLabelBoxes.push(best.box);
      const italicAttr = italic ? ' font-style="italic"' : '';
      elements.push(
        `<text x="${best.cand.x.toFixed(1)}" y="${best.cand.y.toFixed(1)}" text-anchor="${best.cand.anchor}" font-family="Times New Roman, serif"${italicAttr} font-size="${fontSize}" fill="${fillColor}" paint-order="stroke fill" stroke="#ffffff" stroke-width="3" stroke-linejoin="round">${escapeXml(labelText)}</text>`
      );
    }
  };

  if (xAxisInView && yAxisInView) {
    // Chữ O ưu tiên góc dưới-trái gốc tọa độ, tự dời sang góc khác nếu bị đồ thị hoặc tiệm cận cắt qua
    placeNonOverlappingAxisLabel(
      'O',
      [
        { x: axisX - 6, y: axisY + 15, anchor: 'end', bias: 0 },
        { x: axisX + 6, y: axisY + 15, anchor: 'start', bias: 4 },
        { x: axisX - 6, y: axisY - 6, anchor: 'end', bias: 6 },
        { x: axisX + 6, y: axisY - 6, anchor: 'start', bias: 10 },
      ],
      14,
      '#0f172a',
      true
    );
  }

  // Thu thập điểm đặc biệt (cực trị, giao trục, tiệm cận) — KHÔNG rải nhãn dày đặc
  const labeledX = new Set<string>(['0']);
  const labeledY = new Set<string>(['0']);

  const xTickSpecs: Array<{ val: number; preferAbove: boolean; isAsym: boolean }> = [];
  const yTickSpecs: Array<{ val: number; preferRight: boolean; isAsym: boolean }> = [];

  for (const kp of keyPoints) {
    const kx = Number(kp.x);
    const ky = Number(kp.y);
    if (Math.abs(kx) > 1e-6) {
      const lbl = formatTickNum(kx);
      if (!labeledX.has(lbl)) {
        labeledX.add(lbl);
        xTickSpecs.push({ val: kx, preferAbove: ky < -1e-6, isAsym: false });
      }
    }
    if (Math.abs(ky) > 1e-6) {
      const lbl = formatTickNum(ky);
      if (!labeledY.has(lbl)) {
        labeledY.add(lbl);
        yTickSpecs.push({ val: ky, preferRight: kx < -1e-6, isAsym: false });
      }
    }
  }

  for (const ax of asymptotesX) {
    const val = Number(ax);
    if (!Number.isFinite(val) || Math.abs(val) <= 1e-6 || val < xMin || val > xMax) continue;
    const lbl = formatTickNum(val);
    if (!labeledX.has(lbl)) {
      labeledX.add(lbl);
      xTickSpecs.push({ val, preferAbove: false, isAsym: true });
    }
  }

  for (const ay of asymptotesY) {
    const val = Number(ay);
    if (!Number.isFinite(val) || Math.abs(val) <= 1e-6 || val < yMin || val > yMax) continue;
    const lbl = formatTickNum(val);
    if (!labeledY.has(lbl)) {
      labeledY.add(lbl);
      yTickSpecs.push({ val, preferRight: false, isAsym: true });
    }
  }

  for (const spec of xTickSpecs) {
    if (!xAxisInView) continue;
    const px = toPxX(spec.val);
    if (px < pad.left - 2 || px > pad.left + plotW + 2) continue;
    const lbl = formatTickNum(spec.val);
    elements.push(
      `<line x1="${px.toFixed(1)}" y1="${(axisY - 2.5).toFixed(1)}" x2="${px.toFixed(1)}" y2="${(axisY + 2.5).toFixed(1)}" stroke="#334155" stroke-width="1.1"/>`
    );
    const candidates: LabelCandidate[] = spec.isAsym
      ? [
          { x: px + 5, y: axisY + 14.5, anchor: 'start', bias: 0 },
          { x: px - 5, y: axisY + 14.5, anchor: 'end', bias: 2 },
          { x: px + 5, y: axisY - 6, anchor: 'start', bias: 4 },
          { x: px - 5, y: axisY - 6, anchor: 'end', bias: 6 },
          { x: px, y: axisY + 14.5, anchor: 'middle', bias: 10 },
          { x: px, y: axisY - 6, anchor: 'middle', bias: 12 },
        ]
      : spec.preferAbove
        ? [
            { x: px, y: axisY - 6, anchor: 'middle', bias: 0 },
            { x: px, y: axisY + 14.5, anchor: 'middle', bias: 2 },
            { x: px + 5, y: axisY - 6, anchor: 'start', bias: 4 },
            { x: px - 5, y: axisY - 6, anchor: 'end', bias: 6 },
            { x: px + 5, y: axisY + 14.5, anchor: 'start', bias: 8 },
            { x: px - 5, y: axisY + 14.5, anchor: 'end', bias: 10 },
          ]
        : [
            { x: px, y: axisY + 14.5, anchor: 'middle', bias: 0 },
            { x: px, y: axisY - 6, anchor: 'middle', bias: 2 },
            { x: px + 5, y: axisY + 14.5, anchor: 'start', bias: 4 },
            { x: px - 5, y: axisY + 14.5, anchor: 'end', bias: 6 },
            { x: px + 5, y: axisY - 6, anchor: 'start', bias: 8 },
            { x: px - 5, y: axisY - 6, anchor: 'end', bias: 10 },
          ];
    placeNonOverlappingAxisLabel(lbl, candidates, 11.5, '#0f172a');
  }

  for (const spec of yTickSpecs) {
    if (!yAxisInView) continue;
    const py = toPxY(spec.val);
    if (py < pad.top - 2 || py > pad.top + plotH + 2) continue;
    const lbl = formatTickNum(spec.val);
    elements.push(
      `<line x1="${(axisX - 2.5).toFixed(1)}" y1="${py.toFixed(1)}" x2="${(axisX + 2.5).toFixed(1)}" y2="${py.toFixed(1)}" stroke="#334155" stroke-width="1.1"/>`
    );
    const candidates: LabelCandidate[] = spec.isAsym
      ? [
          { x: axisX - 6, y: py - 4, anchor: 'end', bias: 0 },
          { x: axisX + 6, y: py - 4, anchor: 'start', bias: 2 },
          { x: axisX - 6, y: py + 12, anchor: 'end', bias: 4 },
          { x: axisX + 6, y: py + 12, anchor: 'start', bias: 6 },
          { x: axisX - 6, y: py + 4, anchor: 'end', bias: 10 },
          { x: axisX + 6, y: py + 4, anchor: 'start', bias: 12 },
        ]
      : spec.preferRight
        ? [
            { x: axisX + 6, y: py + 4, anchor: 'start', bias: 0 },
            { x: axisX - 6, y: py + 4, anchor: 'end', bias: 2 },
            { x: axisX + 6, y: py - 4, anchor: 'start', bias: 4 },
            { x: axisX - 6, y: py - 4, anchor: 'end', bias: 6 },
            { x: axisX + 6, y: py + 12, anchor: 'start', bias: 8 },
            { x: axisX - 6, y: py + 12, anchor: 'end', bias: 10 },
          ]
        : [
            { x: axisX - 6, y: py + 4, anchor: 'end', bias: 0 },
            { x: axisX + 6, y: py + 4, anchor: 'start', bias: 2 },
            { x: axisX - 6, y: py - 4, anchor: 'end', bias: 4 },
            { x: axisX + 6, y: py - 4, anchor: 'start', bias: 6 },
            { x: axisX - 6, y: py + 12, anchor: 'end', bias: 8 },
            { x: axisX + 6, y: py + 12, anchor: 'start', bias: 10 },
          ];
    placeNonOverlappingAxisLabel(lbl, candidates, 11.5, '#0f172a');
  }

  // Nếu đề hoàn toàn không có key_points lẫn tiệm cận, chỉ chia 1-2 mốc tối giản để đọc tỉ lệ
  if (xTickSpecs.length === 0 && yTickSpecs.length === 0) {
    const xStep = chooseNiceTickStep((xMax - xMin) / 2);
    const yStep = chooseNiceTickStep((yMax - yMin) / 2);
    if (xAxisInView) {
      for (const gx of [-xStep, xStep]) {
        if (gx <= xMin + 0.2 || gx >= xMax - 0.2 || Math.abs(gx) < 1e-6) continue;
        const lbl = formatTickNum(gx);
        const px = toPxX(gx);
        elements.push(
          `<line x1="${px.toFixed(1)}" y1="${(axisY - 2.5).toFixed(1)}" x2="${px.toFixed(1)}" y2="${(axisY + 2.5).toFixed(1)}" stroke="#334155" stroke-width="1"/>`
        );
        placeNonOverlappingAxisLabel(
          lbl,
          [
            { x: px, y: axisY + 14.5, anchor: 'middle', bias: 0 },
            { x: px, y: axisY - 6, anchor: 'middle', bias: 2 },
          ],
          11,
          '#334155'
        );
      }
    }
    if (yAxisInView) {
      for (const gy of [-yStep, yStep]) {
        if (gy <= yMin + 0.2 || gy >= yMax - 0.2 || Math.abs(gy) < 1e-6) continue;
        const lbl = formatTickNum(gy);
        const py = toPxY(gy);
        elements.push(
          `<line x1="${(axisX - 2.5).toFixed(1)}" y1="${py.toFixed(1)}" x2="${(axisX + 2.5).toFixed(1)}" y2="${py.toFixed(1)}" stroke="#334155" stroke-width="1"/>`
        );
        placeNonOverlappingAxisLabel(
          lbl,
          [
            { x: axisX - 6, y: py + 4, anchor: 'end', bias: 0 },
            { x: axisX + 6, y: py + 4, anchor: 'start', bias: 2 },
          ],
          11,
          '#334155'
        );
      }
    }
  }

  // Đặt tên điểm đặc biệt dạng chữ (A, B, I, M...) nếu có, chống chồng lấn lên nét cong & trục
  for (const kp of keyPoints) {
    const rawLbl = typeof kp.label === 'string' ? kp.label.trim() : '';
    if (!rawLbl || !/^[A-Za-z][A-Za-z0-9'₀-₉]{0,4}$/.test(rawLbl)) continue;
    const kx = Number(kp.x);
    const ky = Number(kp.y);
    const px = toPxX(kx);
    const py = toPxY(ky);
    if (px < pad.left || px > pad.left + plotW || py < pad.top || py > pad.top + plotH) continue;
    placeNonOverlappingAxisLabel(
      rawLbl,
      [
        { x: px + 7, y: py - 6, anchor: 'start', bias: 0 },
        { x: px - 7, y: py - 6, anchor: 'end', bias: 2 },
        { x: px + 7, y: py + 13, anchor: 'start', bias: 4 },
        { x: px - 7, y: py + 13, anchor: 'end', bias: 6 },
      ],
      13,
      '#0f172a',
      true
    );
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${svgW} ${svgH}" width="${svgW}" height="${svgH}">
  <defs>
    <marker id="fg-arrow" markerWidth="7" markerHeight="6" refX="6" refY="3" orient="auto" markerUnits="userSpaceOnUse">
      <path d="M0,0.6 L6.5,3 L0,5.4 L1.4,3 z" fill="#334155"/>
    </marker>
    <clipPath id="fg-clip">
      <rect x="${pad.left}" y="${pad.top}" width="${plotW}" height="${plotH}"/>
    </clipPath>
  </defs>
  <rect x="0" y="0" width="${svgW}" height="${svgH}" fill="#ffffff"/>
  ${elements.join('\n  ')}
</svg>`;
}

export type SvgFigureKind = 'variation' | 'graph' | 'geometry';

/**
 * Phân loại tự động một hình SVG thuộc loại Bảng biến thiên, Đồ thị hàm số hay Hình học phẳng/không gian.
 */
export function classifySvgFigureKind(opts: {
  figureSvg?: string | null;
  variationTable?: unknown;
  functionGraph?: unknown;
}): SvgFigureKind {
  const svg = opts.figureSvg || '';
  if (opts.variationTable || /id\s*=\s*["']vt-arrow["']/i.test(svg)) {
    return 'variation';
  }
  if (opts.functionGraph || /id\s*=\s*["'](?:fg-arrow|fg-clip)["']/i.test(svg)) {
    return 'graph';
  }
  return 'geometry';
}

/**
 * Cho biết có nên biên dịch lại SVG tươi từ dữ liệu cấu trúc (variation_table / function_graph) thay vì dùng
 * figure_svg lưu sẵn hay không (chỉ ghi đè các SVG do trình render tự động tạo ra, giữ nguyên SVG sửa tay riêng).
 */
export function shouldPreferStructuredSvg(figureSvg?: string | null): boolean {
  const trimmed = (figureSvg || '').trim();
  if (!trimmed) return true;
  return /id\s*=\s*["'](?:vt-arrow|fg-arrow)["']/i.test(trimmed);
}

/**
 * Gỡ bỏ viền khung chữ nhật ngoài vô tình bao quanh hình học phẳng/không gian (svg_code)
 * để hình hòa nhập tự nhiên vào trang đề thi như sách giáo khoa.
 */
export function stripAccidentalSvgOuterBorderFrame(svgMarkup: string): string {
  if (!svgMarkup || /id\s*=\s*["']vt-arrow["']/i.test(svgMarkup)) {
    return svgMarkup;
  }

  let vbW = 320;
  let vbH = 240;
  const vbMatch = svgMarkup.match(
    /\bviewBox\s*=\s*["'][\s,]*[\d.-]+[\s,]+[\d.-]+[\s,]+([\d.]+)[\s,]+([\d.]+)/i
  );
  if (vbMatch) {
    vbW = parseFloat(vbMatch[1]) || vbW;
    vbH = parseFloat(vbMatch[2]) || vbH;
  } else {
    const wMatch = svgMarkup.match(/\bwidth\s*=\s*["']?([\d.]+)/i);
    const hMatch = svgMarkup.match(/\bheight\s*=\s*["']?([\d.]+)/i);
    if (wMatch) vbW = parseFloat(wMatch[1]) || vbW;
    if (hMatch) vbH = parseFloat(hMatch[1]) || vbH;
  }

  return svgMarkup.replace(/<rect\b([^>]*?)\/?>/gi, (fullTag, attrs: string) => {
    const xMatch = attrs.match(/\bx\s*=\s*["']?([\d.-]+)/i);
    const yMatch = attrs.match(/\by\s*=\s*["']?([\d.-]+)/i);
    const wMatch = attrs.match(/\bwidth\s*=\s*["']?([\d.]+%?)/i);
    const hMatch = attrs.match(/\bheight\s*=\s*["']?([\d.]+%?)/i);
    const x = xMatch ? parseFloat(xMatch[1]) : 0;
    const y = yMatch ? parseFloat(yMatch[1]) : 0;
    const isFullPctW = wMatch?.[1] === '100%';
    const isFullPctH = hMatch?.[1] === '100%';
    const w = wMatch ? (isFullPctW ? vbW : parseFloat(wMatch[1])) : 0;
    const h = hMatch ? (isFullPctH ? vbH : parseFloat(hMatch[1])) : 0;

    const coversOuterCanvas =
      x <= vbW * 0.08 && y <= vbH * 0.08 && w >= vbW * 0.84 && h >= vbH * 0.84;

    if (!coversOuterCanvas) return fullTag;

    const hasVisibleStroke =
      /\bstroke\s*=\s*["'](?!none\b|transparent\b)[^"']+["']/i.test(attrs);
    if (!hasVisibleStroke) return fullTag;

    const cleanAttrs = attrs
      .replace(/\sstroke\s*=\s*["'][^"']*["']/gi, '')
      .replace(/\sstroke-width\s*=\s*["'][^"']*["']/gi, '');
    const isSelfClosing = /\/>\s*$/.test(fullTag);
    return `<rect${cleanAttrs} stroke="none"${isSelfClosing ? '/>' : '>'}`;
  });
}

const NEUTRAL_SVG_COLORS = new Set([
  'none',
  'transparent',
  'inherit',
  'currentcolor',
  'black',
  'white',
  'gray',
  'grey',
  'silver',
  'dimgray',
  'dimgrey',
  'darkgray',
  'darkgrey',
  'lightgray',
  'lightgrey',
  'whitesmoke',
  'gainsboro',
  '#000000',
  '#111111',
  '#222222',
  '#333333',
  '#444444',
  '#555555',
  '#666666',
  '#777777',
  '#888888',
  '#999999',
  '#aaaaaa',
  '#bbbbbb',
  '#cccccc',
  '#dddddd',
  '#eeeeee',
  '#ffffff',
  '#0f172a',
  '#1e293b',
  '#334155',
  '#475569',
  '#64748b',
  '#94a3b8',
  '#cbd5e1',
  '#e2e8f0',
  '#f1f5f9',
  '#f8fafc',
  '#111827',
  '#1f2937',
  '#374151',
  '#4b5563',
  '#6b7280',
  '#9ca3af',
  '#d1d5db',
  '#e5e7eb',
  '#f3f4f6',
  '#f9fafb',
]);

function isNeutralSvgColorToken(rawToken: string): boolean {
  const tok = rawToken.trim().toLowerCase();
  if (!tok || tok.startsWith('url(')) return true;
  let normalized = tok;
  const shortHex = tok.match(/^#([0-9a-f])([0-9a-f])([0-9a-f])$/i);
  if (shortHex) {
    normalized = `#${shortHex[1]}${shortHex[1]}${shortHex[2]}${shortHex[2]}${shortHex[3]}${shortHex[3]}`;
  }
  if (NEUTRAL_SVG_COLORS.has(normalized)) return true;

  const fullHex = normalized.match(/^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})(?:[0-9a-f]{2})?$/i);
  if (fullHex) {
    const r = parseInt(fullHex[1], 16);
    const g = parseInt(fullHex[2], 16);
    const b = parseInt(fullHex[3], 16);
    return Math.max(r, g, b) - Math.min(r, g, b) <= 15;
  }

  const rgbMatch = tok.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
  if (rgbMatch) {
    const r = Number(rgbMatch[1]);
    const g = Number(rgbMatch[2]);
    const b = Number(rgbMatch[3]);
    return Math.max(r, g, b) - Math.min(r, g, b) <= 15;
  }

  return false;
}

/**
 * Kiểm tra xem SVG minh họa do AI sinh có bị đơn sắc đen-trắng / xám thiếu màu sắc hay không.
 */
export function isSvgMonochrome(svgMarkup: string): boolean {
  if (!svgMarkup || typeof svgMarkup !== 'string') return false;
  if (/id\s*=\s*["'](?:vt-arrow|fg-arrow)["']/i.test(svgMarkup)) {
    return false;
  }
  if (/<(?:linearGradient|radialGradient)\b/i.test(svgMarkup)) {
    return false;
  }

  const colorRe = /(?:^|[\s;])(?:fill|stroke|stop-color)\s*(?:=|:)\s*["']?([^"';>]+)/gi;
  let m: RegExpExecArray | null;
  while ((m = colorRe.exec(svgMarkup)) !== null) {
    if (!isNeutralSvgColorToken(m[1])) {
      return false;
    }
  }
  return true;
}

function setOrReplaceSvgAttr(attrs: string, name: string, value: string): string {
  const attrRe = new RegExp(`\\s${name}\\s*=\\s*(?:"[^"]*"|'[^']*'|[^\\s>]+)`, 'gi');
  const cleaned = attrs.replace(attrRe, '');
  return `${cleaned} ${name}="${value}"`;
}

function getSvgAttr(attrs: string, name: string): string {
  const attrRe = new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i');
  const m = attrs.match(attrRe);
  return (m?.[1] ?? m?.[2] ?? m?.[3] ?? '').trim();
}

/**
 * Nâng cấp tự động SVG đen-trắng đơn điệu do AI sinh thành hình minh họa SGK có gradient & bảng màu hài hòa.
 */
export function beautifyMonochromeSvgForSgk(svgMarkup: string): string {
  if (!svgMarkup || !isSvgMonochrome(svgMarkup)) return svgMarkup;

  let vbW = 380;
  let vbH = 260;
  const vbMatch = svgMarkup.match(
    /\bviewBox\s*=\s*["'][\s,]*[\d.-]+[\s,]+[\d.-]+[\s,]+([\d.]+)[\s,]+([\d.]+)/i
  );
  if (vbMatch) {
    vbW = parseFloat(vbMatch[1]) || vbW;
    vbH = parseFloat(vbMatch[2]) || vbH;
  }

  // Tách tạm vùng <defs>...</defs> có sẵn để không tô nhầm vào các <marker> mũi tên
  const savedDefs: string[] = [];
  let work = svgMarkup.replace(/<defs\b[\s\S]*?<\/defs>/gi, (block) => {
    const updatedBlock = block.replace(
      /\b(fill|stroke)\s*=\s*["'](?:#000000|#000|black|#111|#222|#333|#0f172a)["']/gi,
      '$1="#2563eb"'
    );
    const token = `__SAVED_SVG_DEFS_${savedDefs.length}__`;
    savedDefs.push(updatedBlock);
    return token;
  });

  const gradIds = ['sgk-g-sky', 'sgk-g-mint', 'sgk-g-warm', 'sgk-g-lav'] as const;
  let fillTurn = 0;
  const nextGradFill = () => {
    const id = gradIds[fillTurn % gradIds.length];
    fillTurn += 1;
    return `url(#${id})`;
  };

  const softenLineStroke = (attrs: string, addIfMissing = true): string => {
    const rawStroke = getSvgAttr(attrs, 'stroke').toLowerCase();
    if (rawStroke === 'none' || rawStroke === 'transparent') return attrs;
    const hasDash = /\bstroke-dasharray\s*=/i.test(attrs);
    const hasArrow = /\bmarker-(?:end|start)\s*=/i.test(attrs);
    let nextAttrs = attrs;
    if (hasArrow) {
      nextAttrs = setOrReplaceSvgAttr(nextAttrs, 'stroke', '#2563eb');
    } else if (
      (addIfMissing && !rawStroke) ||
      rawStroke === '#000' ||
      rawStroke === '#000000' ||
      rawStroke === 'black' ||
      rawStroke === '#111' ||
      rawStroke === '#222' ||
      rawStroke === '#333'
    ) {
      nextAttrs = setOrReplaceSvgAttr(nextAttrs, 'stroke', hasDash ? '#475569' : '#1e293b');
    }
    return nextAttrs;
  };

  const isBlankFill = (fillVal: string): boolean => {
    const f = fillVal.trim().toLowerCase();
    return !f || f === 'none' || f === 'transparent' || f === 'white' || f === '#fff' || f === '#ffffff';
  };

  work = work.replace(/<polygon\b([^>]*?)\s*(\/?)>/gi, (_full, attrs: string, slash: string) => {
    let next = softenLineStroke(attrs);
    if (isBlankFill(getSvgAttr(next, 'fill'))) {
      next = setOrReplaceSvgAttr(next, 'fill', nextGradFill());
      if (!getSvgAttr(next, 'fill-opacity')) {
        next = setOrReplaceSvgAttr(next, 'fill-opacity', '0.42');
      }
    }
    return `<polygon${next}${slash ? '/>' : '>'}`;
  });

  work = work.replace(/<ellipse\b([^>]*?)\s*(\/?)>/gi, (_full, attrs: string, slash: string) => {
    const rx = parseFloat(getSvgAttr(attrs, 'rx')) || 0;
    let next = softenLineStroke(attrs);
    if (rx >= 6 && isBlankFill(getSvgAttr(next, 'fill'))) {
      next = setOrReplaceSvgAttr(next, 'fill', nextGradFill());
      if (!getSvgAttr(next, 'fill-opacity')) {
        next = setOrReplaceSvgAttr(next, 'fill-opacity', '0.38');
      }
    }
    return `<ellipse${next}${slash ? '/>' : '>'}`;
  });

  work = work.replace(/<circle\b([^>]*?)\s*(\/?)>/gi, (_full, attrs: string, slash: string) => {
    const r = parseFloat(getSvgAttr(attrs, 'r')) || 0;
    const fillVal = getSvgAttr(attrs, 'fill').toLowerCase();
    let next = attrs;
    if (r > 0 && r <= 4.5) {
      if (!fillVal || fillVal === '#000' || fillVal === '#000000' || fillVal === 'black') {
        next = setOrReplaceSvgAttr(next, 'fill', '#0f172a');
        next = setOrReplaceSvgAttr(next, 'stroke', '#ffffff');
        next = setOrReplaceSvgAttr(next, 'stroke-width', '0.9');
      } else {
        next = softenLineStroke(next);
      }
    } else {
      next = softenLineStroke(next);
      if (r >= 6 && isBlankFill(fillVal)) {
        next = setOrReplaceSvgAttr(next, 'fill', nextGradFill());
        if (!getSvgAttr(next, 'fill-opacity')) {
          next = setOrReplaceSvgAttr(next, 'fill-opacity', '0.38');
        }
      }
    }
    return `<circle${next}${slash ? '/>' : '>'}`;
  });

  work = work.replace(/<rect\b([^>]*?)\s*(\/?)>/gi, (_full, attrs: string, slash: string) => {
    const rw = parseFloat(getSvgAttr(attrs, 'width')) || 0;
    const rh = parseFloat(getSvgAttr(attrs, 'height')) || 0;
    const isBackdrop = rw >= vbW * 0.82 && rh >= vbH * 0.82;
    if (isBackdrop) {
      return `<rect${attrs}${slash ? '/>' : '>'}`;
    }
    // Ô góc vuông nhỏ
    if (rw > 0 && rw <= 13 && rh > 0 && rh <= 13) {
      let next = setOrReplaceSvgAttr(attrs, 'fill', '#fee2e2');
      next = setOrReplaceSvgAttr(next, 'fill-opacity', '0.7');
      next = setOrReplaceSvgAttr(next, 'stroke', '#dc2626');
      return `<rect${next}${slash ? '/>' : '>'}`;
    }
    let next = softenLineStroke(attrs);
    if (rw > 13 && rh > 13 && isBlankFill(getSvgAttr(next, 'fill'))) {
      next = setOrReplaceSvgAttr(next, 'fill', nextGradFill());
      if (!getSvgAttr(next, 'fill-opacity')) {
        next = setOrReplaceSvgAttr(next, 'fill-opacity', '0.45');
      }
    }
    return `<rect${next}${slash ? '/>' : '>'}`;
  });

  work = work.replace(/<path\b([^>]*?)\s*(\/?)>/gi, (_full, attrs: string, slash: string) => {
    const dAttr = getSvgAttr(attrs, 'd');
    const isClosed = /[Zz]\s*$/.test(dAttr);
    let next = softenLineStroke(attrs);
    if (isClosed && isBlankFill(getSvgAttr(next, 'fill'))) {
      next = setOrReplaceSvgAttr(next, 'fill', nextGradFill());
      if (!getSvgAttr(next, 'fill-opacity')) {
        next = setOrReplaceSvgAttr(next, 'fill-opacity', '0.40');
      }
    }
    return `<path${next}${slash ? '/>' : '>'}`;
  });

  work = work.replace(/<(line|polyline|g)\b([^>]*?)\s*(\/?)>/gi, (_full, tag: string, attrs: string, slash: string) => {
    const next = softenLineStroke(attrs, tag.toLowerCase() !== 'g');
    return `<${tag}${next}${slash ? '/>' : '>'}`;
  });

  savedDefs.forEach((block, idx) => {
    work = work.replace(`__SAVED_SVG_DEFS_${idx}__`, block);
  });

  const injectedDefs =
    '<defs>' +
    '<linearGradient id="sgk-g-sky" x1="0%" y1="0%" x2="100%" y2="100%">' +
    '<stop offset="0%" stop-color="#eff6ff"/><stop offset="100%" stop-color="#bfdbfe"/>' +
    '</linearGradient>' +
    '<linearGradient id="sgk-g-mint" x1="0%" y1="0%" x2="100%" y2="100%">' +
    '<stop offset="0%" stop-color="#ecfdf5"/><stop offset="100%" stop-color="#a7f3d0"/>' +
    '</linearGradient>' +
    '<linearGradient id="sgk-g-warm" x1="0%" y1="0%" x2="100%" y2="100%">' +
    '<stop offset="0%" stop-color="#fffbeb"/><stop offset="100%" stop-color="#fde68a"/>' +
    '</linearGradient>' +
    '<linearGradient id="sgk-g-lav" x1="0%" y1="0%" x2="100%" y2="100%">' +
    '<stop offset="0%" stop-color="#f5f3ff"/><stop offset="100%" stop-color="#ddd6fe"/>' +
    '</linearGradient>' +
    '</defs>';

  return work.replace(/(<svg\b[^>]*>)/i, `$1${injectedDefs}`);
}

/**
 * Hoàn thiện SVG do AI sinh:
 * - Gỡ bỏ viền khung thừa bao quanh;
 * - Tự nâng cấp SVG đơn sắc đen-trắng thành hình SGK có gradient & bảng màu hài hòa;
 * - Bơm viền halo trắng mảnh cho nhãn chữ/tên điểm tối màu để nét vẽ không đè cắt vào chữ;
 * - Tự nới nhẹ viewBox nếu có nhãn đỉnh nằm sát mép dẫn tới bị cắt chữ (S, A, B, C...).
 */
export function polishGeneratedSvgForSgk(svgMarkup: string): string {
  if (!svgMarkup || typeof svgMarkup !== 'string') return svgMarkup;
  let cleaned = stripAccidentalSvgOuterBorderFrame(svgMarkup);

  if (
    /id\s*=\s*["'](?:geo-sgk|vt-arrow|fg-arrow)["']/i.test(cleaned)
  ) {
    return cleaned;
  }

  cleaned = beautifyMonochromeSvgForSgk(cleaned);

  // 1. Bảo vệ nhãn tên điểm / chú thích tối màu bằng halo trắng
  cleaned = cleaned.replace(/<text\b([^>]*)>/gi, (full, attrs: string) => {
    if (/\bpaint-order\s*=/i.test(attrs) || /\bstroke\s*=/i.test(attrs)) {
      return full;
    }
    const fillMatch = attrs.match(/\bfill\s*=\s*["']([^"']+)["']/i);
    const fillVal = (fillMatch?.[1] || '').trim().toLowerCase();
    if (
      fillVal === 'white' ||
      fillVal === '#fff' ||
      fillVal === '#ffffff' ||
      fillVal === '#f8fafc' ||
      fillVal === '#f1f5f9' ||
      fillVal === 'none'
    ) {
      return full;
    }
    return `<text${attrs} paint-order="stroke fill" stroke="#ffffff" stroke-width="3.2" stroke-linejoin="round">`;
  });

  // 2. Nới nhẹ viewBox nếu phát hiện nhãn đỉnh nằm sát hoặc vượt mép
  const vbMatch = cleaned.match(
    /\bviewBox\s*=\s*["'][\s,]*([\d.-]+)[\s,]+([\d.-]+)[\s,]+([\d.]+)[\s,]+([\d.]+)["']/i
  );
  if (vbMatch && !/\btransform\s*=/i.test(cleaned)) {
    const vx = parseFloat(vbMatch[1]);
    const vy = parseFloat(vbMatch[2]);
    const vw = parseFloat(vbMatch[3]);
    const vh = parseFloat(vbMatch[4]);
    if (
      Number.isFinite(vx) &&
      Number.isFinite(vy) &&
      Number.isFinite(vw) &&
      Number.isFinite(vh) &&
      vw > 40 &&
      vh > 40
    ) {
      let minTxtX = Infinity;
      let maxTxtX = -Infinity;
      let minTxtY = Infinity;
      let maxTxtY = -Infinity;

      const txtRe = /<text\b([^>]*)>/gi;
      let m: RegExpExecArray | null;
      while ((m = txtRe.exec(cleaned)) !== null) {
        const xm = m[1].match(/\bx\s*=\s*["']?([\d.-]+)/i);
        const ym = m[1].match(/\by\s*=\s*["']?([\d.-]+)/i);
        if (!xm || !ym) continue;
        const tx = parseFloat(xm[1]);
        const ty = parseFloat(ym[1]);
        if (!Number.isFinite(tx) || !Number.isFinite(ty)) continue;
        minTxtX = Math.min(minTxtX, tx);
        maxTxtX = Math.max(maxTxtX, tx);
        minTxtY = Math.min(minTxtY, ty);
        maxTxtY = Math.max(maxTxtY, ty);
      }

      if (minTxtX < Infinity) {
        const padLeft = minTxtX < vx + 14 ? Math.min(26, Math.ceil(vx + 16 - minTxtX)) : 0;
        const padRight = maxTxtX > vx + vw - 14 ? Math.min(26, Math.ceil(maxTxtX - (vx + vw - 16))) : 0;
        const padTop = minTxtY < vy + 18 ? Math.min(26, Math.ceil(vy + 20 - minTxtY)) : 0;
        const padBottom = maxTxtY > vy + vh - 10 ? Math.min(24, Math.ceil(maxTxtY - (vy + vh - 12))) : 0;

        if (padLeft > 0 || padRight > 0 || padTop > 0 || padBottom > 0) {
          const nx = Math.round(vx - padLeft);
          const ny = Math.round(vy - padTop);
          const nw = Math.round(vw + padLeft + padRight);
          const nh = Math.round(vh + padTop + padBottom);
          cleaned = cleaned.replace(
            /\bviewBox\s*=\s*["'][^"']+["']/i,
            `viewBox="${nx} ${ny} ${nw} ${nh}"`
          );
        }
      }
    }
  }

  return cleaned;
}

function readBalancedGroup(
  str: string,
  startIdx: number,
  openCh = '{',
  closeCh = '}'
): { content: string; endIdx: number } | null {
  if (str[startIdx] !== openCh) return null;
  let depth = 0;
  for (let i = startIdx; i < str.length; i += 1) {
    if (str[i] === openCh) depth += 1;
    else if (str[i] === closeCh) {
      depth -= 1;
      if (depth === 0) {
        return { content: str.slice(startIdx + 1, i), endIdx: i + 1 };
      }
    }
  }
  return null;
}

function replaceLatexFractions(input: string): string {
  let out = input;
  const cmdRe = /\\(?:d|t)?frac\s*\{/;
  for (let guard = 0; guard < 12; guard += 1) {
    const match = cmdRe.exec(out);
    if (!match) break;
    const braceStart = match.index + match[0].length - 1;
    const numGroup = readBalancedGroup(out, braceStart);
    if (!numGroup) break;
    let cursor = numGroup.endIdx;
    while (cursor < out.length && /\s/.test(out[cursor])) cursor += 1;
    const denGroup = readBalancedGroup(out, cursor);
    if (!denGroup) break;
    const replacement = `((${numGroup.content})/(${denGroup.content}))`;
    out = out.slice(0, match.index) + replacement + out.slice(denGroup.endIdx);
  }
  return out;
}

function replaceLatexSqrtAndLog(input: string): string {
  let out = input;
  // \sqrt[n]{u} and \sqrt{u}
  for (let guard = 0; guard < 8; guard += 1) {
    const m = /\\sqrt\s*(\[[^\]]+\])?\s*\{/.exec(out);
    if (!m) break;
    const braceStart = m.index + m[0].length - 1;
    const inner = readBalancedGroup(out, braceStart);
    if (!inner) break;
    let replacement = `sqrt(${inner.content})`;
    if (m[1]) {
      const rootExp = m[1].slice(1, -1).trim();
      replacement = `((${inner.content})^(1/(${rootExp})))`;
    }
    out = out.slice(0, m.index) + replacement + out.slice(inner.endIdx);
  }
  // \log_{b} or \log_2
  out = out.replace(
    /\\log_\{([^{}]+)\}\s*\(([^)]+)\)/g,
    '(ln($2)/ln($1))'
  );
  out = out.replace(
    /\\log_([0-9]+)\s*\(([^)]+)\)/g,
    '(ln($2)/ln($1))'
  );
  out = out.replace(
    /\\log_([0-9]+)\s*([a-zA-Z0-9]+)/g,
    '(ln($2)/ln($1))'
  );
  return out;
}

const KNOWN_MATH_IDENTIFIERS = new Set([
  'x',
  'pi',
  'e',
  'sin',
  'cos',
  'tan',
  'sqrt',
  'abs',
  'ln',
  'log',
  'log2',
  'log10',
  'exp',
]);

/**
 * Chuyển biểu thức LaTeX hàm số một biến y = f(x) sang biểu thức có thể vẽ bằng evaluateMathExpression.
 * Trả về null nếu biểu thức chứa tham số tự do (m, a, b...) hoặc không thể tính giá trị theo x.
 */
export function latexToPlottableExpression(rawFormula: string): string | null {
  if (!rawFormula || typeof rawFormula !== 'string') return null;
  let cleaned = rawFormula
    .trim()
    .replace(/^\$+|\$+$/g, '')
    .replace(/^\\\(|\\\)$/g, '')
    .replace(/^\\\[|\\\]$/g, '')
    .replace(/\\displaystyle/g, '')
    .replace(/\\limits/g, '')
    .trim();

  if (!cleaned) return null;

  // Tách vế phải nếu có dạng y = ... hoặc f(x) = ...
  if (cleaned.includes('=')) {
    const eqParts = cleaned.split('=');
    if (eqParts.length !== 2) return null;
    const lhs = eqParts[0].replace(/\s+/g, '');
    if (!/^(?:y|[fghpqr]\(x\))$/i.test(lhs)) return null;
    cleaned = eqParts[1].trim();
  }

  // Bỏ các điểm/tọa độ/mô tả đơn thuần không có biểu thức theo x
  if (!/[xX]/.test(cleaned)) return null;
  if (/[<>≤≥≠∈⊂∪∩]|\\le|\\ge|\\ne|\\in/.test(cleaned)) return null;

  // Chuẩn hóa số thập phân kiểu Việt 1,5 -> 1.5 trước khi chuyển
  cleaned = cleaned.replace(/(\d),(\d)/g, '$1.$2');
  cleaned = cleaned
    .replace(/\\left\s*\|/g, 'abs(')
    .replace(/\\right\s*\|/g, ')')
    .replace(/\\left\s*\(/g, '(')
    .replace(/\\right\s*\)/g, ')')
    .replace(/\\left\s*\[/g, '(')
    .replace(/\\right\s*\]/g, ')')
    .replace(/\\cdot/g, '*')
    .replace(/\\times/g, '*')
    .replace(/\\div/g, '/')
    .replace(/\\pi\b/g, 'pi')
    .replace(/\\ln\b/g, 'ln')
    .replace(/\\sin\b/g, 'sin')
    .replace(/\\cos\b/g, 'cos')
    .replace(/\\tan\b/g, 'tan');

  cleaned = replaceLatexFractions(cleaned);
  cleaned = replaceLatexSqrtAndLog(cleaned);

  // Thay dấu giá trị tuyệt đối |...| còn lại
  cleaned = cleaned.replace(/\|([^|]+)\|/g, 'abs($1)');

  // Chuyển ngoặc nhọn { ... } thành ( ... )
  cleaned = cleaned.replace(/\{/g, '(').replace(/\}/g, ')');
  // Gắn ngoặc cho hàm lượng giác/log thiếu ngoặc như sin x -> sin(x), ln x -> ln(x)
  cleaned = cleaned.replace(
    /\b(sin|cos|tan|ln|log|sqrt|exp)\s+([a-zA-Z0-9.]+)/g,
    '$1($2)'
  );
  // Chỉ giữ chữ x thường cho biến
  cleaned = cleaned.replace(/\bX\b/g, 'x');

  // Loại bỏ nếu còn lệnh backslash chưa hỗ trợ hoặc ký tự lạ
  if (/\\/.test(cleaned)) return null;
  if (!/^[0-9a-zA-Z_+\-*/^().\s]+$/.test(cleaned)) return null;

  // Kiểm tra không chứa tham số chưa biết (chỉ cho phép x, pi, e và các hàm chuẩn)
  const ids = cleaned.match(/[a-zA-Z_][a-zA-Z0-9_]*/g) || [];
  if (ids.some((id) => !KNOWN_MATH_IDENTIFIERS.has(id.toLowerCase()))) {
    return null;
  }

  // Kiểm tra khả năng tính giá trị thực tế
  const probeXs = [-3.7, -2.3, -1.3, -0.4, 0.4, 1.3, 2.3, 3.7];
  let finiteCount = 0;
  for (const px of probeXs) {
    const val = evaluateMathExpression(cleaned, px);
    if (val !== null && Number.isFinite(val)) {
      finiteCount += 1;
    }
  }
  return finiteCount >= 3 ? cleaned.replace(/\s+/g, ' ').trim() : null;
}

/**
 * Suy luận thông số FunctionGraphData (miền vẽ, tiệm cận, điểm cực trị/đặc biệt) từ biểu thức hàm số.
 */
export function buildFunctionGraphDataFromExpression(expr: string): FunctionGraphData | null {
  if (!expr) return null;

  const sampleXs: number[] = [];
  const sampleYs: Array<number | null> = [];
  for (let x = -5.5; x <= 5.5001; x += 0.05) {
    const rx = Math.round(x * 100) / 100;
    sampleXs.push(rx);
    const val = evaluateMathExpression(expr, rx);
    sampleYs.push(val !== null && Number.isFinite(val) ? val : null);
  }

  const validYs = sampleYs.filter((v): v is number => v !== null && Math.abs(v) < 50);
  if (validYs.length < 15) return null;

  // Phát hiện tiệm cận đứng (nơi hàm nhảy vọt trái dấu hoặc mất xác định)
  const asymptotesX: number[] = [];
  for (let i = 1; i < sampleXs.length - 1; i += 1) {
    const yPrev = sampleYs[i - 1];
    const yCur = sampleYs[i];
    const yNext = sampleYs[i + 1];
    const isPoleJump =
      (yPrev !== null &&
        yNext !== null &&
        Math.abs(yNext - yPrev) > 18 &&
        yPrev * yNext < 0) ||
      (yCur === null && yPrev !== null && yNext !== null && Math.abs(yPrev) > 4 && Math.abs(yNext) > 4);
    if (isPoleJump) {
      const candidate = Math.round(sampleXs[i] * 4) / 4;
      if (!asymptotesX.some((ax) => Math.abs(ax - candidate) < 0.25)) {
        asymptotesX.push(candidate);
      }
    }
  }

  // Phát hiện tiệm cận ngang / tiệm cận xiên (nếu có tiệm cận đứng)
  const asymptotesY: number[] = [];
  let obliqueAsymptote: string | undefined;
  const fPos = evaluateMathExpression(expr, 500);
  const fNeg = evaluateMathExpression(expr, -500);
  if (
    fPos !== null &&
    fNeg !== null &&
    Number.isFinite(fPos) &&
    Number.isFinite(fNeg)
  ) {
    if (Math.abs(fPos - fNeg) < 0.05 && Math.abs(fPos) < 20) {
      asymptotesY.push(Math.round(fPos * 100) / 100);
    } else if (asymptotesX.length > 0) {
      const aPos = fPos / 500;
      const aNeg = fNeg / -500;
      if (Math.abs(aPos - aNeg) < 0.05 && Math.abs(aPos) > 0.05 && Math.abs(aPos) < 10) {
        const aRound = Math.round(aPos * 4) / 4;
        const bPos = fPos - aRound * 500;
        const bNeg = fNeg - aRound * -500;
        if (Math.abs(bPos - bNeg) < 0.1 && Math.abs(bPos) < 15) {
          const bRound = Math.round(bPos * 4) / 4;
          obliqueAsymptote =
            bRound === 0
              ? `${aRound}*x`
              : bRound > 0
              ? `${aRound}*x + ${bRound}`
              : `${aRound}*x - ${Math.abs(bRound)}`;
        }
      }
    }
  }

  // Tìm các điểm cực trị địa phương & giao điểm trục tung
  const keyPoints: FunctionGraphData['key_points'] = [];
  for (let i = 2; i < sampleXs.length - 2; i += 1) {
    const xCur = sampleXs[i];
    if (asymptotesX.some((ax) => Math.abs(ax - xCur) < 0.35)) continue;
    const y0 = sampleYs[i - 1];
    const y1 = sampleYs[i];
    const y2 = sampleYs[i + 1];
    if (y0 === null || y1 === null || y2 === null) continue;
    if (Math.abs(y1) > 12 || Math.abs(y1 - y0) > 4 || Math.abs(y2 - y1) > 4) continue;
    const isPeak = y1 > y0 && y1 >= y2;
    const isValley = y1 < y0 && y1 <= y2;
    if (isPeak || isValley) {
      const rx = Math.round(xCur * 4) / 4;
      const ryExact = evaluateMathExpression(expr, rx);
      const ry =
        ryExact !== null && Number.isFinite(ryExact)
          ? Math.round(ryExact * 100) / 100
          : Math.round(y1 * 100) / 100;
      if (!keyPoints.some((kp) => Math.abs(kp.x - rx) < 0.25)) {
        keyPoints.push({ x: rx, y: ry, dashed_to_axes: true });
      }
    }
  }

  // Giao trục Oy (0, f(0)) nếu không trùng điểm đã thêm
  const yAt0 = evaluateMathExpression(expr, 0);
  if (
    yAt0 !== null &&
    Number.isFinite(yAt0) &&
    Math.abs(yAt0) <= 8 &&
    !asymptotesX.some((ax) => Math.abs(ax) < 0.1) &&
    !keyPoints.some((kp) => Math.abs(kp.x) < 0.1) &&
    Math.abs(yAt0) > 0.05 &&
    keyPoints.length < 4
  ) {
    keyPoints.push({ x: 0, y: Math.round(yAt0 * 100) / 100, dashed_to_axes: false });
  }

  const trimmedKeyPoints = keyPoints.slice(0, 4);

  // Tính khung nhìn cân đối quanh cực trị và tiệm cận
  const importantXs = [
    ...trimmedKeyPoints.map((kp) => kp.x),
    ...asymptotesX,
  ];
  const minImportantX = importantXs.length > 0 ? Math.min(-2, ...importantXs) : -2;
  const maxImportantX = importantXs.length > 0 ? Math.max(2, ...importantXs) : 2;
  const xMin = Math.max(-6, Math.min(-3, Math.floor(minImportantX) - 2));
  const xMax = Math.min(6, Math.max(3, Math.ceil(maxImportantX) + 2));

  const windowYs: number[] = [];
  for (let i = 0; i < sampleXs.length; i += 1) {
    if (sampleXs[i] >= xMin && sampleXs[i] <= xMax) {
      const v = sampleYs[i];
      if (v !== null && Math.abs(v) <= 10) {
        windowYs.push(v);
      }
    }
  }
  const focusYs = [
    ...trimmedKeyPoints.map((kp) => kp.y),
    ...asymptotesY,
    ...(windowYs.length > 0 ? windowYs : [0]),
  ];
  const rawYMin = Math.min(-2, ...focusYs);
  const rawYMax = Math.max(2, ...focusYs);
  const yMin = Math.max(-9, Math.min(-3, Math.floor(rawYMin) - 1));
  const yMax = Math.min(9, Math.max(4, Math.ceil(rawYMax) + 1));

  const graphData: FunctionGraphData = {
    expression: expr,
    x_min: xMin,
    x_max: xMax,
    y_min: yMin,
    y_max: yMax,
    ...(asymptotesX.length > 0 ? { asymptotes_x: asymptotesX } : {}),
    ...(asymptotesY.length > 0 ? { asymptotes_y: asymptotesY } : {}),
    ...(obliqueAsymptote ? { oblique_asymptote: obliqueAsymptote } : {}),
    ...(trimmedKeyPoints.length > 0 ? { key_points: trimmedKeyPoints } : {}),
  };

  return renderFunctionGraphSvg(graphData) ? graphData : null;
}

const GRAPH_CONTEXT_HINT_RE =
  /(?:đồ\s*thị|đường\s*cong|hình\s*vẽ|hình\s*bên|như\s*hình|bên\s*dưới)/i;

/**
 * Dự phòng tự động ở Backend: nếu câu hỏi nhắc tới đồ thị / hình vẽ / nhận dạng đường cong
 * nhưng AI để trống function_graph và svg_code, tự động trích công thức hàm số từ đề bài hoặc phương án đúng
 * để dựng FunctionGraphData và SVG hoàn chỉnh.
 */
export function extractAutoFallbackFunctionGraph(input: {
  prompt?: string;
  options?: Array<{ label: string; text: string }>;
  correct_answer?: string;
  explanation?: string;
  solution?: string;
  allowWithoutHint?: boolean;
}): { function_graph: FunctionGraphData; figure_svg: string } | null {
  const promptText = (input.prompt || '').trim();
  if (!promptText || (!input.allowWithoutHint && !GRAPH_CONTEXT_HINT_RE.test(promptText))) {
    return null;
  }

  // Không tự vẽ đồ thị nếu đề bài là câu hình học thuần túy không phải đồ thị hàm số
  const isPureGeometryWithoutGraph =
    /(?:hình\s*chóp|lăng\s*trụ|hình\s*hộp|hình\s*nón|hình\s*trụ|mặt\s*cầu|tứ\s*diện)/i.test(promptText) &&
    !/đồ\s*thị/i.test(promptText);
  if (isPureGeometryWithoutGraph) {
    return null;
  }

  const collectCandidates = (text: string): string[] => {
    if (!text) return [];
    const candidates: string[] = [];
    const mathSegmentRe = /(\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)|\$[^$]+\$)/g;
    let m: RegExpExecArray | null;
    while ((m = mathSegmentRe.exec(text)) !== null) {
      candidates.push(m[0]);
    }
    const eqMatches = text.match(/(?:y|f\(x\)|g\(x\))\s*=\s*[^.,;\n$]+/gi) || [];
    candidates.push(...eqMatches);
    return candidates;
  };

  const orderedTexts: string[] = [promptText];
  if (Array.isArray(input.options) && input.options.length > 0) {
    const correctOpt = input.options.find(
      (o) => String(o.label).toUpperCase() === String(input.correct_answer || '').toUpperCase()
    );
    if (correctOpt?.text) orderedTexts.push(correctOpt.text);
    for (const opt of input.options) {
      if (opt !== correctOpt && opt.text) {
        orderedTexts.push(opt.text);
      }
    }
  }
  if (input.explanation) orderedTexts.push(input.explanation);
  if (input.solution) orderedTexts.push(input.solution);

  for (const sourceText of orderedTexts) {
    for (const candidate of collectCandidates(sourceText)) {
      const expr = latexToPlottableExpression(candidate);
      if (!expr) continue;
      const graphData = buildFunctionGraphDataFromExpression(expr);
      if (!graphData) continue;
      const svg = renderFunctionGraphSvg(graphData);
      if (svg) {
        return { function_graph: graphData, figure_svg: svg };
      }
    }
  }

  return null;
}

/**
 * Kiểm tra tính nhất quán toán học nội bộ của variation_table:
 * thứ tự tăng dần của các mốc x, và chiều biến thiên khớp dấu y' (+ tăng, - giảm).
 */
export function auditVariationTableConsistency(data?: VariationTableData | null): string | null {
  if (!data) return null;
  const parsed = parseAndSanitizeVariationTable(data);
  if (!parsed) {
    return 'variation_table thiếu dữ liệu cột hoặc cấu trúc không hợp lệ.';
  }

  const { N, xValuesRaw, intervalSigns, yLeftAtCol, yRightAtCol } = parsed;

  // 1. Kiểm tra thứ tự tăng dần của hàng x (nếu các mốc đọc được thành số / ±∞)
  for (let i = 0; i < N - 1; i += 1) {
    const curX = parseNumericComparable(xValuesRaw[i]);
    const nextX = parseNumericComparable(xValuesRaw[i + 1]);
    if (curX !== null && nextX !== null && curX >= nextX - 1e-6) {
      return `Thứ tự nghiệm hàng x trong variation_table không tăng dần (${xValuesRaw[i]} >= ${xValuesRaw[i + 1]}).`;
    }
  }

  // 2. Kiểm tra chiều biến thiên y theo dấu y'
  for (let k = 0; k < N - 1; k += 1) {
    const rawSign = (intervalSigns[k] || '').trim();
    const isPlus = rawSign.includes('+') && !rawSign.includes('-');
    const isMinus = rawSign.includes('-') && !rawSign.includes('+');
    if (!isPlus && !isMinus) continue;

    const leftVal = parseNumericComparable(yRightAtCol[k]);
    const rightVal = parseNumericComparable(yLeftAtCol[k + 1]);
    if (leftVal === null || rightVal === null) continue;

    if (isPlus && leftVal >= rightVal - 1e-6) {
      return `Bảng biến thiên mâu thuẫn: khoảng y' mang dấu "+" (đồng biến) nhưng giá trị trái (${yRightAtCol[k]}) >= giá trị phải (${yLeftAtCol[k + 1]}).`;
    }
    if (isMinus && leftVal <= rightVal + 1e-6) {
      return `Bảng biến thiên mâu thuẫn: khoảng y' mang dấu "-" (nghịch biến) nhưng giá trị trái (${yRightAtCol[k]}) <= giá trị phải (${yLeftAtCol[k + 1]}).`;
    }
  }

  return null;
}

/**
 * Kiểm tra các điểm đặc biệt key_points trên function_graph có thực sự nằm trên biểu thức expression hay không.
 */
export function auditFunctionGraphConsistency(data?: FunctionGraphData | null): string | null {
  if (!data || !data.expression) return null;
  const expr = latexToPlottableExpression(data.expression) || data.expression;
  const probeSamples = [1.2345, -1.2345, 2.3456, 0.5];
  const hasAnyNumericEval = probeSamples.some((px) => evaluateMathExpression(expr, px) !== null);
  if (!hasAnyNumericEval) {
    return null; // Có thể chứa tham số tự do -> bỏ qua kiểm tra số học cứng
  }

  const asymX = Array.isArray(data.asymptotes_x) ? data.asymptotes_x.map(Number) : [];
  const keyPoints = Array.isArray(data.key_points) ? data.key_points : [];
  for (const kp of keyPoints) {
    const kx = Number(kp.x);
    const ky = Number(kp.y);
    if (!Number.isFinite(kx) || !Number.isFinite(ky)) continue;
    if (asymX.some((ax) => Number.isFinite(ax) && Math.abs(kx - ax) < 1e-4)) continue;

    const computed = evaluateMathExpression(expr, kx);
    if (computed !== null) {
      const tol = Math.max(0.25, 0.08 * Math.max(1, Math.abs(ky)));
      if (Math.abs(computed - ky) > tol) {
        return `Điểm (${kx}; ${ky}) trong function_graph.key_points không khớp biểu thức "${data.expression}" (tính tại x=${kx} được y ≈ ${Number(computed.toFixed(2))}).`;
      }
    }
  }

  return null;
}
