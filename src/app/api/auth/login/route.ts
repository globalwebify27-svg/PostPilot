import { NextRequest, NextResponse } from 'next/server';
import { getSessionCookieConfig, signSessionToken } from '@/lib/auth/session';

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as { email?: string; password?: string };
    const adminEmail = process.env.ADMIN_EMAIL || 'admin@postpilot.local';
    const adminPassword = process.env.ADMIN_PASSWORD || 'admin123';

    if (body.email !== adminEmail || body.password !== adminPassword) {
      return NextResponse.json({ error: 'Invalid email or password' }, { status: 401 });
    }

    const token = signSessionToken(adminEmail);
    const res = NextResponse.json({ ok: true, email: adminEmail });
    res.cookies.set(getSessionCookieConfig(token));
    return res;
  } catch {
    return NextResponse.json({ error: 'Invalid login request' }, { status: 400 });
  }
}
