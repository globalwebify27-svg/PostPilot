import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/auth/session';
import { connectToDatabase } from '@/lib/db/mongoose';
import { executePublishTask } from '@/lib/services/publishing/executor';

export const maxDuration = 60;

export async function POST(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdmin();
  if (auth.errorResponse) return auth.errorResponse;

  try {
    await connectToDatabase();
    const { id } = await context.params;
    const result = await executePublishTask(id);
    if (result.status === 'pending') {
      return NextResponse.json({ ok: true, pending: true, result });
    }
    if (result.status === 'failed') {
      return NextResponse.json({ error: result.error || 'Retry failed', result }, { status: 500 });
    }
    return NextResponse.json({ ok: true, result });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to retry task' },
      { status: 400 }
    );
  }
}
