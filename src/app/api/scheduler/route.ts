import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/auth/session';
import { connectToDatabase } from '@/lib/db/mongoose';
import { runDueScheduledTasks } from '@/lib/services/publishing/executor';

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
    const results = await runDueScheduledTasks(15);
    return NextResponse.json({ ok: true, processed: results.length, results });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Scheduler failed' },
      { status: 500 }
    );
  }
}
