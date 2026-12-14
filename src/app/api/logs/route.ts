import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/auth/session';
import { JobExecutionLog } from '@/lib/db/models/JobExecutionLog';
import { connectToDatabase } from '@/lib/db/mongoose';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const auth = await requireAdmin();
  if (auth.errorResponse) return auth.errorResponse;

  try {
    await connectToDatabase();
    const { searchParams } = new URL(req.url);
    const videoId = searchParams.get('videoId');
    const taskId = searchParams.get('taskId');

    const filter: Record<string, string> = {};
    if (videoId) filter.videoId = videoId;
    if (taskId) filter.taskId = taskId;

    const logs = await JobExecutionLog.find(filter)
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();

    return NextResponse.json({ logs });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to fetch logs' },
      { status: 500 }
    );
  }
}
