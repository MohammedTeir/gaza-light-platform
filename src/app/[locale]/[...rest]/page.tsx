import { notFound } from 'next/navigation';

/** Unmatched paths render the localized not-found page inside the site layout (lang, dir, landmarks). */
export default function CatchAll() {
  notFound();
}
