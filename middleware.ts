import { NextRequest, NextResponse } from 'next/server';
import { ADMIN_COOKIE_NAME, getAdminSessionFromToken } from '@/lib/adminAuth';
import { isAdminRole } from '@/lib/types';

export async function middleware(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const token = request.cookies.get(ADMIN_COOKIE_NAME)?.value;
  const session = await getAdminSessionFromToken(token);
  const isAuthed = session !== null;

  if (pathname === '/login') {
    if (isAuthed) {
      const nextParam = request.nextUrl.searchParams.get('next') || '/';
      const safeNext =
        nextParam.startsWith('/') && !nextParam.startsWith('//') ? nextParam : '/';
      return NextResponse.redirect(new URL(safeNext, request.url));
    }
    return NextResponse.next();
  }

  if (pathname.startsWith('/api/parse-exam')) {
    if (!isAuthed) {
      return NextResponse.json(
        { error: 'Yêu cầu đăng nhập Giáo viên để sử dụng tính năng này.' },
        { status: 401 }
      );
    }
    return NextResponse.next();
  }

  if (
    pathname.startsWith('/api/admin/teachers') ||
    pathname.startsWith('/api/admin/invite-codes')
  ) {
    if (!session || !isAdminRole(session.role)) {
      return NextResponse.json(
        { error: 'Chỉ quản trị gốc (Admin / Super Admin) mới có quyền thực hiện thao tác này.' },
        { status: session ? 403 : 401 }
      );
    }
    return NextResponse.next();
  }

  if (pathname === '/' || pathname.startsWith('/admin')) {
    if (!isAuthed) {
      const loginUrl = new URL('/login', request.url);
      const target = `${pathname}${search}`;
      if (target && target !== '/') {
        loginUrl.searchParams.set('next', target);
      }
      return NextResponse.redirect(loginUrl);
    }
    if (pathname.startsWith('/admin/teachers') && !isAdminRole(session.role)) {
      return NextResponse.redirect(new URL('/', request.url));
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    '/',
    '/login',
    '/admin/:path*',
    '/api/parse-exam',
    '/api/admin/teachers/:path*',
    '/api/admin/invite-codes/:path*',
  ],
};
