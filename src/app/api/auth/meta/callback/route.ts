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
  const target = req.nextUrl.searchParams.get('state') || 'both';
  if (!code) {
    return NextResponse.redirect(new URL('/?oauth_error=missing_code', req.url));
  }

  try {
    await connectToDatabase();
    const version = process.env.META_GRAPH_API_VERSION || 'v21.0';
    const appId = process.env.META_APP_ID!;
    const appSecret = process.env.META_APP_SECRET!;
    const redirectUri = `${req.nextUrl.origin}/api/auth/meta/callback`;

    const tokenRes = await fetch(
      `https://graph.facebook.com/${version}/oauth/access_token?client_id=${encodeURIComponent(
        appId
      )}&redirect_uri=${encodeURIComponent(redirectUri)}&client_secret=${encodeURIComponent(
        appSecret
      )}&code=${encodeURIComponent(code)}`
    );
    const tokenData = (await tokenRes.json()) as {
      access_token?: string;
      error?: { message?: string };
    };
    if (!tokenRes.ok || !tokenData.access_token) {
      throw new Error(tokenData.error?.message || 'Failed to exchange Meta OAuth code');
    }

    const pagesRes = await fetch(
      `https://graph.facebook.com/${version}/me/accounts?fields=id,name,access_token,instagram_business_account{id,username}&access_token=${encodeURIComponent(
        tokenData.access_token
      )}`
    );
    const pagesData = (await pagesRes.json()) as {
      data?: Array<{
        id: string;
        name: string;
        access_token: string;
        instagram_business_account?: { id: string; username?: string };
      }>;
    };

    let fbCount = 0;
    let igCount = 0;

    for (const page of pagesData.data ?? []) {
      if (target === 'facebook' || target === 'both') {
        await SocialAccount.findOneAndUpdate(
          { platform: 'facebook', externalAccountId: page.id },
          {
            platform: 'facebook',
            accountName: page.name,
            externalAccountId: page.id,
            accessToken: page.access_token,
            isActive: true,
          },
          { upsert: true }
        );
        fbCount++;
      }

      if ((target === 'instagram' || target === 'both') && page.instagram_business_account) {
        const ig = page.instagram_business_account;
        await SocialAccount.findOneAndUpdate(
          { platform: 'instagram', externalAccountId: ig.id },
          {
            platform: 'instagram',
            accountName: ig.username || `${page.name} (IG)`,
            externalAccountId: ig.id,
            accessToken: page.access_token,
            isActive: true,
          },
          { upsert: true }
        );
        igCount++;
      }
    }

    await Notification.create({
      type: 'account_connected',
      title:
        target === 'facebook'
          ? 'Facebook Connected'
          : target === 'instagram'
          ? 'Instagram Connected'
          : 'Meta Accounts Connected',
      message:
        target === 'facebook'
          ? `Connected ${fbCount} Facebook Page(s).`
          : target === 'instagram'
          ? `Connected ${igCount} Instagram Professional account(s).`
          : `Synced ${fbCount} Facebook Page(s) and ${igCount} Instagram account(s).`,
      platform: target === 'instagram' ? 'instagram' : 'facebook',
    });

    return NextResponse.redirect(new URL(`/?oauth_success=${target}`, req.url));
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Meta OAuth failed';
    return NextResponse.redirect(new URL(`/?oauth_error=${encodeURIComponent(msg)}`, req.url));
  }
}
