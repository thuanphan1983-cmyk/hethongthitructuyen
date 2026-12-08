'use client';

import React, { useMemo, useState } from 'react';
import katex from 'katex';
import 'katex/contrib/mhchem';
import { ZoomIn } from 'lucide-react';
import { FigureLightboxModal } from './QuestionFigure';
import {
  formatLatexExpressionForVN,
  formatMathForVN,
  getOptionColumnCount,
  getVisibleTextLength,
  hasQuestionTable,
  isVariationTableModel,
  normalizeQuestionContent,
  parseHtmlTable,
  parseMarkdownTable,
  splitContentIntoBlocks,
  splitMarkdownTableRow,
  tokenizeMathText,
  type ParsedTableCell,
  type ParsedTableModel,
  type ParsedTableRow,
} from '@/lib/questionContent';

export {
  formatLatexExpressionForVN,
  formatMathForVN,
  getOptionColumnCount,
  getVisibleTextLength,
  hasQuestionTable,
  normalizeQuestionContent,
  parseHtmlTable,
  parseMarkdownTable,
  splitContentIntoBlocks,
  splitMarkdownTableRow,
  tokenizeMathText,
};
export type { ParsedTableCell, ParsedTableModel, ParsedTableRow };

function isSafeInlineImageSrc(src: string): boolean {
  const s = src.trim();
  return (
    /^https?:\/\//i.test(s) ||
    /^data:image\/(png|jpeg|jpg|webp|gif);base64,/i.test(s)
  );
}

function InlineZoomableImage({ src, alt }: { src: string; alt: string }) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <span
        role="button"
        tabIndex={0}
        onClick={(e) => {
          e.stopPropagation();
          e.preventDefault();
          setOpen(true);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            e.stopPropagation();
            setOpen(true);
          }
        }}
        title="Bấm vào hình để phóng to"
        className="question-figure-frame group relative cursor-zoom-in transition-shadow hover:border-blue-300 hover:shadow-md"
      >
        <img src={src} alt={alt} className="question-figure-img rounded" />
        <span className="pointer-events-none absolute right-1.5 bottom-1.5 inline-flex items-center gap-1 rounded bg-slate-900/70 px-1.5 py-0.5 text-[10px] font-medium text-white opacity-0 transition-opacity group-hover:opacity-100">
          <ZoomIn className="h-3 w-3" />
          <span>Phóng to</span>
        </span>
      </span>
      {open && (
        <FigureLightboxModal
          imageUrl={src}
          alt={alt}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}

function renderTextWithFormatting(text: string, keyPrefix: string): React.ReactNode[] {
  const unescaped = text.replace(/\\\$/g, '$');
  const lines = unescaped.split('\n');
  const nodes: React.ReactNode[] = [];

  lines.forEach((line, lineIdx) => {
    const segmentParts = line.split(
      /(<img\b[^>]*\/?>|<u>[\s\S]*?<\/u>|\*\*[^*]+\*\*)/gi
    );
    segmentParts.forEach((part, partIdx) => {
      if (/^<img\b/i.test(part)) {
        const srcMatch = part.match(/\bsrc\s*=\s*(?:"([^"]+)"|'([^']+)')/i);
        const rawSrc = srcMatch ? srcMatch[1] || srcMatch[2] || '' : '';
        if (isSafeInlineImageSrc(rawSrc)) {
          const altMatch = part.match(/\balt\s*=\s*(?:"([^"]+)"|'([^']+)')/i);
          const altText = altMatch
            ? altMatch[1] || altMatch[2] || 'Hình minh họa'
            : 'Hình minh họa';
          nodes.push(
            <InlineZoomableImage
              key={`${keyPrefix}-img-${lineIdx}-${partIdx}`}
              src={rawSrc}
              alt={altText}
            />
          );
        }
        return;
      }

      if (/^<u>[\s\S]*<\/u>$/i.test(part)) {
        nodes.push(
          <u
            key={`${keyPrefix}-u-${lineIdx}-${partIdx}`}
            className="underline decoration-2 underline-offset-2 font-medium"
          >
            {part.slice(3, -4)}
          </u>
        );
        return;
      }

      if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
        nodes.push(
          <strong
            key={`${keyPrefix}-${lineIdx}-${partIdx}`}
            className="font-semibold text-slate-900"
          >
            {part.slice(2, -2)}
          </strong>
        );
      } else if (part) {
        nodes.push(
          <React.Fragment key={`${keyPrefix}-${lineIdx}-${partIdx}`}>{part}</React.Fragment>
        );
      }
    });

    if (lineIdx < lines.length - 1) {
      nodes.push(<br key={`${keyPrefix}-br-${lineIdx}`} />);
    }
  });

  return nodes;
}

function renderMathProseSegment(content: string, keyPrefix: string) {
  const tokens = tokenizeMathText(content);
  return tokens.map((token, index) => {
    if (token.type === 'text') {
      return (
        <React.Fragment key={`${keyPrefix}-t-${index}`}>
          {renderTextWithFormatting(token.content, `${keyPrefix}-t-${index}`)}
        </React.Fragment>
      );
    }

    const isDisplay = token.type === 'display-math';
    const vnLatex = formatLatexExpressionForVN(token.content);
    let html = '';
    try {
      html = katex.renderToString(vnLatex, {
        displayMode: isDisplay,
        throwOnError: false,
        strict: false,
        trust: false,
      });
    } catch {
      html = vnLatex;
    }

    if (isDisplay) {
      return (
        <div
          key={`${keyPrefix}-dm-${index}`}
          className="my-1.5 overflow-x-auto"
          dangerouslySetInnerHTML={{ __html: html }}
        />
      );
    }

    return (
      <span
        key={`${keyPrefix}-im-${index}`}
        className="inline-block align-baseline mx-0.5"
        dangerouslySetInnerHTML={{ __html: html }}
      />
    );
  });
}

export function getOptionsGridClass(options: Array<{ text: string }>): string {
  const cols = getOptionColumnCount(options);
  if (cols === 4) {
    return 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5';
  }
  if (cols === 2) {
    return 'grid grid-cols-1 sm:grid-cols-2 gap-2.5';
  }
  return 'grid grid-cols-1 gap-2.5';
}

interface MathRendererProps {
  content: string;
  className?: string;
  inline?: boolean;
  stripVariationTables?: boolean;
}

export function MathRenderer({
  content,
  className = '',
  inline = false,
  stripVariationTables = false,
}: MathRendererProps) {
  const blocks = useMemo(() => {
    const normalized = formatMathForVN(
      normalizeQuestionContent(content || '', {
        stripAllImages: !inline,
      })
    );
    if (inline) {
      return [{ type: 'prose' as const, content: normalized }];
    }
    const parsedBlocks = splitContentIntoBlocks(normalized);
    if (!stripVariationTables) {
      return parsedBlocks;
    }
    return parsedBlocks.filter(
      (b) => !(b.type === 'table' && isVariationTableModel(b.table))
    );
  }, [content, inline, stripVariationTables]);

  const Wrapper = inline ? 'span' : 'div';

  return (
    <Wrapper className={`math-prose leading-relaxed break-words ${className}`}>
      {blocks.map((block, bIdx) => {
        if (block.type === 'prose') {
          return (
            <React.Fragment key={`b-${bIdx}`}>
              {renderMathProseSegment(block.content, `b-${bIdx}`)}
            </React.Fragment>
          );
        }

        const headerRows = block.table.rows.filter((r) => r.inHeader);
        const bodyRows = block.table.rows.filter((r) => !r.inHeader);

        return (
          <div key={`tbl-${bIdx}`} className="math-table-wrap">
            <table>
              {headerRows.length > 0 && (
                <thead>
                  {headerRows.map((row, rIdx) => (
                    <tr key={`hr-${rIdx}`}>
                      {row.cells.map((cell, cIdx) => {
                        const Tag = cell.isHeader ? 'th' : 'td';
                        const cellStyle =
                          cell.bgColor || cell.textColor
                            ? {
                                ...(cell.bgColor ? { backgroundColor: cell.bgColor } : {}),
                                ...(cell.textColor ? { color: cell.textColor } : {}),
                              }
                            : undefined;
                        return (
                          <Tag
                            key={`hc-${cIdx}`}
                            colSpan={cell.colSpan > 1 ? cell.colSpan : undefined}
                            rowSpan={cell.rowSpan > 1 ? cell.rowSpan : undefined}
                            style={cellStyle}
                          >
                            {renderMathProseSegment(cell.content, `tbl-${bIdx}-h-${rIdx}-${cIdx}`)}
                          </Tag>
                        );
                      })}
                    </tr>
                  ))}
                </thead>
              )}
              {bodyRows.length > 0 && (
                <tbody>
                  {bodyRows.map((row, rIdx) => (
                    <tr key={`br-${rIdx}`}>
                      {row.cells.map((cell, cIdx) => {
                        const Tag = cell.isHeader ? 'th' : 'td';
                        const cellStyle =
                          cell.bgColor || cell.textColor
                            ? {
                                ...(cell.bgColor ? { backgroundColor: cell.bgColor } : {}),
                                ...(cell.textColor ? { color: cell.textColor } : {}),
                              }
                            : undefined;
                        return (
                          <Tag
                            key={`bc-${cIdx}`}
                            colSpan={cell.colSpan > 1 ? cell.colSpan : undefined}
                            rowSpan={cell.rowSpan > 1 ? cell.rowSpan : undefined}
                            style={cellStyle}
                          >
                            {renderMathProseSegment(cell.content, `tbl-${bIdx}-b-${rIdx}-${cIdx}`)}
                          </Tag>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              )}
            </table>
          </div>
        );
      })}
    </Wrapper>
  );
}

/**
 * Hàm dùng chung cho cả màn hình xem trước của Giáo viên và phòng thi của Học sinh:
 * chuẩn hóa ký tự `\n` bị escape, parse bảng số liệu Markdown/HTML sang thẻ <table> chuẩn
 * và render công thức toán KaTeX bên trong văn bản lẫn từng ô bảng.
 */
export function renderQuestionContent(
  text: string,
  options?: { className?: string; inline?: boolean; stripVariationTables?: boolean }
): React.ReactElement {
  return (
    <MathRenderer
      content={text}
      className={options?.className}
      inline={options?.inline}
      stripVariationTables={options?.stripVariationTables}
    />
  );
}
