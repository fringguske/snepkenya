import postgres from 'postgres';
import { randomUUID } from 'node:crypto';
import { authorize, destroy, MediaError, verify } from './cloud.js';
import { kinds, maxSize, types, youtubeId } from './common.mjs';

let client;
export function db() {
  if (!process.env.DATABASE_URL)
    throw new MediaError('Configure the media database first.', 503);
  return (client ??= postgres(process.env.DATABASE_URL, {
    max: 3,
    prepare: false,
    idle_timeout: 15,
    connect_timeout: 6,
  }));
}
export async function list(kind = null, admin = false) {
  if (!process.env.DATABASE_URL && !admin) return [];
  const sql = db();
  return sql`select id,kind,title,description,category,video_id,publish_date::text,published,
 public_id,secure_url,width,height from snep_media join snep_assets using(public_id)
 where ${admin} or (published and publish_date <= (now() at time zone 'Africa/Nairobi')::date
 ${kind ? sql`and kind=${kind}` : sql`and kind not in ('banner','staff')`})
 order by publish_date desc,updated_at desc ${kind === 'banner' ? sql`limit 1` : sql``}`;
}
function checkKind(kind) {
  if (typeof kind !== 'string' || !Object.hasOwn(kinds, kind))
    throw new MediaError('Select a media type.');
}
export async function reserve({ kind, fingerprint, size, type }) {
  checkKind(kind);
  if (
    typeof fingerprint !== 'string' ||
    !/^[a-f0-9]{64}$/.test(fingerprint) ||
    !Number.isInteger(size) ||
    size < 1 ||
    size > maxSize ||
    !types.includes(type)
  )
    throw new MediaError('Use a JPEG, PNG or WebP up to 8 MB.');
  const sql = db();
  const public_id = 'snep/' + kind + '/' + randomUUID();
  const upload = authorize(public_id);
  const [created] =
    await sql`insert into snep_assets(public_id,fingerprint) values(${public_id},${fingerprint}) on conflict do nothing returning public_id`;
  if (created) return { public_id, upload };
  const [asset] =
    await sql`select public_id from snep_assets where fingerprint=${fingerprint} and state='ready'`;
  if (!asset)
    throw new MediaError(
      'Photo upload already pending. Retry after cleanup.',
      409,
    );
  return asset;
}
function clean(value, max, optional = false) {
  if (
    typeof value !== 'string' ||
    (!optional && !value.trim()) ||
    value.length > max ||
    /[\x00-\x08\x0b-\x1f]/.test(value.replaceAll('\r', ''))
  )
    throw new MediaError('Check required fields and text lengths.');
  return value.trim();
}
function validateId(id) {
  if (
    typeof id !== 'string' ||
    !/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/.test(id)
  )
    throw new MediaError('Invalid record.');
}
export async function save(input, remove = false) {
  const { id, kind, public_id, published, publish_date } = input;
  if (remove || id != null) validateId(id);
  const sql = db();
  let data, metadata;
  if (!remove) {
    checkKind(kind);
    if (
      typeof published !== 'boolean' ||
      typeof publish_date !== 'string' ||
      !/^\d{4}-\d{2}-\d{2}$/.test(publish_date) ||
      !Date.parse(publish_date + 'T12:00Z') ||
      new Date(publish_date).toISOString().slice(0, 10) !== publish_date
    )
      throw new MediaError('Invalid publication settings.');
    const video_id = kind === 'video' ? youtubeId(input.url) : null;
    if (kind === 'video' && !video_id)
      throw new MediaError('Enter a valid YouTube link.');
    data = {
      kind,
      title: clean(input.title, 140),
      description: clean(input.description, 5000, true),
      category: clean(input.category, 80),
      video_id,
      publish_date,
      published,
      public_id: clean(public_id, 150),
    };
    const [asset] =
      await sql`select state from snep_assets where public_id=${public_id} and state!='deleting'`;
    if (!asset) throw new MediaError('Select an image again.');
    if (asset.state === 'pending') metadata = await verify(public_id);
  }
  return sql.begin(async (tx) => {
    const [old] = id
      ? await tx`select public_id from snep_media where id=${id} for update`
      : [];
    if (id && !old) throw new MediaError('Record no longer exists.', 404);
    if (remove) await tx`delete from snep_media where id=${id}`;
    else {
      const [asset] =
        await tx`select state from snep_assets where public_id=${public_id} for update`;
      if (
        !asset ||
        asset.state === 'deleting' ||
        (asset.state === 'pending' && !metadata)
      )
        throw new MediaError('Image expired. Select it again.');
      if (asset.state === 'pending')
        await tx`update snep_assets set ${tx(metadata)},state='ready' where public_id=${public_id}`;
      if (id)
        await tx`update snep_media set ${tx(data)},updated_at=now() where id=${id}`;
      else
        await tx`insert into snep_media ${tx({ ...data, id: randomUUID() })}`;
    }
    return old?.public_id;
  });
}
// Lock the same asset row used by save before checking references. Retain a
// tombstone until the upload signature expires in case a late upload arrives.
export async function cleanup(target = null) {
  const sql = db();
  const rows = target
    ? [{ public_id: clean(target, 150) }]
    : await sql`select public_id from snep_assets a where retry_at<=now() and (state!='pending' or expires_at<=now()) and not exists(select from snep_media m where m.public_id=a.public_id) order by retry_at limit 20`;
  let failed = 0;
  for (let i = 0; i < rows.length; i += 3)
    await Promise.all(
      rows.slice(i, i + 3).map(async ({ public_id }) => {
        const claimed = await sql.begin(async (tx) => {
          const [a] =
            await tx`select state from snep_assets where public_id=${public_id} for update`;
          if (!a) return false;
          const [row] =
            await tx`update snep_assets set state='deleting',retry_at=now()+interval '10 minutes' where public_id=${public_id} and not exists(select from snep_media where public_id=${public_id}) returning public_id`;
          return !!row;
        });
        if (!claimed) return;
        try {
          await destroy(public_id);
          await sql`delete from snep_assets where public_id=${public_id} and expires_at<=now()`;
          await sql`update snep_assets set retry_at=expires_at where public_id=${public_id}`;
        } catch {
          failed++;
        }
      }),
    );
  if (!target) await sql`delete from snep_limits where expires_at<now()`;
  return { failed };
}
