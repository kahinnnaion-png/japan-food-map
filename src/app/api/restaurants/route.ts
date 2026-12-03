import { NextResponse } from 'next/server';
import { getAllRestaurants, getSyncStatus } from '@/lib/store';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const [restaurants, status] = await Promise.all([getAllRestaurants(), getSyncStatus()]);
    return NextResponse.json({ restaurants, status });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : '無法讀取餐廳資料' },
      { status: 500 }
    );
  }
}
