import { NextResponse } from 'next/server';
import { runScheduledThreadsSync } from '@/lib/sync-pipeline';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

function isAuthorized(req: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return true; // Local dev convenience when CRON_SECRET is unset
  const auth = req.headers.get('authorization');
  if (auth === `Bearer ${secret}`) return true;
  const url = new URL(req.url);
  return url.searchParams.get('secret') === secret;
}

export async function GET(req: Request) {
  if (!isAuthorized(req)) {
    return NextResponse.json({ error: 'Unauthorized: invalid CRON_SECRET' }, { status: 401 });
  }
  const result = await runScheduledThreadsSync();
  return NextResponse.json(result, { status: result.ok ? 200 : 200 });
}

export async function POST(req: Request) {
  if (!isAuthorized(req)) {
    return NextResponse.json({ error: 'Unauthorized: invalid CRON_SECRET' }, { status: 401 });
  }
  const result = await runScheduledThreadsSync();
  return NextResponse.json(result, { status: result.ok ? 200 : 200 });
}
