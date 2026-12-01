'use client';

import React, { useMemo, useState } from 'react';
import katex from 'katex';
import { ZoomIn } from 'lucide-react';
import { FigureLightboxModal } from './QuestionFigure';

type MathToken =
  | { type: 'text'; content: string }
  | { type: 'inline-math'; content: string }
  | { type: 'display-math'; content: string };

export interface ParsedTableCell {
  isHeader: boolean;
  colSpan: number;
  rowSpan: number;
  content: string;
}

export interface ParsedTableRow {
  inHeader: boolean;
  cells: ParsedTableCell[];
}

export interface ParsedTableModel {
  rows: ParsedTableRow[];
}

type ContentBlock =
  | { type: 'prose'; content: string }
  | { type: 'table'; table: ParsedTableModel };

function isSafeInlineImageSrc(src: string): boolean {
  const s = src.trim();
  return (
    /^https?:\/\//i.test(s) ||
    /^data:image\/(png|jpeg|jpg|webp|gif);base64,/i.test(s)
  );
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

      cells.push({
        isHeader: tag === 'th' || inThead,
        colSpan,
        rowSpan,
        content: cleanHtmlCellContent(inner),
      });
    }

    if (cells.length > 0) {
      rows.push({
        inHeader: inThead || cells.every((c) => c.isHeader),
        cells,
      });
    }
  }

  return rows.length > 0 ? { rows } : null;
}

const MARKDOWN_DIVIDER_RE =
  /^\s*\|?(?:\s*:?-{2,}:?\s*\|)+(?:\s*:?-{2,}:?\s*)?\|?\s*$/;

const MARKDOWN_ROW_RE = /^\s*\|.+\|\s*$/;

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

export function parseMarkdownTable(lines: string[]): ParsedTableModel | null {
  if (lines.length < 2) return null;
  const hasDivider = MARKDOWN_DIVIDER_RE.test(lines[1]);
  const rows: ParsedTableRow[] = [];

  lines.forEach((line, idx) => {
    if (hasDivider && idx === 1) return;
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

  return rows.length > 0 ? { rows } : null;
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
      MARKDOWN_ROW_RE.test(line) &&
      typeof nextLine === 'string' &&
      MARKDOWN_DIVIDER_RE.test(nextLine);
    const startsWithConsecutivePipeRows =
      /^\s*\|(?:[^|\n]+\|){2,}\s*$/.test(line) &&
      typeof nextLine === 'string' &&
      /^\s*\|(?:[^|\n]+\|){2,}\s*$/.test(nextLine);

    if (startsWithDividerTable || startsWithConsecutivePipeRows) {
      flushProse();
      const tableLines: string[] = [line];
      let j = i + 1;
      while (j < lines.length) {
        const candidate = lines[j];
        if (MARKDOWN_ROW_RE.test(candidate) || (j === i + 1 && MARKDOWN_DIVIDER_RE.test(candidate))) {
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

export function splitContentIntoBlocks(input: string): ContentBlock[] {
  if (!input) return [];

  const blocks: ContentBlock[] = [];
  const htmlTableRe = /<table\b[^>]*>[\s\S]*?<\/table>/gi;
  let lastIdx = 0;
  let match: RegExpExecArray | null;

  while ((match = htmlTableRe.exec(input)) !== null) {
    if (match.index > lastIdx) {
      blocks.push(...splitProseSegmentIntoMarkdownTables(input.slice(lastIdx, match.index)));
    }
    const parsedTable = parseHtmlTable(match[0]);
    if (parsedTable) {
      blocks.push({ type: 'table', table: parsedTable });
    } else {
      blocks.push(...splitProseSegmentIntoMarkdownTables(match[0]));
    }
    lastIdx = htmlTableRe.lastIndex;
  }

  if (lastIdx < input.length) {
    blocks.push(...splitProseSegmentIntoMarkdownTables(input.slice(lastIdx)));
  }

  return blocks;
}

/**
 * Tách chuỗi văn bản tiếng Việt có xen lẫn công thức Toán LaTeX:
 * - Display math: $$...$$ hoặc \[...\]
 * - Inline math: $...$ hoặc \(...\)
 * - Giữ nguyên ký hiệu tiền tệ escape \$
 */
function tokenizeMathText(input: string): MathToken[] {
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
    const segmentParts = line.split(/(<img\b[^>]*\/?>|\*\*[^*]+\*\*)/gi);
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
          return;
        }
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
    let html = '';
    try {
      html = katex.renderToString(token.content, {
        displayMode: isDisplay,
        throwOnError: false,
        strict: false,
        trust: false,
      });
    } catch {
      html = token.content;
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

export function getVisibleTextLength(text: string): number {
  if (/<table\b/i.test(text) || /^\s*\|.+\|/m.test(text)) {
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

export function getOptionsGridClass(options: Array<{ text: string }>): string {
  const maxLen = options.reduce(
    (max, opt) => Math.max(max, getVisibleTextLength(opt.text || '')),
    0
  );
  if (maxLen <= 16) {
    return 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5';
  }
  if (maxLen <= 50) {
    return 'grid grid-cols-1 sm:grid-cols-2 gap-2.5';
  }
  return 'grid grid-cols-1 gap-2.5';
}

interface MathRendererProps {
  content: string;
  className?: string;
  inline?: boolean;
}

export function MathRenderer({
  content,
  className = '',
  inline = false,
}: MathRendererProps) {
  const blocks = useMemo(() => {
    if (inline) {
      return [{ type: 'prose' as const, content: content || '' }];
    }
    return splitContentIntoBlocks(content || '');
  }, [content, inline]);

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
                        return (
                          <Tag
                            key={`hc-${cIdx}`}
                            colSpan={cell.colSpan > 1 ? cell.colSpan : undefined}
                            rowSpan={cell.rowSpan > 1 ? cell.rowSpan : undefined}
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
                        return (
                          <Tag
                            key={`bc-${cIdx}`}
                            colSpan={cell.colSpan > 1 ? cell.colSpan : undefined}
                            rowSpan={cell.rowSpan > 1 ? cell.rowSpan : undefined}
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
