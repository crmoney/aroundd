import { PageMeta } from '../components/PageMeta'

export function MethodologyPage() {
  return (
    <section className="page legal-page">
      <PageMeta
        title="How Attyc Ratings Work | Methodology"
        description="Every Attyc review is scored across four categories — Selection, Atmosphere, Pricing, and Staff. Learn what each rating means and how we use them."
        path="/methodology"
        image="/images/attyc-ratings-methodology.jpg"
      />
      <div className="blog-post-hero methodology-hero">
        <img
          src="/images/attyc-ratings-methodology.jpg"
          alt=""
          className="blog-post-hero-image methodology-hero-image"
        />
      </div>

      <h1>How ratings work</h1>
      <p className="lead">
        Every Attyc review is scored across four categories. Here&apos;s what each one means
        and how we use them.
      </p>

      <div className="legal-sections">
        <section>
          <p>
            <strong>Selection:</strong> How good and deep is what&apos;s on the shelves or in
            the bins? A great selection means you&apos;ll find more than the obvious hits — whether
            that&apos;s a well-stocked fiction wall, deep crates of used vinyl, or a used section
            worth digging through for an hour.
          </p>
        </section>

        <section>
          <p>
            <strong>Atmosphere:</strong> How does it feel to browse here? Think layout, lighting,
            music, and the overall vibe — the things that make you want to stay and keep flipping
            through, or send you back out the door in ten minutes.
          </p>
        </section>

        <section>
          <p>
            <strong>Pricing:</strong> Are prices fair for what you get? For used shops, that usually
            means list prices on books and records. For stores that sell new titles, it might mean
            sales, a strong used section, member discounts, or trade-in credit — not just the
            sticker price on the shelf.
          </p>
        </section>

        <section>
          <p>
            <strong>Staff:</strong> Knowledgeable, helpful, great recommendations? Some shops run
            on hands-off browsing; others shine because someone behind the counter knows exactly
            which local press you should read or which crate to start with.
          </p>
        </section>

        <section>
          <h2>How the overall score is calculated</h2>
          <p>
            A shop&apos;s overall score is the average of all four categories across every review
            it&apos;s received. More reviews give a more reliable picture, so scores may shift as
            a shop gets more visits from the community.
          </p>
        </section>
      </div>
    </section>
  )
}
