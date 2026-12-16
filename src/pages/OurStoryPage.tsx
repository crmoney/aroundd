import { PageMeta } from '../components/PageMeta'

export function OurStoryPage() {
  return (
    <section className="page our-story-page">
      <PageMeta
        title="Our Story | Attyc"
        description="Why Attyc exists: a founder's love of books, bookstores, and the places that bring readers together."
        path="/our-story"
      />

      <header className="our-story-header">
        <img
          src="/nikitaturkfounder.jpg"
          alt="Nikita Turk, founder of Attyc"
          className="our-story-founder-photo"
        />
        <div className="our-story-intro">
          <p className="eyebrow">Our story</p>
          <h1>
            Books were my first map.
          </h1>
        </div>
      </header>

      <div className="our-story-body">
        <p>
          Growing up, I was the shy kid with a book. Books were how I disappeared into worlds where
          the possibilities felt endless, and where a quiet girl could go anywhere.
        </p>
        <p>
          Years later, I spent time building community for one of the country&apos;s biggest
          booksellers. It showed me something I&apos;d only ever felt on my own: books bring people
          together. I saw it at toddler storytimes, and in lines of a thousand people stretched down
          the street to meet a favorite author. Whoever you are, books unlock something special in
          all of us.
        </p>
        <p>
          Then I became a parent. When my daughter was small and money was tight, we went to free
          book readings. Those afternoons gave her a love of reading, and of learning, that stuck.
          She&apos;s been reading almost nonstop since she was three, eager to discuss favorites with
          anyone who will listen.
        </p>
        <p>
          That&apos;s what the best shops do. An independent bookstore or record shop isn&apos;t
          just a place to buy something. It&apos;s a staff pick that changes your year, a reading
          that turns a kid into a reader, a room full of strangers who love the same thing you do.
        </p>
        <p>
          But those places can be hard to find, especially when you&apos;re new in town or just
          passing through. Search results and star ratings won&apos;t tell you whether a shop has a
          great poetry section, a clerk who knows everything, or a cat asleep in the window.
        </p>
        <p>
          So I built Attyc: a map of independent bookstores and record shops, rated by the people
          who actually browse them. Every shop is added and reviewed by Attycans, so the next person
          can find their next favorite place.
        </p>
        <p>I hope it helps you find yours.</p>

        <p className="our-story-sign-off">&mdash; Nikita Turk, founder</p>
      </div>
    </section>
  )
}
