import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';
import { MediaError } from '@/lib/media/cloud';
import { db, list, save, reserve, cleanup } from '@/lib/media/store';

const cookie = 'snep_session';
const lifetime = 4 * 3600;
const reply = (data, status = 200) =>
  NextResponse.json(data, {
    status,
    headers: { 'Cache-Control': 'private, no-store' },
  });
function equal(a, b) {
  return (
    typeof a === 'string' &&
    Buffer.byteLength(a) === Buffer.byteLength(b) &&
    timingSafeEqual(Buffer.from(a), Buffer.from(b))
  );
}
function sign(time) {
  return createHmac('sha256', process.env.ADMIN_PASSWORD)
    .update('media:' + process.env.ADMIN_USERNAME + ':' + time)
    .digest('hex');
}
async function limit(name, max) {
  const sql = db();
  const bucket = name + ':' + Math.floor(Date.now() / 600000);
  const [row] =
    await sql`insert into snep_limits values(${bucket},1,now()+interval '20 minutes') on conflict(bucket) do update set hits=snep_limits.hits+1 returning hits`;
  if (row.hits > max)
    throw new MediaError('Too many requests. Try again in ten minutes.', 429);
}
export async function POST(request) {
  try {
    if (
      request.headers.get('origin') !==
        (process.env.VERCEL === '1' ? 'https:' : request.nextUrl.protocol) +
          '//' +
          request.headers.get('host') ||
      request.headers.get('content-type') !== 'application/json'
    )
      throw new MediaError('Invalid origin or content type.', 403);
    if (!(Number(request.headers.get('content-length') ?? Infinity) <= 32768))
      throw new MediaError('Request too large.', 413);
    const body = await request.json().catch(() => null);
    if (!body || typeof body.action !== 'string')
      throw new MediaError('Invalid request.');
    const { action } = body;
    const { ADMIN_USERNAME: username, ADMIN_PASSWORD: password } = process.env;
    if (!username?.trim() || !password || password.length < 16)
      throw new MediaError('Media sign-in is not configured.', 503);
    if (action === 'login' || action === 'logout') {
      const login = action === 'login';
      if (login) {
        const ip = request.headers.get('x-vercel-forwarded-for') || 'local';
        await limit(
          'login:' + createHash('sha256').update(ip).digest('hex'),
          10,
        );
        const validUser = equal(body.username, username);
        const validPassword = equal(body.password, password);
        if (!validUser || !validPassword)
          throw new MediaError('Incorrect username or password.', 401);
      }
      const time = Date.now() + lifetime * 1000;
      const response = reply({});
      response.cookies.set(cookie, login ? time + '.' + sign(time) : '', {
        httpOnly: true,
        secure:
          process.env.VERCEL === '1' || request.nextUrl.protocol === 'https:',
        sameSite: 'strict',
        path: '/api/media',
        maxAge: login ? lifetime : 0,
      });
      return response;
    }
    const [expires, mac] = (request.cookies.get(cookie)?.value || '').split(
      '.',
    );
    if (!(Number(expires) > Date.now()) || !equal(mac, sign(expires)))
      throw new MediaError('Please sign in.', 401);
    await limit('admin', 300);
    if (action === 'list') return reply(await list(null, true));
    if (action === 'sign') {
      await limit('sign', 40);
      return reply(await reserve(body));
    }
    if (action === 'cleanup') return reply(await cleanup());
    if (action === 'save' || action === 'delete' || action === 'cancel') {
      const target =
        action === 'cancel'
          ? body.public_id
          : await save(body, action === 'delete');
      const result = target
        ? await cleanup(target).catch(() => ({ failed: 1 }))
        : {};
      return reply(result);
    }
    throw new MediaError('Unknown action.');
  } catch (e) {
    if (e instanceof MediaError) return reply({ error: e.message }, e.status);
    console.error('Media request failed', e.code || e.name);
    return reply(
      {
        error:
          'Media service unavailable. Check database setup and connection.',
      },
      503,
    );
  }
}
