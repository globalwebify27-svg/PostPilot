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
  const oauthErrorDesc =
    req.nextUrl.searchParams.get('error_description') ||
    req.nextUrl.searchParams.get('error_message');

  if (oauthErrorDesc) {
    return NextResponse.redirect(
      new URL(`/?oauth_error=${encodeURIComponent(oauthErrorDesc)}`, req.url)
    );
  }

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

    // Exchange for long-lived user token so Page tokens don't expire in 1 hour
    let userAccessToken = tokenData.access_token;
    const longLivedRes = await fetch(
      `https://graph.facebook.com/${version}/oauth/access_token?grant_type=fb_exchange_token&client_id=${encodeURIComponent(
        appId
      )}&client_secret=${encodeURIComponent(appSecret)}&fb_exchange_token=${encodeURIComponent(
        tokenData.access_token
      )}`
    );
    if (longLivedRes.ok) {
      const longLivedData = (await longLivedRes.json()) as { access_token?: string };
      if (longLivedData.access_token) {
        userAccessToken = longLivedData.access_token;
      }
    }

    type MetaPageItem = {
      id: string;
      name: string;
      access_token: string;
      instagram_business_account?: { id: string; username?: string };
    };

    const allPages: MetaPageItem[] = [];
    let nextUrl: string | undefined =
      `https://graph.facebook.com/${version}/me/accounts?fields=id,name,access_token,instagram_business_account{id,username}&limit=100&access_token=${encodeURIComponent(
        userAccessToken
      )}`;

    while (nextUrl) {
      const pagesRes = await fetch(nextUrl);
      const pagesData = (await pagesRes.json()) as {
        data?: MetaPageItem[];
        paging?: { next?: string };
        error?: { message?: string };
      };

      if (!pagesRes.ok || pagesData.error) {
        throw new Error(pagesData.error?.message || 'Failed to fetch Facebook Pages from Meta');
      }

      if (pagesData.data?.length) {
        allPages.push(...pagesData.data);
      }
      nextUrl = pagesData.paging?.next;
    }

    // Fallback: also check Business Portfolio owned/client pages (e.g. Global Awaaz under Shakti Singh)
    try {
      const bizRes = await fetch(
        `https://graph.facebook.com/${version}/me/businesses?fields=id,name,owned_pages.limit(100){id,name,access_token,instagram_business_account{id,username}},client_pages.limit(100){id,name,access_token,instagram_business_account{id,username}}&access_token=${encodeURIComponent(
          userAccessToken
        )}`
      );
      if (bizRes.ok) {
        const bizData = (await bizRes.json()) as {
          data?: Array<{
            owned_pages?: { data?: MetaPageItem[] };
            client_pages?: { data?: MetaPageItem[] };
          }>;
        };
        const seenIds = new Set(allPages.map((p) => p.id));
        for (const biz of bizData.data ?? []) {
          for (const p of [
            ...(biz.owned_pages?.data ?? []),
            ...(biz.client_pages?.data ?? []),
          ]) {
            if (p.id && p.access_token && !seenIds.has(p.id)) {
              seenIds.add(p.id);
              allPages.push(p);
            }
          }
        }
      }
    } catch {
      // Ignore business fallback errors if user has no business portfolio
    }

    let fbCount = 0;
    let igCount = 0;

    for (const page of allPages) {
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

    if ((target === 'facebook' && fbCount === 0) || (target === 'instagram' && igCount === 0)) {
      const hint =
        target === 'instagram'
          ? 'Facebook login succeeded, but 0 Instagram Professional accounts were found. Make sure you selected your Facebook Page during login and that your Instagram Business/Creator account is linked to it.'
          : 'Facebook login succeeded, but 0 Facebook Pages were returned. During Facebook login, click "Edit access" / "Opt in to current Pages" and select your Page.';
      return NextResponse.redirect(
        new URL(`/?oauth_error=${encodeURIComponent(hint)}`, req.url)
      );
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
