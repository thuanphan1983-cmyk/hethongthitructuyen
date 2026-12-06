import { NextRequest, NextResponse } from 'next/server';
import {
  ADMIN_COOKIE_NAME,
  ROOT_TEACHER_ID,
  getAdminSessionFromToken,
} from '@/lib/adminAuth';
import {
  normalizeInteractiveGamePackage,
  type InteractiveGamePackage,
} from '@/lib/interactiveGames';
import { isNeonConfigured } from '@/lib/neon';
import {
  deleteInteractiveGameNeon,
  getInteractiveGameByIdNeon,
  getTeacherByIdNeon,
  listInteractiveGameAttemptsNeon,
  listInteractiveGamesNeon,
  saveInteractiveGameNeon,
} from '@/lib/neonDb';
import type { TeacherSession } from '@/lib/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function resolveSession(request: NextRequest): Promise<TeacherSession | null> {
  const token = request.cookies.get(ADMIN_COOKIE_NAME)?.value;
  const session = await getAdminSessionFromToken(token);
  if (!session) return null;

  if (session.teacherId !== ROOT_TEACHER_ID && isNeonConfigured()) {
    const teacher = await getTeacherByIdNeon(session.teacherId).catch(() => null);
    if (!teacher || !teacher.is_active) return null;
  }
  return session;
}

export async function GET(request: NextRequest) {
  try {
    const session = await resolveSession(request);
    if (!session) {
      return NextResponse.json(
        { error: 'Yêu cầu đăng nhập Giáo viên để xem kho trò chơi.' },
        { status: 401 }
      );
    }

    if (!isNeonConfigured()) {
      return NextResponse.json({
        success: true,
        storage: 'local',
        games: [],
      });
    }

    const id = request.nextUrl.searchParams.get('id')?.trim();
    if (id) {
      const game = await getInteractiveGameByIdNeon(id, session.teacherId);
      if (!game) {
        return NextResponse.json(
          { error: 'Không tìm thấy trò chơi hoặc bạn không có quyền truy cập.' },
          { status: 404 }
        );
      }
      const attempts = await listInteractiveGameAttemptsNeon(game.id, session.teacherId);
      return NextResponse.json({ success: true, storage: 'neon', game, attempts });
    }

    const games = await listInteractiveGamesNeon(session.teacherId);
    return NextResponse.json({
      success: true,
      storage: 'neon',
      games,
    });
  } catch (err: unknown) {
    console.error('Lỗi GET /api/games:', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Lỗi tải danh sách trò chơi.' },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await resolveSession(request);
    if (!session) {
      return NextResponse.json(
        { error: 'Yêu cầu đăng nhập Giáo viên để lưu trò chơi.' },
        { status: 401 }
      );
    }

    const body = (await request.json().catch(() => ({}))) as {
      game?: Partial<InteractiveGamePackage>;
    };
    if (!body.game) {
      return NextResponse.json({ error: 'Thiếu dữ liệu trò chơi cần lưu.' }, { status: 400 });
    }

    const normalized = normalizeInteractiveGamePackage(body.game);
    if (normalized.questions.length === 0) {
      return NextResponse.json(
        { error: 'Trò chơi cần có ít nhất 1 câu hỏi hợp lệ trước khi lưu.' },
        { status: 400 }
      );
    }

    if (!isNeonConfigured()) {
      return NextResponse.json({
        success: true,
        storage: 'local',
        game: {
          ...normalized,
          updated_at: new Date().toISOString(),
          created_at: normalized.created_at || new Date().toISOString(),
        },
      });
    }

    const saved = await saveInteractiveGameNeon(normalized, session.teacherId);
    return NextResponse.json({
      success: true,
      storage: 'neon',
      game: saved,
    });
  } catch (err: unknown) {
    console.error('Lỗi POST /api/games:', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Không thể lưu trò chơi.' },
      { status: 500 }
    );
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const session = await resolveSession(request);
    if (!session) {
      return NextResponse.json(
        { error: 'Yêu cầu đăng nhập Giáo viên để xóa trò chơi.' },
        { status: 401 }
      );
    }

    const id = request.nextUrl.searchParams.get('id')?.trim();
    if (!id) {
      return NextResponse.json({ error: 'Thiếu mã trò chơi cần xóa.' }, { status: 400 });
    }

    if (!isNeonConfigured()) {
      return NextResponse.json({ success: true, storage: 'local' });
    }

    await deleteInteractiveGameNeon(id, session.teacherId);
    return NextResponse.json({ success: true, storage: 'neon' });
  } catch (err: unknown) {
    console.error('Lỗi DELETE /api/games:', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Lỗi xóa trò chơi.' },
      { status: 500 }
    );
  }
}
