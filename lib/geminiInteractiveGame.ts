import { Schema, Type } from '@google/genai';
import {
  GEMINI_CONVERT_MODEL_CHAIN,
  generateStructuredJsonWithFallback,
  getSubjectExpertPersona,
} from './gemini';
import {
  DEFAULT_GIFT_REWARDS,
  GAME_COGNITIVE_PROFILES,
  normalizeInteractiveGamePackage,
  type InteractiveGameMode,
  type InteractiveGamePackage,
  type InteractiveGameSourceMode,
} from './interactiveGames';
import { pickDefaultMysteryPictureTemplate } from './mysteryPictureLibrary';
import { formatKnttCurriculumPromptReference } from './knttCurriculum';
import { normalizeExamSubject } from './subjects';

const GAME_QUESTION_OPTION_SCHEMA: Schema = {
  type: Type.OBJECT,
  required: ['label', 'text'],
  properties: {
    label: { type: Type.STRING },
    text: { type: Type.STRING },
  },
};

const GAME_PACKAGE_SCHEMA: Schema = {
  type: Type.OBJECT,
  required: ['title', 'description', 'secret_picture_caption', 'questions'],
  properties: {
    title: { type: Type.STRING },
    description: { type: Type.STRING },
    secret_picture_caption: { type: Type.STRING },
    questions: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        required: [
          'question_type',
          'prompt',
          'options',
          'correct_answer',
          'explanation',
          'cognitive_level',
          'stage_type',
          'points',
          'gift_reward',
        ],
        properties: {
          question_type: { type: Type.STRING },
          prompt: { type: Type.STRING },
          options: {
            type: Type.ARRAY,
            items: GAME_QUESTION_OPTION_SCHEMA,
          },
          correct_answer: { type: Type.STRING },
          explanation: { type: Type.STRING },
          cognitive_level: { type: Type.STRING },
          stage_type: { type: Type.STRING },
          points: { type: Type.INTEGER },
          gift_reward: { type: Type.STRING },
        },
      },
    },
  },
};

export interface GenerateInteractiveGameInput {
  sourceMode: InteractiveGameSourceMode;
  mode: InteractiveGameMode;
  subject?: string;
  grade?: number;
  chapterName?: string;
  lessonName?: string;
  topicPrompt?: string;
  uploadedRawText?: string;
  questionCount?: number;
  secondsPerQuestion?: number;
  cognitiveProfile?: string;
  teacherId?: string;
  apiKey?: string;
  apiKeys?: string[];
  allowSystemKeyFallback?: boolean;
}

interface RawGeminiGameResponse {
  title?: string;
  description?: string;
  secret_picture_caption?: string;
  questions?: Array<{
    question_type?: string;
    prompt?: string;
    options?: Array<{ label?: string; text?: string }>;
    correct_answer?: string;
    explanation?: string;
    cognitive_level?: string;
    stage_type?: string;
    points?: number;
    gift_reward?: string;
  }>;
}

function getModePromptGuidance(mode: InteractiveGameMode, questionCount: number): string {
  if (mode === 'golden_bell') {
    return `MÔ TÍP TRÒ CHƠI: RUNG CHUÔNG VÀNG (${questionCount} câu hỏi tăng dần kịch tính).
- Bố cục các câu theo nhịp đấu trí: 35% đầu khởi động nhẹ nhàng (Nhận biết), 40% giữa phân loại (Thông hiểu), 25% cuối tăng tốc về đích (Vận dụng / Vận dụng cao nhẹ).
- Dùng "question_type": "mc" (4 phương án A, B, C, D rõ ràng để cả lớp cùng giơ bảng/bấm chọn nhanh), points = 10.`;
  }
  if (mode === 'road_to_peak') {
    return `MÔ TÍP TRÒ CHƠI: ĐƯỜNG LÊN ĐỈNH (${questionCount} chặng leo núi theo đội hoặc cá nhân).
- Phân rõ "stage_type" cho từng câu: khoảng 60% đầu là "normal" (10 điểm), khoảng 25–30% tiếp theo là "speed_up" (Câu Tăng tốc — 20 điểm), và câu cuối cùng (hoặc 1–2 câu chốt) là "boss" (Câu Về đích — 30 điểm).
- Giải thích ngắn gọn, súc tích để MC/Giáo viên đọc chốt nhanh trong 10 giây.`;
  }
  return `MÔ TÍP TRÒ CHƠI: LẬT MỞ Ô SỐ KHÁM PHÁ HÌNH ẢNH BÍ MẬT (${questionCount} ô số che ảnh).
- Mỗi câu tương ứng 1 ô số che phủ một phần bức ảnh bí mật, cân bằng kiến thức trọng tâm để học sinh giải nhanh; điểm mỗi ô là 10 điểm ("points": 10).
- Điền "gift_reward" (ví dụ: "+10 điểm nhóm", "Mở khóa mảnh ảnh (+10đ)") và "secret_picture_caption" là 1 thông điệp bài học súc tích.`;
}

export async function generateInteractiveGameWithGemini(
  input: GenerateInteractiveGameInput
): Promise<{ game: InteractiveGamePackage; modelUsed: string }> {
  const subject = normalizeExamSubject(input.subject);
  const grade = Math.max(1, Math.min(12, Math.round(Number(input.grade) || 12)));
  const questionCount = Math.max(3, Math.min(20, Math.round(Number(input.questionCount) || 10)));
  const secondsPerQuestion = Math.max(
    10,
    Math.min(120, Math.round(Number(input.secondsPerQuestion) || 20))
  );
  const cognitiveProfile = (input.cognitiveProfile || GAME_COGNITIVE_PROFILES[1]).trim();
  const modeGuidance = getModePromptGuidance(input.mode, questionCount);
  const persona = getSubjectExpertPersona(subject);

  let sourceSection = '';
  if (input.sourceMode === 'kntt') {
    const knttRef = formatKnttCurriculumPromptReference({
      subject,
      grade,
      examType: 'Ôn tập',
      promptText: `${input.chapterName || ''} ${input.lessonName || ''} ${input.topicPrompt || ''}`,
    });
    sourceSection = `NGUỒN DỮ LIỆU 1 — BÀI HỌC SGK CT GDPT 2018 (BỘ KẾT NỐI TRI THỨC VỚI CUỘC SỐNG):
- Môn học: ${subject} · Lớp ${grade}
- Chương / Chủ đề: ${input.chapterName || 'Theo mạch kiến thức lớp đã chọn'}
- Bài học cụ thể: ${input.lessonName || 'Trọng tâm bài học KNTT'}
${input.topicPrompt?.trim() ? `- Lưu ý thêm của giáo viên: ${input.topicPrompt.trim()}` : ''}
${knttRef ? `\n${knttRef}\n` : ''}`;
  } else if (input.sourceMode === 'upload') {
    const rawClip = String(input.uploadedRawText || '').trim().slice(0, 18000);
    sourceSection = `NGUỒN DỮ LIỆU 3 — CHUẨN HÓA BỘ CÂU HỎI TẢI LÊN:
- Nhiệm vụ: Đọc kỹ nội dung câu hỏi/tài liệu giáo viên cung cấp bên dưới (có thể là văn bản dán, trích xuất .docx/.pdf/.txt), chuẩn hóa tối đa ${questionCount} câu hỏi hay nhất thành dạng trò chơi trắc nghiệm 4 lựa chọn A, B, C, D rõ ràng kèm đáp án chính xác và lời giải ngắn gọn.
- Giữ nguyên số liệu và tinh thần câu hỏi gốc; nếu câu gốc thiếu đáp án đúng hoặc thiếu giải thích ngắn gọn thì tự giải chính xác tuyệt đối để điền vào "correct_answer" và "explanation". Nếu câu gốc là Đúng/Sai hoặc Tự luận ngắn, hãy chuyển khéo léo thành câu hỏi trắc nghiệm 4 lựa chọn chuẩn mực bám sát dữ kiện đó.
- NỘI DUNG TẢI LÊN:
"""
${rawClip}
"""`;
  } else {
    sourceSection = `NGUỒN DỮ LIỆU 2 — CHỦ ĐỀ / YÊU CẦU TỰ DO CỦA GIÁO VIÊN:
- Môn học: ${subject} · Lớp ${grade}
- Mô tả / Chủ đề: ${input.topicPrompt?.trim() || `Ôn tập kiến thức trọng tâm ${subject} lớp ${grade}`}
- Nếu chủ đề liên quan CT GDPT 2018, ưu tiên ngữ liệu chuẩn bộ SGK Kết nối tri thức với cuộc sống.`;
  }

  const systemInstruction = `${persona}
Bạn đang biên soạn BỘ CÂU HỎI TRÒ CHƠI DẠY HỌC TƯƠNG TÁC trình chiếu trên lớp & giao học sinh làm tại nhà.

YÊU CẦU KỸ THUẬT & SƯ PHẠM BẮT BUỘC:
1. Sinh đúng cấu trúc JSON theo schema. Sinh CHÍNH XÁC ${input.sourceMode === 'upload' ? `tối đa ${questionCount}` : questionCount} câu hỏi (chất lượng cao, không trùng lặp ý).
2. MỌI câu hỏi dùng "question_type": "mc" với ĐÚNG 4 phương án label "A", "B", "C", "D" (ngắn gọn, súc tích để học sinh đọc nhanh trên máy chiếu/điện thoại) và 1 đáp án đúng duy nhất ("correct_answer" chỉ ghi đúng 1 chữ cái in hoa: "A", "B", "C" hoặc "D").
3. Độ chính xác toán học / khoa học TUYỆT ĐỐI 100%: tự giải thử lại mọi phép tính, kiểm tra kỹ điều kiện xác định, đơn vị đo, cân bằng phương trình hóa học; 3 phương án nhiễu phải hợp lý và khác nhau rõ rệt.
4. Định dạng công thức bằng LaTeX chuẩn KaTeX nội tuyến \`$...$\` (ví dụ \`$\\frac{1}{2}$\`, \`$\\lim\\limits_{x \\to 0} f(x)$\`, \`$\\ce{H2SO4}$\`), escape mọi dấu backslash trong JSON (\`\\\\frac\`, \`\\\\sqrt\`, \`\\\\to\`).
5. "explanation": viết thật gọn (1–3 câu) nêu công thức/mẹo nhớ/bước giải cốt lõi để trình chiếu ngay trên lớp sau khi hết giờ.
6. Mức độ nhận thức ưu tiên theo cấu hình: "${cognitiveProfile}". Sử dụng giá trị chuẩn cho "cognitive_level": "NB" | "TH" | "VD" | "VDC".
7. Phân bố đều vị trí đáp án đúng A, B, C, D ngẫu nhiên (tránh dồn toàn bộ vào 1 chữ cái).

${modeGuidance}

${sourceSection}`;

  const userPrompt = `Hãy tạo ngay bộ câu hỏi trò chơi "${input.mode}" cho môn ${subject} lớp ${grade}, cấu hình ${questionCount} câu, thời lượng ${secondsPerQuestion} giây/câu, mức độ "${cognitiveProfile}". Chỉ trả về JSON hợp lệ.`;

  const { data, modelUsed } = await generateStructuredJsonWithFallback<RawGeminiGameResponse>({
    teacherId: input.teacherId,
    apiKey: input.apiKey,
    apiKeys: input.apiKeys,
    allowSystemKeyFallback: input.allowSystemKeyFallback,
    parts: [{ text: userPrompt }],
    systemInstruction,
    responseSchema: GAME_PACKAGE_SCHEMA,
    temperature: 0.35,
    maxOutputTokens: 16384,
    modelChain: GEMINI_CONVERT_MODEL_CHAIN,
    firstChunkTimeoutMs: 9500,
    attemptTimeoutMs: 42000,
    totalBudgetMs: 56000,
  });

  const defaultMysteryTemplate =
    input.mode === 'mystery_boxes' ? pickDefaultMysteryPictureTemplate(subject) : null;

  const normalized = normalizeInteractiveGamePackage({
    title: data?.title || input.lessonName || `Trò chơi ${subject} ${grade}`,
    description:
      data?.description ||
      `Hoạt động tương tác ${subject} lớp ${grade} (${questionCount} câu • ${secondsPerQuestion}s/câu)`,
    secret_picture_caption: data?.secret_picture_caption || defaultMysteryTemplate?.title,
    golden_bell_elimination: input.mode === 'golden_bell',
    ...(defaultMysteryTemplate
      ? {
          mystery_picture: {
            template_id: defaultMysteryTemplate.id,
            title: defaultMysteryTemplate.title,
            image_url: defaultMysteryTemplate.image_url,
            prompt: defaultMysteryTemplate.question_prompt,
            options: defaultMysteryTemplate.options.map((o) => ({ ...o })),
            correct_answer: defaultMysteryTemplate.correct_answer,
            explanation: defaultMysteryTemplate.explanation,
            bonus_points: 50,
          },
        }
      : {}),
    subject,
    grade,
    curriculum_source: input.sourceMode,
    chapter_name: input.chapterName,
    lesson_name: input.lessonName,
    mode: input.mode,
    seconds_per_question: secondsPerQuestion,
    cognitive_profile: cognitiveProfile,
    homework_enabled: true,
    allow_retry: true,
    sound_enabled_default: true,
    questions: (Array.isArray(data?.questions) ? data.questions : []).map((q, idx) => ({
      id: `gq_${idx + 1}`,
      order: idx + 1,
      question_type: q?.question_type === 'short' ? 'short' : 'mc',
      prompt: q?.prompt || '',
      options: (Array.isArray(q?.options) ? q.options : []).map((o, oi) => ({
        label: (['A', 'B', 'C', 'D'][oi] || 'A') as 'A' | 'B' | 'C' | 'D',
        text: o?.text || '',
      })),
      correct_answer: q?.correct_answer || 'A',
      explanation: q?.explanation || '',
      cognitive_level: q?.cognitive_level as InteractiveGamePackage['questions'][number]['cognitive_level'],
      stage_type:
        q?.stage_type === 'speed_up' || q?.stage_type === 'boss' || q?.stage_type === 'normal'
          ? q.stage_type
          : 'normal',
      points: input.mode === 'mystery_boxes' ? 10 : typeof q?.points === 'number' ? q.points : 10,
      time_limit_seconds: secondsPerQuestion,
      gift_reward: q?.gift_reward,
    })),
  });

  if (normalized.questions.length === 0) {
    throw new Error('AI không trả về câu hỏi hợp lệ cho trò chơi. Vui lòng thử lại.');
  }

  return { game: normalized, modelUsed };
}
