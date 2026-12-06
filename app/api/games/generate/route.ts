import mammoth from 'mammoth';
import { NextRequest, NextResponse } from 'next/server';
import { authenticateTeacherAiRequest } from '@/lib/aiRouteAuth';
import { extractWordAnswerMarkers } from '@/lib/docxParser';
import { buildGeminiErrorPayload } from '@/lib/geminiError';
import { generateInteractiveGameWithGemini } from '@/lib/geminiInteractiveGame';
import type { InteractiveGameMode, InteractiveGameSourceMode } from '@/lib/interactiveGames';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

async function extractTextFromUploadedFile(file: File): Promise<string> {
  const name = (file.name || '').toLowerCase();
  const ab = await file.arrayBuffer();
  const buf = Buffer.from(ab);

  if (name.endsWith('.docx')) {
    const raw = await mammoth.extractRawText({ buffer: buf });
    const markers = await extractWordAnswerMarkers(buf).catch(() => [] as string[]);
    const textBody = (raw.value || '').trim();
    if (markers.length > 0) {
      return `${textBody}\n\n--- GỢI Ý ĐÁP ÁN ĐƯỢC TÔ ĐẬM/GẠCH CHÂN TRONG WORD ---\n${markers.join('\n')}`;
    }
    return textBody;
  }

  return buf.toString('utf8').trim();
}

export async function POST(request: NextRequest) {
  try {
    const contentType = request.headers.get('content-type') || '';

    let sourceMode: InteractiveGameSourceMode = 'topic';
    let mode: InteractiveGameMode = 'golden_bell';
    let subject = 'Toán học';
    let grade = 12;
    let chapterName = '';
    let lessonName = '';
    let lessonNames: string[] = [];
    let allLessonsInChapter = false;
    let knowledgeFocus = '';
    let unitDetails:
      | {
          bietYccd?: string;
          hieuYccd?: string;
          vandungYccd?: string;
          vandungCaoYccd?: string;
        }
      | undefined;
    let topicPrompt = '';
    let uploadedRawText = '';
    let questionCount = 10;
    let secondsPerQuestion = 20;
    let cognitiveProfile = '';
    let geminiApiKey: string | undefined;

    if (contentType.includes('multipart/form-data')) {
      const form = await request.formData();
      sourceMode = (String(form.get('sourceMode') || 'upload') as InteractiveGameSourceMode);
      mode = (String(form.get('mode') || 'golden_bell') as InteractiveGameMode);
      subject = String(form.get('subject') || 'Toán học');
      grade = Number(form.get('grade') || 12);
      chapterName = String(form.get('chapterName') || '');
      lessonName = String(form.get('lessonName') || '');
      knowledgeFocus = String(form.get('knowledgeFocus') || '');
      topicPrompt = String(form.get('topicPrompt') || '');
      uploadedRawText = String(form.get('uploadedRawText') || '');
      questionCount = Number(form.get('questionCount') || 10);
      secondsPerQuestion = Number(form.get('secondsPerQuestion') || 20);
      cognitiveProfile = String(form.get('cognitiveProfile') || '');
      const keyVal = form.get('geminiApiKey');
      if (typeof keyVal === 'string' && keyVal.trim()) geminiApiKey = keyVal.trim();

      const fileEntry = form.get('file');
      if (fileEntry instanceof File && fileEntry.size > 0) {
        const extracted = await extractTextFromUploadedFile(fileEntry);
        uploadedRawText = [uploadedRawText, extracted].filter(Boolean).join('\n\n');
      }
    } else {
      const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
      if (body.sourceMode === 'kntt' || body.sourceMode === 'topic' || body.sourceMode === 'upload') {
        sourceMode = body.sourceMode;
      }
      if (body.mode === 'golden_bell' || body.mode === 'road_to_peak' || body.mode === 'mystery_boxes') {
        mode = body.mode;
      }
      if (typeof body.subject === 'string') subject = body.subject;
      if (body.grade !== undefined) grade = Number(body.grade) || 12;
      if (typeof body.chapterName === 'string') chapterName = body.chapterName;
      if (typeof body.lessonName === 'string') lessonName = body.lessonName;
      if (Array.isArray(body.lessonNames)) {
        lessonNames = body.lessonNames.map((x) => String(x || '').trim()).filter(Boolean);
      }
      if (typeof body.allLessonsInChapter === 'boolean') {
        allLessonsInChapter = body.allLessonsInChapter;
      }
      if (typeof body.knowledgeFocus === 'string') knowledgeFocus = body.knowledgeFocus;
      if (body.unitDetails && typeof body.unitDetails === 'object') {
        const ud = body.unitDetails as Record<string, unknown>;
        unitDetails = {
          bietYccd: typeof ud.bietYccd === 'string' ? ud.bietYccd : undefined,
          hieuYccd: typeof ud.hieuYccd === 'string' ? ud.hieuYccd : undefined,
          vandungYccd: typeof ud.vandungYccd === 'string' ? ud.vandungYccd : undefined,
          vandungCaoYccd: typeof ud.vandungCaoYccd === 'string' ? ud.vandungCaoYccd : undefined,
        };
      }
      if (typeof body.topicPrompt === 'string') topicPrompt = body.topicPrompt;
      if (typeof body.uploadedRawText === 'string') uploadedRawText = body.uploadedRawText;
      if (body.questionCount !== undefined) questionCount = Number(body.questionCount) || 10;
      if (body.secondsPerQuestion !== undefined) secondsPerQuestion = Number(body.secondsPerQuestion) || 20;
      if (typeof body.cognitiveProfile === 'string') cognitiveProfile = body.cognitiveProfile;
      if (typeof body.geminiApiKey === 'string' && body.geminiApiKey.trim()) {
        geminiApiKey = body.geminiApiKey.trim();
      }
    }

    const auth = await authenticateTeacherAiRequest(request, geminiApiKey);
    if (!auth.ok) {
      return auth.response;
    }

    if (sourceMode === 'topic' && !topicPrompt.trim() && !knowledgeFocus.trim() && !lessonName.trim()) {
      return NextResponse.json(
        { error: 'Vui lòng nhập bài học hoặc phần kiến thức cụ thể muốn tạo trò chơi.' },
        { status: 400 }
      );
    }
    if (sourceMode === 'upload' && !uploadedRawText.trim()) {
      return NextResponse.json(
        { error: 'Vui lòng tải file (.docx / .pdf / .txt) hoặc dán nội dung câu hỏi.' },
        { status: 400 }
      );
    }

    const result = await generateInteractiveGameWithGemini({
      sourceMode,
      mode,
      subject,
      grade,
      chapterName,
      lessonName,
      lessonNames,
      allLessonsInChapter,
      knowledgeFocus,
      unitDetails,
      topicPrompt,
      uploadedRawText,
      questionCount,
      secondsPerQuestion,
      cognitiveProfile,
      teacherId: auth.session.teacherId,
      apiKey: auth.clientApiKey,
      apiKeys: auth.clientApiKeys,
    });

    return NextResponse.json({
      success: true,
      game: result.game,
      modelUsed: result.modelUsed,
    });
  } catch (err: unknown) {
    console.error('Lỗi POST /api/games/generate:', err);
    const { status, body } = buildGeminiErrorPayload(
      err,
      'Không thể tạo bộ câu hỏi trò chơi bằng AI. Dữ liệu bạn đã nhập vẫn được giữ nguyên, vui lòng thử lại.'
    );
    return NextResponse.json(body, { status });
  }
}
