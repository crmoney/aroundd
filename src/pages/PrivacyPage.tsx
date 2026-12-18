import { PageMeta } from '../components/PageMeta'

export function PrivacyPage() {
  return (
    <section className="page legal-page">
      <PageMeta
        title="Privacy Policy | aroundd"
        description="How aroundd collects, uses, and protects your information when you browse shops, create an account, or submit reviews."
        path="/privacy"
      />
      <h1>Privacy Policy</h1>
      <p className="legal-updated">Last updated: September 25, 2026</p>
      <p className="lead">
        aroundd is operated by Create Money LLC (&quot;we,&quot; &quot;us,&quot; or
        &quot;our&quot;), doing business as aroundd. This Privacy Policy explains how we
        collect, use, and protect information when you use our website and services.
      </p>
      <p className="legal-contact-note">
        For privacy questions, contact us at{' '}
        <a href="mailto:hello@createmoney.co">hello@createmoney.co</a>.
      </p>

      <div className="legal-sections">
        <section>
          <h2>Information We Collect</h2>
          <p>We may collect the following types of information:</p>
          <ul>
            <li>
              <strong>Account information</strong> — such as your email address when you
              sign in to add shops or leave reviews.
            </li>
            <li>
              <strong>Content you submit</strong> — including shop listings, ratings,
              review notes, tags, and photos you upload.
            </li>
            <li>
              <strong>Passport activity</strong> — shops you mark as visited or saved
              (&quot;Want to go&quot;), including visit dates and optional vibe tags. This
              information is private to your account and is deleted when you delete your
              account.
            </li>
            <li>
              <strong>Usage information</strong> — such as pages visited, features used,
              and general device or browser data collected through standard analytics.
            </li>
            <li>
              <strong>Location information</strong> — if you choose to share your
              location for map features, we use it to show nearby shops. We do not
              persistently track your location without your consent.
            </li>
            <li>
              <strong>Approximate location for events</strong> — we use your
              city-level location (derived from your IP address when you browse our
              events pages) to suggest nearby happenings; we do not store that
              location on our servers.
            </li>
          </ul>
        </section>

        <section>
          <h2>Photos You Upload</h2>
          <p>
            Photos attached to reviews are public and may appear on shop pages, in search
            results, and elsewhere on aroundd. Before we store a photo, we resize it and
            re-encode it in a standard image format, which removes embedded metadata such
            as GPS location and camera details.
          </p>
          <p>
            Journal entries, drawings, best finds, and visit photos in your passport are
            private to you. They are not shown on shop pages or to other users, and they
            are deleted when you delete your account.
          </p>
        </section>

        <section>
          <h2>How We Use Information</h2>
          <p>We use collected information to:</p>
          <ul>
            <li>Provide, maintain, and improve aroundd</li>
            <li>Display shop listings, reviews, and community ratings</li>
            <li>Authenticate users and prevent abuse</li>
            <li>Respond to support requests and communicate with you</li>
            <li>Understand how the service is used and improve the experience</li>
          </ul>
        </section>

        <section>
          <h2>Cookies &amp; Analytics</h2>
          <p>
            We use cookies and similar technologies (including browser local storage) to
            keep the site working and to support core features. We also use Google Analytics
            to understand how visitors use aroundd — such as which pages are viewed and how
            the site is navigated. Google Analytics uses cookies and similar technologies to
            collect this information. You can opt out of Google Analytics tracking using
            Google&apos;s browser opt-out tool, or by adjusting your browser&apos;s cookie and
            privacy settings.
          </p>
          <p>
            In particular, our authentication provider sets cookies and stores session data
            when you sign in to your account. When you use map or location search features,
            our mapping provider may set cookies or process related usage data according to
            its policies. Our hosting provider may also process standard server logs when
            you visit the site.
          </p>
          <p>
            You can control or delete cookies through your browser settings. Disabling cookies
            may limit sign-in, maps, or other features that depend on them.
          </p>
        </section>

        <section>
          <h2>Author follows &amp; alert emails</h2>
          <p>
            If you follow authors on aroundd, that list is private to your account — other
            visitors cannot see who you follow. To send nearby event alerts, we store a
            city-level area you choose (label and approximate coordinates), an optional
            radius, and whether email alerts are turned on. We only send author alert
            emails when you enable them; each message includes a one-click unsubscribe
            link. Author follows, alert preferences, and alert history are removed when
            you delete your account.
          </p>
        </section>

        <section>
          <h2>How We Share Information</h2>
          <p>
            We do not sell your personal information. We may share information with service
            providers who help us operate aroundd—including our authentication and database
            provider, our hosting provider, our mapping provider, and our analytics
            provider—when required by law, or to protect the rights and safety of our
            users and the public.
          </p>
          <p>
            Reviews, shop submissions, and other content you choose to publish may be
            visible to other users of the service.
          </p>
        </section>

        <section>
          <h2>Data Retention</h2>
          <p>
            We retain information for as long as needed to provide the service, comply
            with legal obligations, resolve disputes, and enforce our agreements. You may
            request deletion of your account or content by contacting us.
          </p>
        </section>

        <section>
          <h2>Your Choices</h2>
          <p>
            You can choose not to create an account, though some features require sign-in.
            You may also disable location access in your browser. To request access,
            correction, or deletion of your personal information, email{' '}
            <a href="mailto:hello@createmoney.co">hello@createmoney.co</a>.
          </p>
        </section>

        <section>
          <h2>Security</h2>
          <p>
            We use reasonable administrative, technical, and organizational measures to
            protect information. No method of transmission or storage is completely secure,
            and we cannot guarantee absolute security.
          </p>
        </section>

        <section>
          <h2>Children&apos;s Privacy</h2>
          <p>
            aroundd is not directed to children under 13, and we do not knowingly collect
            personal information from children under 13. If you believe we have collected
            such information, please contact us.
          </p>
        </section>

        <section>
          <h2>Changes to This Policy</h2>
          <p>
            We may update this Privacy Policy from time to time. If we make material changes,
            we will update the &quot;Last updated&quot; date at the top of this page.
            Continued use of aroundd after changes are posted means you accept the updated
            policy.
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
