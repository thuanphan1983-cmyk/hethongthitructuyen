import mammoth from 'mammoth';
import JSZip from 'jszip';
import { put } from '@vercel/blob';
import type { Part } from '@google/genai';
import { normalizeQuestionContent } from '@/lib/questionContent';
import type { ParsedExamData } from '@/lib/types';

export interface DocxExtractedImage {
  refId: string;
  base64: string;
  mimeType: string;
  width?: number;
  height?: number;
  svgText?: string;
}

const SUPPORTED_DOCX_IMAGE_MIME = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/gif',
]);

function escapeXmlText(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

interface MiniXmlNode {
  tag: string;
  attrs: Record<string, string>;
  children: Array<MiniXmlNode | string>;
}

function parseXmlAttributes(attrRaw: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const attrRe = /([A-Za-z0-9_:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  let m: RegExpExecArray | null;
  while ((m = attrRe.exec(attrRaw)) !== null) {
    attrs[m[1]] = decodeXmlEntities(m[2] ?? m[3] ?? '');
  }
  return attrs;
}

function parseMiniXmlFragment(xmlStr: string): MiniXmlNode | null {
  const root: MiniXmlNode = { tag: '__root__', attrs: {}, children: [] };
  const stack: MiniXmlNode[] = [root];
  const tokenRe = /<(\/?)([A-Za-z0-9_:-]+)([^>]*?)(\/?)>|([^<]+)/g;
  let m: RegExpExecArray | null;
  while ((m = tokenRe.exec(xmlStr)) !== null) {
    const top = stack[stack.length - 1];
    if (m[5] !== undefined) {
      top.children.push(decodeXmlEntities(m[5]));
      continue;
    }
    const isClose = m[1] === '/';
    const tag = m[2];
    const attrRaw = m[3] || '';
    const isSelfClose = m[4] === '/';
    if (isClose) {
      for (let i = stack.length - 1; i >= 1; i -= 1) {
        if (stack[i].tag === tag) {
          stack.length = i;
          break;
        }
      }
      continue;
    }
    const node: MiniXmlNode = {
      tag,
      attrs: parseXmlAttributes(attrRaw),
      children: [],
    };
    top.children.push(node);
    if (!isSelfClose) {
      stack.push(node);
    }
  }
  return (root.children.find((c): c is MiniXmlNode => typeof c !== 'string') || null);
}

function findDirectChild(node: MiniXmlNode, tagName: string): MiniXmlNode | undefined {
  return node.children.find(
    (c): c is MiniXmlNode => typeof c !== 'string' && c.tag === tagName
  );
}

function findDirectChildren(node: MiniXmlNode, tagName: string): MiniXmlNode[] {
  return node.children.filter(
    (c): c is MiniXmlNode => typeof c !== 'string' && c.tag === tagName
  );
}

const UNICODE_MATH_MAP: Record<string, string> = {
  '≤': '\\le ',
  '≥': '\\ge ',
  '≠': '\\ne ',
  '≈': '\\approx ',
  '≡': '\\equiv ',
  '∞': '\\infty ',
  '±': '\\pm ',
  '∓': '\\mp ',
  '×': '\\times ',
  '÷': '\\div ',
  '·': '\\cdot ',
  '⋅': '\\cdot ',
  '∙': '\\cdot ',
  '∈': '\\in ',
  '∉': '\\notin ',
  '⊂': '\\subset ',
  '⊆': '\\subseteq ',
  '⊃': '\\supset ',
  '⊇': '\\supseteq ',
  '∪': '\\cup ',
  '∩': '\\cap ',
  '∀': '\\forall ',
  '∃': '\\exists ',
  '∅': '\\varnothing ',
  '⇒': '\\Rightarrow ',
  '⇔': '\\Leftrightarrow ',
  '→': '\\to ',
  '←': '\\leftarrow ',
  'ℝ': '\\mathbb{R}',
  'ℕ': '\\mathbb{N}',
  'ℤ': '\\mathbb{Z}',
  'ℚ': '\\mathbb{Q}',
  'ℂ': '\\mathbb{C}',
  '°': '^\\circ',
  'α': '\\alpha ',
  'β': '\\beta ',
  'γ': '\\gamma ',
  'δ': '\\delta ',
  'Δ': '\\Delta ',
  'ε': '\\varepsilon ',
  'θ': '\\theta ',
  'λ': '\\lambda ',
  'μ': '\\mu ',
  'π': '\\pi ',
  'ρ': '\\rho ',
  'σ': '\\sigma ',
  'φ': '\\varphi ',
  'ω': '\\omega ',
  'Ω': '\\Omega ',
  '−': '-',
  '–': '-',
};

function mapOmmlCharsToLatex(rawText: string): string {
  let out = '';
  for (const ch of rawText) {
    out += UNICODE_MATH_MAP[ch] ?? ch;
  }
  return out;
}

const OMML_FUNC_MAP: Record<string, string> = {
  sin: '\\sin',
  cos: '\\cos',
  tan: '\\tan',
  cot: '\\cot',
  sec: '\\sec',
  csc: '\\csc',
  arcsin: '\\arcsin',
  arccos: '\\arccos',
  arctan: '\\arctan',
  sinh: '\\sinh',
  cosh: '\\cosh',
  tanh: '\\tanh',
  log: '\\log',
  ln: '\\ln',
  lg: '\\lg',
  lim: '\\lim',
  max: '\\max',
  min: '\\min',
  sup: '\\sup',
  inf: '\\inf',
  det: '\\det',
  gcd: '\\gcd',
  exp: '\\exp',
};

const OMML_NARY_MAP: Record<string, string> = {
  '∫': '\\int',
  '∬': '\\iint',
  '∭': '\\iiint',
  '∮': '\\oint',
  '∑': '\\sum',
  '∏': '\\prod',
  '⋃': '\\bigcup',
  '⋂': '\\bigcap',
};

function wrapLatexArg(s: string): string {
  const trimmed = s.trim();
  if (!trimmed) return '{}';
  return `{${trimmed}}`;
}

function convertOmmlNodeToLatex(node: MiniXmlNode | string): string {
  if (typeof node === 'string') return '';
  const tag = node.tag;

  const renderChildren = (n: MiniXmlNode): string =>
    n.children.map((c) => (typeof c === 'string' ? mapOmmlCharsToLatex(c) : convertOmmlNodeToLatex(c))).join('');

  if (tag === 'm:oMathPara') {
    const maths = findDirectChildren(node, 'm:oMath').map(convertOmmlNodeToLatex).filter(Boolean);
    return maths.length > 0 ? maths.join(' \\\\ ') : renderChildren(node);
  }
  if (tag === 'm:oMath' || tag === 'm:e' || tag === 'm:num' || tag === 'm:den' || tag === 'm:sub' || tag === 'm:sup' || tag === 'm:lim' || tag === 'm:deg' || tag === 'm:box' || tag === 'm:borderBox') {
    return renderChildren(node);
  }
  if (tag === 'm:t' || tag === 'w:t') {
    const raw = node.children.map((c) => (typeof c === 'string' ? c : '')).join('');
    return mapOmmlCharsToLatex(raw);
  }
  if (tag === 'm:r') {
    const tNodes = findDirectChildren(node, 'm:t');
    const wtNodes = findDirectChildren(node, 'w:t');
    const all = [...tNodes, ...wtNodes];
    if (all.length > 0) return all.map(convertOmmlNodeToLatex).join('');
    return renderChildren(node);
  }
  if (tag === 'm:f') {
    const fPr = findDirectChild(node, 'm:fPr');
    const typeVal = fPr ? findDirectChild(fPr, 'm:type')?.attrs['m:val'] : undefined;
    const num = convertOmmlNodeToLatex(findDirectChild(node, 'm:num') || '').trim();
    const den = convertOmmlNodeToLatex(findDirectChild(node, 'm:den') || '').trim();
    if (typeVal === 'noBar') return `\\binom{${num}}{${den}}`;
    return `\\frac{${num}}{${den}}`;
  }
  if (tag === 'm:rad') {
    const radPr = findDirectChild(node, 'm:radPr');
    const degHide = radPr ? findDirectChild(radPr, 'm:degHide')?.attrs['m:val'] : undefined;
    const deg = convertOmmlNodeToLatex(findDirectChild(node, 'm:deg') || '').trim();
    const base = convertOmmlNodeToLatex(findDirectChild(node, 'm:e') || '').trim();
    return deg && degHide !== '1' && degHide !== 'on'
      ? `\\sqrt[${deg}]{${base}}`
      : `\\sqrt{${base}}`;
  }
  if (tag === 'm:sSup') {
    const base = convertOmmlNodeToLatex(findDirectChild(node, 'm:e') || '').trim();
    const sup = convertOmmlNodeToLatex(findDirectChild(node, 'm:sup') || '').trim();
    return `${base.length > 1 && !base.startsWith('{') ? `{${base}}` : base || '{}'}^{${sup}}`;
  }
  if (tag === 'm:sSub') {
    const base = convertOmmlNodeToLatex(findDirectChild(node, 'm:e') || '').trim();
    const sub = convertOmmlNodeToLatex(findDirectChild(node, 'm:sub') || '').trim();
    return `${base.length > 1 && !base.startsWith('{') ? `{${base}}` : base || '{}'}_{${sub}}`;
  }
  if (tag === 'm:sSubSup') {
    const base = convertOmmlNodeToLatex(findDirectChild(node, 'm:e') || '').trim();
    const sub = convertOmmlNodeToLatex(findDirectChild(node, 'm:sub') || '').trim();
    const sup = convertOmmlNodeToLatex(findDirectChild(node, 'm:sup') || '').trim();
    return `${base.length > 1 && !base.startsWith('{') ? `{${base}}` : base || '{}'}_{${sub}}^{${sup}}`;
  }
  if (tag === 'm:sPre') {
    const sub = convertOmmlNodeToLatex(findDirectChild(node, 'm:sub') || '').trim();
    const sup = convertOmmlNodeToLatex(findDirectChild(node, 'm:sup') || '').trim();
    const base = convertOmmlNodeToLatex(findDirectChild(node, 'm:e') || '').trim();
    return `{}_{${sub}}^{${sup}}${wrapLatexArg(base)}`;
  }
  if (tag === 'm:nary') {
    const pr = findDirectChild(node, 'm:naryPr');
    const chr = pr ? findDirectChild(pr, 'm:chr')?.attrs['m:val'] || '∫' : '∫';
    const cmd = OMML_NARY_MAP[chr] || '\\int';
    const sub = convertOmmlNodeToLatex(findDirectChild(node, 'm:sub') || '').trim();
    const sup = convertOmmlNodeToLatex(findDirectChild(node, 'm:sup') || '').trim();
    const body = convertOmmlNodeToLatex(findDirectChild(node, 'm:e') || '').trim();
    const limits = cmd === '\\sum' || cmd === '\\prod' || cmd === '\\lim' ? '\\limits' : '';
    return `${cmd}${limits}${sub ? `_{${sub}}` : ''}${sup ? `^{${sup}}` : ''} ${body}`;
  }
  if (tag === 'm:limLow') {
    const base = convertOmmlNodeToLatex(findDirectChild(node, 'm:e') || '').trim();
    const lim = convertOmmlNodeToLatex(findDirectChild(node, 'm:lim') || '').trim();
    if (/^\\?lim$/i.test(base)) {
      return `\\lim\\limits_{${lim}}`;
    }
    return `\\underset{${lim}}{${base}}`;
  }
  if (tag === 'm:limUpp') {
    const base = convertOmmlNodeToLatex(findDirectChild(node, 'm:e') || '').trim();
    const lim = convertOmmlNodeToLatex(findDirectChild(node, 'm:lim') || '').trim();
    return `\\overset{${lim}}{${base}}`;
  }
  if (tag === 'm:func') {
    const fNameRaw = convertOmmlNodeToLatex(findDirectChild(node, 'm:fName') || '').trim();
    const fnCmd = OMML_FUNC_MAP[fNameRaw.toLowerCase()] || fNameRaw;
    const arg = convertOmmlNodeToLatex(findDirectChild(node, 'm:e') || '').trim();
    return `${fnCmd} ${arg}`;
  }
  if (tag === 'm:d') {
    const dPr = findDirectChild(node, 'm:dPr');
    const begRaw = dPr ? findDirectChild(dPr, 'm:begChr')?.attrs['m:val'] ?? '(' : '(';
    const endRaw = dPr ? findDirectChild(dPr, 'm:endChr')?.attrs['m:val'] ?? ')' : ')';
    const mapDelim = (d: string) =>
      d === '' ? '.' : d === '{' ? '\\{' : d === '}' ? '\\}' : d === '|' ? '\\vert ' : d;
    const eNodes = findDirectChildren(node, 'm:e');
    const items = eNodes.map((en) => convertOmmlNodeToLatex(en).trim());
    if (
      begRaw === '{' &&
      !endRaw &&
      eNodes.some((en) => Boolean(findDirectChild(en, 'm:eqArr') || findDirectChild(en, 'm:m')))
    ) {
      const inner = items.join(' \\\\ ');
      return inner.includes('\\begin{aligned}') || inner.includes('\\begin{cases}')
        ? inner.replace(/\\begin\{aligned\}/g, '\\begin{cases}').replace(/\\end\{aligned\}/g, '\\end{cases}')
        : `\\begin{cases} ${inner} \\end{cases}`;
    }
    return `\\left${mapDelim(begRaw)}${items.join(', ')}\\right${mapDelim(endRaw)}`;
  }
  if (tag === 'm:eqArr') {
    const rows = findDirectChildren(node, 'm:e').map((en) => convertOmmlNodeToLatex(en).trim());
    return rows.length > 1 ? `\\begin{aligned} ${rows.join(' \\\\ ')} \\end{aligned}` : rows[0] || '';
  }
  if (tag === 'm:m') {
    const rows = findDirectChildren(node, 'm:mr').map((mr) =>
      findDirectChildren(mr, 'm:e')
        .map((cell) => convertOmmlNodeToLatex(cell).trim())
        .join(' & ')
    );
    return `\\begin{matrix} ${rows.join(' \\\\ ')} \\end{matrix}`;
  }
  if (tag === 'm:bar') {
    const pr = findDirectChild(node, 'm:barPr');
    const pos = pr ? findDirectChild(pr, 'm:pos')?.attrs['m:val'] : undefined;
    const base = convertOmmlNodeToLatex(findDirectChild(node, 'm:e') || '').trim();
    return pos === 'bot' ? `\\underline{${base}}` : `\\overline{${base}}`;
  }
  if (tag === 'm:acc') {
    const pr = findDirectChild(node, 'm:accPr');
    const chr = pr ? findDirectChild(pr, 'm:chr')?.attrs['m:val'] || '^' : '^';
    const base = convertOmmlNodeToLatex(findDirectChild(node, 'm:e') || '').trim();
    if (chr === '⃗' || chr === '→' || chr === '\u20d7') return `\\vec{${base}}`;
    if (chr === '~' || chr === '̃') return `\\tilde{${base}}`;
    if (chr === '¯') return `\\bar{${base}}`;
    return `\\widehat{${base}}`;
  }
  if (tag === 'm:groupChr') {
    const pr = findDirectChild(node, 'm:groupChrPr');
    const pos = pr ? findDirectChild(pr, 'm:pos')?.attrs['m:val'] : 'bot';
    const base = convertOmmlNodeToLatex(findDirectChild(node, 'm:e') || '').trim();
    return pos === 'top' ? `\\overbrace{${base}}` : `\\underbrace{${base}}`;
  }
  if (tag === 'm:fName' || tag === 'm:phant' || tag === 'm:sSubPr' || tag === 'm:rPr' || /Pr$/.test(tag)) {
    return tag === 'm:fName' || tag === 'm:phant' ? renderChildren(node) : '';
  }

  return renderChildren(node);
}

/**
 * Chuyển đổi toàn bộ công thức Word Equation gốc (<m:oMathPara>, <m:oMath>) trong word/document.xml
 * sang LaTeX chuẩn ($...$ / $$...$$) TRƯỚC khi gọi mammoth, khắc phục triệt để lỗi mammoth làm mất công thức Word.
 */
export async function preprocessDocxOmmlToLatexBuffer(
  buffer: Buffer
): Promise<{ buffer: Buffer; ommlConvertedCount: number; processedXml?: string }> {
  try {
    const zip = await JSZip.loadAsync(buffer);
    const docEntry = zip.file('word/document.xml');
    if (!docEntry) return { buffer, ommlConvertedCount: 0 };
    const xml = await docEntry.async('string');
    if (!xml.includes('<m:oMath')) {
      return { buffer, ommlConvertedCount: 0, processedXml: xml };
    }

    let ommlConvertedCount = 0;
    const convertOmmlFragment = (fragXml: string, isDisplay: boolean): string => {
      const ast = parseMiniXmlFragment(fragXml);
      if (!ast) return fragXml;
      const latex = convertOmmlNodeToLatex(ast).replace(/\s{2,}/g, ' ').trim();
      if (!latex) return '';
      ommlConvertedCount += 1;
      const wrapped = isDisplay ? ` $$${latex}$$ ` : `$${latex}$`;
      return `<w:r><w:t xml:space="preserve">${escapeXmlText(wrapped)}</w:t></w:r>`;
    };

    let nextXml = xml.replace(/<m:oMathPara\b[\s\S]*?<\/m:oMathPara>/g, (match) =>
      convertOmmlFragment(match, true)
    );
    nextXml = nextXml.replace(/<m:oMath\b[\s\S]*?<\/m:oMath>/g, (match) =>
      convertOmmlFragment(match, false)
    );

    if (ommlConvertedCount === 0) {
      return { buffer, ommlConvertedCount: 0, processedXml: xml };
    }

    zip.file('word/document.xml', nextXml);
    const updatedBuf = await zip.generateAsync({ type: 'nodebuffer' });
    return { buffer: updatedBuf, ommlConvertedCount, processedXml: nextXml };
  } catch {
    return { buffer, ommlConvertedCount: 0 };
  }
}

function getRasterDimensions(
  buf: Buffer,
  mimeType: string
): { width: number; height: number } | null {
  try {
    if (mimeType === 'image/png' && buf.length >= 24) {
      return {
        width: buf.readUInt32BE(16),
        height: buf.readUInt32BE(20),
      };
    }
    if (mimeType === 'image/gif' && buf.length >= 10) {
      return {
        width: buf.readUInt16LE(6),
        height: buf.readUInt16LE(8),
      };
    }
    if (mimeType === 'image/jpeg' && buf.length >= 4) {
      let i = 2;
      while (i + 9 < buf.length) {
        if (buf[i] !== 0xff) {
          i += 1;
          continue;
        }
        const marker = buf[i + 1];
        if (marker >= 0xc0 && marker <= 0xc3) {
          return {
            height: buf.readUInt16BE(i + 5),
            width: buf.readUInt16BE(i + 7),
          };
        }
        const segLen = buf.readUInt16BE(i + 2);
        if (segLen < 2) break;
        i += 2 + segLen;
      }
    }
  } catch {
    // Ignore dimension parse failures cleanly
  }
  return null;
}

function decodeXmlEntities(str: string): string {
  return str
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

/**
 * Quét trực tiếp word/document.xml trong file .docx để tìm các đoạn chữ được đánh dấu đáp án
 * bằng gạch chân, chữ màu, tô nền (highlight/shading) hoặc in đậm ở nhãn phương án.
 */
/**
 * Trích xuất màu nền (<w:shd w:fill>) và màu chữ (<w:color>) của từng ô bảng trong word/document.xml
 * và gắn trực tiếp vào style="background-color:#...;color:#..." trong HTML mammoth (giữ nguyên 100% màu sắc bảng).
 */
async function injectDocxTableColorsIntoHtml(
  buffer: Buffer,
  html: string,
  preloadedXml?: string
): Promise<string> {
  if (!html || !/<table\b/i.test(html)) return html;
  try {
    let xml = preloadedXml;
    if (!xml) {
      const zip = await JSZip.loadAsync(buffer);
      const docEntry = zip.file('word/document.xml');
      if (!docEntry) return html;
      xml = await docEntry.async('string');
    }

    const xmlTables = xml.match(/<w:tbl\b[\s\S]*?<\/w:tbl>/g) || [];
    if (xmlTables.length === 0) return html;

    const tableColorGrid = xmlTables.map((tblXml) => {
      const rows = tblXml.match(/<w:tr\b[\s\S]*?<\/w:tr>/g) || [];
      return rows.map((trXml) => {
        const cells = trXml.match(/<w:tc\b[\s\S]*?<\/w:tc>/g) || [];
        return cells.map((tcXml) => {
          const tcPrMatch = tcXml.match(/<w:tcPr\b[^>]*>[\s\S]*?<\/w:tcPr>/);
          const tcShdMatch = tcPrMatch?.[0].match(
            /<w:shd\b[^>]*\bw:fill=["']([0-9A-Fa-f]{6})["']/i
          );
          const bgHex = tcShdMatch ? `#${tcShdMatch[1].toUpperCase()}` : undefined;
          const validBg = bgHex && bgHex !== '#FFFFFF' && bgHex !== '#000000' ? bgHex : undefined;

          const runColorMatch = tcXml.match(
            /<w:rPr\b[\s\S]*?<w:color\b[^>]*\bw:val=["']([0-9A-Fa-f]{6})["']/i
          );
          const textHex = runColorMatch ? `#${runColorMatch[1].toUpperCase()}` : undefined;
          const validTxt =
            textHex && textHex !== '#000000' && (textHex !== '#FFFFFF' || Boolean(validBg))
              ? textHex
              : undefined;
          return { bgColor: validBg, textColor: validTxt };
        });
      });
    });

    let tblIdx = 0;
    return html.replace(/<table\b[^>]*>[\s\S]*?<\/table>/gi, (tblHtml) => {
      const rowMetaList = tableColorGrid[tblIdx];
      tblIdx += 1;
      if (!rowMetaList) return tblHtml;

      let rowIdx = 0;
      return tblHtml.replace(/<tr\b[^>]*>[\s\S]*?<\/tr>/gi, (trHtml) => {
        const cellMetaList = rowMetaList[rowIdx];
        rowIdx += 1;
        if (!cellMetaList) return trHtml;

        let cellIdx = 0;
        return trHtml.replace(/<(td|th)\b([^>]*)>/gi, (openTag, tagName: string, attrs: string) => {
          const meta = cellMetaList[cellIdx];
          cellIdx += 1;
          if (!meta || (!meta.bgColor && !meta.textColor)) return openTag;

          const styleParts: string[] = [];
          if (meta.bgColor) styleParts.push(`background-color:${meta.bgColor}`);
          if (meta.textColor) styleParts.push(`color:${meta.textColor}`);
          const inlineCss = styleParts.join(';');

          if (/\bstyle\s*=\s*(?:"([^"]*)"|'([^']*)')/i.test(attrs)) {
            const updatedAttrs = attrs.replace(
              /\bstyle\s*=\s*(?:"([^"]*)"|'([^']*)')/i,
              (_m, d1, d2) => `style="${`${d1 ?? d2 ?? ''};${inlineCss}`.replace(/^;+/, '')}"`
            );
            return `<${tagName}${updatedAttrs}>`;
          }
          return `<${tagName}${attrs} style="${inlineCss}">`;
        });
      });
    });
  } catch {
    return html;
  }
}

export async function extractWordAnswerMarkers(
  buffer: Buffer,
  preloadedXml?: string
): Promise<string[]> {
  try {
    let xml = preloadedXml;
    if (!xml) {
      const zip = await JSZip.loadAsync(buffer);
      const docEntry = zip.file('word/document.xml');
      if (!docEntry) return [];
      xml = await docEntry.async('string');
    }

    const markers: string[] = [];
    const paraMatches = xml.match(/<w:p\b[\s\S]*?<\/w:p>/g) || [];

    for (const paraXml of paraMatches) {
      const runMatches = paraXml.match(/<w:r\b[\s\S]*?<\/w:r>/g) || [];
      let fullParaText = '';
      const markedRuns: string[] = [];

      for (const runXml of runMatches) {
        const textMatches = Array.from(runXml.matchAll(/<w:t\b[^>]*>([\s\S]*?)<\/w:t>/g));
        const runText = decodeXmlEntities(textMatches.map((m) => m[1]).join(''));
        if (!runText) continue;
        fullParaText += runText;

        const rPrMatch = runXml.match(/<w:rPr\b[^>]*>[\s\S]*?<\/w:rPr>/);
        if (!rPrMatch) continue;
        const rPr = rPrMatch[0];

        const tags: string[] = [];
        if (/<w:u\b(?![^>]*w:val=["']none["'])/i.test(rPr)) {
          tags.push('gạch chân');
        }
        const colorMatch = rPr.match(/<w:color\b[^>]*w:val=["']([0-9A-Fa-f]{6})["']/i);
        if (colorMatch) {
          const hex = colorMatch[1].toUpperCase();
          if (hex !== '000000' && hex !== 'FFFFFF') {
            tags.push(`màu chữ #${hex}`);
          }
        }
        const hlMatch = rPr.match(/<w:highlight\b[^>]*w:val=["']([^"']+)["']/i);
        if (hlMatch && hlMatch[1].toLowerCase() !== 'none') {
          tags.push(`tô nền ${hlMatch[1]}`);
        }
        const shdMatch = rPr.match(/<w:shd\b[^>]*w:fill=["']([0-9A-Fa-f]{6})["']/i);
        if (shdMatch) {
          const fill = shdMatch[1].toUpperCase();
          if (fill !== 'FFFFFF' && fill !== '000000') {
            tags.push(`bôi nền #${fill}`);
          }
        }

        const isShortOptionBold =
          /<w:b\b(?![^>]*w:val=["'](?:0|false)["'])/i.test(rPr) &&
          /^\s*(?:[A-D]\s*[.:]|[a-d]\s*\)|Đúng|Sai)\s*$/i.test(runText);
        if (isShortOptionBold && tags.length === 0) {
          tags.push('in đậm nhãn đáp án');
        }

        if (tags.length > 0 && runText.trim()) {
          markedRuns.push(`[${tags.join(' + ')}: "${runText.trim()}"]`);
        }
      }

      if (markedRuns.length > 0 && fullParaText.trim()) {
        const preview = fullParaText.trim().replace(/\s+/g, ' ').slice(0, 140);
        markers.push(`- Dòng "${preview}": ${markedRuns.join('; ')}`);
        if (markers.length >= 250) break;
      }
    }

    return markers;
  } catch (err) {
    console.warn('Không đọc được đánh dấu màu/gạch chân từ word/document.xml:', err);
    return [];
  }
}

export async function extractDocxPartsFromBuffer(params: {
  buffer: Buffer;
  fileName: string;
  leadInstructions: string[];
  startImageIndex?: number;
}): Promise<{
  parts: Part[];
  docxImageMap: Map<string, DocxExtractedImage>;
  nextImageIndex: number;
}> {
  const docxImageMap = new Map<string, DocxExtractedImage>();
  const candidateImages: Array<DocxExtractedImage & { isTinyFormulaIcon: boolean }> = [];
  let nonRasterSeq = 0;
  let imageSeq = Math.max(1, Math.round(params.startImageIndex ?? 1));

  const { buffer: ommlReadyBuffer, ommlConvertedCount, processedXml } =
    await preprocessDocxOmmlToLatexBuffer(params.buffer);
  const wordAnswerMarkers = await extractWordAnswerMarkers(ommlReadyBuffer, processedXml);
  const htmlResult = await mammoth.convertToHtml(
    { buffer: ommlReadyBuffer },
    {
      styleMap: ['u => u'],
      convertImage: mammoth.images.imgElement(async (image) => {
        let rawMime = (image.contentType || '').toLowerCase().trim();
        let base64 = '';
        let imgBuf: Buffer | null = null;
        if (
          !rawMime ||
          rawMime === 'image/svg+xml' ||
          SUPPORTED_DOCX_IMAGE_MIME.has(rawMime)
        ) {
          base64 = await image.readAsBase64String();
          imgBuf = Buffer.from(base64, 'base64');
          if (!rawMime || !SUPPORTED_DOCX_IMAGE_MIME.has(rawMime)) {
            if (imgBuf.length >= 4 && imgBuf[0] === 0x89 && imgBuf[1] === 0x50 && imgBuf[2] === 0x4e && imgBuf[3] === 0x47) {
              rawMime = 'image/png';
            } else if (imgBuf.length >= 3 && imgBuf[0] === 0xff && imgBuf[1] === 0xd8 && imgBuf[2] === 0xff) {
              rawMime = 'image/jpeg';
            } else if (imgBuf.length >= 4 && imgBuf.slice(0, 4).toString('ascii') === 'GIF8') {
              rawMime = 'image/gif';
            } else if (
              imgBuf.length >= 12 &&
              imgBuf.slice(0, 4).toString('ascii') === 'RIFF' &&
              imgBuf.slice(8, 12).toString('ascii') === 'WEBP'
            ) {
              rawMime = 'image/webp';
            } else if (/^\s*(?:<\?xml[\s\S]*?)?<svg\b/i.test(imgBuf.slice(0, 600).toString('utf8'))) {
              rawMime = 'image/svg+xml';
            }
          }
        }

        if (docxImageMap.size < 90 && rawMime === 'image/svg+xml' && imgBuf) {
          const refId = `DOCX_IMG_${imageSeq}`;
          imageSeq += 1;
          const rawSvg = imgBuf
            .toString('utf8')
            .replace(/<script\b[\s\S]*?<\/script>/gi, '')
            .replace(/\bon[a-z]+\s*=\s*(?:"[^"]*"|'[^']*')/gi, '')
            .trim();
          const entry: DocxExtractedImage = {
            refId,
            base64,
            mimeType: 'image/svg+xml',
            svgText: rawSvg,
          };
          docxImageMap.set(refId, entry);
          candidateImages.push({ ...entry, isTinyFormulaIcon: false });
          return {
            src: refId,
            alt: refId,
          };
        }

        if (docxImageMap.size < 90 && SUPPORTED_DOCX_IMAGE_MIME.has(rawMime) && imgBuf) {
          const refId = `DOCX_IMG_${imageSeq}`;
          imageSeq += 1;
          const mimeType = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;
          const dims = getRasterDimensions(imgBuf, mimeType);
          const isTinyFormulaIcon = Boolean(
            dims && dims.height < 42 && dims.width < 130
          );

          const entry: DocxExtractedImage = {
            refId,
            base64,
            mimeType,
            ...(dims ? { width: dims.width, height: dims.height } : {}),
          };
          docxImageMap.set(refId, entry);
          candidateImages.push({ ...entry, isTinyFormulaIcon });

          return {
            src: refId,
            alt: refId,
            ...(dims ? { 'data-size': `${dims.width}x${dims.height}` } : {}),
          };
        }

        nonRasterSeq += 1;
        return {
          src: `nonraster-shape-${nonRasterSeq}`,
          alt: 'Hình WMF/EMF không thuộc raster PNG/JPEG',
        };
      }),
    }
  );

  const rasterCandidates = candidateImages.filter((c) => !c.svgText);
  const svgCandidates = candidateImages.filter((c) => Boolean(c.svgText));
  const imagesForVision =
    rasterCandidates.length <= 45
      ? rasterCandidates
      : [
          ...rasterCandidates.filter((c) => !c.isTinyFormulaIcon),
          ...rasterCandidates.filter((c) => c.isTinyFormulaIcon),
        ].slice(0, 50);

  const htmlBody = (
    await injectDocxTableColorsIntoHtml(
      ommlReadyBuffer,
      (htmlResult.value || '').trim(),
      processedXml
    )
  ).trim();
  const docContent = htmlBody || '(Trống)';
  const tableCount = (htmlBody.match(/<table\b/gi) || []).length;
  const ommlNote =
    ommlConvertedCount > 0
      ? `Đã chuyển đổi trực tiếp ${ommlConvertedCount} công thức Word Equation (OMML) thành LaTeX ($...$ / $$...$$) nguyên bản trong nội dung HTML bên dưới.`
      : '';
  const svgNote =
    svgCandidates.length > 0
      ? `Danh sách ${svgCandidates.length} hình vector SVG nhúng trong Word: ${svgCandidates
          .map((s) => `${s.refId}`)
          .join(', ')} — gắn đúng mã source_image_ref="DOCX_IMG_k" cho câu hỏi chứa thẻ <img src="DOCX_IMG_k" />.`
      : '';
  const markerSection =
    wordAnswerMarkers.length > 0
      ? `--- DẤU HIỆU ĐÁP ÁN ĐƯỢC ĐÁNH DẤU SẴN TRONG FILE WORD (GẠCH CHÂN / TÔ ĐỎ / TÔ VÀNG / IN ĐẬM) ---\n${wordAnswerMarkers.join('\n')}`
      : '';
  const tableNotice =
    tableCount > 0
      ? `Lưu ý (Bảo toàn 100% ${tableCount} bảng số liệu & màu sắc HTML): Tài liệu Word đang chứa ${tableCount} thẻ <table> (có thể có colspan/rowspan và màu nền/màu chữ style="background-color:...;color:..."). TUYỆT ĐỐI KHÔNG bỏ qua hay tóm tắt nội dung trong <table>! Phải trích xuất đầy đủ mọi hàng <tr>, mọi cột <td>/<th>, giữ nguyên style màu nền/màu chữ (nếu có) và mọi số liệu/công thức toán ($...$) trong từng ô vào đúng vị trí câu hỏi dưới dạng HTML <table> (nếu có colspan/rowspan hoặc màu sắc) hoặc bảng Markdown chuẩn (| ... | ... | nếu trắng đen đơn giản).`
      : '';

  const parts: Part[] = [];
  const combinedDocText = [
    ...params.leadInstructions,
    ommlNote,
    svgNote,
    tableNotice,
    markerSection,
    `--- NỘI DUNG HTML TÀI LIỆU WORD "${params.fileName}" (từ mammoth.convertToHtml, giữ nguyên bảng <table>, chỉ số & vị trí ảnh) ---\n${docContent}`,
  ]
    .filter(Boolean)
    .join('\n\n');

  parts.push({ text: combinedDocText });
  if (imagesForVision.length > 0) {
    parts.push({
      text: `Danh sách ${imagesForVision.length} hình ảnh gốc trích xuất từ file Word theo đúng mã nhận dạng DOCX_IMG_k:`,
    });
    for (const img of imagesForVision) {
      const sizeNote =
        img.width && img.height ? ` (${img.width}x${img.height}px)` : '';
      parts.push({ text: `[Hình đính kèm ${img.refId}${sizeNote}]` });
      parts.push({
        inlineData: {
          data: img.base64,
          mimeType: img.mimeType,
        },
      });
    }
  }

  return { parts, docxImageMap, nextImageIndex: imageSeq };
}

async function resolveDocxImageUrl(
  img: DocxExtractedImage,
  titleHint: string
): Promise<string> {
  const inlineDataUrl = `data:${img.mimeType};base64,${img.base64}`;
  if (!process.env.BLOB_READ_WRITE_TOKEN) {
    return inlineDataUrl;
  }

  try {
    const ext = img.mimeType.split('/')[1]?.replace('jpeg', 'jpg') || 'png';
    const safeTitle =
      titleHint
        .toLowerCase()
        .replace(/[^a-z0-9_-]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 40) || 'exam';
    const buffer = Buffer.from(img.base64, 'base64');
    const pathname = `exam-figures/${safeTitle}/${Date.now()}-${img.refId.toLowerCase()}.${ext}`;
    const blob = await put(pathname, buffer, {
      access: 'public',
      contentType: img.mimeType,
      addRandomSuffix: true,
    });
    return blob.url;
  } catch (err) {
    console.warn(`[docxParser] Vercel Blob upload failed for ${img.refId}, fallback data URL:`, err);
    return inlineDataUrl;
  }
}

export async function attachDocxEmbeddedFigures(
  exam: ParsedExamData,
  docxImages: Map<string, DocxExtractedImage>,
  titleHint: string
): Promise<ParsedExamData> {
  const resolvedUrlCache = new Map<string, Promise<string>>();
  const getUrlForRef = (ref?: string): Promise<string | undefined> => {
    if (!ref || docxImages.size === 0) return Promise.resolve(undefined);
    const normalizedRef = ref.trim().toUpperCase();
    const img = docxImages.get(normalizedRef);
    if (!img) return Promise.resolve(undefined);
    let cached = resolvedUrlCache.get(normalizedRef);
    if (!cached) {
      cached = resolveDocxImageUrl(img, titleHint);
      resolvedUrlCache.set(normalizedRef, cached);
    }
    return cached;
  };

  const replaceInlineImgRefs = async (text: string): Promise<string> => {
    if (!text) return '';
    let nextText = text;
    if (docxImages.size > 0 && /DOCX_IMG_\d+/i.test(text)) {
      const matches = Array.from(text.matchAll(/\bDOCX_IMG_(\d+)\b/gi));
      for (const m of matches) {
        const refId = `DOCX_IMG_${m[1]}`;
        const resolvedUrl = await getUrlForRef(refId);
        if (resolvedUrl) {
          nextText = nextText.replace(
            new RegExp(`(src\\s*=\\s*["'])${refId}(["'])`, 'gi'),
            `$1${resolvedUrl}$2`
          );
        }
      }
    }
    return normalizeQuestionContent(nextText, {
      stripAllImages: false,
      preserveDocxPlaceholders: false,
    });
  };

  const attachQuestionList = async <
    T extends {
      prompt: string;
      explanation?: string;
      solution?: string;
      source_image_ref?: string;
      figure_url?: string;
      figure_svg?: string;
      figure_handwritten?: boolean;
      figure_original_url?: string;
      options?: Array<{ label: 'A' | 'B' | 'C' | 'D'; text: string }>;
      statements?: Array<{ label: 'a' | 'b' | 'c' | 'd'; text: string; is_true: boolean }>;
    }
  >(
    list: T[]
  ): Promise<T[]> =>
    Promise.all(
      list.map(async (q) => {
        const inlineDocxRef =
          !q.figure_url && !q.source_image_ref
            ? q.prompt.match(/\b(DOCX_IMG_\d+)\b/i)?.[1]?.toUpperCase()
            : undefined;
        const refKey = (q.source_image_ref || inlineDocxRef || '').trim().toUpperCase();
        const refImg = refKey ? docxImages.get(refKey) : undefined;
        const resolvedSvg = !q.figure_svg && refImg?.svgText ? refImg.svgText : undefined;
        const resolvedUrl =
          q.figure_url ||
          (!resolvedSvg ? await getUrlForRef(q.source_image_ref || inlineDocxRef) : undefined);
        const hasRedrawnSgk = Boolean(q.figure_handwritten && (q.figure_svg || resolvedSvg));
        const nextPrompt = normalizeQuestionContent(q.prompt, {
          stripAllImages: true,
        });
        const nextOptions = q.options
          ? await Promise.all(
              q.options.map(async (o) => ({
                ...o,
                text: await replaceInlineImgRefs(o.text),
              }))
            )
          : undefined;
        const nextStatements = q.statements
          ? await Promise.all(
              q.statements.map(async (st) => ({
                ...st,
                text: await replaceInlineImgRefs(st.text),
              }))
            )
          : undefined;

        return {
          ...q,
          prompt: nextPrompt,
          ...(typeof q.explanation === 'string'
            ? {
                explanation: normalizeQuestionContent(q.explanation, {
                  stripAllImages: true,
                }),
              }
            : {}),
          ...(typeof q.solution === 'string'
            ? {
                solution: normalizeQuestionContent(q.solution, {
                  stripAllImages: true,
                }),
              }
            : {}),
          ...(nextOptions ? { options: nextOptions } : {}),
          ...(nextStatements ? { statements: nextStatements } : {}),
          ...(resolvedSvg ? { figure_svg: resolvedSvg } : {}),
          ...(resolvedUrl
            ? hasRedrawnSgk
              ? { figure_original_url: resolvedUrl }
              : { figure_url: resolvedUrl }
            : {}),
        };
      })
    );

  const [multiple_choice, true_false, short_answer, essay] = await Promise.all([
    attachQuestionList(exam.multiple_choice),
    attachQuestionList(exam.true_false),
    attachQuestionList(exam.short_answer),
    attachQuestionList(exam.essay),
  ]);

  return {
    ...exam,
    multiple_choice,
    true_false,
    short_answer,
    essay,
  };
}
