import { Route, Routes } from 'react-router-dom'
import { Layout } from './components/Layout'
import { GoogleAnalytics } from './components/GoogleAnalytics'
import { ScrollToTop } from './components/ScrollToTop'
import { AboutPage } from './pages/AboutPage'
import { AccessibilityPage } from './pages/AccessibilityPage'
import { AddShopPage } from './pages/AddShopPage'
import { AdminClosuresPage } from './pages/AdminClosuresPage'
import { AdminEventSourcesPage } from './pages/AdminEventSourcesPage'
import { AdminEventsPage } from './pages/AdminEventsPage'
import { AdminWeeklyPostPage } from './pages/AdminWeeklyPostPage'
import { AuthorPage } from './pages/AuthorPage'
import { AdminContentReportsPage } from './pages/AdminContentReportsPage'
import { AdminFlaggedImagesPage } from './pages/AdminFlaggedImagesPage'
import { BlogPage } from './pages/BlogPage'
import { BlogPostPage } from './pages/BlogPostPage'
import { CreateFeedPostPage } from './pages/CreateFeedPostPage'
import { EditProfilePage } from './pages/EditProfilePage'
import { FeedPage } from './pages/FeedPage'
import { FeedPostPage } from './pages/FeedPostPage'
import { EventsAreaPage } from './pages/EventsAreaPage'
import { EventsPage } from './pages/EventsPage'
import { EventsSlugRouter } from './pages/EventsSlugRouter'
import { HomePage } from './pages/HomePage'
import { MethodologyPage } from './pages/MethodologyPage'
import { NotFoundPage } from './pages/NotFoundPage'
import { OurStoryPage } from './pages/OurStoryPage'
import { PassportPage } from './pages/PassportPage'
import { VisitDetailPage } from './pages/VisitDetailPage'
import { VisitWritePage } from './pages/VisitWritePage'
import { PrivacyPage } from './pages/PrivacyPage'
import { ProfilePage } from './pages/ProfilePage'
import { ResetPasswordPage } from './pages/ResetPasswordPage'
import { ShopDetailPage } from './pages/ShopDetailPage'
import { ShopsPage } from './pages/ShopsPage'
import { SignInPage } from './pages/SignInPage'
import { TermsPage } from './pages/TermsPage'

function App() {
  return (
    <>
      <ScrollToTop />
      <GoogleAnalytics />
      <Routes>
      <Route element={<Layout />}>
        <Route index element={<HomePage />} />
        <Route path="shops" element={<ShopsPage />} />
        <Route path="events" element={<EventsPage />} />
        <Route path="events/area/:areaSlug" element={<EventsAreaPage />} />
        <Route path="events/:slugOrId" element={<EventsSlugRouter />} />
        <Route path="authors/:authorSlug" element={<AuthorPage />} />
        <Route path="shops/add" element={<AddShopPage />} />
        <Route path="shops/:shopId" element={<ShopDetailPage />} />
        <Route path="about" element={<AboutPage />} />
        <Route path="methodology" element={<MethodologyPage />} />
        <Route path="our-story" element={<OurStoryPage />} />
        <Route path="blog" element={<BlogPage />} />
        <Route path="blog/:slug" element={<BlogPostPage />} />
        <Route path="privacy" element={<PrivacyPage />} />
        <Route path="terms" element={<TermsPage />} />
        <Route path="accessibility" element={<AccessibilityPage />} />
        <Route path="sign-in" element={<SignInPage />} />
        <Route path="reset-password" element={<ResetPasswordPage />} />
        <Route path="admin/closures" element={<AdminClosuresPage />} />
        <Route path="admin/events" element={<AdminEventsPage />} />
        <Route path="admin/weekly-post" element={<AdminWeeklyPostPage />} />
        <Route path="admin/event-sources" element={<AdminEventSourcesPage />} />
        <Route path="admin/reports" element={<AdminContentReportsPage />} />
        <Route path="admin/flagged-images" element={<AdminFlaggedImagesPage />} />
        <Route path="passport" element={<PassportPage />} />
        <Route path="passport/visits/:visitId" element={<VisitDetailPage />} />
        <Route path="passport/visits/:visitId/write" element={<VisitWritePage />} />
        <Route path="feed" element={<FeedPage />} />
        <Route path="feed/new" element={<CreateFeedPostPage />} />
        <Route path="feed/posts/:postId" element={<FeedPostPage />} />
        <Route path="profile/edit" element={<EditProfilePage />} />
        <Route path="profile/:userId" element={<ProfilePage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
    </>
  )
}

export default App
