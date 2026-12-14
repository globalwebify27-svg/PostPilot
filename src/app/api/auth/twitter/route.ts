import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/auth/session';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const auth = await requireAdmin();
  if (auth.errorResponse) return auth.errorResponse;

  const clientId = process.env.TWITTER_CLIENT_ID;
  if (!clientId) {
    return NextResponse.json(
      { error: 'TWITTER_CLIENT_ID and TWITTER_CLIENT_SECRET must be configured first' },
      { status: 400 }
    );
  }

  const codeVerifier = crypto.randomBytes(32).toString('base64url');
  const codeChallenge = crypto.createHash('sha256').update(codeVerifier).digest('base64url');
  const redirectUri = `${req.nextUrl.origin}/api/auth/twitter/callback`;
  const scope = 'tweet.read tweet.write users.read media.write offline.access';

  const url = `https://twitter.com/i/oauth2/authorize?response_type=code&client_id=${encodeURIComponent(
    clientId
  )}&redirect_uri=${encodeURIComponent(redirectUri)}&scope=${encodeURIComponent(
    scope
  )}&state=postpilot_twitter&code_challenge=${codeChallenge}&code_challenge_method=S256`;

  const res = NextResponse.redirect(url);
  res.cookies.set('twitter_pkce_verifier', codeVerifier, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: 600,
  });
  return res;
}
