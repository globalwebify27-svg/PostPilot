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
    const sig = getCloudinaryUploadSignature(folder, resourceType);
    return NextResponse.json(sig);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to generate upload signature' },
      { status: 500 }
    );
  }
}
