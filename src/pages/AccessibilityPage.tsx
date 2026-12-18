import { PageMeta } from '../components/PageMeta'

export function AccessibilityPage() {
  return (
    <section className="page legal-page">
      <PageMeta
        title="Accessibility | aroundd"
        description="aroundd is committed to making our website usable by as many people as possible, including people with disabilities."
        path="/accessibility"
      />
      <h1>Accessibility</h1>
      <p className="lead">
        aroundd is committed to making our website usable by as many people as possible,
        including people with disabilities. We&apos;re working to follow best practices
        for web accessibility, such as readable color contrast, keyboard navigation, and
        compatibility with screen readers.
      </p>
      <p className="lead">
        Accessibility is an ongoing effort, and we know there&apos;s more work to do. If
        you encounter a barrier while using aroundd, or have suggestions for improvement,
        please let us know at{' '}
        <a href="mailto:hello@createmoney.co">hello@createmoney.co</a> — we want to hear from you and
        will do our best to address issues.
      </p>
    </section>
  )
}
