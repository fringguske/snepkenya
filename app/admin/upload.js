import { types, maxSize } from '@/lib/media/common.mjs';

export function validate(file) {
  if (!types.includes(file.type) || !file.size || file.size > maxSize)
    throw new Error('Select JPEG, PNG or WebP files up to 8 MB each.');
}
async function prepare(file) {
  validate(file);
  const bitmap = await createImageBitmap(file).catch(() => {
    throw new Error('Unable to read the photo.');
  });
  try {
    const scale = Math.min(1, 2400 / Math.max(bitmap.width, bitmap.height));
    // Re-encode to strip EXIF (including GPS) before sending public images.
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    canvas
      .getContext('2d')
      .drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise((resolve) =>
      canvas.toBlob(resolve, 'image/webp', 0.9),
    );
    if (!blob) throw new Error('Could not resize image.');
    validate(blob);
    return blob;
  } finally {
    bitmap.close();
  }
}
function send({ url, fields }, blob, progress) {
  return new Promise((resolve, reject) => {
    const data = new FormData();
    for (const [k, v] of Object.entries(fields)) data.append(k, v);
    data.append('file', blob, 'photo.' + blob.type.slice(6));
    const xhr = new XMLHttpRequest();
    xhr.open('POST', url);
    xhr.timeout = 120000;
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) progress(Math.round((e.loaded / e.total) * 100));
    };
    xhr.responseType = 'json';
    xhr.onload = () => {
      if (xhr.status === 200) return resolve();
      const message = xhr.response?.error?.message;
      if (xhr.status === 401 || /invalid signature|unknown api key/i.test(message)) {
        return reject(
          new Error(
            'Cloudinary rejected the upload credentials. Check that the cloud name, API key and API secret match in Vercel Production, then redeploy.',
          ),
        );
      }
      reject(new Error(message || 'Cloudinary rejected the image.'));
    };
    xhr.onerror = xhr.ontimeout = () =>
      reject(new Error('Upload interrupted. Check your connection.'));
    xhr.send(data);
  });
}
export async function savePhoto(api, record, file, progress) {
  if (!file) return api('save', record);
  const blob = await prepare(file);
  const digest = await crypto.subtle.digest(
    'SHA-256',
    await blob.arrayBuffer(),
  );
  const fingerprint = Array.from(new Uint8Array(digest), (b) =>
    b.toString(16).padStart(2, '0'),
  ).join('');
  const { public_id, upload } = await api('sign', {
    kind: record.kind,
    fingerprint,
    type: blob.type,
    size: blob.size,
  });
  try {
    if (upload) await send(upload, blob, progress);
    return await api('save', { ...record, public_id });
  } catch (error) {
    if (upload) await api('cancel', { public_id }).catch(() => {});
    throw error;
  }
}
