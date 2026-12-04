import { NextRequest, NextResponse } from 'next/server';
import { authenticateTeacherAiRequest } from '@/lib/aiRouteAuth';
import { redrawSingleQuestionFigureToSgkWithGemini } from '@/lib/gemini';
import { buildGeminiErrorPayload } from '@/lib/geminiError';

export const maxDuration = 60;
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json().catch(() => ({}))) as {
      imageUrl?: string;
      imageBase64?: string;
      mimeType?: string;
      prompt?: string;
      subject?: string;
      geminiApiKey?: string;
    };

    const bodyApiKey = typeof body.geminiApiKey === 'string' ? body.geminiApiKey.trim() : '';
    const auth = await authenticateTeacherAiRequest(request, bodyApiKey);
    if (!auth.ok) {
      return auth.response;
    }

    const imageUrl = typeof body.imageUrl === 'string' ? body.imageUrl.trim() : '';
    const imageBase64 = typeof body.imageBase64 === 'string' ? body.imageBase64.trim() : '';
    if (!imageUrl && !imageBase64) {
      return NextResponse.json(
        { error: 'Thiếu ảnh hình vẽ gốc để dựng lại chuẩn SGK.' },
        { status: 400 }
      );
    }

    const result = await redrawSingleQuestionFigureToSgkWithGemini({
      imageUrl: imageUrl || undefined,
      imageBase64: imageBase64 || undefined,
      mimeType: typeof body.mimeType === 'string' ? body.mimeType.trim() : undefined,
      prompt: typeof body.prompt === 'string' ? body.prompt.trim() : undefined,
      subject: typeof body.subject === 'string' ? body.subject.trim() : undefined,
      teacherId: auth.session.teacherId,
      apiKey: auth.clientApiKey,
      apiKeys: auth.clientApiKeys,
    });

    return NextResponse.json({
      success: true,
      figure_svg: result.figure_svg,
      ...(result.variation_table ? { variation_table: result.variation_table } : {}),
      ...(result.function_graph ? { function_graph: result.function_graph } : {}),
      ...(result.figure_type ? { figure_type: result.figure_type } : {}),
      modelUsed: result.modelUsed,
    });
  } catch (err: unknown) {
    console.error('Lỗi /api/exams/redraw-figure:', err);
    const { status, body } = buildGeminiErrorPayload(
      err,
      'Không thể dựng lại hình vẽ chuẩn SGK từ ảnh này.'
    );
    return NextResponse.json(body, { status });
  }
}
