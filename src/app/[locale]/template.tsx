/**
 * Re-mounts on every navigation, so the page content gets a short entrance while the
 * header and status strip (in the layout) stay put. Motion is CSS-only and is
 * disabled under prefers-reduced-motion (globals.css .page-enter).
 */
export default function Template({ children }: { children: React.ReactNode }) {
  return <div className="page-enter">{children}</div>;
}
