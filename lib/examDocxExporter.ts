import JSZip from 'jszip';
import {
  AlignmentType,
  BorderStyle,
  Document,
  ImageRun,
  ImportedXmlComponent,
  LineRuleType,
  PageBreak,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableLayoutType,
  TableRow,
  TextRun,
  VerticalAlign,
  WidthType,
  convertMillimetersToTwip,
  type ParagraphChild,
} from 'docx';
import {
  convertLatexToWordMathComponent,
  normalizeLatexForMathType,
} from './latexToOmml';
import { renderLatexToWmfEquation } from './mathJaxWmfRenderer';
import { buildMathTypeOleObjectBin } from './mathTypeOleBuilder';
import {
  buildSafeDocxFilename,
  type DocxExportMode,
  type DocxMathFormat,
  type ExamDocxExportOptions,
} from './examDocxMeta';
import {
  getOptionColumnCount,
  groupQuestionsBySharedPassage,
  hasQuestionTable,
  isVariationTableModel,
  mentionsStandaloneVisualFigure,
  normalizeQuestionContent,
  splitContentIntoBlocks,
  tokenizeMathText,
  type ParsedTableModel,
} from './questionContent';
import {
  classifySvgFigureKind,
  type SvgFigureKind,
} from './mathSvgRenderer';
import {
  getDocxSectionHeadingForSubject,
  normalizeExamSubject,
} from './subjects';
import type { ParsedExamData } from './types';
import { splitExamByLabel } from './examGroups';

export {
  buildSafeDocxFilename,
  type DocxExportMode,
  type DocxMathFormat,
  type ExamDocxExportOptions,
};
type DocxFigureDisplayKind = SvgFigureKind | 'raster';

const DEFAULT_FONT = 'Times New Roman';
const BODY_FONT_SIZE_HALF_PTS = 24; // 12pt
const LINE_SPACING_115 = 276; // 240 * 1.15
const A4_WIDTH_MM = 210;
const A4_HEIGHT_MM = 297;
const MARGIN_MM = 20; // 2cm
const USABLE_WIDTH_TWIPS = convertMillimetersToTwip(A4_WIDTH_MM - MARGIN_MM * 2); // 170mm
const MAX_FIGURE_WIDTH_PX = 310; // ~8.2cm @ 96 DPI (sắc nét, nhỏ gọn tiết kiệm giấy in)
const MAX_FIGURE_HEIGHT_PX = 230; // ~6.1cm @ 96 DPI

// PNG 1x1 trong suốt tối giản làm fallback bắt buộc cho SvgMediaOptions của docx
const TRANSPARENT_1X1_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  'base64'
);

type SupportedRasterType = 'png' | 'jpg' | 'gif' | 'bmp';

interface LoadedDocxImage {
  kind: 'raster' | 'svg';
  type: SupportedRasterType | 'svg';
  data: Buffer;
  width: number;
  height: number;
  naturalWidth: number;
  naturalHeight: number;
}

function makeTextRun(
  text: string,
  opts?: {
    bold?: boolean;
    italics?: boolean;
    size?: number;
    color?: string;
    underline?: boolean;
  }
): TextRun {
  return new TextRun({
    text,
    font: DEFAULT_FONT,
    size: opts?.size ?? BODY_FONT_SIZE_HALF_PTS,
    bold: opts?.bold,
    italics: opts?.italics,
    color: opts?.color ?? '000000',
    ...(opts?.underline ? { underline: {} } : {}),
  });
}

function defaultParagraphProps(extra?: {
  alignment?: (typeof AlignmentType)[keyof typeof AlignmentType];
  before?: number;
  after?: number;
  indentLeftMm?: number;
  pageBreakBefore?: boolean;
  keepNext?: boolean;
}) {
  return {
    alignment: extra?.alignment ?? AlignmentType.START,
    spacing: {
      before: extra?.before ?? 40,
      after: extra?.after ?? 60,
      line: LINE_SPACING_115,
      lineRule: LineRuleType.AUTO,
    },
    ...(extra?.indentLeftMm
      ? { indent: { left: convertMillimetersToTwip(extra.indentLeftMm) } }
      : {}),
    ...(extra?.pageBreakBefore ? { pageBreakBefore: true } : {}),
    ...(extra?.keepNext ? { keepNext: true } : {}),
  };
}

function detectRasterImageDimensions(
  buf: Buffer,
  contentTypeHint?: string | null
): { type: SupportedRasterType; width: number; height: number } | null {
  if (buf.length < 16) return null;

  // PNG
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf.length >= 24
  ) {
    const width = buf.readUInt32BE(16);
    const height = buf.readUInt32BE(20);
    return {
      type: 'png',
      width: width > 0 ? width : MAX_FIGURE_WIDTH_PX,
      height: height > 0 ? height : 260,
    };
  }

  // GIF
  if (
    buf.subarray(0, 6).toString('ascii') === 'GIF87a' ||
    buf.subarray(0, 6).toString('ascii') === 'GIF89a'
  ) {
    const width = buf.readUInt16LE(6);
    const height = buf.readUInt16LE(8);
    return {
      type: 'gif',
      width: width > 0 ? width : MAX_FIGURE_WIDTH_PX,
      height: height > 0 ? height : 260,
    };
  }

  // BMP
  if (buf[0] === 0x42 && buf[1] === 0x4d && buf.length >= 26) {
    const width = Math.abs(buf.readInt32LE(18));
    const height = Math.abs(buf.readInt32LE(22));
    return {
      type: 'bmp',
      width: width > 0 ? width : MAX_FIGURE_WIDTH_PX,
      height: height > 0 ? height : 260,
    };
  }

  // JPEG
  if (buf[0] === 0xff && buf[1] === 0xd8) {
    let offset = 2;
    while (offset + 4 < buf.length) {
      if (buf[offset] !== 0xff) {
        offset += 1;
        continue;
      }
      while (offset < buf.length && buf[offset] === 0xff) {
        offset += 1;
      }
      if (offset >= buf.length) break;
      const marker = buf[offset];
      offset += 1;

      if (marker === 0xd8 || marker === 0xd9 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
        continue;
      }
      if (offset + 2 > buf.length) break;
      const segLength = buf.readUInt16BE(offset);
      if (segLength < 2) break;

      const isSof =
        (marker >= 0xc0 && marker <= 0xc3) ||
        (marker >= 0xc5 && marker <= 0xc7) ||
        (marker >= 0xc9 && marker <= 0xcb) ||
        (marker >= 0xcd && marker <= 0xcf);
      if (isSof && offset + 7 <= buf.length) {
        const height = buf.readUInt16BE(offset + 3);
        const width = buf.readUInt16BE(offset + 5);
        if (width > 0 && height > 0) {
          return { type: 'jpg', width, height };
        }
      }
      offset += segLength;
    }
    return { type: 'jpg', width: MAX_FIGURE_WIDTH_PX, height: 270 };
  }

  // Fallback theo content-type nếu magic bytes bị trễ nhưng đúng là raster hỗ trợ
  const hint = (contentTypeHint || '').toLowerCase();
  if (hint.includes('png')) return { type: 'png', width: MAX_FIGURE_WIDTH_PX, height: 260 };
  if (hint.includes('jpeg') || hint.includes('jpg')) return { type: 'jpg', width: MAX_FIGURE_WIDTH_PX, height: 260 };
  if (hint.includes('gif')) return { type: 'gif', width: MAX_FIGURE_WIDTH_PX, height: 260 };
  if (hint.includes('bmp')) return { type: 'bmp', width: MAX_FIGURE_WIDTH_PX, height: 260 };

  return null;
}

function scaleToFitFigureBox(
  natWidth: number,
  natHeight: number,
  figureKind: DocxFigureDisplayKind = 'raster',
  figureBbox?: number[]
): { width: number; height: number } {
  const safeW = natWidth > 0 ? natWidth : MAX_FIGURE_WIDTH_PX;
  const safeH = natHeight > 0 ? natHeight : 260;

  if (figureKind === 'variation') {
    // Bảng biến thiên: nhỏ gọn tiết kiệm giấy (~9.5–11.1 cm rộng, <= 5.1 cm cao) mà vẫn sắc nét
    const aspect = safeW / safeH;
    const targetW = aspect < 2.15 ? 360 : aspect < 2.6 ? 395 : 420;
    const maxH = 195;
    const scale = Math.min(targetW / safeW, maxH / safeH);
    return {
      width: Math.max(24, Math.round(safeW * scale)),
      height: Math.max(24, Math.round(safeH * scale)),
    };
  }

  if (figureKind === 'graph') {
    // Đồ thị hàm số: nhỏ gọn ~6.1 cm = 232 px @ 96 DPI
    const scale = Math.min(232 / safeW, 232 / safeH);
    return {
      width: Math.max(24, Math.round(safeW * scale)),
      height: Math.max(24, Math.round(safeH * scale)),
    };
  }

  if (figureKind === 'geometry') {
    // Hình học phẳng & không gian: nhỏ gọn ~6.3 cm = 240 px @ 96 DPI
    const scale = Math.min(240 / safeW, 240 / safeH);
    return {
      width: Math.max(24, Math.round(safeW * scale)),
      height: Math.max(24, Math.round(safeH * scale)),
    };
  }

  // Khi có figure_bbox từ trang PDF gốc: giữ nguyên tỷ lệ ngang A4 (tối đa 585px cho hình/bảng trải ngang), giới hạn chiều cao 250px (~6.6cm) để gọn trang in
  if (Array.isArray(figureBbox) && figureBbox.length === 4) {
    const x0 = Number(figureBbox[1]);
    const x1 = Number(figureBbox[3]);
    if (Number.isFinite(x0) && Number.isFinite(x1) && x1 > x0) {
      const normW = Math.max(30, Math.min(960, Math.abs(x1 - x0)));
      const origA4WidthPx = Math.round((normW / 1000) * 794);
      const targetWidthPx = Math.max(145, Math.min(585, origA4WidthPx));
      const ratio = Math.min(targetWidthPx / safeW, 250 / safeH);
      return {
        width: Math.max(24, Math.round(safeW * ratio)),
        height: Math.max(24, Math.round(safeH * ratio)),
      };
    }
  }

  const ratio = Math.min(1, MAX_FIGURE_WIDTH_PX / safeW, MAX_FIGURE_HEIGHT_PX / safeH);
  return {
    width: Math.max(24, Math.round(safeW * ratio)),
    height: Math.max(24, Math.round(safeH * ratio)),
  };
}

function extractRawSvgDimensions(svgText: string): { width: number; height: number } {
  const vbMatch = svgText.match(/\bviewBox\s*=\s*["'][\s,]*[\d.-]+[\s,]+[\d.-]+[\s,]+([\d.]+)[\s,]+([\d.]+)/i);
  if (vbMatch) {
    const w = parseFloat(vbMatch[1]);
    const h = parseFloat(vbMatch[2]);
    if (w > 0 && h > 0) return { width: w, height: h };
  }
  const wMatch = svgText.match(/\bwidth\s*=\s*["']?([\d.]+)/i);
  const hMatch = svgText.match(/\bheight\s*=\s*["']?([\d.]+)/i);
  const w = wMatch ? parseFloat(wMatch[1]) : 320;
  const h = hMatch ? parseFloat(hMatch[1]) : 240;
  return { width: w, height: h };
}

function parseSvgDimensions(svgText: string): {
  width: number;
  height: number;
  naturalWidth: number;
  naturalHeight: number;
} {
  const raw = extractRawSvgDimensions(svgText);
  const fitted = scaleToFitFigureBox(raw.width, raw.height, 'raster');
  return {
    ...fitted,
    naturalWidth: raw.width,
    naturalHeight: raw.height,
  };
}

async function loadImageFromSource(source: string): Promise<LoadedDocxImage | null> {
  const trimmed = source.trim();
  if (!trimmed) return null;

  try {
    // Inline SVG string
    if (/^<svg\b/i.test(trimmed)) {
      const match = trimmed.match(/<svg\b[\s\S]*<\/svg>/i);
      if (!match) return null;
      const dims = parseSvgDimensions(match[0]);
      return {
        kind: 'svg',
        type: 'svg',
        data: Buffer.from(match[0], 'utf8'),
        ...dims,
      };
    }

    // Data URI base64 hoặc utf8 SVG
    const dataUriMatch = trimmed.match(/^data:(image\/[a-z0-9.+-]+)(?:;([^,]*))?,([\s\S]+)$/i);
    if (dataUriMatch) {
      const mime = dataUriMatch[1].toLowerCase();
      const params = (dataUriMatch[2] || '').toLowerCase();
      const payload = dataUriMatch[3];
      const buf = params.includes('base64')
        ? Buffer.from(payload, 'base64')
        : Buffer.from(decodeURIComponent(payload), 'utf8');

      if (mime.includes('svg')) {
        const svgText = buf.toString('utf8');
        const dims = parseSvgDimensions(svgText);
        return { kind: 'svg', type: 'svg', data: buf, ...dims };
      }

      const detected = detectRasterImageDimensions(buf, mime);
      if (!detected) return null;
      const dims = scaleToFitFigureBox(detected.width, detected.height, 'raster');
      return {
        kind: 'raster',
        type: detected.type,
        data: buf,
        ...dims,
        naturalWidth: detected.width,
        naturalHeight: detected.height,
      };
    }

    // Remote URL (Supabase Storage / Vercel Blob / HTTP)
    if (!/^https?:\/\//i.test(trimmed)) {
      return null;
    }

    const response = await fetch(trimmed, {
      signal: AbortSignal.timeout(10000),
      headers: { Accept: 'image/*,*/*;q=0.8' },
    });
    if (!response.ok) return null;

    const contentType = response.headers.get('content-type') || '';
    const arrayBuffer = await response.arrayBuffer();
    const buf = Buffer.from(arrayBuffer);
    if (buf.length === 0) return null;

    const headText = buf.subarray(0, 256).toString('utf8').trimStart();
    if (contentType.toLowerCase().includes('svg') || headText.startsWith('<svg') || headText.startsWith('<?xml')) {
      const fullSvg = buf.toString('utf8');
      if (/<svg\b/i.test(fullSvg)) {
        const dims = parseSvgDimensions(fullSvg);
        return { kind: 'svg', type: 'svg', data: buf, ...dims };
      }
    }

    const detected = detectRasterImageDimensions(buf, contentType);
    if (!detected) return null;
    const dims = scaleToFitFigureBox(detected.width, detected.height, 'raster');
    return {
      kind: 'raster',
      type: detected.type,
      data: buf,
      ...dims,
      naturalWidth: detected.width,
      naturalHeight: detected.height,
    };
  } catch (err) {
    console.warn('Không thể tải ảnh minh họa khi xuất Word:', trimmed.slice(0, 100), err);
    return null;
  }
}

function buildImageRun(
  loaded: LoadedDocxImage,
  maxInlineWidthPx?: number,
  figureKind: DocxFigureDisplayKind = 'raster',
  figureBbox?: number[]
): ImageRun {
  let { width, height } =
    figureKind !== 'raster' || (Array.isArray(figureBbox) && figureBbox.length === 4)
      ? scaleToFitFigureBox(loaded.naturalWidth, loaded.naturalHeight, figureKind, figureBbox)
      : { width: loaded.width, height: loaded.height };
  if (maxInlineWidthPx && width > maxInlineWidthPx) {
    const scale = maxInlineWidthPx / width;
    width = Math.max(16, Math.round(width * scale));
    height = Math.max(16, Math.round(height * scale));
  }

  if (loaded.kind === 'svg') {
    return new ImageRun({
      type: 'svg',
      data: loaded.data,
      fallback: {
        type: 'png',
        data: TRANSPARENT_1X1_PNG,
      },
      transformation: { width, height },
    });
  }

  return new ImageRun({
    type: loaded.type as SupportedRasterType,
    data: loaded.data,
    transformation: { width, height },
  });
}

function collectQuestionImageSources(
  exam: ParsedExamData,
  mode: DocxExportMode
): Set<string> {
  const sources = new Set<string>();
  const addInlineImages = (text?: string) => {
    if (!text) return;
    const imgRe = /<img\b[^>]*\bsrc\s*=\s*(?:"([^"]+)"|'([^']+)')[^>]*>/gi;
    let match: RegExpExecArray | null;
    while ((match = imgRe.exec(text)) !== null) {
      const src = (match[1] || match[2] || '').trim();
      if (/^https?:\/\/|^data:image\//i.test(src)) {
        sources.add(src);
      }
    }
  };

  const inspectQuestionFigure = (q: { prompt?: string; figure_url?: string; figure_svg?: string }) => {
    const url = (q.figure_url || '').trim();
    const svg = (q.figure_svg || '').trim();
    const shouldIncludeUrl =
      Boolean(url) &&
      (!hasQuestionTable(q.prompt) || mentionsStandaloneVisualFigure(q.prompt));

    if (shouldIncludeUrl) {
      sources.add(url);
    } else if (svg) {
      sources.add(svg);
    }
  };

  if (mode !== 'answers_only') {
    for (const q of exam.multiple_choice) {
      addInlineImages(q.shared_passage);
      inspectQuestionFigure(q);
      q.options?.forEach((opt) => addInlineImages(opt.text));
    }
    for (const q of exam.true_false) {
      addInlineImages(q.shared_passage);
      inspectQuestionFigure(q);
      q.statements?.forEach((st) => addInlineImages(st.text));
    }
    for (const q of exam.short_answer) {
      addInlineImages(q.shared_passage);
      inspectQuestionFigure(q);
    }
    for (const q of exam.essay) {
      addInlineImages(q.shared_passage);
      inspectQuestionFigure(q);
    }
  }

  if (mode !== 'exam_only') {
    exam.multiple_choice.forEach((q) => addInlineImages(q.explanation));
    exam.true_false.forEach((q) => addInlineImages(q.explanation));
    exam.short_answer.forEach((q) => addInlineImages(q.explanation));
    exam.essay.forEach((q) => addInlineImages(q.solution));
  }

  return sources;
}

function stripLeadingQuestionLabel(rawPrompt: string): string {
  return rawPrompt
    .replace(/^\s*(?:\*\*|__)?\s*Câu\s+\d+\s*(?:\([^)]+\))?\s*[:.]\s*(?:\*\*|__)?\s*/i, '')
    .trim();
}

function stripLeadingOptionLabel(rawText: string, label: string): string {
  const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`^\\s*(?:\\*\\*|__)?\\s*${escaped}\\s*[.):]\\s*(?:\\*\\*|__)?\\s*`, 'i');
  return rawText.replace(re, '').trim();
}

interface MathTypeObjectEntry {
  seq: number;
  imgRelPlaceholder: string;
  oleRelPlaceholder: string;
  wmfName: string;
  binName: string;
  wmfBuffer: Buffer;
  oleBuffer: Buffer;
}

class MathTypeCollector {
  readonly entries: MathTypeObjectEntry[] = [];

  nextSeq(): number {
    return this.entries.length + 1;
  }

  push(entry: MathTypeObjectEntry): void {
    this.entries.push(entry);
  }
}

const SHAPETYPE_T75_XML =
  '<v:shapetype id="_x0000_t75" coordsize="21600,21600" o:spt="75" o:preferrelative="t" path="m@4@5l@4@11@9@11@9@5xe" filled="f" stroked="f">' +
  '<v:stroke joinstyle="miter"/>' +
  '<v:formulas>' +
  '<v:f eqn="if lineDrawn pixelLineWidth 0"/>' +
  '<v:f eqn="sum @0 1 0"/>' +
  '<v:f eqn="sum 0 0 @1"/>' +
  '<v:f eqn="prod @2 1 2"/>' +
  '<v:f eqn="prod @3 21600 pixelWidth"/>' +
  '<v:f eqn="prod @3 21600 pixelHeight"/>' +
  '<v:f eqn="sum @0 0 1"/>' +
  '<v:f eqn="prod @6 1 2"/>' +
  '<v:f eqn="prod @7 21600 pixelWidth"/>' +
  '<v:f eqn="sum @8 21600 0"/>' +
  '<v:f eqn="prod @7 21600 pixelHeight"/>' +
  '<v:f eqn="sum @10 21600 0"/>' +
  '</v:formulas>' +
  '<v:path o:extrusionok="f" gradientshapeok="t" o:connecttype="rect"/>' +
  '<o:lock v:ext="edit" aspectratio="t"/>' +
  '</v:shapetype>';

function buildMathTypeWordRunComponent(
  rawLatex: string,
  collector: MathTypeCollector,
  options?: {
    displayMode?: boolean;
    baseStyle?: { bold?: boolean; italics?: boolean; size?: number; color?: string };
  }
): ParagraphChild | null {
  const cleaned = normalizeLatexForMathType(rawLatex);
  if (!cleaned) return null;

  try {
    const fontSizeHalfPts = options?.baseStyle?.size ?? BODY_FONT_SIZE_HALF_PTS;
    const fontSizePt = Math.max(8, Math.min(20, fontSizeHalfPts / 2));
    const displayMode = Boolean(options?.displayMode);

    const wmf = renderLatexToWmfEquation(rawLatex, { displayMode, fontSizePt });
    const oleBuffer = buildMathTypeOleObjectBin(rawLatex, { displayMode });

    const seq = collector.nextSeq();
    const imgRelPlaceholder = `__MT_IMG_RID_${seq}__`;
    const oleRelPlaceholder = `__MT_OLE_RID_${seq}__`;
    const wmfName = `mt_eq_${seq}.wmf`;
    const binName = `oleObject_mt_${seq}.bin`;
    const shapeId = `_x0000_i${1024 + seq}`;
    const objectId = `_${1804000000 + seq}`;

    collector.push({
      seq,
      imgRelPlaceholder,
      oleRelPlaceholder,
      wmfName,
      binName,
      wmfBuffer: wmf.wmfBuffer,
      oleBuffer,
    });

    const boldXml = options?.baseStyle?.bold ? '<w:b/><w:bCs/>' : '';
    const italicXml = options?.baseStyle?.italics ? '<w:i/><w:iCs/>' : '';
    const posXml =
      !displayMode && wmf.baselinePosHalfPts !== 0
        ? `<w:position w:val="${wmf.baselinePosHalfPts}"/>`
        : '';
    const colorVal = options?.baseStyle?.color
      ? options.baseStyle.color.replace(/^#/, '')
      : '';
    const colorXml = colorVal ? `<w:color w:val="${colorVal}"/>` : '';
    const shapetypeXml = seq === 1 ? SHAPETYPE_T75_XML : '';

    const runXml =
      `<w:r>` +
      `<w:rPr>` +
      `<w:rFonts w:ascii="${DEFAULT_FONT}" w:hAnsi="${DEFAULT_FONT}" w:cs="${DEFAULT_FONT}"/>` +
      `${boldXml}${italicXml}${colorXml}${posXml}` +
      `<w:sz w:val="${fontSizeHalfPts}"/><w:szCs w:val="${fontSizeHalfPts}"/>` +
      `</w:rPr>` +
      `<w:object w:dxaOrig="${wmf.dxaOrig}" w:dyaOrig="${wmf.dyaOrig}">` +
      `${shapetypeXml}` +
      `<v:shape id="${shapeId}" type="#_x0000_t75" style="width:${wmf.widthPt}pt;height:${wmf.heightPt}pt" o:ole="">` +
      `<v:imagedata r:id="${imgRelPlaceholder}" o:title=""/>` +
      `</v:shape>` +
      `<o:OLEObject Type="Embed" ProgID="Equation.DSMT4" ShapeID="${shapeId}" DrawAspect="Content" ObjectID="${objectId}" r:id="${oleRelPlaceholder}"/>` +
      `</w:object>` +
      `</w:r>`;

    const comp = ImportedXmlComponent.fromXmlString(runXml);
    if (comp) {
      return comp as unknown as ParagraphChild;
    }
  } catch (err) {
    console.warn('Fallback OMML for failed MathType object:', rawLatex, err);
  }

  return convertLatexToWordMathComponent(rawLatex, {
    displayMode: Boolean(options?.displayMode),
  });
}

function buildProseRuns(
  text: string,
  imageCache: Map<string, LoadedDocxImage | null>,
  baseStyle?: { bold?: boolean; italics?: boolean; size?: number; color?: string }
): ParagraphChild[] {
  const unescaped = text.replace(/\\\$/g, '$');
  const segmentParts = unescaped.split(
    /(<img\b[^>]*\/?>|<u>[\s\S]*?<\/u>|\*\*[^*\n]+\*\*|\*[^*\n]+\*)/gi
  );
  const runs: ParagraphChild[] = [];

  for (const part of segmentParts) {
    if (!part) continue;

    if (/^<img\b/i.test(part)) {
      const srcMatch = part.match(/\bsrc\s*=\s*(?:"([^"]+)"|'([^']+)')/i);
      const rawSrc = (srcMatch ? srcMatch[1] || srcMatch[2] || '' : '').trim();
      const loaded = rawSrc ? imageCache.get(rawSrc) : null;
      if (loaded) {
        runs.push(buildImageRun(loaded, 150));
      }
      continue;
    }

    if (/^<u>[\s\S]*<\/u>$/i.test(part)) {
      runs.push(
        makeTextRun(part.slice(3, -4), {
          ...baseStyle,
          underline: true,
        })
      );
      continue;
    }

    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      runs.push(
        makeTextRun(part.slice(2, -2), {
          ...baseStyle,
          bold: true,
        })
      );
      continue;
    }

    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
      runs.push(
        makeTextRun(part.slice(1, -1), {
          ...baseStyle,
          italics: true,
        })
      );
      continue;
    }

    runs.push(makeTextRun(part, baseStyle));
  }

  return runs;
}

/**
 * Chuyển chuỗi có xen lẫn văn bản + LaTeX (`$...$`, `$$...$$`) sang các `Paragraph` Word
 * với công thức Equation OMML hoặc đối tượng OLE MathType (`Equation.DSMT4`) thật.
 */
function buildRichParagraphs(
  rawText: string,
  imageCache: Map<string, LoadedDocxImage | null>,
  options?: {
    prefixRuns?: ParagraphChild[];
    stripImages?: boolean;
    indentLeftMm?: number;
    alignment?: (typeof AlignmentType)[keyof typeof AlignmentType];
    baseStyle?: { bold?: boolean; italics?: boolean; size?: number; color?: string };
    before?: number;
    after?: number;
    mathFormat?: DocxMathFormat;
    mathTypeCollector?: MathTypeCollector;
  }
): Paragraph[] {
  const mathFormat: DocxMathFormat = options?.mathFormat === 'mathtype' ? 'mathtype' : 'omml';
  const normalized = normalizeQuestionContent(rawText, {
    stripAllImages: options?.stripImages ?? false,
  });

  if (!normalized && (!options?.prefixRuns || options.prefixRuns.length === 0)) {
    return [];
  }

  const lines = normalized ? normalized.split('\n') : [''];
  const paragraphs: Paragraph[] = [];
  let pendingPrefix = options?.prefixRuns ? [...options.prefixRuns] : [];

  for (let lIdx = 0; lIdx < lines.length; lIdx += 1) {
    const line = lines[lIdx];
    const tokens = tokenizeMathText(line);
    let inlineChildren: ParagraphChild[] = [...pendingPrefix];
    pendingPrefix = [];

    const flushInlineParagraph = (isFirstInLine: boolean) => {
      if (inlineChildren.length === 0) return;
      paragraphs.push(
        new Paragraph({
          ...defaultParagraphProps({
            alignment: options?.alignment,
            indentLeftMm: options?.indentLeftMm,
            before: paragraphs.length === 0 ? options?.before ?? 40 : isFirstInLine ? 30 : 20,
            after: options?.after ?? 50,
          }),
          children: inlineChildren,
        })
      );
      inlineChildren = [];
    };

    if (tokens.length === 0 && inlineChildren.length > 0) {
      flushInlineParagraph(true);
      continue;
    }

    for (const token of tokens) {
      if (token.type === 'text') {
        inlineChildren.push(
          ...buildProseRuns(token.content, imageCache, options?.baseStyle)
        );
      } else if (token.type === 'inline-math') {
        if (mathFormat === 'mathtype' && options?.mathTypeCollector) {
          const mtRun = buildMathTypeWordRunComponent(token.content, options.mathTypeCollector, {
            displayMode: false,
            baseStyle: options?.baseStyle,
          });
          if (mtRun) {
            inlineChildren.push(mtRun);
          }
        } else {
          inlineChildren.push(
            convertLatexToWordMathComponent(token.content, { displayMode: false })
          );
        }
      } else {
        // Display math ($$...$$ hoặc \[...\]) -> tách dòng riêng căn giữa
        flushInlineParagraph(true);
        const displayChild =
          mathFormat === 'mathtype' && options?.mathTypeCollector
            ? buildMathTypeWordRunComponent(token.content, options.mathTypeCollector, {
                displayMode: true,
                baseStyle: options?.baseStyle,
              })
            : convertLatexToWordMathComponent(token.content, { displayMode: true });
        if (displayChild) {
          paragraphs.push(
            new Paragraph({
              ...defaultParagraphProps({
                alignment: AlignmentType.CENTER,
                before: 60,
                after: 60,
              }),
              children: [displayChild],
            })
          );
        }
      }
    }

    if (inlineChildren.length > 0) {
      flushInlineParagraph(true);
    }
  }

  return paragraphs;
}

function isVariationOrSignTable(table: ParsedTableModel): boolean {
  if (table.rows.length < 2 || table.rows.length > 4) return false;
  const col0Cells = table.rows.map((r) => (r.cells[0]?.content || '').replace(/[\s$]/g, '').toLowerCase());
  const firstIsX = col0Cells[0] === 'x' || col0Cells[0].startsWith('x');
  const secondLooksDerivative =
    col0Cells[1].includes("'") ||
    col0Cells[1].includes('dau') ||
    col0Cells[1].includes('delta');

  const fullText = table.rows
    .flatMap((r) => r.cells.map((c) => c.content))
    .join(' ');
  const hasVariationSymbols = /\\nearrow|\\searrow|\\infty|\|\||↗|↘/.test(fullText);

  return (firstIsX && secondLooksDerivative) || (firstIsX && hasVariationSymbols);
}

function computeTableGridColCount(table: ParsedTableModel): number {
  let maxCols = 1;
  for (const row of table.rows) {
    const spanSum = row.cells.reduce((sum, cell) => sum + Math.max(1, cell.colSpan || 1), 0);
    if (spanSum > maxCols) maxCols = spanSum;
  }
  return maxCols;
}

function normalizeDocxHexColor(raw?: string): string | undefined {
  if (!raw) return undefined;
  const cleaned = raw.trim().replace(/^#/, '');
  return /^[0-9A-Fa-f]{6}$/.test(cleaned) ? cleaned.toUpperCase() : undefined;
}

function buildWordTableFromModel(
  table: ParsedTableModel,
  imageCache: Map<string, LoadedDocxImage | null>,
  mathFormat: DocxMathFormat = 'omml',
  mathTypeCollector?: MathTypeCollector
): Table {
  const totalCols = computeTableGridColCount(table);
  const isVariation = isVariationOrSignTable(table);

  const thinBorder = {
    style: BorderStyle.SINGLE,
    size: 4,
    color: '334155',
  } as const;
  const noBorder = {
    style: BorderStyle.NONE,
    size: 0,
    color: 'auto',
  } as const;

  // Bảng biến thiên: cột tiêu đề hẹp hơn (~18%), các cột dữ liệu chia đều 82% còn lại
  const columnWidths: number[] = [];
  if (isVariation && totalCols > 1) {
    const labelColW = Math.round(USABLE_WIDTH_TWIPS * 0.16);
    const dataColW = Math.floor((USABLE_WIDTH_TWIPS - labelColW) / (totalCols - 1));
    for (let c = 0; c < totalCols; c += 1) {
      columnWidths.push(c === 0 ? labelColW : dataColW);
    }
  } else {
    const colW = Math.floor(USABLE_WIDTH_TWIPS / totalCols);
    for (let c = 0; c < totalCols; c += 1) {
      columnWidths.push(colW);
    }
  }

  const wordRows = table.rows.map((row, rowIdx) => {
    const isLastRow = rowIdx === table.rows.length - 1;
    let logicalColIdx = 0;

    const cells = row.cells.map((cell) => {
      const span = Math.max(1, cell.colSpan || 1);
      let cellWidthTwips = 0;
      for (let k = 0; k < span; k += 1) {
        cellWidthTwips += columnWidths[logicalColIdx + k] ?? Math.floor(USABLE_WIDTH_TWIPS / totalCols);
      }
      const startColIdx = logicalColIdx;
      logicalColIdx += span;
      const cellBgHex = normalizeDocxHexColor(cell.bgColor);
      const cellTextHex = normalizeDocxHexColor(cell.textColor);

      const cellParagraphs = buildRichParagraphs(cell.content || ' ', imageCache, {
        stripImages: false,
        alignment: cell.isHeader || isVariation ? AlignmentType.CENTER : AlignmentType.START,
        baseStyle: {
          bold: cell.isHeader && !isVariation,
          size: 21, // 10.5pt gọn gàng trong ô bảng
          ...(cellTextHex ? { color: cellTextHex } : {}),
        },
        before: 12,
        after: 12,
        mathFormat,
        mathTypeCollector,
      });

      const cellBorders = isVariation
        ? {
            top: rowIdx === 0 ? thinBorder : thinBorder,
            bottom: isLastRow ? thinBorder : thinBorder,
            left: noBorder,
            right: startColIdx === 0 ? thinBorder : noBorder,
          }
        : {
            top: thinBorder,
            bottom: thinBorder,
            left: thinBorder,
            right: thinBorder,
          };

      return new TableCell({
        width: { size: cellWidthTwips, type: WidthType.DXA },
        columnSpan: span > 1 ? span : undefined,
        rowSpan: cell.rowSpan > 1 ? cell.rowSpan : undefined,
        verticalAlign: VerticalAlign.CENTER,
        margins: {
          top: 35,
          bottom: 35,
          left: 65,
          right: 65,
        },
        borders: cellBorders,
        ...(cellBgHex
          ? { shading: { fill: cellBgHex } }
          : cell.isHeader && !isVariation
          ? { shading: { fill: 'F1F5F9' } }
          : {}),
        children:
          cellParagraphs.length > 0
            ? cellParagraphs
            : [
                new Paragraph({
                  ...defaultParagraphProps({ before: 20, after: 20 }),
                  children: [makeTextRun('')],
                }),
              ],
      });
    });

    return new TableRow({
      cantSplit: true,
      tableHeader: !isVariation && row.inHeader,
      children: cells,
    });
  });

  return new Table({
    width: { size: USABLE_WIDTH_TWIPS, type: WidthType.DXA },
    columnWidths,
    layout: TableLayoutType.FIXED,
    borders: {
      top: thinBorder,
      bottom: thinBorder,
      left: isVariation ? noBorder : thinBorder,
      right: isVariation ? noBorder : thinBorder,
      insideHorizontal: thinBorder,
      insideVertical: isVariation ? noBorder : thinBorder,
    },
    rows: wordRows,
  });
}

const FIGURE_LEAD_IN_LINE_RE =
  /(?:như\s+sau|hình(?:\s*vẽ)?\s*(?:bên|dưới|sau)|biểu\s*đồ\s*(?:bên|dưới\s*đây|sau)|sơ\s*đồ\s*(?:bên|dưới\s*đây|sau)|đồ\s*thị\s*(?:bên|dưới\s*đây|sau)|bảng\s*biến\s*thiên(?:\s*sau)?)\s*[:.]\s*$/i;

function buildQuestionContentElements(
  questionNumber: number,
  rawPrompt: string,
  figureUrl: string | undefined,
  figureSvg: string | undefined,
  imageCache: Map<string, LoadedDocxImage | null>,
  figureMeta?: {
    variation_table?: unknown;
    function_graph?: unknown;
    figure_bbox?: number[];
  },
  mathFormat: DocxMathFormat = 'omml',
  mathTypeCollector?: MathTypeCollector
): Array<Paragraph | Table> {
  const cleanedPrompt = stripLeadingQuestionLabel(rawPrompt || '');
  const hasVisualFigure = Boolean((figureUrl || '').trim() || (figureSvg || '').trim());
  const rawBlocks = splitContentIntoBlocks(cleanedPrompt);
  const blocks = hasVisualFigure
    ? rawBlocks.filter((b) => !(b.type === 'table' && isVariationTableModel(b.table)))
    : rawBlocks;
  const elements: Array<Paragraph | Table> = [];
  const labelRun = makeTextRun(`Câu ${questionNumber}: `, { bold: true });

  const trimmedUrl = (figureUrl || '').trim();
  const trimmedSvg = (figureSvg || '').trim();
  const showUrl =
    Boolean(trimmedUrl) &&
    (Boolean(trimmedSvg) ||
      !hasQuestionTable(rawPrompt) ||
      mentionsStandaloneVisualFigure(rawPrompt));

  const imgKey = showUrl ? trimmedUrl : trimmedSvg;
  const loadedFigure = imgKey ? imageCache.get(imgKey) : null;
  const hasSvgSemantics = Boolean(
    trimmedSvg || figureMeta?.variation_table || figureMeta?.function_graph
  );
  const figureDisplayKind: DocxFigureDisplayKind = hasSvgSemantics
    ? classifySvgFigureKind({
        figureSvg: trimmedSvg,
        variationTable: figureMeta?.variation_table,
        functionGraph: figureMeta?.function_graph,
      })
    : 'raster';

  const makeFigureParagraph = () =>
    loadedFigure
      ? new Paragraph({
          ...defaultParagraphProps({
            alignment: AlignmentType.CENTER,
            before: 70,
            after: 80,
          }),
          children: [
            buildImageRun(loadedFigure, undefined, figureDisplayKind, figureMeta?.figure_bbox),
          ],
        })
      : null;

  let figureInserted = false;

  if (blocks.length === 0) {
    elements.push(
      new Paragraph({
        ...defaultParagraphProps({ before: 80, after: 40 }),
        children: [labelRun],
      })
    );
  } else {
    let labelPlaced = false;
    for (let bIdx = 0; bIdx < blocks.length; bIdx += 1) {
      const block = blocks[bIdx];
      if (block.type === 'prose') {
        const lines = block.content
          .split('\n')
          .map((l) => l.trimEnd())
          .filter(Boolean);
        const leadLineIdx =
          !figureInserted && loadedFigure
            ? lines.findIndex(
                (ln, idx) =>
                  FIGURE_LEAD_IN_LINE_RE.test(ln) &&
                  (idx < lines.length - 1 || bIdx < blocks.length - 1)
              )
            : -1;

        if (leadLineIdx >= 0) {
          const preText = lines.slice(0, leadLineIdx + 1).join('\n');
          const postText = lines.slice(leadLineIdx + 1).join('\n');
          elements.push(
            ...buildRichParagraphs(preText, imageCache, {
              prefixRuns: !labelPlaced ? [labelRun] : undefined,
              stripImages: true,
              before: !labelPlaced ? 90 : 40,
              after: 40,
              mathFormat,
              mathTypeCollector,
            })
          );
          labelPlaced = true;
          const figPara = makeFigureParagraph();
          if (figPara) {
            elements.push(figPara);
            figureInserted = true;
          }
          if (postText.trim()) {
            elements.push(
              ...buildRichParagraphs(postText, imageCache, {
                stripImages: true,
                before: 35,
                after: 40,
                mathFormat,
                mathTypeCollector,
              })
            );
          }
        } else {
          const proseParagraphs = buildRichParagraphs(block.content, imageCache, {
            prefixRuns: !labelPlaced ? [labelRun] : undefined,
            stripImages: true,
            before: !labelPlaced ? 90 : 40,
            after: 40,
            mathFormat,
            mathTypeCollector,
          });
          elements.push(...proseParagraphs);
          labelPlaced = true;
        }
      } else {
        if (!labelPlaced) {
          elements.push(
            new Paragraph({
              ...defaultParagraphProps({ before: 90, after: 30, keepNext: true }),
              children: [labelRun],
            })
          );
          labelPlaced = true;
        }
        elements.push(
          buildWordTableFromModel(block.table, imageCache, mathFormat, mathTypeCollector)
        );
      }
    }
  }

  // Nếu chưa chèn giữa đoạn dẫn và các ý bên dưới, đặt ngay dưới câu hỏi căn giữa đúng tỷ lệ
  if (!figureInserted) {
    const figPara = makeFigureParagraph();
    if (figPara) {
      elements.push(figPara);
    }
  }

  return elements;
}

function buildSharedPassageBoxElements(
  passageTitle: string | undefined,
  passageText: string | undefined,
  firstQuestionNum: number,
  lastQuestionNum: number,
  imageCache: Map<string, LoadedDocxImage | null>,
  mathFormat: DocxMathFormat = 'omml',
  mathTypeCollector?: MathTypeCollector
): Array<Paragraph | Table> {
  if (!passageText || !passageText.trim()) return [];
  const headerText =
    (passageTitle || '').trim() ||
    (firstQuestionNum < lastQuestionNum
      ? `Ngữ liệu đọc hiểu (dùng cho Câu ${firstQuestionNum} đến Câu ${lastQuestionNum}):`
      : `Ngữ liệu đọc hiểu (Câu ${firstQuestionNum}):`);

  const innerParagraphs: Paragraph[] = [
    new Paragraph({
      ...defaultParagraphProps({ before: 30, after: 40, keepNext: true }),
      children: [makeTextRun(headerText, { bold: true, italics: true, color: '1E3A8A' })],
    }),
    ...buildRichParagraphs(passageText, imageCache, {
      stripImages: false,
      before: 25,
      after: 35,
      mathFormat,
      mathTypeCollector,
    }),
  ];

  const boxBorder = {
    style: BorderStyle.SINGLE,
    size: 6,
    color: 'CBD5E1',
  } as const;

  const boxTable = new Table({
    width: { size: USABLE_WIDTH_TWIPS, type: WidthType.DXA },
    columnWidths: [USABLE_WIDTH_TWIPS],
    layout: TableLayoutType.FIXED,
    rows: [
      new TableRow({
        children: [
          new TableCell({
            width: { size: USABLE_WIDTH_TWIPS, type: WidthType.DXA },
            shading: { fill: 'F8FAFC' },
            borders: {
              top: boxBorder,
              bottom: boxBorder,
              right: boxBorder,
              left: { style: BorderStyle.SINGLE, size: 18, color: '2563EB' },
            },
            margins: { top: 80, bottom: 80, left: 140, right: 120 },
            children: innerParagraphs,
          }),
        ],
      }),
    ],
  });

  return [
    boxTable,
    new Paragraph({
      ...defaultParagraphProps({ before: 10, after: 40 }),
      children: [makeTextRun('')],
    }),
  ];
}

function buildMultipleChoiceOptionsElements(
  options: Array<{ label: string; text: string }>,
  imageCache: Map<string, LoadedDocxImage | null>,
  mathFormat: DocxMathFormat = 'omml',
  mathTypeCollector?: MathTypeCollector
): Array<Paragraph | Table> {
  if (!options || options.length === 0) return [];
  const cols = getOptionColumnCount(options);

  if (cols === 1) {
    const out: Paragraph[] = [];
    for (const opt of options) {
      const cleanOpt = stripLeadingOptionLabel(opt.text || '', opt.label);
      const optParagraphs = buildRichParagraphs(cleanOpt, imageCache, {
        prefixRuns: [makeTextRun(`${opt.label}. `, { bold: true })],
        stripImages: false,
        indentLeftMm: 6,
        before: 20,
        after: 30,
        mathFormat,
        mathTypeCollector,
      });
      out.push(...optParagraphs);
    }
    return out;
  }

  const noBorder = {
    style: BorderStyle.NONE,
    size: 0,
    color: 'auto',
  } as const;
  const noCellBorders = {
    top: noBorder,
    bottom: noBorder,
    left: noBorder,
    right: noBorder,
  };

  const colWidth = Math.floor(USABLE_WIDTH_TWIPS / cols);
  const columnWidths = Array.from({ length: cols }, () => colWidth);
  const rowCount = Math.ceil(options.length / cols);
  const rows: TableRow[] = [];

  for (let r = 0; r < rowCount; r += 1) {
    const rowCells: TableCell[] = [];
    for (let c = 0; c < cols; c += 1) {
      const opt = options[r * cols + c];
      const cellParagraphs = opt
        ? buildRichParagraphs(stripLeadingOptionLabel(opt.text || '', opt.label), imageCache, {
            prefixRuns: [makeTextRun(`${opt.label}. `, { bold: true })],
            stripImages: false,
            before: 15,
            after: 25,
            mathFormat,
            mathTypeCollector,
          })
        : [
            new Paragraph({
              ...defaultParagraphProps({ before: 15, after: 25 }),
              children: [makeTextRun('')],
            }),
          ];

      rowCells.push(
        new TableCell({
          width: { size: colWidth, type: WidthType.DXA },
          borders: noCellBorders,
          verticalAlign: VerticalAlign.TOP,
          margins: { top: 20, bottom: 20, left: 40, right: 60 },
          children:
            cellParagraphs.length > 0
              ? cellParagraphs
              : [
                  new Paragraph({
                    ...defaultParagraphProps({ before: 15, after: 25 }),
                    children: [makeTextRun('')],
                  }),
                ],
        })
      );
    }
    rows.push(new TableRow({ cantSplit: true, children: rowCells }));
  }

  return [
    new Table({
      width: { size: USABLE_WIDTH_TWIPS, type: WidthType.DXA },
      columnWidths,
      layout: TableLayoutType.FIXED,
      borders: {
        top: noBorder,
        bottom: noBorder,
        left: noBorder,
        right: noBorder,
        insideHorizontal: noBorder,
        insideVertical: noBorder,
      },
      rows,
    }),
  ];
}

function buildAnswerSummaryTable(
  headers: string[],
  rowsData: string[][]
): Table {
  const thinBorder = {
    style: BorderStyle.SINGLE,
    size: 4,
    color: '334155',
  } as const;
  const colCount = headers.length;
  let columnWidths: number[];
  if (colCount > 5) {
    const firstColW = Math.min(convertMillimetersToTwip(22), Math.floor(USABLE_WIDTH_TWIPS * 0.2));
    const restColW = Math.floor((USABLE_WIDTH_TWIPS - firstColW) / (colCount - 1));
    columnWidths = [firstColW, ...Array.from({ length: colCount - 1 }, () => restColW)];
  } else {
    const colW = Math.floor(USABLE_WIDTH_TWIPS / colCount);
    columnWidths = Array.from({ length: colCount }, () => colW);
  }

  const headerRow = new TableRow({
    tableHeader: true,
    cantSplit: true,
    children: headers.map(
      (h, colIdx) =>
        new TableCell({
          width: { size: columnWidths[colIdx], type: WidthType.DXA },
          shading: { fill: 'EFF6FF' },
          verticalAlign: VerticalAlign.CENTER,
          margins: { top: 50, bottom: 50, left: 60, right: 60 },
          borders: { top: thinBorder, bottom: thinBorder, left: thinBorder, right: thinBorder },
          children: [
            new Paragraph({
              ...defaultParagraphProps({ alignment: AlignmentType.CENTER, before: 15, after: 15 }),
              children: [makeTextRun(h, { bold: true, size: 22 })],
            }),
          ],
        })
    ),
  });

  const bodyRows = rowsData.map(
    (row) =>
      new TableRow({
        cantSplit: true,
        children: row.map(
          (val, colIdx) =>
            new TableCell({
              width: { size: columnWidths[colIdx] ?? columnWidths[0], type: WidthType.DXA },
              verticalAlign: VerticalAlign.CENTER,
              margins: { top: 45, bottom: 45, left: 60, right: 60 },
              borders: { top: thinBorder, bottom: thinBorder, left: thinBorder, right: thinBorder },
              children: [
                new Paragraph({
                  ...defaultParagraphProps({ alignment: AlignmentType.CENTER, before: 15, after: 15 }),
                  children: [makeTextRun(val, { size: 22 })],
                }),
              ],
            })
        ),
      })
  );

  return new Table({
    width: { size: USABLE_WIDTH_TWIPS, type: WidthType.DXA },
    columnWidths,
    layout: TableLayoutType.FIXED,
    borders: {
      top: thinBorder,
      bottom: thinBorder,
      left: thinBorder,
      right: thinBorder,
      insideHorizontal: thinBorder,
      insideVertical: thinBorder,
    },
    rows: [headerRow, ...bodyRows],
  });
}

function buildSectionHeading(text: string): Paragraph {
  return new Paragraph({
    ...defaultParagraphProps({ before: 160, after: 80, keepNext: true }),
    children: [makeTextRun(text, { bold: true, size: 24 })],
  });
}

function buildAnswersAndSolutionsChildren(
  exam: ParsedExamData,
  imageCache: Map<string, LoadedDocxImage | null>,
  startOnNewPage: boolean,
  multiExamHeadingSuffix?: string,
  mathFormat: DocxMathFormat = 'omml',
  mathTypeCollector?: MathTypeCollector
): Array<Paragraph | Table> {
  const children: Array<Paragraph | Table> = [];

  children.push(
    new Paragraph({
      ...defaultParagraphProps({
        alignment: AlignmentType.CENTER,
        before: startOnNewPage ? 0 : 80,
        after: 120,
        pageBreakBefore: startOnNewPage,
        keepNext: true,
      }),
      children: [
        makeTextRun(
          multiExamHeadingSuffix
            ? `BẢNG ĐÁP ÁN VÀ HƯỚNG DẪN GIẢI CHI TIẾT — ${multiExamHeadingSuffix}`
            : 'BẢNG ĐÁP ÁN VÀ HƯỚNG DẪN GIẢI CHI TIẾT',
          {
            bold: true,
            size: 28,
          }
        ),
      ],
    })
  );

  // I. Bảng đáp án nhanh Phần I
  if (exam.multiple_choice.length > 0) {
    children.push(buildSectionHeading('1. Bảng đáp án Phần I (Trắc nghiệm nhiều lựa chọn)'));
    const chunkSize = Math.min(10, Math.max(4, exam.multiple_choice.length));
    for (let i = 0; i < exam.multiple_choice.length; i += chunkSize) {
      const slice = exam.multiple_choice.slice(i, i + chunkSize);
      const headers = ['Câu', ...slice.map((q, idx) => String(q.question_number || i + idx + 1))];
      const row = ['Đáp án', ...slice.map((q) => q.correct_answer || '')];
      children.push(buildAnswerSummaryTable(headers, [row]));
      children.push(
        new Paragraph({
          ...defaultParagraphProps({ before: 0, after: 40 }),
          children: [makeTextRun('')],
        })
      );
    }
  }

  // II. Bảng đáp án Phần II
  if (exam.true_false.length > 0) {
    children.push(buildSectionHeading('2. Bảng đáp án Phần II (Trắc nghiệm Đúng/Sai)'));
    const rows = exam.true_false.map((q, idx) => {
      const num = q.question_number || idx + 1;
      const byLabel = new Map((q.statements || []).map((st) => [st.label, st.is_true ? 'Đúng' : 'Sai']));
      return [
        `Câu ${num}`,
        byLabel.get('a') ?? '',
        byLabel.get('b') ?? '',
        byLabel.get('c') ?? '',
        byLabel.get('d') ?? '',
      ];
    });
    children.push(buildAnswerSummaryTable(['Câu', 'Ý a', 'Ý b', 'Ý c', 'Ý d'], rows));
  }

  // III. Bảng đáp án Phần III
  if (exam.short_answer.length > 0) {
    children.push(buildSectionHeading('3. Bảng đáp án Phần III (Trả lời ngắn)'));
    const rows = exam.short_answer.map((q, idx) => [
      `Câu ${q.question_number || idx + 1}`,
      String(q.correct_answer ?? ''),
      q.accepted_variants?.length ? q.accepted_variants.join(' ; ') : '—',
    ]);
    children.push(buildAnswerSummaryTable(['Câu', 'Đáp án chuẩn', 'Biến thể chấp nhận'], rows));
  }

  // IV. Hướng dẫn giải chi tiết
  children.push(buildSectionHeading('4. Hướng dẫn giải chi tiết'));

  if (exam.multiple_choice.length > 0) {
    children.push(
      new Paragraph({
        ...defaultParagraphProps({ before: 80, after: 40, keepNext: true }),
        children: [
          makeTextRun(
            exam.part_headings?.multiple_choice || 'Phần I. Trắc nghiệm nhiều lựa chọn',
            { bold: true }
          ),
        ],
      })
    );
    exam.multiple_choice.forEach((q, idx) => {
      const num = q.question_number || idx + 1;
      const exp = (q.explanation || '').trim();
      const hasKnownAnswer =
        Boolean(q.correct_answer) && (!exam.pure_convert || q.answer_source === 'file');
      const headerRun = makeTextRun(
        hasKnownAnswer ? `Câu ${num} (Chọn ${q.correct_answer}): ` : `Câu ${num}: `,
        { bold: true }
      );
      if (exp) {
        children.push(
          ...buildRichParagraphs(exp, imageCache, {
            prefixRuns: [headerRun],
            before: 40,
            after: 40,
            mathFormat,
            mathTypeCollector,
          })
        );
      } else if (hasKnownAnswer) {
        children.push(
          new Paragraph({
            ...defaultParagraphProps({ before: 40, after: 40 }),
            children: [headerRun, makeTextRun('Đáp án đúng là phương án '), makeTextRun(q.correct_answer, { bold: true }), makeTextRun('.')],
          })
        );
      } else {
        children.push(
          new Paragraph({
            ...defaultParagraphProps({ before: 40, after: 40 }),
            children: [headerRun, makeTextRun('(Chưa có đáp án trong tài liệu gốc)')],
          })
        );
      }
    });
  }

  if (exam.true_false.length > 0) {
    children.push(
      new Paragraph({
        ...defaultParagraphProps({ before: 100, after: 40, keepNext: true }),
        children: [
          makeTextRun(
            exam.part_headings?.true_false || 'Phần II. Trắc nghiệm Đúng / Sai',
            { bold: true }
          ),
        ],
      })
    );
    exam.true_false.forEach((q, idx) => {
      const num = q.question_number || idx + 1;
      const hasKnownAnswer = !exam.pure_convert || q.answer_source === 'file';
      const summary = hasKnownAnswer
        ? (q.statements || [])
            .map((st) => `${st.label}) ${st.is_true ? 'Đúng' : 'Sai'}`)
            .join(' ; ')
        : '';
      const headerRun = makeTextRun(summary ? `Câu ${num} (${summary}): ` : `Câu ${num}: `, {
        bold: true,
      });
      const exp = (q.explanation || '').trim();
      if (exp) {
        children.push(
          ...buildRichParagraphs(exp, imageCache, {
            prefixRuns: [headerRun],
            before: 40,
            after: 40,
            mathFormat,
            mathTypeCollector,
          })
        );
      } else {
        children.push(
          new Paragraph({
            ...defaultParagraphProps({ before: 40, after: 40 }),
            children: [headerRun],
          })
        );
      }
    });
  }

  if (exam.short_answer.length > 0) {
    children.push(
      new Paragraph({
        ...defaultParagraphProps({ before: 100, after: 40, keepNext: true }),
        children: [
          makeTextRun(
            exam.part_headings?.short_answer || 'Phần III. Trắc nghiệm trả lời ngắn',
            { bold: true }
          ),
        ],
      })
    );
    exam.short_answer.forEach((q, idx) => {
      const num = q.question_number || idx + 1;
      const ansStr = String(q.correct_answer ?? '').trim();
      const headerRun = makeTextRun(
        ansStr ? `Câu ${num} (Đáp số: ${ansStr}): ` : `Câu ${num}: `,
        { bold: true }
      );
      const exp = (q.explanation || '').trim();
      if (exp) {
        children.push(
          ...buildRichParagraphs(exp, imageCache, {
            prefixRuns: [headerRun],
            before: 40,
            after: 40,
            mathFormat,
            mathTypeCollector,
          })
        );
      } else {
        children.push(
          new Paragraph({
            ...defaultParagraphProps({ before: 40, after: 40 }),
            children: [headerRun],
          })
        );
      }
    });
  }

  if (exam.essay.length > 0) {
    const isPureEssay =
      exam.multiple_choice.length === 0 &&
      exam.true_false.length === 0 &&
      exam.short_answer.length === 0;
    children.push(
      new Paragraph({
        ...defaultParagraphProps({ before: 100, after: 40, keepNext: true }),
        children: [
          makeTextRun(
            exam.part_headings?.essay ||
              (isPureEssay
                ? 'HƯỚNG DẪN CHẤM & LỜI GIẢI CHI TIẾT'
                : 'Phần IV. Tự luận (Hướng dẫn giải & Thang điểm Rubric)'),
            { bold: true }
          ),
        ],
      })
    );
    exam.essay.forEach((q, idx) => {
      const num = q.question_number || idx + 1;
      const hideDefaultPureConvertPoint =
        Boolean(exam.pure_convert) && q.points === 1 && !q.rubric?.length;
      const headerRun = makeTextRun(
        hideDefaultPureConvertPoint || !q.points
          ? `Câu ${num}: `
          : `Câu ${num} (${q.points} điểm): `,
        { bold: true }
      );
      const sol = (q.solution || '').trim();
      if (sol) {
        children.push(
          ...buildRichParagraphs(sol, imageCache, {
            prefixRuns: [headerRun],
            before: 50,
            after: 40,
            mathFormat,
            mathTypeCollector,
          })
        );
      } else {
        children.push(
          new Paragraph({
            ...defaultParagraphProps({ before: 50, after: 40 }),
            children: [headerRun],
          })
        );
      }

      if (q.rubric && q.rubric.length > 0) {
        const rubricTable: ParsedTableModel = {
          rows: [
            {
              inHeader: true,
              cells: [
                { isHeader: true, colSpan: 1, rowSpan: 1, content: 'Bước chấm' },
                { isHeader: true, colSpan: 1, rowSpan: 1, content: 'Nội dung yêu cầu đạt được' },
                { isHeader: true, colSpan: 1, rowSpan: 1, content: 'Điểm' },
              ],
            },
            ...q.rubric.map((step, sIdx) => ({
              inHeader: false,
              cells: [
                { isHeader: false, colSpan: 1, rowSpan: 1, content: step.step || `Bước ${sIdx + 1}` },
                { isHeader: false, colSpan: 1, rowSpan: 1, content: step.description || '' },
                { isHeader: false, colSpan: 1, rowSpan: 1, content: `${step.points} đ` },
              ],
            })),
          ],
        };
        children.push(
          buildWordTableFromModel(rubricTable, imageCache, mathFormat, mathTypeCollector)
        );
      }
    });
  }

  return children;
}

/**
 * Xuất toàn bộ đề thi (`ParsedExamData`) ra file Word `.docx` chuẩn in ấn A4 (Times New Roman 12pt),
 * hỗ trợ cả Word Equation (OMML) lẫn đối tượng MathType (`Equation.DSMT4`) và nhúng hình + bảng số liệu.
 */
function buildSingleExamDocxChildren(
  exam: ParsedExamData,
  mode: DocxExportMode,
  imageCache: Map<string, LoadedDocxImage | null>,
  multiExamLabel?: string,
  mathFormat: DocxMathFormat = 'omml',
  mathTypeCollector?: MathTypeCollector
): Array<Paragraph | Table> {
  const totalQuestions =
    exam.multiple_choice.length +
    exam.true_false.length +
    exam.short_answer.length +
    exam.essay.length;
  const totalPoints =
    Math.round(
      (exam.multiple_choice.reduce((s, q) => s + (Number(q.points) || 0), 0) +
        exam.true_false.reduce((s, q) => s + (Number(q.points) || 0), 0) +
        exam.short_answer.reduce((s, q) => s + (Number(q.points) || 0), 0) +
        exam.essay.reduce((s, q) => s + (Number(q.points) || 0), 0)) *
        100
    ) / 100;

  const docChildren: Array<Paragraph | Table> = [];

  // Tiêu đề đề thi căn giữa, in đậm
  docChildren.push(
    new Paragraph({
      ...defaultParagraphProps({
        alignment: AlignmentType.CENTER,
        before: 0,
        after: 60,
        keepNext: true,
      }),
      children: [
        makeTextRun((exam.title || 'ĐỀ KIỂM TRA').toUpperCase(), {
          bold: true,
          size: 28, // 14pt cho tiêu đề chính
        }),
      ],
    })
  );

  if (exam.description && exam.description.trim()) {
    docChildren.push(
      new Paragraph({
        ...defaultParagraphProps({
          alignment: AlignmentType.CENTER,
          before: 0,
          after: 40,
          keepNext: true,
        }),
        children: [
          makeTextRun(exam.description.trim(), {
            italics: true,
            size: 24,
          }),
        ],
      })
    );
  }

  const isExtractedFromFile =
    exam.parse_mode === 'extract_with_answers' ||
    exam.parse_mode === 'extract_and_solve' ||
    Boolean(exam.pure_convert);
  const showScoreScale = !isExtractedFromFile || totalPoints === 10;

  docChildren.push(
    new Paragraph({
      ...defaultParagraphProps({
        alignment: AlignmentType.CENTER,
        before: 0,
        after: 120,
      }),
      children: [
        makeTextRun(
          showScoreScale
            ? `Tổng số câu: ${totalQuestions} câu  •  Thang điểm: ${totalPoints} điểm`
            : `Tổng số câu: ${totalQuestions} câu`,
          {
            italics: true,
            size: 22,
            color: '334155',
          }
        ),
      ],
    })
  );

  const resolvedSubject = normalizeExamSubject(
    exam.subject,
    `${exam.title || ''} ${exam.description || ''}`
  );

  if (mode !== 'answers_only') {
    // Khung thông tin thí sinh nhỏ gọn đầu đề thi
    docChildren.push(
      new Paragraph({
        ...defaultParagraphProps({ before: 20, after: 120 }),
        children: [
          makeTextRun('Họ và tên thí sinh: .....................................................................   Số báo danh: ........................'),
        ],
      })
    );

    // PHẦN I: TRẮC NGHIỆM NHIỀU LỰA CHỌN
    if (exam.multiple_choice.length > 0) {
      docChildren.push(
        buildSectionHeading(
          exam.part_headings?.multiple_choice ||
            getDocxSectionHeadingForSubject({
              subject: resolvedSubject,
              part: 'multiple_choice',
            })
        )
      );
      const indexedMc = exam.multiple_choice.map((q, idx) => ({
        q,
        num: q.question_number || idx + 1,
      }));
      const mcGroups = groupQuestionsBySharedPassage(indexedMc, (item) => item.q);
      for (const grp of mcGroups) {
        if (grp.passageText) {
          const firstNum = grp.items[0]?.num ?? 1;
          const lastNum = grp.items[grp.items.length - 1]?.num ?? firstNum;
          docChildren.push(
            ...buildSharedPassageBoxElements(
              grp.passageTitle,
              grp.passageText,
              firstNum,
              lastNum,
              imageCache,
              mathFormat,
              mathTypeCollector
            )
          );
        }
        for (const { q, num } of grp.items) {
          docChildren.push(
            ...buildQuestionContentElements(
              num,
              q.prompt,
              q.figure_url,
              q.figure_svg,
              imageCache,
              {
                variation_table: q.variation_table,
                function_graph: q.function_graph,
                figure_bbox: q.figure_bbox,
              },
              mathFormat,
              mathTypeCollector
            )
          );
          docChildren.push(
            ...buildMultipleChoiceOptionsElements(
              q.options || [],
              imageCache,
              mathFormat,
              mathTypeCollector
            )
          );
        }
      }
    }

    // PHẦN II: ĐÚNG / SAI
    if (exam.true_false.length > 0) {
      docChildren.push(
        buildSectionHeading(
          exam.part_headings?.true_false ||
            getDocxSectionHeadingForSubject({
              subject: resolvedSubject,
              part: 'true_false',
            })
        )
      );
      const indexedTf = exam.true_false.map((q, idx) => ({
        q,
        num: q.question_number || idx + 1,
      }));
      const tfGroups = groupQuestionsBySharedPassage(indexedTf, (item) => item.q);
      for (const grp of tfGroups) {
        if (grp.passageText) {
          const firstNum = grp.items[0]?.num ?? 1;
          const lastNum = grp.items[grp.items.length - 1]?.num ?? firstNum;
          docChildren.push(
            ...buildSharedPassageBoxElements(
              grp.passageTitle,
              grp.passageText,
              firstNum,
              lastNum,
              imageCache,
              mathFormat,
              mathTypeCollector
            )
          );
        }
        for (const { q, num } of grp.items) {
          docChildren.push(
            ...buildQuestionContentElements(
              num,
              q.prompt,
              q.figure_url,
              q.figure_svg,
              imageCache,
              {
                variation_table: q.variation_table,
                function_graph: q.function_graph,
                figure_bbox: q.figure_bbox,
              },
              mathFormat,
              mathTypeCollector
            )
          );
          (q.statements || []).forEach((st) => {
            const cleanStatement = stripLeadingOptionLabel(st.text || '', st.label);
            docChildren.push(
              ...buildRichParagraphs(cleanStatement, imageCache, {
                prefixRuns: [makeTextRun(`${st.label}) `, { bold: true })],
                stripImages: false,
                indentLeftMm: 6,
                before: 20,
                after: 30,
                mathFormat,
                mathTypeCollector,
              })
            );
          });
        }
      }
    }

    // PHẦN III: TRẢ LỜI NGẮN (Tuyệt đối không chèn dòng chờ điền Đáp số: ..........)
    if (exam.short_answer.length > 0) {
      docChildren.push(
        buildSectionHeading(
          exam.part_headings?.short_answer ||
            getDocxSectionHeadingForSubject({
              subject: resolvedSubject,
              part: 'short_answer',
            })
        )
      );
      const indexedSa = exam.short_answer.map((q, idx) => ({
        q,
        num: q.question_number || idx + 1,
      }));
      const saGroups = groupQuestionsBySharedPassage(indexedSa, (item) => item.q);
      for (const grp of saGroups) {
        if (grp.passageText) {
          const firstNum = grp.items[0]?.num ?? 1;
          const lastNum = grp.items[grp.items.length - 1]?.num ?? firstNum;
          docChildren.push(
            ...buildSharedPassageBoxElements(
              grp.passageTitle,
              grp.passageText,
              firstNum,
              lastNum,
              imageCache,
              mathFormat,
              mathTypeCollector
            )
          );
        }
        for (const { q, num } of grp.items) {
          docChildren.push(
            ...buildQuestionContentElements(
              num,
              q.prompt,
              q.figure_url,
              q.figure_svg,
              imageCache,
              {
                variation_table: q.variation_table,
                function_graph: q.function_graph,
                figure_bbox: q.figure_bbox,
              },
              mathFormat,
              mathTypeCollector
            )
          );
        }
      }
    }

    // PHẦN IV: TỰ LUẬN
    if (exam.essay.length > 0) {
      const isPureEssay =
        exam.multiple_choice.length === 0 &&
        exam.true_false.length === 0 &&
        exam.short_answer.length === 0;
      docChildren.push(
        buildSectionHeading(
          exam.part_headings?.essay ||
            getDocxSectionHeadingForSubject({
              subject: resolvedSubject,
              part: 'essay',
              isPureEssay,
            })
        )
      );
      const indexedEssay = exam.essay.map((q, idx) => ({
        q,
        num: q.question_number || idx + 1,
      }));
      const esGroups = groupQuestionsBySharedPassage(indexedEssay, (item) => item.q);
      for (const grp of esGroups) {
        if (grp.passageText) {
          const firstNum = grp.items[0]?.num ?? 1;
          const lastNum = grp.items[grp.items.length - 1]?.num ?? firstNum;
          docChildren.push(
            ...buildSharedPassageBoxElements(
              grp.passageTitle,
              grp.passageText,
              firstNum,
              lastNum,
              imageCache,
              mathFormat,
              mathTypeCollector
            )
          );
        }
        for (const { q, num } of grp.items) {
          const alreadyHasPointTag = /\(\s*[\d.,]+\s*điểm\s*\)/i.test(q.prompt || '');
          const hideDefaultPureConvertPoint =
            Boolean(exam.pure_convert) && q.points === 1 && !q.rubric?.length;
          const promptWithPoints = `${stripLeadingQuestionLabel(q.prompt || '')}${
            q.points && !alreadyHasPointTag && !hideDefaultPureConvertPoint
              ? ` *(${q.points} điểm)*`
              : ''
          }`;
          docChildren.push(
            ...buildQuestionContentElements(
              num,
              promptWithPoints,
              q.figure_url,
              q.figure_svg,
              imageCache,
              {
                variation_table: q.variation_table,
                function_graph: q.function_graph,
                figure_bbox: q.figure_bbox,
              },
              mathFormat,
              mathTypeCollector
            )
          );
        }
      }
    }
  }

  if (mode !== 'exam_only') {
    docChildren.push(
      ...buildAnswersAndSolutionsChildren(
        exam,
        imageCache,
        mode === 'full',
        multiExamLabel,
        mathFormat,
        mathTypeCollector
      )
    );
  }

  return docChildren;
}

async function injectMathTypePackagesIntoDocx(
  rawBuffer: Buffer,
  collector: MathTypeCollector
): Promise<Buffer> {
  if (collector.entries.length === 0) {
    return rawBuffer;
  }

  const zip = await JSZip.loadAsync(rawBuffer);
  let docXml = await zip.file('word/document.xml')?.async('string');
  if (!docXml) {
    return rawBuffer;
  }

  // Bảo đảm root <w:document> khai báo đủ namespace VML (v), Office (o) và Relationships (r)
  docXml = docXml.replace(/<w:document\b([^>]*)>/, (_match, attrs: string) => {
    let updatedAttrs = attrs;
    if (!/\bxmlns:v\s*=/.test(updatedAttrs)) {
      updatedAttrs += ' xmlns:v="urn:schemas-microsoft-com:vml"';
    }
    if (!/\bxmlns:o\s*=/.test(updatedAttrs)) {
      updatedAttrs += ' xmlns:o="urn:schemas-microsoft-com:office:office"';
    }
    if (!/\bxmlns:r\s*=/.test(updatedAttrs)) {
      updatedAttrs +=
        ' xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
    }
    return `<w:document${updatedAttrs}>`;
  });

  const relsPath = 'word/_rels/document.xml.rels';
  let relsXml =
    (await zip.file(relsPath)?.async('string')) ||
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"></Relationships>';

  let maxRId = 0;
  const rIdRe = /\bId\s*=\s*["']rId(\d+)["']/g;
  let rMatch: RegExpExecArray | null;
  while ((rMatch = rIdRe.exec(relsXml)) !== null) {
    const n = Number(rMatch[1]);
    if (Number.isFinite(n) && n > maxRId) {
      maxRId = n;
    }
  }

  const relMap = new Map<string, string>();
  const newRelXmlParts: string[] = [];

  for (const entry of collector.entries) {
    const imgRId = `rId${++maxRId}`;
    const oleRId = `rId${++maxRId}`;
    relMap.set(entry.imgRelPlaceholder, imgRId);
    relMap.set(entry.oleRelPlaceholder, oleRId);

    zip.file(`word/media/${entry.wmfName}`, entry.wmfBuffer);
    zip.file(`word/embeddings/${entry.binName}`, entry.oleBuffer);

    newRelXmlParts.push(
      `<Relationship Id="${imgRId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/${entry.wmfName}"/>`,
      `<Relationship Id="${oleRId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/oleObject" Target="embeddings/${entry.binName}"/>`
    );
  }

  docXml = docXml.replace(/__MT_(?:IMG|OLE)_RID_\d+__/g, (m) => relMap.get(m) ?? m);
  zip.file('word/document.xml', docXml);

  if (newRelXmlParts.length > 0) {
    relsXml = relsXml.includes('</Relationships>')
      ? relsXml.replace('</Relationships>', `${newRelXmlParts.join('')}</Relationships>`)
      : `${relsXml}${newRelXmlParts.join('')}`;
    zip.file(relsPath, relsXml);
  }

  const ctPath = '[Content_Types].xml';
  let ctXml = await zip.file(ctPath)?.async('string');
  if (ctXml) {
    const missingDefaults: string[] = [];
    if (!/<Default[^>]+Extension=["']wmf["']/i.test(ctXml)) {
      missingDefaults.push('<Default Extension="wmf" ContentType="image/x-wmf"/>');
    }
    if (!/<Default[^>]+Extension=["']bin["']/i.test(ctXml)) {
      missingDefaults.push(
        '<Default Extension="bin" ContentType="application/vnd.openxmlformats-officedocument.oleObject"/>'
      );
    }
    if (missingDefaults.length > 0 && ctXml.includes('</Types>')) {
      ctXml = ctXml.replace('</Types>', `${missingDefaults.join('')}</Types>`);
      zip.file(ctPath, ctXml);
    }
  }

  return zip.generateAsync({
    type: 'nodebuffer',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });
}

/**
 * Xuất file Word. Nếu tài liệu chứa nhiều đề (câu có `exam_label` khác nhau), mỗi đề được xuất độc lập
 * thành 1 file Word duy nhất với tiêu đề riêng, đánh số câu riêng theo từng phần và ngắt trang rõ ràng giữa các đề.
 */
export async function generateExamDocxBuffer(
  exam: ParsedExamData,
  mode: DocxExportMode = 'full',
  options?: ExamDocxExportOptions
): Promise<Buffer> {
  const mathFormat: DocxMathFormat = options?.mathFormat === 'mathtype' ? 'mathtype' : 'omml';
  const mathTypeCollector = mathFormat === 'mathtype' ? new MathTypeCollector() : undefined;
  const groups = splitExamByLabel(exam);
  const isMultiExam = groups.length >= 2;

  const imageSources = new Set<string>();
  groups.forEach((g) => collectQuestionImageSources(g, mode).forEach((s) => imageSources.add(s)));
  const imageCache = new Map<string, LoadedDocxImage | null>();
  await Promise.all(
    Array.from(imageSources).map(async (src) => {
      const loaded = await loadImageFromSource(src);
      imageCache.set(src, loaded);
    })
  );

  const docChildren: Array<Paragraph | Table> = [];
  groups.forEach((group, idx) => {
    if (idx > 0) {
      docChildren.push(new Paragraph({ children: [new PageBreak()] }));
    }
    const multiLabel = isMultiExam ? group.title || `ĐỀ SỐ ${idx + 1}` : undefined;
    docChildren.push(
      ...buildSingleExamDocxChildren(
        group,
        mode,
        imageCache,
        multiLabel,
        mathFormat,
        mathTypeCollector
      )
    );
  });

  const marginTwips = convertMillimetersToTwip(MARGIN_MM);

  const doc = new Document({
    creator: 'Tạo đề - Kiểm tra - Chấm tự luận',
    title: exam.title || 'Đề kiểm tra',
    description: exam.description || '',
    styles: {
      default: {
        document: {
          run: {
            font: DEFAULT_FONT,
            size: BODY_FONT_SIZE_HALF_PTS,
            color: '000000',
          },
          paragraph: {
            spacing: {
              line: LINE_SPACING_115,
              lineRule: LineRuleType.AUTO,
            },
          },
        },
      },
    },
    sections: [
      {
        properties: {
          page: {
            size: {
              width: convertMillimetersToTwip(A4_WIDTH_MM),
              height: convertMillimetersToTwip(A4_HEIGHT_MM),
            },
            margin: {
              top: marginTwips,
              bottom: marginTwips,
              left: marginTwips,
              right: marginTwips,
            },
          },
        },
        children: docChildren,
      },
    ],
  });

  const rawBuffer = await Packer.toBuffer(doc);
  if (mathTypeCollector && mathTypeCollector.entries.length > 0) {
    return injectMathTypePackagesIntoDocx(rawBuffer, mathTypeCollector);
  }
  return rawBuffer;
}
