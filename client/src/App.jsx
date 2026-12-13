import { useEffect } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, Outlet, useLocation, useSearchParams } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider, ThemeProvider, useAuth } from './context';
import Reports from './pages/Reports';
import { Navbar } from './components';
import { getTrack, TRACK_STORAGE_KEY } from './utils/tracks';
import { getLoginPath, getReturnPath } from './utils/loginReturn';
import {
  LoginPage,
  Dashboard,
  AddQuestion,
  ViewQuestions,
  QuestionDetail,
  MySubmissions,
  EditQuestion,
  AdminPanel,
  Companies,
  CompanyDetail,
  BetaRestricted,
  ActivityLogs,
  Contributions,
  Resources,
  AddResource,
  ResourceDetail,
  EditResource,
} from './pages';
import './styles/index.css';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

// Protected route wrapper
const ProtectedRoute = () => {
  const { isAuthenticated, loading } = useAuth();
  const location = useLocation();
  const track = getTrack(location);

  useEffect(() => {
    if (isAuthenticated && track) localStorage.setItem(TRACK_STORAGE_KEY, track);
  }, [isAuthenticated, track]);

  if (loading) {
    return (
      <div className="loading-page">
        <div className="spinner" style={{ width: '2rem', height: '2rem' }}></div>
        <style>{`
          .loading-page {
            min-height: 100vh;
            display: flex;
            align-items: center;
            justify-content: center;
            background: var(--background);
          }
        `}</style>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to={getLoginPath(`${location.pathname}${location.search}${location.hash}`)} replace />;
  }

  return (
    <>
      <Navbar />
      <main>
        <Outlet />
      </main>
    </>
  );
};

// Public route wrapper (redirects to dashboard if already logged in)
const PublicRoute = ({ children }) => {
  const { isAuthenticated, loading } = useAuth();
  const [params] = useSearchParams();

  if (loading) {
    return (
      <div className="loading-page">
        <div className="spinner" style={{ width: '2rem', height: '2rem' }}></div>
        <style>{`
          .loading-page {
            min-height: 100vh;
            display: flex;
            align-items: center;
            justify-content: center;
            background: var(--background);
          }
        `}</style>
      </div>
    );
  }

  if (isAuthenticated) {
    return <Navigate to={getReturnPath(params.get('next'))} replace />;
  }

  return children;
};

function AppContent() {
  return (
    <Router>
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
