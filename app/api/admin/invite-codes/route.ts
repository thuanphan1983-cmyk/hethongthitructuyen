import { NextRequest, NextResponse } from 'next/server';
import { requireSuperAdminApi } from '@/lib/superAdminApiAuth';
import {
  createInviteCodeNeon,
  deleteInviteCodeNeon,
  listInviteCodesNeon,
  updateInviteCodeNeon,
} from '@/lib/neonDb';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const auth = await requireSuperAdminApi(request);
  if (!auth.ok) {
    return auth.response;
  }
  try {
    const inviteCodes = await listInviteCodesNeon();
    return NextResponse.json({ inviteCodes });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Không tải được danh sách mã mời.' },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireSuperAdminApi(request);
  if (!auth.ok) {
    return auth.response;
  }
  try {
    const body = (await request.json().catch(() => ({}))) as {
      code?: string;
      max_uses?: number | null;
      note?: string | null;
    };
    const inviteCode = await createInviteCodeNeon({
      code: typeof body.code === 'string' ? body.code : undefined,
      max_uses: body.max_uses ?? null,
      note: body.note ?? null,
      created_by: auth.session.teacherId,
    });
    return NextResponse.json({ inviteCode });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Không thể tạo mã mời.' },
      { status: 400 }
    );
  }
}

export async function PATCH(request: NextRequest) {
  const auth = await requireSuperAdminApi(request);
  if (!auth.ok) {
    return auth.response;
  }
  try {
    const body = (await request.json().catch(() => ({}))) as {
      id?: string;
      is_active?: boolean;
      max_uses?: number | null;
      note?: string | null;
    };
    if (!body.id) {
      return NextResponse.json({ error: 'Thiếu ID mã mời.' }, { status: 400 });
    }
    const inviteCode = await updateInviteCodeNeon(body.id, {
      ...(typeof body.is_active === 'boolean' ? { is_active: body.is_active } : {}),
      ...(body.max_uses !== undefined ? { max_uses: body.max_uses } : {}),
      ...(body.note !== undefined ? { note: body.note } : {}),
    });
    return NextResponse.json({ inviteCode });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Không thể cập nhật mã mời.' },
      { status: 400 }
    );
  }
}

export async function DELETE(request: NextRequest) {
  const auth = await requireSuperAdminApi(request);
  if (!auth.ok) {
    return auth.response;
  }
  try {
    const id = request.nextUrl.searchParams.get('id') || '';
    if (!id) {
      return NextResponse.json({ error: 'Thiếu ID mã mời cần xóa.' }, { status: 400 });
    }
    await deleteInviteCodeNeon(id);
    return NextResponse.json({ success: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Không thể xóa mã mời.' },
      { status: 400 }
    );
  }
}
