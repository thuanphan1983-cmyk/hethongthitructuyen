import {
  AlignmentType,
  BorderStyle,
  Document,
  LineRuleType,
  Packer,
  PageOrientation,
  Paragraph,
  Table,
  TableCell,
  TableLayoutType,
  TableRow,
  TextRun,
  VerticalMergeType,
  WidthType,
  convertMillimetersToTwip,
} from 'docx';
import {
  SUBJECT_COMPETENCY_CODES,
  computeMatrix7991Totals,
  formatVnNumber,
  isMatrixVandungCaoActive,
  syncMatrix7991QuestionCodes,
  type Matrix7991Document,
  type MatrixCognitiveLevelKey,
} from './matrix7991';
import type { ExamSubject } from './subjects';

export type MatrixDocxPageOrientation = 'portrait' | 'landscape';

export interface GenerateMatrix7991DocxOptions {
  orientation?: MatrixDocxPageOrientation;
}

const FONT_NAME = 'Times New Roman';
const A4_SHORT_MM = 210;
const A4_LONG_MM = 297;
const MARGIN_TWIPS = 720; // 0.5 inch (~1.27cm)

const THIN_BORDER = {
  style: BorderStyle.SINGLE,
  size: 4,
  color: '1E293B',
} as const;

const NO_BORDER = {
  style: BorderStyle.NONE,
  size: 0,
  color: 'FFFFFF',
} as const;

const CELL_BORDERS = {
  top: THIN_BORDER,
  bottom: THIN_BORDER,
  left: THIN_BORDER,
  right: THIN_BORDER,
} as const;

const NO_BORDERS = {
  top: NO_BORDER,
  bottom: NO_BORDER,
  left: NO_BORDER,
  right: NO_BORDER,
} as const;

type FormatKey = 'mc' | 'tf' | 'sa' | 'es';

interface ActiveFormatColumnSpec {
  key: FormatKey;
  shortLabel: string;
  headerLabel: string;
}

interface LevelColSpec {
  key: MatrixCognitiveLevelKey;
  label: string;
}

interface PageLayoutGeometry {
  orientation: MatrixDocxPageOrientation;
  pageWidthTwips: number;
  pageHeightTwips: number;
  usableWidthTwips: number;
  cellMargins: { top: number; bottom: number; left: number; right: number };
  typo: {
    headerMain: number; // half-points (15 = 7.5pt, 16 = 8pt, 17 = 8.5pt)
    headerSub: number;
    headerLevel: number;
    bodyText: number;
    bodyNumber: number;
    codeSub: number;
    footer: number;
    docTitle: number;
    docMeta: number;
    docNote: number;
  };
}

function getPageGeometry(
  orientation: MatrixDocxPageOrientation,
  hasFourLevels: boolean
): PageLayoutGeometry {
  const isPortrait = orientation === 'portrait';
  const pageWidthTwips = convertMillimetersToTwip(isPortrait ? A4_SHORT_MM : A4_LONG_MM);
  const pageHeightTwips = convertMillimetersToTwip(isPortrait ? A4_LONG_MM : A4_SHORT_MM);
  const usableWidthTwips = pageWidthTwips - MARGIN_TWIPS * 2;

  return {
    orientation,
    pageWidthTwips,
    pageHeightTwips,
    usableWidthTwips,
    cellMargins: isPortrait
      ? { top: 34, bottom: 34, left: hasFourLevels ? 32 : 40, right: hasFourLevels ? 32 : 40 }
      : { top: 42, bottom: 42, left: hasFourLevels ? 42 : 48, right: hasFourLevels ? 42 : 48 },
    typo: isPortrait
      ? {
          headerMain: 16, // 8pt bold
          headerSub: 15, // 7.5pt bold
          headerLevel: 15, // 7.5pt bold
          bodyText: 16, // 8pt
          bodyNumber: 16, // 8pt
          codeSub: 15, // 7.5pt
          footer: 16, // 8pt
          docTitle: 24, // 12pt
          docMeta: 19, // 9.5pt
          docNote: 17, // 8.5pt
        }
      : {
          headerMain: 17, // 8.5pt bold
          headerSub: 16, // 8pt bold
          headerLevel: 15, // 7.5pt bold (gọn cho cả Vận dụng cao)
          bodyText: 17, // 8.5pt
          bodyNumber: 17, // 8.5pt
          codeSub: 16, // 8pt
          footer: 17, // 8.5pt
          docTitle: 26, // 13pt
          docMeta: 20, // 10pt
          docNote: 18, // 9pt
        },
  };
}

function getActiveFormatColumns(doc: Matrix7991Document): ActiveFormatColumnSpec[] {
  const list: ActiveFormatColumnSpec[] = [];
  if (doc.enabledFormats.mc) {
    list.push({ key: 'mc', shortLabel: 'Nhiều lựa chọn', headerLabel: 'Nhiều lựa chọn' });
  }
  if (doc.enabledFormats.tf) {
    list.push({ key: 'tf', shortLabel: 'Đúng – Sai', headerLabel: 'Đúng – Sai' });
  }
  if (doc.enabledFormats.sa) {
    list.push({ key: 'sa', shortLabel: 'Trả lời ngắn', headerLabel: 'Trả lời ngắn' });
  }
  if (doc.enabledFormats.es) {
    list.push({ key: 'es', shortLabel: 'Tự luận', headerLabel: 'Tự luận' });
  }
  if (list.length === 0) {
    list.push({ key: 'mc', shortLabel: 'Nhiều lựa chọn', headerLabel: 'Nhiều lựa chọn' });
  }
  return list;
}

function getActiveLevelCols(doc: Matrix7991Document): LevelColSpec[] {
  const base: LevelColSpec[] = [
    { key: 'biet', label: 'Biết' },
    { key: 'hieu', label: 'Hiểu' },
    { key: 'vandung', label: 'Vận dụng' },
  ];
  const totals = computeMatrix7991Totals(doc);
  if (isMatrixVandungCaoActive(doc) || totals.commandsByLevel.vandungCao > 0) {
    base.push({ key: 'vandungCao', label: 'Vận dụng cao' });
  }
  return base;
}

function run(
  text: string,
  opts?: { bold?: boolean; italics?: boolean; size?: number; color?: string }
): TextRun {
  return new TextRun({
    text,
    font: FONT_NAME,
    size: opts?.size ?? 17,
    bold: opts?.bold,
    italics: opts?.italics,
    color: opts?.color ?? '000000',
  });
}

function cellParagraph(
  children: TextRun[],
  opts?: {
    alignment?: (typeof AlignmentType)[keyof typeof AlignmentType];
    before?: number;
    after?: number;
    line?: number;
  }
): Paragraph {
  return new Paragraph({
    alignment: opts?.alignment ?? AlignmentType.CENTER,
    spacing: {
      before: opts?.before ?? 12,
      after: opts?.after ?? 12,
      line: opts?.line ?? 240,
      lineRule: LineRuleType.AUTO,
    },
    children,
  });
}

function makeCell(params: {
  children: Paragraph[];
  widthTwips: number;
  margins: { top: number; bottom: number; left: number; right: number };
  columnSpan?: number;
  verticalMerge?: (typeof VerticalMergeType)[keyof typeof VerticalMergeType];
  fill?: string;
  verticalAlign?: 'top' | 'center' | 'bottom';
}): TableCell {
  return new TableCell({
    width: { size: params.widthTwips, type: WidthType.DXA },
    ...(params.columnSpan && params.columnSpan > 1 ? { columnSpan: params.columnSpan } : {}),
    ...(params.verticalMerge ? { verticalMerge: params.verticalMerge } : {}),
    verticalAlign: params.verticalAlign ?? 'center',
    borders: CELL_BORDERS,
    margins: params.margins,
    ...(params.fill ? { shading: { fill: params.fill } } : {}),
    children: params.children,
  });
}

function makeMergedWidth(widths: number[], startCol: number, span: number): number {
  let total = 0;
  for (let i = 0; i < span; i += 1) {
    total += widths[startCol + i] || 0;
  }
  return total;
}

/**
 * Khóa tổng độ rộng tất cả các cột cộng lại khớp 100% đến từng twip với vùng in khả dụng A4.
 */
function reconcileExactWidths(widths: number[], usableWidthTwips: number, adjustIdx: number): number[] {
  const safe = widths.map((w) => Math.max(260, Math.round(w)));
  const currentSum = safe.reduce((acc, w) => acc + w, 0);
  const diff = usableWidthTwips - currentSum;
  const idx = Math.max(0, Math.min(safe.length - 1, adjustIdx));
  safe[idx] = Math.max(260, safe[idx] + diff);
  return safe;
}

function allocateTable1Widths(
  geom: PageLayoutGeometry,
  activeFormatsCount: number,
  levelCount: number
): number[] {
  const isPortrait = geom.orientation === 'portrait';
  const dynCount = activeFormatsCount * levelCount;
  const sumLevelCols = levelCount;
  const narrowColsTotal = dynCount + sumLevelCols;

  const ttWidth = isPortrait ? (narrowColsTotal >= 18 ? 300 : 330) : 400;
  const rightWidths = isPortrait
    ? narrowColsTotal >= 18
      ? [460, 480, 460]
      : [560, 580, 540]
    : narrowColsTotal >= 18
    ? [560, 580, 520]
    : [660, 680, 620];
  const rightSum = rightWidths.reduce((s, w) => s + w, 0);

  let perNarrow: number;
  if (isPortrait) {
    if (narrowColsTotal >= 18) perNarrow = 308;
    else if (narrowColsTotal >= 15) perNarrow = 355;
    else if (narrowColsTotal >= 12) perNarrow = 395;
    else if (narrowColsTotal >= 9) perNarrow = 440;
    else perNarrow = 490;
  } else {
    if (narrowColsTotal >= 18) perNarrow = 370;
    else if (narrowColsTotal >= 15) perNarrow = 440;
    else if (narrowColsTotal >= 12) perNarrow = 510;
    else if (narrowColsTotal >= 9) perNarrow = 580;
    else perNarrow = 660;
  }

  const narrowSum = narrowColsTotal * perNarrow;
  const textBudget = Math.max(1800, geom.usableWidthTwips - ttWidth - narrowSum - rightSum);
  const chapterWidth = Math.round(textBudget * 0.42);
  const unitWidth = textBudget - chapterWidth;

  const rawWidths = [
    ttWidth,
    chapterWidth,
    unitWidth,
    ...Array.from({ length: narrowColsTotal }, () => perNarrow),
    ...rightWidths,
  ];
  return reconcileExactWidths(rawWidths, geom.usableWidthTwips, 2);
}

function allocateTable2Widths(
  geom: PageLayoutGeometry,
  activeFormatsCount: number,
  levelCount: number
): number[] {
  const isPortrait = geom.orientation === 'portrait';
  const dynCount = activeFormatsCount * levelCount;
  const ttWidth = isPortrait ? (dynCount >= 14 ? 300 : 330) : 400;

  let perDyn: number;
  if (isPortrait) {
    if (dynCount >= 14) perDyn = 345;
    else if (dynCount >= 12) perDyn = 400;
    else if (dynCount >= 9) perDyn = 460;
    else if (dynCount >= 6) perDyn = 530;
    else perDyn = 620;
  } else {
    if (dynCount >= 14) perDyn = 425;
    else if (dynCount >= 12) perDyn = 515;
    else if (dynCount >= 9) perDyn = 605;
    else if (dynCount >= 6) perDyn = 700;
    else perDyn = 840;
  }

  const dynSum = dynCount * perDyn;
  const textBudget = Math.max(2800, geom.usableWidthTwips - ttWidth - dynSum);
  const chapterWidth = Math.round(textBudget * 0.19);
  const unitWidth = Math.round(textBudget * 0.25);
  const yccdWidth = textBudget - chapterWidth - unitWidth;

  const rawWidths = [
    ttWidth,
    chapterWidth,
    unitWidth,
    yccdWidth,
    ...Array.from({ length: dynCount }, () => perDyn),
  ];
  return reconcileExactWidths(rawWidths, geom.usableWidthTwips, 3);
}

interface SpecCellDisplay {
  countLabel: string;
  codeLabel: string;
}

function extractCodesForSpecCell(
  doc: Matrix7991Document,
  includeVdc: boolean
): Map<string, SpecCellDisplay> {
  const nlList = SUBJECT_COMPETENCY_CODES[doc.subject as ExamSubject] || [];
  const defaultB = nlList[0]?.code || 'NL1';
  const defaultH = nlList[1]?.code || defaultB;
  const defaultV = nlList[2]?.code || defaultH;
  const defaultVdc = nlList[3]?.code || defaultV;

  let mcIdx = 1;
  let tfIdx = 0;
  let saIdx = 1;
  let esIdx = 1;

  const map = new Map<string, SpecCellDisplay>();
  const setEntry = (
    unitId: string,
    fmt: FormatKey,
    lvl: MatrixCognitiveLevelKey,
    countLabel: string,
    codeLabel: string
  ) => {
    map.set(`${unitId}::${fmt}::${lvl}`, { countLabel, codeLabel });
  };

  const fmtRange = (
    prefix: string,
    count: number,
    cur: number,
    nl: string
  ): [SpecCellDisplay | null, number] => {
    if (count <= 0) return [null, cur];
    const codes = count === 1 ? `${prefix}${cur}` : `${prefix}${cur}–${prefix}${cur + count - 1}`;
    return [{ countLabel: String(count), codeLabel: `(${codes}, ${nl})` }, cur + count];
  };

  const fmtTf = (count: number, nl: string): SpecCellDisplay | null => {
    if (count <= 0) return null;
    const letters = ['a', 'b', 'c', 'd'];
    const byQ = new Map<number, string[]>();
    for (let k = 0; k < count; k += 1) {
      const idx = tfIdx + k;
      const qNum = Math.floor(idx / 4) + 1;
      const arr = byQ.get(qNum) || [];
      arr.push(letters[idx % 4]);
      byQ.set(qNum, arr);
    }
    tfIdx += count;
    const codeText = Array.from(byQ.entries())
      .map(([qNum, ls]) => `ĐS${qNum}${ls.join(',')}`)
      .join('; ');
    return { countLabel: `${count} ý`, codeLabel: `(${codeText}, ${nl})` };
  };

  for (const ch of doc.chapters) {
    for (const u of ch.units) {
      const parsedCodes = (u.spec.competencyCodes || '')
        .split(/[,;|]+/)
        .map((s) => s.trim())
        .filter(Boolean);
      const bNl = parsedCodes[0] || defaultB;
      const hNl = parsedCodes[1] || parsedCodes[0] || defaultH;
      const vNl = parsedCodes[2] || parsedCodes[1] || parsedCodes[0] || defaultV;
      const vdcNl = parsedCodes[3] || vNl || defaultVdc;

      if (doc.enabledFormats.mc) {
        let cell: SpecCellDisplay | null;
        [cell, mcIdx] = fmtRange('TN', u.mc.biet, mcIdx, bNl);
        if (cell) setEntry(u.id, 'mc', 'biet', cell.countLabel, cell.codeLabel);
        [cell, mcIdx] = fmtRange('TN', u.mc.hieu, mcIdx, hNl);
        if (cell) setEntry(u.id, 'mc', 'hieu', cell.countLabel, cell.codeLabel);
        [cell, mcIdx] = fmtRange('TN', u.mc.vandung, mcIdx, vNl);
        if (cell) setEntry(u.id, 'mc', 'vandung', cell.countLabel, cell.codeLabel);
        if (includeVdc) {
          [cell, mcIdx] = fmtRange('TN', u.mc.vandungCao, mcIdx, vdcNl);
          if (cell) setEntry(u.id, 'mc', 'vandungCao', cell.countLabel, cell.codeLabel);
        }
      }
      if (doc.enabledFormats.tf) {
        const cb = fmtTf(u.tf.biet, bNl);
        if (cb) setEntry(u.id, 'tf', 'biet', cb.countLabel, cb.codeLabel);
        const chCell = fmtTf(u.tf.hieu, hNl);
        if (chCell) setEntry(u.id, 'tf', 'hieu', chCell.countLabel, chCell.codeLabel);
        const cv = fmtTf(u.tf.vandung, vNl);
        if (cv) setEntry(u.id, 'tf', 'vandung', cv.countLabel, cv.codeLabel);
        if (includeVdc) {
          const cvdc = fmtTf(u.tf.vandungCao, vdcNl);
          if (cvdc) setEntry(u.id, 'tf', 'vandungCao', cvdc.countLabel, cvdc.codeLabel);
        }
      }
      if (doc.enabledFormats.sa) {
        let cell: SpecCellDisplay | null;
        [cell, saIdx] = fmtRange('TLN', u.sa.biet, saIdx, bNl);
        if (cell) setEntry(u.id, 'sa', 'biet', cell.countLabel, cell.codeLabel);
        [cell, saIdx] = fmtRange('TLN', u.sa.hieu, saIdx, hNl);
        if (cell) setEntry(u.id, 'sa', 'hieu', cell.countLabel, cell.codeLabel);
        [cell, saIdx] = fmtRange('TLN', u.sa.vandung, saIdx, vNl);
        if (cell) setEntry(u.id, 'sa', 'vandung', cell.countLabel, cell.codeLabel);
        if (includeVdc) {
          [cell, saIdx] = fmtRange('TLN', u.sa.vandungCao, saIdx, vdcNl);
          if (cell) setEntry(u.id, 'sa', 'vandungCao', cell.countLabel, cell.codeLabel);
        }
      }
      if (doc.enabledFormats.es) {
        let cell: SpecCellDisplay | null;
        [cell, esIdx] = fmtRange('TL', u.es.biet, esIdx, bNl);
        if (cell) setEntry(u.id, 'es', 'biet', cell.countLabel, cell.codeLabel);
        [cell, esIdx] = fmtRange('TL', u.es.hieu, esIdx, hNl);
        if (cell) setEntry(u.id, 'es', 'hieu', cell.countLabel, cell.codeLabel);
        [cell, esIdx] = fmtRange('TL', u.es.vandung, esIdx, vNl);
        if (cell) setEntry(u.id, 'es', 'vandung', cell.countLabel, cell.codeLabel);
        if (includeVdc) {
          [cell, esIdx] = fmtRange('TL', u.es.vandungCao, esIdx, vdcNl);
          if (cell) setEntry(u.id, 'es', 'vandungCao', cell.countLabel, cell.codeLabel);
        }
      }
    }
  }

  return map;
}

function buildLevelHeaderParagraphs(label: string, size: number): Paragraph[] {
  if (label === 'Vận dụng cao') {
    return [
      cellParagraph([run('Vận', { bold: true, size })], { after: 0 }),
      cellParagraph([run('dụng', { bold: true, size })], { before: 0, after: 0 }),
      cellParagraph([run('cao', { bold: true, size })], { before: 0 }),
    ];
  }
  return [cellParagraph([run(label, { bold: true, size })])];
}

function buildMatrixTable1(
  doc: Matrix7991Document,
  geom: PageLayoutGeometry,
  levelDefs: LevelColSpec[]
): Table {
  const activeFormats = getActiveFormatColumns(doc);
  const totals = computeMatrix7991Totals(doc);
  const lvlCnt = levelDefs.length;
  const dynCount = activeFormats.length * lvlCnt;
  const totalStartCol = 3 + dynCount;
  const ptsUnitCol = totalStartCol + lvlCnt;
  const ptsChapCol = ptsUnitCol + 1;
  const pctChapCol = ptsChapCol + 1;

  const widths = allocateTable1Widths(geom, activeFormats.length, lvlCnt);
  const { cellMargins, typo } = geom;
  const headerFill = 'E2E8F0';
  const subHeaderFill = 'F1F5F9';

  const rows: TableRow[] = [];

  // Hàng tiêu đề 1
  rows.push(
    new TableRow({
      tableHeader: true,
      cantSplit: true,
      children: [
        makeCell({
          widthTwips: widths[0],
          margins: cellMargins,
          verticalMerge: VerticalMergeType.RESTART,
          fill: headerFill,
          children: [cellParagraph([run('TT', { bold: true, size: typo.headerMain })])],
        }),
        makeCell({
          widthTwips: widths[1],
          margins: cellMargins,
          verticalMerge: VerticalMergeType.RESTART,
          fill: headerFill,
          children: [cellParagraph([run('Chủ đề / Chương', { bold: true, size: typo.headerMain })])],
        }),
        makeCell({
          widthTwips: widths[2],
          margins: cellMargins,
          verticalMerge: VerticalMergeType.RESTART,
          fill: headerFill,
          children: [cellParagraph([run('Nội dung / Đơn vị kiến thức', { bold: true, size: typo.headerMain })])],
        }),
        makeCell({
          widthTwips: makeMergedWidth(widths, 3, dynCount),
          margins: cellMargins,
          columnSpan: dynCount,
          fill: headerFill,
          children: [cellParagraph([run('Mức độ đánh giá', { bold: true, size: typo.headerMain })])],
        }),
        makeCell({
          widthTwips: makeMergedWidth(widths, totalStartCol, lvlCnt),
          margins: cellMargins,
          columnSpan: lvlCnt,
          verticalMerge: VerticalMergeType.RESTART,
          fill: headerFill,
          children: [cellParagraph([run('Tổng số lệnh hỏi', { bold: true, size: typo.headerMain })])],
        }),
        makeCell({
          widthTwips: widths[ptsUnitCol],
          margins: cellMargins,
          verticalMerge: VerticalMergeType.RESTART,
          fill: headerFill,
          children: [
            cellParagraph([run('Điểm', { bold: true, size: typo.headerSub })], { after: 0 }),
            cellParagraph([run('đơn vị', { bold: true, size: typo.headerSub })], { before: 0, after: 0 }),
            cellParagraph([run('kiến thức', { bold: true, size: typo.headerSub })], { before: 0 }),
          ],
        }),
        makeCell({
          widthTwips: widths[ptsChapCol],
          margins: cellMargins,
          verticalMerge: VerticalMergeType.RESTART,
          fill: headerFill,
          children: [
            cellParagraph([run('Điểm', { bold: true, size: typo.headerSub })], { after: 0 }),
            cellParagraph([run('theo', { bold: true, size: typo.headerSub })], { before: 0, after: 0 }),
            cellParagraph([run('Chương', { bold: true, size: typo.headerSub })], { before: 0 }),
          ],
        }),
        makeCell({
          widthTwips: widths[pctChapCol],
          margins: cellMargins,
          verticalMerge: VerticalMergeType.RESTART,
          fill: headerFill,
          children: [
            cellParagraph([run('Tỉ lệ %', { bold: true, size: typo.headerSub })], { after: 0 }),
            cellParagraph([run('điểm', { bold: true, size: typo.headerSub })], { before: 0 }),
          ],
        }),
      ],
    })
  );

  // Hàng tiêu đề 2
  rows.push(
    new TableRow({
      tableHeader: true,
      cantSplit: true,
      children: [
        makeCell({ widthTwips: widths[0], margins: cellMargins, verticalMerge: VerticalMergeType.CONTINUE, fill: headerFill, children: [cellParagraph([])] }),
        makeCell({ widthTwips: widths[1], margins: cellMargins, verticalMerge: VerticalMergeType.CONTINUE, fill: headerFill, children: [cellParagraph([])] }),
        makeCell({ widthTwips: widths[2], margins: cellMargins, verticalMerge: VerticalMergeType.CONTINUE, fill: headerFill, children: [cellParagraph([])] }),
        ...activeFormats.map((fmt, fIdx) =>
          makeCell({
            widthTwips: makeMergedWidth(widths, 3 + fIdx * lvlCnt, lvlCnt),
            margins: cellMargins,
            columnSpan: lvlCnt,
            fill: subHeaderFill,
            children: [cellParagraph([run(fmt.headerLabel, { bold: true, size: typo.headerSub })])],
          })
        ),
        makeCell({
          widthTwips: makeMergedWidth(widths, totalStartCol, lvlCnt),
          margins: cellMargins,
          columnSpan: lvlCnt,
          verticalMerge: VerticalMergeType.CONTINUE,
          fill: headerFill,
          children: [cellParagraph([])],
        }),
        makeCell({ widthTwips: widths[ptsUnitCol], margins: cellMargins, verticalMerge: VerticalMergeType.CONTINUE, fill: headerFill, children: [cellParagraph([])] }),
        makeCell({ widthTwips: widths[ptsChapCol], margins: cellMargins, verticalMerge: VerticalMergeType.CONTINUE, fill: headerFill, children: [cellParagraph([])] }),
        makeCell({ widthTwips: widths[pctChapCol], margins: cellMargins, verticalMerge: VerticalMergeType.CONTINUE, fill: headerFill, children: [cellParagraph([])] }),
      ],
    })
  );

  // Hàng tiêu đề 3 (Biết | Hiểu | Vận dụng [| Vận dụng cao])
  rows.push(
    new TableRow({
      tableHeader: true,
      cantSplit: true,
      children: [
        makeCell({ widthTwips: widths[0], margins: cellMargins, verticalMerge: VerticalMergeType.CONTINUE, fill: headerFill, children: [cellParagraph([])] }),
        makeCell({ widthTwips: widths[1], margins: cellMargins, verticalMerge: VerticalMergeType.CONTINUE, fill: headerFill, children: [cellParagraph([])] }),
        makeCell({ widthTwips: widths[2], margins: cellMargins, verticalMerge: VerticalMergeType.CONTINUE, fill: headerFill, children: [cellParagraph([])] }),
        ...activeFormats.flatMap((_, fIdx) =>
          levelDefs.map((lv, lIdx) =>
            makeCell({
              widthTwips: widths[3 + fIdx * lvlCnt + lIdx],
              margins: cellMargins,
              fill: subHeaderFill,
              children: buildLevelHeaderParagraphs(lv.label, typo.headerLevel),
            })
          )
        ),
        ...levelDefs.map((lv, lIdx) =>
          makeCell({
            widthTwips: widths[totalStartCol + lIdx],
            margins: cellMargins,
            fill: subHeaderFill,
            children: buildLevelHeaderParagraphs(lv.label, typo.headerLevel),
          })
        ),
        makeCell({ widthTwips: widths[ptsUnitCol], margins: cellMargins, verticalMerge: VerticalMergeType.CONTINUE, fill: headerFill, children: [cellParagraph([])] }),
        makeCell({ widthTwips: widths[ptsChapCol], margins: cellMargins, verticalMerge: VerticalMergeType.CONTINUE, fill: headerFill, children: [cellParagraph([])] }),
        makeCell({ widthTwips: widths[pctChapCol], margins: cellMargins, verticalMerge: VerticalMergeType.CONTINUE, fill: headerFill, children: [cellParagraph([])] }),
      ],
    })
  );

  // Các hàng dữ liệu
  doc.chapters.forEach((ch) => {
    const chStat = totals.chapterStatsById[ch.id] || { chapterTotalPoints: 0, chapterPercent: 0 };
    const hasMulti = ch.units.length > 1;

    ch.units.forEach((u, uIdx) => {
      const uStat = totals.unitStatsById[u.id];
      const isFirst = uIdx === 0;
      const vMerge = hasMulti
        ? isFirst
          ? VerticalMergeType.RESTART
          : VerticalMergeType.CONTINUE
        : undefined;

      const formatCountCells = activeFormats.flatMap((fmt, fIdx) => {
        const counts = u[fmt.key];
        const base = 3 + fIdx * lvlCnt;
        return levelDefs.map((lv, lIdx) =>
          makeCell({
            widthTwips: widths[base + lIdx],
            margins: cellMargins,
            children: [
              cellParagraph([
                run(counts[lv.key] > 0 ? String(counts[lv.key]) : '', { size: typo.bodyNumber }),
              ]),
            ],
          })
        );
      });

      const byLvl = uStat?.byLevelCommands || { biet: 0, hieu: 0, vandung: 0, vandungCao: 0 };

      rows.push(
        new TableRow({
          cantSplit: true,
          children: [
            makeCell({
              widthTwips: widths[0],
              margins: cellMargins,
              verticalMerge: vMerge,
              children: isFirst
                ? [cellParagraph([run(String(ch.orderNumber), { bold: true, size: typo.bodyNumber })])]
                : [cellParagraph([])],
            }),
            makeCell({
              widthTwips: widths[1],
              margins: cellMargins,
              verticalMerge: vMerge,
              children: isFirst
                ? [cellParagraph([run(ch.chapterName, { bold: true, size: typo.bodyText })], { alignment: AlignmentType.START })]
                : [cellParagraph([])],
            }),
            makeCell({
              widthTwips: widths[2],
              margins: cellMargins,
              children: [cellParagraph([run(u.unitName, { size: typo.bodyText })], { alignment: AlignmentType.START })],
            }),
            ...formatCountCells,
            ...levelDefs.map((lv, lIdx) =>
              makeCell({
                widthTwips: widths[totalStartCol + lIdx],
                margins: cellMargins,
                children: [
                  cellParagraph([
                    run(byLvl[lv.key] > 0 ? String(byLvl[lv.key]) : '', {
                      bold: true,
                      size: typo.bodyNumber,
                    }),
                  ]),
                ],
              })
            ),
            makeCell({
              widthTwips: widths[ptsUnitCol],
              margins: cellMargins,
              children: [cellParagraph([run(formatVnNumber(uStat?.unitTotalPoints || 0), { size: typo.bodyNumber })])],
            }),
            makeCell({
              widthTwips: widths[ptsChapCol],
              margins: cellMargins,
              verticalMerge: vMerge,
              children: isFirst
                ? [cellParagraph([run(formatVnNumber(chStat.chapterTotalPoints), { bold: true, size: typo.bodyNumber })])]
                : [cellParagraph([])],
            }),
            makeCell({
              widthTwips: widths[pctChapCol],
              margins: cellMargins,
              verticalMerge: vMerge,
              children: isFirst
                ? [cellParagraph([run(`${formatVnNumber(chStat.chapterPercent)}%`, { bold: true, size: typo.bodyNumber })])]
                : [cellParagraph([])],
            }),
          ],
        })
      );
    });
  });

  // 4 DÒNG TỔNG KẾT
  const footerFill = 'F8FAFC';

  // 1. Tổng số lệnh hỏi
  rows.push(
    new TableRow({
      cantSplit: true,
      children: [
        makeCell({
          widthTwips: makeMergedWidth(widths, 0, 3),
          margins: cellMargins,
          columnSpan: 3,
          fill: footerFill,
          children: [cellParagraph([run('Tổng số lệnh hỏi', { bold: true, size: typo.footer })])],
        }),
        ...activeFormats.flatMap((fmt, fIdx) => {
          const c = totals.commandsByFormatAndLevel[fmt.key];
          const base = 3 + fIdx * lvlCnt;
          return levelDefs.map((lv, lIdx) =>
            makeCell({
              widthTwips: widths[base + lIdx],
              margins: cellMargins,
              fill: footerFill,
              children: [cellParagraph([run(String(c[lv.key]), { bold: true, size: typo.footer })])],
            })
          );
        }),
        ...levelDefs.map((lv, lIdx) =>
          makeCell({
            widthTwips: widths[totalStartCol + lIdx],
            margins: cellMargins,
            fill: footerFill,
            children: [
              cellParagraph([run(String(totals.commandsByLevel[lv.key]), { bold: true, size: typo.footer })]),
            ],
          })
        ),
        makeCell({
          widthTwips: makeMergedWidth(widths, ptsUnitCol, 3),
          margins: cellMargins,
          columnSpan: 3,
          fill: footerFill,
          children: [cellParagraph([run(`Tổng: ${totals.grandTotalCommands} lệnh`, { bold: true, size: typo.footer })])],
        }),
      ],
    })
  );

  // 2. Tổng số câu theo dạng thức
  rows.push(
    new TableRow({
      cantSplit: true,
      children: [
        makeCell({
          widthTwips: makeMergedWidth(widths, 0, 3),
          margins: cellMargins,
          columnSpan: 3,
          fill: footerFill,
          children: [cellParagraph([run('Tổng số câu theo dạng thức', { bold: true, size: typo.footer })])],
        }),
        ...activeFormats.map((fmt, fIdx) => {
          const base = 3 + fIdx * lvlCnt;
          if (fmt.key === 'tf') {
            return makeCell({
              widthTwips: makeMergedWidth(widths, base, lvlCnt),
              margins: cellMargins,
              columnSpan: lvlCnt,
              fill: footerFill,
              children: [
                cellParagraph([run(`${formatVnNumber(totals.questionsByFormat.tfQuestions)} câu`, { bold: true, size: typo.footer })], { after: 0 }),
                cellParagraph([run(`(${totals.questionsByFormat.tfCommands} lệnh)`, { italics: true, size: typo.codeSub })], { before: 0 }),
              ],
            });
          }
          const cnt =
            fmt.key === 'mc'
              ? totals.questionsByFormat.mc
              : fmt.key === 'sa'
              ? totals.questionsByFormat.sa
              : totals.questionsByFormat.es;
          return makeCell({
            widthTwips: makeMergedWidth(widths, base, lvlCnt),
            margins: cellMargins,
            columnSpan: lvlCnt,
            fill: footerFill,
            children: [cellParagraph([run(`${cnt} câu`, { bold: true, size: typo.footer })])],
          });
        }),
        makeCell({
          widthTwips: makeMergedWidth(widths, totalStartCol, lvlCnt),
          margins: cellMargins,
          columnSpan: lvlCnt,
          fill: footerFill,
          children: [
            cellParagraph([
              run(`${formatVnNumber(totals.questionsByFormat.grandTotalQuestions)} câu`, {
                bold: true,
                size: typo.footer,
              }),
            ]),
          ],
        }),
        makeCell({
          widthTwips: makeMergedWidth(widths, ptsUnitCol, 3),
          margins: cellMargins,
          columnSpan: 3,
          fill: footerFill,
          children: [cellParagraph([run('', { size: typo.footer })])],
        }),
      ],
    })
  );

  // 3. Tổng số điểm
  rows.push(
    new TableRow({
      cantSplit: true,
      children: [
        makeCell({
          widthTwips: makeMergedWidth(widths, 0, 3),
          margins: cellMargins,
          columnSpan: 3,
          fill: footerFill,
          children: [cellParagraph([run('Tổng số điểm', { bold: true, size: typo.footer })])],
        }),
        ...activeFormats.map((fmt, fIdx) =>
          makeCell({
            widthTwips: makeMergedWidth(widths, 3 + fIdx * lvlCnt, lvlCnt),
            margins: cellMargins,
            columnSpan: lvlCnt,
            fill: footerFill,
            children: [cellParagraph([run(formatVnNumber(totals.pointsByFormat[fmt.key]), { bold: true, size: typo.footer })])],
          })
        ),
        ...levelDefs.map((lv, lIdx) =>
          makeCell({
            widthTwips: widths[totalStartCol + lIdx],
            margins: cellMargins,
            fill: footerFill,
            children: [
              cellParagraph([run(formatVnNumber(totals.pointsByLevel[lv.key]), { bold: true, size: typo.footer })]),
            ],
          })
        ),
        makeCell({
          widthTwips: widths[ptsUnitCol],
          margins: cellMargins,
          fill: footerFill,
          children: [cellParagraph([run(formatVnNumber(totals.grandTotalPoints), { bold: true, size: typo.footer })])],
        }),
        makeCell({
          widthTwips: makeMergedWidth(widths, ptsChapCol, 2),
          margins: cellMargins,
          columnSpan: 2,
          fill: footerFill,
          children: [cellParagraph([run(formatVnNumber(totals.grandTotalPoints), { bold: true, size: typo.footer })])],
        }),
      ],
    })
  );

  // 4. Tỉ lệ %
  rows.push(
    new TableRow({
      cantSplit: true,
      children: [
        makeCell({
          widthTwips: makeMergedWidth(widths, 0, 3),
          margins: cellMargins,
          columnSpan: 3,
          fill: headerFill,
          children: [cellParagraph([run('Tỉ lệ %', { bold: true, size: typo.footer })])],
        }),
        ...activeFormats.map((fmt, fIdx) =>
          makeCell({
            widthTwips: makeMergedWidth(widths, 3 + fIdx * lvlCnt, lvlCnt),
            margins: cellMargins,
            columnSpan: lvlCnt,
            fill: headerFill,
            children: [cellParagraph([run(`${formatVnNumber(totals.percentByFormat[fmt.key])}%`, { bold: true, size: typo.footer })])],
          })
        ),
        ...levelDefs.map((lv, lIdx) =>
          makeCell({
            widthTwips: widths[totalStartCol + lIdx],
            margins: cellMargins,
            fill: headerFill,
            children: [
              cellParagraph([
                run(`${formatVnNumber(totals.percentByLevel[lv.key])}%`, { bold: true, size: typo.footer }),
              ]),
            ],
          })
        ),
        makeCell({
          widthTwips: makeMergedWidth(widths, ptsUnitCol, 3),
          margins: cellMargins,
          columnSpan: 3,
          fill: headerFill,
          children: [cellParagraph([run(`${formatVnNumber(totals.grandTotalPercent)}%`, { bold: true, size: typo.footer })])],
        }),
      ],
    })
  );

  return new Table({
    width: { size: geom.usableWidthTwips, type: WidthType.DXA },
    columnWidths: widths,
    layout: TableLayoutType.FIXED,
    borders: CELL_BORDERS,
    rows,
  });
}

function buildSpecificationTable2(
  doc: Matrix7991Document,
  geom: PageLayoutGeometry,
  levelDefs: LevelColSpec[]
): Table {
  const activeFormats = getActiveFormatColumns(doc);
  const totals = computeMatrix7991Totals(doc);
  const lvlCnt = levelDefs.length;
  const includeVdc = lvlCnt === 4;
  const codeMap = extractCodesForSpecCell(doc, includeVdc);
  const dynCount = activeFormats.length * lvlCnt;
  const widths = allocateTable2Widths(geom, activeFormats.length, lvlCnt);
  const { cellMargins, typo } = geom;
  const headerFill = 'E2E8F0';
  const subHeaderFill = 'F1F5F9';

  const rows: TableRow[] = [];

  // Header 0
  rows.push(
    new TableRow({
      tableHeader: true,
      cantSplit: true,
      children: [
        makeCell({
          widthTwips: widths[0],
          margins: cellMargins,
          verticalMerge: VerticalMergeType.RESTART,
          fill: headerFill,
          children: [cellParagraph([run('TT', { bold: true, size: typo.headerMain })])],
        }),
        makeCell({
          widthTwips: widths[1],
          margins: cellMargins,
          verticalMerge: VerticalMergeType.RESTART,
          fill: headerFill,
          children: [cellParagraph([run('Chủ đề / Chương', { bold: true, size: typo.headerMain })])],
        }),
        makeCell({
          widthTwips: widths[2],
          margins: cellMargins,
          verticalMerge: VerticalMergeType.RESTART,
          fill: headerFill,
          children: [cellParagraph([run('Nội dung / Đơn vị kiến thức', { bold: true, size: typo.headerMain })])],
        }),
        makeCell({
          widthTwips: widths[3],
          margins: cellMargins,
          verticalMerge: VerticalMergeType.RESTART,
          fill: headerFill,
          children: [cellParagraph([run('Yêu cầu cần đạt', { bold: true, size: typo.headerMain })])],
        }),
        makeCell({
          widthTwips: makeMergedWidth(widths, 4, dynCount),
          margins: cellMargins,
          columnSpan: dynCount,
          fill: headerFill,
          children: [cellParagraph([run('Số câu hỏi ở các mức độ đánh giá', { bold: true, size: typo.headerMain })])],
        }),
      ],
    })
  );

  // Header 1
  rows.push(
    new TableRow({
      tableHeader: true,
      cantSplit: true,
      children: [
        makeCell({ widthTwips: widths[0], margins: cellMargins, verticalMerge: VerticalMergeType.CONTINUE, fill: headerFill, children: [cellParagraph([])] }),
        makeCell({ widthTwips: widths[1], margins: cellMargins, verticalMerge: VerticalMergeType.CONTINUE, fill: headerFill, children: [cellParagraph([])] }),
        makeCell({ widthTwips: widths[2], margins: cellMargins, verticalMerge: VerticalMergeType.CONTINUE, fill: headerFill, children: [cellParagraph([])] }),
        makeCell({ widthTwips: widths[3], margins: cellMargins, verticalMerge: VerticalMergeType.CONTINUE, fill: headerFill, children: [cellParagraph([])] }),
        ...activeFormats.map((fmt, fIdx) =>
          makeCell({
            widthTwips: makeMergedWidth(widths, 4 + fIdx * lvlCnt, lvlCnt),
            margins: cellMargins,
            columnSpan: lvlCnt,
            fill: subHeaderFill,
            children: [cellParagraph([run(fmt.headerLabel, { bold: true, size: typo.headerSub })])],
          })
        ),
      ],
    })
  );

  // Header 2
  rows.push(
    new TableRow({
      tableHeader: true,
      cantSplit: true,
      children: [
        makeCell({ widthTwips: widths[0], margins: cellMargins, verticalMerge: VerticalMergeType.CONTINUE, fill: headerFill, children: [cellParagraph([])] }),
        makeCell({ widthTwips: widths[1], margins: cellMargins, verticalMerge: VerticalMergeType.CONTINUE, fill: headerFill, children: [cellParagraph([])] }),
        makeCell({ widthTwips: widths[2], margins: cellMargins, verticalMerge: VerticalMergeType.CONTINUE, fill: headerFill, children: [cellParagraph([])] }),
        makeCell({ widthTwips: widths[3], margins: cellMargins, verticalMerge: VerticalMergeType.CONTINUE, fill: headerFill, children: [cellParagraph([])] }),
        ...activeFormats.flatMap((_, fIdx) =>
          levelDefs.map((lv, lIdx) =>
            makeCell({
              widthTwips: widths[4 + fIdx * lvlCnt + lIdx],
              margins: cellMargins,
              fill: subHeaderFill,
              children: buildLevelHeaderParagraphs(lv.label, typo.headerLevel),
            })
          )
        ),
      ],
    })
  );

  doc.chapters.forEach((ch) => {
    const hasMulti = ch.units.length > 1;
    ch.units.forEach((u, uIdx) => {
      const isFirst = uIdx === 0;
      const vMerge = hasMulti
        ? isFirst
          ? VerticalMergeType.RESTART
          : VerticalMergeType.CONTINUE
        : undefined;

      const yccdParagraphs: Paragraph[] = [];
      if (u.spec.bietYccd) {
        yccdParagraphs.push(
          cellParagraph(
            [
              run('Biết — ', { bold: true, size: typo.bodyText }),
              run(u.spec.bietYccd, { size: typo.bodyText }),
              ...(u.spec.bietQuestionCodes
                ? [run(` [${u.spec.bietQuestionCodes}]`, { italics: true, size: typo.codeSub, color: '1D4ED8' })]
                : []),
            ],
            { alignment: AlignmentType.START, before: 12, after: 18 }
          )
        );
      }
      if (u.spec.hieuYccd) {
        yccdParagraphs.push(
          cellParagraph(
            [
              run('Hiểu — ', { bold: true, size: typo.bodyText }),
              run(u.spec.hieuYccd, { size: typo.bodyText }),
              ...(u.spec.hieuQuestionCodes
                ? [run(` [${u.spec.hieuQuestionCodes}]`, { italics: true, size: typo.codeSub, color: '047857' })]
                : []),
            ],
            { alignment: AlignmentType.START, before: 12, after: 18 }
          )
        );
      }
      if (u.spec.vandungYccd) {
        yccdParagraphs.push(
          cellParagraph(
            [
              run('Vận dụng — ', { bold: true, size: typo.bodyText }),
              run(u.spec.vandungYccd, { size: typo.bodyText }),
              ...(u.spec.vandungQuestionCodes
                ? [run(` [${u.spec.vandungQuestionCodes}]`, { italics: true, size: typo.codeSub, color: 'B45309' })]
                : []),
            ],
            { alignment: AlignmentType.START, before: 12, after: 18 }
          )
        );
      }
      if (includeVdc && (u.spec.vandungCaoYccd || u.spec.vandungCaoQuestionCodes)) {
        yccdParagraphs.push(
          cellParagraph(
            [
              run('Vận dụng cao — ', { bold: true, size: typo.bodyText }),
              run(
                u.spec.vandungCaoYccd || 'Câu hỏi phân hóa vận dụng tổng hợp kiến thức ở mức độ cao.',
                { size: typo.bodyText }
              ),
              ...(u.spec.vandungCaoQuestionCodes
                ? [run(` [${u.spec.vandungCaoQuestionCodes}]`, { italics: true, size: typo.codeSub, color: 'BE123C' })]
                : []),
            ],
            { alignment: AlignmentType.START, before: 12, after: 18 }
          )
        );
      }
      if (u.spec.competencyCodes) {
        yccdParagraphs.push(
          cellParagraph(
            [
              run(`Mã năng lực: ${u.spec.competencyCodes}`, {
                italics: true,
                size: typo.codeSub,
                color: '475569',
              }),
            ],
            { alignment: AlignmentType.START, before: 8, after: 8 }
          )
        );
      }
      if (yccdParagraphs.length === 0) {
        yccdParagraphs.push(cellParagraph([run('—', { size: typo.bodyText })], { alignment: AlignmentType.START }));
      }

      const specLevelCells = activeFormats.flatMap((fmt, fIdx) => {
        const base = 4 + fIdx * lvlCnt;
        return levelDefs.map((lv, lIdx) => {
          const item = codeMap.get(`${u.id}::${fmt.key}::${lv.key}`);
          return makeCell({
            widthTwips: widths[base + lIdx],
            margins: cellMargins,
            children: item
              ? [
                  cellParagraph([run(item.countLabel, { bold: true, size: typo.bodyNumber })], { after: 0 }),
                  cellParagraph([run(item.codeLabel, { size: typo.codeSub })], { before: 0 }),
                ]
              : [cellParagraph([])],
          });
        });
      });

      rows.push(
        new TableRow({
          cantSplit: true,
          children: [
            makeCell({
              widthTwips: widths[0],
              margins: cellMargins,
              verticalMerge: vMerge,
              children: isFirst
                ? [cellParagraph([run(String(ch.orderNumber), { bold: true, size: typo.bodyNumber })])]
                : [cellParagraph([])],
            }),
            makeCell({
              widthTwips: widths[1],
              margins: cellMargins,
              verticalMerge: vMerge,
              children: isFirst
                ? [cellParagraph([run(ch.chapterName, { bold: true, size: typo.bodyText })], { alignment: AlignmentType.START })]
                : [cellParagraph([])],
            }),
            makeCell({
              widthTwips: widths[2],
              margins: cellMargins,
              children: [cellParagraph([run(u.unitName, { size: typo.bodyText })], { alignment: AlignmentType.START })],
            }),
            makeCell({
              widthTwips: widths[3],
              margins: cellMargins,
              children: yccdParagraphs,
            }),
            ...specLevelCells,
          ],
        })
      );
    });
  });

  // Footer tổng hợp
  const footerFill = 'F8FAFC';
  rows.push(
    new TableRow({
      cantSplit: true,
      children: [
        makeCell({
          widthTwips: makeMergedWidth(widths, 0, 4),
          margins: cellMargins,
          columnSpan: 4,
          fill: footerFill,
          children: [cellParagraph([run('Tổng số câu / lệnh hỏi theo mức độ', { bold: true, size: typo.footer })])],
        }),
        ...activeFormats.flatMap((fmt, fIdx) => {
          const c = totals.commandsByFormatAndLevel[fmt.key];
          const base = 4 + fIdx * lvlCnt;
          return levelDefs.map((lv, lIdx) =>
            makeCell({
              widthTwips: widths[base + lIdx],
              margins: cellMargins,
              fill: footerFill,
              children: [cellParagraph([run(String(c[lv.key]), { bold: true, size: typo.footer })])],
            })
          );
        }),
      ],
    })
  );

  const summaryRatioText = includeVdc
    ? `Tỉ lệ % chung (Biết ${formatVnNumber(totals.percentByLevel.biet)}% - Hiểu ${formatVnNumber(totals.percentByLevel.hieu)}% - Vận dụng ${formatVnNumber(totals.percentByLevel.vandung)}% - Vận dụng cao ${formatVnNumber(totals.percentByLevel.vandungCao)}%)`
    : `Tỉ lệ % chung (Biết ${formatVnNumber(totals.percentByLevel.biet)}% - Hiểu ${formatVnNumber(totals.percentByLevel.hieu)}% - Vận dụng ${formatVnNumber(totals.percentByLevel.vandung)}%)`;

  rows.push(
    new TableRow({
      cantSplit: true,
      children: [
        makeCell({
          widthTwips: makeMergedWidth(widths, 0, 4),
          margins: cellMargins,
          columnSpan: 4,
          fill: headerFill,
          children: [cellParagraph([run(summaryRatioText, { bold: true, size: typo.footer })])],
        }),
        ...activeFormats.map((fmt, fIdx) =>
          makeCell({
            widthTwips: makeMergedWidth(widths, 4 + fIdx * lvlCnt, lvlCnt),
            margins: cellMargins,
            columnSpan: lvlCnt,
            fill: headerFill,
            children: [
              cellParagraph([
                run(
                  `${formatVnNumber(totals.pointsByFormat[fmt.key])}đ (${formatVnNumber(totals.percentByFormat[fmt.key])}%)`,
                  { bold: true, size: typo.footer }
                ),
              ]),
            ],
          })
        ),
      ],
    })
  );

  return new Table({
    width: { size: geom.usableWidthTwips, type: WidthType.DXA },
    columnWidths: widths,
    layout: TableLayoutType.FIXED,
    borders: CELL_BORDERS,
    rows,
  });
}

function buildAdminHeaderTable(
  leftTop: string,
  leftSub: string,
  geom: PageLayoutGeometry
): Table {
  const half = Math.floor(geom.usableWidthTwips / 2);
  const rightW = geom.usableWidthTwips - half;
  const headerTextSize = geom.orientation === 'portrait' ? 19 : 21;
  const subTextSize = geom.orientation === 'portrait' ? 18 : 20;

  return new Table({
    width: { size: geom.usableWidthTwips, type: WidthType.DXA },
    columnWidths: [half, rightW],
    layout: TableLayoutType.FIXED,
    borders: NO_BORDERS,
    rows: [
      new TableRow({
        cantSplit: true,
        children: [
          new TableCell({
            width: { size: half, type: WidthType.DXA },
            borders: NO_BORDERS,
            children: [
              cellParagraph([run(leftTop.toUpperCase(), { bold: true, size: headerTextSize })]),
              cellParagraph([run(leftSub, { italics: true, size: subTextSize })]),
            ],
          }),
          new TableCell({
            width: { size: rightW, type: WidthType.DXA },
            borders: NO_BORDERS,
            children: [
              cellParagraph([run('CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM', { bold: true, size: headerTextSize })]),
              cellParagraph([run('Độc lập - Tự do - Hạnh phúc', { bold: true, size: subTextSize })]),
            ],
          }),
        ],
      }),
    ],
  });
}

export function buildSafeMatrixDocxFilename(doc: Matrix7991Document): string {
  const normalized = (doc.title || `ma-tran-dac-ta-${doc.subject}-${doc.grade}`)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 70);
  return `${normalized || 'ma-tran-dac-ta-cv7991'}.docx`;
}

export async function generateMatrix7991DocxBuffer(
  rawDoc: Matrix7991Document,
  options?: GenerateMatrix7991DocxOptions
): Promise<Buffer> {
  const orientation: MatrixDocxPageOrientation =
    options?.orientation === 'portrait' ? 'portrait' : 'landscape';
  const docModel = syncMatrix7991QuestionCodes(rawDoc);
  const levelDefs = getActiveLevelCols(docModel);
  const hasFourLevels = levelDefs.length === 4;
  const geom = getPageGeometry(orientation, hasFourLevels);
  const totals = computeMatrix7991Totals(docModel);
  const competencyLegend = (SUBJECT_COMPETENCY_CODES[docModel.subject] || [])
    .map((c) => `${c.code}: ${c.name}`)
    .join('; ');

  const subtitleRatio = hasFourLevels
    ? `4 mức: Biết ${formatVnNumber(totals.percentByLevel.biet)}% – Hiểu ${formatVnNumber(totals.percentByLevel.hieu)}% – Vận dụng ${formatVnNumber(totals.percentByLevel.vandung)}% – Vận dụng cao ${formatVnNumber(totals.percentByLevel.vandungCao)}%`
    : `Chuẩn Công văn số 7991/BGDĐT-GDTrH ngày 17/12/2024 · Tỉ lệ Biết ${formatVnNumber(totals.percentByLevel.biet)}% – Hiểu ${formatVnNumber(totals.percentByLevel.hieu)}% – Vận dụng ${formatVnNumber(totals.percentByLevel.vandung)}%`;

  const doc = new Document({
    creator: 'Hệ thống Quản lý Thi Trực Tuyến - CV 7991/BGDĐT-GDTrH',
    title: docModel.title,
    styles: {
      default: {
        document: {
          run: {
            font: FONT_NAME,
            size: geom.typo.bodyText,
          },
        },
      },
    },
    sections: [
      {
        properties: {
          page: {
            size: {
              width: convertMillimetersToTwip(A4_SHORT_MM),
              height: convertMillimetersToTwip(A4_LONG_MM),
              orientation:
                orientation === 'portrait'
                  ? PageOrientation.PORTRAIT
                  : PageOrientation.LANDSCAPE,
            },
            margin: {
              top: MARGIN_TWIPS,
              bottom: MARGIN_TWIPS,
              left: MARGIN_TWIPS,
              right: MARGIN_TWIPS,
            },
          },
        },
        children: [
          buildAdminHeaderTable(
            'HỒ SƠ KIỂM TRA ĐÁNH GIÁ ĐỊNH KÌ',
            `${docModel.bookSeries || 'CT GDPT 2018 — SGK Kết nối tri thức với cuộc sống'}`,
            geom
          ),
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { before: 120, after: 30 },
            children: [
              run('1. KHUNG MA TRẬN ĐỀ KIỂM TRA ĐỊNH KÌ', {
                bold: true,
                size: geom.typo.docTitle,
              }),
            ],
          }),
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { before: 15, after: 30 },
            children: [
              run(
                `Môn: ${docModel.subject} · Khối lớp: ${docModel.grade} · Kỳ: ${docModel.examType} · Thời gian làm bài: ${docModel.durationMinutes} phút`,
                { bold: true, size: geom.typo.docMeta }
              ),
            ],
          }),
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { before: 0, after: 90 },
            children: [run(`(${subtitleRatio})`, { italics: true, size: geom.typo.docNote })],
          }),
          buildMatrixTable1(docModel, geom, levelDefs),
          new Paragraph({
            spacing: { before: 80, after: 30 },
            children: [
              run(
                docModel.notes ||
                  'Ghi chú: Câu hỏi Đúng – Sai gồm 4 ý nhỏ (a, b, c, d), mỗi ý là 1 lệnh hỏi. Điểm quy đổi ma trận: 0,25 điểm/lệnh.',
                { italics: true, size: geom.typo.docNote }
              ),
            ],
          }),
          new Paragraph({
            pageBreakBefore: true,
            alignment: AlignmentType.CENTER,
            spacing: { before: 40, after: 30 },
            children: [
              run('2. BẢN ĐẶC TẢ ĐỀ KIỂM TRA ĐỊNH KÌ', {
                bold: true,
                size: geom.typo.docTitle,
              }),
            ],
          }),
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { before: 15, after: 90 },
            children: [
              run(
                `Môn: ${docModel.subject} · Khối lớp: ${docModel.grade} · Kỳ: ${docModel.examType} · Tổng điểm: ${formatVnNumber(totals.grandTotalPoints)} điểm`,
                { bold: true, size: geom.typo.docMeta }
              ),
            ],
          }),
          buildSpecificationTable2(docModel, geom, levelDefs),
          new Paragraph({
            spacing: { before: 80, after: 30 },
            children: [
              run('Chú thích mã năng lực đặc thù: ', { bold: true, size: geom.typo.docNote }),
              run(competencyLegend || 'Theo Chương trình GDPT 2018.', {
                italics: true,
                size: geom.typo.docNote,
              }),
            ],
          }),
        ],
      },
    ],
  });

  const arrayBuffer = await Packer.toBuffer(doc);
  return Buffer.from(arrayBuffer);
}
