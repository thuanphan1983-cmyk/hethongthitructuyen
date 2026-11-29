'use client';

import React, { useMemo } from 'react';
import katex from 'katex';

type MathToken =
  | { type: 'text'; content: string }
  | { type: 'inline-math'; content: string }
  | { type: 'display-math'; content: string };

/**
 * Tách chuỗi văn bản tiếng Việt có xen lẫn công thức Toán LaTeX:
 * - Display math: $$...$$ hoặc \[...\]
 * - Inline math: $...$ hoặc \(...\)
 * - Giữ nguyên ký hiệu tiền tệ escape \$
 */
function tokenizeMathText(input: string): MathToken[] {
  if (!input) return [];

  const tokens: MathToken[] = [];
  const pattern = /(\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)|(?<!\\)\$(?!\$)(?:\\.|[^$\\])+\$)/g;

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

function renderTextWithFormatting(text: string, keyPrefix: string): React.ReactNode[] {
  const unescaped = text.replace(/\\\$/g, '$');
  const lines = unescaped.split('\n');
  const nodes: React.ReactNode[] = [];

  lines.forEach((line, lineIdx) => {
    const boldParts = line.split(/(\*\*[^*]+\*\*)/g);
    boldParts.forEach((part, partIdx) => {
      if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
        nodes.push(
          <strong key={`${keyPrefix}-${lineIdx}-${partIdx}`} className="font-semibold text-slate-900">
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

export function getVisibleTextLength(text: string): number {
  return text
    .replace(/\$+/g, '')
    .replace(/\\(frac|sqrt|left|right|text|mathrm|mathbf|mathbb|cdot|times|le|ge|ne|in|cup|cap|subset|infty|alpha|beta|gamma|delta|pi|theta|sin|cos|tan|cot|log|ln|lim|sum|int)/g, 'x')
    .replace(/[{}^_\\]/g, '')
    .trim().length;
}

export function getOptionsGridClass(options: Array<{ text: string }>): string {
  const maxLen = options.reduce((max, opt) => Math.max(max, getVisibleTextLength(opt.text || '')), 0);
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

export function MathRenderer({ content, className = '', inline = false }: MathRendererProps) {
  const tokens = useMemo(() => tokenizeMathText(content || ''), [content]);

  const Wrapper = inline ? 'span' : 'div';

  return (
    <Wrapper className={`math-prose leading-relaxed break-words ${className}`}>
      {tokens.map((token, index) => {
        if (token.type === 'text') {
          return (
            <React.Fragment key={`t-${index}`}>
              {renderTextWithFormatting(token.content, `t-${index}`)}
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
              key={`dm-${index}`}
              className="my-1.5 overflow-x-auto"
              dangerouslySetInnerHTML={{ __html: html }}
            />
          );
        }

        return (
          <span
            key={`im-${index}`}
            className="inline-block align-baseline mx-0.5"
            dangerouslySetInnerHTML={{ __html: html }}
          />
        );
      })}
    </Wrapper>
  );
}
