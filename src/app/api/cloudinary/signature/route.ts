import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/auth/session';
import { getCloudinaryUploadSignature } from '@/lib/services/cloudinary';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const auth = await requireAdmin();
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const folder = req.nextUrl.searchParams.get('folder') || 'postpilot/videos';
    const resourceType =
      req.nextUrl.searchParams.get('resourceType') === 'image' ? 'image' : 'video';
    const arParam = req.nextUrl.searchParams.get('aspectRatio');
    const aspectRatio =
      arParam === '16:9' || arParam === '9:16' || arParam === '4:5' ? arParam : undefined;
    const sig = getCloudinaryUploadSignature(folder, resourceType, aspectRatio);
    return NextResponse.json(sig);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to generate upload signature' },
      { status: 500 }
    );
  }
}
