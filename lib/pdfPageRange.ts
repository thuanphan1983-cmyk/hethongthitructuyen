export interface PdfPageRangeParseResult {
  isAllPages: boolean;
  isValid: boolean;
  pages: number[];
  ignoredPages: number[];
  outOfRangeTokens: string[];
  warning?: string;
  error?: string;
  summaryLabel: string;
}

const MAX_UNKNOWN_TOTAL_SPAN = 2000;

/**
 * Định dạng danh sách số trang tăng dần thành chuỗi khoảng gọn (VD: [1,2,3,4,8,12,13,14,15] -> "1-4, 8, 12-15").
 */
export function formatCompactPdfPageRanges(pages: number[]): string {
  if (!Array.isArray(pages) || pages.length === 0) return '';
  const uniqueSorted = Array.from(
    new Set(
      pages
        .map((n) => Math.floor(Number(n)))
        .filter((n) => Number.isFinite(n) && n >= 1)
    )
  ).sort((a, b) => a - b);

  if (uniqueSorted.length === 0) return '';

  const parts: string[] = [];
  let start = uniqueSorted[0];
  let end = uniqueSorted[0];

  for (let i = 1; i < uniqueSorted.length; i += 1) {
    const cur = uniqueSorted[i];
    if (cur === end + 1) {
      end = cur;
    } else {
      parts.push(start === end ? `${start}` : `${start}-${end}`);
      start = cur;
      end = cur;
    }
  }
  parts.push(start === end ? `${start}` : `${start}-${end}`);
  return parts.join(', ');
}

export function getFirstPagesQuickRangeValue(
  totalPages?: number | null,
  limit = 4
): string {
  const safeLimit = Math.max(1, Math.floor(limit));
  if (typeof totalPages === 'number' && Number.isFinite(totalPages) && totalPages > 0) {
    const cap = Math.min(Math.floor(totalPages), safeLimit);
    return cap <= 1 ? '1' : `1-${cap}`;
  }
  return safeLimit <= 1 ? '1' : `1-${safeLimit}`;
}

/**
 * Phân tích chuỗi chọn trang PDF:
 * - Rỗng / "tất cả" / "all" => chọn toàn bộ trang (1..totalPages).
 * - Hỗ trợ khoảng ("1-4", "1–4"), danh sách ("1, 2, 3, 4"), hoặc kết hợp ("1-4, 8, 12-15").
 * - Tự động bỏ qua trang > totalPages (nếu đã biết tổng số trang).
 * - Báo lỗi rõ ràng khi sai cú pháp, số trang <= 0, khoảng ngược (5-2), hoặc tất cả trang vượt tổng số trang.
 */
export function parsePdfPageRangeInput(
  rawInput: string | null | undefined,
  totalPages?: number | null
): PdfPageRangeParseResult {
  const hasKnownTotal =
    typeof totalPages === 'number' && Number.isFinite(totalPages) && totalPages > 0;
  const maxPage = hasKnownTotal ? Math.floor(totalPages as number) : 0;

  const trimmed = String(rawInput ?? '').trim();
  const normalizedAllKeyword = trimmed.toLowerCase();
  if (
    !trimmed ||
    normalizedAllKeyword === 'tất cả' ||
    normalizedAllKeyword === 'tat ca' ||
    normalizedAllKeyword === 'all'
  ) {
    const allPages = hasKnownTotal
      ? Array.from({ length: maxPage }, (_, idx) => idx + 1)
      : [];
    return {
      isAllPages: true,
      isValid: true,
      pages: allPages,
      ignoredPages: [],
      outOfRangeTokens: [],
      summaryLabel: hasKnownTotal ? `Tất cả ${maxPage} trang (1-${maxPage})` : 'Tất cả trang',
    };
  }

  // Chuẩn hóa các dấu gạch ngang Unicode (en-dash, em-dash, minus) và full-width comma
  const normalized = trimmed
    .replace(/[\u2012\u2013\u2014\u2015\u2212]/g, '-')
    .replace(/，/g, ',');

  const rawSegments = normalized.split(/[,;]/);
  const selectedSet = new Set<number>();
  const ignoredSet = new Set<number>();
  const outOfRangeTokens: string[] = [];

  for (let i = 0; i < rawSegments.length; i += 1) {
    const seg = rawSegments[i].trim();
    if (!seg) {
      return {
        isAllPages: false,
        isValid: false,
        pages: [],
        ignoredPages: [],
        outOfRangeTokens: [],
        error:
          'Sai định dạng danh sách trang (có dấu phẩy dư ở đầu, cuối hoặc đứng liền nhau). Ví dụ đúng: 1-4 hoặc 1, 2, 3, 4.',
        summaryLabel: 'Lỗi định dạng trang',
      };
    }

    // Trường hợp số đơn (VD: "8")
    if (/^\d+$/.test(seg)) {
      const pageNum = Number(seg);
      if (!Number.isSafeInteger(pageNum) || pageNum < 1) {
        return {
          isAllPages: false,
          isValid: false,
          pages: [],
          ignoredPages: [],
          outOfRangeTokens: [],
          error: `Số trang "${seg}" không hợp lệ (số trang phải bắt đầu từ 1).`,
          summaryLabel: 'Số trang không hợp lệ',
        };
      }
      if (hasKnownTotal && pageNum > maxPage) {
        outOfRangeTokens.push(String(pageNum));
        if (ignoredSet.size < 200) ignoredSet.add(pageNum);
      } else {
        selectedSet.add(pageNum);
      }
      continue;
    }

    // Trường hợp khoảng trang (VD: "1-4" hoặc "12 - 15")
    const rangeMatch = /^(\d+)\s*-\s*(\d+)$/.exec(seg);
    if (rangeMatch) {
      const start = Number(rangeMatch[1]);
      const end = Number(rangeMatch[2]);
      if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 1 || end < 1) {
        return {
          isAllPages: false,
          isValid: false,
          pages: [],
          ignoredPages: [],
          outOfRangeTokens: [],
          error: `Khoảng trang "${seg}" không hợp lệ (số trang phải >= 1).`,
          summaryLabel: 'Khoảng trang không hợp lệ',
        };
      }
      if (start > end) {
        return {
          isAllPages: false,
          isValid: false,
          pages: [],
          ignoredPages: [],
          outOfRangeTokens: [],
          error: `Khoảng trang "${seg}" không hợp lệ (trang đầu ${start} lớn hơn trang cuối ${end}).`,
          summaryLabel: 'Khoảng trang ngược',
        };
      }

      if (!hasKnownTotal && end - start + 1 > MAX_UNKNOWN_TOTAL_SPAN) {
        return {
          isAllPages: false,
          isValid: false,
          pages: [],
          ignoredPages: [],
          outOfRangeTokens: [],
          error: `Khoảng trang "${seg}" quá lớn (${end - start + 1} trang). Vui lòng đợi đọc xong tổng số trang hoặc thu hẹp khoảng.`,
          summaryLabel: 'Khoảng trang quá lớn',
        };
      }

      if (hasKnownTotal && start > maxPage) {
        outOfRangeTokens.push(start === end ? `${start}` : `${start}-${end}`);
        const ignoredCap = Math.min(end, maxPage + 200);
        for (let p = start; p <= ignoredCap; p += 1) {
          ignoredSet.add(p);
        }
        continue;
      }

      const effectiveEnd = hasKnownTotal ? Math.min(end, maxPage) : end;
      for (let p = start; p <= effectiveEnd; p += 1) {
        selectedSet.add(p);
      }
      if (hasKnownTotal && end > maxPage) {
        const droppedStart = maxPage + 1;
        outOfRangeTokens.push(
          droppedStart === end ? `${droppedStart}` : `${droppedStart}-${end}`
        );
        const ignoredCap = Math.min(end, maxPage + 200);
        for (let p = droppedStart; p <= ignoredCap; p += 1) {
          ignoredSet.add(p);
        }
      }
      continue;
    }

    // Kiểm tra các lỗi nhập hay gặp để báo thông điệp cụ thể
    let detailError = `Sai định dạng ở "${seg}". Chỉ hỗ trợ số trang hoặc khoảng trang (VD: 1-4, 1, 2, 3, 4 hoặc 1-4, 8, 12-15).`;
    if (/^\d+(?:\s+\d+)+$/.test(seg)) {
      detailError = `Sai định dạng ở "${seg}": hãy ngăn cách các trang bằng dấu phẩy "," (VD: ${seg.replace(/\s+/g, ', ')}).`;
    } else if (/^\d+\s*-\s*$|^\s*-\s*\d+$/.test(seg)) {
      detailError = `Khoảng trang "${seg}" bị thiếu trang đầu hoặc trang cuối (VD đúng: 1-4).`;
    } else if (/^\d+\s*-\s*\d+\s*-/.test(seg)) {
      detailError = `Sai định dạng khoảng trang "${seg}": mỗi khoảng chỉ dùng một dấu "-" (VD: 1-4).`;
    } else if (seg.includes('-')) {
      detailError = `Khoảng trang "${seg}" chứa ký tự không hợp lệ (VD đúng: 1-4).`;
    }

    return {
      isAllPages: false,
      isValid: false,
      pages: [],
      ignoredPages: [],
      outOfRangeTokens: [],
      error: detailError,
      summaryLabel: 'Sai định dạng trang',
    };
  }

  const pages = Array.from(selectedSet).sort((a, b) => a - b);
  const ignoredPages = Array.from(ignoredSet).sort((a, b) => a - b);
  const uniqueOutTokens = Array.from(new Set(outOfRangeTokens));

  if (hasKnownTotal && pages.length === 0) {
    const ignoredLabel = uniqueOutTokens.join(', ') || normalized;
    return {
      isAllPages: false,
      isValid: false,
      pages: [],
      ignoredPages,
      outOfRangeTokens: uniqueOutTokens,
      error: `Tất cả trang đã nhập (${ignoredLabel}) đều nằm ngoài phạm vi 1-${maxPage} của file PDF.`,
      summaryLabel: `Ngoài phạm vi (1-${maxPage})`,
    };
  }

  const warning =
    uniqueOutTokens.length > 0 && hasKnownTotal
      ? `Tự động bỏ qua trang vượt quá tổng ${maxPage} trang: ${uniqueOutTokens.join(', ')}.`
      : undefined;

  const compactLabel = formatCompactPdfPageRanges(pages);
  const isAllPages =
    hasKnownTotal && pages.length === maxPage && uniqueOutTokens.length === 0;

  return {
    isAllPages,
    isValid: true,
    pages,
    ignoredPages,
    outOfRangeTokens: uniqueOutTokens,
    ...(warning ? { warning } : {}),
    summaryLabel: hasKnownTotal
      ? `Đã chọn ${pages.length}/${maxPage} trang (${compactLabel})`
      : `Đã chọn ${pages.length} trang (${compactLabel})`,
  };
}
