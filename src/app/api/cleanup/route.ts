import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/auth/session';
import { connectToDatabase } from '@/lib/db/mongoose';
import { cleanupExpiredVideos } from '@/lib/services/cleanup';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function GET(req: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  const authHeader = req.headers.get('authorization');
  const isCronAuthorized = Boolean(cronSecret && authHeader === `Bearer ${cronSecret}`);

  if (!isCronAuthorized) {
    const auth = await requireAdmin();
    if (auth.errorResponse) return auth.errorResponse;
  }

  try {
    await connectToDatabase();
    const summary = await cleanupExpiredVideos(3, 25);
    return NextResponse.json({ ok: true, retentionDays: 3, ...summary });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Cleanup failed' },
      { status: 500 }
    );
  }
}
