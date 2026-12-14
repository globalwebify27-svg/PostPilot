import { google } from 'googleapis';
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
    const clientId = process.env.YOUTUBE_CLIENT_ID!;
    const clientSecret = process.env.YOUTUBE_CLIENT_SECRET!;
    const redirectUri =
      process.env.YOUTUBE_REDIRECT_URI || `${req.nextUrl.origin}/api/auth/youtube/callback`;

    const oauth2Client = new google.auth.OAuth2(clientId, clientSecret, redirectUri);
    const { tokens } = await oauth2Client.getToken(code);
    oauth2Client.setCredentials(tokens);

    const youtube = google.youtube({ version: 'v3', auth: oauth2Client });
    const channels = await youtube.channels.list({ part: ['snippet'], mine: true });
    const channel = channels.data.items?.[0];

    const channelId = channel?.id || 'default-youtube-channel';
    const channelTitle = channel?.snippet?.title || 'YouTube Channel';

    await SocialAccount.findOneAndUpdate(
      { platform: 'youtube', externalAccountId: channelId },
      {
        platform: 'youtube',
        accountName: channelTitle,
        externalAccountId: channelId,
        accessToken: tokens.access_token ?? undefined,
        refreshToken: tokens.refresh_token ?? undefined,
        tokenExpiresAt: tokens.expiry_date ? new Date(tokens.expiry_date) : undefined,
        isActive: true,
      },
      { upsert: true, new: true }
    );

    await Notification.create({
      type: 'account_connected',
      title: 'YouTube Channel Connected',
      message: `Connected "${channelTitle}" via Google OAuth 2.0.`,
      platform: 'youtube',
    });

    return NextResponse.redirect(new URL('/?oauth_success=youtube', req.url));
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'YouTube OAuth failed';
    return NextResponse.redirect(
      new URL(`/?oauth_error=${encodeURIComponent(msg)}`, req.url)
    );
  }
}
