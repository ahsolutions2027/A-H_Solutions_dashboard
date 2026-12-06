import { ArrowLeft, Hourglass } from 'lucide-react';

/** Shown to everyone except administrators for a section that is being held back. */
export function ComingSoon({ title }: { title: string }) {
  return <section className="panel coming-soon" role="status">
    <span className="empty-icon large" aria-hidden="true"><Hourglass size={26}/></span>
    <p className="eyebrow">In progress</p>
    <h2>{title} is coming soon</h2>
    <p>We are finishing this section. It will open here as soon as it is ready, and nothing needs to be done on your side.</p>
    <a className="button" href="#overview"><ArrowLeft size={16}/> Back to overview</a>
  </section>;
}
