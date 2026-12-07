import katex from 'katex';
import 'katex/contrib/mhchem';
import { mml2omml } from 'mathml2omml';
import {
  ImportedXmlComponent,
  Math as DocxMath,
  MathRun,
  type ParagraphChild,
} from 'docx';
import { formatLatexExpressionForVN } from './questionContent';

const DOUBLE_STRUCK_MAP: Record<string, string> = {
  A: '𝔸',
  B: '𝔹',
  C: 'ℂ',
  D: '𝔻',
  E: '𝔼',
  F: '𝔽',
  G: '𝔾',
  H: 'ℍ',
  I: '𝕀',
  J: '𝕁',
  K: '𝕂',
  L: '𝕃',
  M: '𝕄',
  N: 'ℕ',
  O: '𝕆',
  P: 'ℙ',
  Q: 'ℚ',
  R: 'ℝ',
  S: '𝕊',
  T: '𝕋',
  U: '𝕌',
  V: '𝕍',
  W: '𝕎',
  X: '𝕏',
  Y: '𝕐',
  Z: 'ℤ',
};

function findBalancedClosingBrace(str: string, openIdx: number): number {
  if (str[openIdx] !== '{') return -1;
  let depth = 0;
  for (let i = openIdx; i < str.length; i += 1) {
    if (str[i] === '\\') {
      i += 1;
      continue;
    }
    if (str[i] === '{') depth += 1;
    else if (str[i] === '}') {
      depth -= 1;
      if (depth === 0) return i + 1;
    }
  }
  return -1;
}

function findBalancedClosingBracket(str: string, openIdx: number): number {
  if (str[openIdx] !== '[') return -1;
  let depth = 0;
  for (let i = openIdx; i < str.length; i += 1) {
    if (str[i] === '\\') {
      i += 1;
      continue;
    }
    if (str[i] === '[') depth += 1;
    else if (str[i] === ']') {
      depth -= 1;
      if (depth === 0) return i + 1;
    }
  }
  return -1;
}

function convertChemSpeciesToLatex(species: string): string {
  const trimmed = species.trim();
  if (!trimmed) return '';
  if (trimmed === '+' || trimmed === '-' || trimmed === '=') return ` ${trimmed} `;
  if (/^(?:\\downarrow|v|\(v\))$/i.test(trimmed)) return '\\downarrow';
  if (/^(?:\\uparrow|\^\^?)$/i.test(trimmed)) return '\\uparrow';

  // Giữ nguyên cụm \text{...} hoặc lệnh LaTeX thuần
  if (trimmed.startsWith('\\') && !trimmed.startsWith('\\ce{')) {
    return trimmed;
  }

  let s = trimmed;
  let prefix = '';

  // Hệ số cân bằng ở đầu (VD: 2H2O, 1/2O2, nC2H4)
  const coeffMatch = s.match(/^(\d+(?:\/\d+)?|[a-z](?=[A-Z(]))\s*(.*)$/);
  if (coeffMatch && coeffMatch[2]) {
    prefix = `${coeffMatch[1]}\\,`;
    s = coeffMatch[2];
  }

  // Biến đổi công thức hóa học thành LaTeX chuẩn không phụ thuộc <mpadded>/<mphantom>
  let out = '';
  let i = 0;
  while (i < s.length) {
    const ch = s[i];

    // Trạng thái (aq), (s), (l), (g)
    const stateMatch = s.slice(i).match(/^\((aq|s|l|g)\)/);
    if (stateMatch) {
      out += `\\text{(${stateMatch[1]})}`;
      i += stateMatch[0].length;
      continue;
    }

    // Lệnh LaTeX bên trong công thức (VD: \text{...})
    if (ch === '\\') {
      const cmdMatch = s.slice(i).match(/^\\[a-zA-Z]+/);
      if (cmdMatch) {
        let end = i + cmdMatch[0].length;
        if (s[end] === '{') {
          const closeBrace = findBalancedClosingBrace(s, end);
          if (closeBrace > 0) end = closeBrace;
        }
        out += s.slice(i, end);
        i = end;
        continue;
      }
    }

    // Dấu mũ / chỉ số dưới đã có sẵn ngoặc hoặc không có ngoặc (VD: ^{2-}, ^2+, _{92})
    if (ch === '^' || ch === '_') {
      if (s[i + 1] === '{') {
        const closeBrace = findBalancedClosingBrace(s, i + 1);
        if (closeBrace > 0) {
          out += s.slice(i, closeBrace);
          i = closeBrace;
          continue;
        }
      }
      const bareSupSub = s.slice(i).match(/^([_^])(\d*[+-]?)/);
      if (bareSupSub && bareSupSub[2]) {
        out += `${bareSupSub[1]}{${bareSupSub[2]}}`;
        i += bareSupSub[0].length;
        continue;
      }
    }

    // Ion hóa học viết gọn không có dấu ^ ở cuối cụm (VD: NH4+, OH-, Cl-, Na+)
    if ((ch === '+' || ch === '-') && i === s.length - 1 && out.length > 0 && !out.endsWith('{')) {
      out += `^{${ch}}`;
      i += 1;
      continue;
    }

    // Tinh thể ngậm nước (VD: CuSO4.5H2O)
    if (ch === '.' && i > 0 && i + 1 < s.length && /[A-Za-z0-9)]/.test(s[i - 1]) && /\d|[A-Z]/.test(s[i + 1])) {
      out += '\\cdot ';
      i += 1;
      continue;
    }

    // Nhóm nguyên tố chữ cái (Fe, Cl, H, O...) + chỉ số tự động ngay sau (2, 3, x, n)
    if (/[A-Za-z]/.test(ch)) {
      const elemMatch = s.slice(i).match(/^([A-Z][a-z]*|[a-z]+)(\d*)/);
      if (elemMatch) {
        const letters = elemMatch[1];
        const digits = elemMatch[2];
        out += `\\mathrm{${letters}}`;
        if (digits) {
          out += digits.length > 1 ? `_{${digits}}` : `_${digits}`;
        }
        i += elemMatch[0].length;
        continue;
      }
    }

    // Chỉ số ngay sau dấu ngoặc đóng ) (VD: (SO4)3)
    if (ch === ')') {
      const parenSub = s.slice(i).match(/^\)(?:(\d+)|([nx]))?/);
      if (parenSub) {
        out += ')';
        if (parenSub[1]) {
          out += parenSub[1].length > 1 ? `_{${parenSub[1]}}` : `_${parenSub[1]}`;
        } else if (parenSub[2]) {
          out += `_${parenSub[2]}`;
        }
        i += parenSub[0].length;
        continue;
      }
    }

    out += ch;
    i += 1;
  }

  // Bảo vệ đồng vị/số khối ở đầu (VD: ^{238}_{92}U -> {}^{238}_{92}\mathrm{U}) khỏi rỗng base OMML
  const safeOut = /^[_\^]/.test(out) ? `{}${out}` : out;
  return `${prefix}${safeOut}`;
}

function formatArrowConditionForWord(cond: string): string {
  const c = cond.trim();
  if (!c) return '';
  if (/\\[a-zA-Z]+|[\^_]/.test(c)) {
    return c;
  }
  return `\\text{${c}}`;
}

function convertSingleCeBodyToStandardLatex(rawBody: string): string {
  let out = '';
  let i = 0;

  const consumeBracketArg = (): string | null => {
    if (rawBody[i] !== '[') return null;
    const endIdx = findBalancedClosingBracket(rawBody, i);
    if (endIdx < 0) return null;
    const inner = rawBody.slice(i + 1, endIdx - 1);
    i = endIdx;
    return inner;
  };

  let tokenStart = 0;
  const flushSegment = (endPos: number) => {
    const seg = rawBody.slice(tokenStart, endPos).trim();
    if (!seg) return;
    const parts = seg.split(/\s+/);
    out += parts.map((p) => convertChemSpeciesToLatex(p)).join(' ');
  };

  while (i < rawBody.length) {
    // Tránh bắt nhầm -> bên trong {...} của condition nếu chưa tới arrow chính
    if (rawBody[i] === '{') {
      const endBrace = findBalancedClosingBrace(rawBody, i);
      if (endBrace > 0) {
        i = endBrace;
        continue;
      }
    }

    const rest = rawBody.slice(i);
    if (
      rest.startsWith('<=>') ||
      rest.startsWith('<->') ||
      rest.startsWith('⇌') ||
      rest.startsWith('⇄')
    ) {
      flushSegment(i);
      out += ' ';
      i += rest.startsWith('⇌') || rest.startsWith('⇄') ? 1 : 3;
      const top = consumeBracketArg();
      const bot = consumeBracketArg();
      if (top && bot) {
        out += `\\overset{${formatArrowConditionForWord(top)}}{\\underset{${formatArrowConditionForWord(bot)}}{\\rightleftharpoons}}`;
      } else if (top) {
        out += `\\overset{${formatArrowConditionForWord(top)}}{\\rightleftharpoons}`;
      } else {
        out += '\\rightleftharpoons';
      }
      out += ' ';
      tokenStart = i;
      continue;
    }

    if (rest.startsWith('->') || rest.startsWith('→') || rest.startsWith('⟶')) {
      flushSegment(i);
      out += ' ';
      i += rest.startsWith('->') ? 2 : 1;
      const top = consumeBracketArg();
      const bot = consumeBracketArg();
      if (top && bot) {
        out += `\\xrightarrow[${formatArrowConditionForWord(bot)}]{${formatArrowConditionForWord(top)}}`;
      } else if (top) {
        out += `\\xrightarrow{${formatArrowConditionForWord(top)}}`;
      } else {
        out += '\\rightarrow';
      }
      out += ' ';
      tokenStart = i;
      continue;
    }

    if (rest.startsWith('<-') || rest.startsWith('←')) {
      flushSegment(i);
      out += ' \\leftarrow ';
      i += rest.startsWith('<-') ? 2 : 1;
      tokenStart = i;
      continue;
    }

    i += 1;
  }

  flushSegment(rawBody.length);
  return out.replace(/\s{2,}/g, ' ').trim();
}

function expandMacroWithSingleBracedArg(
  input: string,
  macroName: string,
  transform: (inner: string) => string
): string {
  const prefix = `${macroName}{`;
  let working = input;
  let searchFrom = 0;

  while (true) {
    const idx = working.indexOf(prefix, searchFrom);
    if (idx < 0) break;
    // Bảo đảm không khớp tiền tố của tên macro dài hơn (VD: \vec vs \overrightarrow)
    const afterNameIdx = idx + macroName.length;
    let backslashCount = 0;
    for (let k = idx - 1; k >= 0 && working[k] === '\\'; k -= 1) {
      backslashCount += 1;
    }
    if (backslashCount % 2 === 1) {
      searchFrom = afterNameIdx;
      continue;
    }
    const closeIdx = findBalancedClosingBrace(working, afterNameIdx);
    if (closeIdx < 0) break;
    const inner = working.slice(afterNameIdx + 1, closeIdx - 1);
    const replaced = transform(inner);
    working = working.slice(0, idx) + replaced + working.slice(closeIdx);
    searchFrom = idx + replaced.length;
  }

  return working;
}

function expandChemMacrosForWord(latex: string): string {
  let working = expandMacroWithSingleBracedArg(latex, '\\ce', (body) =>
    convertSingleCeBodyToStandardLatex(body)
  );

  working = expandMacroWithSingleBracedArg(working, '\\pu', (body) =>
    body.replace(/\s+([a-zA-Z]+(?:[\^_][^{\s]+)?)/g, '\\,\\mathrm{$1}')
  );

  return working;
}

function stripOuterMathDelimiters(rawLatex: string): string {
  let s = (rawLatex || '').trim();
  if (
    (s.startsWith('$$') && s.endsWith('$$') && s.length > 4) ||
    (s.startsWith('\\[') && s.endsWith('\\]') && s.length > 4) ||
    (s.startsWith('\\(') && s.endsWith('\\)') && s.length > 4)
  ) {
    return s.slice(2, -2).trim();
  }
  if (s.startsWith('$') && s.endsWith('$') && s.length > 2) {
    return s.slice(1, -1).trim();
  }
  return s;
}

function normalizeCommonLatexSyntax(rawLatex: string): string {
  let working = expandChemMacrosForWord(stripOuterMathDelimiters(rawLatex));

  // Chuyển macro Việt Nam phổ biến (\vv{AB}, \heva{...}, \hoac{...}, \vec{AB}) sang LaTeX chuẩn
  working = expandMacroWithSingleBracedArg(working, '\\vv', (inner) => `\\overrightarrow{${inner.trim()}}`);
  working = expandMacroWithSingleBracedArg(working, '\\vec', (inner) => {
    const clean = inner.trim();
    return /^[A-Za-z]{2,}$/.test(clean) ? `\\overrightarrow{${clean}}` : `\\vec{${clean}}`;
  });
  working = expandMacroWithSingleBracedArg(working, '\\heva', (inner) => {
    const cleanBody = inner.replace(/(^|\\\\)\s*&/g, '$1').trim();
    return `\\begin{cases} ${cleanBody} \\end{cases}`;
  });
  working = expandMacroWithSingleBracedArg(working, '\\hoac', (inner) => {
    const cleanBody = inner.replace(/(^|\\\\)\s*&/g, '$1').trim();
    return `\\left[\\begin{array}{l} ${cleanBody} \\end{array}\\right.`;
  });

  return formatLatexExpressionForVN(
    working
      .trim()
      .replace(/\\geqslant(?![a-zA-Z])/g, '\\ge')
      .replace(/\\leqslant(?![a-zA-Z])/g, '\\le')
      .replace(/\\varnothing(?![a-zA-Z])/g, '\\emptyset')
      .replace(/\\implies(?![a-zA-Z])/g, '\\Rightarrow')
      .replace(/\\impliedby(?![a-zA-Z])/g, '\\Leftarrow')
      .replace(/\\iff(?![a-zA-Z])/g, '\\Leftrightarrow')
      .replace(/\\degree\b/g, '^\\circ')
      .replace(/°C\b/g, '^\\circ\\text{C}')
      .replace(/°K\b/g, '^\\circ\\text{K}')
      .replace(/°/g, '^\\circ')
      .replace(/\\dx\b/g, '\\,dx')
      .replace(/\\dy\b/g, '\\,dy')
      .replace(/\\dt\b/g, '\\,dt')
      .replace(/\\du\b/g, '\\,du')
  );
}

function normalizeLatexForWord(rawLatex: string): string {
  return normalizeCommonLatexSyntax(rawLatex);
}

const MATHTYPE_UNICODE_LATEX_MAP: Record<string, string> = {
  ℝ: '\\mathbb{R}',
  ℕ: '\\mathbb{N}',
  ℤ: '\\mathbb{Z}',
  ℚ: '\\mathbb{Q}',
  ℂ: '\\mathbb{C}',
  '≤': '\\le',
  '≥': '\\ge',
  '≠': '\\ne',
  '≈': '\\approx',
  '≡': '\\equiv',
  '∞': '\\infty',
  '±': '\\pm',
  '∓': '\\mp',
  '×': '\\times',
  '·': '\\cdot',
  '÷': '\\div',
  '⇒': '\\Rightarrow',
  '⇔': '\\Leftrightarrow',
  '⇐': '\\Leftarrow',
  '→': '\\rightarrow',
  '←': '\\leftarrow',
  '↔': '\\leftrightarrow',
  '∀': '\\forall',
  '∃': '\\exists',
  '∈': '\\in',
  '∉': '\\notin',
  '⊂': '\\subset',
  '⊆': '\\subseteq',
  '⊃': '\\supset',
  '∪': '\\cup',
  '∩': '\\cap',
  '∅': '\\emptyset',
  '∂': '\\partial',
  '∇': '\\nabla',
  π: '\\pi',
  α: '\\alpha',
  β: '\\beta',
  γ: '\\gamma',
  δ: '\\delta',
  Δ: '\\Delta',
  θ: '\\theta',
  λ: '\\lambda',
  μ: '\\mu',
  ρ: '\\rho',
  σ: '\\sigma',
  φ: '\\varphi',
  ψ: '\\psi',
  ω: '\\omega',
  Ω: '\\Omega',
  '∑': '\\sum',
  '∏': '\\prod',
  '∫': '\\int',
};

function replaceUnicodeMathSymbolsOutsideText(latex: string): string {
  // Bảo toàn nội dung tiếng Việt bên trong \text{...} và \mathrm{...}
  let out = '';
  let i = 0;
  while (i < latex.length) {
    if (
      (latex.startsWith('\\text{', i) || latex.startsWith('\\mathrm{', i)) &&
      (i === 0 || latex[i - 1] !== '\\')
    ) {
      const braceStart = latex.indexOf('{', i);
      const braceEnd = findBalancedClosingBrace(latex, braceStart);
      if (braceEnd > 0) {
        out += latex.slice(i, braceEnd);
        i = braceEnd;
        continue;
      }
    }
    const ch = latex[i];
    const mapped = MATHTYPE_UNICODE_LATEX_MAP[ch];
    if (mapped) {
      const nextCh = i + 1 < latex.length ? latex[i + 1] : '';
      const needsTrailingSpace = /[a-zA-Z]$/.test(mapped) && /[a-zA-Z0-9]/.test(nextCh);
      const needsLeadingSpace = out.length > 0 && /\\[a-zA-Z]+$/.test(out);
      out += `${needsLeadingSpace ? ' ' : ''}${mapped}${needsTrailingSpace ? ' ' : ''}`;
      i += 1;
      continue;
    }
    out += ch;
    i += 1;
  }
  return out;
}

function convertCasesAndMatricesForMathType(latex: string): string {
  let working = latex;

  // Chuyển \begin{cases}...\end{cases} sang \left\{\begin{array}{l|ll}...\end{array}\right. tương thích mọi bản MathType (5/6/7)
  working = working.replace(/\\begin\{cases\}([\s\S]*?)\\end\{cases\}/g, (_full, body: string) => {
    const rows = body.split(/\\\\/);
    const hasAlignAmp = rows.some((r) => /(^|[^\\])&/.test(r));
    const colSpec = hasAlignAmp ? 'll' : 'l';
    return `\\left\\{\\begin{array}{${colSpec}} ${body.trim()} \\end{array}\\right.`;
  });

  // Chuyển pmatrix / bmatrix / vmatrix sang array có ngoặc co giãn tương ứng
  const matrixDelimMap: Record<string, [string, string]> = {
    pmatrix: ['(', ')'],
    bmatrix: ['[', ']'],
    Bmatrix: ['\\{', '\\}'],
    vmatrix: ['|', '|'],
    Vmatrix: ['\\|', '\\|'],
  };
  working = working.replace(
    /\\begin\{(pmatrix|bmatrix|Bmatrix|vmatrix|Vmatrix)\}([\s\S]*?)\\end\{\1\}/g,
    (_full, env: string, body: string) => {
      const [leftD, rightD] = matrixDelimMap[env] || ['(', ')'];
      const rows = body.trim().split(/\\\\/);
      const maxCols = rows.reduce((max, r) => {
        const ampCount = (r.match(/(^|[^\\])&/g) || []).length;
        return Math.max(max, ampCount + 1);
      }, 1);
      const colSpec = 'c'.repeat(Math.max(1, maxCols));
      return `\\left${leftD}\\begin{array}{${colSpec}} ${body.trim()} \\end{array}\\right${rightD}`;
    }
  );

  return working;
}

export type DocxMathFormat = 'omml' | 'mathtype';

/**
 * Chuẩn hóa biểu thức LaTeX tương thích 100% với bộ dịch TeX/AMS-LaTeX của MathType Desktop (`Alt + \`).
 */
export function normalizeLatexForMathType(rawLatex: string): string {
  let working = normalizeCommonLatexSyntax(rawLatex);
  if (!working) return '';

  working = working
    .replace(/\\(?:d|t|c)frac(?![a-zA-Z])/g, '\\frac')
    .replace(/\\neq(?![a-zA-Z])/g, '\\ne')
    .replace(/\\land(?![a-zA-Z])/g, '\\wedge')
    .replace(/\\lor(?![a-zA-Z])/g, '\\vee')
    .replace(/\\(?:nolimits)(?![a-zA-Z])/g, '')
    .replace(/\\overset\s*\{\s*\}\s*\{([^{}]*)\}/g, '$1');

  working = convertCasesAndMatricesForMathType(working);
  working = replaceUnicodeMathSymbolsOutsideText(working);

  return working.replace(/\s{2,}/g, ' ').trim();
}

export function formatLatexAsMathTypeDelimiters(
  rawLatex: string,
  options?: { displayMode?: boolean }
): string {
  const tex = normalizeLatexForMathType(rawLatex);
  if (!tex) return '';
  return options?.displayMode ? `\\[${tex}\\]` : `$${tex}$`;
}

function cleanKatexMathMl(rawHtml: string): string | null {
  const mathMatch = rawHtml.match(/<math\b[\s\S]*?<\/math>/i);
  if (!mathMatch) return null;

  let mml = mathMatch[0]
    .replace(/<annotation-xml\b[\s\S]*?<\/annotation-xml>/gi, '')
    .replace(/<annotation\b[\s\S]*?<\/annotation>/gi, '')
    .replace(/<\/?semantics\b[^>]*>/gi, '')
    .replace(/<mphantom\b[^>]*>[\s\S]*?<\/mphantom>/gi, '')
    .replace(/<\/?mpadded\b[^>]*>/gi, '')
    .replace(/<\/?span\b[^>]*>/gi, '')
    .replace(/[\u2061\u200B]/g, '');

  // Chuyển <mi mathvariant="double-struck">R</mi> sang ký tự Unicode ℝ, ℕ, ℤ, ℚ, ℂ...
  mml = mml.replace(
    /<mi\b([^>]*)\bmathvariant=["']double-struck["']([^>]*)>([A-Z])<\/mi>/gi,
    (_full, before: string, after: string, ch: string) => {
      const mapped = DOUBLE_STRUCK_MAP[ch] || ch;
      return `<mi${before}${after}>${mapped}</mi>`;
    }
  );

  // Bảo toàn khoảng trắng đầu/cuối trong \text{ cm} khi đặt cạnh mn/mi (kể cả bên trong <msup>)
  mml = mml.replace(
    /<mtext\b([^>]*)>((?:&#160;|&#xa0;|&nbsp;|\u00a0|\s)*)([\s\S]*?)((?:&#160;|&#xa0;|&nbsp;|\u00a0|\s)*)<\/mtext>/gi,
    (_full, attrs: string, lead: string, body: string, trail: string) => {
      const cleanBody = body.trim();
      const leadSpace = lead.length > 0 ? '<mspace width="0.22em"/>' : '';
      const trailSpace = trail.length > 0 ? '<mspace width="0.22em"/>' : '';
      const textNode = cleanBody ? `<mtext${attrs}>${cleanBody}</mtext>` : '';
      if (!leadSpace && !trailSpace) return textNode;
      return `<mrow>${leadSpace}${textNode}${trailSpace}</mrow>`;
    }
  );

  return mml;
}

/**
 * Tìm vị trí kết thúc thẻ đóng khớp lồng nhau bắt đầu tại `openTagStart`.
 */
function findMatchingCloseTagEnd(xml: string, openTagStart: number, tagName: string): number {
  const openTagEnd = xml.indexOf('>', openTagStart);
  if (openTagEnd < 0) return -1;
  if (xml[openTagEnd - 1] === '/') return openTagEnd + 1;

  const tokenRe = new RegExp(`<(\\/?)${tagName}\\b[^>]*?(?:\\/)?>`, 'g');
  tokenRe.lastIndex = openTagEnd + 1;
  let depth = 1;
  let match: RegExpExecArray | null;

  while ((match = tokenRe.exec(xml)) !== null) {
    const raw = match[0];
    const isClosing = match[1] === '/';
    const isSelfClosing = !isClosing && raw.endsWith('/>');
    if (isSelfClosing) continue;
    depth += isClosing ? -1 : 1;
    if (depth === 0) {
      return match.index + raw.length;
    }
  }
  return -1;
}

/**
 * Nâng cấp `<m:acc>` có dấu gạch ngang trên `‾` thành `<m:bar>` giãn theo độ rộng đoạn thẳng (\overline{AB}).
 */
function upgradeOverlineAccents(xml: string): string {
  const accStartMarker = '<m:acc><m:accPr><m:chr m:val="‾"/></m:accPr>';
  let working = xml;
  let searchFrom = 0;

  while (true) {
    const idx = working.indexOf('<m:acc>', searchFrom);
    if (idx < 0) break;
    const endIdx = findMatchingCloseTagEnd(working, idx, 'm:acc');
    if (endIdx < 0) break;

    const fullAcc = working.slice(idx, endIdx);
    if (fullAcc.startsWith(accStartMarker)) {
      const inner = fullAcc.slice(accStartMarker.length, -'</m:acc>'.length);
      const replaced = `<m:bar><m:barPr><m:pos m:val="top"/><m:ctrlPr/></m:barPr>${inner}</m:bar>`;
      working = working.slice(0, idx) + replaced + working.slice(endIdx);
      searchFrom = idx + replaced.length;
    } else {
      searchFrom = idx + '<m:acc>'.length;
    }
  }

  return working;
}

/**
 * Nâng cấp hệ phương trình (`\cases`) và ma trận có dấu ngoặc bao ngoài (`(M)`, `[M]`, `|M|`)
 * sang cặp `<m:d>` co giãn chiều cao chuẩn của Microsoft Word.
 */
function upgradeDelimitedMatrices(xml: string): string {
  const delimPairs: Array<{ leftChars: string[]; rightChars: string[]; beg: string; end: string }> = [
    { leftChars: ['('], rightChars: [')'], beg: '(', end: ')' },
    { leftChars: ['['], rightChars: [']'], beg: '[', end: ']' },
    { leftChars: ['∣', '|'], rightChars: ['∣', '|'], beg: '|', end: '|' },
    { leftChars: ['{'], rightChars: ['}'], beg: '{', end: '}' },
  ];

  const prevRunRe =
    /<m:r>(?:<m:rPr>(?:(?!<\/m:rPr>)[\s\S])*<\/m:rPr>)?(?:<w:rPr\b[^>]*\/>|<w:rPr>(?:(?!<\/w:rPr>)[\s\S])*<\/w:rPr>)?<m:t(\s+[^>/]*|)>((?:(?!<\/m:t>)[\s\S])*)<\/m:t><\/m:r>$/;
  const nextRunRe =
    /^<m:r>(?:<m:rPr>(?:(?!<\/m:rPr>)[\s\S])*<\/m:rPr>)?(?:<w:rPr\b[^>]*\/>|<w:rPr>(?:(?!<\/w:rPr>)[\s\S])*<\/w:rPr>)?<m:t(\s+[^>/]*|)>((?:(?!<\/m:t>)[\s\S])*)<\/m:t><\/m:r>/;

  const replaceTrailingCharInRun = (runXml: string, fullText: string): string => {
    const remaining = fullText.slice(0, -1);
    if (!remaining) return '';
    return runXml.replace(/<m:t(\s+[^>/]*|)>(?:(?!<\/m:t>)[\s\S])*<\/m:t>/, `<m:t$1>${remaining}</m:t>`);
  };

  const replaceLeadingCharInRun = (runXml: string, fullText: string): string => {
    const remaining = fullText.slice(1);
    if (!remaining) return '';
    return runXml.replace(/<m:t(\s+[^>/]*|)>(?:(?!<\/m:t>)[\s\S])*<\/m:t>/, `<m:t$1>${remaining}</m:t>`);
  };

  let working = xml;
  let searchFrom = 0;

  while (true) {
    const mIdx = working.indexOf('<m:m>', searchFrom);
    if (mIdx < 0) break;
    const mEnd = findMatchingCloseTagEnd(working, mIdx, 'm:m');
    if (mEnd < 0) break;

    const before = working.slice(0, mIdx);
    const matrixXml = working.slice(mIdx, mEnd);
    const after = working.slice(mEnd);

    const prevRunMatch = before.match(prevRunRe);
    const nextRunMatch = after.match(nextRunRe);

    const prevText = prevRunMatch ? prevRunMatch[2] : '';
    const nextText = nextRunMatch ? nextRunMatch[2] : '';
    const leftChar = prevText.length > 0 ? prevText[prevText.length - 1] : null;
    const rightChar = nextText.length > 0 ? nextText[0] : null;

    let handled = false;
    for (const pair of delimPairs) {
      if (leftChar && rightChar && pair.leftChars.includes(leftChar) && pair.rightChars.includes(rightChar)) {
        const replacementPrev = replaceTrailingCharInRun(prevRunMatch![0], prevText);
        const replacementNext = replaceLeadingCharInRun(nextRunMatch![0], nextText);
        const prefix = before.slice(0, before.length - prevRunMatch![0].length) + replacementPrev;
        const suffix = replacementNext + after.slice(nextRunMatch![0].length);
        const wrapped = `<m:d><m:dPr><m:begChr m:val="${pair.beg}"/><m:endChr m:val="${pair.end}"/><m:ctrlPr/></m:dPr><m:e>${matrixXml}</m:e></m:d>`;
        working = prefix + wrapped + suffix;
        searchFrom = prefix.length + wrapped.length;
        handled = true;
        break;
      }
    }

    // Hệ phương trình \begin{cases}: chỉ có dấu `{` mở bên trái, không có `}` đóng bên phải
    if (!handled && leftChar === '{') {
      const replacementPrev = replaceTrailingCharInRun(prevRunMatch![0], prevText);
      const prefix = before.slice(0, before.length - prevRunMatch![0].length) + replacementPrev;
      const leftAlignedMatrix = matrixXml.replace(/<m:mcJc m:val="center"\/>/g, '<m:mcJc m:val="left"/>');
      const wrapped = `<m:d><m:dPr><m:begChr m:val="{"/><m:endChr m:val=""/><m:ctrlPr/></m:dPr><m:e>${leftAlignedMatrix}</m:e></m:d>`;
      working = prefix + wrapped + after;
      searchFrom = prefix.length + wrapped.length;
      handled = true;
    }

    if (!handled) {
      searchFrom = mIdx + '<m:m>'.length;
    }
  }

  return working;
}

function normalizeMathRunsForWord(xml: string): string {
  // Đưa mọi <m:r> về đúng thứ tự schema Word: <m:rPr>? -> <w:rPr> -> <m:t>
  return xml.replace(/<m:r>([\s\S]*?)<\/m:r>/g, (_full, inner: string) => {
    const mrPrMatch = inner.match(/<m:rPr>[\s\S]*?<\/m:rPr>/);
    const wrPrMatch = inner.match(/<w:rPr\b[^>]*\/>|<w:rPr>[\s\S]*?<\/w:rPr>/);

    let mrPr = mrPrMatch ? mrPrMatch[0] : '';
    if (mrPr) {
      mrPr = mrPr.replace(/<m:sty m:val="undefined"\/>/g, '<m:sty m:val="p"/>');
    }

    const oldWrPr = wrPrMatch ? wrPrMatch[0] : '';
    const hasBold = /<w:b(?:\s*\/>|\s|>)/.test(oldWrPr);
    const hasItalic = /<w:i(?:\s*\/>|\s|>)/.test(oldWrPr);
    const wrPr = `<w:rPr><w:rFonts w:ascii="Cambria Math" w:hAnsi="Cambria Math"/>${hasBold ? '<w:b/>' : ''}${hasItalic ? '<w:i/>' : ''}<w:sz w:val="24"/><w:szCs w:val="24"/></w:rPr>`;

    const bodyWithoutPr = inner
      .replace(/<m:rPr>[\s\S]*?<\/m:rPr>/g, '')
      .replace(/<w:rPr\b[^>]*\/>|<w:rPr>[\s\S]*?<\/w:rPr>/g, '');

    return `<m:r>${mrPr}${wrPr}${bodyWithoutPr}</m:r>`;
  });
}

function escapeOmmlTextNodes(xml: string): string {
  // mathml2omml có thể xuất ký tự `<`, `>`, `&` thô bên trong <m:t> (VD: $I < 0$ -> <m:t>I<0</m:t>)
  return xml.replace(
    /<m:t(\s+[^>/]*|)>((?:(?!<\/m:t>)[\s\S])*)<\/m:t>/g,
    (_full, attrs: string, textBody: string) => {
      const normalized = textBody
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&amp;/g, '&')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
      return `<m:t${attrs}>${normalized}</m:t>`;
    }
  );
}

/**
 * Bảo đảm mọi phép giới hạn `\lim\limits_{...}` và tổng `\sum\limits_{...}` hiển thị
 * phần cận nằm chính giữa ngay bên dưới/trên ký hiệu trong Microsoft Word (`m:limLow`, `undOvr`).
 */
function upgradeLimitsForWord(xml: string, normalizedLatex: string): string {
  let working = xml;

  // 1. Bổ sung <m:limLowPr><m:ctrlPr/></m:limLowPr> cho mọi <m:limLow> chưa có thẻ thuộc tính chuẩn Word
  working = working.replace(/<m:limLow>(?!\s*<m:limLowPr>)/g, '<m:limLow><m:limLowPr><m:ctrlPr/></m:limLowPr>');

  // 2. Nếu lỡ còn <m:sSub> bọc chữ "lim", nâng cấp sang <m:limLow> chuẩn đặt biến xuống dưới đáy
  let searchFrom = 0;
  while (true) {
    const sIdx = working.indexOf('<m:sSub>', searchFrom);
    if (sIdx < 0) break;
    const sEnd = findMatchingCloseTagEnd(working, sIdx, 'm:sSub');
    if (sEnd < 0) break;

    const fullSub = working.slice(sIdx, sEnd);
    const eMatch = fullSub.match(/<m:e>([\s\S]*?)<\/m:e>/);
    const subMatch = fullSub.match(/<m:sub>([\s\S]*?)<\/m:sub>/);
    const ePlain = eMatch ? eMatch[1].replace(/<[^>]+>/g, '').replace(/\s+/g, '').trim() : '';

    if (eMatch && subMatch && /^(?:lim|limsup|liminf)$/i.test(ePlain)) {
      const upgraded = `<m:limLow><m:limLowPr><m:ctrlPr/></m:limLowPr><m:e>${eMatch[1]}</m:e><m:lim>${subMatch[1]}</m:lim></m:limLow>`;
      working = working.slice(0, sIdx) + upgraded + working.slice(sEnd);
      searchFrom = sIdx + upgraded.length;
    } else {
      searchFrom = sIdx + '<m:sSub>'.length;
    }
  }

  // 3. Nếu công thức dùng \sum\limits, chuyển m:limLoc của dấu ∑ từ subSup sang undOvr (cận nằm dưới/trên ∑)
  if (/\\sum\\limits/.test(normalizedLatex)) {
    working = working.replace(
      /(<m:naryPr>\s*<m:chr\s+m:val="∑"\/>\s*)<m:limLoc\s+m:val="subSup"\/>/g,
      '$1<m:limLoc m:val="undOvr"/>'
    );
  }

  return working;
}

function postProcessOmmlForWord(rawOmml: string, normalizedLatex: string): string {
  let xml = rawOmml
    .trim()
    .replace(/^<m:oMath\b[^>]*>/i, '<m:oMath>')
    // Sửa lỗi mathml2omml đặt m:pos làm attribute của <m:chr> thay vì thẻ con của <m:groupChrPr>
    .replace(/<m:chr\s+([^/>]*?)m:pos="([^"]+)"\s*\/>/g, '<m:chr $1/><m:pos m:val="$2"/>')
    // Gộp <m:argPr> bị nhân đôi bên trong <m:e>
    .replace(
      /(<m:argPr\b[^>]*>[\s\S]*?<\/m:argPr>)(?:\s*<m:argPr\b[^>]*>[\s\S]*?<\/m:argPr>)+/g,
      '$1'
    );

  xml = escapeOmmlTextNodes(xml);
  xml = upgradeOverlineAccents(xml);
  xml = upgradeDelimitedMatrices(xml);
  xml = upgradeLimitsForWord(xml, normalizedLatex);
  xml = normalizeMathRunsForWord(xml);

  return xml;
}

/**
 * Chuyển một biểu thức LaTeX sang thành phần XML Word Equation (`<m:oMath>` / `<m:oMathPara>`) thật.
 * Luôn trả về một `ParagraphChild` hợp lệ (fallback `MathRun` nếu công thức quá đặc biệt).
 */
export function convertLatexToWordMathComponent(
  rawLatex: string,
  options?: { displayMode?: boolean }
): ParagraphChild {
  const displayMode = Boolean(options?.displayMode);
  const normalizedLatex = normalizeLatexForWord(rawLatex);

  if (!normalizedLatex) {
    return new DocxMath({ children: [new MathRun('')] });
  }

  try {
    const katexOutput = katex.renderToString(normalizedLatex, {
      output: 'mathml',
      displayMode,
      throwOnError: false,
      strict: false,
      trust: false,
    });

    const mathMl = cleanKatexMathMl(katexOutput);
    if (mathMl) {
      const rawOmml = mml2omml(mathMl);
      if (rawOmml && rawOmml.includes('<m:oMath')) {
        const cleanOmml = postProcessOmmlForWord(rawOmml, normalizedLatex);
        const xmlString = displayMode
          ? `<m:oMathPara><m:oMathParaPr><m:jc m:val="center"/></m:oMathParaPr>${cleanOmml}</m:oMathPara>`
          : cleanOmml;

        const component = ImportedXmlComponent.fromXmlString(xmlString);
        if (component) {
          return component as unknown as ParagraphChild;
        }
      }
    }
  } catch (err) {
    console.warn('Fallback OMML MathRun for LaTeX:', normalizedLatex, err);
  }

  // Không bao giờ để lọt lệnh LaTeX thô (\frac, \sqrt...) trong fallback MathRun nếu công thức quá lạ
  let readableFallback = normalizedLatex
    .replace(/\\(?:d|t)?frac\s*\{([^{}]+)\}\s*\{([^{}]+)\}/g, '($1)/($2)')
    .replace(/\\sqrt\s*\{([^{}]+)\}/g, '√($1)')
    .replace(/\\(?:cdot|times)/g, '·')
    .replace(/\\(?:le|leq)\b/g, '≤')
    .replace(/\\(?:ge|geq)\b/g, '≥')
    .replace(/\\(?:ne|neq)\b/g, '≠')
    .replace(/\\infty\b/g, '∞')
    .replace(/\\(?:Rightarrow|implies)\b/g, '⇒')
    .replace(/\\(?:Leftrightarrow|iff)\b/g, '⇔')
    .replace(/\\to\b|\\rightarrow\b/g, '→');

  return new DocxMath({
    children: [new MathRun(readableFallback)],
  });
}
