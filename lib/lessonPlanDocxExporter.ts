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
  WidthType,
  convertMillimetersToTwip,
  type ParagraphChild,
} from 'docx';
import { convertLatexToWordMathComponent } from './latexToOmml';
import {
  DEFAULT_BOOK_SERIES_KNTT,
  normalizeLessonPlan5512,
  normalizeTutoringCollection,
  type EducationLevel,
  type LessonActivity5512,
  type LessonPlan5512Document,
  type LessonWorksheetAppendix,
  type TutoringCollectionDocument,
  type TutoringPeriodPlan,
  type TutoringProblemTypeGroup,
  type TutoringSessionDocument,
} from './lessonPlan5512';
import {
  normalizeQuestionContent,
  tokenizeMathText,
  wrapBareChemMacrosInText,
} from './questionContent';

const FONT_NAME = 'Times New Roman';

// Khổ A4 dọc (210mm x 297mm) chuẩn văn bản hành chính giáo dục
const PAGE_WIDTH_TWIPS = convertMillimetersToTwip(210); // ~11905
const PAGE_HEIGHT_TWIPS = convertMillimetersToTwip(297); // ~16837
const MARGIN_TOP_TWIPS = convertMillimetersToTwip(20); // 2cm (~1134)
const MARGIN_BOTTOM_TWIPS = convertMillimetersToTwip(20); // 2cm (~1134)
const MARGIN_LEFT_TWIPS = convertMillimetersToTwip(30); // 3cm (~1701)
const MARGIN_RIGHT_TWIPS = convertMillimetersToTwip(15); // 1.5cm (~850)
export const LESSON_PLAN_USABLE_WIDTH_TWIPS =
  PAGE_WIDTH_TWIPS - MARGIN_LEFT_TWIPS - MARGIN_RIGHT_TWIPS; // ~9354 twips (16.5cm)

const BODY_FONT_SIZE = 26; // 13pt chuẩn văn bản hành chính
const TABLE_FONT_SIZE = 23; // 11.5pt cho bảng biểu / phiếu học tập
const SMALL_TABLE_FONT_SIZE = 22; // 11pt cho bảng nhiều cột / rubric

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

const TABLE_CELL_MARGINS = {
  top: 70,
  bottom: 70,
  left: 90,
  right: 90,
} as const;

function textRun(
  text: string,
  opts?: { bold?: boolean; italics?: boolean; size?: number; color?: string }
): TextRun {
  return new TextRun({
    text,
    font: FONT_NAME,
    size: opts?.size ?? BODY_FONT_SIZE,
    bold: opts?.bold,
    italics: opts?.italics,
    color: opts?.color ?? '000000',
  });
}

function reconcileExactWidths(
  widths: number[],
  targetTotal: number = LESSON_PLAN_USABLE_WIDTH_TWIPS,
  adjustIdx?: number
): number[] {
  const safe = widths.map((w) => Math.max(400, Math.round(w)));
  const sum = safe.reduce((acc, w) => acc + w, 0);
  const diff = targetTotal - sum;
  const idx =
    typeof adjustIdx === 'number'
      ? Math.max(0, Math.min(safe.length - 1, adjustIdx))
      : safe.length - 1;
  safe[idx] = Math.max(400, safe[idx] + diff);
  return safe;
}

function buildRichMathParagraphs(
  rawText: string,
  options?: {
    prefixRuns?: ParagraphChild[];
    suffixRuns?: ParagraphChild[];
    pageBreakBefore?: boolean;
    size?: number;
    bold?: boolean;
    italics?: boolean;
    color?: string;
    alignment?: (typeof AlignmentType)[keyof typeof AlignmentType];
    indentLeftTwips?: number;
    before?: number;
    after?: number;
    line?: number;
  }
): Paragraph[] {
  const normalized = normalizeQuestionContent(rawText || '', { stripAllImages: true });
  const fontSize = options?.size ?? BODY_FONT_SIZE;
  const lineSpacing = options?.line ?? 276; // 1.15x

  if (!normalized && (!options?.prefixRuns || options.prefixRuns.length === 0)) {
    return [];
  }

  const rawTokens = tokenizeMathText(normalized);
  const expandedTokens: Array<{ type: 'text' | 'inline-math' | 'display-math'; content: string }> = [];
  for (const tok of rawTokens) {
    if (
      tok.type === 'text' &&
      tok.content &&
      /\\(?:(?:d|t)?frac\s*\{|sqrt\s*[\{\[]|binom\s*\{|(?:ce|pu|overrightarrow|vec|overline|widehat|widetilde)\s*\{)/.test(
        tok.content
      )
    ) {
      const wrapped = wrapBareChemMacrosInText(tok.content);
      expandedTokens.push(...tokenizeMathText(wrapped));
    } else {
      expandedTokens.push(tok);
    }
  }

  const paragraphs: Paragraph[] = [];
  let inlineChildren: ParagraphChild[] = options?.prefixRuns ? [...options.prefixRuns] : [];
  let suffixAttached = !options?.suffixRuns || options.suffixRuns.length === 0;

  const flushInline = (isFinalFlush = false) => {
    if (isFinalFlush && !suffixAttached && options?.suffixRuns?.length) {
      inlineChildren.push(...options.suffixRuns);
      suffixAttached = true;
    }
    if (inlineChildren.length === 0) return;
    paragraphs.push(
      new Paragraph({
        ...(paragraphs.length === 0 && options?.pageBreakBefore ? { pageBreakBefore: true } : {}),
        alignment: options?.alignment ?? AlignmentType.LEFT,
        indent: options?.indentLeftTwips ? { left: options.indentLeftTwips } : undefined,
        spacing: {
          before: paragraphs.length === 0 ? options?.before ?? 40 : 30,
          after: options?.after ?? 50,
          line: lineSpacing,
          lineRule: LineRuleType.AUTO,
        },
        children: inlineChildren,
      })
    );
    inlineChildren = [];
  };

  for (const token of expandedTokens) {
    if (token.type === 'text') {
      const textLines = token.content.split('\n');
      for (let tIdx = 0; tIdx < textLines.length; tIdx += 1) {
        const piece = textLines[tIdx];
        if (piece) {
          inlineChildren.push(
            textRun(piece, {
              bold: options?.bold,
              italics: options?.italics,
              size: fontSize,
              color: options?.color,
            })
          );
        }
        if (tIdx < textLines.length - 1) {
          flushInline(false);
        }
      }
    } else if (token.type === 'inline-math') {
      inlineChildren.push(
        convertLatexToWordMathComponent(token.content, { displayMode: false })
      );
    } else {
      flushInline(false);
      paragraphs.push(
        new Paragraph({
          ...(paragraphs.length === 0 && options?.pageBreakBefore ? { pageBreakBefore: true } : {}),
          alignment: AlignmentType.CENTER,
          spacing: { before: 50, after: 50, line: lineSpacing, lineRule: LineRuleType.AUTO },
          children: [
            convertLatexToWordMathComponent(token.content, { displayMode: true }),
          ],
        })
      );
    }
  }

  flushInline(true);

  return paragraphs;
}

function makeTableCell(params: {
  children: Paragraph[];
  widthTwips: number;
  fill?: string;
  verticalAlign?: 'top' | 'center' | 'bottom';
  columnSpan?: number;
}): TableCell {
  return new TableCell({
    width: { size: params.widthTwips, type: WidthType.DXA },
    ...(params.columnSpan && params.columnSpan > 1 ? { columnSpan: params.columnSpan } : {}),
    verticalAlign: params.verticalAlign ?? 'top',
    borders: CELL_BORDERS,
    margins: TABLE_CELL_MARGINS,
    ...(params.fill ? { shading: { fill: params.fill } } : {}),
    children:
      params.children.length > 0
        ? params.children
        : [
            new Paragraph({
              spacing: { before: 20, after: 20 },
              children: [textRun('', { size: TABLE_FONT_SIZE })],
            }),
          ],
  });
}

function buildAdminHeaderTable(doc: LessonPlan5512Document): Table {
  const widths = reconcileExactWidths([
    Math.floor(LESSON_PLAN_USABLE_WIDTH_TWIPS * 0.48),
    LESSON_PLAN_USABLE_WIDTH_TWIPS - Math.floor(LESSON_PLAN_USABLE_WIDTH_TWIPS * 0.48),
  ]);

  return new Table({
    width: { size: LESSON_PLAN_USABLE_WIDTH_TWIPS, type: WidthType.DXA },
    columnWidths: widths,
    layout: TableLayoutType.FIXED,
    borders: NO_BORDERS,
    rows: [
      new TableRow({
        cantSplit: true,
        children: [
          new TableCell({
            width: { size: widths[0], type: WidthType.DXA },
            borders: NO_BORDERS,
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: { before: 20, after: 20 },
                children: [textRun(doc.schoolName.toUpperCase(), { bold: true, size: 24 })],
              }),
              new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: { before: 10, after: 20 },
                children: [textRun(doc.departmentName.toUpperCase(), { bold: true, size: 24 })],
              }),
            ],
          }),
          new TableCell({
            width: { size: widths[1], type: WidthType.DXA },
            borders: NO_BORDERS,
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: { before: 20, after: 20 },
                children: [
                  textRun('CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM', { bold: true, size: 24 }),
                ],
              }),
              new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: { before: 10, after: 20 },
                children: [
                  textRun('Độc lập - Tự do - Hạnh phúc', { bold: true, size: 24 }),
                ],
              }),
              new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: { before: 20, after: 10 },
                children: [textRun(doc.teacherName, { italics: true, size: 24 })],
              }),
            ],
          }),
        ],
      }),
    ],
  });
}

function buildDigitalCompetencyTable(doc: LessonPlan5512Document): Table {
  const widths = reconcileExactWidths([1350, 2150, 4254, 1600], LESSON_PLAN_USABLE_WIDTH_TWIPS, 2);
  const headerFill = 'E2E8F0';
  const rows: TableRow[] = [
    new TableRow({
      tableHeader: true,
      cantSplit: true,
      children: [
        makeTableCell({
          widthTwips: widths[0],
          fill: headerFill,
          verticalAlign: 'center',
          children: [
            new Paragraph({
              alignment: AlignmentType.CENTER,
              spacing: { before: 25, after: 25 },
              children: [textRun('Mã chỉ báo', { bold: true, size: SMALL_TABLE_FONT_SIZE })],
            }),
          ],
        }),
        makeTableCell({
          widthTwips: widths[1],
          fill: headerFill,
          verticalAlign: 'center',
          children: [
            new Paragraph({
              alignment: AlignmentType.CENTER,
              spacing: { before: 25, after: 25 },
              children: [textRun('Miền năng lực số', { bold: true, size: SMALL_TABLE_FONT_SIZE })],
            }),
          ],
        }),
        makeTableCell({
          widthTwips: widths[2],
          fill: headerFill,
          verticalAlign: 'center',
          children: [
            new Paragraph({
              alignment: AlignmentType.CENTER,
              spacing: { before: 25, after: 25 },
              children: [
                textRun('Biểu hiện cụ thể của học sinh trong bài', {
                  bold: true,
                  size: SMALL_TABLE_FONT_SIZE,
                }),
              ],
            }),
          ],
        }),
        makeTableCell({
          widthTwips: widths[3],
          fill: headerFill,
          verticalAlign: 'center',
          children: [
            new Paragraph({
              alignment: AlignmentType.CENTER,
              spacing: { before: 25, after: 25 },
              children: [textRun('Hoạt động', { bold: true, size: SMALL_TABLE_FONT_SIZE })],
            }),
          ],
        }),
      ],
    }),
  ];

  doc.objectives.digitalCompetencies.forEach((ind) => {
    rows.push(
      new TableRow({
        cantSplit: true,
        children: [
          makeTableCell({
            widthTwips: widths[0],
            verticalAlign: 'center',
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: { before: 25, after: 25 },
                children: [textRun(ind.code, { bold: true, size: SMALL_TABLE_FONT_SIZE, color: '1D4ED8' })],
              }),
            ],
          }),
          makeTableCell({
            widthTwips: widths[1],
            children: buildRichMathParagraphs(ind.domainName, {
              size: SMALL_TABLE_FONT_SIZE,
              bold: true,
              before: 25,
              after: 25,
              line: 252,
            }),
          }),
          makeTableCell({
            widthTwips: widths[2],
            children: buildRichMathParagraphs(ind.manifestation, {
              size: SMALL_TABLE_FONT_SIZE,
              before: 25,
              after: 25,
              line: 252,
            }),
          }),
          makeTableCell({
            widthTwips: widths[3],
            verticalAlign: 'center',
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: { before: 25, after: 25 },
                children: [textRun(ind.activityRef, { size: SMALL_TABLE_FONT_SIZE })],
              }),
            ],
          }),
        ],
      })
    );
  });

  return new Table({
    width: { size: LESSON_PLAN_USABLE_WIDTH_TWIPS, type: WidthType.DXA },
    columnWidths: widths,
    layout: TableLayoutType.FIXED,
    borders: CELL_BORDERS,
    rows,
  });
}

function buildEquipmentTable(doc: LessonPlan5512Document): Table {
  const widths = reconcileExactWidths([1500, 3900, 3954], LESSON_PLAN_USABLE_WIDTH_TWIPS, 2);
  const headerFill = 'E2E8F0';
  const formatBullets = (items: string[]) =>
    items.flatMap((line) =>
      buildRichMathParagraphs(`- ${line}`, {
        size: TABLE_FONT_SIZE,
        before: 20,
        after: 25,
        line: 252,
      })
    );

  return new Table({
    width: { size: LESSON_PLAN_USABLE_WIDTH_TWIPS, type: WidthType.DXA },
    columnWidths: widths,
    layout: TableLayoutType.FIXED,
    borders: CELL_BORDERS,
    rows: [
      new TableRow({
        tableHeader: true,
        cantSplit: true,
        children: [
          makeTableCell({
            widthTwips: widths[0],
            fill: headerFill,
            verticalAlign: 'center',
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: { before: 25, after: 25 },
                children: [textRun('Đối tượng', { bold: true, size: TABLE_FONT_SIZE })],
              }),
            ],
          }),
          makeTableCell({
            widthTwips: widths[1],
            fill: headerFill,
            verticalAlign: 'center',
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: { before: 25, after: 25 },
                children: [
                  textRun('Thiết bị, học liệu truyền thống', { bold: true, size: TABLE_FONT_SIZE }),
                ],
              }),
            ],
          }),
          makeTableCell({
            widthTwips: widths[2],
            fill: headerFill,
            verticalAlign: 'center',
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: { before: 25, after: 25 },
                children: [
                  textRun('Học liệu số / Phần mềm / Nền tảng số', {
                    bold: true,
                    size: TABLE_FONT_SIZE,
                  }),
                ],
              }),
            ],
          }),
        ],
      }),
      new TableRow({
        cantSplit: true,
        children: [
          makeTableCell({
            widthTwips: widths[0],
            verticalAlign: 'center',
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [textRun('Giáo viên', { bold: true, size: TABLE_FONT_SIZE })],
              }),
            ],
          }),
          makeTableCell({
            widthTwips: widths[1],
            children: formatBullets(doc.equipmentAndMaterials.teacherTraditional),
          }),
          makeTableCell({
            widthTwips: widths[2],
            children: formatBullets(doc.equipmentAndMaterials.teacherDigital),
          }),
        ],
      }),
      new TableRow({
        cantSplit: true,
        children: [
          makeTableCell({
            widthTwips: widths[0],
            verticalAlign: 'center',
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [textRun('Học sinh', { bold: true, size: TABLE_FONT_SIZE })],
              }),
            ],
          }),
          makeTableCell({
            widthTwips: widths[1],
            children: formatBullets(doc.equipmentAndMaterials.studentTraditional),
          }),
          makeTableCell({
            widthTwips: widths[2],
            children: formatBullets(doc.equipmentAndMaterials.studentDigital),
          }),
        ],
      }),
    ],
  });
}

function buildActivityOrganizationTable(act: LessonActivity5512): Table {
  const widths = reconcileExactWidths([2350, 7004], LESSON_PLAN_USABLE_WIDTH_TWIPS, 1);
  const headerFill = 'F1F5F9';

  const steps: Array<{ label: string; text: string }> = [
    { label: 'Bước 1: Chuyển giao nhiệm vụ', text: act.organization.transfer },
    { label: 'Bước 2: Thực hiện nhiệm vụ', text: act.organization.execution },
    { label: 'Bước 3: Báo cáo, thảo luận', text: act.organization.reporting },
    { label: 'Bước 4: Kết luận, nhận định', text: act.organization.conclusion },
  ];

  return new Table({
    width: { size: LESSON_PLAN_USABLE_WIDTH_TWIPS, type: WidthType.DXA },
    columnWidths: widths,
    layout: TableLayoutType.FIXED,
    borders: CELL_BORDERS,
    rows: [
      new TableRow({
        tableHeader: true,
        cantSplit: true,
        children: [
          makeTableCell({
            widthTwips: widths[0],
            fill: headerFill,
            verticalAlign: 'center',
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [textRun('Các bước tổ chức', { bold: true, size: TABLE_FONT_SIZE })],
              }),
            ],
          }),
          makeTableCell({
            widthTwips: widths[1],
            fill: headerFill,
            verticalAlign: 'center',
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [
                  textRun('Hoạt động của Giáo viên và Học sinh', {
                    bold: true,
                    size: TABLE_FONT_SIZE,
                  }),
                ],
              }),
            ],
          }),
        ],
      }),
      ...steps.map(
        (step) =>
          new TableRow({
            cantSplit: true,
            children: [
              makeTableCell({
                widthTwips: widths[0],
                fill: 'F8FAFC',
                children: [
                  new Paragraph({
                    spacing: { before: 25, after: 25 },
                    children: [textRun(step.label, { bold: true, size: TABLE_FONT_SIZE })],
                  }),
                ],
              }),
              makeTableCell({
                widthTwips: widths[1],
                children: buildRichMathParagraphs(step.text, {
                  size: TABLE_FONT_SIZE,
                  before: 25,
                  after: 25,
                  line: 252,
                }),
              }),
            ],
          })
      ),
    ],
  });
}

function buildAppendixTable(appendix: LessonWorksheetAppendix): Table | null {
  const colCount = appendix.columns.length;
  if (colCount === 0 && appendix.rows.length === 0) return null;
  const effectiveCols = colCount > 0 ? colCount : appendix.rows[0]?.length || 2;
  const baseWidth = Math.floor(LESSON_PLAN_USABLE_WIDTH_TWIPS / effectiveCols);
  const widths = reconcileExactWidths(
    Array.from({ length: effectiveCols }, () => baseWidth),
    LESSON_PLAN_USABLE_WIDTH_TWIPS
  );
  const headerFill = 'E2E8F0';
  const rows: TableRow[] = [];

  if (colCount > 0) {
    rows.push(
      new TableRow({
        tableHeader: true,
        cantSplit: true,
        children: appendix.columns.slice(0, effectiveCols).map((colTitle, idx) =>
          makeTableCell({
            widthTwips: widths[idx],
            fill: headerFill,
            verticalAlign: 'center',
            children: buildRichMathParagraphs(colTitle, {
              bold: true,
              size: SMALL_TABLE_FONT_SIZE,
              alignment: AlignmentType.CENTER,
              before: 25,
              after: 25,
              line: 252,
            }),
          })
        ),
      })
    );
  }

  appendix.rows.forEach((rowCells) => {
    rows.push(
      new TableRow({
        cantSplit: true,
        children: Array.from({ length: effectiveCols }, (_, idx) =>
          makeTableCell({
            widthTwips: widths[idx],
            children: buildRichMathParagraphs(rowCells[idx] || '', {
              size: SMALL_TABLE_FONT_SIZE,
              before: 25,
              after: 25,
              line: 252,
            }),
          })
        ),
      })
    );
  });

  return new Table({
    width: { size: LESSON_PLAN_USABLE_WIDTH_TWIPS, type: WidthType.DXA },
    columnWidths: widths,
    layout: TableLayoutType.FIXED,
    borders: CELL_BORDERS,
    rows,
  });
}

function toSafeSlug(raw: string, fallback = 'ke-hoach-day-hoc'): string {
  const normalized = (raw || fallback)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 70);
  return normalized || fallback;
}

export function buildSafeLessonPlanDocxFilename(doc: LessonPlan5512Document): string {
  return `giao-an-${toSafeSlug(doc.title || `giao-an-5512-${doc.subject}-${doc.grade}`, 'cv5512-nang-luc-so')}.docx`;
}

export function buildSafePpctDocxFilename(title: string, subject: string, grade: number): string {
  return `bo-giao-an-ppct-${toSafeSlug(title || `${subject}-lop-${grade}`, 'ppct-5512')}.docx`;
}

export function buildSafeTutoringDocxFilename(
  doc: TutoringCollectionDocument,
  sessionNumber?: number,
  worksheetOnly = false
): string {
  const suffix = sessionNumber ? `-buoi-${sessionNumber}` : '';
  const wsSuffix = worksheetOnly ? '-phieu-bai-tap' : '';
  return `day-them-${toSafeSlug(doc.title || `${doc.subject}-lop-${doc.grade}`, 'ke-hoach-day-them')}${suffix}${wsSuffix}.docx`;
}

function appendActivityBlocksToDocx(
  children: Array<Paragraph | Table>,
  act: LessonActivity5512
): void {
  const digitalSuffix =
    act.hasDigitalIntegration && act.digitalCompetencyTag
      ? ` [Tích hợp NLS: ${act.digitalCompetencyTag}]`
      : act.hasDigitalIntegration
      ? ' [Có tích hợp Năng lực số]'
      : '';
  children.push(
    new Paragraph({
      spacing: { before: 110, after: 40 },
      children: [
        textRun(`${act.title} (${act.durationMinutes} phút)`, {
          bold: true,
          size: BODY_FONT_SIZE,
        }),
        ...(digitalSuffix
          ? [textRun(digitalSuffix, { bold: true, italics: true, size: 24, color: '1D4ED8' })]
          : []),
      ],
    })
  );

  children.push(
    ...buildRichMathParagraphs(act.objectives, {
      prefixRuns: [textRun('a) Mục tiêu: ', { bold: true, size: BODY_FONT_SIZE })],
      indentLeftTwips: 160,
    }),
    ...buildRichMathParagraphs(act.content, {
      prefixRuns: [textRun('b) Nội dung: ', { bold: true, size: BODY_FONT_SIZE })],
      indentLeftTwips: 160,
    }),
    ...buildRichMathParagraphs(act.products, {
      prefixRuns: [textRun('c) Sản phẩm: ', { bold: true, size: BODY_FONT_SIZE })],
      indentLeftTwips: 160,
    })
  );

  if (act.inclusiveSupport) {
    children.push(
      ...buildRichMathParagraphs(act.inclusiveSupport, {
        prefixRuns: [
          textRun('Điều chỉnh / Hỗ trợ HS hòa nhập: ', {
            bold: true,
            italics: true,
            size: BODY_FONT_SIZE,
            color: '0F766E',
          }),
        ],
        indentLeftTwips: 160,
      })
    );
  }

  children.push(
    new Paragraph({
      indent: { left: 160 },
      spacing: { before: 40, after: 40 },
      children: [textRun('d) Tổ chức thực hiện:', { bold: true, size: BODY_FONT_SIZE })],
    }),
    buildActivityOrganizationTable(act)
  );
}

function appendSingleLessonPlanBody(
  children: Array<Paragraph | Table>,
  docModel: LessonPlan5512Document,
  options?: { skipAdminHeader?: boolean; pageBreakBefore?: boolean }
): void {
  const planHeading =
    docModel.lessonPlanType === 'specialized_topic'
      ? 'KẾ HOẠCH BÀI DẠY CHUYÊN ĐỀ HỌC TẬP'
      : docModel.lessonPlanType === 'local_education'
      ? 'KẾ HOẠCH BÀI DẠY GIÁO DỤC ĐỊA PHƯƠNG'
      : docModel.lessonPlanType === 'inclusive_education'
      ? 'KẾ HOẠCH BÀI DẠY (GIÁO DỤC HÒA NHẬP)'
      : 'KẾ HOẠCH BÀI DẠY';

  if (options?.pageBreakBefore) {
    children.push(
      new Paragraph({
        pageBreakBefore: true,
        spacing: { before: 0, after: 0 },
        children: [],
      })
    );
  }

  if (!options?.skipAdminHeader) {
    children.push(buildAdminHeaderTable(docModel));
  }

  const displayTitle = docModel.ppctLessonLabel
    ? `${docModel.ppctLessonLabel.toUpperCase()}: ${docModel.title.toUpperCase()}`
    : `TÊN BÀI DẠY: ${docModel.title.toUpperCase()}`;

  children.push(
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 160, after: 40 },
      children: [textRun(planHeading, { bold: true, size: 28 })],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 20, after: 40 },
      children: [textRun(displayTitle, { bold: true, size: 26 })],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 10, after: 20 },
      children: [
        textRun(
          `Môn học/Hoạt động giáo dục: ${docModel.subject}; Lớp: ${docModel.grade} (${docModel.educationLevel}) · Bộ sách: ${docModel.bookSeries}`,
          { italics: true, size: BODY_FONT_SIZE }
        ),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: {
        before: 10,
        after: docModel.knttAlignmentNote || docModel.localRegionNote ? 20 : 100,
      },
      children: [
        textRun(
          docModel.objectives.digitalCompetencies.length > 0
            ? `Thời gian thực hiện: ${docModel.durationText} · Năng lực số chọn lọc (${
                docModel.digitalLevel === 'chuyen_sau' ? 'Chuyên sâu' : 'Nhẹ nhàng, tự nhiên'
              } · TT 02/2025/TT-BGDĐT)`
            : `Thời gian thực hiện: ${docModel.durationText} · Giáo án dạy học trực tiếp chuẩn Công văn 5512`,
          { italics: true, size: BODY_FONT_SIZE }
        ),
      ],
    })
  );

  if (docModel.localRegionNote) {
    children.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 10, after: docModel.knttAlignmentNote ? 20 : 80 },
        children: [
          textRun(`Ngữ liệu / Trọng tâm địa phương: ${docModel.localRegionNote}`, {
            italics: true,
            size: 22,
            color: '047857',
          }),
        ],
      })
    );
  }

  if (docModel.knttAlignmentNote) {
    children.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 10, after: 100 },
        children: [
          textRun(`Đối chiếu SGK Kết nối tri thức: ${docModel.knttAlignmentNote}`, {
            italics: true,
            size: 22,
            color: '0F766E',
          }),
        ],
      })
    );
  }

  // I. MỤC TIÊU
  children.push(
    new Paragraph({
      spacing: { before: 140, after: 60 },
      children: [textRun('I. MỤC TIÊU', { bold: true, size: BODY_FONT_SIZE })],
    }),
    new Paragraph({
      spacing: { before: 40, after: 30 },
      children: [textRun('1. Về kiến thức', { bold: true, italics: true, size: BODY_FONT_SIZE })],
    })
  );

  if (docModel.curriculumBranch) {
    children.push(
      ...buildRichMathParagraphs(`- Mạch kiến thức / Phân môn: ${docModel.curriculumBranch}`, {
        italics: true,
        indentLeftTwips: 240,
      })
    );
  }
  docModel.objectives.knowledge.forEach((item) => {
    children.push(...buildRichMathParagraphs(`- ${item}`, { indentLeftTwips: 240 }));
  });

  children.push(
    new Paragraph({
      spacing: { before: 60, after: 30 },
      children: [textRun('2. Về năng lực', { bold: true, italics: true, size: BODY_FONT_SIZE })],
    }),
    new Paragraph({
      indent: { left: 180 },
      spacing: { before: 30, after: 20 },
      children: [textRun('a) Năng lực chung:', { bold: true, size: BODY_FONT_SIZE })],
    })
  );
  docModel.objectives.generalCompetencies.forEach((item) => {
    children.push(...buildRichMathParagraphs(`- ${item}`, { indentLeftTwips: 320 }));
  });

  children.push(
    new Paragraph({
      indent: { left: 180 },
      spacing: { before: 40, after: 20 },
      children: [textRun(`b) Năng lực đặc thù môn ${docModel.subject}:`, { bold: true, size: BODY_FONT_SIZE })],
    })
  );
  docModel.objectives.subjectCompetencies.forEach((item) => {
    children.push(...buildRichMathParagraphs(`- ${item}`, { indentLeftTwips: 320 }));
  });

  if (docModel.objectives.digitalCompetencies.length > 0) {
    children.push(
      new Paragraph({
        indent: { left: 180 },
        spacing: { before: 50, after: 40 },
        children: [
          textRun(
            'c) Năng lực số chọn lọc (theo Thông tư số 02/2025/TT-BGDĐT):',
            { bold: true, size: BODY_FONT_SIZE }
          ),
        ],
      }),
      buildDigitalCompetencyTable(docModel)
    );
  } else {
    children.push(
      new Paragraph({
        indent: { left: 180 },
        spacing: { before: 50, after: 20 },
        children: [
          textRun('c) Năng lực số:', { bold: true, size: BODY_FONT_SIZE }),
        ],
      }),
      ...buildRichMathParagraphs(
        '- Tiết dạy tổ chức trực tiếp trên lớp, tập trung củng cố kiến thức và năng lực đặc thù môn học (không tích hợp công cụ số bắt buộc).',
        { indentLeftTwips: 320, italics: true }
      )
    );
  }

  children.push(
    new Paragraph({
      spacing: { before: 80, after: 30 },
      children: [textRun('3. Về phẩm chất', { bold: true, italics: true, size: BODY_FONT_SIZE })],
    })
  );
  docModel.objectives.qualities.forEach((item) => {
    children.push(...buildRichMathParagraphs(`- ${item}`, { indentLeftTwips: 240 }));
  });

  if (
    docModel.lessonPlanType === 'inclusive_education' &&
    docModel.objectives.inclusiveObjectives &&
    docModel.objectives.inclusiveObjectives.length > 0
  ) {
    children.push(
      new Paragraph({
        spacing: { before: 80, after: 30 },
        children: [
          textRun('4. Mục tiêu điều chỉnh dành cho học sinh khuyết tật (Giáo dục hòa nhập)', {
            bold: true,
            italics: true,
            size: BODY_FONT_SIZE,
            color: '0F766E',
          }),
        ],
      })
    );
    docModel.objectives.inclusiveObjectives.forEach((item) => {
      children.push(...buildRichMathParagraphs(`- ${item}`, { indentLeftTwips: 240 }));
    });
  }

  // II. THIẾT BỊ DẠY HỌC VÀ HỌC LIỆU
  children.push(
    new Paragraph({
      spacing: { before: 140, after: 60 },
      children: [textRun('II. THIẾT BỊ DẠY HỌC VÀ HỌC LIỆU', { bold: true, size: BODY_FONT_SIZE })],
    }),
    buildEquipmentTable(docModel)
  );

  // III. TIẾN TRÌNH DẠY HỌC
  children.push(
    new Paragraph({
      spacing: { before: 160, after: 60 },
      children: [textRun('III. TIẾN TRÌNH DẠY HỌC', { bold: true, size: BODY_FONT_SIZE })],
    })
  );

  if (docModel.periodPlans && docModel.periodPlans.length > 0) {
    docModel.periodPlans.forEach((sec, pIdx) => {
      const cleanPeriodHeading = sec.periodTitle.replace(/^Tiết\s*\d+\s*:?\s*/i, '').trim();
      const nlsPeriodBadge =
        sec.hasDigitalIntegration && sec.digitalCompetencyTag
          ? ` [NLS: ${sec.digitalCompetencyTag}]`
          : sec.hasDigitalIntegration
          ? ' [Có tích hợp NLS]'
          : ' [Dạy trực tiếp]';
      children.push(
        new Paragraph({
          spacing: { before: pIdx === 0 ? 60 : 180, after: 40 },
          children: [
            textRun(
              `TIẾT ${sec.periodNumber}: ${cleanPeriodHeading || docModel.title} (${sec.durationMinutes} phút)`,
              { bold: true, size: 26, color: '065F46' }
            ),
            textRun(nlsPeriodBadge, {
              italics: true,
              size: 22,
              color: sec.hasDigitalIntegration ? '1D4ED8' : '475569',
            }),
          ],
        })
      );
      if (sec.mainFocus) {
        children.push(
          ...buildRichMathParagraphs(sec.mainFocus, {
            prefixRuns: [textRun('Trọng tâm tiết học: ', { bold: true, italics: true, size: BODY_FONT_SIZE })],
            indentLeftTwips: 120,
          })
        );
      }
      sec.activities.forEach((act) => appendActivityBlocksToDocx(children, act));
    });
  } else {
    docModel.activities.forEach((act) => appendActivityBlocksToDocx(children, act));
  }

  // IV. PHỤ LỤC
  if (docModel.appendices.length > 0) {
    children.push(
      new Paragraph({
        pageBreakBefore: true,
        spacing: { before: 80, after: 60 },
        children: [
          textRun('IV. PHỤ LỤC (PHIẾU HỌC TẬP & CÔNG CỤ ĐÁNH GIÁ)', {
            bold: true,
            size: BODY_FONT_SIZE,
          }),
        ],
      })
    );

    docModel.appendices.forEach((ap) => {
      children.push(
        new Paragraph({
          spacing: { before: 100, after: 30 },
          children: [textRun(ap.title, { bold: true, size: BODY_FONT_SIZE })],
        })
      );
      if (ap.purpose) {
        children.push(
          ...buildRichMathParagraphs(`Mục đích: ${ap.purpose}`, {
            italics: true,
            before: 10,
            after: 30,
          })
        );
      }
      if (ap.bodyText) {
        children.push(...buildRichMathParagraphs(ap.bodyText, { before: 20, after: 40 }));
      }
      const tbl = buildAppendixTable(ap);
      if (tbl) {
        children.push(tbl);
      }
    });
  }

  // Hướng dẫn về nhà
  if (docModel.homework) {
    children.push(
      new Paragraph({
        spacing: { before: 120, after: 40 },
        children: [textRun('HƯỚNG DẪN TỰ HỌC & DẶN DÒ', { bold: true, size: BODY_FONT_SIZE })],
      }),
      ...buildRichMathParagraphs(docModel.homework, { indentLeftTwips: 160 })
    );
  }
}

function packChildrenToA4Docx(title: string, children: Array<Paragraph | Table>): Promise<Buffer> {
  const docxDoc = new Document({
    creator: 'Hệ thống Quản lý Thi Trực Tuyến - CV 5512 & TT 02/2025/TT-BGDĐT',
    title,
    styles: {
      default: {
        document: {
          run: {
            font: FONT_NAME,
            size: BODY_FONT_SIZE,
          },
        },
      },
    },
    sections: [
      {
        properties: {
          page: {
            size: {
              width: PAGE_WIDTH_TWIPS,
              height: PAGE_HEIGHT_TWIPS,
              orientation: PageOrientation.PORTRAIT,
            },
            margin: {
              top: MARGIN_TOP_TWIPS,
              bottom: MARGIN_BOTTOM_TWIPS,
              left: MARGIN_LEFT_TWIPS,
              right: MARGIN_RIGHT_TWIPS,
            },
          },
        },
        children,
      },
    ],
  });

  return Packer.toBuffer(docxDoc).then((ab) => Buffer.from(ab));
}

export async function generateLessonPlan5512DocxBuffer(
  rawDoc: LessonPlan5512Document
): Promise<Buffer> {
  const docModel = normalizeLessonPlan5512(rawDoc);
  const children: Array<Paragraph | Table> = [];
  appendSingleLessonPlanBody(children, docModel);
  return packChildrenToA4Docx(docModel.title, children);
}

export async function generatePpctCollectionDocxBuffer(params: {
  title?: string;
  subject: string;
  grade: number;
  educationLevel: EducationLevel;
  schoolName?: string;
  departmentName?: string;
  teacherName?: string;
  bookSeries?: string;
  lessons: LessonPlan5512Document[];
}): Promise<Buffer> {
  const lessons = (params.lessons || []).map((l) => normalizeLessonPlan5512(l));
  const schoolName = params.schoolName || lessons[0]?.schoolName || 'TRƯỜNG THCS/THPT ..............................';
  const departmentName =
    params.departmentName || lessons[0]?.departmentName || `TỔ CHUYÊN MÔN ${params.subject.toUpperCase()}`;
  const teacherName = params.teacherName || lessons[0]?.teacherName || 'Giáo viên: ..............................';
  const bookSeries = params.bookSeries || lessons[0]?.bookSeries || DEFAULT_BOOK_SERIES_KNTT;
  const headerStub = normalizeLessonPlan5512({
    schoolName,
    departmentName,
    teacherName,
    subject: params.subject,
    grade: params.grade,
    educationLevel: params.educationLevel,
    title: params.title || `Bộ giáo án theo PPCT ${params.subject} ${params.grade}`,
  });

  const children: Array<Paragraph | Table> = [
    buildAdminHeaderTable(headerStub),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 160, after: 40 },
      children: [
        textRun(`BỘ KẾ HOẠCH BÀI DẠY THEO PHÂN PHỐI CHƯƠNG TRÌNH (${lessons.length} BÀI)`, {
          bold: true,
          size: 28,
        }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 20, after: 20 },
      children: [
        textRun(`Môn: ${params.subject} · Lớp: ${params.grade} (${params.educationLevel}) · Bộ sách: ${bookSeries}`, {
          italics: true,
          size: BODY_FONT_SIZE,
        }),
      ],
    }),
    new Paragraph({
      spacing: { before: 120, after: 50 },
      children: [textRun('BẢNG TỔNG HỢP PHÂN PHỐI CHƯƠNG TRÌNH ĐÃ SOẠN', { bold: true, size: BODY_FONT_SIZE })],
    }),
  ];

  const overviewWidths = reconcileExactWidths([800, 3854, 1700, 3000], LESSON_PLAN_USABLE_WIDTH_TWIPS, 1);
  const overviewHeader = 'E2E8F0';
  const overviewTable = new Table({
    width: { size: LESSON_PLAN_USABLE_WIDTH_TWIPS, type: WidthType.DXA },
    columnWidths: overviewWidths,
    layout: TableLayoutType.FIXED,
    borders: CELL_BORDERS,
    rows: [
      new TableRow({
        tableHeader: true,
        cantSplit: true,
        children: [
          makeTableCell({
            widthTwips: overviewWidths[0],
            fill: overviewHeader,
            verticalAlign: 'center',
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: { before: 25, after: 25 },
                children: [textRun('STT', { bold: true, size: SMALL_TABLE_FONT_SIZE })],
              }),
            ],
          }),
          makeTableCell({
            widthTwips: overviewWidths[1],
            fill: overviewHeader,
            verticalAlign: 'center',
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: { before: 25, after: 25 },
                children: [textRun('Tên bài học / Chủ đề', { bold: true, size: SMALL_TABLE_FONT_SIZE })],
              }),
            ],
          }),
          makeTableCell({
            widthTwips: overviewWidths[2],
            fill: overviewHeader,
            verticalAlign: 'center',
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: { before: 25, after: 25 },
                children: [textRun('Thời lượng', { bold: true, size: SMALL_TABLE_FONT_SIZE })],
              }),
            ],
          }),
          makeTableCell({
            widthTwips: overviewWidths[3],
            fill: overviewHeader,
            verticalAlign: 'center',
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: { before: 25, after: 25 },
                children: [textRun('Loại hình / Tích hợp NLS', { bold: true, size: SMALL_TABLE_FONT_SIZE })],
              }),
            ],
          }),
        ],
      }),
      ...lessons.map((lesson, idx) => {
        const label = lesson.ppctLessonLabel ? `${lesson.ppctLessonLabel}: ${lesson.title}` : lesson.title;
        const typeText =
          lesson.lessonPlanType === 'specialized_topic'
            ? 'Chuyên đề học tập'
            : lesson.lessonPlanType === 'local_education'
            ? 'Giáo dục địa phương'
            : lesson.lessonPlanType === 'inclusive_education'
            ? 'Giáo dục hòa nhập'
            : 'Bài học chuẩn';
        const nlsCount = lesson.objectives.digitalCompetencies.length;
        return new TableRow({
          cantSplit: true,
          children: [
            makeTableCell({
              widthTwips: overviewWidths[0],
              children: [
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  spacing: { before: 20, after: 20 },
                  children: [textRun(String(idx + 1), { bold: true, size: SMALL_TABLE_FONT_SIZE })],
                }),
              ],
            }),
            makeTableCell({
              widthTwips: overviewWidths[1],
              children: buildRichMathParagraphs(label, {
                size: SMALL_TABLE_FONT_SIZE,
                before: 20,
                after: 20,
              }),
            }),
            makeTableCell({
              widthTwips: overviewWidths[2],
              children: [
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  spacing: { before: 20, after: 20 },
                  children: [textRun(lesson.durationText, { size: SMALL_TABLE_FONT_SIZE })],
                }),
              ],
            }),
            makeTableCell({
              widthTwips: overviewWidths[3],
              children: buildRichMathParagraphs(
                `${typeText}${nlsCount > 0 ? ` · ${nlsCount} chỉ báo NLS` : ' · Dạy trực tiếp'}`,
                { size: SMALL_TABLE_FONT_SIZE, before: 20, after: 20 }
              ),
            }),
          ],
        });
      }),
    ],
  });
  children.push(overviewTable);

  lessons.forEach((lesson) => {
    appendSingleLessonPlanBody(children, lesson, {
      skipAdminHeader: true,
      pageBreakBefore: true,
    });
  });

  return packChildrenToA4Docx(headerStub.title, children);
}

function appendTutoringProblemGroupToDocx(
  children: Array<Paragraph | Table>,
  pt: TutoringProblemTypeGroup
): void {
  children.push(
    ...buildRichMathParagraphs(pt.typeName, {
      prefixRuns: [textRun(`Dạng ${pt.typeNumber}: `, { bold: true, size: BODY_FONT_SIZE, color: '1E3A8A' })],
      bold: true,
      size: BODY_FONT_SIZE,
      color: '1E3A8A',
      before: 80,
      after: 30,
    }),
    ...buildRichMathParagraphs(pt.method, {
      prefixRuns: [textRun('Phương pháp giải: ', { bold: true, italics: true, size: BODY_FONT_SIZE })],
      indentLeftTwips: 160,
    })
  );

  if (pt.examples.length > 0) {
    children.push(
      new Paragraph({
        indent: { left: 160 },
        spacing: { before: 40, after: 20 },
        children: [textRun('1. Ví dụ minh họa mẫu:', { bold: true, size: BODY_FONT_SIZE })],
      })
    );
    pt.examples.forEach((ex) => {
      children.push(
        ...buildRichMathParagraphs(ex.prompt, {
          prefixRuns: [textRun(`Ví dụ ${ex.orderNumber} (${ex.level}): `, { bold: true, size: BODY_FONT_SIZE })],
          indentLeftTwips: 220,
        }),
        ...buildRichMathParagraphs(ex.detailedSolution, {
          prefixRuns: [textRun('Lời giải chi tiết: ', { bold: true, italics: true, size: BODY_FONT_SIZE, color: '065F46' })],
          indentLeftTwips: 260,
        })
      );
    });
  }

  if (pt.practiceExercises.length > 0) {
    children.push(
      new Paragraph({
        indent: { left: 160 },
        spacing: { before: 50, after: 20 },
        children: [textRun('2. Bài tập rèn luyện theo dạng & hướng dẫn giải cho giáo viên:', { bold: true, size: BODY_FONT_SIZE })],
      })
    );
    pt.practiceExercises.forEach((ex) => {
      children.push(
        ...buildRichMathParagraphs(ex.prompt, {
          prefixRuns: [textRun(`Bài ${ex.orderNumber} [${ex.level}]: `, { bold: true, size: BODY_FONT_SIZE })],
          indentLeftTwips: 220,
        }),
        ...buildRichMathParagraphs(ex.detailedSolution, {
          prefixRuns: [textRun('Đáp án & Lời giải chi tiết: ', { bold: true, italics: true, size: BODY_FONT_SIZE, color: '0F766E' })],
          indentLeftTwips: 260,
        })
      );
    });
  }
}

function appendTutoringPeriodToDocx(
  children: Array<Paragraph | Table>,
  period: TutoringPeriodPlan
): void {
  const roleLabel =
    period.periodRole === 'theory_basic'
      ? 'Lý thuyết & Cơ bản'
      : period.periodRole === 'problem_types_practice'
      ? 'Phân dạng & Luyện tập'
      : 'Vận dụng – Ôn thi & Đánh giá';
  const nlsTag =
    period.hasDigitalIntegration && period.digitalCompetencyTag
      ? ` [NLS: ${period.digitalCompetencyTag}]`
      : '';

  children.push(
    ...buildRichMathParagraphs(period.periodTitle, {
      suffixRuns: [
        textRun(` (${period.durationMinutes} phút)`, {
          bold: true,
          size: BODY_FONT_SIZE,
          color: '1E3A8A',
        }),
        textRun(` [${roleLabel}]${nlsTag}`, {
          italics: true,
          size: 22,
          color: '475569',
        }),
      ],
      bold: true,
      size: BODY_FONT_SIZE,
      color: '1E3A8A',
      before: 120,
      after: 35,
    }),
    ...buildRichMathParagraphs(period.focusSummary, {
      prefixRuns: [textRun('Trọng tâm tiết học: ', { bold: true, size: BODY_FONT_SIZE })],
      indentLeftTwips: 140,
    })
  );

  // Bảng hoạt động 2 cột (GV - HS) gọn chuẩn A4
  const widths = reconcileExactWidths([4677, 4677], LESSON_PLAN_USABLE_WIDTH_TWIPS, 1);
  children.push(
    new Table({
      width: { size: LESSON_PLAN_USABLE_WIDTH_TWIPS, type: WidthType.DXA },
      columnWidths: widths,
      layout: TableLayoutType.FIXED,
      borders: CELL_BORDERS,
      rows: [
        new TableRow({
          tableHeader: true,
          cantSplit: true,
          children: [
            makeTableCell({
              widthTwips: widths[0],
              fill: 'F1F5F9',
              children: [
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  children: [textRun('HOẠT ĐỘNG CỦA GIÁO VIÊN', { bold: true, size: SMALL_TABLE_FONT_SIZE })],
                }),
              ],
            }),
            makeTableCell({
              widthTwips: widths[1],
              fill: 'F1F5F9',
              children: [
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  children: [textRun('HOẠT ĐỘNG CỦA HỌC SINH', { bold: true, size: SMALL_TABLE_FONT_SIZE })],
                }),
              ],
            }),
          ],
        }),
        new TableRow({
          children: [
            makeTableCell({
              widthTwips: widths[0],
              children: buildRichMathParagraphs(period.teacherActivity, {
                size: SMALL_TABLE_FONT_SIZE,
                before: 25,
                after: 25,
              }),
            }),
            makeTableCell({
              widthTwips: widths[1],
              children: buildRichMathParagraphs(period.studentActivity, {
                size: SMALL_TABLE_FONT_SIZE,
                before: 25,
                after: 25,
              }),
            }),
          ],
        }),
      ],
    })
  );

  if (period.inclusiveSupport) {
    children.push(
      ...buildRichMathParagraphs(period.inclusiveSupport, {
        prefixRuns: [textRun(`Điều chỉnh hỗ trợ HS hòa nhập (Tiết ${period.periodNumber}): `, { bold: true, italics: true, size: BODY_FONT_SIZE, color: '0F766E' })],
        indentLeftTwips: 140,
      })
    );
  }

  if (period.examples.length > 0) {
    children.push(
      new Paragraph({
        indent: { left: 140 },
        spacing: { before: 60, after: 20 },
        children: [textRun(`Ví dụ minh họa mẫu (Tiết ${period.periodNumber}):`, { bold: true, size: BODY_FONT_SIZE })],
      })
    );
    period.examples.forEach((ex) => {
      children.push(
        ...buildRichMathParagraphs(ex.prompt, {
          prefixRuns: [textRun(`Ví dụ ${ex.orderNumber} (${ex.level}): `, { bold: true, size: BODY_FONT_SIZE })],
          indentLeftTwips: 200,
        }),
        ...buildRichMathParagraphs(ex.detailedSolution, {
          prefixRuns: [textRun('Lời giải chi tiết: ', { bold: true, italics: true, size: BODY_FONT_SIZE, color: '065F46' })],
          indentLeftTwips: 240,
        })
      );
    });
  }

  if (period.problemTypes && period.problemTypes.length > 0) {
    period.problemTypes.forEach((pt) => appendTutoringProblemGroupToDocx(children, pt));
  }

  if (period.exercises.length > 0) {
    children.push(
      new Paragraph({
        indent: { left: 140 },
        spacing: { before: 60, after: 20 },
        children: [textRun(`Hệ thống bài tập Tiết ${period.periodNumber} & Đáp án giải chi tiết:`, { bold: true, size: BODY_FONT_SIZE })],
      })
    );
    period.exercises.forEach((ex) => {
      children.push(
        ...buildRichMathParagraphs(ex.prompt, {
          prefixRuns: [textRun(`Bài ${ex.orderNumber} [${ex.level}]: `, { bold: true, size: BODY_FONT_SIZE })],
          indentLeftTwips: 200,
        }),
        ...buildRichMathParagraphs(ex.detailedSolution, {
          prefixRuns: [textRun('Đáp án & Hướng dẫn giải: ', { bold: true, italics: true, size: BODY_FONT_SIZE, color: '0F766E' })],
          indentLeftTwips: 240,
        })
      );
    });
  }

  if (period.assessmentAndHomework) {
    children.push(
      ...buildRichMathParagraphs(period.assessmentAndHomework, {
        prefixRuns: [textRun('Kiểm tra đánh giá cuối buổi & Dặn dò tự luyện: ', { bold: true, size: BODY_FONT_SIZE, color: '92400E' })],
        indentLeftTwips: 140,
      })
    );
  }
}

function appendTutoringSessionWorksheetToDocx(
  children: Array<Paragraph | Table>,
  session: TutoringSessionDocument,
  pageBreakBefore: boolean
): void {
  children.push(
    new Paragraph({
      ...(pageBreakBefore ? { pageBreakBefore: true } : {}),
      alignment: AlignmentType.CENTER,
      spacing: { before: 60, after: 30 },
      children: [textRun(session.worksheet.title.toUpperCase(), { bold: true, size: 28 })],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 10, after: 30 },
      children: [
        textRun(
          `Buổi ${session.sessionNumber} (${session.periodsPerSession} tiết · ${session.durationMinutes} phút) – Họ và tên HS: ........................................ Lớp: .........`,
          { italics: true, size: 24 }
        ),
      ],
    })
  );

  if (session.worksheet.instructions) {
    children.push(
      ...buildRichMathParagraphs(session.worksheet.instructions, {
        italics: true,
        before: 10,
        after: 50,
      })
    );
  }

  let lastSection = '';
  session.worksheet.questions.forEach((q) => {
    const secLabel = (q.sectionTag || '').trim();
    if (secLabel && secLabel !== lastSection) {
      lastSection = secLabel;
      children.push(
        new Paragraph({
          spacing: { before: 70, after: 25 },
          children: [textRun(secLabel, { bold: true, size: BODY_FONT_SIZE, color: '1E3A8A' })],
        })
      );
    }
    children.push(
      ...buildRichMathParagraphs(q.prompt, {
        prefixRuns: [textRun(`Câu ${q.orderNumber} [${q.levelTag}]: `, { bold: true, size: BODY_FONT_SIZE })],
        before: 25,
        after: 40,
      })
    );
  });
}

function appendTutoringSessionToDocx(
  children: Array<Paragraph | Table>,
  session: TutoringSessionDocument,
  options?: { pageBreakBefore?: boolean }
): void {
  const nlsTag =
    session.hasDigitalIntegration && session.digitalCompetencyTag
      ? ` [Tích hợp NLS: ${session.digitalCompetencyTag}]`
      : session.hasDigitalIntegration
      ? ' [Có tích hợp NLS]'
      : ' [Dạy thêm trực tiếp]';

  children.push(
    ...buildRichMathParagraphs(session.sessionTitle, {
      pageBreakBefore: options?.pageBreakBefore,
      prefixRuns: [
        textRun(`BUỔI ${session.sessionNumber}: `, {
          bold: true,
          size: 26,
          color: '065F46',
        }),
      ],
      suffixRuns: [
        textRun(` (${session.periodsPerSession} TIẾT – ${session.durationMinutes} PHÚT)`, {
          bold: true,
          size: 26,
          color: '065F46',
        }),
        textRun(nlsTag, {
          italics: true,
          size: 22,
          color: session.hasDigitalIntegration ? '1D4ED8' : '475569',
        }),
      ],
      bold: true,
      size: 26,
      color: '065F46',
      before: 140,
      after: 40,
    })
  );

  if (session.curriculumStrand) {
    children.push(
      ...buildRichMathParagraphs(session.curriculumStrand, {
        prefixRuns: [textRun('Mạch kiến thức SGK Kết nối tri thức: ', { bold: true, size: BODY_FONT_SIZE })],
        indentLeftTwips: 140,
      })
    );
  }
  if (session.targetAudience) {
    children.push(
      ...buildRichMathParagraphs(session.targetAudience, {
        prefixRuns: [textRun('Đối tượng / Định hướng lớp học: ', { bold: true, italics: true, size: BODY_FONT_SIZE })],
        indentLeftTwips: 140,
      })
    );
  }
  if (session.localContextNote) {
    children.push(
      ...buildRichMathParagraphs(session.localContextNote, {
        prefixRuns: [textRun('Gắn thực tiễn địa phương: ', { bold: true, italics: true, size: BODY_FONT_SIZE, color: '047857' })],
        indentLeftTwips: 140,
      })
    );
  }
  if (session.inclusiveSupport) {
    children.push(
      ...buildRichMathParagraphs(session.inclusiveSupport, {
        prefixRuns: [textRun('Điều chỉnh hỗ trợ HS hòa nhập: ', { bold: true, italics: true, size: BODY_FONT_SIZE, color: '0F766E' })],
        indentLeftTwips: 140,
      })
    );
  }

  // I. Mục tiêu
  children.push(
    new Paragraph({
      spacing: { before: 100, after: 40 },
      children: [textRun('I. MỤC TIÊU BUỔI HỌC', { bold: true, size: BODY_FONT_SIZE })],
    })
  );
  if (session.knowledgeObjectives?.length || session.competencyObjectives?.length || session.qualityObjectives?.length) {
    if (session.knowledgeObjectives?.length) {
      children.push(new Paragraph({ indent: { left: 160 }, children: [textRun('1. Về kiến thức:', { bold: true, size: BODY_FONT_SIZE })] }));
      session.knowledgeObjectives.forEach((obj) => children.push(...buildRichMathParagraphs(`- ${obj}`, { indentLeftTwips: 240 })));
    }
    if (session.competencyObjectives?.length) {
      children.push(new Paragraph({ indent: { left: 160 }, children: [textRun('2. Về kĩ năng / năng lực:', { bold: true, size: BODY_FONT_SIZE })] }));
      session.competencyObjectives.forEach((obj) => children.push(...buildRichMathParagraphs(`- ${obj}`, { indentLeftTwips: 240 })));
    }
    if (session.qualityObjectives?.length) {
      children.push(new Paragraph({ indent: { left: 160 }, children: [textRun('3. Về phẩm chất:', { bold: true, size: BODY_FONT_SIZE })] }));
      session.qualityObjectives.forEach((obj) => children.push(...buildRichMathParagraphs(`- ${obj}`, { indentLeftTwips: 240 })));
    }
  } else {
    session.objectives.forEach((obj) => {
      children.push(...buildRichMathParagraphs(`- ${obj}`, { indentLeftTwips: 200 }));
    });
  }

  // II. Tóm tắt kiến thức trọng tâm & lỗi sai hay gặp
  children.push(
    new Paragraph({
      spacing: { before: 100, after: 40 },
      children: [textRun('II. TÓM TẮT KIẾN THỨC & LƯU Ý SAI LẦM THƯỜNG GẶP', { bold: true, size: BODY_FONT_SIZE })],
    })
  );
  session.coreKnowledgeSummary.forEach((item) => {
    children.push(...buildRichMathParagraphs(`- ${item}`, { indentLeftTwips: 200 }));
  });
  if (session.commonMistakes && session.commonMistakes.length > 0) {
    children.push(
      new Paragraph({
        indent: { left: 160 },
        spacing: { before: 40, after: 20 },
        children: [textRun('Sai lầm học sinh thường gặp cần khắc phục:', { bold: true, italics: true, size: BODY_FONT_SIZE, color: '991B1B' })],
      })
    );
    session.commonMistakes.forEach((m) => {
      children.push(...buildRichMathParagraphs(`• ${m}`, { indentLeftTwips: 240 }));
    });
  }

  // III. Tiến trình chi tiết theo từng tiết (Tiết 1, Tiết 2, Tiết 3...)
  children.push(
    new Paragraph({
      spacing: { before: 110, after: 40 },
      children: [
        textRun(`III. KẾ HOẠCH DẠY HỌC CHI TIẾT THEO ${session.periods.length} TIẾT`, {
          bold: true,
          size: BODY_FONT_SIZE,
        }),
      ],
    })
  );

  if (session.periods.length > 0) {
    session.periods.forEach((period) => appendTutoringPeriodToDocx(children, period));
  } else {
    session.problemTypes.forEach((pt) => appendTutoringProblemGroupToDocx(children, pt));
  }

  // Phiếu bài tập tự luyện riêng biệt in phát cho HS (trang mới, không chứa đáp án)
  appendTutoringSessionWorksheetToDocx(children, session, true);
}

export async function generateTutoringCollectionDocxBuffer(
  rawCollection: TutoringCollectionDocument,
  targetSessionNumber?: number,
  worksheetOnly = false
): Promise<Buffer> {
  const collection = normalizeTutoringCollection(rawCollection);
  const selectedSessions =
    typeof targetSessionNumber === 'number' && targetSessionNumber >= 1
      ? collection.sessions.filter((s) => s.sessionNumber === targetSessionNumber)
      : collection.sessions;
  const sessionsToRender = selectedSessions.length > 0 ? selectedSessions : collection.sessions;

  const headerStub = normalizeLessonPlan5512({
    schoolName: collection.schoolName,
    departmentName: collection.departmentName,
    teacherName: collection.teacherName,
    subject: collection.subject,
    grade: collection.grade,
    educationLevel: collection.educationLevel,
    title: collection.title,
  });

  if (worksheetOnly) {
    const wsChildren: Array<Paragraph | Table> = [
      buildAdminHeaderTable(headerStub),
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 140, after: 30 },
        children: [
          textRun(
            targetSessionNumber
              ? `PHIẾU BÀI TẬP TỰ LUYỆN DẠY THÊM – BUỔI ${targetSessionNumber}`
              : `TẬP PHIẾU BÀI TẬP DẠY THÊM (${sessionsToRender.length} BUỔI · IN PHÁT HỌC SINH)`,
            { bold: true, size: 28 }
          ),
        ],
      }),
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 10, after: 70 },
        children: [
          textRun(
            `Môn ${collection.subject} – Lớp ${collection.grade} (${collection.educationLevel}) · Bộ sách ${collection.bookSeries}`,
            { italics: true, size: BODY_FONT_SIZE }
          ),
        ],
      }),
    ];
    sessionsToRender.forEach((session, idx) => {
      appendTutoringSessionWorksheetToDocx(wsChildren, session, idx > 0);
    });
    return packChildrenToA4Docx(`${collection.title} - Phiếu Bài Tập`, wsChildren);
  }

  const children: Array<Paragraph | Table> = [
    buildAdminHeaderTable(headerStub),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 150, after: 30 },
      children: [
        textRun(
          targetSessionNumber
            ? `GIÁO ÁN DẠY THÊM / BỒI DƯỠNG – BUỔI ${targetSessionNumber} (${collection.periodsPerSession} TIẾT)`
            : `KẾ HOẠCH DẠY THÊM / ÔN TẬP THEO BUỔI (${sessionsToRender.length} BUỔI × ${collection.periodsPerSession} TIẾT/BUỔI)`,
          { bold: true, size: 28 }
        ),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 10, after: 20 },
      children: [textRun(collection.title.toUpperCase(), { bold: true, size: 26 })],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 10, after: 80 },
      children: [
        textRun(
          `Môn ${collection.subject} – Lớp ${collection.grade} (${collection.educationLevel}) · Quy mô: ${collection.periodsPerSession} tiết (${collection.minutesPerSession} phút/buổi) · Bộ sách: ${collection.bookSeries}`,
          { italics: true, size: BODY_FONT_SIZE }
        ),
      ],
    }),
  ];

  if (!targetSessionNumber && sessionsToRender.length > 1) {
    const widths = reconcileExactWidths([900, 4454, 1500, 2500], LESSON_PLAN_USABLE_WIDTH_TWIPS, 1);
    const fillHead = 'E2E8F0';
    children.push(
      new Table({
        width: { size: LESSON_PLAN_USABLE_WIDTH_TWIPS, type: WidthType.DXA },
        columnWidths: widths,
        layout: TableLayoutType.FIXED,
        borders: CELL_BORDERS,
        rows: [
          new TableRow({
            tableHeader: true,
            cantSplit: true,
            children: [
              makeTableCell({
                widthTwips: widths[0],
                fill: fillHead,
                children: [
                  new Paragraph({
                    alignment: AlignmentType.CENTER,
                    children: [textRun('Buổi', { bold: true, size: SMALL_TABLE_FONT_SIZE })],
                  }),
                ],
              }),
              makeTableCell({
                widthTwips: widths[1],
                fill: fillHead,
                children: [
                  new Paragraph({
                    alignment: AlignmentType.CENTER,
                    children: [textRun('Chủ đề / Nội dung trọng tâm', { bold: true, size: SMALL_TABLE_FONT_SIZE })],
                  }),
                ],
              }),
              makeTableCell({
                widthTwips: widths[2],
                fill: fillHead,
                children: [
                  new Paragraph({
                    alignment: AlignmentType.CENTER,
                    children: [textRun('Quy mô', { bold: true, size: SMALL_TABLE_FONT_SIZE })],
                  }),
                ],
              }),
              makeTableCell({
                widthTwips: widths[3],
                fill: fillHead,
                children: [
                  new Paragraph({
                    alignment: AlignmentType.CENTER,
                    children: [textRun('Số tiết & Phiếu BT', { bold: true, size: SMALL_TABLE_FONT_SIZE })],
                  }),
                ],
              }),
            ],
          }),
          ...sessionsToRender.map(
            (s) =>
              new TableRow({
                cantSplit: true,
                children: [
                  makeTableCell({
                    widthTwips: widths[0],
                    children: [
                      new Paragraph({
                        alignment: AlignmentType.CENTER,
                        children: [textRun(`Buổi ${s.sessionNumber}`, { bold: true, size: SMALL_TABLE_FONT_SIZE })],
                      }),
                    ],
                  }),
                  makeTableCell({
                    widthTwips: widths[1],
                    children: buildRichMathParagraphs(s.sessionTitle, {
                      size: SMALL_TABLE_FONT_SIZE,
                      before: 20,
                      after: 20,
                    }),
                  }),
                  makeTableCell({
                    widthTwips: widths[2],
                    children: [
                      new Paragraph({
                        alignment: AlignmentType.CENTER,
                        children: [textRun(`${s.periodsPerSession} tiết (${s.durationMinutes}p)`, { size: SMALL_TABLE_FONT_SIZE })],
                      }),
                    ],
                  }),
                  makeTableCell({
                    widthTwips: widths[3],
                    children: [
                      new Paragraph({
                        children: [
                          textRun(`${s.problemTypes.length} dạng · ${s.worksheet.questions.length} câu phiếu`, {
                            size: SMALL_TABLE_FONT_SIZE,
                          }),
                        ],
                      }),
                    ],
                  }),
                ],
              })
          ),
        ],
      })
    );
  }

  sessionsToRender.forEach((session, idx) => {
    appendTutoringSessionToDocx(children, session, {
      pageBreakBefore: idx > 0 || (!targetSessionNumber && sessionsToRender.length > 1),
    });
  });

  return packChildrenToA4Docx(collection.title, children);
}
