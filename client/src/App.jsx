import { lazy, Suspense, useEffect } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, Outlet, useLocation, useSearchParams } from 'react-router-dom';
import { QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider, ThemeProvider, useAuth } from './context';
import Navbar from './components/Navbar';
import { installPreloading, preloadNext, registerPage } from './utils/preload';
import { getTrack, TRACK_STORAGE_KEY } from './utils/tracks';
import { getLoginPath, getReturnPath } from './utils/loginReturn';
import { queryClient } from './services/cache';

function page(path, load) {
  registerPage(path, load);
  // Only an actual navigation can trigger recovery. A speculative preload
  // must never reload the page while a student is writing an answer.
  return lazy(() => load().catch(() => ({ default: PageLoadError })));
}

const LoginPage = page('/login', () => import('./pages/LoginPage'));
const Dashboard = page('/', () => import('./pages/Dashboard'));
const AddQuestion = page('/add', () => import('./pages/AddQuestion'));
const ViewQuestions = page('/questions', () => import('./pages/ViewQuestions'));
const QuestionDetail = page('/questions/:id', () => import('./pages/QuestionDetail'));
const MySubmissions = page('/my-submissions', () => import('./pages/MySubmissions'));
const EditQuestion = page('/questions/:id/edit', () => import('./pages/EditQuestion'));
const Reports = page('/reports', () => import('./pages/Reports'));
const AdminPanel = page('/admin', () => import('./pages/AdminPanel'));
const Companies = page('/companies', () => import('./pages/Companies'));
const CompanyDetail = page('/companies/:id', () => import('./pages/CompanyDetail'));
const BetaRestricted = page('/beta-restricted', () => import('./pages/BetaRestricted'));
const ActivityLogs = page('/admin/logs', () => import('./pages/ActivityLogs'));
const Contributions = page('/contributions', () => import('./pages/Contributions'));
const Resources = page('/resources', () => import('./pages/Resources'));
const AddResource = page('/add-resource', () => import('./pages/AddResource'));
const ResourceDetail = page('/resources/:id', () => import('./pages/ResourceDetail'));
const EditResource = page('/resources/:id/edit', () => import('./pages/EditResource'));

function PageLoadError() {
  return <div role="alert" className="error-container">
    <p>This page could not load. Check your connection or refresh to get the latest version.</p>
    <button className="btn btn-primary" onClick={() => window.location.reload()}>Refresh</button>
  </div>;
}

function Loading() {
  return <div className="loading-page" style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', background: 'var(--background)' }}>
    <div className="spinner" style={{ width: '2rem', height: '2rem' }} />
  </div>;
}

// Protected route wrapper
const ProtectedRoute = () => {
  const { isAuthenticated, loading } = useAuth();
  const location = useLocation();
  const track = getTrack(location);

  useEffect(() => {
    if (isAuthenticated && track) localStorage.setItem(TRACK_STORAGE_KEY, track);
  }, [isAuthenticated, track]);

  useEffect(() => {
    if (isAuthenticated) return preloadNext(location.pathname);
  }, [isAuthenticated, location.pathname]);

  if (loading) return <Loading />;

  if (!isAuthenticated) {
    return <Navigate to={getLoginPath(`${location.pathname}${location.search}${location.hash}`)} replace />;
  }

  return (
    <>
      <Navbar />
      <main>
        <Suspense fallback={<Loading />}><Outlet /></Suspense>
      </main>
    </>
  );
};

// Public route wrapper (redirects to dashboard if already logged in)
const PublicRoute = ({ children }) => {
  const { isAuthenticated, loading } = useAuth();
  const [params] = useSearchParams();

  if (loading) return <Loading />;

  if (isAuthenticated) {
    return <Navigate to={getReturnPath(params.get('next'))} replace />;
  }

  return children;
};

function AppContent() {
  useEffect(installPreloading, []);
  return (
    <Router>
      <Suspense fallback={<Loading />}>
        <Routes>
          {/* Public routes */}
          <Route
            path="/login"
            element={
              <PublicRoute>
                <LoginPage />
              </PublicRoute>
            }
          />
          <Route path="/beta-restricted" element={<BetaRestricted />} />

          {/* Protected routes */}
          <Route element={<ProtectedRoute />}>
            <Route path="/" element={<Dashboard />} />
            <Route path="/internships" element={<Dashboard />} />
            <Route path="/placements" element={<Dashboard />} />
            <Route path="/add" element={<AddQuestion />} />
            <Route path="/questions" element={<ViewQuestions />} />
            <Route path="/questions/:id" element={<QuestionDetail />} />
            <Route path="/questions/:id/edit" element={<EditQuestion />} />
            <Route path="/reports" element={<Reports />} />
            <Route path="/reports/inbox" element={<Reports inbox />} />
            <Route path="/my-submissions" element={<MySubmissions />} />
            <Route path="/companies" element={<Companies />} />
            <Route path="/companies/:id" element={<CompanyDetail />} />
            <Route path="/admin" element={<AdminPanel />} />
            <Route path="/admin/logs" element={<ActivityLogs />} />
            <Route path="/contributions" element={<Contributions />} />
            <Route path="/resources" element={<Resources />} />
            <Route path="/add-resource" element={<AddResource />} />
            <Route path="/resources/:id" element={<ResourceDetail />} />
            <Route path="/resources/:id/edit" element={<EditResource />} />
          </Route>

          {/* Catch all */}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </Router>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <AuthProvider>
          <AppContent />
        </AuthProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}

export default App;
