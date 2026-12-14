import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireAdmin } from '@/lib/auth/session';
import { Notification } from '@/lib/db/models/Notification';
import { SocialAccount } from '@/lib/db/models/SocialAccount';
import { connectToDatabase } from '@/lib/db/mongoose';

export const dynamic = 'force-dynamic';

const createAccountSchema = z.object({
  platform: z.enum(['youtube', 'facebook', 'instagram', 'linkedin', 'twitter']),
  accountName: z.string().min(1),
  externalAccountId: z.string().min(1),
  accessToken: z.string().optional(),
  refreshToken: z.string().optional(),
});

export async function GET() {
  const auth = await requireAdmin();
  if (auth.errorResponse) return auth.errorResponse;

  try {
    await connectToDatabase();
    const accounts = await SocialAccount.find().select('-accessToken -refreshToken').lean();
    return NextResponse.json({ accounts });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to list social accounts' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  const auth = await requireAdmin();
  if (auth.errorResponse) return auth.errorResponse;

  try {
    await connectToDatabase();
    const body = createAccountSchema.parse(await req.json());
    const account = await SocialAccount.findOneAndUpdate(
      { platform: body.platform, externalAccountId: body.externalAccountId },
      { ...body, isActive: true },
      { upsert: true, new: true }
    );

    await Notification.create({
      type: 'account_connected',
      title: `Connected ${body.platform} account`,
      message: `Account "${body.accountName}" is now connected.`,
      platform: body.platform,
    });

    return NextResponse.json(
      {
        account: {
          _id: account._id,
          platform: account.platform,
          accountName: account.accountName,
          externalAccountId: account.externalAccountId,
          isActive: account.isActive,
        },
      },
      { status: 201 }
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to save social account' },
      { status: 400 }
    );
  }
}
