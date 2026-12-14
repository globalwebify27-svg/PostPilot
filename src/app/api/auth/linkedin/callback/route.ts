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
  if (!code) {
    return NextResponse.redirect(new URL('/?oauth_error=missing_code', req.url));
  }

  try {
    await connectToDatabase();
    const clientId = process.env.LINKEDIN_CLIENT_ID!;
    const clientSecret = process.env.LINKEDIN_CLIENT_SECRET!;
    const redirectUri = `${req.nextUrl.origin}/api/auth/linkedin/callback`;

    const tokenRes = await fetch('https://www.linkedin.com/oauth/v2/accessToken', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code,
        redirect_uri: redirectUri,
        client_id: clientId,
        client_secret: clientSecret,
      }).toString(),
    });

    const tokenData = (await tokenRes.json()) as {
      access_token?: string;
      expires_in?: number;
      error_description?: string;
    };
    if (!tokenRes.ok || !tokenData.access_token) {
      throw new Error(tokenData.error_description || 'LinkedIn OAuth token exchange failed');
    }

    const userRes = await fetch('https://api.linkedin.com/v2/userinfo', {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    });
    const userData = (await userRes.json()) as { sub?: string; name?: string };

    const personId = userData.sub || 'linkedin-member';
    const accountName = userData.name || 'LinkedIn Member';

    await SocialAccount.findOneAndUpdate(
      { platform: 'linkedin', externalAccountId: personId },
      {
        platform: 'linkedin',
        accountName,
        externalAccountId: personId,
        accessToken: tokenData.access_token,
        tokenExpiresAt: tokenData.expires_in
          ? new Date(Date.now() + tokenData.expires_in * 1000)
          : undefined,
        isActive: true,
      },
      { upsert: true }
    );

    await Notification.create({
      type: 'account_connected',
      title: 'LinkedIn Connected',
      message: `Connected LinkedIn profile "${accountName}".`,
      platform: 'linkedin',
    });

    return NextResponse.redirect(new URL('/?oauth_success=linkedin', req.url));
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'LinkedIn OAuth failed';
    return NextResponse.redirect(new URL(`/?oauth_error=${encodeURIComponent(msg)}`, req.url));
  }
}
