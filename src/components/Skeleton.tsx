/**
 * Loading skeletons. Each one uses the real layout classes (wrap, page-head, grid-2, section),
 * so the page's content lands where its placeholder stood, with no jump.
 * Announced once as "Loading" to assistive tech; the shapes are hidden from it.
 */
import { getDictionary } from '@/i18n/config';

type Kind = 'home' | 'page' | 'list' | 'detail' | 'index';

function Bar({ w, h, className = '' }: { w?: string; h?: string; className?: string }) {
  return <span className={`sk ${className}`} style={{ inlineSize: w, blockSize: h }} />;
}

function Lines({ n = 3, last = '60%' }: { n?: number; last?: string }) {
  return (
    <span className="sk-lines">
      {Array.from({ length: n }, (_, i) => (
        <Bar key={i} className="sk-text" w={i === n - 1 ? last : '100%'} />
      ))}
    </span>
  );
}

function Head({ intro = true }: { intro?: boolean }) {
  return (
    <div className="page-head wrap">
      <Bar className="sk-h1" w="min(28rem, 80%)" />
      <span className="heading-rule" />
      {intro && <Lines n={2} last="45%" />}
    </div>
  );
}

function Card() {
  return (
    <div className="sk-card">
      <Bar className="sk-h3" w="55%" />
      <Lines n={3} />
    </div>
  );
}

function Entry() {
  return (
    <div className="sk-entry">
      <Bar className="sk-cover" />
      <div className="sk-entry-body">
        <Bar className="sk-chip" w="7rem" />
        <Bar className="sk-h2" w="70%" />
        <Lines n={3} last="40%" />
      </div>
    </div>
  );
}

export function PageSkeleton({ kind = 'page' }: { kind?: Kind }) {
  const t = getDictionary('en');
  let body: React.ReactNode;
  switch (kind) {
    case 'home':
      body = (
        <>
          <div className="hero on-ink sk-hero">
            <div className="wrap">
              <Bar className="sk-chip sk-on-ink" w="9rem" />
              <Bar className="sk-display sk-on-ink" w="min(36rem, 90%)" />
              <Bar className="sk-display sk-on-ink" w="min(24rem, 65%)" />
              <span className="sk-lines sk-hero-lead">
                <Bar className="sk-text sk-on-ink" />
                <Bar className="sk-text sk-on-ink" w="70%" />
              </span>
              <span className="sk-actions">
                <Bar className="sk-btn sk-on-ink" w="11rem" />
                <Bar className="sk-btn sk-on-ink" w="9rem" />
              </span>
            </div>
          </div>
          <div className="section">
            <div className="wrap grid-2">
              <Card />
              <Card />
            </div>
          </div>
        </>
      );
      break;
    case 'list':
      body = (
        <>
          <Head />
          <div className="wrap section sk-flush">
            <Entry />
            <Entry />
          </div>
        </>
      );
      break;
    case 'index':
      body = (
        <>
          <Head />
          <div className="wrap section sk-flush">
            <div className="sk-rows">
              {Array.from({ length: 6 }, (_, i) => (
                <span key={i} className="sk-row">
                  <Bar className="sk-icon" />
                  <Bar className="sk-h3" w={`${48 + ((i * 13) % 30)}%`} />
                </span>
              ))}
            </div>
          </div>
        </>
      );
      break;
    case 'detail':
      body = (
        <>
          <Head intro={false} />
          <div className="wrap section sk-flush">
            <Bar className="sk-cover sk-cover-wide" />
            <div className="grid-2 sk-gap">
              <Lines n={6} last="50%" />
              <Card />
            </div>
          </div>
        </>
      );
      break;
    default:
      body = (
        <>
          <Head />
          <div className="wrap section sk-flush">
            <div className="grid-2">
              <Lines n={7} last="55%" />
              <Card />
            </div>
          </div>
        </>
      );
  }
  return (
    <div className="skeleton" role="status" aria-live="polite">
      <span className="visually-hidden">{t.a11y.loading}</span>
      <div aria-hidden="true">{body}</div>
    </div>
  );
}
