import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthProvider } from './context/AuthContext';
import { LandingPage } from './pages/LandingPage';
import { HowItWorksPage } from './pages/HowItWorksPage';
import { StudentsPage } from './pages/StudentsPage';
import { CollegesPage } from './pages/CollegesPage';
import { PrivacyPage } from './pages/PrivacyPage';
import { TermsPage } from './pages/TermsPage';
import { SignUpPage } from './pages/auth/SignUpPage';
import { LoginPage } from './pages/auth/LoginPage';
import { VerifyEmailPage } from './pages/auth/VerifyEmailPage';
import { ForgotPasswordPage } from './pages/auth/ForgotPasswordPage';
import { ResetPasswordPage } from './pages/auth/ResetPasswordPage';
import { ProtectedRouteGate } from './pages/ProtectedRouteGate';
import { OnboardingPage } from './pages/app/OnboardingPage';
import { DashboardPage } from './pages/app/DashboardPage';
import { ProfilePage } from './pages/app/ProfilePage';
import { SettingsPage } from './pages/app/SettingsPage';
import { ResumeUploadPage } from './pages/app/ResumeUploadPage';
import { EvidenceProfilePage } from './pages/app/EvidenceProfilePage';
import { JobsPage } from './pages/app/JobsPage';
import { CompaniesPage } from './pages/app/CompaniesPage';
import { CompanyJobsPage } from './pages/app/CompanyJobsPage';
import { SavedJobsPage } from './pages/app/SavedJobsPage';
import { JobDetailsPage } from './pages/app/JobDetailsPage';
import { JobGapsPage } from './pages/app/JobGapsPage';
import { RoadmapPage } from './pages/app/RoadmapPage';
import { RoadmapTaskDetailPage } from './pages/app/RoadmapTaskDetailPage';
import { EvidenceSubmitPage } from './pages/app/EvidenceSubmitPage';
import { LearningResourcesPage } from './pages/app/LearningResourcesPage';
import { ApplicationsPage } from './pages/app/ApplicationsPage';
import { ApplicationDetailPage } from './pages/app/ApplicationDetailPage';
import { PrivacySettingsPage } from './pages/app/PrivacySettingsPage';
import { NotFoundPage } from './pages/NotFoundPage';

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            {/* Public pages */}
            <Route path="/" element={<LandingPage />} />
            <Route path="/how-it-works" element={<HowItWorksPage />} />
            <Route path="/students" element={<StudentsPage />} />
            <Route path="/colleges" element={<CollegesPage />} />
            <Route path="/privacy" element={<PrivacyPage />} />
            <Route path="/terms" element={<TermsPage />} />

            {/* Authentication pages */}
            <Route path="/signup" element={<SignUpPage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/verify-email" element={<VerifyEmailPage />} />
            <Route path="/forgot-password" element={<ForgotPasswordPage />} />
            <Route path="/reset-password" element={<ResetPasswordPage />} />

            {/* Phase 2 active protected pages */}
            <Route
              path="/onboarding"
              element={
                <ProtectedRouteGate>
                  <OnboardingPage />
                </ProtectedRouteGate>
              }
            />
            <Route
              path="/dashboard"
              element={
                <ProtectedRouteGate>
                  <DashboardPage />
                </ProtectedRouteGate>
              }
            />
            <Route
              path="/profile"
              element={
                <ProtectedRouteGate>
                  <ProfilePage />
                </ProtectedRouteGate>
              }
            />
            <Route
              path="/settings"
              element={
                <ProtectedRouteGate>
                  <SettingsPage />
                </ProtectedRouteGate>
              }
            />

            {/* Phase 3 active protected pages */}
            <Route
              path="/resume-upload"
              element={
                <ProtectedRouteGate>
                  <ResumeUploadPage />
                </ProtectedRouteGate>
              }
            />
            <Route
              path="/evidence-profile"
              element={
                <ProtectedRouteGate>
                  <EvidenceProfilePage />
                </ProtectedRouteGate>
              }
            />

            {/* Phase 4 active protected pages */}
            <Route
              path="/jobs"
              element={
                <ProtectedRouteGate>
                  <JobsPage />
                </ProtectedRouteGate>
              }
            />
            <Route
              path="/companies"
              element={
                <ProtectedRouteGate>
                  <CompaniesPage />
                </ProtectedRouteGate>
              }
            />
            <Route
              path="/companies/:companyId"
              element={
                <ProtectedRouteGate>
                  <CompanyJobsPage />
                </ProtectedRouteGate>
              }
            />
            <Route
              path="/companies/:companyId/jobs"
              element={
                <ProtectedRouteGate>
                  <CompanyJobsPage />
                </ProtectedRouteGate>
              }
            />
            <Route
              path="/saved-jobs"
              element={
                <ProtectedRouteGate>
                  <SavedJobsPage />
                </ProtectedRouteGate>
              }
            />

            {/* Phase 5 active protected pages */}
            <Route
              path="/jobs/:jobId"
              element={
                <ProtectedRouteGate>
                  <JobDetailsPage />
                </ProtectedRouteGate>
              }
            />
            <Route
              path="/jobs/:jobId/gaps"
              element={
                <ProtectedRouteGate>
                  <JobGapsPage />
                </ProtectedRouteGate>
              }
            />
            <Route
              path="/roadmap"
              element={
                <ProtectedRouteGate>
                  <RoadmapPage />
                </ProtectedRouteGate>
              }
            />
            <Route
              path="/roadmap/:taskId"
              element={
                <ProtectedRouteGate>
                  <RoadmapTaskDetailPage />
                </ProtectedRouteGate>
              }
            />
            <Route
              path="/evidence-submit"
              element={
                <ProtectedRouteGate>
                  <EvidenceSubmitPage />
                </ProtectedRouteGate>
              }
            />
            <Route
              path="/learning"
              element={
                <ProtectedRouteGate>
                  <LearningResourcesPage />
                </ProtectedRouteGate>
              }
            />

            {/* Phase 6 active protected pages */}
            <Route
              path="/applications"
              element={
                <ProtectedRouteGate>
                  <ApplicationsPage />
                </ProtectedRouteGate>
              }
            />
            <Route
              path="/applications/:applicationId"
              element={
                <ProtectedRouteGate>
                  <ApplicationDetailPage />
                </ProtectedRouteGate>
              }
            />
            <Route
              path="/settings/privacy"
              element={
                <ProtectedRouteGate>
                  <PrivacySettingsPage />
                </ProtectedRouteGate>
              }
            />

            <Route path="*" element={<NotFoundPage />} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </ErrorBoundary>
  );
}
