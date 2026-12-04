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
  syncMatrix7991QuestionCodes,
  type Matrix7991Document,
} from './matrix7991';
import type { ExamSubject } from './subjects';

const FONT_NAME = 'Times New Roman';
const LANDSCAPE_WIDTH_MM = 297;
const LANDSCAPE_HEIGHT_MM = 210;
const MARGIN_TB_MM = 14;
const MARGIN_LR_MM = 15;
const USABLE_WIDTH_TWIPS = convertMillimetersToTwip(LANDSCAPE_WIDTH_MM - MARGIN_LR_MM * 2); // 267mm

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

function getActiveFormatColumns(doc: Matrix7991Document): ActiveFormatColumnSpec[] {
  const list: ActiveFormatColumnSpec[] = [];
  if (doc.enabledFormats.mc) {
    list.push({ key: 'mc', shortLabel: 'Nhiều lựa chọn', headerLabel: 'TNKQ Nhiều lựa chọn' });
  }
  if (doc.enabledFormats.tf) {
    list.push({ key: 'tf', shortLabel: 'Đúng – Sai', headerLabel: 'TNKQ Đúng – Sai' });
  }
  if (doc.enabledFormats.sa) {
    list.push({ key: 'sa', shortLabel: 'Trả lời ngắn', headerLabel: 'TNKQ Trả lời ngắn' });
  }
  if (doc.enabledFormats.es) {
    list.push({ key: 'es', shortLabel: 'Tự luận', headerLabel: 'Tự luận' });
  }
  if (list.length === 0) {
    list.push({ key: 'mc', shortLabel: 'Nhiều lựa chọn', headerLabel: 'TNKQ Nhiều lựa chọn' });
  }
  return list;
}

function run(
  text: string,
  opts?: { bold?: boolean; italics?: boolean; size?: number; color?: string }
): TextRun {
  return new TextRun({
    text,
    font: FONT_NAME,
    size: opts?.size ?? 20, // 10pt mặc định cho bảng ngang nhiều cột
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
  }
): Paragraph {
  return new Paragraph({
    alignment: opts?.alignment ?? AlignmentType.CENTER,
    spacing: {
      before: opts?.before ?? 20,
      after: opts?.after ?? 20,
      line: 252, // 1.05x line spacing cho gọn trang
      lineRule: LineRuleType.AUTO,
    },
    children,
  });
}

function makeCell(params: {
  children: Paragraph[];
  widthTwips: number;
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
    margins: { top: 45, bottom: 45, left: 60, right: 60 },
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

function allocateGridWidths(fixedLeft: number[], dynamicColsCount: number, fixedRight: number[]): number[] {
  const usedFixed = [...fixedLeft, ...fixedRight].reduce((s, w) => s + w, 0);
  const remaining = Math.max(2000, USABLE_WIDTH_TWIPS - usedFixed);
  const perDyn = Math.floor(remaining / Math.max(1, dynamicColsCount));
  const dyn = Array.from({ length: dynamicColsCount }, () => perDyn);
  const exactRemainder = remaining - perDyn * dynamicColsCount;
  if (dyn.length > 0 && exactRemainder !== 0) {
    dyn[dyn.length - 1] += exactRemainder;
  }
  return [...fixedLeft, ...dyn, ...fixedRight];
}

function extractCodesForSpecCell(
  doc: Matrix7991Document
): Map<string, string> {
  // Tạo mã câu + mã năng lực chi tiết theo từng [unitId, formatKey, level] phục vụ Bảng 2
  const nlList = SUBJECT_COMPETENCY_CODES[doc.subject as ExamSubject] || [];
  const nlB = nlList[0]?.code || 'NL1';
  const nlH = nlList[1]?.code || nlB;
  const nlV = nlList[2]?.code || nlH;

  let mcIdx = 1;
  let tfIdx = 0;
  let saIdx = 1;
  let esIdx = 1;

  const map = new Map<string, string>();
  const setEntry = (unitId: string, fmt: FormatKey, lvl: 'biet' | 'hieu' | 'vandung', label: string) => {
    map.set(`${unitId}::${fmt}::${lvl}`, label);
  };

  const fmtRange = (prefix: string, count: number, cur: number, nl: string): [string, number] => {
    if (count <= 0) return ['', cur];
    const text =
      count === 1
        ? `1 (${prefix}${cur} - ${nl})`
        : `${count} (${prefix}${cur}–${prefix}${cur + count - 1} - ${nl})`;
    return [text, cur + count];
  };

  const fmtTf = (count: number, nl: string): string => {
    if (count <= 0) return '';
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
    return `${count} ý (${codeText} - ${nl})`;
  };

  for (const ch of doc.chapters) {
    for (const u of ch.units) {
      const nlCustom = u.spec.competencyCodes?.split(',')[0]?.trim();
      const bNl = nlCustom || nlB;
      const hNl = nlH;
      const vNl = nlV;

      if (doc.enabledFormats.mc) {
        let t: string;
        [t, mcIdx] = fmtRange('TN', u.mc.biet, mcIdx, bNl);
        if (t) setEntry(u.id, 'mc', 'biet', t);
        [t, mcIdx] = fmtRange('TN', u.mc.hieu, mcIdx, hNl);
        if (t) setEntry(u.id, 'mc', 'hieu', t);
        [t, mcIdx] = fmtRange('TN', u.mc.vandung, mcIdx, vNl);
        if (t) setEntry(u.id, 'mc', 'vandung', t);
      }
      if (doc.enabledFormats.tf) {
        const tb = fmtTf(u.tf.biet, bNl);
        if (tb) setEntry(u.id, 'tf', 'biet', tb);
        const th = fmtTf(u.tf.hieu, hNl);
        if (th) setEntry(u.id, 'tf', 'hieu', th);
        const tv = fmtTf(u.tf.vandung, vNl);
        if (tv) setEntry(u.id, 'tf', 'vandung', tv);
      }
      if (doc.enabledFormats.sa) {
        let t: string;
        [t, saIdx] = fmtRange('TLN', u.sa.biet, saIdx, bNl);
        if (t) setEntry(u.id, 'sa', 'biet', t);
        [t, saIdx] = fmtRange('TLN', u.sa.hieu, saIdx, hNl);
        if (t) setEntry(u.id, 'sa', 'hieu', t);
        [t, saIdx] = fmtRange('TLN', u.sa.vandung, saIdx, vNl);
        if (t) setEntry(u.id, 'sa', 'vandung', t);
      }
      if (doc.enabledFormats.es) {
        let t: string;
        [t, esIdx] = fmtRange('TL', u.es.biet, esIdx, bNl);
        if (t) setEntry(u.id, 'es', 'biet', t);
        [t, esIdx] = fmtRange('TL', u.es.hieu, esIdx, hNl);
        if (t) setEntry(u.id, 'es', 'hieu', t);
        [t, esIdx] = fmtRange('TL', u.es.vandung, esIdx, vNl);
        if (t) setEntry(u.id, 'es', 'vandung', t);
      }
    }
  }

  return map;
}

function buildMatrixTable1(doc: Matrix7991Document): Table {
  const activeFormats = getActiveFormatColumns(doc);
  const totals = computeMatrix7991Totals(doc);
  const dynCount = activeFormats.length * 3;
  // Cột: [TT, Chủ đề, ĐVKT] + [activeFormats * 3] + [Tổng lệnh, Điểm ĐVKT, Điểm Chương, Tỉ lệ %]
  const fixedLeft = [520, 2100, 2750];
  const fixedRight = [860, 860, 860, 820];
  const widths = allocateGridWidths(fixedLeft, dynCount, fixedRight);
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
          verticalMerge: VerticalMergeType.RESTART,
          fill: headerFill,
          children: [cellParagraph([run('TT', { bold: true, size: 19 })])],
        }),
        makeCell({
          widthTwips: widths[1],
          verticalMerge: VerticalMergeType.RESTART,
          fill: headerFill,
          children: [cellParagraph([run('Chủ đề / Chương', { bold: true, size: 19 })])],
        }),
        makeCell({
          widthTwips: widths[2],
          verticalMerge: VerticalMergeType.RESTART,
          fill: headerFill,
          children: [cellParagraph([run('Nội dung / Đơn vị kiến thức', { bold: true, size: 19 })])],
        }),
        makeCell({
          widthTwips: makeMergedWidth(widths, 3, dynCount),
          columnSpan: dynCount,
          fill: headerFill,
          children: [cellParagraph([run('Mức độ đánh giá', { bold: true, size: 19 })])],
        }),
        makeCell({
          widthTwips: widths[3 + dynCount],
          verticalMerge: VerticalMergeType.RESTART,
          fill: headerFill,
          children: [cellParagraph([run('Tổng số lệnh hỏi', { bold: true, size: 18 })])],
        }),
        makeCell({
          widthTwips: widths[4 + dynCount],
          verticalMerge: VerticalMergeType.RESTART,
          fill: headerFill,
          children: [cellParagraph([run('Điểm ĐVKT', { bold: true, size: 18 })])],
        }),
        makeCell({
          widthTwips: widths[5 + dynCount],
          verticalMerge: VerticalMergeType.RESTART,
          fill: headerFill,
          children: [cellParagraph([run('Điểm theo Chương', { bold: true, size: 18 })])],
        }),
        makeCell({
          widthTwips: widths[6 + dynCount],
          verticalMerge: VerticalMergeType.RESTART,
          fill: headerFill,
          children: [cellParagraph([run('Tỉ lệ % điểm', { bold: true, size: 18 })])],
        }),
      ],
    })
  );

  // Hàng tiêu đề 2 (Dạng thức)
  rows.push(
    new TableRow({
      tableHeader: true,
      cantSplit: true,
      children: [
        makeCell({ widthTwips: widths[0], verticalMerge: VerticalMergeType.CONTINUE, fill: headerFill, children: [cellParagraph([])] }),
        makeCell({ widthTwips: widths[1], verticalMerge: VerticalMergeType.CONTINUE, fill: headerFill, children: [cellParagraph([])] }),
        makeCell({ widthTwips: widths[2], verticalMerge: VerticalMergeType.CONTINUE, fill: headerFill, children: [cellParagraph([])] }),
        ...activeFormats.map((fmt, fIdx) =>
          makeCell({
            widthTwips: makeMergedWidth(widths, 3 + fIdx * 3, 3),
            columnSpan: 3,
            fill: subHeaderFill,
            children: [cellParagraph([run(fmt.headerLabel, { bold: true, size: 18 })])],
          })
        ),
        makeCell({ widthTwips: widths[3 + dynCount], verticalMerge: VerticalMergeType.CONTINUE, fill: headerFill, children: [cellParagraph([])] }),
        makeCell({ widthTwips: widths[4 + dynCount], verticalMerge: VerticalMergeType.CONTINUE, fill: headerFill, children: [cellParagraph([])] }),
        makeCell({ widthTwips: widths[5 + dynCount], verticalMerge: VerticalMergeType.CONTINUE, fill: headerFill, children: [cellParagraph([])] }),
        makeCell({ widthTwips: widths[6 + dynCount], verticalMerge: VerticalMergeType.CONTINUE, fill: headerFill, children: [cellParagraph([])] }),
      ],
    })
  );

  // Hàng tiêu đề 3 (Biết | Hiểu | Vận dụng)
  rows.push(
    new TableRow({
      tableHeader: true,
      cantSplit: true,
      children: [
        makeCell({ widthTwips: widths[0], verticalMerge: VerticalMergeType.CONTINUE, fill: headerFill, children: [cellParagraph([])] }),
        makeCell({ widthTwips: widths[1], verticalMerge: VerticalMergeType.CONTINUE, fill: headerFill, children: [cellParagraph([])] }),
        makeCell({ widthTwips: widths[2], verticalMerge: VerticalMergeType.CONTINUE, fill: headerFill, children: [cellParagraph([])] }),
        ...activeFormats.flatMap((_, fIdx) => [
          makeCell({ widthTwips: widths[3 + fIdx * 3], fill: subHeaderFill, children: [cellParagraph([run('Biết', { bold: true, size: 17 })])] }),
          makeCell({ widthTwips: widths[3 + fIdx * 3 + 1], fill: subHeaderFill, children: [cellParagraph([run('Hiểu', { bold: true, size: 17 })])] }),
          makeCell({ widthTwips: widths[3 + fIdx * 3 + 2], fill: subHeaderFill, children: [cellParagraph([run('Vận dụng', { bold: true, size: 17 })])] }),
        ]),
        makeCell({ widthTwips: widths[3 + dynCount], verticalMerge: VerticalMergeType.CONTINUE, fill: headerFill, children: [cellParagraph([])] }),
        makeCell({ widthTwips: widths[4 + dynCount], verticalMerge: VerticalMergeType.CONTINUE, fill: headerFill, children: [cellParagraph([])] }),
        makeCell({ widthTwips: widths[5 + dynCount], verticalMerge: VerticalMergeType.CONTINUE, fill: headerFill, children: [cellParagraph([])] }),
        makeCell({ widthTwips: widths[6 + dynCount], verticalMerge: VerticalMergeType.CONTINUE, fill: headerFill, children: [cellParagraph([])] }),
      ],
    })
  );

  // Các hàng dữ liệu theo Chương / Đơn vị kiến thức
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
        const base = 3 + fIdx * 3;
        return [
          makeCell({
            widthTwips: widths[base],
            children: [cellParagraph([run(counts.biet > 0 ? String(counts.biet) : '', { size: 19 })])],
          }),
          makeCell({
            widthTwips: widths[base + 1],
            children: [cellParagraph([run(counts.hieu > 0 ? String(counts.hieu) : '', { size: 19 })])],
          }),
          makeCell({
            widthTwips: widths[base + 2],
            children: [cellParagraph([run(counts.vandung > 0 ? String(counts.vandung) : '', { size: 19 })])],
          }),
        ];
      });

      rows.push(
        new TableRow({
          cantSplit: true,
          children: [
            makeCell({
              widthTwips: widths[0],
              verticalMerge: vMerge,
              children: isFirst ? [cellParagraph([run(String(ch.orderNumber), { bold: true, size: 19 })])] : [cellParagraph([])],
            }),
            makeCell({
              widthTwips: widths[1],
              verticalMerge: vMerge,
              children: isFirst
                ? [cellParagraph([run(ch.chapterName, { bold: true, size: 19 })], { alignment: AlignmentType.START })]
                : [cellParagraph([])],
            }),
            makeCell({
              widthTwips: widths[2],
              children: [cellParagraph([run(u.unitName, { size: 19 })], { alignment: AlignmentType.START })],
            }),
            ...formatCountCells,
            makeCell({
              widthTwips: widths[3 + dynCount],
              children: [cellParagraph([run(String(uStat?.totalCommands || 0), { bold: true, size: 19 })])],
            }),
            makeCell({
              widthTwips: widths[4 + dynCount],
              children: [cellParagraph([run(formatVnNumber(uStat?.unitTotalPoints || 0), { size: 19 })])],
            }),
            makeCell({
              widthTwips: widths[5 + dynCount],
              verticalMerge: vMerge,
              children: isFirst
                ? [cellParagraph([run(formatVnNumber(chStat.chapterTotalPoints), { bold: true, size: 19 })])]
                : [cellParagraph([])],
            }),
            makeCell({
              widthTwips: widths[6 + dynCount],
              verticalMerge: vMerge,
              children: isFirst
                ? [cellParagraph([run(`${formatVnNumber(chStat.chapterPercent)}%`, { bold: true, size: 19 })])]
                : [cellParagraph([])],
            }),
          ],
        })
      );
    });
  });

  // Dòng tổng hợp 1: Tổng số lệnh hỏi
  const footerFill = 'F8FAFC';
  rows.push(
    new TableRow({
      cantSplit: true,
      children: [
        makeCell({
          widthTwips: makeMergedWidth(widths, 0, 3),
          columnSpan: 3,
          fill: footerFill,
          children: [cellParagraph([run('Tổng số lệnh hỏi', { bold: true, size: 19 })])],
        }),
        ...activeFormats.flatMap((fmt, fIdx) => {
          const c = totals.commandsByFormatAndLevel[fmt.key];
          const base = 3 + fIdx * 3;
          return [
            makeCell({ widthTwips: widths[base], fill: footerFill, children: [cellParagraph([run(String(c.biet), { bold: true, size: 19 })])] }),
            makeCell({ widthTwips: widths[base + 1], fill: footerFill, children: [cellParagraph([run(String(c.hieu), { bold: true, size: 19 })])] }),
            makeCell({ widthTwips: widths[base + 2], fill: footerFill, children: [cellParagraph([run(String(c.vandung), { bold: true, size: 19 })])] }),
          ];
        }),
        makeCell({
          widthTwips: widths[3 + dynCount],
          fill: footerFill,
          children: [cellParagraph([run(String(totals.grandTotalCommands), { bold: true, size: 19 })])],
        }),
        makeCell({
          widthTwips: makeMergedWidth(widths, 4 + dynCount, 3),
          columnSpan: 3,
          fill: footerFill,
          children: [
            cellParagraph([
              run(
                `B:${totals.commandsByLevel.biet} · H:${totals.commandsByLevel.hieu} · VD:${totals.commandsByLevel.vandung}`,
                { bold: true, size: 17 }
              ),
            ]),
          ],
        }),
      ],
    })
  );

  // Dòng tổng hợp 2: Tổng số câu theo dạng thức
  rows.push(
    new TableRow({
      cantSplit: true,
      children: [
        makeCell({
          widthTwips: makeMergedWidth(widths, 0, 3),
          columnSpan: 3,
          fill: footerFill,
          children: [cellParagraph([run('Tổng số câu theo dạng thức', { bold: true, size: 19 })])],
        }),
        ...activeFormats.map((fmt, fIdx) => {
          const label =
            fmt.key === 'mc'
              ? `${totals.questionsByFormat.mc} câu`
              : fmt.key === 'tf'
              ? `${formatVnNumber(totals.questionsByFormat.tfQuestions)} câu (${totals.questionsByFormat.tfCommands} lệnh)`
              : fmt.key === 'sa'
              ? `${totals.questionsByFormat.sa} câu`
              : `${totals.questionsByFormat.es} câu`;
          return makeCell({
            widthTwips: makeMergedWidth(widths, 3 + fIdx * 3, 3),
            columnSpan: 3,
            fill: footerFill,
            children: [cellParagraph([run(label, { bold: true, size: 18 })])],
          });
        }),
        makeCell({
          widthTwips: widths[3 + dynCount],
          fill: footerFill,
          children: [cellParagraph([run(`${formatVnNumber(totals.questionsByFormat.grandTotalQuestions)} câu`, { bold: true, size: 18 })])],
        }),
        makeCell({
          widthTwips: makeMergedWidth(widths, 4 + dynCount, 3),
          columnSpan: 3,
          fill: footerFill,
          children: [cellParagraph([run('', { size: 18 })])],
        }),
      ],
    })
  );

  // Dòng tổng hợp 3: Tổng số điểm
  rows.push(
    new TableRow({
      cantSplit: true,
      children: [
        makeCell({
          widthTwips: makeMergedWidth(widths, 0, 3),
          columnSpan: 3,
          fill: footerFill,
          children: [cellParagraph([run('Tổng số điểm', { bold: true, size: 19 })])],
        }),
        ...activeFormats.map((fmt, fIdx) =>
          makeCell({
            widthTwips: makeMergedWidth(widths, 3 + fIdx * 3, 3),
            columnSpan: 3,
            fill: footerFill,
            children: [cellParagraph([run(formatVnNumber(totals.pointsByFormat[fmt.key]), { bold: true, size: 19 })])],
          })
        ),
        makeCell({
          widthTwips: widths[3 + dynCount],
          fill: footerFill,
          children: [cellParagraph([run('', { size: 18 })])],
        }),
        makeCell({
          widthTwips: widths[4 + dynCount],
          fill: footerFill,
          children: [cellParagraph([run(formatVnNumber(totals.grandTotalPoints), { bold: true, size: 19 })])],
        }),
        makeCell({
          widthTwips: makeMergedWidth(widths, 5 + dynCount, 2),
          columnSpan: 2,
          fill: footerFill,
          children: [cellParagraph([run(formatVnNumber(totals.grandTotalPoints), { bold: true, size: 19 })])],
        }),
      ],
    })
  );

  // Dòng tổng hợp 4: Tỉ lệ %
  rows.push(
    new TableRow({
      cantSplit: true,
      children: [
        makeCell({
          widthTwips: makeMergedWidth(widths, 0, 3),
          columnSpan: 3,
          fill: headerFill,
          children: [cellParagraph([run('Tỉ lệ % điểm', { bold: true, size: 19 })])],
        }),
        ...activeFormats.map((fmt, fIdx) =>
          makeCell({
            widthTwips: makeMergedWidth(widths, 3 + fIdx * 3, 3),
            columnSpan: 3,
            fill: headerFill,
            children: [cellParagraph([run(`${formatVnNumber(totals.percentByFormat[fmt.key])}%`, { bold: true, size: 19 })])],
          })
        ),
        makeCell({
          widthTwips: makeMergedWidth(widths, 3 + dynCount, 2),
          columnSpan: 2,
          fill: headerFill,
          children: [
            cellParagraph([
              run(
                `B:${formatVnNumber(totals.percentByLevel.biet)}% · H:${formatVnNumber(totals.percentByLevel.hieu)}% · VD:${formatVnNumber(totals.percentByLevel.vandung)}%`,
                { bold: true, size: 17 }
              ),
            ]),
          ],
        }),
        makeCell({
          widthTwips: makeMergedWidth(widths, 5 + dynCount, 2),
          columnSpan: 2,
          fill: headerFill,
          children: [cellParagraph([run(`${formatVnNumber(totals.grandTotalPercent)}%`, { bold: true, size: 19 })])],
        }),
      ],
    })
  );

  return new Table({
    width: { size: USABLE_WIDTH_TWIPS, type: WidthType.DXA },
    columnWidths: widths,
    layout: TableLayoutType.FIXED,
    borders: CELL_BORDERS,
    rows,
  });
}

function buildSpecificationTable2(doc: Matrix7991Document): Table {
  const activeFormats = getActiveFormatColumns(doc);
  const totals = computeMatrix7991Totals(doc);
  const codeMap = extractCodesForSpecCell(doc);
  const dynCount = activeFormats.length * 3;
  // Cột: [TT, Chủ đề, ĐVKT, Yêu cầu cần đạt] + [activeFormats * 3]
  const fixedLeft = [480, 1750, 2100, 4450];
  const widths = allocateGridWidths(fixedLeft, dynCount, []);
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
          verticalMerge: VerticalMergeType.RESTART,
          fill: headerFill,
          children: [cellParagraph([run('TT', { bold: true, size: 19 })])],
        }),
        makeCell({
          widthTwips: widths[1],
          verticalMerge: VerticalMergeType.RESTART,
          fill: headerFill,
          children: [cellParagraph([run('Chủ đề / Chương', { bold: true, size: 19 })])],
        }),
        makeCell({
          widthTwips: widths[2],
          verticalMerge: VerticalMergeType.RESTART,
          fill: headerFill,
          children: [cellParagraph([run('Nội dung / Đơn vị kiến thức', { bold: true, size: 19 })])],
        }),
        makeCell({
          widthTwips: widths[3],
          verticalMerge: VerticalMergeType.RESTART,
          fill: headerFill,
          children: [cellParagraph([run('Yêu cầu cần đạt (gắn mã câu & năng lực)', { bold: true, size: 19 })])],
        }),
        makeCell({
          widthTwips: makeMergedWidth(widths, 4, dynCount),
          columnSpan: dynCount,
          fill: headerFill,
          children: [cellParagraph([run('Số câu hỏi ở các mức độ đánh giá', { bold: true, size: 19 })])],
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
        makeCell({ widthTwips: widths[0], verticalMerge: VerticalMergeType.CONTINUE, fill: headerFill, children: [cellParagraph([])] }),
        makeCell({ widthTwips: widths[1], verticalMerge: VerticalMergeType.CONTINUE, fill: headerFill, children: [cellParagraph([])] }),
        makeCell({ widthTwips: widths[2], verticalMerge: VerticalMergeType.CONTINUE, fill: headerFill, children: [cellParagraph([])] }),
        makeCell({ widthTwips: widths[3], verticalMerge: VerticalMergeType.CONTINUE, fill: headerFill, children: [cellParagraph([])] }),
        ...activeFormats.map((fmt, fIdx) =>
          makeCell({
            widthTwips: makeMergedWidth(widths, 4 + fIdx * 3, 3),
            columnSpan: 3,
            fill: subHeaderFill,
            children: [cellParagraph([run(fmt.headerLabel, { bold: true, size: 18 })])],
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
        makeCell({ widthTwips: widths[0], verticalMerge: VerticalMergeType.CONTINUE, fill: headerFill, children: [cellParagraph([])] }),
        makeCell({ widthTwips: widths[1], verticalMerge: VerticalMergeType.CONTINUE, fill: headerFill, children: [cellParagraph([])] }),
        makeCell({ widthTwips: widths[2], verticalMerge: VerticalMergeType.CONTINUE, fill: headerFill, children: [cellParagraph([])] }),
        makeCell({ widthTwips: widths[3], verticalMerge: VerticalMergeType.CONTINUE, fill: headerFill, children: [cellParagraph([])] }),
        ...activeFormats.flatMap((_, fIdx) => [
          makeCell({ widthTwips: widths[4 + fIdx * 3], fill: subHeaderFill, children: [cellParagraph([run('Biết', { bold: true, size: 17 })])] }),
          makeCell({ widthTwips: widths[4 + fIdx * 3 + 1], fill: subHeaderFill, children: [cellParagraph([run('Hiểu', { bold: true, size: 17 })])] }),
          makeCell({ widthTwips: widths[4 + fIdx * 3 + 2], fill: subHeaderFill, children: [cellParagraph([run('Vận dụng', { bold: true, size: 17 })])] }),
        ]),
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
              run('Biết: ', { bold: true, size: 18 }),
              run(u.spec.bietYccd, { size: 18 }),
              ...(u.spec.bietQuestionCodes
                ? [run(` [${u.spec.bietQuestionCodes}]`, { italics: true, size: 17, color: '1D4ED8' })]
                : []),
            ],
            { alignment: AlignmentType.START, before: 15, after: 20 }
          )
        );
      }
      if (u.spec.hieuYccd) {
        yccdParagraphs.push(
          cellParagraph(
            [
              run('Hiểu: ', { bold: true, size: 18 }),
              run(u.spec.hieuYccd, { size: 18 }),
              ...(u.spec.hieuQuestionCodes
                ? [run(` [${u.spec.hieuQuestionCodes}]`, { italics: true, size: 17, color: '047857' })]
                : []),
            ],
            { alignment: AlignmentType.START, before: 15, after: 20 }
          )
        );
      }
      if (u.spec.vandungYccd) {
        yccdParagraphs.push(
          cellParagraph(
            [
              run('Vận dụng: ', { bold: true, size: 18 }),
              run(u.spec.vandungYccd, { size: 18 }),
              ...(u.spec.vandungQuestionCodes
                ? [run(` [${u.spec.vandungQuestionCodes}]`, { italics: true, size: 17, color: 'B45309' })]
                : []),
            ],
            { alignment: AlignmentType.START, before: 15, after: 20 }
          )
        );
      }
      if (u.spec.competencyCodes) {
        yccdParagraphs.push(
          cellParagraph(
            [
              run(`Năng lực đặc thù: ${u.spec.competencyCodes}`, {
                italics: true,
                size: 16,
                color: '475569',
              }),
            ],
            { alignment: AlignmentType.START, before: 10, after: 10 }
          )
        );
      }
      if (yccdParagraphs.length === 0) {
        yccdParagraphs.push(cellParagraph([run('—', { size: 18 })], { alignment: AlignmentType.START }));
      }

      const specLevelCells = activeFormats.flatMap((fmt, fIdx) => {
        const base = 4 + fIdx * 3;
        return (['biet', 'hieu', 'vandung'] as const).map((lvl, lIdx) => {
          const text = codeMap.get(`${u.id}::${fmt.key}::${lvl}`) || '';
          return makeCell({
            widthTwips: widths[base + lIdx],
            children: [cellParagraph([run(text, { size: 17 })])],
          });
        });
      });

      rows.push(
        new TableRow({
          cantSplit: true,
          children: [
            makeCell({
              widthTwips: widths[0],
              verticalMerge: vMerge,
              children: isFirst ? [cellParagraph([run(String(ch.orderNumber), { bold: true, size: 19 })])] : [cellParagraph([])],
            }),
            makeCell({
              widthTwips: widths[1],
              verticalMerge: vMerge,
              children: isFirst
                ? [cellParagraph([run(ch.chapterName, { bold: true, size: 19 })], { alignment: AlignmentType.START })]
                : [cellParagraph([])],
            }),
            makeCell({
              widthTwips: widths[2],
              children: [cellParagraph([run(u.unitName, { size: 19 })], { alignment: AlignmentType.START })],
            }),
            makeCell({
              widthTwips: widths[3],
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
          columnSpan: 4,
          fill: footerFill,
          children: [cellParagraph([run('Tổng số câu / lệnh hỏi theo mức độ', { bold: true, size: 19 })])],
        }),
        ...activeFormats.flatMap((fmt, fIdx) => {
          const c = totals.commandsByFormatAndLevel[fmt.key];
          const base = 4 + fIdx * 3;
          return [
            makeCell({ widthTwips: widths[base], fill: footerFill, children: [cellParagraph([run(String(c.biet), { bold: true, size: 18 })])] }),
            makeCell({ widthTwips: widths[base + 1], fill: footerFill, children: [cellParagraph([run(String(c.hieu), { bold: true, size: 18 })])] }),
            makeCell({ widthTwips: widths[base + 2], fill: footerFill, children: [cellParagraph([run(String(c.vandung), { bold: true, size: 18 })])] }),
          ];
        }),
      ],
    })
  );

  rows.push(
    new TableRow({
      cantSplit: true,
      children: [
        makeCell({
          widthTwips: makeMergedWidth(widths, 0, 4),
          columnSpan: 4,
          fill: headerFill,
          children: [
            cellParagraph([
              run(
                `Tỉ lệ % chung (Biết ${formatVnNumber(totals.percentByLevel.biet)}% - Hiểu ${formatVnNumber(totals.percentByLevel.hieu)}% - Vận dụng ${formatVnNumber(totals.percentByLevel.vandung)}%)`,
                { bold: true, size: 18 }
              ),
            ]),
          ],
        }),
        ...activeFormats.map((fmt, fIdx) =>
          makeCell({
            widthTwips: makeMergedWidth(widths, 4 + fIdx * 3, 3),
            columnSpan: 3,
            fill: headerFill,
            children: [
              cellParagraph([
                run(
                  `${formatVnNumber(totals.pointsByFormat[fmt.key])}đ (${formatVnNumber(totals.percentByFormat[fmt.key])}%)`,
                  { bold: true, size: 18 }
                ),
              ]),
            ],
          })
        ),
      ],
    })
  );

  return new Table({
    width: { size: USABLE_WIDTH_TWIPS, type: WidthType.DXA },
    columnWidths: widths,
    layout: TableLayoutType.FIXED,
    borders: CELL_BORDERS,
    rows,
  });
}

function buildAdminHeaderTable(leftTop: string, leftSub: string): Table {
  const half = Math.floor(USABLE_WIDTH_TWIPS / 2);
  return new Table({
    width: { size: USABLE_WIDTH_TWIPS, type: WidthType.DXA },
    columnWidths: [half, USABLE_WIDTH_TWIPS - half],
    layout: TableLayoutType.FIXED,
    borders: NO_BORDERS,
    rows: [
      new TableRow({
        children: [
          new TableCell({
            width: { size: half, type: WidthType.DXA },
            borders: NO_BORDERS,
            children: [
              cellParagraph([run(leftTop.toUpperCase(), { bold: true, size: 21 })]),
              cellParagraph([run(leftSub, { italics: true, size: 20 })]),
            ],
          }),
          new TableCell({
            width: { size: USABLE_WIDTH_TWIPS - half, type: WidthType.DXA },
            borders: NO_BORDERS,
            children: [
              cellParagraph([run('CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM', { bold: true, size: 21 })]),
              cellParagraph([run('Độc lập - Tự do - Hạnh phúc', { bold: true, size: 20 })]),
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
  rawDoc: Matrix7991Document
): Promise<Buffer> {
  const docModel = syncMatrix7991QuestionCodes(rawDoc);
  const totals = computeMatrix7991Totals(docModel);
  const competencyLegend = (SUBJECT_COMPETENCY_CODES[docModel.subject] || [])
    .map((c) => `${c.code}: ${c.name}`)
    .join('; ');

  const doc = new Document({
    creator: 'Hệ thống Quản lý Thi Trực Tuyến - CV 7991/BGDĐT-GDTrH',
    title: docModel.title,
    styles: {
      default: {
        document: {
          run: {
            font: FONT_NAME,
            size: 20,
          },
        },
      },
    },
    sections: [
      {
        properties: {
          page: {
            size: {
              width: convertMillimetersToTwip(LANDSCAPE_WIDTH_MM),
              height: convertMillimetersToTwip(LANDSCAPE_HEIGHT_MM),
              orientation: PageOrientation.LANDSCAPE,
            },
            margin: {
              top: convertMillimetersToTwip(MARGIN_TB_MM),
              bottom: convertMillimetersToTwip(MARGIN_TB_MM),
              left: convertMillimetersToTwip(MARGIN_LR_MM),
              right: convertMillimetersToTwip(MARGIN_LR_MM),
            },
          },
        },
        children: [
          buildAdminHeaderTable(
            'HỒ SƠ KIỂM TRA ĐÁNH GIÁ ĐỊNH KÌ',
            `${docModel.bookSeries || 'GDPT 2018 (SGK thống nhất 2026)'}`
          ),
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { before: 140, after: 40 },
            children: [run('KHUNG MA TRẬN ĐỀ KIỂM TRA ĐỊNH KÌ', { bold: true, size: 26 })],
          }),
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { before: 20, after: 40 },
            children: [
              run(
                `Môn: ${docModel.subject} · Khối lớp: ${docModel.grade} · Kỳ: ${docModel.examType} · Thời gian làm bài: ${docModel.durationMinutes} phút`,
                { bold: true, size: 21 }
              ),
            ],
          }),
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { before: 0, after: 120 },
            children: [
              run(
                `(Chuẩn Công văn số 7991/BGDĐT-GDTrH ngày 17/12/2024 · Tỉ lệ Biết ${formatVnNumber(totals.percentByLevel.biet)}% – Hiểu ${formatVnNumber(totals.percentByLevel.hieu)}% – Vận dụng ${formatVnNumber(totals.percentByLevel.vandung)}%)`,
                { italics: true, size: 19 }
              ),
            ],
          }),
          buildMatrixTable1(docModel),
          new Paragraph({
            spacing: { before: 90, after: 40 },
            children: [
              run(
                docModel.notes ||
                  'Ghi chú: Câu hỏi Đúng – Sai gồm 4 ý nhỏ (a, b, c, d), mỗi ý là 1 lệnh hỏi. Điểm quy đổi ma trận: 0,25 điểm/lệnh.',
                { italics: true, size: 18 }
              ),
            ],
          }),
          new Paragraph({
            pageBreakBefore: true,
            alignment: AlignmentType.CENTER,
            spacing: { before: 40, after: 40 },
            children: [run('BẢN ĐẶC TẢ ĐỀ KIỂM TRA ĐỊNH KÌ', { bold: true, size: 26 })],
          }),
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { before: 20, after: 100 },
            children: [
              run(
                `Môn: ${docModel.subject} · Khối lớp: ${docModel.grade} · Kỳ: ${docModel.examType} · Tổng điểm: ${formatVnNumber(totals.grandTotalPoints)} điểm`,
                { bold: true, size: 21 }
              ),
            ],
          }),
          buildSpecificationTable2(docModel),
          new Paragraph({
            spacing: { before: 100, after: 40 },
            children: [
              run('Chú thích mã năng lực đặc thù: ', { bold: true, size: 18 }),
              run(competencyLegend || 'Theo Chương trình GDPT 2018.', { italics: true, size: 18 }),
            ],
          }),
        ],
      },
    ],
  });

  const arrayBuffer = await Packer.toBuffer(doc);
  return Buffer.from(arrayBuffer);
}
