import type { FunctionGraphData, VariationTableData } from './types';

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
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

/**
 * Sinh chuỗi SVG Bảng biến thiên chuẩn SGK Việt Nam (chỉ 1 vạch dọc sau cột tiêu đề,
 * 3 đường ngang trên/giữa/dưới, vạch kép || tại điểm không xác định và mũi tên chéo ↗ ↘).
 */
export function renderVariationTableSvg(data: VariationTableData): string {
  const xValuesRaw = Array.isArray(data?.x_values) ? data.x_values.map((v) => String(v ?? '')) : [];
  if (xValuesRaw.length < 2) {
    return '';
  }

  const N = xValuesRaw.length;
  const asymptoteSet = new Set(
    (Array.isArray(data.asymptotes) ? data.asymptotes : []).map((a) => normalizeTokenKey(String(a)))
  );

  // Phân tích y_prime_signs: hỗ trợ cả mảng xen kẽ [sign, mark, sign...] và mảng chỉ gồm dấu [sign, sign...]
  const rawSigns = Array.isArray(data.y_prime_signs)
    ? data.y_prime_signs.map((v) => String(v ?? '').trim())
    : [];

  const intervalSigns: string[] = [];
  const nodeMarks: string[] = new Array(N).fill('');

  if (rawSigns.length >= 2 * N - 3 && N >= 3) {
    // Dạng xen kẽ: sign0, mark1, sign1, mark2, ..., sign(N-2)
    for (let i = 0; i < N - 1; i += 1) {
      intervalSigns.push(rawSigns[i * 2] || '');
      if (i < N - 2) {
        nodeMarks[i + 1] = rawSigns[i * 2 + 1] || '';
      }
    }
  } else {
    // Dạng chỉ chứa dấu giữa các khoảng (N - 1 phần tử)
    for (let i = 0; i < N - 1; i += 1) {
      intervalSigns.push(rawSigns[i] || '');
    }
    for (let i = 1; i < N - 1; i += 1) {
      const key = normalizeTokenKey(xValuesRaw[i]);
      nodeMarks[i] = asymptoteSet.has(key) ? '||' : '0';
    }
  }

  // Đánh dấu những cột x_i là tiệm cận đứng / không xác định
  const isAsymptoteCol: boolean[] = xValuesRaw.map((xv, i) => {
    if (i === 0 || i === N - 1) return false;
    const key = normalizeTokenKey(xv);
    const mark = (nodeMarks[i] || '').replace(/\s+/g, '');
    return asymptoteSet.has(key) || mark === '||' || mark === 'kxđ';
  });

  // Căn chỉnh y_values theo N cột (hỗ trợ ô tách "left || right" hoặc mảng dài hơn khi tách 2 phía tiệm cận)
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

  // Tính tọa độ SVG chuẩn SGK
  const padX = 12;
  const padY = 10;
  const labelColW = 64;
  const intervalW = N <= 3 ? 96 : N <= 4 ? 86 : 74;
  const dataInnerPad = 36;
  const dataWidth = dataInnerPad * 2 + (N - 1) * intervalW;
  const boxW = labelColW + dataWidth;
  const rowXH = 34;
  const rowYpH = 34;
  const rowYH = 98;
  const boxH = rowXH + rowYpH + rowYH;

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

  // Khung ngoài + 1 vạch dọc duy nhất phân tách cột tiêu đề + 2 vạch ngang phân tách hàng
  elements.push(
    `<rect x="${x0}" y="${y0}" width="${boxW}" height="${boxH}" fill="#ffffff" stroke="#0f172a" stroke-width="1.5"/>`
  );
  elements.push(
    `<line x1="${dataStartX}" y1="${y0}" x2="${dataStartX}" y2="${yBottom}" stroke="#0f172a" stroke-width="1.4"/>`
  );
  elements.push(
    `<line x1="${x0}" y1="${yRowYpTop}" x2="${x0 + boxW}" y2="${yRowYpTop}" stroke="#0f172a" stroke-width="1.3"/>`
  );
  elements.push(
    `<line x1="${x0}" y1="${yRowYTop}" x2="${x0 + boxW}" y2="${yRowYTop}" stroke="#0f172a" stroke-width="1.3"/>`
  );

  // Nhãn cột tiêu đề (x, y', y)
  elements.push(
    `<text x="${x0 + labelColW / 2}" y="${y0 + rowXH / 2 + 5}" text-anchor="middle" font-family="Times New Roman, serif" font-style="italic" font-size="16" fill="#0f172a">${escapeXml(xLabelHeader)}</text>`
  );
  elements.push(
    `<text x="${x0 + labelColW / 2}" y="${yRowYpTop + rowYpH / 2 + 5}" text-anchor="middle" font-family="Times New Roman, serif" font-style="italic" font-size="16" fill="#0f172a">${escapeXml(ypLabelHeader)}</text>`
  );
  elements.push(
    `<text x="${x0 + labelColW / 2}" y="${yRowYTop + rowYH / 2 + 5}" text-anchor="middle" font-family="Times New Roman, serif" font-style="italic" font-size="16" fill="#0f172a">${escapeXml(yLabelHeader)}</text>`
  );

  // Hàng x và ký hiệu 0 / || trên hàng y'
  for (let i = 0; i < N; i += 1) {
    const cx = colX(i);
    const xText = formatMathSvgLabel(xValuesRaw[i]);
    elements.push(
      `<text x="${cx}" y="${y0 + rowXH / 2 + 5}" text-anchor="middle" font-family="Times New Roman, serif" font-size="15" fill="#0f172a">${escapeXml(xText)}</text>`
    );

    if (i > 0 && i < N - 1) {
      if (isAsymptoteCol[i]) {
        elements.push(
          `<line x1="${cx - 2.2}" y1="${yRowYpTop}" x2="${cx - 2.2}" y2="${yBottom}" stroke="#0f172a" stroke-width="1.15"/>`
        );
        elements.push(
          `<line x1="${cx + 2.2}" y1="${yRowYpTop}" x2="${cx + 2.2}" y2="${yBottom}" stroke="#0f172a" stroke-width="1.15"/>`
        );
      } else {
        const markText = formatMathSvgLabel(nodeMarks[i] || '0');
        elements.push(
          `<text x="${cx}" y="${yRowYpTop + rowYpH / 2 + 5}" text-anchor="middle" font-family="Times New Roman, serif" font-size="15" fill="#0f172a">${escapeXml(markText)}</text>`
        );
      }
    }
  }

  // Dấu +, - ở chính giữa từng khoảng trên hàng y'
  const intervalDirs: Array<'up' | 'down'> = [];
  for (let k = 0; k < N - 1; k += 1) {
    const midX = (colX(k) + colX(k + 1)) / 2;
    const rawSign = (intervalSigns[k] || '').trim();
    const isMinus = rawSign.includes('-');
    const isPlus = rawSign.includes('+');

    let dir: 'up' | 'down' = 'up';
    if (isMinus && !isPlus) {
      dir = 'down';
    } else if (isPlus && !isMinus) {
      dir = 'up';
    } else {
      const leftNum = parseNumericComparable(yRightAtCol[k]);
      const rightNum = parseNumericComparable(yLeftAtCol[k + 1]);
      if (leftNum !== null && rightNum !== null && rightNum < leftNum) {
        dir = 'down';
      }
    }
    intervalDirs.push(dir);

    const signDisplay = isMinus && !isPlus ? '−' : isPlus && !isMinus ? '+' : formatMathSvgLabel(rawSign);
    if (signDisplay) {
      elements.push(
        `<text x="${midX}" y="${yRowYpTop + rowYpH / 2 + 5}" text-anchor="middle" font-family="Times New Roman, serif" font-weight="bold" font-size="16" fill="#0f172a">${escapeXml(signDisplay)}</text>`
      );
    }
  }

  // Xác định cao độ (high / mid / low) của từng giá trị y tại các cột và vẽ mũi tên chéo ↗ ↘
  const yTopPos = yRowYTop + 21;
  const yMidPos = yRowYTop + rowYH / 2 + 5;
  const yBotPos = yBottom - 13;

  const getYAnchor = (val: string, dirHint: 'top' | 'bot' | 'mid') => {
    const comp = parseNumericComparable(val);
    if (comp === Number.POSITIVE_INFINITY) return yTopPos;
    if (comp === Number.NEGATIVE_INFINITY) return yBotPos;
    if (dirHint === 'top') return yTopPos;
    if (dirHint === 'bot') return yBotPos;
    return yMidPos;
  };

  for (let i = 0; i < N; i += 1) {
    const cx = colX(i);
    if (isAsymptoteCol[i]) {
      const prevDir = i > 0 ? intervalDirs[i - 1] : 'up';
      const nextDir = i < N - 1 ? intervalDirs[i] : 'up';
      const leftY = getYAnchor(yLeftAtCol[i], prevDir === 'up' ? 'top' : 'bot');
      const rightY = getYAnchor(yRightAtCol[i], nextDir === 'up' ? 'bot' : 'top');
      const leftLabel = formatMathSvgLabel(yLeftAtCol[i]);
      const rightLabel = formatMathSvgLabel(yRightAtCol[i]);
      if (leftLabel) {
        elements.push(
          `<text x="${cx - 8}" y="${leftY}" text-anchor="end" font-family="Times New Roman, serif" font-size="14" fill="#0f172a">${escapeXml(leftLabel)}</text>`
        );
      }
      if (rightLabel) {
        elements.push(
          `<text x="${cx + 8}" y="${rightY}" text-anchor="start" font-family="Times New Roman, serif" font-size="14" fill="#0f172a">${escapeXml(rightLabel)}</text>`
        );
      }
    } else {
      let hint: 'top' | 'bot' | 'mid' = 'mid';
      if (i === 0) {
        hint = intervalDirs[0] === 'up' ? 'bot' : 'top';
      } else if (i === N - 1) {
        hint = intervalDirs[N - 2] === 'up' ? 'top' : 'bot';
      } else {
        const leftDir = intervalDirs[i - 1];
        const rightDir = intervalDirs[i];
        if (leftDir === 'up' && rightDir === 'down') hint = 'top';
        else if (leftDir === 'down' && rightDir === 'up') hint = 'bot';
        else hint = 'mid';
      }
      const label = formatMathSvgLabel(yLeftAtCol[i]);
      if (label) {
        const posY = getYAnchor(yLeftAtCol[i], hint);
        elements.push(
          `<text x="${cx}" y="${posY}" text-anchor="middle" font-family="Times New Roman, serif" font-size="14" fill="#0f172a">${escapeXml(label)}</text>`
        );
      }
    }
  }

  // Vẽ các mũi tên biến thiên chéo nối giữa hai cột liên tiếp
  for (let k = 0; k < N - 1; k += 1) {
    const dir = intervalDirs[k];
    const leftLabel = formatMathSvgLabel(yRightAtCol[k]);
    const rightLabel = formatMathSvgLabel(yLeftAtCol[k + 1]);

    const leftPad = isAsymptoteCol[k]
      ? Math.min(34, 12 + leftLabel.length * 6.5)
      : Math.min(26, 8 + leftLabel.length * 4.2);
    const rightPad = isAsymptoteCol[k + 1]
      ? Math.min(34, 12 + rightLabel.length * 6.5)
      : Math.min(26, 8 + rightLabel.length * 4.2);

    const startX = colX(k) + leftPad;
    const endX = colX(k + 1) - rightPad;

    const startY = dir === 'up' ? yBottom - 19 : yRowYTop + 17;
    const endY = dir === 'up' ? yRowYTop + 17 : yBottom - 19;

    if (endX - startX >= 14) {
      elements.push(
        `<line x1="${startX}" y1="${startY}" x2="${endX}" y2="${endY}" stroke="#0f172a" stroke-width="1.35" marker-end="url(#vt-arrow)"/>`
      );
    }
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${svgW} ${svgH}" width="${svgW}" height="${svgH}">
  <defs>
    <marker id="vt-arrow" markerWidth="8" markerHeight="7" refX="7" refY="3.5" orient="auto" markerUnits="userSpaceOnUse">
      <path d="M0,0.5 L7.5,3.5 L0,6.5 z" fill="#0f172a"/>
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

  const svgW = 360;
  const svgH = 280;
  const pad = { left: 32, right: 26, top: 24, bottom: 26 };
  const plotW = svgW - pad.left - pad.right;
  const plotH = svgH - pad.top - pad.bottom;

  const toPxX = (x: number) => pad.left + ((x - xMin) / (xMax - xMin)) * plotW;
  const toPxY = (y: number) => pad.top + ((yMax - y) / (yMax - yMin)) * plotH;

  const elements: string[] = [];

  // Lưới ô mờ nhẹ giúp đọc đồ thị chuẩn xác
  const xStep = chooseNiceTickStep(xMax - xMin);
  const yStep = chooseNiceTickStep(yMax - yMin);

  for (let gx = Math.ceil(xMin / xStep) * xStep; gx <= xMax; gx += xStep) {
    const px = toPxX(gx);
    elements.push(
      `<line x1="${px.toFixed(1)}" y1="${pad.top}" x2="${px.toFixed(1)}" y2="${pad.top + plotH}" stroke="#f1f5f9" stroke-width="1"/>`
    );
  }
  for (let gy = Math.ceil(yMin / yStep) * yStep; gy <= yMax; gy += yStep) {
    const py = toPxY(gy);
    elements.push(
      `<line x1="${pad.left}" y1="${py.toFixed(1)}" x2="${pad.left + plotW}" y2="${py.toFixed(1)}" stroke="#f1f5f9" stroke-width="1"/>`
    );
  }

  // Trục Ox, Oy có mũi tên chuẩn
  const xAxisInView = yMin <= 0 && yMax >= 0;
  const yAxisInView = xMin <= 0 && xMax >= 0;
  const axisY = xAxisInView ? toPxY(0) : pad.top + plotH;
  const axisX = yAxisInView ? toPxX(0) : pad.left;

  elements.push(
    `<line x1="${pad.left - 8}" y1="${axisY.toFixed(1)}" x2="${pad.left + plotW + 12}" y2="${axisY.toFixed(1)}" stroke="#0f172a" stroke-width="1.35" marker-end="url(#fg-arrow)"/>`
  );
  elements.push(
    `<line x1="${axisX.toFixed(1)}" y1="${pad.top + plotH + 8}" x2="${axisX.toFixed(1)}" y2="${pad.top - 12}" stroke="#0f172a" stroke-width="1.35" marker-end="url(#fg-arrow)"/>`
  );

  // Nhãn O, x, y
  elements.push(
    `<text x="${pad.left + plotW + 15}" y="${(axisY + 4).toFixed(1)}" font-family="Times New Roman, serif" font-style="italic" font-size="14" fill="#0f172a">x</text>`
  );
  elements.push(
    `<text x="${(axisX + 7).toFixed(1)}" y="${pad.top - 7}" font-family="Times New Roman, serif" font-style="italic" font-size="14" fill="#0f172a">y</text>`
  );
  if (xAxisInView && yAxisInView) {
    elements.push(
      `<text x="${(axisX - 11).toFixed(1)}" y="${(axisY + 14).toFixed(1)}" font-family="Times New Roman, serif" font-style="italic" font-size="13" fill="#0f172a">O</text>`
    );
  }

  const labeledX = new Set<string>(['0']);
  const labeledY = new Set<string>(['0']);

  // Tiệm cận đứng / ngang / xiên nét đứt bên trong vùng vẽ
  const clippedElements: string[] = [];
  const asymptotesX = Array.isArray(data.asymptotes_x) ? data.asymptotes_x : [];
  for (const ax of asymptotesX) {
    const val = Number(ax);
    if (!Number.isFinite(val)) continue;
    const px = toPxX(val);
    clippedElements.push(
      `<line x1="${px.toFixed(1)}" y1="${pad.top}" x2="${px.toFixed(1)}" y2="${pad.top + plotH}" stroke="#475569" stroke-width="1.2" stroke-dasharray="5,4"/>`
    );
  }

  const asymptotesY = Array.isArray(data.asymptotes_y) ? data.asymptotes_y : [];
  for (const ay of asymptotesY) {
    const val = Number(ay);
    if (!Number.isFinite(val)) continue;
    const py = toPxY(val);
    clippedElements.push(
      `<line x1="${pad.left}" y1="${py.toFixed(1)}" x2="${pad.left + plotW}" y2="${py.toFixed(1)}" stroke="#475569" stroke-width="1.2" stroke-dasharray="5,4"/>`
    );
  }

  if (data.oblique_asymptote) {
    const yL = evaluateMathExpression(data.oblique_asymptote, xMin);
    const yR = evaluateMathExpression(data.oblique_asymptote, xMax);
    if (yL !== null && yR !== null) {
      clippedElements.push(
        `<line x1="${toPxX(xMin).toFixed(1)}" y1="${toPxY(yL).toFixed(1)}" x2="${toPxX(xMax).toFixed(1)}" y2="${toPxY(yR).toFixed(1)}" stroke="#475569" stroke-width="1.2" stroke-dasharray="5,4"/>`
      );
    }
  }

  // Vẽ đường cong hàm số y = f(x) với tự động ngắt nhánh tại tiệm cận
  const samples = 420;
  const ySpan = yMax - yMin;
  const yPadMargin = ySpan * 0.45;
  const segments: Array<Array<[number, number]>> = [];
  let currentSeg: Array<[number, number]> = [];
  let prevY: number | null = null;

  for (let s = 0; s <= samples; s += 1) {
    const x = xMin + (s / samples) * (xMax - xMin);
    const nearAsym = asymptotesX.some((ax) => Math.abs(x - Number(ax)) < (xMax - xMin) / (samples * 1.1));
    const y = nearAsym ? null : evaluateMathExpression(expr, x);

    if (y === null || !Number.isFinite(y) || y < yMin - yPadMargin || y > yMax + yPadMargin) {
      if (currentSeg.length > 1) segments.push(currentSeg);
      currentSeg = [];
      prevY = null;
      continue;
    }

    if (prevY !== null && Math.abs(y - prevY) > ySpan * 1.2) {
      if (currentSeg.length > 1) segments.push(currentSeg);
      currentSeg = [];
    }

    currentSeg.push([toPxX(x), toPxY(y)]);
    prevY = y;
  }
  if (currentSeg.length > 1) {
    segments.push(currentSeg);
  }

  for (const seg of segments) {
    const d = seg
      .map((pt, idx) => `${idx === 0 ? 'M' : 'L'}${pt[0].toFixed(2)},${pt[1].toFixed(2)}`)
      .join(' ');
    clippedElements.push(
      `<path d="${d}" fill="none" stroke="#1d4ed8" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/>`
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
          `<line x1="${px.toFixed(1)}" y1="${py.toFixed(1)}" x2="${px.toFixed(1)}" y2="${axisY.toFixed(1)}" stroke="#475569" stroke-width="1.05" stroke-dasharray="4,3"/>`
        );
      }
      if (yAxisInView) {
        elements.push(
          `<line x1="${px.toFixed(1)}" y1="${py.toFixed(1)}" x2="${axisX.toFixed(1)}" y2="${py.toFixed(1)}" stroke="#475569" stroke-width="1.05" stroke-dasharray="4,3"/>`
        );
      }
    }

    elements.push(
      `<circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="3.2" fill="#0f172a"/>`
    );

    if (Math.abs(kx) > 1e-6 && xAxisInView) {
      const kLabel = formatTickNum(kx);
      if (!labeledX.has(kLabel)) {
        labeledX.add(kLabel);
        const yTextPos = ky >= 0 ? axisY + 14 : axisY - 6;
        elements.push(
          `<line x1="${px.toFixed(1)}" y1="${(axisY - 2.5).toFixed(1)}" x2="${px.toFixed(1)}" y2="${(axisY + 2.5).toFixed(1)}" stroke="#0f172a" stroke-width="1.1"/>`
        );
        elements.push(
          `<text x="${px.toFixed(1)}" y="${yTextPos.toFixed(1)}" text-anchor="middle" font-family="Times New Roman, serif" font-size="11.5" fill="#0f172a">${escapeXml(kLabel)}</text>`
        );
      }
    }
    if (Math.abs(ky) > 1e-6 && yAxisInView) {
      const kLabel = formatTickNum(ky);
      if (!labeledY.has(kLabel)) {
        labeledY.add(kLabel);
        const xTextPos = kx >= 0 ? axisX - 7 : axisX + 7;
        const anchor = kx >= 0 ? 'end' : 'start';
        elements.push(
          `<line x1="${(axisX - 2.5).toFixed(1)}" y1="${py.toFixed(1)}" x2="${(axisX + 2.5).toFixed(1)}" y2="${py.toFixed(1)}" stroke="#0f172a" stroke-width="1.1"/>`
        );
        elements.push(
          `<text x="${xTextPos.toFixed(1)}" y="${(py + 4).toFixed(1)}" text-anchor="${anchor}" font-family="Times New Roman, serif" font-size="11.5" fill="#0f172a">${escapeXml(kLabel)}</text>`
        );
      }
    }
  }

  // Nhãn số trên vạch chia chuẩn nếu không có key_points
  if (keyPoints.length === 0) {
    for (let gx = Math.ceil(xMin / xStep) * xStep; gx <= xMax; gx += xStep) {
      if (Math.abs(gx) < 1e-6) continue;
      const lbl = formatTickNum(gx);
      if (labeledX.has(lbl)) continue;
      labeledX.add(lbl);
      const px = toPxX(gx);
      elements.push(
        `<line x1="${px.toFixed(1)}" y1="${(axisY - 2.5).toFixed(1)}" x2="${px.toFixed(1)}" y2="${(axisY + 2.5).toFixed(1)}" stroke="#0f172a" stroke-width="1"/>`
      );
      elements.push(
        `<text x="${px.toFixed(1)}" y="${(axisY + 14).toFixed(1)}" text-anchor="middle" font-family="Times New Roman, serif" font-size="11" fill="#334155">${escapeXml(lbl)}</text>`
      );
    }
    for (let gy = Math.ceil(yMin / yStep) * yStep; gy <= yMax; gy += yStep) {
      if (Math.abs(gy) < 1e-6) continue;
      const lbl = formatTickNum(gy);
      if (labeledY.has(lbl)) continue;
      labeledY.add(lbl);
      const py = toPxY(gy);
      elements.push(
        `<line x1="${(axisX - 2.5).toFixed(1)}" y1="${py.toFixed(1)}" x2="${(axisX + 2.5).toFixed(1)}" y2="${py.toFixed(1)}" stroke="#0f172a" stroke-width="1"/>`
      );
      elements.push(
        `<text x="${(axisX - 6).toFixed(1)}" y="${(py + 4).toFixed(1)}" text-anchor="end" font-family="Times New Roman, serif" font-size="11" fill="#334155">${escapeXml(lbl)}</text>`
      );
    }
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${svgW} ${svgH}" width="${svgW}" height="${svgH}">
  <defs>
    <marker id="fg-arrow" markerWidth="8" markerHeight="7" refX="7" refY="3.5" orient="auto" markerUnits="userSpaceOnUse">
      <path d="M0,0.5 L7.5,3.5 L0,6.5 z" fill="#0f172a"/>
    </marker>
    <clipPath id="fg-clip">
      <rect x="${pad.left}" y="${pad.top}" width="${plotW}" height="${plotH}"/>
    </clipPath>
  </defs>
  <rect x="0" y="0" width="${svgW}" height="${svgH}" fill="#ffffff"/>
  ${elements.join('\n  ')}
</svg>`;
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
}): { function_graph: FunctionGraphData; figure_svg: string } | null {
  const promptText = (input.prompt || '').trim();
  if (!promptText || !GRAPH_CONTEXT_HINT_RE.test(promptText)) {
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
