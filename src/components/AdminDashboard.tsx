import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Activity,
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  KeyRound,
  Loader2,
  Lock,
  LogOut,
  Mail,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Users,
  Video,
  X,
} from 'lucide-react';
import type {
  ActivityLogRecord,
  AdminClaimRecord,
  AdminFoundItemRecord,
  AdminLostReportRecord,
  AuthUser,
  CameraSightingRecord,
  ClaimRiskLevel,
  DashboardStats,
  FoundItemStatus,
  LocalityCameraNode,
  LostReportStatus,
  ProactiveAlertRecord,
} from '../types/campus';
import { ItemVisual } from './ItemVisual';

interface AdminDashboardProps {
  onStatsUpdated: (stats: DashboardStats) => void;
  onCatalogUpdated: () => void;
}

function getRiskMeta(risk: ClaimRiskLevel | null) {
  switch (risk) {
    case 'low_risk':
      return {
        label: 'Low Scam Risk',
        className: 'text-emerald-700',
        Icon: ShieldCheck,
      };
    case 'high_risk':
      return {
        label: 'High Scam Risk',
        className: 'text-rose-700',
        Icon: ShieldAlert,
      };
    default:
      return {
        label: 'Needs In-Person Review',
        className: 'text-amber-700',
        Icon: AlertTriangle,
      };
  }
}

export function AdminDashboard({ onStatsUpdated, onCatalogUpdated }: AdminDashboardProps) {
  const [authStatus, setAuthStatus] = useState<{
    loaded: boolean;
    configured: boolean;
    source: 'env' | 'db' | 'none';
  }>({ loaded: false, configured: false, source: 'none' });

  // Token held strictly in React memory (never persisted in localStorage/sessionStorage)
  const [token, setToken] = useState<string | null>(null);
  const [passcode, setPasscode] = useState('');
  const [confirmPasscode, setConfirmPasscode] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authLoading, setAuthLoading] = useState(false);

  const [activeTab, setActiveTab] = useState<
    'approvals' | 'claims' | 'alerts' | 'cameras' | 'inventory' | 'lost' | 'users'
  >('approvals');
  const [loadingOverview, setLoadingOverview] = useState(false);
  const [overviewError, setOverviewError] = useState<string | null>(null);
  const [actionBanner, setActionBanner] = useState<string | null>(null);
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [claims, setClaims] = useState<AdminClaimRecord[]>([]);
  const [foundItems, setFoundItems] = useState<AdminFoundItemRecord[]>([]);
  const [lostReports, setLostReports] = useState<AdminLostReportRecord[]>([]);
  const [proactiveAlerts, setProactiveAlerts] = useState<ProactiveAlertRecord[]>([]);
  const [cameras, setCameras] = useState<LocalityCameraNode[]>([]);
  const [cameraSightings, setCameraSightings] = useState<CameraSightingRecord[]>([]);
  const [users, setUsers] = useState<AuthUser[]>([]);
  const [activityLogs, setActivityLogs] = useState<ActivityLogRecord[]>([]);
  const [rejectionReasons, setRejectionReasons] = useState<Record<string, string>>({});
  const [newSightingCamId, setNewSightingCamId] = useState('');
  const [newSightingDate, setNewSightingDate] = useState(new Date().toISOString().slice(0, 10));
  const [newSightingTime, setNewSightingTime] = useState('14:00');
  const [newSightingObject, setNewSightingObject] = useState('');
  const [newSightingDesc, setNewSightingDesc] = useState('');
  const [newSightingFoundId, setNewSightingFoundId] = useState('');
  const [claimNotes, setClaimNotes] = useState<Record<string, string>>({});
  const [handoverCodes, setHandoverCodes] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/admin/status')
      .then((r) => r.json())
      .then((data) => {
        if (active) {
          setAuthStatus({ loaded: true, configured: Boolean(data.configured), source: data.source });
        }
      })
      .catch(() => {
        if (active) {
          setAuthStatus({ loaded: true, configured: true, source: 'env' });
        }
      });
    return () => {
      active = false;
    };
  }, []);

  const fetchOverview = useCallback(
    async (bearerToken: string) => {
      setLoadingOverview(true);
      setOverviewError(null);
      try {
        const res = await fetch('/api/admin/overview', {
          headers: { Authorization: `Bearer ${bearerToken}` },
        });
        const data = await res.json();
        if (res.status === 401) {
          setToken(null);
          throw new Error(data.error || 'Session expired. Please sign in again.');
        }
        if (!res.ok) {
          throw new Error(data.error || 'Failed to load admin overview.');
        }
        setStats(data.stats);
        setClaims(data.claims);
        setFoundItems(data.foundItems);
        setLostReports(data.lostReports);
        setProactiveAlerts(data.proactiveAlerts || []);
        setUsers(data.users || []);
        setActivityLogs(data.activityLogs || []);
        const camList = (data.cameras || []) as LocalityCameraNode[];
        setCameras(camList);
        setCameraSightings(data.cameraSightings || []);
        if (camList.length > 0) {
          setNewSightingCamId((prev) => prev || camList[0].id);
        }
        onStatsUpdated(data.stats);
      } catch (err) {
        setOverviewError(err instanceof Error ? err.message : 'Unable to load admin console.');
      } finally {
        setLoadingOverview(false);
      }
    },
    [onStatsUpdated]
  );

  const pendingApprovals = useMemo(
    () => foundItems.filter((item) => item.approvalStatus === 'pending'),
    [foundItems]
  );

  const categoryBreakdown = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of foundItems) {
      if (item.approvalStatus === 'approved') {
        map.set(item.category, (map.get(item.category) || 0) + 1);
      }
    }
    return Array.from(map.entries()).sort((a, b) => b[1] - a[1]);
  }, [foundItems]);

  useEffect(() => {
    if (token) {
      void fetchOverview(token);
    }
  }, [token, fetchOverview]);

  async function handleBootstrap(e: FormEvent) {
    e.preventDefault();
    setAuthError(null);
    if (passcode.length < 6) {
      setAuthError('Passcode must be at least 6 characters.');
      return;
    }
    if (passcode !== confirmPasscode) {
      setAuthError('Passcodes do not match.');
      return;
    }
    setAuthLoading(true);
    try {
      const res = await fetch('/api/admin/bootstrap', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to initialize admin passcode.');
      }
      setAuthStatus({ loaded: true, configured: true, source: 'db' });
      setToken(data.token);
      setPasscode('');
      setConfirmPasscode('');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Bootstrap failed.');
    } finally {
      setAuthLoading(false);
    }
  }

  async function handleLogin(e: FormEvent) {
    e.preventDefault();
    setAuthError(null);
    setAuthLoading(true);
    try {
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Invalid passcode.');
      }
      setToken(data.token);
      setPasscode('');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Sign-in failed.');
    } finally {
      setAuthLoading(false);
    }
  }

  async function handleReviewFoundApproval(itemId: string, decision: 'approved' | 'rejected') {
    if (!token) return;
    setBusyId(itemId);
    setOverviewError(null);
    setActionBanner(null);
    try {
      const res = await fetch(`/api/admin/found-items/${itemId}/approval`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          decision,
          rejectionReason:
            decision === 'rejected' ? rejectionReasons[itemId]?.trim() || null : null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to review found report.');
      setStats(data.stats);
      setFoundItems(data.foundItems);
      setProactiveAlerts(data.proactiveAlerts || []);
      setActivityLogs(data.activityLogs || []);
      if (decision === 'approved') {
        const hits = Number(data.watchlistMatchCount || 0);
        const sent = Number(data.notificationsDispatched || 0);
        setActionBanner(
          hits > 0
            ? `Approved ${itemId} for public search. Gemini matched ${hits} active lost report(s) and sent ${sent} availability alert(s).`
            : `Approved ${itemId} and published it to the public campus catalog.`
        );
      } else {
        setActionBanner(`Rejected found-item report ${itemId}.`);
      }
      onStatsUpdated(data.stats);
      onCatalogUpdated();
    } catch (err) {
      setOverviewError(err instanceof Error ? err.message : 'Could not update approval.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleToggleUserStatus(userId: string, nextStatus: 'active' | 'suspended') {
    if (!token) return;
    setBusyId(userId);
    setOverviewError(null);
    try {
      const res = await fetch(`/api/admin/users/${userId}/status`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ status: nextStatus }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to update account status.');
      setUsers(data.users || []);
      setActivityLogs(data.activityLogs || []);
    } catch (err) {
      setOverviewError(err instanceof Error ? err.message : 'Unable to update user status.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleReviewClaim(claimId: string, decision: 'approved' | 'rejected') {
    if (!token) return;
    setBusyId(claimId);
    setOverviewError(null);
    try {
      const res = await fetch(`/api/admin/claims/${claimId}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          decision,
          adminNotes: claimNotes[claimId]?.trim() || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to update claim.');
      setStats(data.stats);
      setClaims(data.claims);
      setFoundItems(data.foundItems);
      setProactiveAlerts(data.proactiveAlerts || []);
      setActivityLogs(data.activityLogs || []);
      onStatsUpdated(data.stats);
      onCatalogUpdated();
    } catch (err) {
      setOverviewError(err instanceof Error ? err.message : 'Could not update claim.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleCompleteHandover(claimId: string) {
    if (!token) return;
    const code = handoverCodes[claimId]?.trim() || '';
    if (!code) {
      setOverviewError('Enter the claimant pickup handshake code before completing handover.');
      return;
    }
    setBusyId(claimId);
    setOverviewError(null);
    try {
      const res = await fetch(`/api/admin/claims/${claimId}/complete-handover`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ pickupCode: code }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Handover code mismatch.');
      setStats(data.stats);
      setClaims(data.claims);
      setFoundItems(data.foundItems);
      setProactiveAlerts(data.proactiveAlerts || []);
      setActivityLogs(data.activityLogs || []);
      setHandoverCodes((prev) => ({ ...prev, [claimId]: '' }));
      onStatsUpdated(data.stats);
      onCatalogUpdated();
    } catch (err) {
      setOverviewError(err instanceof Error ? err.message : 'Handover verification failed.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleItemStatusChange(itemId: string, status: FoundItemStatus) {
    if (!token) return;
    setBusyId(itemId);
    setOverviewError(null);
    try {
      const res = await fetch(`/api/admin/found-items/${itemId}/status`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ status }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to update item status.');
      setStats(data.stats);
      setFoundItems(data.foundItems);
      setClaims(data.claims);
      setProactiveAlerts(data.proactiveAlerts || []);
      setActivityLogs(data.activityLogs || []);
      onStatsUpdated(data.stats);
      onCatalogUpdated();
    } catch (err) {
      setOverviewError(err instanceof Error ? err.message : 'Could not update item.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleDeleteItem(itemId: string) {
    if (!token) return;
    setBusyId(itemId);
    setOverviewError(null);
    try {
      const res = await fetch(`/api/admin/found-items/${itemId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to delete item.');
      setStats(data.stats);
      setFoundItems(data.foundItems);
      setClaims(data.claims);
      setProactiveAlerts(data.proactiveAlerts || []);
      setActivityLogs(data.activityLogs || []);
      onStatsUpdated(data.stats);
      onCatalogUpdated();
    } catch (err) {
      setOverviewError(err instanceof Error ? err.message : 'Could not delete item.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleReportStatusChange(reportId: string, status: LostReportStatus) {
    if (!token) return;
    setBusyId(reportId);
    setOverviewError(null);
    try {
      const res = await fetch(`/api/admin/lost-reports/${reportId}/status`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ status }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to update report.');
      setStats(data.stats);
      setLostReports(data.lostReports);
      setProactiveAlerts(data.proactiveAlerts || []);
      setActivityLogs(data.activityLogs || []);
      onStatsUpdated(data.stats);
    } catch (err) {
      setOverviewError(err instanceof Error ? err.message : 'Could not update report.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleLogSighting(e: FormEvent) {
    e.preventDefault();
    if (!token) return;
    setBusyId('log-sighting');
    setOverviewError(null);
    try {
      const res = await fetch('/api/admin/camera-sightings', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          cameraId: newSightingCamId,
          sightingDate: newSightingDate,
          sightingTime: newSightingTime,
          detectedObject: newSightingObject,
          description: newSightingDesc,
          linkedFoundItemId: newSightingFoundId.trim() || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to log camera sighting.');
      setCameraSightings(data.cameraSightings || []);
      setActivityLogs(data.activityLogs || []);
      setNewSightingObject('');
      setNewSightingDesc('');
      setNewSightingFoundId('');
    } catch (err) {
      setOverviewError(err instanceof Error ? err.message : 'Unable to log camera sighting.');
    } finally {
      setBusyId(null);
    }
  }

  if (!authStatus.loaded) {
    return (
      <div className="mx-auto max-w-md px-4 py-16 text-center text-sm text-slate-500">
        Checking admin console configuration...
      </div>
    );
  }

  if (!token) {
    return (
      <div className="mx-auto max-w-md px-4 py-14 sm:px-6">
        <div className="surface-card rounded-2xl p-6 sm:p-8">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-blue-200 bg-blue-50 text-blue-700">
            <KeyRound className="h-5 w-5" aria-hidden="true" />
          </div>

          {!authStatus.configured ? (
            <>
              <h1 className="mt-4 text-xl font-bold text-slate-900">
                Initialize Campus Admin Passcode
              </h1>
              <p className="mt-1.5 text-sm text-slate-600">
                Set the initial administrator passcode to protect anti-scam audits, hidden item
                secrets, and claim approvals.
              </p>

              <form onSubmit={handleBootstrap} className="mt-6 space-y-4">
                {authError && (
                  <div
                    role="alert"
                    className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm font-medium text-rose-800"
                  >
                    {authError}
                  </div>
                )}
                <div>
                  <label htmlFor="admin-new-pass" className="block text-sm font-semibold text-slate-800">
                    New Admin Passcode
                  </label>
                  <input
                    id="admin-new-pass"
                    type="password"
                    required
                    minLength={6}
                    value={passcode}
                    onChange={(e) => setPasscode(e.target.value)}
                    placeholder="Minimum 6 characters"
                    className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-500/15"
                  />
                </div>
                <div>
                  <label
                    htmlFor="admin-confirm-pass"
                    className="block text-sm font-semibold text-slate-800"
                  >
                    Confirm Passcode
                  </label>
                  <input
                    id="admin-confirm-pass"
                    type="password"
                    required
                    minLength={6}
                    value={confirmPasscode}
                    onChange={(e) => setConfirmPasscode(e.target.value)}
                    placeholder="Re-enter passcode"
                    className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-500/15"
                  />
                </div>
                <button
                  type="submit"
                  disabled={authLoading}
                  className="btn-primary-cobalt w-full rounded-xl px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60"
                >
                  {authLoading ? 'Initializing...' : 'Set Passcode & Open Admin Console'}
                </button>
              </form>
            </>
          ) : (
            <>
              <h1 className="mt-4 text-xl font-bold text-slate-900">Campus Admin Sign In</h1>
              <p className="mt-1.5 text-sm text-slate-600">
                Enter your administrator passcode to review anti-scam claim audits, hidden
                verification notes, and watchlist matches.
              </p>

              <form onSubmit={handleLogin} className="mt-6 space-y-4">
                {authError && (
                  <div
                    role="alert"
                    className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm font-medium text-rose-800"
                  >
                    {authError}
                  </div>
                )}
                <div>
                  <label htmlFor="admin-passcode" className="block text-sm font-semibold text-slate-800">
                    Administrator Passcode
                  </label>
                  <input
                    id="admin-passcode"
                    type="password"
                    required
                    value={passcode}
                    onChange={(e) => setPasscode(e.target.value)}
                    placeholder="Enter passcode"
                    className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-500/15"
                  />
                </div>
                <button
                  type="submit"
                  disabled={authLoading}
                  className="btn-primary-cobalt w-full rounded-xl px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60"
                >
                  {authLoading ? 'Verifying...' : 'Sign In'}
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-10">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-blue-700">
            <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            <span>Authenticated Anti-Scam &amp; Watchlist Operations</span>
          </div>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">
            Lost &amp; Found Admin Console
          </h1>
        </div>

        <button
          type="button"
          onClick={() => setToken(null)}
          className="inline-flex items-center gap-2 whitespace-nowrap rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 hover:text-slate-900"
        >
          <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
          Sign Out
        </button>
      </div>

      {stats && (
        <div className="surface-card mt-6 grid grid-cols-2 divide-y divide-slate-200 rounded-2xl sm:grid-cols-4 sm:divide-x sm:divide-y-0">
          <div className="p-4 sm:p-5">
            <p className="text-xs font-medium text-slate-500">Pending Approvals</p>
            <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-amber-700">
              {stats.pendingFoundApprovals ?? pendingApprovals.length}
            </p>
          </div>
          <div className="p-4 sm:p-5">
            <p className="text-xs font-medium text-slate-500">Pending Claims</p>
            <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-blue-700">
              {stats.pendingClaims}
            </p>
          </div>
          <div className="p-4 sm:p-5">
            <p className="text-xs font-medium text-slate-500">Watchlist Alerts</p>
            <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-slate-900">
              {stats.watchlistAlerts}
            </p>
          </div>
          <div className="p-4 sm:p-5">
            <p className="text-xs font-medium text-slate-500">Returned Items</p>
            <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-emerald-700">
              {stats.returnedItems}
            </p>
          </div>
        </div>
      )}

      <div className="mt-6 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-1 rounded-xl border border-slate-200 bg-white p-1 shadow-2xs">
          <button
            type="button"
            onClick={() => setActiveTab('approvals')}
            className={`whitespace-nowrap rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors ${
              activeTab === 'approvals'
                ? 'bg-blue-50 text-blue-700'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Pending Approvals ({pendingApprovals.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('claims')}
            className={`whitespace-nowrap rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors ${
              activeTab === 'claims'
                ? 'bg-blue-50 text-blue-700'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Claim Audits ({claims.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('alerts')}
            className={`whitespace-nowrap rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors ${
              activeTab === 'alerts'
                ? 'bg-blue-50 text-blue-700'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            AI Matches ({proactiveAlerts.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('cameras')}
            className={`whitespace-nowrap rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors ${
              activeTab === 'cameras'
                ? 'bg-blue-50 text-blue-700'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Cameras ({cameraSightings.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('inventory')}
            className={`whitespace-nowrap rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors ${
              activeTab === 'inventory'
                ? 'bg-blue-50 text-blue-700'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Found Inventory ({foundItems.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('lost')}
            className={`whitespace-nowrap rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors ${
              activeTab === 'lost'
                ? 'bg-blue-50 text-blue-700'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Lost Reports ({lostReports.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('users')}
            className={`whitespace-nowrap rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors ${
              activeTab === 'users'
                ? 'bg-blue-50 text-blue-700'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Users &amp; Activity ({users.length})
          </button>
        </div>
      </div>

      {actionBanner && (
        <div className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-900">
          <span>{actionBanner}</span>
          <button
            type="button"
            onClick={() => setActionBanner(null)}
            className="font-semibold text-emerald-700 hover:underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {overviewError && (
        <div
          role="alert"
          className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-800"
        >
          {overviewError}
        </div>
      )}

      {loadingOverview ? (
        <div className="mt-8 flex items-center justify-center gap-2 py-12 text-sm text-slate-600">
          <Loader2 className="h-4 w-4 animate-spin text-blue-600" aria-hidden="true" />
          Loading campus records...
        </div>
      ) : (
        <div className="mt-6">
          {activeTab === 'claims' && (
            <div className="space-y-4">
              {claims.length === 0 ? (
                <div className="surface-card rounded-2xl p-8 text-center text-sm text-slate-500">
                  No claim requests submitted yet.
                </div>
              ) : (
                claims.map((claim) => {
                  const riskMeta = getRiskMeta(claim.aiRiskLevel);
                  const RiskIcon = riskMeta.Icon;

                  return (
                    <article key={claim.id} className="surface-card rounded-2xl p-5">
                      <div className="grid gap-5 md:grid-cols-[170px_1fr]">
                        <ItemVisual
                          imageUrl={claim.foundItemImageUrl}
                          alt={claim.foundItemName}
                          category="Other"
                          className="aspect-[4/3] w-full rounded-xl border border-slate-200"
                        />
                        <div>
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div>
                              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                                <span className="font-mono font-semibold text-blue-700">
                                  {claim.id}
                                </span>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono">{claim.foundItemId}</span>
                                <span aria-hidden="true">·</span>
                                <span>{claim.foundItemLocation}</span>
                                {claim.competingClaimsCount > 1 && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span className="font-semibold text-amber-700">
                                      {claim.competingClaimsCount} Competing Claims
                                    </span>
                                  </>
                                )}
                              </div>
                              <h3 className="mt-1 text-base font-bold text-slate-900">
                                {claim.foundItemName}
                              </h3>
                            </div>

                            <span
                              className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold capitalize ${
                                claim.status === 'approved'
                                  ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                                  : claim.status === 'rejected'
                                    ? 'border-rose-200 bg-rose-50 text-rose-700'
                                    : 'border-amber-200 bg-amber-50 text-amber-700'
                              }`}
                            >
                              {claim.status}
                            </span>
                          </div>

                          <div className="mt-3 grid gap-3 border-t border-slate-100 pt-3 text-xs sm:grid-cols-3">
                            <div>
                              <span className="text-slate-500">Claimant</span>
                              <p className="mt-0.5 font-semibold text-slate-900">
                                {claim.claimantName}
                              </p>
                            </div>
                            <div>
                              <span className="text-slate-500">Email</span>
                              <p className="mt-0.5 font-semibold text-slate-900">
                                {claim.claimantEmail}
                              </p>
                            </div>
                            <div>
                              <span className="text-slate-500">Phone</span>
                              <p className="mt-0.5 font-mono font-semibold text-slate-900">
                                {claim.claimantPhone || 'Not provided'}
                              </p>
                            </div>
                          </div>

                          {/* Side-by-side Blind Secret vs Claimant Proof */}
                          <div className="mt-3 grid gap-3 sm:grid-cols-2">
                            <div className="surface-recessed rounded-xl p-3">
                              <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                                <Lock className="h-3.5 w-3.5 text-blue-600" aria-hidden="true" />
                                Hidden Intake Verification Secret
                              </span>
                              <p className="mt-1 text-xs leading-relaxed text-slate-700">
                                {claim.hiddenVerification ||
                                  'No hidden secret recorded on intake.'}
                              </p>
                            </div>

                            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                              <span className="text-xs font-semibold text-slate-800">
                                Claimant&apos;s Private Ownership Proof
                              </span>
                              <p className="mt-1 text-xs leading-relaxed text-slate-700">
                                {claim.ownershipProof}
                              </p>
                            </div>
                          </div>

                          {/* Gemini Anti-Scam Audit Panel */}
                          {claim.aiVerificationScore !== null && (
                            <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="inline-flex items-center gap-1.5 text-xs font-semibold">
                                  <RiskIcon
                                    className={`h-4 w-4 ${riskMeta.className}`}
                                    aria-hidden="true"
                                  />
                                  <span className={riskMeta.className}>
                                    AI Anti-Scam Audit: {riskMeta.label}
                                  </span>
                                </div>
                                <span className="font-mono text-xs font-semibold tabular-nums text-slate-900">
                                  Verification Score: {claim.aiVerificationScore}/100
                                </span>
                              </div>
                              {claim.aiSummary && (
                                <p className="mt-1.5 text-xs text-slate-700">{claim.aiSummary}</p>
                              )}
                              <div className="mt-2.5 grid gap-3 sm:grid-cols-2">
                                {claim.aiVerifiedFacts.length > 0 && (
                                  <ul className="space-y-1 text-xs text-emerald-700">
                                    {claim.aiVerifiedFacts.map((fact, idx) => (
                                      <li key={idx} className="flex items-start gap-1.5">
                                        <CheckCircle2
                                          className="mt-0.5 h-3.5 w-3.5 shrink-0"
                                          aria-hidden="true"
                                        />
                                        <span>{fact}</span>
                                      </li>
                                    ))}
                                  </ul>
                                )}
                                {claim.aiSuspiciousSignals.length > 0 && (
                                  <ul className="space-y-1 text-xs text-rose-700">
                                    {claim.aiSuspiciousSignals.map((sig, idx) => (
                                      <li key={idx} className="flex items-start gap-1.5">
                                        <AlertTriangle
                                          className="mt-0.5 h-3.5 w-3.5 shrink-0"
                                          aria-hidden="true"
                                        />
                                        <span>{sig}</span>
                                      </li>
                                    ))}
                                  </ul>
                                )}
                              </div>
                            </div>
                          )}

                          {claim.status === 'pending' ? (
                            <div className="mt-4 flex flex-wrap items-center gap-3">
                              <input
                                type="text"
                                placeholder="Optional admin verification note..."
                                value={claimNotes[claim.id] || ''}
                                onChange={(e) =>
                                  setClaimNotes((prev) => ({
                                    ...prev,
                                    [claim.id]: e.target.value,
                                  }))
                                }
                                className="min-w-[220px] flex-1 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
                              />
                              <button
                                type="button"
                                disabled={busyId === claim.id}
                                onClick={() => handleReviewClaim(claim.id, 'rejected')}
                                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                              >
                                <X className="h-3.5 w-3.5" aria-hidden="true" />
                                Reject
                              </button>
                              <button
                                type="button"
                                disabled={busyId === claim.id}
                                onClick={() => handleReviewClaim(claim.id, 'approved')}
                                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                              >
                                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                                Approve &amp; Issue Pickup Code
                              </button>
                            </div>
                          ) : (
                            <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3 text-xs text-slate-500">
                              <div>
                                {claim.pickupCode && (
                                  <span className="mr-3 font-mono font-semibold text-emerald-700">
                                    Pickup PIN: {claim.pickupCode}
                                  </span>
                                )}
                                <span>
                                  {claim.adminNotes
                                    ? `Note: ${claim.adminNotes}`
                                    : 'Reviewed by admin'}
                                </span>
                              </div>

                              {claim.status === 'approved' &&
                                claim.foundItemStatus !== 'returned' && (
                                  <div className="flex items-center gap-2">
                                    <input
                                      type="text"
                                      placeholder="Enter claimant PIN..."
                                      value={handoverCodes[claim.id] || ''}
                                      onChange={(e) =>
                                        setHandoverCodes((prev) => ({
                                          ...prev,
                                          [claim.id]: e.target.value,
                                        }))
                                      }
                                      className="w-36 rounded-lg border border-slate-300 bg-white px-2.5 py-1 font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
                                    />
                                    <button
                                      type="button"
                                      disabled={busyId === claim.id}
                                      onClick={() => handleCompleteHandover(claim.id)}
                                      className="btn-primary-cobalt whitespace-nowrap rounded-xl px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
                                    >
                                      Verify PIN &amp; Return
                                    </button>
                                  </div>
                                )}
                            </div>
                          )}
                        </div>
                      </div>
                    </article>
                  );
                })
              )}
            </div>
          )}

          {activeTab === 'alerts' && (
            <div className="space-y-4">
              {proactiveAlerts.length === 0 ? (
                <div className="surface-card rounded-2xl p-8 text-center text-sm text-slate-500">
                  No active watchlist alerts right now. When a newly logged found item matches an
                  earlier lost report, it appears here automatically.
                </div>
              ) : (
                proactiveAlerts.map((alert) => (
                  <article key={alert.id} className="surface-card rounded-2xl p-5">
                    <div className="grid gap-5 md:grid-cols-[150px_1fr]">
                      <ItemVisual
                        imageUrl={alert.foundItemImageUrl}
                        alt={alert.foundItemName}
                        category="Other"
                        className="aspect-[4/3] w-full rounded-xl border border-slate-200"
                      />
                      <div>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                            <span className="font-mono font-semibold text-blue-700">
                              {alert.lostReportId}
                            </span>
                            <span aria-hidden="true">→</span>
                            <span className="font-mono font-semibold text-slate-900">
                              {alert.foundItemId}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>{alert.foundItemLocation}</span>
                          </div>
                          <span className="font-mono text-xs font-semibold tabular-nums text-emerald-700">
                            {alert.matchScore}/100 Watchlist Match
                          </span>
                        </div>
                        <h3 className="mt-1 text-base font-bold text-slate-900">
                          {alert.lostReportName} ↔ {alert.foundItemName}
                        </h3>
                        <p className="mt-1.5 text-sm text-slate-600">{alert.explanation}</p>
                        <p className="mt-2 text-xs text-slate-500">
                          Missing Reporter: {alert.reporterName || 'Anonymous'} · Contact:{' '}
                          <span className="font-medium text-slate-900">
                            {alert.reporterContact || 'No email recorded'}
                          </span>
                        </p>
                        {alert.emailStatus && (
                          <p
                            className={`mt-1.5 inline-flex items-center gap-1.5 text-xs font-medium ${
                              alert.emailStatus === 'sent'
                                ? 'text-emerald-700'
                                : alert.emailStatus === 'failed'
                                  ? 'text-amber-700'
                                  : 'text-blue-700'
                            }`}
                          >
                            <Mail className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            <span>
                              {alert.emailStatus === 'sent'
                                ? 'Availability Email Sent'
                                : alert.emailStatus === 'failed'
                                  ? 'Email Failed (In-App Alert Saved)'
                                  : 'In-App Alert Queued'}
                              {alert.emailDetail ? ` — ${alert.emailDetail}` : ''}
                            </span>
                          </p>
                        )}
                      </div>
                    </div>
                  </article>
                ))
              )}
            </div>
          )}

          {activeTab === 'inventory' && (
            <div className="surface-card overflow-x-auto rounded-2xl">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <th className="px-4 py-3">Item ID</th>
                    <th className="px-4 py-3">Name</th>
                    <th className="px-4 py-3">Category</th>
                    <th className="px-4 py-3">Location</th>
                    <th className="px-4 py-3">Approval</th>
                    <th className="px-4 py-3">Found Date</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {foundItems.map((item) => (
                    <tr key={item.id} className="hover:bg-blue-50/40">
                      <td className="whitespace-nowrap px-4 py-3 font-mono text-xs font-semibold text-blue-700">
                        {item.id}
                      </td>
                      <td className="px-4 py-3 font-semibold text-slate-900">{item.name}</td>
                      <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-600">
                        {item.category}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-600">
                        {item.location}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-xs font-semibold capitalize">
                        <span
                          className={
                            item.approvalStatus === 'approved'
                              ? 'text-emerald-700'
                              : item.approvalStatus === 'rejected'
                                ? 'text-rose-700'
                                : 'text-amber-700'
                          }
                        >
                          {item.approvalStatus}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 font-mono text-xs tabular-nums text-slate-600">
                        {item.foundDate}
                      </td>
                      <td className="px-4 py-3">
                        <select
                          aria-label={`Status for ${item.name}`}
                          value={item.status}
                          disabled={busyId === item.id}
                          onChange={(e) =>
                            handleItemStatusChange(item.id, e.target.value as FoundItemStatus)
                          }
                          className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-800 focus:border-blue-600 focus:outline-none"
                        >
                          <option value="available">Available</option>
                          <option value="claimed">Claimed</option>
                          <option value="returned">Returned</option>
                        </select>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          disabled={busyId === item.id}
                          onClick={() => handleDeleteItem(item.id)}
                          aria-label={`Delete ${item.name}`}
                          className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          Delete
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {activeTab === 'lost' && (
            <div className="space-y-4">
              {lostReports.length === 0 ? (
                <div className="surface-card rounded-2xl p-8 text-center text-sm text-slate-500">
                  No lost item reports recorded yet.
                </div>
              ) : (
                lostReports.map((report) => (
                  <article key={report.id} className="surface-card rounded-2xl p-5">
                    <div className="flex flex-wrap items-start justify-between gap-4">
                      <div>
                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                          <span className="font-mono font-semibold text-blue-700">
                            {report.id}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{report.category}</span>
                          <span aria-hidden="true">·</span>
                          <span>{report.location}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">Lost {report.lostDate}</span>
                        </div>
                        <h3 className="mt-1 text-base font-bold text-slate-900">
                          {report.name}
                        </h3>
                        <p className="mt-1.5 text-sm text-slate-600">{report.description}</p>
                        <p className="mt-2 text-xs text-slate-500">
                          Reporter: {report.reporterName || 'Anonymous'} · Contact:{' '}
                          {report.reporterContact || 'Not provided'}
                        </p>
                      </div>

                      <div className="flex items-center gap-3">
                        <span
                          className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold capitalize ${
                            report.status === 'resolved'
                              ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                              : 'border-amber-200 bg-amber-50 text-amber-700'
                          }`}
                        >
                          {report.status}
                        </span>
                        <button
                          type="button"
                          disabled={busyId === report.id}
                          onClick={() =>
                            handleReportStatusChange(
                              report.id,
                              report.status === 'active' ? 'resolved' : 'active'
                            )
                          }
                          className="whitespace-nowrap rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          {report.status === 'active' ? 'Mark Resolved' : 'Reopen'}
                        </button>
                      </div>
                    </div>
                  </article>
                ))
              )}
            </div>
          )}

          {activeTab === 'cameras' && (
            <div className="space-y-6">
              <form onSubmit={handleLogSighting} className="surface-card rounded-2xl p-5">
                <div className="flex items-center gap-2 border-b border-slate-200 pb-3">
                  <Video className="h-4 w-4 text-blue-600" aria-hidden="true" />
                  <h2 className="text-sm font-bold text-slate-900">
                    Log Campus Security Camera Sighting
                  </h2>
                </div>
                <div className="mt-4 grid gap-4 sm:grid-cols-4">
                  <div className="sm:col-span-2">
                    <label htmlFor="admin-cam-select" className="block text-xs font-semibold text-slate-700">
                      Locality Camera Node
                    </label>
                    <select
                      id="admin-cam-select"
                      value={newSightingCamId}
                      onChange={(e) => setNewSightingCamId(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                    >
                      {cameras.map((cam) => (
                        <option key={cam.id} value={cam.id}>
                          {cam.locality} · {cam.id} ({cam.cameraName})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="admin-cam-date" className="block text-xs font-semibold text-slate-700">
                      Sighting Date
                    </label>
                    <input
                      id="admin-cam-date"
                      type="date"
                      required
                      value={newSightingDate}
                      onChange={(e) => setNewSightingDate(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="admin-cam-time" className="block text-xs font-semibold text-slate-700">
                      Time (24h)
                    </label>
                    <input
                      id="admin-cam-time"
                      type="time"
                      required
                      value={newSightingTime}
                      onChange={(e) => setNewSightingTime(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                    />
                  </div>
                </div>

                <div className="mt-4 grid gap-4 sm:grid-cols-3">
                  <div className="sm:col-span-2">
                    <label htmlFor="admin-cam-obj" className="block text-xs font-semibold text-slate-700">
                      Spotted Project / Object Label
                    </label>
                    <input
                      id="admin-cam-obj"
                      type="text"
                      required
                      minLength={3}
                      placeholder="e.g., Blue Drone Frame & Battery Case"
                      value={newSightingObject}
                      onChange={(e) => setNewSightingObject(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="admin-cam-fi" className="block text-xs font-semibold text-slate-700">
                      Linked Found Item ID <span className="font-normal text-slate-400">(Optional)</span>
                    </label>
                    <input
                      id="admin-cam-fi"
                      type="text"
                      placeholder="e.g., FI-1042"
                      value={newSightingFoundId}
                      onChange={(e) => setNewSightingFoundId(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
                    />
                  </div>
                </div>

                <div className="mt-4">
                  <label htmlFor="admin-cam-desc" className="block text-xs font-semibold text-slate-700">
                    Camera Frame Observation
                  </label>
                  <textarea
                    id="admin-cam-desc"
                    required
                    minLength={10}
                    rows={2}
                    placeholder="Describe what appears on the camera clip and exact spot..."
                    value={newSightingDesc}
                    onChange={(e) => setNewSightingDesc(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
                  />
                </div>

                <div className="mt-4 flex justify-end">
                  <button
                    type="submit"
                    disabled={busyId === 'log-sighting'}
                    className="btn-primary-cobalt rounded-xl px-4 py-2 text-xs font-semibold text-white disabled:opacity-60"
                  >
                    {busyId === 'log-sighting' ? 'Logging Sighting...' : 'Add Camera Sighting'}
                  </button>
                </div>
              </form>

              <div className="space-y-3">
                {cameraSightings.map((s) => (
                  <article key={s.id} className="surface-card rounded-2xl p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-semibold text-blue-700">{s.id}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono font-semibold text-slate-800">{s.cameraId}</span>
                        <span aria-hidden="true">·</span>
                        <span>{s.locality}</span>
                        <span aria-hidden="true">·</span>
                        <span>{s.cameraName}</span>
                      </div>
                      <span className="font-mono tabular-nums text-slate-600">
                        {s.sightingDate} {s.sightingTime}
                      </span>
                    </div>
                    <h3 className="mt-1.5 text-sm font-bold text-slate-900">
                      {s.detectedObject}
                    </h3>
                    <p className="mt-1 text-xs leading-relaxed text-slate-600">{s.description}</p>
                    {s.linkedFoundItemId && (
                      <p className="mt-1.5 font-mono text-[11px] font-semibold text-emerald-700">
                        Linked Found Desk Item: {s.linkedFoundItemId}
                      </p>
                    )}
                  </article>
                ))}
              </div>
            </div>
          )}

          {activeTab === 'approvals' && (
            <div className="space-y-4">
              {pendingApprovals.length === 0 ? (
                <div className="surface-card rounded-2xl p-8 text-center text-sm text-slate-500">
                  All found-item submissions have been reviewed. Newly submitted found items appear
                  here before public listing.
                </div>
              ) : (
                pendingApprovals.map((item) => (
                  <article key={item.id} className="surface-card rounded-2xl p-5">
                    <div className="grid gap-5 md:grid-cols-[160px_1fr]">
                      <ItemVisual
                        imageUrl={item.imageUrl}
                        alt={item.name}
                        category={item.category}
                        className="aspect-[4/3] w-full rounded-xl border border-slate-200"
                      />
                      <div>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                            <span className="font-mono font-semibold text-blue-700">{item.id}</span>
                            <span aria-hidden="true">·</span>
                            <span>{item.category}</span>
                            <span aria-hidden="true">·</span>
                            <span>{item.location}</span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums">
                              {item.foundDate}
                              {item.foundTime ? ` ${item.foundTime}` : ''}
                            </span>
                          </div>
                          <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-700">
                            <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                            Pending Approval
                          </span>
                        </div>

                        <h3 className="mt-1 text-base font-bold text-slate-900">{item.name}</h3>
                        <p className="mt-1 text-sm text-slate-600">{item.description}</p>

                        <div className="mt-3 grid gap-3 border-t border-slate-100 pt-3 text-xs sm:grid-cols-4">
                          <div>
                            <span className="text-slate-500">Colour / Size</span>
                            <p className="mt-0.5 font-medium text-slate-900">
                              {item.color}
                              {item.approxSize ? ` · ${item.approxSize}` : ''}
                            </p>
                          </div>
                          <div>
                            <span className="text-slate-500">Brand / Condition</span>
                            <p className="mt-0.5 font-medium text-slate-900">
                              {item.brandOrModel || 'Unbranded'}
                              {item.itemCondition ? ` · ${item.itemCondition}` : ''}
                            </p>
                          </div>
                          <div>
                            <span className="text-slate-500">Finder Contact</span>
                            <p className="mt-0.5 font-medium text-slate-900">
                              {item.finderName || 'Finder'} · {item.reporterContact || 'None'}
                            </p>
                          </div>
                          <div>
                            <span className="text-slate-500">Privacy Setting</span>
                            <p className="mt-0.5 font-medium text-slate-900">
                              {item.shareContactPublicly ? 'Public on listing' : 'Admin-only private'}
                            </p>
                          </div>
                        </div>

                        {item.hiddenVerification && (
                          <div className="surface-recessed mt-3 rounded-xl p-3 text-xs">
                            <span className="inline-flex items-center gap-1 font-semibold text-slate-800">
                              <Lock className="h-3.5 w-3.5 text-blue-600" aria-hidden="true" />
                              Private Intake Verification Note
                            </span>
                            <p className="mt-1 text-slate-700">{item.hiddenVerification}</p>
                          </div>
                        )}

                        <div className="mt-4 flex flex-wrap items-center gap-3">
                          <input
                            type="text"
                            placeholder="Optional rejection reason..."
                            value={rejectionReasons[item.id] || ''}
                            onChange={(e) =>
                              setRejectionReasons((prev) => ({
                                ...prev,
                                [item.id]: e.target.value,
                              }))
                            }
                            className="min-w-[200px] flex-1 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
                          />
                          <button
                            type="button"
                            disabled={busyId === item.id}
                            onClick={() => handleReviewFoundApproval(item.id, 'rejected')}
                            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                          >
                            <X className="h-3.5 w-3.5" aria-hidden="true" />
                            Reject
                          </button>
                          <button
                            type="button"
                            disabled={busyId === item.id}
                            onClick={() => handleReviewFoundApproval(item.id, 'approved')}
                            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                          >
                            <Check className="h-3.5 w-3.5" aria-hidden="true" />
                            Approve &amp; Match Owners
                          </button>
                        </div>
                      </div>
                    </div>
                  </article>
                ))
              )}
            </div>
          )}

          {activeTab === 'users' && (
            <div className="space-y-6">
              {/* Analytics Category Breakdown */}
              <section className="surface-card rounded-2xl p-5">
                <h2 className="text-sm font-bold text-slate-900">
                  Approved Catalog Analytics by Category
                </h2>
                <div className="mt-4 grid gap-3 sm:grid-cols-3 lg:grid-cols-4">
                  {categoryBreakdown.map(([cat, count]) => (
                    <div
                      key={cat}
                      className="surface-recessed flex items-center justify-between rounded-xl px-3.5 py-2.5 text-xs"
                    >
                      <span className="font-medium text-slate-700">{cat}</span>
                      <span className="font-mono font-bold tabular-nums text-blue-700">
                        {count}
                      </span>
                    </div>
                  ))}
                </div>
              </section>

              {/* Registered Users */}
              <section className="surface-card overflow-x-auto rounded-2xl">
                <div className="flex items-center gap-2 border-b border-slate-200 px-4 py-3.5">
                  <Users className="h-4 w-4 text-blue-600" aria-hidden="true" />
                  <h2 className="text-sm font-bold text-slate-900">
                    Registered Campus Users ({users.length})
                  </h2>
                </div>
                {users.length === 0 ? (
                  <p className="p-6 text-center text-xs text-slate-500">
                    No student or finder accounts registered yet.
                  </p>
                ) : (
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                        <th className="px-4 py-3">Name</th>
                        <th className="px-4 py-3">Email</th>
                        <th className="px-4 py-3">Role</th>
                        <th className="px-4 py-3">College ID</th>
                        <th className="px-4 py-3">Status</th>
                        <th className="px-4 py-3 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {users.map((u) => (
                        <tr key={u.id} className="hover:bg-blue-50/40">
                          <td className="px-4 py-3 font-semibold text-slate-900">{u.name}</td>
                          <td className="px-4 py-3 text-slate-600">{u.email}</td>
                          <td className="px-4 py-3 capitalize text-slate-600">{u.role}</td>
                          <td className="px-4 py-3 font-mono text-slate-500">
                            {u.collegeId || '—'}
                          </td>
                          <td className="px-4 py-3 font-semibold capitalize">
                            <span
                              className={
                                u.status === 'active' ? 'text-emerald-700' : 'text-rose-700'
                              }
                            >
                              {u.status}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-right">
                            <button
                              type="button"
                              disabled={busyId === u.id}
                              onClick={() =>
                                handleToggleUserStatus(
                                  u.id,
                                  u.status === 'active' ? 'suspended' : 'active'
                                )
                              }
                              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                            >
                              {u.status === 'active' ? 'Suspend' : 'Reactivate'}
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </section>

              {/* Activity Audit History */}
              <section className="surface-card rounded-2xl p-5">
                <div className="flex items-center gap-2 border-b border-slate-200 pb-3">
                  <Activity className="h-4 w-4 text-blue-600" aria-hidden="true" />
                  <h2 className="text-sm font-bold text-slate-900">
                    System Activity History ({activityLogs.length})
                  </h2>
                </div>
                {activityLogs.length === 0 ? (
                  <p className="mt-4 text-xs text-slate-500">No recent activity logged yet.</p>
                ) : (
                  <div className="mt-3 divide-y divide-slate-200">
                    {activityLogs.map((log) => (
                      <div
                        key={log.id}
                        className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs"
                      >
                        <div>
                          <span className="font-mono font-semibold text-blue-700">{log.action}</span>
                          {log.targetId && (
                            <span className="ml-2 font-mono text-slate-500">({log.targetId})</span>
                          )}
                          <p className="mt-0.5 text-slate-700">{log.detail}</p>
                        </div>
                        <div className="text-right text-slate-500">
                          <span className="block font-medium">{log.actorEmail}</span>
                          <span className="font-mono text-[11px] tabular-nums">
                            {new Date(log.createdAt).toLocaleString()}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
