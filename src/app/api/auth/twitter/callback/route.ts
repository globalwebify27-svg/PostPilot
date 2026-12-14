import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/auth/session';
import { Notification } from '@/lib/db/models/Notification';
import { SocialAccount } from '@/lib/db/models/SocialAccount';
import { connectToDatabase } from '@/lib/db/mongoose';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const auth = await requireAdmin();
  if (auth.errorResponse) return auth.errorResponse;

  const code = req.nextUrl.searchParams.get('code');
  const codeVerifier = req.cookies.get('twitter_pkce_verifier')?.value;
  if (!code || !codeVerifier) {
    return NextResponse.redirect(new URL('/?oauth_error=missing_code_or_verifier', req.url));
  }

  try {
    await connectToDatabase();
    const clientId = process.env.TWITTER_CLIENT_ID!;
    const clientSecret = process.env.TWITTER_CLIENT_SECRET;
    const redirectUri = `${req.nextUrl.origin}/api/auth/twitter/callback`;

    const headers: Record<string, string> = {
      'Content-Type': 'application/x-www-form-urlencoded',
    };
    if (clientSecret) {
      headers.Authorization = `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString(
        'base64'
      )}`;
    }

    const tokenRes = await fetch('https://api.twitter.com/2/oauth2/token', {
      method: 'POST',
      headers,
      body: new URLSearchParams({
        code,
        grant_type: 'authorization_code',
        client_id: clientId,
        redirect_uri: redirectUri,
        code_verifier: codeVerifier,
      }).toString(),
    });

    const tokenData = (await tokenRes.json()) as {
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
      error_description?: string;
    };
    if (!tokenRes.ok || !tokenData.access_token) {
      throw new Error(tokenData.error_description || 'Twitter OAuth token exchange failed');
    }

    const userRes = await fetch('https://api.twitter.com/2/users/me', {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    });
    const userData = (await userRes.json()) as {
      data?: { id: string; name: string; username: string };
    };

    const userId = userData.data?.id || 'twitter-user';
    const accountName = userData.data?.username
      ? `@${userData.data.username}`
      : userData.data?.name || 'X Account';

    await SocialAccount.findOneAndUpdate(
      { platform: 'twitter', externalAccountId: userId },
      {
        platform: 'twitter',
        accountName,
        externalAccountId: userId,
        accessToken: tokenData.access_token,
        refreshToken: tokenData.refresh_token,
        tokenExpiresAt: tokenData.expires_in
          ? new Date(Date.now() + tokenData.expires_in * 1000)
          : undefined,
        isActive: true,
      },
      { upsert: true }
    );

    await Notification.create({
      type: 'account_connected',
      title: 'Twitter (X) Connected',
      message: `Connected X account "${accountName}".`,
      platform: 'twitter',
    });

    const res = NextResponse.redirect(new URL('/?oauth_success=twitter', req.url));
    res.cookies.delete('twitter_pkce_verifier');
    return res;
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Twitter OAuth failed';
    return NextResponse.redirect(new URL(`/?oauth_error=${encodeURIComponent(msg)}`, req.url));
  }
}
