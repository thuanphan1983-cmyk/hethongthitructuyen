import { NextRequest, NextResponse } from 'next/server';
import type { Part } from '@google/genai';
import { authenticateTeacherAiRequest } from '@/lib/aiRouteAuth';
import { sanitizeAiSourceQuestion, VALID_QUESTION_PARTS } from '@/lib/examMapper';
import { buildGeminiErrorPayload } from '@/lib/geminiError';
import { solveHsgQuestionWithPythonGemini } from '@/lib/geminiHsg';
import type { QuestionPart } from '@/lib/types';

function isSafePublicHttpsUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host.endsWith('.local') ||
      host === '0.0.0.0' ||
      host.startsWith('127.') ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
      host.includes(':')
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

async function buildOptionalFigureParts(
  figureUrl?: unknown,
  figureSvg?: unknown,
  requestOrigin?: string
): Promise<Part[]> {
  const parts: Part[] = [];

  if (typeof figureUrl === 'string' && figureUrl.trim()) {
    const trimmed = figureUrl.trim();
    const dataMatch = trimmed.match(
      /^data:(image\/(?:png|jpeg|jpg|webp|gif));base64,([A-Za-z0-9+/=\s]+)$/i
    );
    if (dataMatch) {
      const mimeType =
        dataMatch[1].toLowerCase() === 'image/jpg'
          ? 'image/jpeg'
          : dataMatch[1].toLowerCase();
      const base64 = dataMatch[2].replace(/\s+/g, '');
      if (base64.length > 0 && base64.length <= 5_500_000) {
        parts.push({ text: '[Hình minh họa gốc đính kèm của câu hỏi]' });
        parts.push({ inlineData: { data: base64, mimeType } });
      }
    } else {
      const resolvedUrl =
        trimmed.startsWith('/') && requestOrigin && !trimmed.startsWith('//')
          ? `${requestOrigin}${trimmed}`
          : trimmed;
      if (isSafePublicHttpsUrl(resolvedUrl)) {
        try {
          const res = await fetch(resolvedUrl, {
            signal: AbortSignal.timeout(6000),
          });
          if (res.ok) {
            const contentType = (res.headers.get('content-type') || '').toLowerCase();
            if (contentType.startsWith('image/')) {
              const buf = Buffer.from(await res.arrayBuffer());
              if (buf.length > 0 && buf.length <= 4 * 1024 * 1024) {
                parts.push({ text: '[Hình minh họa gốc đính kèm của câu hỏi]' });
                parts.push({
                  inlineData: {
                    data: buf.toString('base64'),
                    mimeType: contentType.split(';')[0].trim(),
                  },
                });
              }
            }
          }
        } catch {
          // Bỏ qua lỗi tải ảnh ngoài để vẫn giải bằng dữ kiện văn bản
        }
      }
    }
  }

  if (typeof figureSvg === 'string' && figureSvg.trim()) {
    const trimmedSvg = figureSvg.trim();
    if (trimmedSvg.length <= 32_000) {
      parts.push({
        text: `[Sơ đồ SVG minh họa kèm câu hỏi]\n${trimmedSvg}`,
      });
    } else {
      // Giữ trích xuất nhãn văn bản và phần đầu SVG nếu quá dài
      const textLabels = Array.from(
        trimmedSvg.matchAll(/<text\b[^>]*>([\s\S]*?)<\/text>/gi)
      )
        .map((m) => m[1].replace(/<[^>]+>/g, '').trim())
        .filter(Boolean);
      parts.push({
        text: `[Tóm tắt nhãn trên sơ đồ SVG minh họa]\nCác nhãn: ${textLabels.join(', ')}\n${trimmedSvg.slice(0, 24_000)}`,
      });
    }
  }

  return parts;
}

export async function handleSolveHsgQuestionRequest(request: NextRequest) {
  try {
    const body = (await request.json().catch(() => ({}))) as {
      part?: QuestionPart;
      subject?: string;
      questionNumber?: number;
      points?: number;
      examTitle?: string;
      examDescription?: string;
      question?: unknown;
      figureUrl?: string;
      figureSvg?: string;
      geminiApiKey?: string;
    };

    const bodyApiKey = typeof body.geminiApiKey === 'string' ? body.geminiApiKey.trim() : '';
    const auth = await authenticateTeacherAiRequest(request, bodyApiKey);
    if (!auth.ok) {
      return auth.response;
    }

    if (!body.part || !VALID_QUESTION_PARTS.has(body.part)) {
      return NextResponse.json(
        {
          error:
            'Thiếu hoặc sai loại phần câu hỏi (multiple_choice / true_false / short_answer / essay).',
        },
        { status: 400 }
      );
    }

    const sanitized = sanitizeAiSourceQuestion(
      body.question,
      Math.max(0, (Number(body.questionNumber) || 1) - 1)
    );
    if (!sanitized) {
      return NextResponse.json(
        { error: 'Thiếu nội dung câu hỏi để giải chuyên sâu bằng Python & Gemini Pro.' },
        { status: 400 }
      );
    }

    const questionNumber = Math.max(
      1,
      Math.round(Number(body.questionNumber) || sanitized.question_number || 1)
    );
    const points = Number(body.points) > 0 ? Number(body.points) : sanitized.points;
    const rawQObj = (body.question && typeof body.question === 'object'
      ? body.question
      : {}) as Record<string, unknown>;

    const extraParts = await buildOptionalFigureParts(
      body.figureUrl || rawQObj.figure_url || rawQObj.image_url,
      body.figureSvg || rawQObj.figure_svg || rawQObj.svg_code,
      request.nextUrl?.origin
    );

    // Xóa sạch đáp án & lời giải cũ trước khi giải lại độc lập để triệt tiêu thiên lệch / kế thừa đáp án sai
    const cleanSourceQuestion = {
      ...sanitized,
      correct_answer: undefined,
      accepted_variants: undefined,
      solution: undefined,
      rubric: undefined,
      ...(sanitized.statements
        ? {
            statements: sanitized.statements.map((st) => ({
              label: st.label,
              text: st.text,
              is_true: false,
            })),
          }
        : {}),
    };

    const result = await solveHsgQuestionWithPythonGemini({
      part: body.part,
      subject: typeof body.subject === 'string' ? body.subject.trim() : undefined,
      questionNumber,
      points,
      examTitle:
        (typeof body.examTitle === 'string' ? body.examTitle.trim() : '') ||
        'Đề thi',
      examDescription:
        typeof body.examDescription === 'string' ? body.examDescription.trim() : '',
      question: cleanSourceQuestion,
      extraParts,
      teacherId: auth.session.teacherId,
      apiKey: auth.clientApiKey,
      apiKeys: auth.clientApiKeys,
    });

    return NextResponse.json({
      success: true,
      part: result.part,
      question: result.question,
      modelUsed: result.modelUsed,
      usedPythonTool: result.usedPythonTool,
      verifiedBySecondPass: result.verifiedBySecondPass,
      ...(result.discrepancyFixed ? { discrepancyFixed: result.discrepancyFixed } : {}),
    });
  } catch (err: unknown) {
    console.error('Lỗi giải câu hỏi HSG / Pro Python:', err);
    const { status, body } = buildGeminiErrorPayload(
      err,
      'Lỗi AI khi giải chuyên sâu bằng Python & Gemini Pro.'
    );
    return NextResponse.json(body, { status });
  }
}
