/* eslint-disable @next/next/no-img-element -- Cloudinary handles responsive delivery directly. */
'use client';
import { useState } from 'react';
import { kinds } from '@/lib/media/common.mjs';
import styles from './media.module.css';

export function Photo({ item, banner = false, alt = item.title }) {
  const { secure_url: url, width, height } = item;
  const at = (w) =>
    url.replace('/upload/', '/upload/c_limit,w_' + w + ',f_auto,q_auto/');
  const widths = [480, 960, 1600].filter((w) => w < width);
  widths.push(Math.min(2400, width));
  return (
    <img
      src={width ? at(960) : url}
      alt={alt}
      width={width}
      height={height}
      srcSet={
        width ? widths.map((w) => at(w) + ' ' + w + 'w').join(', ') : undefined
      }
      sizes={
        banner
          ? '(min-width:1200px) 1152px, 100vw'
          : '(min-width:1100px) 360px, (min-width:720px) 45vw, 100vw'
      }
      loading={banner ? 'eager' : 'lazy'}
      fetchPriority={banner ? 'high' : 'auto'}
    />
  );
}
export function VideoPlayer({ item }) {
  const [playing, setPlaying] = useState(false);
  const [loading, setLoading] = useState(true);
  return (
    <div className={styles.frame}>
      {playing ? (
        <>
          {loading && <span role="status">Loading video…</span>}
          <iframe
            title={item.title}
            src={
              'https://www.youtube-nocookie.com/embed/' +
              item.video_id +
              '?autoplay=1&controls=1&playsinline=1'
            }
            allow="autoplay; encrypted-media; picture-in-picture"
            allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
            onLoad={(e) => {
              setLoading(false);
              e.currentTarget.focus();
            }}
          />
        </>
      ) : (
        <button
          type="button"
          aria-label={'Play ' + item.title}
          onClick={() => setPlaying(true)}
        >
          <Photo item={item} alt="" />
          <span aria-hidden="true">▶</span>
        </button>
      )}
    </div>
  );
}
export default function MediaCard({ item, children, showKind = true }) {
  const label = showKind
    ? `${kinds[item.kind]} · ${item.category}`
    : item.category?.trim().toLowerCase() === 'staff' ? '' : item.category;
  return (
    <article className={styles.card}>
      {item.video_id ? (
        <VideoPlayer item={item} />
      ) : (
        <Photo item={item} />
      )}
      <div className={styles.copy}>
        {label && <small>{label}</small>}
        <h3>{item.title}</h3>
        {item.description && <p>{item.description}</p>}
        {children}
      </div>
    </article>
  );
}
