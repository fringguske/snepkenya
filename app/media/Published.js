import { list } from '@/lib/media/store';
import MediaCard, { Photo } from './MediaCard';
import styles from './media.module.css';
export default async function Published({ kind }) {
  let items;
  try {
    items = await list(kind);
  } catch {
    console.error('Unable to load published media');
    return kind ? null : (
      <p className="container">Media is temporarily unavailable.</p>
    );
  }
  if (!items.length)
    return kind ? null : (
      <p className="container">No photos or videos have been published yet.</p>
    );
  if (kind === 'banner')
    return (
      <div className={'container ' + styles.banner}>
        <Photo item={items[0]} banner />
      </div>
    );
  return (
    <section className={'container ' + styles.section}>
      {kind && (
        <h2 className="section-title">
          {kind === 'staff' ? 'Our Leadership' : 'Community activities'}
        </h2>
      )}
      <div className={styles.grid}>
        {items.map((item) => (
          <MediaCard
            item={item}
            key={item.id}
            showKind={kind !== 'staff'}
            expandable={!kind}
          />
        ))}
      </div>
    </section>
  );
}
