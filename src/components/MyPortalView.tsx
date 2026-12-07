import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  BellRing,
  CheckCircle2,
  Edit3,
  KeyRound,
  Loader2,
  LogOut,
  Mail,
  PackageCheck,
  Plus,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  CAMPUS_LOCATIONS,
  ITEM_CATEGORIES,
  type AdminLostReportRecord,
  type AuthUser,
  type PublicFoundItem,
  type StudentPortalOverview,
} from '../types/campus';
import { ItemVisual } from './ItemVisual';

interface MyPortalViewProps {
  currentUser: AuthUser | null;
  userToken: string | null;
  onOpenAuthModal: () => void;
  onSignOut: () => void;
  onNavigateReportLost: () => void;
  onNavigateReportFound: () => void;
  onViewItemDetails: (item: PublicFoundItem) => void;
  onClaimItem: (item: PublicFoundItem) => void;
  onStatsRefresh: () => void;
}

export function MyPortalView({
  currentUser,
  userToken,
  onOpenAuthModal,
  onSignOut,
  onNavigateReportLost,
  onNavigateReportFound,
  onViewItemDetails,
  onClaimItem,
  onStatsRefresh,
}: MyPortalViewProps) {
  const [overview, setOverview] = useState<StudentPortalOverview | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'lost' | 'found' | 'claims' | 'alerts'>('lost');
  const [busyId, setBusyId] = useState<string | null>(null);

  // Edit lost report state
  const [editingReport, setEditingReport] = useState<AdminLostReportRecord | null>(null);
  const [editName, setEditName] = useState('');
  const [editCategory, setEditCategory] = useState('');
  const [editColor, setEditColor] = useState('');
  const [editApproxSize, setEditApproxSize] = useState('');
  const [editBrand, setEditBrand] = useState('');
  const [editModel, setEditModel] = useState('');
  const [editLocation, setEditLocation] = useState('');
  const [editLostDate, setEditLostDate] = useState('');
  const [editUniqueMarks, setEditUniqueMarks] = useState('');
  const [editContactInfo, setEditContactInfo] = useState('');
  const [editDescription, setEditDescription] = useState('');

  const loadPortal = useCallback(async () => {
    if (!userToken) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/my/dashboard', {
        headers: { Authorization: `Bearer ${userToken}` },
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to load your portal.');
      }
      setOverview(data as StudentPortalOverview);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load your dashboard.');
    } finally {
      setLoading(false);
    }
  }, [userToken]);

  useEffect(() => {
    if (userToken) {
      void loadPortal();
    } else {
      setOverview(null);
    }
  }, [userToken, loadPortal]);

  function openEditModal(report: AdminLostReportRecord) {
    setEditingReport(report);
    setEditName(report.name);
    setEditCategory(report.category);
    setEditColor(report.color);
    setEditApproxSize(report.approxSize || '');
    setEditBrand(report.brand || '');
    setEditModel(report.model || '');
    setEditLocation(report.location);
    setEditLostDate(report.lostDate);
    setEditUniqueMarks(report.uniqueMarks || '');
    setEditContactInfo(report.contactInfo || '');
    setEditDescription(report.description);
  }

  async function handleSaveEdit(e: FormEvent) {
    e.preventDefault();
    if (!editingReport || !userToken) return;
    setBusyId(editingReport.id);
    setError(null);
    try {
      const res = await fetch(`/api/lost-reports/${editingReport.id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${userToken}`,
        },
        body: JSON.stringify({
          name: editName,
          category: editCategory,
          color: editColor,
          approxSize: editApproxSize.trim() || null,
          brand: editBrand.trim() || null,
          model: editModel.trim() || null,
          location: editLocation,
          lostDate: editLostDate,
          uniqueMarks: editUniqueMarks.trim() || null,
          contactInfo: editContactInfo.trim() || null,
          description: editDescription,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not update lost report.');
      }
      setEditingReport(null);
      await loadPortal();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save changes.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleCloseReport(reportId: string) {
    if (!userToken) return;
    setBusyId(reportId);
    setError(null);
    try {
      const res = await fetch(`/api/lost-reports/${reportId}/close`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${userToken}` },
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not close report.');
      }
      onStatsRefresh();
      await loadPortal();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to close report.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleMarkRead(notificationId: string) {
    if (!currentUser) return;
    try {
      await fetch('/api/notifications/mark-read', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ notificationId, email: currentUser.email }),
      });
      setOverview((prev) =>
        prev
          ? {
              ...prev,
              notifications: prev.notifications.map((n) =>
                n.id === notificationId ? { ...n, isRead: true } : n
              ),
            }
          : prev
      );
    } catch {
      // Ignore network errors
    }
  }

  if (!currentUser || !userToken) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-14 sm:px-6">
        <div className="surface-card rounded-2xl p-8 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-blue-200 bg-blue-50 text-blue-600">
            <ShieldCheck className="h-6 w-6" aria-hidden="true" />
          </div>
          <h1 className="mt-4 text-2xl font-bold tracking-tight text-slate-900">
            Student &amp; Finder Portal
          </h1>
          <p className="mx-auto mt-2 max-w-md text-sm text-slate-600">
            Sign in with your college email to edit or close your lost reports, check admin
            approval status on found-item submissions, view match alerts, and retrieve claim Pickup
            PINs.
          </p>
          <button
            type="button"
            onClick={onOpenAuthModal}
            className="btn-primary-cobalt mt-6 rounded-xl px-5 py-2.5 text-sm font-semibold text-white"
          >
            Sign In or Register
          </button>
        </div>
      </div>
    );
  }

  const unreadCount = overview?.notifications.filter((n) => !n.isRead).length ?? 0;

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-10">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <span className="font-semibold capitalize text-blue-700">{currentUser.role} Portal</span>
            <span aria-hidden="true">·</span>
            <span>{currentUser.email}</span>
            {currentUser.collegeId && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono font-medium text-slate-700">{currentUser.collegeId}</span>
              </>
            )}
          </div>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">
            Welcome, {currentUser.name}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => void loadPortal()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:border-blue-300 hover:text-blue-700"
          >
            <RefreshCw className="h-3.5 w-3.5 text-blue-600" aria-hidden="true" />
            Refresh
          </button>
          <button
            type="button"
            onClick={onNavigateReportLost}
            className="btn-primary-cobalt inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold text-white"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Report Lost
          </button>
          <button
            type="button"
            onClick={onNavigateReportFound}
            className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-700 hover:bg-emerald-100"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Report Found
          </button>
          <button
            type="button"
            onClick={onSignOut}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 hover:text-slate-900"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            Sign Out
          </button>
        </div>
      </div>

      {overview && (
        <div className="surface-card mt-6 grid grid-cols-2 divide-y divide-slate-200 rounded-2xl sm:grid-cols-4 sm:divide-x sm:divide-y-0">
          <div className="p-4 sm:p-5">
            <p className="text-xs font-medium text-slate-500">My Lost Reports</p>
            <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-slate-900">
              {overview.lostReports.length}
            </p>
          </div>
          <div className="p-4 sm:p-5">
            <p className="text-xs font-medium text-slate-500">Found Submissions</p>
            <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-indigo-700">
              {overview.foundSubmissions.length}
            </p>
          </div>
          <div className="p-4 sm:p-5">
            <p className="text-xs font-medium text-slate-500">Ownership Claims</p>
            <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-emerald-700">
              {overview.claims.length}
            </p>
          </div>
          <div className="p-4 sm:p-5">
            <p className="text-xs font-medium text-slate-500">Unread Notifications</p>
            <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-blue-700">
              {unreadCount}
            </p>
          </div>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-800"
        >
          {error}
        </div>
      )}

      <div className="mt-6 flex w-fit flex-wrap items-center gap-1 rounded-xl border border-slate-200 bg-white p-1 shadow-2xs">
        <button
          type="button"
          onClick={() => setActiveTab('lost')}
          className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors ${
            activeTab === 'lost'
              ? 'bg-blue-50 text-blue-700'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          My Lost Reports ({overview?.lostReports.length ?? 0})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('found')}
          className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors ${
            activeTab === 'found'
              ? 'bg-blue-50 text-blue-700'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Found Submissions ({overview?.foundSubmissions.length ?? 0})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('claims')}
          className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors ${
            activeTab === 'claims'
              ? 'bg-blue-50 text-blue-700'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          My Claims ({overview?.claims.length ?? 0})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('alerts')}
          className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors ${
            activeTab === 'alerts'
              ? 'bg-blue-50 text-blue-700'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Notifications &amp; Matches ({unreadCount})
        </button>
      </div>

      {loading && !overview ? (
        <div className="mt-10 flex items-center justify-center gap-2 text-sm text-slate-600">
          <Loader2 className="h-4 w-4 animate-spin text-blue-600" aria-hidden="true" />
          Loading your campus activity...
        </div>
      ) : (
        overview && (
          <div className="mt-6 space-y-4">
            {activeTab === 'lost' &&
              (overview.lostReports.length === 0 ? (
                <div className="surface-card rounded-2xl p-8 text-center text-sm text-slate-500">
                  You have not submitted any lost-item reports yet.
                </div>
              ) : (
                overview.lostReports.map((report) => (
                  <article key={report.id} className="surface-card rounded-2xl p-5">
                    <div className="flex flex-wrap items-start justify-between gap-4">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                          <span className="font-mono font-semibold text-blue-700">{report.id}</span>
                          <span aria-hidden="true">·</span>
                          <span>{report.category}</span>
                          <span aria-hidden="true">·</span>
                          <span>{report.location}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">Lost {report.lostDate}</span>
                        </div>
                        <h3 className="text-base font-bold text-slate-900">{report.name}</h3>
                        <p className="text-sm text-slate-600">{report.description}</p>
                        <div className="flex flex-wrap items-center gap-3 pt-1 text-xs text-slate-500">
                          <span>Color: {report.color}</span>
                          {report.brand && <span>Brand: {report.brand}</span>}
                          {report.model && <span>Model: {report.model}</span>}
                          {report.approxSize && <span>Size: {report.approxSize}</span>}
                          {report.uniqueMarks && <span>Marks: {report.uniqueMarks}</span>}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2.5">
                        <span
                          className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold capitalize ${
                            report.status === 'resolved'
                              ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                              : 'border-amber-200 bg-amber-50 text-amber-700'
                          }`}
                        >
                          {report.status}
                        </span>
                        {report.status === 'active' && (
                          <>
                            <button
                              type="button"
                              onClick={() => openEditModal(report)}
                              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-blue-300"
                            >
                              <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                              Edit
                            </button>
                            <button
                              type="button"
                              disabled={busyId === report.id}
                              onClick={() => void handleCloseReport(report.id)}
                              className="inline-flex items-center gap-1 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 disabled:opacity-50"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                              Close Report
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  </article>
                ))
              ))}

            {activeTab === 'found' &&
              (overview.foundSubmissions.length === 0 ? (
                <div className="surface-card rounded-2xl p-8 text-center text-sm text-slate-500">
                  You have not submitted any found items yet.
                </div>
              ) : (
                overview.foundSubmissions.map((item) => (
                  <article key={item.id} className="surface-card rounded-2xl p-5">
                    <div className="grid gap-4 sm:grid-cols-[120px_1fr]">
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
                            <span className="font-mono tabular-nums">{item.foundDate}</span>
                          </div>
                          <span
                            className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold capitalize ${
                              item.approvalStatus === 'approved'
                                ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                                : item.approvalStatus === 'rejected'
                                  ? 'border-rose-200 bg-rose-50 text-rose-700'
                                  : 'border-amber-200 bg-amber-50 text-amber-700'
                            }`}
                          >
                            {item.approvalStatus === 'pending'
                              ? 'Pending Admin Approval'
                              : item.approvalStatus === 'approved'
                                ? 'Approved & Published'
                                : 'Rejected'}
                          </span>
                        </div>
                        <h3 className="mt-1 text-base font-bold text-slate-900">{item.name}</h3>
                        <p className="mt-1 text-sm text-slate-600">{item.description}</p>
                        <p className="mt-2 text-xs text-slate-500">
                          Contact Privacy:{' '}
                          <span className="font-medium text-slate-800">
                            {item.shareContactPublicly ? 'Shared publicly' : 'Admin-only private'}
                          </span>
                        </p>
                        {item.rejectionReason && (
                          <p className="mt-1.5 text-xs font-medium text-rose-700">
                            Rejection reason: {item.rejectionReason}
                          </p>
                        )}
                      </div>
                    </div>
                  </article>
                ))
              ))}

            {activeTab === 'claims' &&
              (overview.claims.length === 0 ? (
                <div className="surface-card rounded-2xl p-8 text-center text-sm text-slate-500">
                  No ownership claims submitted under {currentUser.email}.
                </div>
              ) : (
                overview.claims.map((claim) => (
                  <article key={claim.id} className="surface-card rounded-2xl p-5">
                    <div className="flex flex-wrap items-start justify-between gap-4">
                      <div>
                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                          <span className="font-mono font-semibold text-blue-700">{claim.id}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono">{claim.foundItemId}</span>
                          <span aria-hidden="true">·</span>
                          <span>{claim.foundItemLocation}</span>
                        </div>
                        <h3 className="mt-1 text-base font-bold text-slate-900">
                          {claim.foundItemName}
                        </h3>
                        {claim.adminNotes && (
                          <p className="mt-1 text-xs text-slate-600">Admin Note: {claim.adminNotes}</p>
                        )}
                      </div>

                      <div className="text-right">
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
                        {claim.status === 'approved' && claim.pickupCode && (
                          <div className="mt-2 inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 font-mono text-xs font-semibold text-emerald-800">
                            <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                            Pickup PIN: {claim.pickupCode}
                          </div>
                        )}
                      </div>
                    </div>
                  </article>
                ))
              ))}

            {activeTab === 'alerts' && (
              <div className="space-y-4">
                {overview.watchlistAlerts.length > 0 && (
                  <div className="space-y-3">
                    <h2 className="text-sm font-semibold text-slate-800">
                      AI Watchlist Matches ({overview.watchlistAlerts.length})
                    </h2>
                    {overview.watchlistAlerts.map((alert) => (
                      <article key={alert.id} className="surface-card rounded-2xl p-4">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <span className="font-mono font-semibold text-blue-700">
                            {alert.lostReportId} → {alert.foundItemId}
                          </span>
                          <span className="font-mono font-semibold text-emerald-700">
                            {alert.matchScore}/100 Match
                          </span>
                        </div>
                        <p className="mt-1 text-sm font-bold text-slate-900">
                          {alert.foundItemName} · {alert.foundItemLocation}
                        </p>
                        <p className="mt-1 text-xs text-slate-600">{alert.explanation}</p>
                      </article>
                    ))}
                  </div>
                )}

                {overview.notifications.length === 0 ? (
                  <div className="surface-card rounded-2xl p-8 text-center text-sm text-slate-500">
                    No notifications yet.
                  </div>
                ) : (
                  overview.notifications.map((n) => (
                    <article
                      key={n.id}
                      className={`rounded-2xl border p-4 ${
                        n.isRead
                          ? 'border-slate-200 bg-white'
                          : 'border-blue-200 bg-blue-50/75'
                      }`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="flex items-start gap-3">
                          <BellRing
                            className={`mt-0.5 h-4 w-4 shrink-0 ${
                              n.isRead ? 'text-slate-400' : 'text-blue-600'
                            }`}
                            aria-hidden="true"
                          />
                          <div>
                            <div className="flex flex-wrap items-center gap-2 text-xs">
                              <span className="font-semibold text-slate-900">{n.title}</span>
                              <span aria-hidden="true" className="text-slate-300">
                                ·
                              </span>
                              <span className="inline-flex items-center gap-1 text-slate-500">
                                <Mail className="h-3 w-3" aria-hidden="true" />
                                {n.emailStatus === 'sent' ? 'Email Sent' : 'In-App Alert'}
                              </span>
                            </div>
                            <p className="mt-1 text-xs text-slate-600">{n.message}</p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          {n.foundItem && (
                            <>
                              <button
                                type="button"
                                onClick={() => onViewItemDetails(n.foundItem!)}
                                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:border-blue-300"
                              >
                                View
                              </button>
                              <button
                                type="button"
                                onClick={() => onClaimItem(n.foundItem!)}
                                className="btn-primary-cobalt rounded-lg px-2.5 py-1 text-xs font-semibold text-white"
                              >
                                Claim
                              </button>
                            </>
                          )}
                          {!n.isRead && (
                            <button
                              type="button"
                              onClick={() => void handleMarkRead(n.id)}
                              className="rounded-lg px-2 py-1 text-xs font-medium text-slate-500 hover:text-slate-900"
                            >
                              Mark Read
                            </button>
                          )}
                        </div>
                      </div>
                    </article>
                  ))
                )}
              </div>
            )}
          </div>
        )
      )}

      {/* Edit Lost Report Modal */}
      {editingReport && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-lost-title"
        >
          <div className="surface-card max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <div className="flex items-center gap-2">
                <PackageCheck className="h-4 w-4 text-blue-600" aria-hidden="true" />
                <h2 id="edit-lost-title" className="text-base font-bold text-slate-900">
                  Edit Lost Report ({editingReport.id})
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setEditingReport(null)}
                aria-label="Close edit dialog"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-900"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="space-y-4 p-6">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Item Name</label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Colour</label>
                  <input
                    type="text"
                    required
                    value={editColor}
                    onChange={(e) => setEditColor(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Category</label>
                  <select
                    value={editCategory}
                    onChange={(e) => setEditCategory(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                  >
                    {ITEM_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Last Seen Location
                  </label>
                  <select
                    value={editLocation}
                    onChange={(e) => setEditLocation(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                  >
                    {CAMPUS_LOCATIONS.map((loc) => (
                      <option key={loc} value={loc}>
                        {loc}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Lost Date</label>
                  <input
                    type="date"
                    required
                    value={editLostDate}
                    onChange={(e) => setEditLostDate(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Brand</label>
                  <input
                    type="text"
                    value={editBrand}
                    onChange={(e) => setEditBrand(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Model</label>
                  <input
                    type="text"
                    value={editModel}
                    onChange={(e) => setEditModel(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Approx. Size</label>
                  <input
                    type="text"
                    value={editApproxSize}
                    onChange={(e) => setEditApproxSize(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Unique Identifying Marks
                  </label>
                  <input
                    type="text"
                    value={editUniqueMarks}
                    onChange={(e) => setEditUniqueMarks(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Contact Info</label>
                  <input
                    type="text"
                    value={editContactInfo}
                    onChange={(e) => setEditContactInfo(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Detailed Description
                </label>
                <textarea
                  rows={3}
                  required
                  minLength={10}
                  value={editDescription}
                  onChange={(e) => setEditDescription(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                />
              </div>

              <div className="flex justify-end gap-3 border-t border-slate-200 pt-4">
                <button
                  type="button"
                  onClick={() => setEditingReport(null)}
                  className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:border-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busyId === editingReport.id}
                  className="btn-primary-cobalt rounded-xl px-4 py-2 text-xs font-semibold text-white disabled:opacity-60"
                >
                  {busyId === editingReport.id ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
