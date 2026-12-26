import { createHash } from 'node:crypto';
import { maxSize } from './common.mjs';

export class MediaError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}
function config() {
  const cloud = process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME?.trim();
  const key = process.env.CLOUDINARY_API_KEY?.trim(),
    secret = process.env.CLOUDINARY_API_SECRET?.trim();
  if (!cloud || !key || !secret)
    throw new MediaError('Configure Cloudinary credentials first.', 503);
  return {
    base: 'https://api.cloudinary.com/v1_1/' + cloud,
    cloud,
    key,
    secret,
  };
}
function signed(params) {
  const { key, secret } = config();
  const fields = {
    ...params,
    timestamp: String(Math.floor(Date.now() / 1000)),
  };
  const source = Object.keys(fields)
    .sort()
    .map((k) => k + '=' + fields[k])
    .join('&');
  return {
    ...fields,
    api_key: key,
    signature: createHash('sha256')
      .update(source + secret)
      .digest('hex'),
  };
}
export function authorize(public_id) {
  return {
    url: config().base + '/image/upload',
    fields: signed({
      public_id,
      asset_folder: public_id.slice(0, public_id.lastIndexOf('/')),
      overwrite: 'false',
      allowed_formats: 'jpg,jpeg,png,webp',
      transformation: 'c_limit,h_2400,w_2400',
    }),
  };
}
export async function verify(public_id) {
  const { base, key, secret, cloud } = config();
  const response = await fetch(
    base + '/resources/image/upload/' + encodeURIComponent(public_id),
    {
      headers: {
        Authorization:
          'Basic ' + Buffer.from(key + ':' + secret).toString('base64'),
      },
      cache: 'no-store',
      signal: AbortSignal.timeout(8000),
    },
  );
  if (!response.ok)
    throw new MediaError(
      'Cloudinary could not verify this image. Check the upload and API quota.',
      502,
    );
  const {
    secure_url,
    width,
    height,
    bytes,
    format,
    public_id: id,
  } = await response.json();
  if (
    id !== public_id ||
    !secure_url?.startsWith(
      'https://res.cloudinary.com/' + cloud + '/image/upload/',
    ) ||
    !['jpg', 'jpeg', 'png', 'webp'].includes(format) ||
    !(
      bytes > 0 &&
      bytes <= maxSize &&
      width > 0 &&
      height > 0 &&
      width <= 2400 &&
      height <= 2400
    )
  )
    throw new MediaError('Invalid image format, dimensions or size.');
  return { secure_url, width, height, bytes, format };
}
export async function destroy(public_id) {
  const response = await fetch(config().base + '/image/destroy', {
    method: 'POST',
    body: new URLSearchParams(signed({ public_id, invalidate: 'true' })),
    signal: AbortSignal.timeout(6000),
  });
  if (
    !response.ok ||
    !['ok', 'not found'].includes((await response.json()).result)
  )
    throw new Error('Deletion failed');
}
