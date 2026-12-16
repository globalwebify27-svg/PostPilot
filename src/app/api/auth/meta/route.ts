import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/auth/session';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const auth = await requireAdmin();
  if (auth.errorResponse) return auth.errorResponse;

  const appId = process.env.META_APP_ID;
  if (!appId) {
    return NextResponse.json(
      { error: 'META_APP_ID and META_APP_SECRET must be configured first' },
      { status: 400 }
    );
  }

  const targetParam = req.nextUrl.searchParams.get('target');
  const target =
    targetParam === 'facebook' || targetParam === 'instagram' ? targetParam : 'both';

  const version = process.env.META_GRAPH_API_VERSION || 'v21.0';
  const redirectUri = `${req.nextUrl.origin}/api/auth/meta/callback`;
  const scope =
    target === 'facebook'
      ? 'pages_show_list,pages_read_engagement,pages_manage_posts,business_management'
      : target === 'instagram'
      ? 'pages_show_list,instagram_basic,instagram_content_publish,business_management'
      : 'pages_show_list,pages_read_engagement,pages_manage_posts,instagram_basic,instagram_content_publish,business_management';

  const url = `https://www.facebook.com/${version}/dialog/oauth?client_id=${encodeURIComponent(
    appId
  )}&redirect_uri=${encodeURIComponent(redirectUri)}&scope=${encodeURIComponent(
    scope
  )}&state=${encodeURIComponent(target)}&auth_type=rerequest&response_type=code`;

  return NextResponse.redirect(url);
}
