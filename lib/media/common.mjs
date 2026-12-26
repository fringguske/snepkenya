export const kinds = {
  gallery: 'Gallery',
  news: 'News & articles',
  events: 'Community & events',
  staff: 'Staff',
  banner: 'Homepage banner',
  video: 'Video',
};
export const types = ['image/jpeg', 'image/webp', 'image/png'];
export const maxSize = 8 * 1024 * 1024;
export function youtubeId(value) {
  if (typeof value !== 'string' || value.length > 500 || /[\\\s]/.test(value))
    return null;
  try {
    const url = new URL(value);
    if (
      !['https:', 'http:'].includes(url.protocol) ||
      url.port ||
      url.username ||
      url.password
    )
      return null;
    const host = url.hostname.replace(/^www\./, '');
    let id;
    if (host === 'youtu.be') id = url.pathname.slice(1);
    else if (
      ['youtube.com', 'm.youtube.com', 'youtube-nocookie.com'].includes(host)
    ) {
      id =
        url.pathname === '/watch'
          ? url.searchParams.get('v')
          : url.pathname.match(/^\/(?:shorts|embed)\/([^/]+)\/?$/)?.[1];
    }
    return id && /^[\w-]{11}$/.test(id) ? id : null;
  } catch {
    return null;
  }
}
export function today() {
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Africa/Nairobi',
  }).format(new Date());
}
