import test from 'node:test';
import assert from 'node:assert/strict';
import { youtubeId } from '../lib/media/common.mjs';
const id = 'a1B2_c3D-4E';
test('YouTube URL variants', () => {
  for (const url of [
    'www.youtube.com/watch?v=' + id + '&t=50',
    'youtu.be/' + id + '?si=demo',
    'youtube.com/shorts/' + id,
    'www.youtube-nocookie.com/embed/' + id,
    'youtube.com/embed/' + id,
  ])
    assert.equal(youtubeId('https://' + url), id);
});
test('Reject foreign origins, malformed IDs and unsafe schemes', () => {
  for (const url of [
    'https://youtube.com.example.org/watch?v=' + id,
    'https://youtu.be/' + id + '/bad',
    'https://youtube.com/watch?v=short',
    'javascript:alert(1)',
    'https://youtube.com@evil.org/embed/' + id,
    'https://youtu.be/1234567890!',
  ])
    assert.equal(youtubeId(url), null);
});

test('Signed upload scopes the path and transformations without leaking the secret', async () => {
  const { authorize } = await import('../lib/media/cloud.js');
  const { randomUUID, createHash } = await import('node:crypto');
  process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME = 'sample';
  process.env.CLOUDINARY_API_KEY = 'key';
  process.env.CLOUDINARY_API_SECRET = randomUUID();
  const { fields, url } = authorize('snep/news/photo');
  assert.equal(url, 'https://api.cloudinary.com/v1_1/sample/image/upload');
  assert.equal(fields.asset_folder, 'snep/news');
  assert.equal(fields.overwrite, 'false');
  assert.equal(
    JSON.stringify(fields).includes(process.env.CLOUDINARY_API_SECRET),
    false,
  );
  const canonical =
    'allowed_formats=jpg,jpeg,png,webp&asset_folder=snep/news&overwrite=false&public_id=snep/news/photo&timestamp=' +
    fields.timestamp +
    '&transformation=c_limit,h_2400,w_2400';
  assert.equal(
    fields.signature,
    createHash('sha256')
      .update(canonical + process.env.CLOUDINARY_API_SECRET)
      .digest('hex'),
  );
});
test('Reject invalid upload requests before accessing the database', async () => {
  const { reserve } = await import('../lib/media/store.js');
  const valid = {
    kind: 'gallery',
    size: 100,
    type: 'image/png',
    fingerprint: 'a'.repeat(64),
  };
  for (const invalid of [
    { kind: '../private' },
    { size: 9000000 },
    { type: 'application/pdf' },
    { fingerprint: 'bad' },
  ]) {
    await assert.rejects(reserve({ ...valid, ...invalid }), { status: 400 });
  }
});

test('Staff uploads ignore whitespace pasted into Cloudinary settings', async (t) => {
  const { authorize } = await import('../lib/media/cloud.js');
  const { randomUUID, createHash } = await import('node:crypto');
  const secret = randomUUID();
  const settings = {
    NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME: ' sample ',
    CLOUDINARY_API_KEY: ' key\n',
    CLOUDINARY_API_SECRET: ' ' + secret + '\r\n',
  };
  for (const [name, value] of Object.entries(settings)) {
    const previous = process.env[name];
    t.after(() => {
      if (previous === undefined) delete process.env[name];
      else process.env[name] = previous;
    });
    process.env[name] = value;
  }
  t.mock.method(Date, 'now', () => 1798277662000);
  const { fields, url } = authorize('snep/staff/a0404b78-1ea6-4cdb-9919-593096da398e');
  assert.equal(url, 'https://api.cloudinary.com/v1_1/sample/image/upload');
  assert.equal(fields.api_key, 'key');
  const canonical =
    'allowed_formats=jpg,jpeg,png,webp&asset_folder=snep/staff&overwrite=false&public_id=snep/staff/a0404b78-1ea6-4cdb-9919-593096da398e&timestamp=1798277662&transformation=c_limit,h_2400,w_2400';
  assert.equal(fields.signature, createHash('sha256').update(canonical + secret).digest('hex'));
});
