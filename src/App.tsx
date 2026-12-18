import { Navigate, Route, Routes } from 'react-router-dom'
import { Layout } from './components/Layout'
import { GoogleAnalytics } from './components/GoogleAnalytics'
import { ScrollToTop } from './components/ScrollToTop'
import { AccessibilityPage } from './pages/AccessibilityPage'
import { AddPlacePage } from './pages/AddPlacePage'
import { AdminDashboardPage } from './pages/AdminDashboardPage'
import { AdminEventsPage } from './pages/AdminEventsPage'
import { AdminGroupsPage } from './pages/AdminGroupsPage'
import { AdminQuickAddPage } from './pages/AdminQuickAddPage'
import { AdminGuidesPage } from './pages/AdminGuidesPage'
import { AdminHappyHoursPage } from './pages/AdminHappyHoursPage'
import { AdminNewsPage } from './pages/AdminNewsPage'
import { AdminPlacesPage } from './pages/AdminPlacesPage'
import { AdminReviewPage } from './pages/AdminReviewPage'
import { AdminSourcesPage } from './pages/AdminSourcesPage'
import { EventsAreaPage } from './pages/EventsAreaPage'
import { EventsPage } from './pages/EventsPage'
import { EventsSlugRouter } from './pages/EventsSlugRouter'
import { GuidePage } from './pages/GuidePage'
import { HomePage } from './pages/HomePage'
import { NotFoundPage } from './pages/NotFoundPage'
import { PlaceDetailPage } from './pages/PlaceDetailPage'
import { PrivacyPage } from './pages/PrivacyPage'
import { ResetPasswordPage } from './pages/ResetPasswordPage'
import { SignInPage } from './pages/SignInPage'
import { TermsPage } from './pages/TermsPage'
import { TownPage } from './pages/TownPage'

function App() {
  return (
    <>
      <ScrollToTop />
      <GoogleAnalytics />
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<HomePage />} />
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
          <Route path="admin" element={<AdminDashboardPage />} />
          <Route path="admin/quick-add" element={<AdminQuickAddPage />} />
          <Route path="admin/places" element={<AdminPlacesPage />} />
          <Route path="admin/events" element={<AdminEventsPage />} />
          <Route path="admin/sources" element={<AdminSourcesPage />} />
          <Route path="admin/event-sources" element={<Navigate to="/admin/sources" replace />} />
          <Route path="admin/review" element={<AdminReviewPage />} />
          <Route path="admin/happy-hours" element={<AdminHappyHoursPage />} />
          <Route path="admin/groups" element={<AdminGroupsPage />} />
          <Route path="admin/news" element={<AdminNewsPage />} />
          <Route path="admin/guides" element={<AdminGuidesPage />} />
          <Route path=":townSlug/guides/:guideSlug" element={<GuidePage />} />
          <Route path=":townSlug" element={<TownPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Routes>
    </>
  )
}

export default App
