'use client';
import { useEffect, useState } from 'react';
import MediaCard from '../media/MediaCard';
import styles from '../media/media.module.css';
import { kinds, today, types, youtubeId } from '@/lib/media/common.mjs';
import { savePhoto, validate } from './upload';

const empty = () => ({
  title: '',
  category: '',
  description: '',
  kind: 'gallery',
  publish_date: today(),
  published: false,
  url: '',
});
const editable = (item) => ({
  ...item,
  url: item.video_id ? 'https://youtu.be/' + item.video_id : '',
});
const options = Object.entries(kinds).map(([id, name]) => (
  <option key={id} value={id}>
    {name}
  </option>
));
export default function Admin() {
  const [checking, setChecking] = useState(true);
  const [items, setItems] = useState(null),
    [message, notice] = useState(''),
    [busy, setBusy] = useState(false);
  const [draft, edit] = useState(empty),
    [photos, select] = useState([]),
    [progress, report] = useState(0);
  const [query, search] = useState(''),
    [kind, filter] = useState(''),
    [status, setStatus] = useState('');
  const video = draft.kind === 'video';
  const multiple =
    !draft.id && ['gallery', 'events', 'news'].includes(draft.kind);
  useEffect(
    () => () => photos.forEach((p) => URL.revokeObjectURL(p.url)),
    [photos],
  );
  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/media', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'list' }),
      signal: controller.signal,
    })
      .then(async (response) => {
        if (response.ok) setItems(await response.json());
      })
      .catch(() => {})
      .finally(() => {
        if (!controller.signal.aborted) setChecking(false);
      });
    return () => controller.abort();
  }, []);
  async function api(action, params = {}) {
    const response = await fetch('/api/media', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...params, action }),
    });
    const data = await response.json();
    if (response.status === 401) setItems(null);
    if (!response.ok) throw new Error(data.error);
    return data;
  }
  async function run(task) {
    setBusy(true);
    notice('');
    try {
      await task();
    } catch (error) {
      notice(error.message);
    } finally {
      setBusy(false);
      report(0);
    }
  }
  function reset(item = empty()) {
    edit(item);
    select([]);
    const input = document.getElementById('photos');
    if (input) input.value = '';
  }
  function field(key) {
    return {
      value: draft[key],
      onChange: (e) => edit({ ...draft, [key]: e.target.value }),
    };
  }
  function choose(e) {
    try {
      const files = Array.from(e.target.files);
      if (files.length > 10) throw new Error('Choose up to ten photos.');
      files.forEach(validate);
      select(files.map((file) => ({ file, url: URL.createObjectURL(file) })));
      notice('');
    } catch (error) {
      select([]);
      e.target.value = '';
      notice(error.message);
    }
  }
  async function saveBatch() {
    if (video && !youtubeId(draft.url))
      throw new Error('Enter a valid YouTube URL.');
    const batch = photos.length ? photos : [{}];
    let completed = 0,
      failed = 0;
    try {
      for (const { file } of batch) {
        report(0);
        notice('Saving ' + (completed + 1) + ' of ' + batch.length + '…');
        const title =
          batch.length > 1 ? draft.title + ' ' + (completed + 1) : draft.title;
        const result = await savePhoto(api, { ...draft, title }, file, report);
        if (result.failed) failed++;
        completed++;
      }
      reset();
      notice(
        'Saved ' +
          completed +
          ' record(s).' +
          (failed ? ' Image cleanup queued.' : ''),
      );
    } catch (error) {
      if (completed) reset();
      notice(
        completed +
          ' saved. ' +
          error.message +
          (completed ? ' Select only the remaining photos.' : ''),
      );
    } finally {
      setItems(await api('list'));
    }
  }
  async function change(action, item) {
    const result = await api(action, item);
    if (item.id === draft.id) reset();
    setItems(await api('list'));
    notice(
      result.failed ? 'Image cleanup queued for retry.' : 'Changes saved.',
    );
  }
  const visible = items?.filter(
    (i) =>
      (!kind || i.kind === kind) &&
      (!status || i.published === (status === 'published')) &&
      [i.title, i.category, i.description]
        .join(' ')
        .toLowerCase()
        .includes(query.toLowerCase()),
  );
  return (
    <main className={'container ' + styles.section}>
      <h1>Media manager</h1>
      {checking ? (
        <p role="status">Checking session…</p>
      ) : !items ? (
        <form
          method="post"
          className={styles.panel}
          onSubmit={(e) => {
            e.preventDefault();
            const credentials = Object.fromEntries(new FormData(e.currentTarget));
            run(async () => {
              await api('login', credentials);
              setItems(await api('list'));
            });
          }}
        >
          <label>
            Username
            <input name="username" autoComplete="username" required />
          </label>
          <label>
            Password
            <input
              name="password"
              type="password"
              autoComplete="current-password"
              required
            />
          </label>
          <div className={styles.row}>
            <button disabled={busy} className="btn btn-primary">
              Sign in
            </button>
          </div>
        </form>
      ) : (
        <>
          <div className={styles.row}>
            <button
              className="btn"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  await api('logout');
                  reset();
                  setItems(null);
                })
              }
            >
              Sign out
            </button>
            <button
              className="btn"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  const r = await api('cleanup');
                  notice(
                    r.failed ? 'Cleanup will retry.' : 'Cleanup complete.',
                  );
                })
              }
            >
              Clean up unused uploads
            </button>
          </div>
          <form
            method="post"
            onSubmit={(e) => {
              e.preventDefault();
              run(saveBatch);
            }}
          >
            <fieldset disabled={busy} className={styles.panel}>
              <h2>{draft.id ? 'Edit record' : 'New record'}</h2>
              <p>
                Public images only, including drafts. Never upload member
                details or private documents.
              </p>
              <div className={styles.row}>
                <label>
                  Type
                  <select
                    value={draft.kind}
                    onChange={(e) => reset({ ...draft, kind: e.target.value })}
                  >
                    {options}
                  </select>
                </label>
                <label>
                  Category
                  <input required maxLength={80} {...field('category')} />
                </label>
                <label>
                  Publication date (Nairobi)
                  <input type="date" required {...field('publish_date')} />
                </label>
              </div>
              <label>
                Title / image description
                <input
                  required
                  maxLength={photos.length > 1 ? 136 : 140}
                  {...field('title')}
                />
              </label>
              {video && (
                <label>
                  YouTube URL
                  <input
                    type="url"
                    maxLength={500}
                    required
                    {...field('url')}
                  />
                </label>
              )}
              <label>
                Description
                <textarea rows={3} maxLength={5000} {...field('description')} />
              </label>
              <label>
                {video
                  ? 'Custom thumbnail'
                  : multiple
                    ? 'Photos (up to 10, shared details and numbered titles)'
                    : 'Photo'}{' '}
                · JPEG, PNG or WebP up to 8 MB
                <input
                  id="photos"
                  type="file"
                  required={!draft.public_id}
                  multiple={multiple}
                  accept={types.join(',')}
                  onChange={choose}
                />
              </label>
              <div className={styles.grid}>
                {(photos.length ? photos : draft.secure_url ? [{}] : []).map(
                  (p, i) => (
                    <MediaCard
                      key={(p.url || draft.public_id) + draft.url}
                      item={{
                        ...draft,
                        ...(p.url
                          ? { secure_url: p.url, width: null, height: null }
                          : {}),
                        title:
                          (draft.title || 'Preview') +
                          (photos.length > 1 ? ' ' + (i + 1) : ''),
                        video_id: video ? youtubeId(draft.url) : null,
                      }}
                    />
                  ),
                )}
              </div>
              <div className={styles.row}>
                <label>
                  <input
                    type="checkbox"
                    checked={draft.published}
                    onChange={(e) =>
                      edit({ ...draft, published: e.target.checked })
                    }
                  />{' '}
                  Publish from selected date
                </label>
                <button className="btn btn-primary">Save</button>
                <button className="btn" type="button" onClick={() => reset()}>
                  Clear
                </button>
              </div>
              {busy && (
                <progress
                  aria-label="Upload progress"
                  max="100"
                  value={progress}
                />
              )}
            </fieldset>
          </form>
        </>
      )}
      <p role="status">{message}</p>
      {items && (
        <>
          <h2>Library ({visible.length})</h2>
          <div className={styles.row}>
            <label>
              Search title, category or text
              <input
                type="search"
                value={query}
                onChange={(e) => search(e.target.value)}
              />
            </label>
            <label>
              Filter type
              <select value={kind} onChange={(e) => filter(e.target.value)}>
                <option value="">All types</option>
                {options}
              </select>
            </label>
            <label>
              Status
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value)}
              >
                <option value="">All</option>
                <option value="published">Published / scheduled</option>
                <option value="draft">Draft</option>
              </select>
            </label>
          </div>
          <div className={styles.grid}>
            {visible.map((item) => (
              <MediaCard
                item={item}
                key={item.id + item.public_id + item.video_id}
              >
                <strong>
                  {item.published
                    ? item.publish_date > today()
                      ? 'Scheduled'
                      : 'Published'
                    : 'Draft'}
                </strong>
                <div className={styles.row}>
                  <button
                    disabled={busy}
                    className="btn"
                    onClick={() => {
                      reset(editable(item));
                      notice('');
                      document.querySelector('main').scrollIntoView();
                    }}
                  >
                    Edit
                  </button>
                  <button
                    disabled={busy}
                    className="btn btn-primary"
                    onClick={() =>
                      run(() =>
                        change('save', {
                          ...editable(item),
                          published: !item.published,
                        }),
                      )
                    }
                  >
                    {item.published ? 'Unpublish' : 'Publish'}
                  </button>
                  <button
                    disabled={busy}
                    className="btn"
                    onClick={() => {
                      if (confirm('Delete this website record?'))
                        run(() => change('delete', { id: item.id }));
                    }}
                  >
                    Delete
                  </button>
                </div>
              </MediaCard>
            ))}
          </div>
        </>
      )}
    </main>
  );
}
