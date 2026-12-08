import CFB from 'cfb';
import katex from 'katex';
import 'katex/contrib/mhchem';
import { normalizeLatexForMathType } from './latexToOmml';

// Stream OLE2 chuẩn của MathType 7.0 (ProgID: Equation.DSMT4, CLSID: {0002CE03-0000-0000-C000-000000000046})
const MATHTYPE_CLSID_RAW = '03ce020000000000c000000000000046';

const OLE1_STREAM = Buffer.from('0100000208000000000000000000000000000000', 'hex');
const OBJINFO_STREAM = Buffer.from('000003000400', 'hex');
const COMPOBJ_STREAM = Buffer.from(
  '0100feff030a0000ffffffff03ce020000000000c00000000000004616000000' +
    '4d6174685479706520372e30204571756174696f6e000c000000' +
    '4d61746854797065204546000f000000' +
    '4571756174696f6e2e44534d543400f439b271000000000000000000000000',
  'hex'
);

// Header MTEF v5 (DSMT7 + WinAllBasicCodePages + Times New Roman / Symbol / Courier New / MT Extra + prefs + font_style_defs)
const MTEF5_PREAMBLE_BEFORE_EQOPTS = Buffer.from('050100070444534d543700', 'hex');
const MTEF5_PREAMBLE_AFTER_EQOPTS = Buffer.from(
  '1357696e416c6c4261736963436f6465506167657300' +
    '110554696d6573204e657720526f6d616e00' +
    '110353796d626f6c00' +
    '1105436f7572696572204e657700' +
    '11044d5420457874726100' +
    '120008214f27f25f218f212f475f4150f21f1e4150f4150f4100f445f425f48f425f4100f4100f435f4100f21f20a5f20a25f48f21f4100f4100f40f48f417f48f4100f21a5f445f45f45f45f45f410f' +
    '0c0100010001020202020002000101010003000100' +
    '040000',
  'hex'
);

// Biased typeface codes (style + 0x80) theo đặc tả MTEF v5
const TF_TEXT = 0x81;
const TF_FUNCTION = 0x82;
const TF_VARIABLE = 0x83;
const TF_LCGREEK = 0x84;
const TF_UCGREEK = 0x85;
const TF_SYMBOL = 0x86;
const TF_NUMBER = 0x88;
const TF_FENCE_FONT = 0x96; // Font symbol mở rộng dùng cho ngoặc co giãn của MathType

const TAG_END = 0x00;
const TAG_LINE = 0x01;
const TAG_CHAR = 0x02;
const TAG_TMPL = 0x03;
const TAG_PILE = 0x04;
const TAG_MATRIX = 0x05;
const TAG_SIZE_FULL = 0x0a;
const TAG_SIZE_SUB = 0x0b;
const TAG_SIZE_SYM = 0x0d;

const KNOWN_MATH_FUNCS = new Set([
  'sin',
  'cos',
  'tan',
  'cot',
  'sec',
  'csc',
  'arcsin',
  'arccos',
  'arctan',
  'sinh',
  'cosh',
  'tanh',
  'ln',
  'log',
  'lg',
  'lim',
  'limsup',
  'liminf',
  'max',
  'min',
  'sup',
  'inf',
  'exp',
  'det',
  'gcd',
  'deg',
  'arg',
  'mod',
  'Pr',
]);

// Ánh xạ các ký tự toán học chuẩn sang cặp (typeface, mtcode16, optional symbol-win8)
const SYMBOL_CHAR_MAP: Record<string, { tf: number; mt: number; enc8?: number }> = {
  '=': { tf: TF_SYMBOL, mt: 0x003d, enc8: 0x3d },
  '+': { tf: TF_SYMBOL, mt: 0x002b, enc8: 0x2b },
  '-': { tf: TF_SYMBOL, mt: 0x2212, enc8: 0x2d },
  '−': { tf: TF_SYMBOL, mt: 0x2212, enc8: 0x2d },
  '<': { tf: TF_SYMBOL, mt: 0x003c, enc8: 0x3c },
  '>': { tf: TF_SYMBOL, mt: 0x003e, enc8: 0x3e },
  '≤': { tf: TF_SYMBOL, mt: 0x2264, enc8: 0xa3 },
  '≥': { tf: TF_SYMBOL, mt: 0x2265, enc8: 0xb3 },
  '≠': { tf: TF_SYMBOL, mt: 0x2260, enc8: 0xb9 },
  '≈': { tf: TF_SYMBOL, mt: 0x2248, enc8: 0xbb },
  '≡': { tf: TF_SYMBOL, mt: 0x2261, enc8: 0xba },
  '±': { tf: TF_SYMBOL, mt: 0x00b1, enc8: 0xb1 },
  '∓': { tf: TF_SYMBOL, mt: 0x2213 },
  '×': { tf: TF_SYMBOL, mt: 0x00d7, enc8: 0xb4 },
  '·': { tf: TF_SYMBOL, mt: 0x22c5, enc8: 0xd7 },
  '⋅': { tf: TF_SYMBOL, mt: 0x22c5, enc8: 0xd7 },
  '÷': { tf: TF_SYMBOL, mt: 0x00f7, enc8: 0xb8 },
  '∞': { tf: TF_SYMBOL, mt: 0x221e, enc8: 0xa5 },
  '∈': { tf: TF_SYMBOL, mt: 0x2208, enc8: 0xce },
  '∉': { tf: TF_SYMBOL, mt: 0x2209, enc8: 0xcf },
  '⊂': { tf: TF_SYMBOL, mt: 0x2282, enc8: 0xcc },
  '⊆': { tf: TF_SYMBOL, mt: 0x2286, enc8: 0xcd },
  '⊃': { tf: TF_SYMBOL, mt: 0x2283, enc8: 0xc9 },
  '∪': { tf: TF_SYMBOL, mt: 0x222a, enc8: 0xc8 },
  '∩': { tf: TF_SYMBOL, mt: 0x2229, enc8: 0xc7 },
  '∅': { tf: TF_SYMBOL, mt: 0x2205, enc8: 0xc6 },
  '∀': { tf: TF_SYMBOL, mt: 0x2200, enc8: 0x22 },
  '∃': { tf: TF_SYMBOL, mt: 0x2203, enc8: 0x24 },
  '⇒': { tf: TF_SYMBOL, mt: 0x21d2, enc8: 0xde },
  '⇔': { tf: TF_SYMBOL, mt: 0x21d4, enc8: 0xdb },
  '⇐': { tf: TF_SYMBOL, mt: 0x21d0, enc8: 0xdc },
  '→': { tf: TF_SYMBOL, mt: 0x2192, enc8: 0xae },
  '←': { tf: TF_SYMBOL, mt: 0x2190, enc8: 0xac },
  '↔': { tf: TF_SYMBOL, mt: 0x2194, enc8: 0xab },
  '°': { tf: TF_SYMBOL, mt: 0x00b0, enc8: 0xb0 },
  '∘': { tf: TF_SYMBOL, mt: 0x2218, enc8: 0xb0 },
  '⊥': { tf: TF_SYMBOL, mt: 0x22a5, enc8: 0x5e },
  '∠': { tf: TF_SYMBOL, mt: 0x2220, enc8: 0xd0 },
  '△': { tf: TF_SYMBOL, mt: 0x25b3 },
  '∧': { tf: TF_SYMBOL, mt: 0x2227, enc8: 0xd9 },
  '∨': { tf: TF_SYMBOL, mt: 0x2228, enc8: 0xda },
  '∂': { tf: TF_SYMBOL, mt: 0x2202, enc8: 0xb6 },
  '∑': { tf: TF_SYMBOL, mt: 0x2211, enc8: 0xe5 },
  '∏': { tf: TF_SYMBOL, mt: 0x220f, enc8: 0xd5 },
  '∫': { tf: TF_SYMBOL, mt: 0x222b, enc8: 0xf2 },
  '∖': { tf: TF_SYMBOL, mt: 0x2216 },
  '′': { tf: TF_SYMBOL, mt: 0x2032, enc8: 0xa2 },
  '″': { tf: TF_SYMBOL, mt: 0x2033, enc8: 0xb2 },
  'π': { tf: TF_LCGREEK, mt: 0x03c0, enc8: 0x70 },
  'α': { tf: TF_LCGREEK, mt: 0x03b1, enc8: 0x61 },
  'β': { tf: TF_LCGREEK, mt: 0x03b2, enc8: 0x62 },
  'γ': { tf: TF_LCGREEK, mt: 0x03b3, enc8: 0x67 },
  'δ': { tf: TF_LCGREEK, mt: 0x03b4, enc8: 0x64 },
  'ε': { tf: TF_LCGREEK, mt: 0x03b5, enc8: 0x65 },
  'θ': { tf: TF_LCGREEK, mt: 0x03b8, enc8: 0x71 },
  'λ': { tf: TF_LCGREEK, mt: 0x03bb, enc8: 0x6c },
  'μ': { tf: TF_LCGREEK, mt: 0x03bc, enc8: 0x6d },
  'ρ': { tf: TF_LCGREEK, mt: 0x03c1, enc8: 0x72 },
  'σ': { tf: TF_LCGREEK, mt: 0x03c3, enc8: 0x73 },
  'τ': { tf: TF_LCGREEK, mt: 0x03c4, enc8: 0x74 },
  'φ': { tf: TF_LCGREEK, mt: 0x03c6, enc8: 0x66 },
  'ϕ': { tf: TF_LCGREEK, mt: 0x03d5, enc8: 0x6a },
  'ψ': { tf: TF_LCGREEK, mt: 0x03c8, enc8: 0x79 },
  'ω': { tf: TF_LCGREEK, mt: 0x03c9, enc8: 0x77 },
  'Δ': { tf: TF_UCGREEK, mt: 0x0394, enc8: 0x44 },
  'Σ': { tf: TF_UCGREEK, mt: 0x03a3, enc8: 0x53 },
  'Ω': { tf: TF_UCGREEK, mt: 0x03a9, enc8: 0x57 },
  'Φ': { tf: TF_UCGREEK, mt: 0x03a6, enc8: 0x46 },
  'ℝ': { tf: TF_TEXT, mt: 0x211d },
  'ℕ': { tf: TF_TEXT, mt: 0x2115 },
  'ℤ': { tf: TF_TEXT, mt: 0x2124 },
  'ℚ': { tf: TF_TEXT, mt: 0x211a },
  'ℂ': { tf: TF_TEXT, mt: 0x2102 },
  '\u2061': { tf: TF_FUNCTION, mt: 0x0000 }, // Function application (skip)
};

interface MmlNode {
  tag: string;
  attrs: Record<string, string>;
  children: MmlNode[];
  text: string;
}

function decodeXmlEntities(raw: string): string {
  return raw
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex: string) =>
      String.fromCodePoint(parseInt(hex, 16))
    )
    .replace(/&#(\d+);/g, (_m, dec: string) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

function parseMathMlTree(mmlXml: string): MmlNode | null {
  const root: MmlNode = { tag: '#root', attrs: {}, children: [], text: '' };
  const stack: MmlNode[] = [root];
  const tokenRe = /<(\/?)([a-zA-Z0-9:-]+)([^>]*?)(\/?)>/g;
  let lastIdx = 0;
  let match: RegExpExecArray | null;

  while ((match = tokenRe.exec(mmlXml)) !== null) {
    if (match.index > lastIdx) {
      const txt = decodeXmlEntities(mmlXml.slice(lastIdx, match.index));
      if (txt) {
        stack[stack.length - 1].text += txt;
      }
    }
    lastIdx = tokenRe.lastIndex;
    const isClose = match[1] === '/';
    const tag = match[2];
    const attrStr = match[3] || '';
    const isSelf = match[4] === '/';

    if (isClose) {
      if (stack.length > 1) stack.pop();
    } else {
      const attrs: Record<string, string> = {};
      const attrRe = /([a-zA-Z0-9:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
      let am: RegExpExecArray | null;
      while ((am = attrRe.exec(attrStr)) !== null) {
        attrs[am[1]] = decodeXmlEntities(am[2] ?? am[3] ?? '');
      }
      const node: MmlNode = { tag, attrs, children: [], text: '' };
      stack[stack.length - 1].children.push(node);
      if (!isSelf) {
        stack.push(node);
      }
    }
  }

  const findMath = (n: MmlNode): MmlNode | null => {
    if (n.tag === 'math') return n;
    for (const c of n.children) {
      const found = findMath(c);
      if (found) return found;
    }
    return null;
  };
  return findMath(root);
}

class Mtef5Writer {
  private buf: number[] = [];

  byte(b: number): void {
    this.buf.push(b & 0xff);
  }

  bytes(arr: number[] | Buffer): void {
    for (let i = 0; i < arr.length; i += 1) {
      this.buf.push(arr[i] & 0xff);
    }
  }

  u16le(val: number): void {
    this.buf.push(val & 0xff, (val >> 8) & 0xff);
  }

  charRecord(tf: number, mtCode: number, opts = 0x00, enc8?: number): void {
    if (!mtCode) return;
    const effectiveOpts = enc8 !== undefined ? opts | 0x04 : opts;
    this.byte(TAG_CHAR);
    this.byte(effectiveOpts);
    this.byte(tf);
    this.u16le(mtCode);
    if (enc8 !== undefined) {
      this.byte(enc8);
    }
  }

  nullLine(): void {
    this.byte(TAG_LINE);
    this.byte(0x01); // mtefOPT_LINE_NULL
  }

  beginLine(): void {
    this.byte(TAG_LINE);
    this.byte(0x00);
  }

  end(): void {
    this.byte(TAG_END);
  }

  writeUnicodeString(text: string, defaultTf: number, markFuncStart = false): void {
    let firstDone = false;
    for (const ch of text) {
      if (ch === '\u2061' || ch === '\u200b') continue;
      if (ch === '\u00a0') {
        this.charRecord(TF_TEXT, 0x0020);
        continue;
      }
      const cp = ch.codePointAt(0) ?? 0x20;
      const sym = SYMBOL_CHAR_MAP[ch];
      if (sym) {
        if (sym.mt === 0) continue;
        this.charRecord(sym.tf, sym.mt, 0x00, sym.enc8);
        firstDone = true;
        continue;
      }
      if (cp >= 0x30 && cp <= 0x39 && defaultTf !== TF_TEXT) {
        this.charRecord(TF_NUMBER, cp);
      } else if ((ch === ',' || ch === '.' || ch === ';' || ch === ':' || ch === "'") && defaultTf !== TF_TEXT) {
        this.charRecord(TF_FUNCTION, cp);
      } else {
        const opts = markFuncStart && !firstDone ? 0x02 : 0x00;
        this.charRecord(defaultTf, Math.min(0xffff, cp), opts);
      }
      firstDone = true;
    }
  }

  toBuffer(): Buffer {
    return Buffer.from(this.buf);
  }
}

function getNodePlainText(node: MmlNode): string {
  if (node.children.length === 0) return node.text.trim();
  return node.children.map(getNodePlainText).join('').trim();
}

function isIntegralNode(node: MmlNode): boolean {
  if (node.tag === 'mo' && /[∫∬∭∮]/.test(node.text)) return true;
  if (
    (node.tag === 'msub' || node.tag === 'msup' || node.tag === 'msubsup' || node.tag === 'munder' || node.tag === 'munderover') &&
    node.children[0]
  ) {
    return isIntegralNode(node.children[0]);
  }
  return false;
}

function isDifferentialFollower(node: MmlNode, nextNode?: MmlNode): boolean {
  if (node.tag === 'mi' && node.text.trim() === 'd' && nextNode?.tag === 'mi') return true;
  return false;
}

function emitMmlAsLine(w: Mtef5Writer, node: MmlNode | undefined, wrapLine = true): void {
  if (!node) {
    w.nullLine();
    return;
  }
  if (wrapLine) w.beginLine();
  emitNodeContents(w, node);
  if (wrapLine) w.end();
}

function emitFenceTemplate(
  w: Mtef5Writer,
  openCh: string,
  closeCh: string,
  innerNodes: MmlNode[],
  directPile?: MmlNode
): void {
  const isLeftOnly = !closeCh || closeCh === '.';
  const hasLeft = Boolean(openCh && openCh !== '.');
  const hasRight = !isLeftOnly;
  const variation = (hasLeft ? 0x01 : 0x00) | (hasRight ? 0x02 : 0x00);

  let sel = 0x01; // tmPAREN
  let leftMt = 0x0028;
  let rightMt = 0x0029;
  if (openCh === '[' || closeCh === ']') {
    sel = 0x03;
    leftMt = 0x005b;
    rightMt = 0x005d;
  } else if (openCh === '{' || closeCh === '}') {
    sel = 0x02;
    leftMt = 0x007b;
    rightMt = 0x007d;
  } else if (openCh === '|' || closeCh === '|') {
    sel = 0x04;
    leftMt = 0xec07;
    rightMt = 0xec08;
  }

  w.byte(TAG_TMPL);
  w.byte(0x00);
  w.byte(sel);
  w.byte(variation || 0x03);
  w.byte(0x00);

  if (directPile && directPile.tag === 'mtable') {
    emitTableAsPileOrMatrix(w, directPile);
  } else if (
    innerNodes.length === 1 &&
    innerNodes[0].tag === 'mtable'
  ) {
    emitTableAsPileOrMatrix(w, innerNodes[0]);
  } else {
    w.beginLine();
    emitNodeList(w, innerNodes);
    w.end();
  }

  if (hasLeft) w.charRecord(TF_FENCE_FONT, leftMt);
  if (hasRight) w.charRecord(TF_FENCE_FONT, rightMt);
  w.end();
}

function emitTableAsPileOrMatrix(w: Mtef5Writer, mtable: MmlNode): void {
  const mtrs = mtable.children.filter((c) => c.tag === 'mtr');
  if (mtrs.length === 0) {
    w.nullLine();
    return;
  }
  const maxCols = mtrs.reduce(
    (m, row) => Math.max(m, row.children.filter((c) => c.tag === 'mtd').length),
    1
  );

  if (maxCols <= 1) {
    // PILE (hệ phương trình / căn chỉnh 1 cột)
    w.byte(TAG_PILE);
    w.byte(0x00);
    w.byte(0x01); // halign = left
    w.byte(0x01); // valign = center
    for (const row of mtrs) {
      const mtd = row.children.find((c) => c.tag === 'mtd');
      emitMmlAsLine(w, mtd, true);
    }
    w.end();
    return;
  }

  // MATRIX (>= 2 cột)
  w.byte(TAG_MATRIX);
  w.byte(0x00);
  w.byte(0x01); // valign
  w.byte(0x00); // hjust
  w.byte(0x01); // vjust
  w.byte(mtrs.length);
  w.byte(maxCols);
  const rowPartitionBytes = Math.ceil((mtrs.length + 1) / 4);
  const colPartitionBytes = Math.ceil((maxCols + 1) / 4);
  for (let i = 0; i < rowPartitionBytes; i += 1) w.byte(0x00);
  for (let i = 0; i < colPartitionBytes; i += 1) w.byte(0x00);

  for (const row of mtrs) {
    const cells = row.children.filter((c) => c.tag === 'mtd');
    for (let c = 0; c < maxCols; c += 1) {
      emitMmlAsLine(w, cells[c], true);
    }
  }
  w.end();
}

function emitNodeList(w: Mtef5Writer, nodes: MmlNode[]): void {
  for (let i = 0; i < nodes.length; i += 1) {
    const node = nodes[i];

    // Bắt mẫu cặp ngoặc co giãn <mo>(</mo> ... <mo>)</mo> hoặc <mo>{</mo> <mtable/>
    if (
      node.tag === 'mo' &&
      (node.text.trim() === '(' ||
        node.text.trim() === '[' ||
        node.text.trim() === '{' ||
        node.text.trim() === '|') &&
      (node.attrs.stretchy === 'true' ||
        nodes[i + 1]?.tag === 'mtable' ||
        nodes[i + 1]?.tag === 'mfrac')
    ) {
      const openCh = node.text.trim();
      const expectedClose =
        openCh === '(' ? ')' : openCh === '[' ? ']' : openCh === '{' ? '}' : '|';
      // Tìm ngoặc đóng khớp gần nhất cùng cấp
      let closeIdx = -1;
      let depth = 0;
      for (let j = i + 1; j < nodes.length; j += 1) {
        if (nodes[j].tag === 'mo') {
          const t = nodes[j].text.trim();
          if (t === openCh && openCh !== '|') depth += 1;
          else if (t === expectedClose) {
            if (depth === 0) {
              closeIdx = j;
              break;
            }
            depth -= 1;
          }
        }
      }
      if (closeIdx > i) {
        emitFenceTemplate(w, openCh, expectedClose, nodes.slice(i + 1, closeIdx));
        i = closeIdx;
        continue;
      }
      if (openCh === '{' || openCh === '[') {
        // Hệ phương trình \left\{ ... \right.
        const inner = nodes.slice(i + 1);
        emitFenceTemplate(w, openCh, '', inner);
        break;
      }
    }

    // Bắt tích phân kèm biểu thức dưới dấu tích phân (đến d x hoặc kết thúc mrow)
    if (isIntegralNode(node)) {
      let lowerNode: MmlNode | undefined;
      let upperNode: MmlNode | undefined;
      let opCh = '∫';
      if (node.tag === 'msub') {
        opCh = getNodePlainText(node.children[0]) || '∫';
        lowerNode = node.children[1];
      } else if (node.tag === 'msup') {
        opCh = getNodePlainText(node.children[0]) || '∫';
        upperNode = node.children[1];
      } else if (node.tag === 'msubsup' || node.tag === 'munderover') {
        opCh = getNodePlainText(node.children[0]) || '∫';
        lowerNode = node.children[1];
        upperNode = node.children[2];
      } else {
        opCh = node.text.trim() || '∫';
      }

      // Gom các phần tử làm integrand đến trước dấu `=`, `<`, `>`, `dx` (bao gồm cả `dx`)
      const integrand: MmlNode[] = [];
      let stopAt = i;
      for (let j = i + 1; j < nodes.length; j += 1) {
        const cur = nodes[j];
        if (cur.tag === 'mo' && /^[=<>≤≥≠,;]$/.test(cur.text.trim())) {
          break;
        }
        integrand.push(cur);
        stopAt = j;
        if (isDifferentialFollower(cur, nodes[j + 1])) {
          integrand.push(nodes[j + 1]);
          stopAt = j + 1;
          break;
        }
      }

      const variation =
        lowerNode && upperNode ? 0x71 : lowerNode ? 0x31 : upperNode ? 0x51 : 0x31;
      w.byte(TAG_TMPL);
      w.byte(0x00);
      w.byte(0x0f); // tmINTEG
      w.byte(variation);
      w.byte(0x00);

      if (integrand.length > 0) {
        w.beginLine();
        emitNodeList(w, integrand);
        w.end();
      } else {
        w.nullLine();
      }
      w.byte(TAG_SIZE_SUB);
      emitMmlAsLine(w, lowerNode, true);
      emitMmlAsLine(w, upperNode, true);
      w.byte(TAG_SIZE_SYM);
      const opSym = SYMBOL_CHAR_MAP[opCh] || SYMBOL_CHAR_MAP['∫'];
      w.charRecord(opSym.tf, opSym.mt, 0x00, opSym.enc8);
      w.end();
      w.byte(TAG_SIZE_FULL);
      i = stopAt;
      continue;
    }

    emitNodeContents(w, node);
  }
}

function emitNodeContents(w: Mtef5Writer, node: MmlNode): void {
  const { tag, children, text, attrs } = node;

  if (tag === 'annotation' || tag === 'annotation-xml') return;

  if (tag === 'math' || tag === 'semantics' || tag === 'mrow' || tag === 'mstyle' || tag === 'mpadded') {
    emitNodeList(w, children);
    return;
  }

  if (tag === 'mtd') {
    emitNodeList(w, children);
    return;
  }

  if (tag === 'mtable') {
    emitTableAsPileOrMatrix(w, node);
    return;
  }

  if (tag === 'mfenced') {
    const open = attrs.open ?? '(';
    const close = attrs.close ?? ')';
    emitFenceTemplate(w, open, close, children);
    return;
  }

  if (tag === 'mfrac') {
    w.byte(TAG_TMPL);
    w.byte(0x00);
    w.byte(0x0b); // tmFRACT
    w.byte(0x00);
    w.byte(0x00);
    emitMmlAsLine(w, children[0], true);
    emitMmlAsLine(w, children[1], true);
    w.end();
    return;
  }

  if (tag === 'msqrt') {
    w.byte(TAG_TMPL);
    w.byte(0x00);
    w.byte(0x0a); // tmROOT
    w.byte(0x00); // square root
    w.byte(0x00);
    w.beginLine();
    emitNodeList(w, children);
    w.end();
    w.byte(TAG_SIZE_SUB);
    w.nullLine();
    w.end();
    w.byte(TAG_SIZE_FULL);
    return;
  }

  if (tag === 'mroot') {
    w.byte(TAG_TMPL);
    w.byte(0x00);
    w.byte(0x0a); // tmROOT
    w.byte(0x01); // nth root
    w.byte(0x00);
    emitMmlAsLine(w, children[0], true);
    w.byte(TAG_SIZE_SUB);
    emitMmlAsLine(w, children[1], true);
    w.end();
    w.byte(TAG_SIZE_FULL);
    return;
  }

  if (tag === 'msub') {
    emitNodeContents(w, children[0]);
    w.byte(TAG_TMPL);
    w.byte(0x00);
    w.byte(0x1b); // tmSUB
    w.byte(0x00);
    w.byte(0x00);
    w.byte(TAG_SIZE_SUB);
    emitMmlAsLine(w, children[1], true);
    w.nullLine();
    w.end();
    w.byte(TAG_SIZE_FULL);
    return;
  }

  if (tag === 'msup') {
    emitNodeContents(w, children[0]);
    w.byte(TAG_TMPL);
    w.byte(0x00);
    w.byte(0x1c); // tmSUP
    w.byte(0x00);
    w.byte(0x00);
    w.byte(TAG_SIZE_SUB);
    w.nullLine();
    emitMmlAsLine(w, children[1], true);
    w.end();
    w.byte(TAG_SIZE_FULL);
    return;
  }

  if (tag === 'msubsup') {
    emitNodeContents(w, children[0]);
    w.byte(TAG_TMPL);
    w.byte(0x00);
    w.byte(0x1d); // tmSUBSUP
    w.byte(0x00);
    w.byte(0x00);
    w.byte(TAG_SIZE_SUB);
    emitMmlAsLine(w, children[1], true);
    emitMmlAsLine(w, children[2], true);
    w.end();
    w.byte(TAG_SIZE_FULL);
    return;
  }

  if (tag === 'munder' || tag === 'munderover') {
    const baseTxt = getNodePlainText(children[0]);
    if (baseTxt === 'lim' || baseTxt === 'limsup' || baseTxt === 'liminf') {
      w.byte(TAG_TMPL);
      w.byte(0x00);
      w.byte(0x17); // tmLIM
      w.byte(0x10);
      w.byte(0x00);
      w.beginLine();
      w.writeUnicodeString(baseTxt, TF_FUNCTION, true);
      w.end();
      w.byte(TAG_SIZE_SUB);
      emitMmlAsLine(w, children[1], true);
      emitMmlAsLine(w, children[2], true);
      w.end();
      w.byte(TAG_SIZE_FULL);
      return;
    }
    if (baseTxt === '∑' || baseTxt === '∏') {
      const lower = children[1];
      const upper = children[2];
      const variation = lower && upper ? 0x30 : lower ? 0x10 : 0x20;
      w.byte(TAG_TMPL);
      w.byte(0x00);
      w.byte(baseTxt === '∏' ? 0x16 : 0x15);
      w.byte(variation);
      w.byte(0x00);
      w.nullLine();
      w.byte(TAG_SIZE_SUB);
      emitMmlAsLine(w, lower, true);
      emitMmlAsLine(w, upper, true);
      w.end();
      w.byte(TAG_SIZE_FULL);
      return;
    }
    // Fallback cho các biểu thức dưới khác (tuyến tính hoặc munder)
    emitNodeContents(w, children[0]);
    if (children[1]) {
      w.byte(TAG_TMPL);
      w.byte(0x00);
      w.byte(0x1b);
      w.byte(0x00);
      w.byte(0x00);
      w.byte(TAG_SIZE_SUB);
      emitMmlAsLine(w, children[1], true);
      w.nullLine();
      w.end();
      w.byte(TAG_SIZE_FULL);
    }
    return;
  }

  if (tag === 'mover') {
    const overTxt = getNodePlainText(children[1]);
    if (overTxt.includes('→') || overTxt.includes('\u2192') || overTxt.includes('\u20d7')) {
      w.byte(TAG_TMPL);
      w.byte(0x00);
      w.byte(0x1f); // overarrow
      w.byte(0x02);
      w.byte(0x00);
      emitMmlAsLine(w, children[0], true);
      w.charRecord(TF_FENCE_FONT, 0x20d7);
      w.end();
      return;
    }
    if (overTxt.includes('¯') || overTxt.includes('\u00af') || overTxt.includes('\u0304') || overTxt.includes('\u203e')) {
      w.byte(TAG_TMPL);
      w.byte(0x00);
      w.byte(0x0d); // overbar
      w.byte(0x00);
      w.byte(0x00);
      emitMmlAsLine(w, children[0], true);
      w.end();
      return;
    }
    if (overTxt.includes('^') || overTxt.includes('\u02c6') || overTxt.includes('\u0302')) {
      w.byte(TAG_TMPL);
      w.byte(0x00);
      w.byte(0x22); // widehat
      w.byte(0x00);
      w.byte(0x00);
      emitMmlAsLine(w, children[0], true);
      w.charRecord(TF_FENCE_FONT, 0x2322);
      w.end();
      return;
    }
    if (overTxt.includes('⌒') || overTxt.includes('\u2322')) {
      w.byte(TAG_TMPL);
      w.byte(0x00);
      w.byte(0x21); // wideparen arc
      w.byte(0x00);
      w.byte(0x00);
      emitMmlAsLine(w, children[0], true);
      w.charRecord(TF_FENCE_FONT, 0x0302);
      w.end();
      return;
    }
    emitNodeContents(w, children[0]);
    return;
  }

  if (tag === 'mn') {
    w.writeUnicodeString(text, TF_NUMBER);
    return;
  }

  if (tag === 'mtext' || tag === 'ms') {
    w.writeUnicodeString(text, TF_TEXT);
    return;
  }

  if (tag === 'mspace') {
    w.charRecord(TF_TEXT, 0x0020);
    return;
  }

  if (tag === 'mi') {
    const clean = text.trim();
    if (!clean) return;
    if (attrs.mathvariant === 'double-struck') {
      const dsMap: Record<string, number> = {
        R: 0x211d,
        N: 0x2115,
        Z: 0x2124,
        Q: 0x211a,
        C: 0x2102,
      };
      for (const ch of clean) {
        w.charRecord(TF_TEXT, dsMap[ch] || ch.charCodeAt(0));
      }
      return;
    }
    if (attrs.mathvariant === 'normal' || KNOWN_MATH_FUNCS.has(clean)) {
      const isFunc = KNOWN_MATH_FUNCS.has(clean);
      w.writeUnicodeString(clean, isFunc ? TF_FUNCTION : TF_TEXT, isFunc);
      return;
    }
    w.writeUnicodeString(clean, TF_VARIABLE);
    return;
  }

  if (tag === 'mo') {
    const clean = text;
    if (!clean) return;
    w.writeUnicodeString(clean, TF_FUNCTION);
    return;
  }

  if (children.length > 0) {
    emitNodeList(w, children);
  } else if (text) {
    w.writeUnicodeString(text, TF_TEXT);
  }
}

function buildMtef5Payload(rawLatex: string, displayMode: boolean): Buffer {
  const normalized = normalizeLatexForMathType(rawLatex);
  const w = new Mtef5Writer();

  w.bytes(MTEF5_PREAMBLE_BEFORE_EQOPTS);
  w.byte(displayMode ? 0x00 : 0x01); // eqOpts: 1 = inline, 0 = display
  w.bytes(MTEF5_PREAMBLE_AFTER_EQOPTS);
  w.byte(TAG_SIZE_FULL);
  w.beginLine();

  let compiledFromMml = false;
  if (normalized) {
    try {
      const katexHtml = katex.renderToString(normalized, {
        output: 'mathml',
        displayMode,
        throwOnError: false,
        strict: false,
        trust: false,
      });
      const mathIdx = katexHtml.indexOf('<math');
      const endIdx = katexHtml.lastIndexOf('</math>');
      if (mathIdx >= 0 && endIdx > mathIdx) {
        const mmlXml = katexHtml.slice(mathIdx, endIdx + '</math>'.length);
        const mathNode = parseMathMlTree(mmlXml);
        if (mathNode) {
          emitNodeContents(w, mathNode);
          compiledFromMml = true;
        }
      }
    } catch {
      // Fallback sang chuỗi text thuần bên dưới
    }
  }

  if (!compiledFromMml) {
    w.writeUnicodeString(normalized || ' ', TF_TEXT);
  }

  w.end(); // Đóng root LINE
  w.end(); // Đóng luồng MTEF v5
  return w.toBuffer();
}

/**
 * Tạo gói nhị phân OLE2 hoàn chỉnh (`word/embeddings/oleObject_N.bin`) cho MathType 7.0 (`Equation.DSMT4`),
 * bao gồm luồng `\x01Ole`, `\x01CompObj`, `\x03ObjInfo` và `Equation Native` chứa mã MTEF v5 chuẩn xác.
 */
export function buildMathTypeOleObjectBin(
  rawLatex: string,
  options?: { displayMode?: boolean }
): Buffer {
  const mtefPayload = buildMtef5Payload(rawLatex, Boolean(options?.displayMode));

  // 28-byte EQNOLEFILEHDR + MTEF v5 payload: cbHdr=28, version=0x00020000, cf=0xc339
  const eqnNative = Buffer.alloc(28 + mtefPayload.length);
  eqnNative.writeUInt16LE(28, 0);
  eqnNative.writeUInt16LE(0, 2);
  eqnNative.writeUInt16LE(2, 4);
  eqnNative.writeUInt16LE(0xc339, 6);
  eqnNative.writeUInt32LE(mtefPayload.length, 8);
  mtefPayload.copy(eqnNative, 28);

  const cfb = CFB.utils.cfb_new();
  CFB.utils.cfb_del(cfb, 'Root Entry/\x01Sh33tJ5');
  CFB.utils.cfb_add(cfb, 'Root Entry/\x01Ole', OLE1_STREAM);
  CFB.utils.cfb_add(cfb, 'Root Entry/\x01CompObj', COMPOBJ_STREAM);
  CFB.utils.cfb_add(cfb, 'Root Entry/\x03ObjInfo', OBJINFO_STREAM);
  CFB.utils.cfb_add(cfb, 'Root Entry/Equation Native', eqnNative);
  cfb.FileIndex[0].clsid = MATHTYPE_CLSID_RAW;

  const out = CFB.write(cfb, { type: 'buffer' });
  return Buffer.isBuffer(out) ? out : Buffer.from(out);
}
