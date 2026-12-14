import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/auth/session';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const auth = await requireAdmin();
  if (auth.errorResponse) return auth.errorResponse;

  const clientId = process.env.LINKEDIN_CLIENT_ID;
  const clientSecret = process.env.LINKEDIN_CLIENT_SECRET;

  if (!clientId || !clientSecret) {
    return NextResponse.json(
      { error: 'LINKEDIN_CLIENT_ID and LINKEDIN_CLIENT_SECRET must be configured first' },
      { status: 400 }
    );
  }

  const redirectUri = `${req.nextUrl.origin}/api/auth/linkedin/callback`;
  const scope = 'openid profile w_member_social';
  const state = 'postpilot_linkedin';

  const url = `https://www.linkedin.com/oauth/v2/authorization?response_type=code&client_id=${encodeURIComponent(
    clientId
  )}&redirect_uri=${encodeURIComponent(redirectUri)}&state=${state}&scope=${encodeURIComponent(
    scope
  )}`;

  return NextResponse.redirect(url);
}
