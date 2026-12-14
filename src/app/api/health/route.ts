import { NextResponse } from 'next/server';
import { connectToDatabase } from '@/lib/db/mongoose';
import { getSystemHealth } from '@/lib/services/health';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    await connectToDatabase();
  } catch {
    // Health endpoint still reports mongodb.connected = false
  }

  const health = await getSystemHealth();
  return NextResponse.json(health);
}
