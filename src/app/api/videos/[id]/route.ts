import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/auth/session';
import { PublishingTask } from '@/lib/db/models/PublishingTask';
import { Video } from '@/lib/db/models/Video';
import { connectToDatabase } from '@/lib/db/mongoose';
import { manualDeleteVideo } from '@/lib/services/cleanup';

export const dynamic = 'force-dynamic';

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdmin();
  if (auth.errorResponse) return auth.errorResponse;

  try {
    await connectToDatabase();
    const { id } = await context.params;
    const [video, tasks] = await Promise.all([
      Video.findById(id).lean(),
      PublishingTask.find({ videoId: id }).lean(),
    ]);

    if (!video) {
      return NextResponse.json({ error: 'Video not found' }, { status: 404 });
    }
    return NextResponse.json({ video, tasks });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to fetch video' },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdmin();
  if (auth.errorResponse) return auth.errorResponse;

  try {
    await connectToDatabase();
    const { id } = await context.params;
    const result = await manualDeleteVideo(id);
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to delete video';
    const status = message.includes('still processing') ? 409 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
