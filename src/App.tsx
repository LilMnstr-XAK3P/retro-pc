import { useEffect } from 'react';
import { Route, Routes, useLocation } from 'react-router-dom';
import { DesktopOS } from './retro/DesktopOS';
import { ClassicLayout } from './classic/ClassicLayout';
import { HomePage } from './pages/HomePage';
import { AboutPage } from './pages/AboutPage';
import { TeachingPage } from './pages/TeachingPage';
import { AILeadershipPage } from './pages/AILeadershipPage';
import { ResearchPage } from './pages/ResearchPage';
import { ContributionsPage } from './pages/ContributionsPage';
import { ProfessionalDevelopmentPage } from './pages/ProfessionalDevelopmentPage';
import { StudentSuccessPage } from './pages/StudentSuccessPage';
import { MediaPage } from './pages/MediaPage';
import { CVPage } from './pages/CVPage';
import { ContactPage } from './pages/ContactPage';
import { NotFoundPage } from './pages/NotFoundPage';

/** Scroll to the top on route change (browser back/forward keeps position). */
function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}

export default function App() {
  return (
    <>
      <ScrollToTop />
      <Routes>
        {/* Preserved editorial site under /classic. */}
        <Route path="/classic" element={<ClassicLayout />}>
          <Route index element={<HomePage />} />
          <Route path="about" element={<AboutPage />} />
          <Route path="teaching" element={<TeachingPage />} />
          <Route path="ai-leadership" element={<AILeadershipPage />} />
          <Route path="research" element={<ResearchPage />} />
          <Route path="contributions" element={<ContributionsPage />} />
          <Route path="professional-development" element={<ProfessionalDevelopmentPage />} />
          <Route path="student-success" element={<StudentSuccessPage />} />
          <Route path="media" element={<MediaPage />} />
          <Route path="cv" element={<CVPage />} />
          <Route path="contact" element={<ContactPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Route>

        {/* The retro desktop OS owns the root and all section paths. */}
        <Route path="/*" element={<DesktopOS />} />
      </Routes>
    </>
  );
}
