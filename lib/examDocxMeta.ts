export type DocxExportMode = 'full' | 'exam_only' | 'answers_only';
export type DocxMathFormat = 'omml' | 'mathtype';

export interface ExamDocxExportOptions {
  mathFormat?: DocxMathFormat;
}

export function buildSafeDocxFilename(
  title: string,
  mode: DocxExportMode,
  mathFormat: DocxMathFormat = 'omml'
): string {
  const ascii = (title || 'de-thi')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase()
    .slice(0, 64);

  const modeSuffix =
    mode === 'exam_only' ? '-de-thi' : mode === 'answers_only' ? '-dap-an-giai-chi-tiet' : '';
  const mathSuffix = mathFormat === 'mathtype' ? '-mathtype' : '';
  return `${ascii || 'de-thi'}${modeSuffix}${mathSuffix}.docx`;
}
