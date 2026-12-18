import { Route, Routes } from 'react-router-dom'
import { Layout } from './components/Layout'
import { GoogleAnalytics } from './components/GoogleAnalytics'
import { ScrollToTop } from './components/ScrollToTop'
import { AccessibilityPage } from './pages/AccessibilityPage'
import { AddPlacePage } from './pages/AddPlacePage'
import { AdminEventSourcesPage } from './pages/AdminEventSourcesPage'
import { AdminEventsPage } from './pages/AdminEventsPage'
import { EventsAreaPage } from './pages/EventsAreaPage'
import { EventsPage } from './pages/EventsPage'
import { EventsSlugRouter } from './pages/EventsSlugRouter'
import { HomePage } from './pages/HomePage'
import { NotFoundPage } from './pages/NotFoundPage'
import { PlaceDetailPage } from './pages/PlaceDetailPage'
import { PrivacyPage } from './pages/PrivacyPage'
import { ResetPasswordPage } from './pages/ResetPasswordPage'
import { SignInPage } from './pages/SignInPage'
import { TermsPage } from './pages/TermsPage'
import { TownPage } from './pages/TownPage'
import { TOWNS } from './lib/towns'

function App() {
  return (
    <>
      <ScrollToTop />
      <GoogleAnalytics />
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<HomePage />} />
          {TOWNS.map((town) => (
            <Route key={town.slug} path={town.slug} element={<TownPage town={town} />} />
          ))}
          <Route path="places/add" element={<AddPlacePage />} />
          <Route path="places/:placeId" element={<PlaceDetailPage />} />
          <Route path="events" element={<EventsPage />} />
          <Route path="events/area/:areaSlug" element={<EventsAreaPage />} />
          <Route path="events/:slugOrId" element={<EventsSlugRouter />} />
          <Route path="privacy" element={<PrivacyPage />} />
          <Route path="terms" element={<TermsPage />} />
          <Route path="accessibility" element={<AccessibilityPage />} />
          <Route path="sign-in" element={<SignInPage />} />
          <Route path="reset-password" element={<ResetPasswordPage />} />
          <Route path="admin/events" element={<AdminEventsPage />} />
          <Route path="admin/event-sources" element={<AdminEventSourcesPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Routes>
    </>
  )
}

export default App
