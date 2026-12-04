import React, { useCallback, useEffect, useState } from 'react';
import type { LabTemplate, LearningTrack, PublicUser } from './types/domain';
import { AuthProvider, useAuth } from './context/AuthContext';
import { RealtimeProvider } from './context/RealtimeContext';
import { ApiError, apiRequest } from './lib/api';
import { AuthPortalView, type DemoAccountSummary } from './components/auth/AuthPortalView';
import { LandingOverview } from './components/public/LandingOverview';
import { PortalShell } from './components/layout/PortalShell';
import { FeedbackBanner, LoadingBlock } from './components/ui/Primitives';

interface PublicOverviewResponse {
  tracks: LearningTrack[];
  coursesCount: number;
  challengesCount: number;
  casesCount: number;
  labTemplates: LabTemplate[];
  demoAccounts: DemoAccountSummary[];
}

class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(err: Error) {
    return {
      hasError: true,
      message: err?.message || 'Unexpected rendering error occurred.',
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#080E1A] p-8 max-w-3xl mx-auto space-y-4 text-slate-100">
          <FeedbackBanner
            type="error"
            message={`Application recovery triggered: ${this.state.message}`}
          />
          <button
            type="button"
            onClick={() => {
              this.setState({ hasError: false, message: '' });
              window.location.reload();
            }}
            className="px-4 py-2 text-sm font-medium rounded-md bg-cyan-500 text-slate-950 hover:bg-cyan-400 cursor-pointer"
          >
            Reload Application
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

function AppContent() {
  const { user, loadingBootstrap, setSession } = useAuth();
  const [overview, setOverview] = useState<PublicOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const isDirectAdminUrl = useCallback(() => {
    if (typeof window === 'undefined') return false;
    const params = new URLSearchParams(window.location.search);
    return params.get('portal') === 'admin' || window.location.hash === '#admin';
  }, []);

  const [authViewTab, setAuthViewTab] = useState<'student' | 'admin' | null>(() =>
    isDirectAdminUrl() ? 'admin' : null,
  );

  useEffect(() => {
    const onHashOrPop = () => {
      if (isDirectAdminUrl()) {
        setAuthViewTab('admin');
      }
    };
    window.addEventListener('hashchange', onHashOrPop);
    window.addEventListener('popstate', onHashOrPop);
    return () => {
      window.removeEventListener('hashchange', onHashOrPop);
      window.removeEventListener('popstate', onHashOrPop);
    };
  }, [isDirectAdminUrl]);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<PublicOverviewResponse>('/api/public/overview');
      if (
        !res ||
        !Array.isArray(res.tracks) ||
        !Array.isArray(res.labTemplates) ||
        !Array.isArray(res.demoAccounts)
      ) {
        throw new ApiError(
          'Backend API returned an unexpected payload instead of platform overview data.',
          502,
        );
      }
      setOverview(res);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Unable to reach TGMSC & CCC Cybersecurity Labs backend.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const handleStartDemo = async (userId: string) => {
    setError(null);
    try {
      const res = await apiRequest<{ user: PublicUser; token: string }>('/api/auth/demo-session', {
        method: 'POST',
        body: JSON.stringify({ userId }),
      });
      setSession(res.user, res.token);
      setAuthViewTab(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to start demonstration session.');
    }
  };

  if (loadingBootstrap) {
    return (
      <div className="min-h-screen bg-[#080E1A] p-8 max-w-6xl mx-auto">
        <LoadingBlock rows={5} />
      </div>
    );
  }

  if (user) {
    return <PortalShell />;
  }

  if (loading && !overview) {
    return (
      <div className="min-h-screen bg-[#080E1A] p-8 max-w-6xl mx-auto">
        <LoadingBlock rows={5} />
      </div>
    );
  }

  if (error && !overview) {
    return (
      <div className="min-h-screen bg-[#080E1A] p-8 max-w-3xl mx-auto space-y-4">
        <FeedbackBanner type="error" message={error} />
        <button
          type="button"
          onClick={() => void loadOverview()}
          className="px-4 py-2 text-sm font-medium rounded-md bg-cyan-500 text-slate-950 hover:bg-cyan-400 cursor-pointer"
        >
          Retry Connection
        </button>
      </div>
    );
  }

  if (!overview) return null;

  if (authViewTab) {
    return (
      <AuthPortalView
        initialTab={authViewTab}
        demoAccounts={overview.demoAccounts}
        onBack={() => {
          setAuthViewTab(null);
          if (typeof window !== 'undefined' && isDirectAdminUrl()) {
            window.history.replaceState(null, '', window.location.pathname);
          }
        }}
      />
    );
  }

  return (
    <>
      {error ? (
        <div className="max-w-7xl mx-auto px-6 pt-4">
          <FeedbackBanner type="error" message={error} onDismiss={() => setError(null)} />
        </div>
      ) : null}
      <LandingOverview
        tracks={overview.tracks}
        labTemplates={overview.labTemplates}
        counts={{
          courses: overview.coursesCount,
          challenges: overview.challengesCount,
          cases: overview.casesCount,
        }}
        demoAccounts={overview.demoAccounts}
        onOpenAuth={(tab = 'student') => setAuthViewTab(tab)}
        onStartDemo={(userId) => void handleStartDemo(userId)}
      />
    </>
  );
}

export default function App() {
  return (
    <AppErrorBoundary>
      <AuthProvider>
        <RealtimeProvider>
          <AppContent />
        </RealtimeProvider>
      </AuthProvider>
    </AppErrorBoundary>
  );
}
