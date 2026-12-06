import { normalizeQuestionContent } from './questionContent';
import { normalizeExamSubject, type ExamSubject } from './subjects';
import type { CognitiveLevel, ExamQuestionRecord } from './types';

export type InteractiveGameMode = 'golden_bell' | 'road_to_peak' | 'mystery_boxes';
export type InteractiveGameSourceMode = 'kntt' | 'topic' | 'upload';
export type InteractiveGameStageType = 'normal' | 'speed_up' | 'boss';
export type InteractiveGameQuestionType = 'mc' | 'short';

export interface InteractiveGameOption {
  label: 'A' | 'B' | 'C' | 'D';
  text: string;
}

export interface InteractiveGameQuestion {
  id: string;
  order: number;
  question_type: InteractiveGameQuestionType;
  prompt: string;
  options: InteractiveGameOption[];
  correct_answer: string;
  explanation: string;
  cognitive_level?: CognitiveLevel;
  stage_type: InteractiveGameStageType;
  points: number;
  time_limit_seconds: number;
  gift_reward?: string;
  figure_svg?: string;
  figure_url?: string;
}

export interface StudentPlayGameQuestion {
  id: string;
  order: number;
  question_type: InteractiveGameQuestionType;
  prompt: string;
  options: InteractiveGameOption[];
  cognitive_level?: CognitiveLevel;
  stage_type: InteractiveGameStageType;
  points: number;
  time_limit_seconds: number;
  gift_reward?: string;
  figure_svg?: string;
  figure_url?: string;
}

export interface InteractiveGamePackage {
  id: string;
  share_code: string;
  teacher_id?: string;
  title: string;
  description: string;
  subject: ExamSubject;
  grade: number;
  curriculum_source: InteractiveGameSourceMode;
  chapter_name?: string;
  lesson_name?: string;
  mode: InteractiveGameMode;
  seconds_per_question: number;
  cognitive_profile: string;
  homework_enabled: boolean;
  homework_deadline?: string | null;
  allow_retry: boolean;
  sound_enabled_default: boolean;
  secret_picture_caption?: string;
  questions: InteractiveGameQuestion[];
  created_at?: string;
  updated_at?: string;
  attempt_count?: number;
  avg_score?: number;
}

export interface StudentPlayGamePackage {
  id: string;
  share_code: string;
  title: string;
  description: string;
  subject: ExamSubject;
  grade: number;
  lesson_name?: string;
  mode: InteractiveGameMode;
  seconds_per_question: number;
  homework_enabled: boolean;
  homework_deadline?: string | null;
  allow_retry: boolean;
  sound_enabled_default: boolean;
  secret_picture_caption?: string;
  questions: StudentPlayGameQuestion[];
}

export interface InteractiveGameAttemptAnswer {
  answer: string;
  is_correct: boolean;
  points_earned: number;
  correct_answer?: string;
  explanation?: string;
}

export interface InteractiveGameAttempt {
  id: string;
  game_id: string;
  share_code: string;
  teacher_id?: string;
  student_name: string;
  class_name: string;
  mode_played: InteractiveGameMode;
  score: number;
  max_score: number;
  correct_count: number;
  total_questions: number;
  duration_seconds: number;
  answers: Record<string, InteractiveGameAttemptAnswer>;
  submitted_at: string;
}

export interface GameModeMeta {
  id: InteractiveGameMode;
  name: string;
  tagline: string;
  badge: string;
  description: string;
  accentGradient: string;
  cardBorder: string;
}

export const INTERACTIVE_GAME_MODES: readonly GameModeMeta[] = [
  {
    id: 'golden_bell',
    name: 'Rung chuông vàng',
    tagline: 'Đấu trí loại trực tiếp & Cứu trợ',
    badge: 'Phổ biến nhất',
    description:
      'Đếm ngược từng câu, theo dõi số thí sinh trụ lại trên sàn, bấm cứu trợ cả lớp và vinh danh Quán quân Rung chuông vàng.',
    accentGradient: 'from-amber-500 to-orange-600',
    cardBorder: 'border-amber-300 bg-amber-50/70',
  },
  {
    id: 'road_to_peak',
    name: 'Đường lên đỉnh',
    tagline: 'Chặng leo núi • Tăng tốc 2–4 đội',
    badge: 'Thi đua nhóm',
    description:
      'Chinh phục các bậc thang Khởi động → Tăng tốc → Về đích cho 1–4 đội chơi, cộng điểm trực tiếp và câu Tăng tốc nhân đôi điểm.',
    accentGradient: 'from-indigo-600 to-blue-600',
    cardBorder: 'border-indigo-300 bg-indigo-50/70',
  },
  {
    id: 'mystery_boxes',
    name: 'Lật mảnh ghép & Hộp quà',
    tagline: 'Mở ô câu hỏi • Nhận quà bí mật',
    badge: 'Ôn tập hào hứng',
    description:
      'Chọn từng mảnh ghép / hộp quà đánh số tương ứng câu hỏi, tích lũy phần thưởng bất ngờ (+10đ, x2, Ngôi sao...) và mở khóa thông điệp bài học.',
    accentGradient: 'from-emerald-500 to-teal-600',
    cardBorder: 'border-emerald-300 bg-emerald-50/70',
  },
] as const;

export const GAME_COGNITIVE_PROFILES = [
  'Cơ bản (Nhận biết - Thông hiểu)',
  'Cân bằng (NB 40% - TH 40% - VD 20%)',
  'Phân hóa (NB - TH - VD - VDC)',
  'Tăng tốc & Vận dụng',
] as const;

export const DEFAULT_GIFT_REWARDS = [
  '+10 điểm thưởng',
  'Nhân đôi điểm (x2)',
  'Ngôi sao may mắn (+15đ)',
  'Tràng pháo tay cổ vũ',
  '+5 điểm đồng đội',
  'Lượt chọn tiếp theo',
] as const;

const SHARE_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

export function generateGameShareCode(seedPrefix = ''): string {
  const cleanPrefix = seedPrefix
    .toUpperCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 2);
  let code = cleanPrefix;
  while (code.length < 6) {
    const idx = Math.floor(Math.random() * SHARE_CODE_ALPHABET.length);
    code += SHARE_CODE_ALPHABET[idx];
  }
  return code;
}

function clampInt(raw: unknown, min: number, max: number, fallback: number): number {
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

function normalizeGameMode(raw: unknown): InteractiveGameMode {
  if (raw === 'road_to_peak' || raw === 'mystery_boxes' || raw === 'golden_bell') {
    return raw;
  }
  return 'golden_bell';
}

function normalizeQuestionType(raw: unknown, options: InteractiveGameOption[]): InteractiveGameQuestionType {
  if (raw === 'short' && options.length < 2) return 'short';
  if (raw === 'mc' || options.length >= 2) return 'mc';
  return 'short';
}

function normalizeCognitive(raw: unknown): CognitiveLevel | undefined {
  const s = String(raw || '')
    .trim()
    .toLowerCase();
  if (s === 'biet' || s === 'nb' || s.includes('nhận biết')) return 'NB';
  if (s === 'hieu' || s === 'th' || s.includes('thông hiểu')) return 'TH';
  if (s === 'vandungcao' || s === 'vdc' || s.includes('vận dụng cao')) return 'VDC';
  if (s === 'vandung' || s === 'vd' || s.includes('vận dụng')) return 'VD';
  return undefined;
}

export function normalizeAnswerToken(raw: unknown): string {
  return String(raw || '')
    .trim()
    .replace(/\s+/g, ' ');
}

export function extractMcChoiceLetter(raw: unknown): 'A' | 'B' | 'C' | 'D' | '' {
  const s = String(raw || '').trim();
  const match = s.match(/^([A-Da-d])(?:[\s.):\-]|$)/);
  if (match) return match[1].toUpperCase() as 'A' | 'B' | 'C' | 'D';
  return '';
}

function normalizeShortNumberOrText(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '')
    .replace(/(\d),(\d)/g, '$1.$2');
}

export function checkSingleGameQuestionAnswer(
  question: Pick<InteractiveGameQuestion, 'question_type' | 'correct_answer'>,
  rawStudentAnswer: string
): boolean {
  const studentClean = normalizeAnswerToken(rawStudentAnswer);
  const expectedClean = normalizeAnswerToken(question.correct_answer);
  if (!studentClean || !expectedClean) return false;

  if (question.question_type === 'mc') {
    const sLetter = extractMcChoiceLetter(studentClean) || studentClean.toUpperCase();
    const eLetter = extractMcChoiceLetter(expectedClean) || expectedClean.toUpperCase();
    return Boolean(sLetter && eLetter && sLetter === eLetter);
  }

  return normalizeShortNumberOrText(studentClean) === normalizeShortNumberOrText(expectedClean);
}

export function normalizeInteractiveGamePackage(
  raw: Partial<InteractiveGamePackage> & { id?: string }
): InteractiveGamePackage {
  const mode = normalizeGameMode(raw.mode);
  const subject = normalizeExamSubject(raw.subject);
  const grade = clampInt(raw.grade, 1, 12, 12);
  const defaultSec = clampInt(raw.seconds_per_question, 10, 180, 20);
  const rawQuestions = Array.isArray(raw.questions) ? raw.questions : [];
  const totalCount = Math.max(1, rawQuestions.length);

  const questions: InteractiveGameQuestion[] = rawQuestions
    .map((q, idx): InteractiveGameQuestion | null => {
      const prompt = normalizeQuestionContent(String(q?.prompt || '').trim());
      if (!prompt) return null;

      const rawOpts = Array.isArray(q?.options) ? q.options : [];
      const labels: Array<'A' | 'B' | 'C' | 'D'> = ['A', 'B', 'C', 'D'];
      const options: InteractiveGameOption[] =
        rawOpts.length >= 2
          ? labels.map((lbl, optIdx) => {
              const found = rawOpts.find(
                (o) => String(o?.label || '').trim().toUpperCase() === lbl
              ) || rawOpts[optIdx];
              const optText = normalizeQuestionContent(String(found?.text || '').trim());
              return {
                label: lbl,
                text: optText || `Phương án ${lbl}`,
              };
            })
          : [];

      const qType = normalizeQuestionType(q?.question_type, options);
      let correctAnswer = String(q?.correct_answer || '').trim();
      if (qType === 'mc') {
        const letter = extractMcChoiceLetter(correctAnswer);
        correctAnswer = letter || 'A';
      }

      const defaultStage: InteractiveGameStageType =
        mode === 'road_to_peak'
          ? idx === totalCount - 1 && totalCount >= 4
            ? 'boss'
            : idx >= Math.floor(totalCount * 0.65)
            ? 'speed_up'
            : 'normal'
          : 'normal';

      const stage_type: InteractiveGameStageType =
        q?.stage_type === 'speed_up' || q?.stage_type === 'boss' || q?.stage_type === 'normal'
          ? q.stage_type
          : defaultStage;

      const fallbackPts = stage_type === 'boss' ? 30 : stage_type === 'speed_up' ? 20 : 10;
      const points = clampInt(q?.points, 5, 100, fallbackPts);
      const time_limit_seconds = clampInt(q?.time_limit_seconds, 10, 180, defaultSec);

      return {
        id: String(q?.id || '').trim() || `gq_${idx + 1}`,
        order: idx + 1,
        question_type: qType,
        prompt,
        options,
        correct_answer: correctAnswer,
        explanation: normalizeQuestionContent(String(q?.explanation || '').trim()),
        cognitive_level: normalizeCognitive(q?.cognitive_level),
        stage_type,
        points,
        time_limit_seconds,
        gift_reward:
          typeof q?.gift_reward === 'string' && q.gift_reward.trim()
            ? q.gift_reward.trim()
            : DEFAULT_GIFT_REWARDS[idx % DEFAULT_GIFT_REWARDS.length],
        ...(typeof q?.figure_svg === 'string' && q.figure_svg.trim()
          ? { figure_svg: q.figure_svg.trim() }
          : {}),
        ...(typeof q?.figure_url === 'string' && q.figure_url.trim()
          ? { figure_url: q.figure_url.trim() }
          : {}),
      };
    })
    .filter((q): q is InteractiveGameQuestion => Boolean(q));

  return {
    id: String(raw.id || '').trim() || `local-game-${Date.now()}`,
    share_code: String(raw.share_code || '').trim().toUpperCase() || generateGameShareCode(subject),
    ...(raw.teacher_id ? { teacher_id: String(raw.teacher_id) } : {}),
    title: String(raw.title || '').trim() || `Trò chơi ${subject} ${grade}`,
    description: String(raw.description || '').trim(),
    subject,
    grade,
    curriculum_source:
      raw.curriculum_source === 'kntt' ||
      raw.curriculum_source === 'topic' ||
      raw.curriculum_source === 'upload'
        ? raw.curriculum_source
        : 'topic',
    ...(raw.chapter_name ? { chapter_name: String(raw.chapter_name).trim() } : {}),
    ...(raw.lesson_name ? { lesson_name: String(raw.lesson_name).trim() } : {}),
    mode,
    seconds_per_question: defaultSec,
    cognitive_profile: String(raw.cognitive_profile || '').trim() || GAME_COGNITIVE_PROFILES[1],
    homework_enabled: raw.homework_enabled !== false,
    homework_deadline: raw.homework_deadline ? String(raw.homework_deadline) : null,
    allow_retry: raw.allow_retry !== false,
    sound_enabled_default: raw.sound_enabled_default !== false,
    secret_picture_caption:
      String(raw.secret_picture_caption || '').trim() ||
      `Chinh phục kiến thức ${subject} Lớp ${grade}`,
    questions,
    created_at: raw.created_at,
    updated_at: raw.updated_at,
    ...(typeof raw.attempt_count === 'number' ? { attempt_count: raw.attempt_count } : {}),
    ...(typeof raw.avg_score === 'number' ? { avg_score: raw.avg_score } : {}),
  };
}

export function sanitizeGameForStudentPlay(game: InteractiveGamePackage): StudentPlayGamePackage {
  return {
    id: game.id,
    share_code: game.share_code,
    title: game.title,
    description: game.description,
    subject: game.subject,
    grade: game.grade,
    ...(game.lesson_name ? { lesson_name: game.lesson_name } : {}),
    mode: game.mode,
    seconds_per_question: game.seconds_per_question,
    homework_enabled: game.homework_enabled,
    homework_deadline: game.homework_deadline ?? null,
    allow_retry: game.allow_retry,
    sound_enabled_default: game.sound_enabled_default,
    secret_picture_caption: game.secret_picture_caption,
    questions: game.questions.map((q) => ({
      id: q.id,
      order: q.order,
      question_type: q.question_type,
      prompt: q.prompt,
      options: q.options,
      cognitive_level: q.cognitive_level,
      stage_type: q.stage_type,
      points: q.points,
      time_limit_seconds: q.time_limit_seconds,
      gift_reward: q.gift_reward,
      ...(q.figure_svg ? { figure_svg: q.figure_svg } : {}),
      ...(q.figure_url ? { figure_url: q.figure_url } : {}),
    })),
  };
}

export function gradeInteractiveGameAttempt(
  game: InteractiveGamePackage,
  rawAnswers: Record<string, string>,
  durationSeconds = 0
): {
  score: number;
  max_score: number;
  correct_count: number;
  total_questions: number;
  answers: Record<string, InteractiveGameAttemptAnswer>;
} {
  let score = 0;
  let maxScore = 0;
  let correctCount = 0;
  const answers: Record<string, InteractiveGameAttemptAnswer> = {};

  for (const q of game.questions) {
    const qPts = Math.max(1, Number(q.points) || 10);
    maxScore += qPts;
    const given = String(rawAnswers?.[q.id] ?? '').trim();
    const isCorrect = checkSingleGameQuestionAnswer(q, given);
    if (isCorrect) {
      correctCount += 1;
      score += qPts;
    }
    answers[q.id] = {
      answer: given,
      is_correct: isCorrect,
      points_earned: isCorrect ? qPts : 0,
      correct_answer: q.correct_answer,
      explanation: q.explanation,
    };
  }

  return {
    score,
    max_score: maxScore,
    correct_count: correctCount,
    total_questions: game.questions.length,
    answers,
  };
}

export function convertExamQuestionsToGameQuestions(
  examQuestions: ExamQuestionRecord[],
  options?: {
    mode?: InteractiveGameMode;
    secondsPerQuestion?: number;
    maxQuestions?: number;
  }
): InteractiveGameQuestion[] {
  const mode = options?.mode || 'golden_bell';
  const sec = clampInt(options?.secondsPerQuestion, 10, 180, 20);
  const limit = clampInt(options?.maxQuestions, 1, 40, 20);

  const selected: InteractiveGameQuestion[] = [];
  for (const row of examQuestions) {
    if (selected.length >= limit) break;
    if (row.part === 'multiple_choice' && Array.isArray(row.content?.options) && row.content.options.length >= 2) {
      const idx = selected.length;
      const ans = row.answer as { correct?: string; correct_answer?: string; explanation?: string };
      const rawCorrect = ans?.correct || ans?.correct_answer || '';
      selected.push({
        id: `gq_${idx + 1}`,
        order: idx + 1,
        question_type: 'mc',
        prompt: normalizeQuestionContent(row.content.prompt || ''),
        options: (['A', 'B', 'C', 'D'] as const).map((lbl, i) => ({
          label: lbl,
          text: normalizeQuestionContent(
            row.content.options?.find((o: { label: string; text: string }) => o.label === lbl)?.text ||
              row.content.options?.[i]?.text ||
              `Phương án ${lbl}`
          ),
        })),
        correct_answer: extractMcChoiceLetter(rawCorrect) || 'A',
        explanation: normalizeQuestionContent(ans?.explanation || ''),
        cognitive_level: row.content.cognitive_level,
        stage_type: mode === 'road_to_peak' && idx >= 6 ? 'speed_up' : 'normal',
        points: 10,
        time_limit_seconds: sec,
        gift_reward: DEFAULT_GIFT_REWARDS[idx % DEFAULT_GIFT_REWARDS.length],
        ...(row.content.figure_svg ? { figure_svg: row.content.figure_svg } : {}),
        ...(row.content.figure_url ? { figure_url: row.content.figure_url } : {}),
      });
    } else if (row.part === 'short_answer') {
      const idx = selected.length;
      const ans = row.answer as { correct?: string; correct_answer?: string; explanation?: string };
      const rawCorrect = ans?.correct || ans?.correct_answer || '';
      if (rawCorrect) {
        selected.push({
          id: `gq_${idx + 1}`,
          order: idx + 1,
          question_type: 'short',
          prompt: normalizeQuestionContent(row.content.prompt || ''),
          options: [],
          correct_answer: String(rawCorrect).trim(),
          explanation: normalizeQuestionContent(ans?.explanation || ''),
          cognitive_level: row.content.cognitive_level,
          stage_type: mode === 'road_to_peak' ? 'speed_up' : 'normal',
          points: 20,
          time_limit_seconds: sec,
          gift_reward: DEFAULT_GIFT_REWARDS[idx % DEFAULT_GIFT_REWARDS.length],
          ...(row.content.figure_svg ? { figure_svg: row.content.figure_svg } : {}),
          ...(row.content.figure_url ? { figure_url: row.content.figure_url } : {}),
        });
      }
    }
  }

  return selected;
}

/**
 * Tách nhanh các câu hỏi trắc nghiệm chuẩn (Câu 1: ... A. ... B. ... C. ... D. ... Đáp án: ...)
 * từ văn bản thuần (.txt / dán trực tiếp) để giảm tải cho AI khi định dạng đã sạch.
 */
export function parsePlainTextToGameQuestionsQuick(
  rawText: string,
  options?: { mode?: InteractiveGameMode; secondsPerQuestion?: number }
): InteractiveGameQuestion[] {
  const normalizedText = String(rawText || '').replace(/\r\n/g, '\n').trim();
  if (!normalizedText) return [];

  const blocks = normalizedText
    .split(/(?=^(?:Câu|Bài|Question)\s*\d+\s*[:.)])/gim)
    .map((b) => b.trim())
    .filter((b) => b.length >= 12);

  if (blocks.length === 0) return [];

  const parsed: InteractiveGameQuestion[] = [];
  const mode = options?.mode || 'golden_bell';
  const sec = clampInt(options?.secondsPerQuestion, 10, 180, 20);

  for (const blk of blocks) {
    const cleanPromptHeader = blk.replace(/^(?:Câu|Bài|Question)\s*\d+\s*[:.)]\s*/i, '');
    const optStartIdx = cleanPromptHeader.search(/(?:^|\n)\s*A\s*[.):]\s*/);
    if (optStartIdx < 4) continue;

    const prompt = cleanPromptHeader.slice(0, optStartIdx).trim();
    const tail = cleanPromptHeader.slice(optStartIdx).trim();
    const ansMatch = tail.match(/(?:^|\n)\s*(?:Đáp\s*án(?:\s*đúng)?|Answer)\s*[:.]\s*([A-D])/i);
    const expMatch = tail.match(/(?:^|\n)\s*(?:Giải\s*thích|Lời\s*giải|HD)\s*[:.]\s*([\s\S]+)$/i);

    const optPart = ansMatch ? tail.slice(0, ansMatch.index) : tail;
    const matchOpts = Array.from(
      optPart.matchAll(/(?:^|\s|\n)([A-D])\s*[.)]\s*([\s\S]*?)(?=(?:\s+[A-D]\s*[.)]|\n\s*[A-D]\s*[.)]|$))/g)
    );
    if (matchOpts.length < 4) continue;

    const optMap = new Map<string, string>();
    for (const m of matchOpts) {
      optMap.set(m[1].toUpperCase(), m[2].trim());
    }
    if (!optMap.has('A') || !optMap.has('B') || !optMap.has('C') || !optMap.has('D')) continue;

    const idx = parsed.length;
    parsed.push({
      id: `gq_${idx + 1}`,
      order: idx + 1,
      question_type: 'mc',
      prompt: normalizeQuestionContent(prompt),
      options: (['A', 'B', 'C', 'D'] as const).map((lbl) => ({
        label: lbl,
        text: normalizeQuestionContent(optMap.get(lbl) || ''),
      })),
      correct_answer: ansMatch ? ansMatch[1].toUpperCase() : 'A',
      explanation: normalizeQuestionContent(expMatch ? expMatch[1].trim() : ''),
      stage_type: mode === 'road_to_peak' && idx >= 6 ? 'speed_up' : 'normal',
      points: 10,
      time_limit_seconds: sec,
      gift_reward: DEFAULT_GIFT_REWARDS[idx % DEFAULT_GIFT_REWARDS.length],
    });
  }

  return parsed;
}
