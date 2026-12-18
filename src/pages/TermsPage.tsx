import { Link } from 'react-router-dom'
import { PageMeta } from '../components/PageMeta'

export function TermsPage() {
  return (
    <section className="page legal-page">
      <PageMeta
        title="Terms of Service | aroundd"
        description="Terms and conditions for using aroundd, including account rules, user content, and community guidelines."
        path="/terms"
      />
      <h1>Terms of Service</h1>
      <p className="legal-updated">Last updated: September 25, 2026</p>
      <p className="lead">
        aroundd is operated by Create Money LLC (&quot;we,&quot; &quot;us,&quot; or
        &quot;our&quot;), doing business as aroundd. By accessing or using aroundd, you agree
        to these Terms of Service.
      </p>
      <p className="legal-contact-note">
        Questions about these terms? Contact us at{' '}
        <a href="mailto:hello@createmoney.co">hello@createmoney.co</a>.
      </p>

      <div className="legal-sections">
        <section>
          <h2>Using aroundd</h2>
          <p>
            aroundd provides a community platform for discovering local places and events.
            You must use the service lawfully and in accordance with
            these terms. You are responsible for your account activity and any content you
            submit.
          </p>
          <p>
            Event listings on aroundd reflect information from shops and organizers, may change
            without notice, and aroundd does not sell tickets or operate those events.
          </p>
        </section>

        <section>
          <h2>Eligibility</h2>
          <p>
            You must be at least 13 years old to use aroundd. By using the service, you
            represent that you meet this requirement.
          </p>
        </section>

        <section>
          <h2>Accounts</h2>
          <p>
            Some features require an account. You agree to provide accurate information
            and keep your credentials secure. We may suspend or terminate accounts that
            violate these terms or harm the community.
          </p>
          <p>
            You may close your account at any time by contacting us at{' '}
            <a href="mailto:hello@createmoney.co">hello@createmoney.co</a>. Content you&apos;ve
            submitted (such as reviews and photos) may remain visible after account
            closure, as the license you grant us in the &quot;User Content&quot; section
            survives termination of your account.
          </p>
        </section>

        <section>
          <h2>User Content</h2>
          <p>
            You retain ownership of content you submit, including text, photos, and other
            media, but you grant us a non-exclusive, worldwide, royalty-free license to
            use, display, and distribute that content in connection with operating and
            promoting aroundd.
          </p>
          <p>
            You may only upload photos that you took yourself or that you have permission
            to share. By uploading a photo, you confirm you have that right and you grant
            aroundd permission to display it on the site.
          </p>
          <p>You agree not to submit content that:</p>
          <ul>
            <li>Is false, misleading, or fraudulent</li>
            <li>Infringes someone else&apos;s rights</li>
            <li>Is unlawful, abusive, harassing, or spam</li>
            <li>Contains malware or attempts to disrupt the service</li>
          </ul>
          <p>
            We may remove content or restrict access at our discretion, but we are not
            obligated to monitor all submissions.
          </p>
        </section>

        <section>
          <h2>Shop Listings and Reviews</h2>
          <p>
            Shop information and reviews reflect user submissions and third-party data
            sources. We do not guarantee accuracy, availability, or quality of any shop
            or item. Hours, inventory, and pricing may change without notice.
          </p>
        </section>

        <section>
          <h2>Intellectual Property</h2>
          <p>
            The aroundd name, logo, site design, and original materials are owned by Create
            Money LLC or its licensors. You may not copy, modify, or exploit them without
            permission, except as allowed by these terms or applicable law.
          </p>
        </section>

        <section>
          <h2>Copyright Complaints</h2>
          <p>
            If you believe content on aroundd infringes your copyright, please contact us
            at{' '}
            <a href="mailto:hello@createmoney.co">hello@createmoney.co</a> with a description of the
            copyrighted work, the location of the allegedly infringing material on aroundd,
            and your contact information. We will review and respond to valid claims.
          </p>
        </section>

        <section>
          <h2>Third-Party Services</h2>
          <p>
            aroundd may integrate third-party services such as maps, place data,
            authentication providers, and bot-protection services (such as Cloudflare
            Turnstile). Your use of those services may be subject to their separate terms
            and policies.
          </p>
        </section>

        <section>
          <h2>Disclaimer of Warranties</h2>
          <p>
            aroundd is provided &quot;as is&quot; and &quot;as available&quot; without
            warranties of any kind, whether express or implied, including implied
            warranties of merchantability, fitness for a particular purpose, and
            non-infringement.
          </p>
        </section>

        <section>
          <h2>Limitation of Liability</h2>
          <p>
            To the fullest extent permitted by law, Create Money LLC will not be liable
            for any indirect, incidental, special, consequential, or punitive damages,
            or any loss of profits, data, or goodwill, arising from your use of aroundd.
          </p>
        </section>

        <section>
          <h2>Indemnification</h2>
          <p>
            You agree to indemnify and hold harmless Create Money LLC from claims,
            damages, and expenses arising out of your use of aroundd or violation of these
            terms.
          </p>
        </section>

        <section>
          <h2>Changes to These Terms</h2>
          <p>
            We may update these Terms of Service from time to time. Continued use of aroundd
            after changes become effective constitutes acceptance of the revised terms.
          </p>
        </section>

        <section>
          <h2>Governing Law</h2>
          <p>
            These terms are governed by the laws of the State of Georgia, United States,
            without regard to conflict of law principles. Any disputes arising from these
            terms or your use of aroundd will be resolved in the state or federal courts
            located in Georgia.
          </p>
        </section>

        <section>
          <h2>General</h2>
          <p>
            If any provision of these terms is found unenforceable, the remaining
            provisions will remain in full effect. These terms, together with our{' '}
            <Link to="/privacy">Privacy Policy</Link>, constitute the entire agreement between
            you and Create Money LLC regarding aroundd.
          </p>
        </section>

        <section>
          <h2>Contact</h2>
          <p>
            Create Money LLC
            <br />
            Doing business as aroundd
            <br />
            <a href="mailto:hello@createmoney.co">hello@createmoney.co</a>
          </p>
        </section>
      </div>
    </section>
  )
}
