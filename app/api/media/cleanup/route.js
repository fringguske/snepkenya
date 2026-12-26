import { cleanup } from '@/lib/media/store';
export const maxDuration = 60;
export async function GET(request) {
  const secret = process.env.CRON_SECRET;
  if (
    !secret ||
    secret.length < 32 ||
    request.headers.get('authorization') !== 'Bearer ' + secret
  )
    return new Response(null, { status: 401 });
  const result = await cleanup();
  return Response.json(result, { status: result.failed ? 502 : 200 });
}
