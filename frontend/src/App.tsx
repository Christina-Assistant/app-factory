import { useCallback, useEffect, useState } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { api, type AuthStatus } from './api';
import Layout from './components/Layout';
import { ToastProvider } from './components/Toast';
import DashboardPage from './pages/DashboardPage';
import LoginPage from './pages/LoginPage';
import RegisterPage from './pages/RegisterPage';
import ProjectDetailPage from './pages/ProjectDetailPage';
import ProjectsPage from './pages/ProjectsPage';
import UiLibraryPage from './pages/UiLibraryPage';
import BuilderHomePage from './pages/BuilderHomePage';
import BuilderPage from './pages/BuilderPage';
import IconLibraryPage from './pages/IconLibraryPage';
import WorkflowDetailPage from './pages/WorkflowDetailPage';
import WorkflowsPage from './pages/WorkflowsPage';

export default function App() {
  const [authStatus, setAuthStatus] = useState<AuthStatus | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authError, setAuthError] = useState('');

  const checkAuth = useCallback(async () => {
    setAuthLoading(true);
    setAuthError('');
    try {
      setAuthStatus(await api.auth.status());
    } catch (error) {
      setAuthError((error as Error).message);
    } finally {
      setAuthLoading(false);
    }
  }, []);

  useEffect(() => {
    void checkAuth();
  }, [checkAuth]);

  const logout = async () => {
    await api.auth.logout();
    setAuthStatus({ setup_required: false, user: null });
  };

  if (authLoading) {
    return (
      <div className="auth-loading" role="status">
        <span className="brand-mark" aria-hidden="true">AF</span>
        <span>正在连接工作区…</span>
      </div>
    );
  }

  if (authError) {
    return (
      <div className="auth-loading auth-load-error">
        <span className="brand-mark" aria-hidden="true">AF</span>
        <h1>无法连接工作区</h1>
        <p>{authError}</p>
        <button className="btn primary" onClick={() => void checkAuth()}>
          重试连接
        </button>
      </div>
    );
  }

  if (!authStatus?.user) {
    return (
      <ToastProvider>
        <Routes>
          <Route
            path="/login"
            element={<LoginPage onAuthenticated={setAuthStatus} />}
          />
          <Route
            path="/register"
            element={<RegisterPage onAuthenticated={setAuthStatus} />}
          />
          <Route path="*" element={<Navigate to="/login" replace />} />
        </Routes>
      </ToastProvider>
    );
  }

  return (
    <ToastProvider>
      <Routes>
        <Route
          element={
            <Layout user={authStatus.user} onLogout={logout} />
          }
        >
          <Route path="/" element={<DashboardPage />} />
          <Route path="/projects" element={<ProjectsPage />} />
          <Route path="/projects/:id" element={<ProjectDetailPage />} />
          <Route path="/ui-library" element={<UiLibraryPage />} />
          <Route path="/builder" element={<BuilderHomePage />} />
          <Route path="/projects/:id/builder" element={<BuilderPage />} />
          <Route path="/icons" element={<IconLibraryPage />} />
          <Route path="/workflows" element={<WorkflowsPage />} />
          <Route path="/workflows/:id" element={<WorkflowDetailPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </ToastProvider>
  );
}
