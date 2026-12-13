import { lazy, Suspense } from 'react';
import { Route, Routes } from 'react-router-dom';
import { LoadingBlock } from './components/common/Feedback';
import { ServerStatusBanner } from './components/common/ServerStatusBanner';
import { AppShell } from './layouts/AppShell';
import { RedirectHome, RequireRole } from './routes/guards';

// Route-level code splitting keeps the initial bundle small (login loads without any dashboard code).
const LoginPage = lazy(() => import('./pages/auth/LoginPage'));
const EmployeeHomePage = lazy(() => import('./pages/employee/EmployeeHomePage'));
const MySuggestionsPage = lazy(() => import('./pages/employee/MySuggestionsPage'));
const SubmitSuggestionPage = lazy(() => import('./pages/employee/SubmitSuggestionPage'));
const EmployeeProfilePage = lazy(() => import('./pages/employee/EmployeeProfilePage'));
const LeadDashboardPage = lazy(() => import('./pages/teamlead/LeadDashboardPage'));
const TeamOverviewPage = lazy(() => import('./pages/teamlead/TeamOverviewPage'));
const ProjectAccessPage = lazy(() => import('./pages/teamlead/ProjectAccessPage'));
const SuggestionReviewPage = lazy(() => import('./pages/teamlead/SuggestionReviewPage'));
const LeadProfilePage = lazy(() => import('./pages/teamlead/LeadProfilePage'));
const NotFoundPage = lazy(() => import('./pages/NotFoundPage'));

export default function App() {
  return (
    <Suspense fallback={<div className="p-8"><LoadingBlock /></div>}>
      <ServerStatusBanner />
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/" element={<RedirectHome />} />

        <Route element={<RequireRole role="EMPLOYEE" />}>
          <Route element={<AppShell />}>
            <Route path="/employee" element={<EmployeeHomePage />} />
            <Route path="/employee/suggestions" element={<MySuggestionsPage />} />
            <Route path="/employee/submit" element={<SubmitSuggestionPage />} />
            <Route path="/employee/profile" element={<EmployeeProfilePage />} />
          </Route>
        </Route>

        <Route element={<RequireRole role="TEAM_LEAD" />}>
          <Route element={<AppShell />}>
            <Route path="/lead" element={<LeadDashboardPage />} />
            <Route path="/lead/team" element={<TeamOverviewPage />} />
            <Route path="/lead/projects" element={<ProjectAccessPage />} />
            <Route path="/lead/review/:suggestionId?" element={<SuggestionReviewPage />} />
            <Route path="/lead/profile" element={<LeadProfilePage />} />
          </Route>
        </Route>

        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </Suspense>
  );
}
