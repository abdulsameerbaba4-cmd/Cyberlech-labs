import React, { useCallback, useEffect, useState } from 'react';
import type { LabTemplate, LearningTrack, PublicUser } from './types/domain';
import { AuthProvider, useAuth } from './context/AuthContext';
import { RealtimeProvider } from './context/RealtimeContext';
import { apiRequest } from './lib/api';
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
      setOverview(res);
    } catch {
      setError('Unable to reach TGMSC & CCC Cybersecurity Labs backend.');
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
    } catch {
      setError('Failed to start demonstration session.');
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
    <AuthProvider>
      <RealtimeProvider>
        <AppContent />
      </RealtimeProvider>
    </AuthProvider>
  );
}
