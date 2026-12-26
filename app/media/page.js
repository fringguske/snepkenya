import Published from './Published';
export const dynamic = 'force-dynamic';
export default function Media() {
  return (
    <main style={{ paddingBlock: '3rem' }}>
      <h1 className="section-title">Photos, news &amp; videos</h1>
      <Published />
    </main>
  );
}
