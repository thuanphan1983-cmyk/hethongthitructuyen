/**
 * Chuẩn hóa nội dung câu hỏi Toán & phân tách bảng Markdown / HTML sang mô hình bảng có cấu trúc.
 * Dùng chung ở cả server (Gemini normalizer, PDF crop guard) và UI (Xem trước Giáo viên + Phòng thi Học sinh).
 */

export interface ParsedTableCell {
  isHeader: boolean;
  colSpan: number;
  rowSpan: number;
  content: string;
  bgColor?: string;
  textColor?: string;
}

export interface ParsedTableRow {
  inHeader: boolean;
  cells: ParsedTableCell[];
}

export interface ParsedTableModel {
  rows: ParsedTableRow[];
}

export type ContentBlock =
  | { type: 'prose'; content: string }
  | { type: 'table'; table: ParsedTableModel };

const MATH_SEGMENT_RE =
  /(\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)|(?<!\\)\$(?!\$)(?:\\.|[^$\\])+\$)/g;

export function restoreLatexControlCharsInText(text: string): string {
  if (!text || typeof text !== 'string') return '';
  if (/^\s*<svg[\s>]/i.test(text)) return text;
  return text
    .replace(/\x0c/g, '\\f')
    .replace(/\x08/g, '\\b')
    .replace(/\x0b/g, '\\v')
    .replace(
      /\t(?=(?:ext|imes|an|anh|heta|o|riangle|riangledown|riangleq|au|op|ilde)(?![a-z]))/g,
      '\\t'
    )
    .replace(
      /\r(?=(?:ightarrow|ightleftharpoons|ightleftarrows|ight|ho|angle|ceil|floor|m)(?![a-z]))/g,
      '\\r'
    );
}

/**
 * Chuẩn hóa biểu thức LaTeX đơn lẻ (không chứa cặp $...$) theo chuẩn SGK Việt Nam (Toán - Lý - Hóa - Sinh):
 * - `\lim_{...}` -> `\lim\limits_{...}`
 * - `\sum_{...}` -> `\sum\limits_{...}`
 * - `\dx`, `\dy`, `\dt`, `\du`, `\degree`, `°C`, `°K`
 */
export function formatLatexExpressionForVN(expr: string): string {
  if (!expr || typeof expr !== 'string') return '';
  return restoreLatexControlCharsInText(expr)
    .replace(
      /\\(lim(?:sup|inf)?)(?![a-zA-Z])(?:\s*\\(?:no)?limits)*\s*_/g,
      '\\$1\\limits_'
    )
    .replace(
      /\\sum(?![a-zA-Z])(?:\s*\\(?:no)?limits)*\s*(?=[_^])/g,
      '\\sum\\limits'
    )
    .replace(/\\degree\b/g, '^\\circ')
    .replace(/°C\b/g, '^\\circ\\text{C}')
    .replace(/°K\b/g, '^\\circ\\text{K}')
    .replace(/°/g, '^\\circ')
    .replace(/\\dx(?![a-zA-Z])/g, '\\,dx')
    .replace(/\\dy(?![a-zA-Z])/g, '\\,dy')
    .replace(/\\dt(?![a-zA-Z])/g, '\\,dt')
    .replace(/\\du(?![a-zA-Z])/g, '\\,du');
}

/**
 * Bộ tiền xử lý công thức Toán chuẩn SGK Việt Nam cho văn bản chứa `$...$`, `$$...$$`, `\(...\)`, `\[...\]`:
 * tự động nâng cấp mọi `\lim_{...}` -> `\lim\limits_{...}` và `\sum_{...}` -> `\sum\limits_{...}`
 * để KaTeX và Word Equation hiển thị phần cận chính giữa bên dưới ký hiệu.
 */
function extractBalancedBracedSpan(
  str: string,
  openBraceIndex: number
): number {
  if (str[openBraceIndex] !== '{') return -1;
  let depth = 0;
  for (let i = openBraceIndex; i < str.length; i += 1) {
    const ch = str[i];
    if (ch === '\\') {
      i += 1;
      continue;
    }
    if (ch === '{') depth += 1;
    else if (ch === '}') {
      depth -= 1;
      if (depth === 0) return i + 1;
    }
  }
  return -1;
}

const TWO_ARG_BARE_MACROS = ['\\frac{', '\\dfrac{', '\\tfrac{', '\\binom{'] as const;
const OPT_ARG_BARE_MACROS = ['\\sqrt{', '\\sqrt['] as const;
const ONE_ARG_BARE_MACROS = [
  '\\ce{',
  '\\pu{',
  '\\overrightarrow{',
  '\\vec{',
  '\\overline{',
  '\\widehat{',
  '\\widetilde{',
] as const;
const ALL_BARE_BRACED_MACROS = [
  ...TWO_ARG_BARE_MACROS,
  ...OPT_ARG_BARE_MACROS,
  ...ONE_ARG_BARE_MACROS,
] as const;

function skipWs(text: string, idx: number): number {
  let cursor = idx;
  while (cursor < text.length && /\s/.test(text[cursor])) {
    cursor += 1;
  }
  return cursor;
}

function extractBalancedBracketSpan(str: string, openBracketIndex: number): number {
  if (str[openBracketIndex] !== '[') return -1;
  let depth = 0;
  for (let i = openBracketIndex; i < str.length; i += 1) {
    const ch = str[i];
    if (ch === '\\') {
      i += 1;
      continue;
    }
    if (ch === '[') depth += 1;
    else if (ch === ']') {
      depth -= 1;
      if (depth === 0) return i + 1;
    }
  }
  return -1;
}

/**
 * Bọc các lệnh Hóa học / Toán học (`\ce{...}`, `\frac{...}{...}`, `\sqrt{...}`, `\vec{...}`, ...)
 * bị rơi ra ngoài cặp `$...$` vào trong `$...$` để cả KaTeX trên Web và Word OMML đều hiển thị chuẩn.
 */
export function wrapBareChemMacrosInText(text: string): string {
  if (
    !text ||
    !ALL_BARE_BRACED_MACROS.some((macro) => text.includes(macro))
  ) {
    return text;
  }
  let out = '';
  let idx = 0;
  while (idx < text.length) {
    const slice = text.slice(idx);
    let nextRel = -1;
    let matchedMacro = '';

    for (const macro of ALL_BARE_BRACED_MACROS) {
      const pos = slice.indexOf(macro);
      if (pos >= 0 && (nextRel < 0 || pos < nextRel)) {
        nextRel = pos;
        matchedMacro = macro;
      }
    }

    if (nextRel < 0) {
      out += slice;
      break;
    }

    const absStart = idx + nextRel;
    out += slice.slice(0, nextRel);

    let endIdx = -1;
    if (matchedMacro === '\\sqrt[') {
      const bracketStart = absStart + matchedMacro.length - 1;
      const afterBracket = extractBalancedBracketSpan(text, bracketStart);
      if (afterBracket > 0) {
        const braceStart = skipWs(text, afterBracket);
        endIdx = extractBalancedBracedSpan(text, braceStart);
      }
    } else {
      const firstBraceStart = absStart + matchedMacro.length - 1;
      const afterFirstBrace = extractBalancedBracedSpan(text, firstBraceStart);
      if (afterFirstBrace > 0) {
        if ((TWO_ARG_BARE_MACROS as readonly string[]).includes(matchedMacro)) {
          const secondBraceStart = skipWs(text, afterFirstBrace);
          const afterSecondBrace = extractBalancedBracedSpan(text, secondBraceStart);
          endIdx = afterSecondBrace > 0 ? afterSecondBrace : afterFirstBrace;
        } else {
          endIdx = afterFirstBrace;
        }
      }
    }

    if (endIdx < 0) {
      out += text.slice(absStart);
      break;
    }

    out += `$${text.slice(absStart, endIdx)}$`;
    idx = endIdx;
  }
  return out;
}

export function formatMathForVN(text?: string | null): string {
  if (!text || typeof text !== 'string') return '';
  let result = '';
  let lastIdx = 0;
  let match: RegExpExecArray | null;
  MATH_SEGMENT_RE.lastIndex = 0;

  while ((match = MATH_SEGMENT_RE.exec(text)) !== null) {
    if (match.index > lastIdx) {
      result += wrapBareChemMacrosInText(text.slice(lastIdx, match.index));
    }
    result += formatLatexExpressionForVN(match[0]);
    lastIdx = MATH_SEGMENT_RE.lastIndex;
  }

  if (lastIdx < text.length) {
    result += wrapBareChemMacrosInText(text.slice(lastIdx));
  }

  return result;
}

// Bảo vệ các lệnh LaTeX bắt đầu bằng \n như \ne, \neq, \nu, \nabla, \not, \newline...
const ESCAPED_NEWLINE_OUTSIDE_LATEX_RE =
  /(?<!\\)(?:\\r)?\\n(?!(?:e\b|eq\b|ewline\b|abla\b|u\b|ot\b|exists\b|leq\b|geq\b|less\b|gtr\b|sim\b|mid\b|parallel\b|subset\b|subseteq\b|supset\b|supseteq\b|cong\b|equiv\b|approx\b|rightarrow\b|leftarrow\b|leftrightarrow\b|Rightarrow\b|Leftarrow\b|Leftrightarrow\b|vdash\b|vDash\b|models\b|triangleleft\b|triangleright\b|angle\b|mathbb\b|mathbf\b|mathrm\b|mathit\b|mathsf\b|text\b|ormalsize\b|oindent\b|icefrac\b|onumber\b))/g;

const MARKDOWN_DIVIDER_RE =
  /^\s*\|?(?:\s*:?-{2,}:?\s*\|)+(?:\s*:?-{2,}:?\s*)?\|?\s*$/;

function unescapeProseNewlines(text: string): string {
  if (!text) return '';
  let result = '';
  let lastIdx = 0;
  let match: RegExpExecArray | null;
  MATH_SEGMENT_RE.lastIndex = 0;

  while ((match = MATH_SEGMENT_RE.exec(text)) !== null) {
    if (match.index > lastIdx) {
      const prose = text.slice(lastIdx, match.index);
      result += prose
        .replace(/(?:\\\\r)?\\\\n/g, '\n')
        .replace(ESCAPED_NEWLINE_OUTSIDE_LATEX_RE, '\n');
    }
    // Bên trong vùng Toán chỉ thay thế nếu có mẫu bảng bị kẹt sau \n
    result += match[0];
    lastIdx = MATH_SEGMENT_RE.lastIndex;
  }

  if (lastIdx < text.length) {
    const tail = text.slice(lastIdx);
    result += tail
      .replace(/(?:\\\\r)?\\\\n/g, '\n')
      .replace(ESCAPED_NEWLINE_OUTSIDE_LATEX_RE, '\n');
  }

  return result;
}

/**
 * Tách các vị trí dấu `|` ngoài công thức Toán `$...$` trên một dòng.
 */
function findOutsideMathPipePositions(line: string): number[] {
  const positions: number[] = [];
  let inInlineDollar = false;
  let inDoubleDollar = false;

  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '\\' && i + 1 < line.length) {
      i += 1;
      continue;
    }
    if (ch === '$') {
      if (!inInlineDollar && line[i + 1] === '$') {
        inDoubleDollar = !inDoubleDollar;
        i += 1;
        continue;
      }
      if (!inDoubleDollar) {
        inInlineDollar = !inInlineDollar;
      }
      continue;
    }
    if (ch === '|' && !inInlineDollar && !inDoubleDollar) {
      positions.push(i);
    }
  }
  return positions;
}

/**
 * Chuẩn hóa các bảng bị dính trên cùng 1 dòng:
 * 1) "Cho bảng số liệu sau: | Thời gian | [0,5; 1,0) | ... |" -> tách dòng trước dấu `|` mở bảng
 * 2) "| Hàng 1 | 1 | 2 | | Hàng 2 | 3 | 4 |" -> chèn xuống dòng giữa hai hàng nối tiếp
 */
function splitInlineGluedTableLines(line: string): string[] {
  let working = line;
  const pipePositions = findOutsideMathPipePositions(working);
  if (pipePositions.length < 3) return [working];

  // Nếu trước dấu | đầu tiên vẫn có văn bản đề bài (VD: "Cho bảng sau: | A | B |"), tách xuống dòng
  const firstPipe = pipePositions[0];
  const leading = working.slice(0, firstPipe).trim();
  const outLines: string[] = [];

  if (leading.length > 0) {
    // Chỉ tách khi phần sau dấu | đầu tiên thực sự có cấu trúc bảng (>= 2 cột)
    if (pipePositions.length >= 3) {
      outLines.push(leading);
      working = working.slice(firstPipe).trimStart();
    } else {
      return [working];
    }
  }

  // Tách các hàng bị dính liền theo mẫu "| cell | | next_cell |" nếu số cột cân xứng
  const remainingPipes = findOutsideMathPipePositions(working);
  if (remainingPipes.length >= 6) {
    const rowSplitIndices: number[] = [];
    for (let k = 2; k < remainingPipes.length - 2; k += 1) {
      const pEnd = remainingPipes[k];
      const pStart = remainingPipes[k + 1];
      const between = working.slice(pEnd + 1, pStart);
      if (/^\s*$/.test(between) && pStart > pEnd) {
        // Kiểm tra vế trước có ít nhất 2 cột và vế sau bắt đầu một hàng hợp lệ
        const cellsBefore = k;
        const cellsAfterMin = remainingPipes.length - 1 - (k + 1);
        if (cellsBefore >= 2 && cellsAfterMin >= 2) {
          rowSplitIndices.push(pStart);
        }
      }
    }
    if (rowSplitIndices.length > 0) {
      let prev = 0;
      for (const splitPos of rowSplitIndices) {
        const chunk = working.slice(prev, splitPos).trim();
        if (chunk) outLines.push(chunk);
        prev = splitPos;
      }
      const lastChunk = working.slice(prev).trim();
      if (lastChunk) outLines.push(lastChunk);
      return outLines;
    }
  }

  outLines.push(working);
  return outLines;
}

/**
 * Chuẩn hóa văn bản câu hỏi: đổi ký tự `\r\n` và `\n` bị escape thành xuống dòng thật,
 * tách gọn bảng pipe bị dính liền dòng văn bản.
 */
export interface NormalizeQuestionOptions {
  /**
   * Mặc định `true`: xóa sạch toàn bộ thẻ `<img ...>` khỏi chuỗi văn bản câu hỏi
   * (vì ảnh minh họa câu hỏi đã được render ở khung ảnh riêng bên dưới câu hỏi).
   * Đặt `false` cho phương án/mệnh đề inline có thể chứa ảnh URL hợp lệ.
   */
  stripAllImages?: boolean;
  /**
   * Chỉ giữ `<img src="DOCX_IMG_...">` tạm thời trên server trước bước map sang URL thật.
   */
  preserveDocxPlaceholders?: boolean;
}

const IMG_SRC_ATTR_RE = /\bsrc\s*=\s*(?:"([^"]+)"|'([^']+)')/i;

function isAllowedInlineImgSrc(src: string, preserveDocxPlaceholders: boolean): boolean {
  const trimmed = src.trim();
  if (!trimmed) return false;
  if (preserveDocxPlaceholders && /^DOCX_IMG_\d+$/i.test(trimmed)) {
    return true;
  }
  if (/^https?:\/\//i.test(trimmed)) return true;
  if (/^data:image\/(?:png|jpeg|jpg|gif|webp|bmp);base64,/i.test(trimmed)) return true;
  return false;
}

function sanitizeImageTags(text: string, options?: NormalizeQuestionOptions): string {
  const stripAll = options?.stripAllImages ?? true;
  const preserveDocx = options?.preserveDocxPlaceholders ?? false;

  if (stripAll) {
    return text.replace(/<img\b[^>]*>/gi, '');
  }

  return text.replace(/<img\b[^>]*>/gi, (tag) => {
    const match = tag.match(IMG_SRC_ATTR_RE);
    const src = match ? match[1] || match[2] || '' : '';
    return isAllowedInlineImgSrc(src, preserveDocx) ? tag : '';
  });
}

function convertHtmlBreaksToNewlines(text: string): string {
  return text
    .replace(/[ \t]*<br(?:\s+[^>]*)?\s*\/?>[ \t]*/gi, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n[ \t]+/g, '\n');
}

export function normalizeQuestionContent(
  raw?: string | null,
  options?: NormalizeQuestionOptions
): string {
  if (!raw || typeof raw !== 'string') return '';
  const healedControls = restoreLatexControlCharsInText(raw);
  const withoutImages = sanitizeImageTags(healedControls, options);
  const unifiedNewlines = withoutImages.replace(/\r\n?/g, '\n');
  const unescaped = unescapeProseNewlines(unifiedNewlines);
  const withRealBreaks = convertHtmlBreaksToNewlines(unescaped)
    .replace(/ {2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  if (!withRealBreaks) return '';
  const rawLines = withRealBreaks.split('\n');
  const normalizedLines: string[] = [];
  for (const line of rawLines) {
    const cleanedDividerLine = line.replace(
      /^(\s*\|(?:\s*:?-{2,}:?\s*\|)+)\s*[:.]+\s*$/,
      '$1'
    );
    normalizedLines.push(...splitInlineGluedTableLines(cleanedDividerLine));
  }
  const formatted = formatMathForVN(
    normalizedLines
      .join('\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim()
  );
  return formatted;
}

function decodeHtmlEntitiesBasic(str: string): string {
  return str
    .replace(/&nbsp;/gi, ' ')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&le;/gi, '≤')
    .replace(/&ge;/gi, '≥')
    .replace(/&ne;/gi, '≠')
    .replace(/&infin;/gi, '∞');
}

function cleanHtmlCellContent(rawCellHtml: string): string {
  const cleaned = rawCellHtml
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li)>/gi, '\n')
    .replace(/<(strong|b)\b[^>]*>([\s\S]*?)<\/\1>/gi, '**$2**')
    .replace(/<sup\b[^>]*>([\s\S]*?)<\/sup>/gi, '^$1')
    .replace(/<sub\b[^>]*>([\s\S]*?)<\/sub>/gi, '_$1')
    .replace(/<[^>]+>/g, '');
  return decodeHtmlEntitiesBasic(cleaned)
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function normalizeHtmlColorHex(rawColor?: string | null): string | undefined {
  if (!rawColor) return undefined;
  const c = rawColor.trim();
  const hex6 = c.match(/^#?([0-9A-Fa-f]{6})$/);
  if (hex6) return `#${hex6[1].toUpperCase()}`;
  const hex3 = c.match(/^#([0-9A-Fa-f])([0-9A-Fa-f])([0-9A-Fa-f])$/);
  if (hex3) {
    return `#${hex3[1]}${hex3[1]}${hex3[2]}${hex3[2]}${hex3[3]}${hex3[3]}`.toUpperCase();
  }
  const rgbMatch = c.match(/^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})/i);
  if (rgbMatch) {
    const toHex = (n: number) => Math.max(0, Math.min(255, n)).toString(16).padStart(2, '0');
    return `#${toHex(Number(rgbMatch[1]))}${toHex(Number(rgbMatch[2]))}${toHex(Number(rgbMatch[3]))}`.toUpperCase();
  }
  return undefined;
}

function extractCellColors(
  attrs: string,
  innerHtml: string
): { bgColor?: string; textColor?: string } {
  const styleMatch = attrs.match(/\bstyle\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
  const styleText = styleMatch ? styleMatch[1] ?? styleMatch[2] ?? '' : '';

  const bgCssMatch = styleText.match(/(?:^|;)\s*background(?:-color)?\s*:\s*([^;!]+)/i);
  const bgAttrMatch = attrs.match(/\bbgcolor\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
  const rawBg = (bgCssMatch?.[1] || bgAttrMatch?.[1] || bgAttrMatch?.[2] || '').trim();
  const parsedBg = normalizeHtmlColorHex(rawBg);
  const bgColor = parsedBg && parsedBg !== '#FFFFFF' ? parsedBg : undefined;

  const textCssMatch = styleText.match(/(?:^|;)\s*color\s*:\s*([^;!]+)/i);
  const spanColorMatch =
    !textCssMatch &&
    innerHtml.match(/<span\b[^>]*style\s*=\s*["'][^"']*(?:^|;)\s*color\s*:\s*([^;"'!]+)/i);
  const rawTxt = (textCssMatch?.[1] || (spanColorMatch ? spanColorMatch[1] : '') || '').trim();
  const parsedTxt = normalizeHtmlColorHex(rawTxt);
  const textColor = parsedTxt && parsedTxt !== '#000000' ? parsedTxt : undefined;

  return {
    ...(bgColor ? { bgColor } : {}),
    ...(textColor ? { textColor } : {}),
  };
}

export function parseHtmlTable(tableHtml: string): ParsedTableModel | null {
  const rows: ParsedTableRow[] = [];
  const headMatch = tableHtml.match(/<thead\b[^>]*>([\s\S]*?)<\/thead>/i);
  const headStart = headMatch?.index ?? -1;
  const headEnd = headStart >= 0 ? headStart + headMatch![0].length : -1;

  const trRegex = /<tr\b[^>]*>([\s\S]*?)<\/tr>/gi;
  let trMatch: RegExpExecArray | null;

  while ((trMatch = trRegex.exec(tableHtml)) !== null) {
    const inThead = headStart >= 0 && trMatch.index >= headStart && trMatch.index < headEnd;
    const trBody = trMatch[1];
    const cells: ParsedTableCell[] = [];
    const cellRegex = /<(th|td)\b([^>]*)>([\s\S]*?)<\/\1>/gi;
    let cellMatch: RegExpExecArray | null;

    while ((cellMatch = cellRegex.exec(trBody)) !== null) {
      const tag = cellMatch[1].toLowerCase();
      const attrs = cellMatch[2] || '';
      const inner = cellMatch[3] || '';

      const colMatch = attrs.match(/\bcolspan\s*=\s*(?:"(\d+)"|'(\d+)'|(\d+))/i);
      const rowMatch = attrs.match(/\browspan\s*=\s*(?:"(\d+)"|'(\d+)'|(\d+))/i);
      const colSpan = Math.max(
        1,
        parseInt((colMatch && (colMatch[1] || colMatch[2] || colMatch[3])) || '1', 10) || 1
      );
      const rowSpan = Math.max(
        1,
        parseInt((rowMatch && (rowMatch[1] || rowMatch[2] || rowMatch[3])) || '1', 10) || 1
      );
      const cellColors = extractCellColors(attrs, inner);

      cells.push({
        isHeader: tag === 'th' || inThead,
        colSpan,
        rowSpan,
        content: cleanHtmlCellContent(inner),
        ...cellColors,
      });
    }

    if (cells.length > 0) {
      rows.push({
        inHeader: inThead || cells.every((c) => c.isHeader),
        cells,
      });
    }
  }

  return rows.length > 0 ? transposeVerticalStatsTableIfNeeded({ rows }) : null;
}

const VARIATION_HEADER_CELL_RE = /^(?:x|y'|y|f'\(x\)|f\(x\)|g'\(x\)|g\(x\))$/i;
const STATS_HEADER_KEYWORDS_RE =
  /(nhóm|khoảng|lớp|giá\s*trị|tần\s*số|tần\s*suất|số\s*học\s*sinh|số\s*người|số\s*lần|số\s*ngày|cân\s*nặng|chiều\s*cao|điểm|thời\s*gian|quãng\s*đường|tuổi|doanh\s*thu|năng\s*suất|thu\s*nhập|nhiệt\s*độ|lượng\s*mưa|mức)/i;
const INTERVAL_CELL_RE =
  /(?:\[|\\left\[)\s*-?\d+(?:[.,]\d+)?\s*[;,]\s*-?\d+(?:[.,]\d+)?\s*(?:\)|\]|\\right\)|\\right\])/;

/**
 * Chuyển đổi bảng thống kê / mẫu số liệu ghép nhóm bị sinh theo dạng dọc (2-3 cột, nhiều hàng)
 * sang bảng ngang gọn gàng (2-3 hàng, nhiều cột) để tiết kiệm giấy in.
 */
export function transposeVerticalStatsTableIfNeeded(
  table: ParsedTableModel
): ParsedTableModel {
  const { rows } = table;
  if (rows.length < 4 || rows.length > 10) return table;

  const colCount = rows[0]?.cells.length ?? 0;
  if (colCount < 2 || colCount > 3) return table;

  const isUniformSimpleGrid = rows.every(
    (r) =>
      r.cells.length === colCount &&
      r.cells.every((c) => c.colSpan === 1 && c.rowSpan === 1)
  );
  if (!isUniformSimpleGrid) return table;

  // Không đụng bảng biến thiên / bảng xét dấu (chữ x, y', y ở cột đầu)
  const firstColTexts = rows.map((r) => r.cells[0].content.replace(/\$+/g, '').trim());
  if (firstColTexts.some((t) => VARIATION_HEADER_CELL_RE.test(t))) {
    return table;
  }

  const allCellsCompact = rows.every((r) =>
    r.cells.every((c) => c.content.replace(/\$+/g, '').trim().length <= 36)
  );
  if (!allCellsCompact) return table;

  const headerJoined = rows[0].cells.map((c) => c.content).join(' ');
  const hasStatsHeader = STATS_HEADER_KEYWORDS_RE.test(headerJoined);
  const bodyIntervalMatches = rows
    .slice(1)
    .filter((r) => INTERVAL_CELL_RE.test(r.cells[0].content)).length;
  const hasIntervalColumn = bodyIntervalMatches >= Math.max(2, rows.length - 2);

  if (!hasStatsHeader && !hasIntervalColumn) return table;

  const transposedRows: ParsedTableRow[] = [];
  for (let c = 0; c < colCount; c += 1) {
    transposedRows.push({
      inHeader: c === 0,
      cells: rows.map((r, rIdx) => ({
        isHeader: c === 0 || rIdx === 0,
        colSpan: 1,
        rowSpan: 1,
        content: r.cells[c].content,
        ...(r.cells[c].bgColor ? { bgColor: r.cells[c].bgColor } : {}),
        ...(r.cells[c].textColor ? { textColor: r.cells[c].textColor } : {}),
      })),
    });
  }

  return { rows: transposedRows };
}

function serializeParsedTableToMarkdown(table: ParsedTableModel): string {
  const colCount = table.rows[0]?.cells.length ?? 0;
  if (colCount === 0) return '';
  const formatRow = (row: ParsedTableRow) =>
    `| ${row.cells.map((c) => c.content.replace(/\|/g, '\\|').trim() || ' ').join(' | ')} |`;
  const lines: string[] = [formatRow(table.rows[0])];
  lines.push(`| ${Array.from({ length: colCount }, () => ':---:').join(' | ')} |`);
  for (let i = 1; i < table.rows.length; i += 1) {
    lines.push(formatRow(table.rows[i]));
  }
  return lines.join('\n');
}

/**
 * Chuyển trực tiếp bảng thống kê dạng dọc thành Markdown bảng ngang trong văn bản câu hỏi.
 */
export function transposeVerticalStatsMarkdownInText(rawInput: string): string {
  if (!rawInput || typeof rawInput !== 'string') return '';
  const lines = rawInput.split('\n');
  const outLines: string[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const nextLine = lines[i + 1];
    const startsDivider =
      isMarkdownPipeRow(line) &&
      typeof nextLine === 'string' &&
      MARKDOWN_DIVIDER_RE.test(nextLine);
    const startsPipes = isMarkdownPipeRow(line) && isMarkdownPipeRow(nextLine);

    if (startsDivider || startsPipes) {
      const tableLines: string[] = [line];
      let j = i + 1;
      while (j < lines.length) {
        const candidate = lines[j];
        if (
          isMarkdownPipeRow(candidate) ||
          (j === i + 1 && MARKDOWN_DIVIDER_RE.test(candidate))
        ) {
          tableLines.push(candidate);
          j += 1;
        } else {
          break;
        }
      }
      const parsed = parseMarkdownTable(tableLines);
      if (parsed && parsed.rows.length !== tableLines.filter((l) => !MARKDOWN_DIVIDER_RE.test(l)).length) {
        outLines.push(serializeParsedTableToMarkdown(parsed));
      } else {
        outLines.push(...tableLines);
      }
      i = j;
      continue;
    }

    outLines.push(line);
    i += 1;
  }

  return outLines.join('\n');
}

/**
 * Tách một hàng bảng Markdown theo dấu | nhưng KHÔNG làm vỡ dấu | nằm bên trong
 * biểu thức Toán $...$, \(...\) (VD: $|x - 1|$) hoặc ký tự escape \|.
 */
export function splitMarkdownTableRow(line: string): string[] {
  const trimmed = line.trim();
  const inner = trimmed.replace(/^\|/, '').replace(/\|$/, '');
  const cells: string[] = [];
  let current = '';
  let inInlineDollar = false;
  let inDoubleDollar = false;

  for (let i = 0; i < inner.length; i += 1) {
    const ch = inner[i];
    if (ch === '\\' && i + 1 < inner.length) {
      if (inner[i + 1] === '|') {
        current += '|';
        i += 1;
        continue;
      }
      current += ch + inner[i + 1];
      i += 1;
      continue;
    }

    if (ch === '$') {
      if (!inInlineDollar && inner[i + 1] === '$') {
        inDoubleDollar = !inDoubleDollar;
        current += '$$';
        i += 1;
        continue;
      }
      if (!inDoubleDollar) {
        inInlineDollar = !inInlineDollar;
      }
      current += ch;
      continue;
    }

    if (ch === '|' && !inInlineDollar && !inDoubleDollar) {
      cells.push(current.trim());
      current = '';
      continue;
    }

    current += ch;
  }

  cells.push(current.trim());
  return cells;
}

function isMarkdownPipeRow(line?: string): boolean {
  if (!line) return false;
  const trimmed = line.trim();
  if (!trimmed.startsWith('|')) return false;
  const pipes = findOutsideMathPipePositions(trimmed);
  return pipes.length >= 2;
}

export function parseMarkdownTable(lines: string[]): ParsedTableModel | null {
  if (lines.length < 2) return null;
  const hasDivider = MARKDOWN_DIVIDER_RE.test(lines[1]);
  const rows: ParsedTableRow[] = [];

  lines.forEach((line, idx) => {
    if (hasDivider && idx === 1) return;
    if (MARKDOWN_DIVIDER_RE.test(line)) return;
    const rawCells = splitMarkdownTableRow(line);
    if (rawCells.length === 0) return;
    const isHeaderRow = idx === 0 && (hasDivider || lines.length >= 2);
    rows.push({
      inHeader: isHeaderRow,
      cells: rawCells.map((text) => ({
        isHeader: isHeaderRow,
        colSpan: 1,
        rowSpan: 1,
        content: text,
      })),
    });
  });

  return rows.length > 0 ? transposeVerticalStatsTableIfNeeded({ rows }) : null;
}

function splitProseSegmentIntoMarkdownTables(segment: string): ContentBlock[] {
  const lines = segment.split('\n');
  const blocks: ContentBlock[] = [];
  let proseBuffer: string[] = [];

  const flushProse = () => {
    const joined = proseBuffer.join('\n');
    if (joined.trim()) {
      blocks.push({ type: 'prose', content: joined.replace(/^\n+|\n+$/g, '') });
    }
    proseBuffer = [];
  };

  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    const nextLine = lines[i + 1];

    const startsWithDividerTable =
      isMarkdownPipeRow(line) &&
      typeof nextLine === 'string' &&
      MARKDOWN_DIVIDER_RE.test(nextLine);
    const startsWithConsecutivePipeRows =
      isMarkdownPipeRow(line) && isMarkdownPipeRow(nextLine);

    if (startsWithDividerTable || startsWithConsecutivePipeRows) {
      flushProse();
      const tableLines: string[] = [line];
      let j = i + 1;
      while (j < lines.length) {
        const candidate = lines[j];
        if (
          isMarkdownPipeRow(candidate) ||
          (j === i + 1 && MARKDOWN_DIVIDER_RE.test(candidate))
        ) {
          tableLines.push(candidate);
          j += 1;
        } else {
          break;
        }
      }
      const parsed = parseMarkdownTable(tableLines);
      if (parsed) {
        blocks.push({ type: 'table', table: parsed });
      } else {
        blocks.push({ type: 'prose', content: tableLines.join('\n') });
      }
      i = j;
      continue;
    }

    proseBuffer.push(line);
    i += 1;
  }

  flushProse();
  return blocks;
}

/**
 * Kiểm tra mô hình bảng có phải là Bảng biến thiên / Bảng xét dấu (chứa y', f'(x), ↗, ↘, ±∞) hay không.
 */
export function isVariationTableModel(table: ParsedTableModel): boolean {
  const rows = table?.rows || [];
  if (rows.length < 2 || rows.length > 6) return false;

  const firstColCells = rows.map((r) =>
    (r.cells[0]?.content || '').replace(/\$+/g, '').replace(/\s+/g, '').trim()
  );
  const hasDerivativeRow = firstColCells.some((c) =>
    /^(?:y'|f'\(x\)|g'\(x\)|h'\(x\)|v'\(t\)|y'\(x\))$/i.test(c)
  );
  if (hasDerivativeRow) return true;

  const startsWithX = /^(?:x|t)$/i.test(firstColCells[0] || '');
  if (!startsWithX) return false;

  const allText = rows.flatMap((r) => r.cells.map((c) => c.content || '')).join(' ');
  return /(?:\\nearrow|\\searrow|\\uparrow|\\downarrow|↗|↘|\\infty|∞|\|\|)/i.test(allText);
}

/**
 * Loại bỏ các bảng biến thiên / bảng xét dấu viết bằng Markdown hoặc HTML thừa ra khỏi văn bản câu hỏi
 * khi câu hỏi đã có ảnh SVG bảng biến thiên chuẩn SGK bên dưới.
 */
export function stripVariationMarkdownTablesFromText(rawInput: string): string {
  if (!rawInput || typeof rawInput !== 'string') return '';

  // 1. Lọc bỏ HTML <table> nếu là bảng biến thiên
  let text = rawInput.replace(/<table\b[^>]*>[\s\S]*?<\/table>/gi, (htmlTbl) => {
    const parsed = parseHtmlTable(htmlTbl);
    return parsed && isVariationTableModel(parsed) ? '' : htmlTbl;
  });

  // 2. Lọc bỏ Markdown table nếu là bảng biến thiên
  const lines = text.split('\n');
  const outLines: string[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const nextLine = lines[i + 1];
    const startsDivider =
      isMarkdownPipeRow(line) &&
      typeof nextLine === 'string' &&
      MARKDOWN_DIVIDER_RE.test(nextLine);
    const startsPipes = isMarkdownPipeRow(line) && isMarkdownPipeRow(nextLine);

    if (startsDivider || startsPipes) {
      const tableLines: string[] = [line];
      let j = i + 1;
      while (j < lines.length) {
        const candidate = lines[j];
        if (
          isMarkdownPipeRow(candidate) ||
          (j === i + 1 && MARKDOWN_DIVIDER_RE.test(candidate))
        ) {
          tableLines.push(candidate);
          j += 1;
        } else {
          break;
        }
      }
      const parsed = parseMarkdownTable(tableLines);
      if (parsed && isVariationTableModel(parsed)) {
        i = j;
        continue;
      }
      outLines.push(...tableLines);
      i = j;
      continue;
    }

    outLines.push(line);
    i += 1;
  }

  return outLines
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function splitContentIntoBlocks(rawInput?: string | null): ContentBlock[] {
  const normalized = normalizeQuestionContent(rawInput);
  if (!normalized) return [];

  const blocks: ContentBlock[] = [];
  const htmlTableRe = /<table\b[^>]*>[\s\S]*?<\/table>/gi;
  let lastIdx = 0;
  let match: RegExpExecArray | null;

  while ((match = htmlTableRe.exec(normalized)) !== null) {
    if (match.index > lastIdx) {
      blocks.push(
        ...splitProseSegmentIntoMarkdownTables(normalized.slice(lastIdx, match.index))
      );
    }
    const parsedTable = parseHtmlTable(match[0]);
    if (parsedTable) {
      blocks.push({ type: 'table', table: parsedTable });
    } else {
      blocks.push(...splitProseSegmentIntoMarkdownTables(match[0]));
    }
    lastIdx = htmlTableRe.lastIndex;
  }

  if (lastIdx < normalized.length) {
    blocks.push(...splitProseSegmentIntoMarkdownTables(normalized.slice(lastIdx)));
  }

  return blocks;
}

/**
 * Kiểm tra nội dung văn bản câu hỏi đã chứa bảng số liệu (Markdown hoặc HTML <table>) hay chưa.
 */
export function hasQuestionTable(rawInput?: string | null): boolean {
  if (!rawInput || typeof rawInput !== 'string') return false;
  return splitContentIntoBlocks(rawInput).some((block) => block.type === 'table');
}

export function hasNonVariationQuestionTable(rawInput?: string | null): boolean {
  if (!rawInput || typeof rawInput !== 'string') return false;
  return splitContentIntoBlocks(rawInput).some(
    (block) => block.type === 'table' && !isVariationTableModel(block.table)
  );
}

/**
 * Phát hiện câu hỏi có nhắc tới hình vẽ đồ họa thực sự (đồ thị, hình học, BBT, biểu đồ)
 * để tránh ẩn nhầm hình minh họa thực sự nếu câu hỏi vừa có bảng giá trị vừa có hình vẽ riêng.
 */
export function mentionsStandaloneVisualFigure(rawInput?: string | null): boolean {
  if (!rawInput || typeof rawInput !== 'string') return false;
  return /(bảng\s*biến\s*thiên|bảng\s*xét\s*dấu|đồ\s*thị|hình\s*(?:vẽ|bên|sau|dưới|trên|chóp|lăng\s*trụ|hộp|nón|trụ|cầu|thang|bình\s*hành|thoi|chữ\s*nhật|vuông|lục\s*giác|tròn|phẳng|không\s*gian)|như\s*hình|tam\s*giác|tứ\s*giác|tứ\s*diện|khối\s*đa\s*diện|sơ\s*đồ|lược\s*đồ|bản\s*đồ|mạch\s*điện|thí\s*nghiệm|parabol|biểu\s*đồ|mô\s*hình)/i.test(
    rawInput
  );
}

/**
 * Ước lượng độ dài hiển thị thực tế của phương án/nội dung (bỏ qua lệnh LaTeX thô)
 * dùng chung cho giao diện web và bộ xuất Word (.docx).
 */
export function getVisibleTextLength(text: string): number {
  if (hasQuestionTable(text)) {
    return 100;
  }
  return text
    .replace(/<img\b[^>]*>/gi, 'x'.repeat(24))
    .replace(/\$+/g, '')
    .replace(
      /\\(frac|sqrt|left|right|text|mathrm|mathbf|mathbb|cdot|times|le|ge|ne|in|cup|cap|subset|infty|alpha|beta|gamma|delta|pi|theta|sin|cos|tan|cot|log|ln|lim|sum|int)/g,
      'x'
    )
    .replace(/[{}^_\\]/g, '')
    .trim().length;
}

/**
 * Xác định số cột tối ưu (4 cột -> 1 dòng, 2 cột -> 2 dòng, 1 cột -> 4 dòng) cho A/B/C/D.
 */
export function getOptionColumnCount(options: Array<{ text: string }>): 4 | 2 | 1 {
  const maxLen = options.reduce(
    (max, opt) => Math.max(max, getVisibleTextLength(opt.text || '')),
    0
  );
  if (maxLen <= 16) return 4;
  if (maxLen <= 50) return 2;
  return 1;
}

export type MathToken =
  | { type: 'text'; content: string }
  | { type: 'inline-math'; content: string }
  | { type: 'display-math'; content: string };

/**
 * Tách chuỗi văn bản có xen lẫn công thức LaTeX ($...$, $$...$$, \(...\), \[...\]).
 */
export function tokenizeMathText(input: string): MathToken[] {
  if (!input) return [];

  const tokens: MathToken[] = [];
  const pattern =
    /(\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)|(?<!\\)\$(?!\$)(?:\\.|[^$\\])+\$)/g;

  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(input)) !== null) {
    if (match.index > lastIndex) {
      tokens.push({
        type: 'text',
        content: input.slice(lastIndex, match.index),
      });
    }

    const raw = match[0];
    if (raw.startsWith('$$') && raw.endsWith('$$')) {
      tokens.push({
        type: 'display-math',
        content: raw.slice(2, -2).trim(),
      });
    } else if (raw.startsWith('\\[') && raw.endsWith('\\]')) {
      tokens.push({
        type: 'display-math',
        content: raw.slice(2, -2).trim(),
      });
    } else if (raw.startsWith('\\(') && raw.endsWith('\\)')) {
      tokens.push({
        type: 'inline-math',
        content: raw.slice(2, -2).trim(),
      });
    } else if (raw.startsWith('$') && raw.endsWith('$')) {
      tokens.push({
        type: 'inline-math',
        content: raw.slice(1, -1).trim(),
      });
    }

    lastIndex = pattern.lastIndex;
  }

  if (lastIndex < input.length) {
    tokens.push({
      type: 'text',
      content: input.slice(lastIndex),
    });
  }

  return tokens;
}

export interface SharedPassageItemMeta {
  shared_passage_id?: string;
  shared_passage_title?: string;
  shared_passage?: string;
}

export interface SharedPassageGroup<T> {
  passageKey: string | null;
  passageTitle?: string;
  passageText?: string;
  items: T[];
}

/**
 * Gom các câu hỏi liên tiếp có cùng ngữ liệu chung (`shared_passage_id` hoặc cùng nội dung `shared_passage`)
 * thành từng khối để hiển thị đoạn văn bản/bài thơ/đoạn đọc hiểu 1 lần phía trên (Web & Word).
 */
export function groupQuestionsBySharedPassage<T>(
  items: T[],
  getMeta: (item: T) => SharedPassageItemMeta
): Array<SharedPassageGroup<T>> {
  const passageCacheById = new Map<string, { title?: string; text: string }>();

  for (const item of items) {
    const meta = getMeta(item);
    const id = (meta.shared_passage_id || '').trim();
    const text = (meta.shared_passage || '').trim();
    const title = (meta.shared_passage_title || '').trim() || undefined;
    if (id && text && !passageCacheById.has(id)) {
      passageCacheById.set(id, { title, text });
    }
  }

  const groups: Array<SharedPassageGroup<T>> = [];

  for (const item of items) {
    const meta = getMeta(item);
    const rawId = (meta.shared_passage_id || '').trim();
    const rawText = (meta.shared_passage || '').trim();
    const rawTitle = (meta.shared_passage_title || '').trim() || undefined;

    const cached = rawId ? passageCacheById.get(rawId) : undefined;
    const resolvedText = rawText || cached?.text || '';
    const resolvedTitle = rawTitle || cached?.title;

    const passageKey = rawId
      ? `id:${rawId}`
      : resolvedText
      ? `txt:${resolvedText.slice(0, 120)}:${resolvedText.length}`
      : null;

    const lastGroup = groups[groups.length - 1];
    if (passageKey && lastGroup && lastGroup.passageKey === passageKey) {
      lastGroup.items.push(item);
      if (!lastGroup.passageTitle && resolvedTitle) {
        lastGroup.passageTitle = resolvedTitle;
      }
      if (!lastGroup.passageText && resolvedText) {
        lastGroup.passageText = resolvedText;
      }
    } else {
      groups.push({
        passageKey,
        ...(resolvedTitle ? { passageTitle: resolvedTitle } : {}),
        ...(resolvedText ? { passageText: resolvedText } : {}),
        items: [item],
      });
    }
  }

  return groups;
}

const VISUAL_DRAWING_REQUEST_RE =
  /(?:(?:vẽ|tạo|bổ\s*sung|thêm|cho(?:\s*thêm)?|làm\s*đẹp|chỉnh\s*(?:lại\s*)?|sửa\s*(?:lại\s*)?|tô\s*màu)\s*(?:thêm\s*|lại\s*|kèm\s*|mới\s*)?(?:cả\s*)?(?:hình(?:\s*(?:vẽ|ảnh|chóp|lăng\s*trụ|hộp|nón|trụ|cầu|không\s*gian|phẳng))?(?:\s*minh\s*họa)?|đồ\s*thị|sơ\s*đồ(?:\s*lực|\s*mạch\s*điện|\s*thí\s*nghiệm)?|biểu\s*đồ|bảng\s*biến\s*thiên|bảng\s*xét\s*dấu|tam\s*giác|tứ\s*giác|đường\s*tròn|mạch\s*điện|vectơ|vector|parabol|elip|mặt\s*cầu|mặt\s*cắt|lực)|hình\s*(?:vẽ\s*)?minh\s*họa|minh\s*họa\s*(?:cho\s*)?(?:đề\s*bài|câu\s*hỏi|bài\s*toán|trực\s*quan|bằng\s*hình|màu\s*sắc|đẹp)|bổ\s*sung\s*minh\s*họa|có\s+hình\s*(?:vẽ|minh\s*họa)|kèm\s*(?:theo\s*)?hình|yêu\s*cầu\s*hình\s*vẽ|như\s+hình\s+vẽ|hình\s+bên|svg_code|geometry_figure)/i;

const QUESTION_REWRITE_INTENT_RE =
  /(?:đổi\s*sang\s*(?:câu|bài|dạng|chủ\s*đề|mức|bối\s*cảnh)|chuyển\s*sang\s*(?:câu|bài|dạng|chủ\s*đề|mức|bối\s*cảnh)|thay\s*(?:bằng|thế\s*bằng)\s*(?:câu|bài|dạng|chủ\s*đề|bối\s*cảnh)|thay\s*đổi\s*(?:số\s*liệu|đề|câu)|thay\s*số|viết\s*lại\s*(?:câu|đề|bài)|tạo\s*(?:câu|bài|đề)\s*mới|câu\s*mới|bài\s*toán\s*mới|dạng\s*khác|chủ\s*đề\s*khác|mức\s*độ\s*khác|tăng\s*độ\s*khó|giảm\s*độ\s*khó|sửa\s*(?:nội\s*dung|đề\s*bài|số\s*liệu)|đổi\s*đáp\s*án|giải\s*lại)/i;

const QUESTION_KEEP_CONTENT_EXPLICIT_RE =
  /(?:giữ(?:\s*lại|\s*nguyên)?(?:\s*toàn\s*bộ|\s*nguyên\s*văn)?\s*(?:nội\s*dung|đề(?:\s*bài)?|câu\s*(?:hỏi|chữ)|dữ\s*kiện|đáp\s*án)|nguyên\s*văn\s*(?:nội\s*dung|đề(?:\s*bài)?|câu\s*hỏi)|đúng\s*(?:với\s*|theo\s*)?nội\s*dung\s*đề)/i;

const QUESTION_REMOVE_VISUAL_RE =
  /(?:bỏ\s*hình|xóa\s*hình|không\s*(?:cần|vẽ|kèm|có)\s*hình|chỉ\s*(?:có|lấy)\s*chữ|loại\s*bỏ\s*hình)/i;

const QUESTION_KEEP_ORIGINAL_FIGURE_RE =
  /giữ(?:\s*(?:lại|nguyên))?\s*(?:cả\s*)?hình(?:\s*(?:vẽ|ảnh))?/i;

export function hasVisualIllustrationRequest(text?: string | null): boolean {
  if (!text || typeof text !== 'string') return false;
  return VISUAL_DRAWING_REQUEST_RE.test(text);
}

export function analyzeQuestionEditVisualIntent(
  customInstruction?: string | null,
  currentQuestion?: { prompt?: string; has_original_figure?: boolean }
): {
  requestsDrawing: boolean;
  keepContentAddOrBeautifyFigure: boolean;
  keepOriginalFigure: boolean;
  removeFigure: boolean;
} {
  const instr = (customInstruction || '').trim();
  if (!instr) {
    return {
      requestsDrawing: Boolean(currentQuestion?.has_original_figure),
      keepContentAddOrBeautifyFigure: false,
      keepOriginalFigure: false,
      removeFigure: false,
    };
  }
  const removeFigure = QUESTION_REMOVE_VISUAL_RE.test(instr);
  const keepOriginalFigure = !removeFigure && QUESTION_KEEP_ORIGINAL_FIGURE_RE.test(instr);
  const mentionsDrawOrStyle =
    !removeFigure &&
    (hasVisualIllustrationRequest(instr) ||
      /(?:màu\s*sắc|tô\s*màu|đẹp\s*mắt|sinh\s*động|gradient|làm\s*đẹp\s*hình|bảng\s*biến\s*thiên|bảng\s*xét\s*dấu|đồ\s*thị|hình\s*chóp|lăng\s*trụ|sơ\s*đồ|biểu\s*đồ|hình\s*vẽ)/i.test(
        instr
      ));
  // Loại bỏ mệnh đề phủ định ("không tạo lại đề", "không giải lại...") và cụm nói riêng về hình/màu trước khi xét ý định đổi nội dung đề
  // Loại bỏ mệnh đề phủ định ("không tạo lại đề", "không làm thay đổi...", "không giải lại...") và cụm nói riêng về hình/màu trước khi xét ý định đổi nội dung đề
  const instrWithoutNegationsAndVisual = instr
    .replace(
      /(?:tuyệt\s*đối\s*)?(?:không|chẳng|đừng|khỏi|tránh)(?:\s+(?:cần|được|làm|tự\s*ý))?\s+(?:tạo|giải|viết|chỉnh\s*sửa|sửa|thay\s*đổi|đổi|thay|biến\s*đổi)[^,.;!\n]*/gi,
      ' '
    )
    .replace(
      /(?:vẽ|tạo|đổi|thay|làm\s*mới|chỉnh(?:\s*sửa)?|sửa|bổ\s*sung|thêm|tô)\s*(?:thêm\s*|lại\s*)?(?:cả\s*)?(?:hình(?:\s*(?:vẽ|ảnh|minh\s*họa))?|đồ\s*thị|sơ\s*đồ|biểu\s*đồ|bảng\s*biến\s*thiên|bảng\s*xét\s*dấu|màu(?:\s*sắc)?)/gi,
      ' '
    );
  const requestsRewrite = QUESTION_REWRITE_INTENT_RE.test(instrWithoutNegationsAndVisual);
  const explicitKeepContent = QUESTION_KEEP_CONTENT_EXPLICIT_RE.test(instr);
  const strongContentChange =
    /(?:đổi\s*sang\s*(?:câu|bài|dạng|chủ\s*đề)|chuyển\s*sang\s*(?:câu|bài|dạng|chủ\s*đề)|thay\s*(?:bằng|thế\s*bằng)\s*(?:câu|bài|dạng)|thay\s*số(?:\s*liệu)?|viết\s*lại\s*(?:câu|bài|đề)|tạo\s*(?:câu|bài)\s*mới|dạng\s*khác|chủ\s*đề\s*khác|tăng\s*độ\s*khó|giảm\s*độ\s*khó)/i.test(
      instrWithoutNegationsAndVisual
    );
  return {
    requestsDrawing: mentionsDrawOrStyle,
    keepContentAddOrBeautifyFigure:
      mentionsDrawOrStyle &&
      !keepOriginalFigure &&
      (!requestsRewrite || (explicitKeepContent && !strongContentChange)),
    keepOriginalFigure,
    removeFigure,
  };
}
