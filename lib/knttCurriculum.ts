import type { ExamSubject } from './subjects';
import {
  KNTT_CURRICULUM_BY_SUBJECT,
  type KnttChapterCurriculum,
  type KnttUnitCurriculum,
} from './knttCurriculumData';

export type { KnttChapterCurriculum, KnttUnitCurriculum };

export function resolveGradeChaptersForSubject(
  subject: ExamSubject,
  grade: number
): KnttChapterCurriculum[] {
  const subjMap = KNTT_CURRICULUM_BY_SUBJECT[subject] || {};
  if (subjMap[grade] && subjMap[grade]!.length > 0) {
    return subjMap[grade]!;
  }
  const availableGrades = Object.keys(subjMap)
    .map(Number)
    .sort((a, b) => a - b);
  if (availableGrades.length === 0) return [];
  const nearest = availableGrades.reduce((best, g) =>
    Math.abs(g - grade) < Math.abs(best - grade) ? g : best
  );
  return subjMap[nearest]!.map((ch) => ({
    ...ch,
    chapterName: ch.chapterName.replace(/Lớp\s*\d+/gi, `Lớp ${grade}`),
  }));
}

export function normalizeCurriculumKeywordText(input: string): string {
  return (input || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd');
}

const normalizeKeywordText = normalizeCurriculumKeywordText;

const PROMPT_STOPWORDS = new Set([
  'bai',
  'chuong',
  'chu',
  'de',
  'mon',
  'lop',
  'cac',
  'cua',
  'voi',
  'trong',
  'mot',
  'nhung',
  'thoi',
  'gian',
  'phut',
  'tiet',
  'cau',
  'trac',
  'nghiem',
  'dung',
  'sai',
  'tra',
  'loi',
  'ngan',
  'luan',
  'kiem',
  'cuoi',
  'giua',
  'hoc',
  'nam',
  'khung',
  'tran',
  'ban',
  'dac',
  'thi',
  'ket',
  'noi',
  'tri',
  'thuc',
  'muc',
  'nhan',
  'biet',
  'thong',
  'hieu',
  'van',
  'cao',
  'tinh',
  'ham',
  'so',
  'giai',
  'phan',
  'the',
  'va',
  'cho',
  'theo',
  'tap',
  'luyen',
  'thuc',
  'hanh',
  'ung',
]);

/**
 * Lấy danh sách chủ đề / chương & bài học chuẩn CT GDPT 2018 — bộ SGK Kết nối tri thức
 * khớp đúng Môn học, Khối lớp, Kỳ kiểm tra và trọng tâm trong mô tả của giáo viên (nếu có).
 */
export function getKnttCurriculumChapters(params: {
  subject: ExamSubject;
  grade: number;
  examType: string;
  promptText?: string;
}): KnttChapterCurriculum[] {
  const allForGrade = resolveGradeChaptersForSubject(params.subject, params.grade);
  if (allForGrade.length === 0) return [];

  const lowerType = (params.examType || '').toLowerCase();
  const isMock = /thi\s*thử|ôn\s*tập/i.test(lowerType);
  const isHk2 = /hk2|học\s*k[ìỳ]\s*2|k[ìỳ]\s*2|ck2|gk2/i.test(lowerType);
  const isMidTerm = /giữa/i.test(lowerType);

  let scoped: KnttChapterCurriculum[];
  if (isMock) {
    scoped = allForGrade;
  } else if (isHk2) {
    const sem2 = allForGrade.filter((c) => c.semester === 2);
    scoped = sem2.length > 0 ? sem2 : allForGrade;
    if (isMidTerm) {
      const firstHalf = scoped.filter((c) => c.half !== 'second');
      if (firstHalf.length > 0) scoped = firstHalf;
    }
  } else {
    const sem1 = allForGrade.filter((c) => c.semester === 1);
    scoped = sem1.length > 0 ? sem1 : allForGrade;
    if (isMidTerm) {
      const firstHalf = scoped.filter((c) => c.half !== 'second');
      if (firstHalf.length > 0) scoped = firstHalf;
    }
  }

  // Nếu giáo viên nêu rõ trọng tâm chương/bài trong prompt (VD: "Dãy số - Cấp số cộng - Cấp số nhân và Giới hạn"),
  // lọc và ưu tiên đúng các chương khớp từ khóa thay vì lấy tràn lan các chương khác!
  const normPrompt = normalizeKeywordText(params.promptText || '');
  if (normPrompt.length >= 8) {
    const scored = allForGrade.map((ch) => {
      const hay = normalizeKeywordText(
        `${ch.chapterName} ${ch.units.map((x) => x.unitName).join(' ')}`
      );
      const tokens = hay
        .replace(/[^a-z0-9\s]/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length >= 3 && !PROMPT_STOPWORDS.has(w));
      const uniqueTokens = Array.from(new Set(tokens));
      let hits = 0;
      for (const tok of uniqueTokens) {
        if (normPrompt.includes(tok)) hits += 1;
      }
      const inScoped = scoped.includes(ch);
      return { ch, hits, inScoped };
    });

    const strongMatches = scored.filter((s) => s.hits >= 2);
    if (strongMatches.length >= 1) {
      const sorted = strongMatches
        .sort((a, b) => b.hits - a.hits || (b.inScoped ? 1 : 0) - (a.inScoped ? 1 : 0))
        .map((s) => s.ch);
      return sorted;
    }
  }

  return scoped;
}

/**
 * Tạo khối tham chiếu chương trình SGK Kết nối tri thức để chèn trực tiếp vào prompt AI lập Ma trận & Đặc tả.
 */
export function formatKnttCurriculumPromptReference(params: {
  subject: ExamSubject;
  grade: number;
  examType: string;
  promptText?: string;
}): string {
  const chapters = getKnttCurriculumChapters(params);
  if (chapters.length === 0) return '';

  const lines = chapters.map((ch, idx) => {
    const unitLines = ch.units
      .map(
        (unit) =>
          `   * ${unit.unitName} (NL: ${unit.competencyCodes || 'chuẩn môn'})\n     - Biết: ${unit.bietYccd}\n     - Hiểu: ${unit.hieuYccd}\n     - Vận dụng: ${unit.vandungYccd}${
            unit.vandungCaoYccd ? `\n     - Vận dụng cao: ${unit.vandungCaoYccd}` : ''
          }`
      )
      .join('\n');
    return `${idx + 1}. ${ch.chapterName}\n${unitLines}`;
  });

  return `TÀI LIỆU CHUẨN BẮT BUỘC — CT GDPT 2018 (BỘ SGK KẾT NỐI TRI THỨC VỚI CUỘC SỐNG) · MÔN ${params.subject.toUpperCase()} LỚP ${params.grade} · KỲ "${params.examType}":\n${lines.join('\n')}\n=> YÊU CẦU BẮT BUỘC: Với mỗi chương đưa vào ma trận, PHẢI liệt kê ĐẦY ĐỦ TUẦN TỰ TỪNG BÀI HỌC đúng theo thứ tự trong chương từ Bài đầu tiên đến Bài cuối cùng như danh mục KNTT trên (tuyệt đối KHÔNG gộp nhiều bài thành 1 dòng kiểu "Bài 1–2", "Bài 3–5" và KHÔNG bỏ sót bài nào dù bài đó có 0 câu hỏi).`;
}

/**
 * Tách các bài học / mảng kiến thức con khi unitName gộp nhiều bài (VD: "Bài 5–7: Dãy số, Cấp số cộng và Cấp số nhân").
 * Bảo vệ các cụm từ chuyên môn có dấu phẩy nội tại để không cắt gãy tên bài học.
 */
const PROTECTED_PHRASES = [
  'Khảo sát, vẽ đồ thị',
  'Giá trị lớn nhất, giá trị nhỏ nhất',
  'giá trị lớn nhất, giá trị nhỏ nhất',
  'Phương trình, bất phương trình',
  'phương trình, bất phương trình',
  'cộng, trừ, nhân, chia',
  'Cộng, trừ, nhân, chia',
  'giao điểm, giao tuyến',
  'Góc, Khoảng cách',
  'Đơn điệu, Cực trị',
];

export function splitKnttCompoundUnitTopics(unitName: string): string[] {
  let cleaned = String(unitName || '')
    .replace(/^\s*(?:Bài|Chủ đề|Chương)\s*\d+(?:\s*[-–—]\s*\d+)?\s*[:.]\s*/i, '')
    .replace(/\(\s*Bài\s*\d+(?:\s*[-–—]\s*\d+)?\s*\)\s*$/i, '')
    .replace(/\(\s*Chương\s*[IVXLC]+\s*\)\s*$/i, '')
    .trim();
  if (!cleaned) return [];

  const placeholders: Array<{ key: string; value: string }> = [];
  PROTECTED_PHRASES.forEach((phrase, idx) => {
    if (cleaned.includes(phrase)) {
      const key = `__KEEP_${idx}__`;
      cleaned = cleaned.split(phrase).join(key);
      placeholders.push({ key, value: phrase });
    }
  });

  const restore = (s: string) => {
    let out = s;
    for (const p of placeholders) {
      out = out.split(p.key).join(p.value);
    }
    return out.trim();
  };

  const rawParts = cleaned
    .split(/\s*(?:,|;|&|\svà\s)\s*/i)
    .map(restore)
    .filter((p) => p.length >= 4);
  if (rawParts.length <= 1) return [];
  return Array.from(new Set(rawParts));
}

export interface SelectableKnttLesson {
  id: string;
  title: string;
  sourceUnitName: string;
  chapterName: string;
  bietYccd: string;
  hieuYccd: string;
  vandungYccd: string;
  vandungCaoYccd: string;
}

function isSingleNumberedLessonName(unitName: string): boolean {
  const s = String(unitName || '').trim();
  if (/^\s*(?:Bài|Unit)\s*\d+\s*[-–—]\s*\d+/i.test(s)) return false;
  return /^\s*(?:Bài|Unit)\s*\d+\s*[:.]/i.test(s);
}

/**
 * Mở rộng danh sách các bài học có thể tick chọn (1, 2, 3... hoặc tất cả bài) trong một Chương SGK.
 */
export function getSelectableKnttLessonsInChapter(
  chapter?: KnttChapterCurriculum | null
): SelectableKnttLesson[] {
  if (!chapter || !Array.isArray(chapter.units)) return [];
  const items: SelectableKnttLesson[] = [];
  const seen = new Set<string>();

  for (const unit of chapter.units) {
    const subs = isSingleNumberedLessonName(unit.unitName)
      ? []
      : splitKnttCompoundUnitTopics(unit.unitName);
    if (subs.length >= 2) {
      for (const sub of subs) {
        const norm = normalizeKeywordText(sub);
        if (!norm || seen.has(norm)) continue;
        seen.add(norm);
        items.push({
          id: `${items.length + 1}_${norm.slice(0, 24)}`,
          title: sub,
          sourceUnitName: unit.unitName,
          chapterName: chapter.chapterName,
          bietYccd: unit.bietYccd,
          hieuYccd: unit.hieuYccd,
          vandungYccd: unit.vandungYccd,
          vandungCaoYccd: unit.vandungCaoYccd,
        });
      }
    } else {
      const norm = normalizeKeywordText(unit.unitName);
      if (!norm || seen.has(norm)) continue;
      seen.add(norm);
      items.push({
        id: `${items.length + 1}_${norm.slice(0, 24)}`,
        title: unit.unitName,
        sourceUnitName: unit.unitName,
        chapterName: chapter.chapterName,
        bietYccd: unit.bietYccd,
        hieuYccd: unit.hieuYccd,
        vandungYccd: unit.vandungYccd,
        vandungCaoYccd: unit.vandungCaoYccd,
      });
    }
  }

  return items;
}

/**
 * Tra cứu và khóa phạm vi cho 1 bài, nhiều bài (2, 3...), hoặc TOÀN BỘ các bài trong một Chương SGK KNTT 2018.
 */
export function formatSingleKnttUnitPromptReference(params: {
  subject: ExamSubject;
  grade: number;
  chapterName?: string;
  lessonName?: string;
  lessonNames?: string[];
  allLessonsInChapter?: boolean;
  knowledgeFocus?: string;
  unitDetails?: {
    bietYccd?: string;
    hieuYccd?: string;
    vandungYccd?: string;
    vandungCaoYccd?: string;
  };
}): {
  matchedChapterName: string;
  matchedUnit: KnttUnitCurriculum | null;
  resolvedLessonTitle: string;
  selectedLessonTitles: string[];
  siblingUnitNames: string[];
  isFullChapter: boolean;
  promptBlock: string;
} {
  const allForGrade = resolveGradeChaptersForSubject(params.subject, params.grade);
  const requestedList = Array.from(
    new Set(
      [
        ...(Array.isArray(params.lessonNames) ? params.lessonNames : []),
        ...(params.lessonName ? [params.lessonName] : []),
      ]
        .map((s) => String(s || '').trim())
        .filter(Boolean)
    )
  );
  const cleanReqLesson = requestedList[0] || '';
  const normTargetLesson = normalizeKeywordText(cleanReqLesson);
  const normTargetChapter = normalizeKeywordText(params.chapterName || '');
  const cleanFocus = (params.knowledgeFocus || '').trim();
  const normFocus = normalizeKeywordText(cleanFocus);

  let matchedChapter: KnttChapterCurriculum | null = null;
  let matchedUnit: KnttUnitCurriculum | null = null;

  if (allForGrade.length > 0 && normTargetChapter) {
    matchedChapter =
      allForGrade.find((c) => normalizeKeywordText(c.chapterName) === normTargetChapter) ||
      allForGrade.find((c) => {
        const nc = normalizeKeywordText(c.chapterName);
        return nc.includes(normTargetChapter) || normTargetChapter.includes(nc);
      }) ||
      null;
  }

  if (allForGrade.length > 0 && normTargetLesson) {
    const orderedChapters = matchedChapter
      ? [matchedChapter, ...allForGrade.filter((c) => c !== matchedChapter)]
      : allForGrade;

    for (const ch of orderedChapters) {
      const exact = ch.units.find(
        (unit) => normalizeKeywordText(unit.unitName) === normTargetLesson
      );
      if (exact) {
        matchedChapter = ch;
        matchedUnit = exact;
        break;
      }
    }

    if (!matchedUnit) {
      for (const ch of orderedChapters) {
        const partial = ch.units.find((unit) => {
          const normU = normalizeKeywordText(unit.unitName);
          return normU.includes(normTargetLesson) || normTargetLesson.includes(normU);
        });
        if (partial) {
          matchedChapter = ch;
          matchedUnit = partial;
          break;
        }
      }
    }
  }

  const chapterLabel =
    matchedChapter?.chapterName || params.chapterName?.trim() || 'Chương theo lựa chọn giáo viên';

  const chapterLessons = getSelectableKnttLessonsInChapter(matchedChapter);
  const effectiveSelectedTitles =
    params.allLessonsInChapter && chapterLessons.length > 0
      ? chapterLessons.map((l) => l.title)
      : requestedList.length > 0
      ? requestedList
      : matchedUnit
      ? [matchedUnit.unitName]
      : ['Bài học theo lựa chọn giáo viên'];

  const isMultiLesson = effectiveSelectedTitles.length > 1;
  const isFullChapter =
    Boolean(params.allLessonsInChapter) ||
    (chapterLessons.length > 0 &&
      chapterLessons.every((cl) =>
        effectiveSelectedTitles.some((st) => {
          const nst = normalizeKeywordText(st);
          const ncl = normalizeKeywordText(cl.title);
          return nst === ncl || ncl.includes(nst) || nst.includes(ncl);
        })
      ));

  const matchedNorm = normalizeKeywordText(matchedUnit?.unitName || '');
  const requestedIsNarrowerSubLesson =
    !isMultiLesson &&
    Boolean(cleanReqLesson && matchedUnit) &&
    matchedNorm !== normTargetLesson &&
    matchedNorm.includes(normTargetLesson);

  const resolvedLessonTitle = isMultiLesson
    ? effectiveSelectedTitles.join(' + ')
    : requestedIsNarrowerSubLesson
    ? cleanReqLesson
    : matchedUnit?.unitName || cleanReqLesson || 'Bài học theo lựa chọn giáo viên';

  const matchedUnitsForSelected = matchedChapter
    ? matchedChapter.units.filter((unit) => {
        const nu = normalizeKeywordText(unit.unitName);
        return effectiveSelectedTitles.some((st) => {
          const nst = normalizeKeywordText(st);
          return nu === nst || nu.includes(nst) || nst.includes(nu);
        });
      })
    : [];

  const combinedUnits =
    matchedUnitsForSelected.length > 0
      ? matchedUnitsForSelected
      : matchedUnit
      ? [matchedUnit]
      : [];

  const biet = (
    params.unitDetails?.bietYccd ||
    combinedUnits.map((u) => u.bietYccd).filter(Boolean).join(' ')
  ).trim();
  const hieu = (
    params.unitDetails?.hieuYccd ||
    combinedUnits.map((u) => u.hieuYccd).filter(Boolean).join(' ')
  ).trim();
  const vandung = (
    params.unitDetails?.vandungYccd ||
    combinedUnits.map((u) => u.vandungYccd).filter(Boolean).join(' ')
  ).trim();
  const vandungCao = (
    params.unitDetails?.vandungCaoYccd ||
    combinedUnits.map((u) => u.vandungCaoYccd).filter(Boolean).join(' ')
  ).trim();

  const siblingSet = new Set<string>();
  if (!isFullChapter && matchedChapter) {
    const selectedNorms = new Set(effectiveSelectedTitles.map(normalizeKeywordText));
    const focusOrSelected = [...effectiveSelectedTitles, ...(cleanFocus ? [cleanFocus] : [])].map(
      normalizeKeywordText
    );

    for (const cl of chapterLessons) {
      const ncl = normalizeKeywordText(cl.title);
      const isChosen =
        selectedNorms.has(ncl) ||
        focusOrSelected.some((fs) => fs && (fs.includes(ncl) || ncl.includes(fs)));
      if (!isChosen) {
        siblingSet.add(cl.title);
      }
    }

    if (matchedUnit && !isSingleNumberedLessonName(matchedUnit.unitName)) {
      const compoundSubs = splitKnttCompoundUnitTopics(matchedUnit.unitName);
      const activeSelectorNorm =
        normFocus || (!isMultiLesson && requestedIsNarrowerSubLesson ? normTargetLesson : '');
      if (compoundSubs.length > 1 && (activeSelectorNorm || isMultiLesson)) {
        for (const sub of compoundSubs) {
          const ns = normalizeKeywordText(sub);
          const inSelected = focusOrSelected.some((fs) => fs && (fs.includes(ns) || ns.includes(fs)));
          if (!inSelected) {
            siblingSet.add(sub);
          }
        }
      }
    }
  }

  const siblingUnitNames = Array.from(siblingSet);
  const otherChapters = allForGrade
    .map((c) => c.chapterName)
    .filter((name) => name !== chapterLabel);

  const yccdLines = [
    biet ? `  + Nhận biết (Biết): ${biet}` : '',
    hieu ? `  + Thông hiểu (Hiểu): ${hieu}` : '',
    vandung ? `  + Vận dụng: ${vandung}` : '',
    vandungCao ? `  + Vận dụng cao: ${vandungCao}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const promptBlock = [
    `PHẠM VI BÀI HỌC ĐƯỢC PHÉP RA ĐỀ (CT GDPT 2018 — SGK KẾT NỐI TRI THỨC · ${params.subject.toUpperCase()} LỚP ${params.grade}):`,
    `- Chương: ${chapterLabel}`,
    isFullChapter
      ? `- Chế độ: TOÀN BỘ CÁC BÀI TRONG CHƯƠNG NÀY (${effectiveSelectedTitles.length} bài: ${effectiveSelectedTitles.join(', ')}). Phân bổ câu hỏi đều qua tất cả các bài trong chương.`
      : isMultiLesson
      ? `- CÁC BÀI HỌC ĐƯỢC CHỌN (${effectiveSelectedTitles.length} bài): ${effectiveSelectedTitles.join(' | ')}.\n  => YÊU CẦU: Phân bổ câu hỏi CÂN ĐỐI trên cả ${effectiveSelectedTitles.length} bài này và ghi rõ tên bài ở "knowledge_point".`
      : `- Bài học DUY NHẤT BẮT BUỘC: ${resolvedLessonTitle}`,
    cleanFocus ? `- TRỌNG TÂM PHẦN KIẾN THỨC CỤ THỂ: "${cleanFocus}"` : '',
    yccdLines
      ? `- Yêu cầu cần đạt tham chiếu (chỉ dùng nội dung thuộc đúng bài/phần đã chọn ở trên):\n${yccdLines}`
      : '',
    siblingUnitNames.length > 0
      ? `- PHẠM VI LOẠI TRỪ (TUYỆT ĐỐI KHÔNG lấy câu hỏi thuộc các bài/phần KHÔNG được chọn này): ${siblingUnitNames.join('; ')}`
      : '',
    otherChapters.length > 0
      ? `- KHÔNG lấy câu hỏi từ các chương khác: ${otherChapters.slice(0, 6).join('; ')}`
      : '',
  ]
    .filter(Boolean)
    .join('\n');

  return {
    matchedChapterName: chapterLabel,
    matchedUnit,
    resolvedLessonTitle,
    selectedLessonTitles: effectiveSelectedTitles,
    siblingUnitNames,
    isFullChapter,
    promptBlock,
  };
}
