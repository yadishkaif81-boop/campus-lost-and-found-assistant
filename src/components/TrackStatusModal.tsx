import { useState, type FormEvent } from 'react';
import {
  BellRing,
  CheckCircle2,
  Clock,
  Loader2,
  Mail,
  RefreshCw,
  Search,
  ShieldCheck,
  X,
  XCircle,
} from 'lucide-react';
import type {
  PublicFoundItem,
  SemanticMatchResponse,
  TrackLookupResponse,
  UserNotification,
} from '../types/campus';
import { ItemVisual } from './ItemVisual';

interface TrackStatusModalProps {
  open: boolean;
  initialReferenceId?: string;
  initialEmail?: string;
  onClose: () => void;
  onViewItemDetails: (item: PublicFoundItem) => void;
  onClaimItem: (item: PublicFoundItem) => void;
  onRescanResults: (results: SemanticMatchResponse, reportId: string) => void;
  onNotificationRead?: (notificationId: string) => void;
}

export function TrackStatusModal({
  open,
  initialReferenceId = '',
  initialEmail = '',
  onClose,
  onViewItemDetails,
  onClaimItem,
  onRescanResults,
  onNotificationRead,
}: TrackStatusModalProps) {
  const [referenceId, setReferenceId] = useState(initialReferenceId);
  const [email, setEmail] = useState(initialEmail);
  const [loading, setLoading] = useState(false);
  const [rescanLoading, setRescanLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<TrackLookupResponse | null>(null);

  if (!open) return null;

  async function runLookup(ref: string, mail: string) {
    setError(null);
    setLoading(true);
    setResult(null);
    try {
      const res = await fetch('/api/track', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ referenceId: ref, email: mail }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Unable to find matching record.');
      }
      setResult(data as TrackLookupResponse);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Lookup failed.');
    } finally {
      setLoading(false);
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    void runLookup(referenceId, email);
  }

  async function handleRescan() {
    if (!result || result.kind !== 'lost_report') return;
    setRescanLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/track/rescan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ referenceId: result.report.id, email }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Unable to re-scan campus inventory.');
      }
      onRescanResults(data as SemanticMatchResponse, result.report.id);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Re-scan failed.');
    } finally {
      setRescanLoading(false);
    }
  }

  async function handleMarkRead(notificationId: string) {
    if (!email.trim()) return;
    try {
      const res = await fetch('/api/notifications/mark-read', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ notificationId, email: email.trim() }),
      });
      if (res.ok) {
        setResult((prev) =>
          prev
            ? {
                ...prev,
                notifications: prev.notifications.map((n) =>
                  n.id === notificationId ? { ...n, isRead: true } : n
                ),
              }
            : null
        );
        onNotificationRead?.(notificationId);
      }
    } catch {
      // Ignore network hiccup
    }
  }

  function renderNotificationsBlock(notifications: UserNotification[]) {
    if (notifications.length === 0) return null;

    return (
      <div>
        <h4 className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
          <BellRing className="h-3.5 w-3.5 text-blue-600" aria-hidden="true" />
          Email &amp; Live Notifications ({notifications.length})
        </h4>
        <div className="mt-2.5 space-y-2.5">
          {notifications.map((n) => {
            const emailStatusLabel =
              n.emailStatus === 'sent'
                ? 'Email Dispatched'
                : n.emailStatus === 'failed'
                  ? 'Email Failed · Saved In-App'
                  : 'In-App Alert Active';
            const emailStatusColor =
              n.emailStatus === 'sent'
                ? 'text-emerald-700'
                : n.emailStatus === 'failed'
                  ? 'text-amber-700'
                  : 'text-blue-700';

            return (
              <div
                key={n.id}
                className={`rounded-xl border p-3.5 ${
                  n.isRead
                    ? 'border-slate-200 bg-slate-50'
                    : 'border-blue-200 bg-blue-50/75'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-slate-900">{n.title}</span>
                  <span className={`inline-flex items-center gap-1 font-semibold ${emailStatusColor}`}>
                    <Mail className="h-3 w-3" aria-hidden="true" />
                    {emailStatusLabel}
                  </span>
                </div>
                <p className="mt-1 text-xs leading-relaxed text-slate-700">{n.message}</p>
                {n.emailDetail && (
                  <p className="mt-1 text-[11px] text-slate-500">{n.emailDetail}</p>
                )}
                <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-mono text-[11px] tabular-nums text-slate-500">
                    {n.createdAt.slice(0, 16).replace('T', ' ')}
                  </span>
                  <div className="flex items-center gap-2">
                    {n.foundItem && (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onClaimItem(n.foundItem!);
                        }}
                        className="btn-primary-cobalt rounded-lg px-2.5 py-1 text-xs font-semibold text-white"
                      >
                        Claim Item
                      </button>
                    )}
                    {!n.isRead && (
                      <button
                        type="button"
                        onClick={() => handleMarkRead(n.id)}
                        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:border-blue-300"
                      >
                        Mark Read
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="track-modal-title"
    >
      <div className="surface-card max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div>
            <h2 id="track-modal-title" className="text-lg font-bold text-slate-900">
              Track Missing Report or Claim Status
            </h2>
            <p className="mt-0.5 text-xs text-slate-600">
              Check proactive watchlist matches if your item wasn&apos;t found earlier, or retrieve
              your approved pickup handshake code.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close status tracker"
            className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-900"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-6">
          <form onSubmit={handleSubmit} className="grid gap-4 sm:grid-cols-[1fr_1fr_auto]">
            <div>
              <label htmlFor="track-ref" className="block text-xs font-semibold text-slate-700">
                Reference ID
              </label>
              <input
                id="track-ref"
                type="text"
                required
                placeholder="LR-2001 or CL-3002"
                value={referenceId}
                onChange={(e) => setReferenceId(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-500/15"
              />
            </div>

            <div>
              <label htmlFor="track-email" className="block text-xs font-semibold text-slate-700">
                Matching Email
              </label>
              <input
                id="track-email"
                type="email"
                required
                placeholder="you@campus.edu"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-500/15"
              />
            </div>

            <div className="flex items-end">
              <button
                type="submit"
                disabled={loading}
                className="btn-primary-cobalt inline-flex w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-xl px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
              >
                {loading ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Search className="h-4 w-4" aria-hidden="true" />
                )}
                Check Status
              </button>
            </div>
          </form>

          <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <span className="font-medium">Demo lookup:</span>
            <button
              type="button"
              onClick={() => {
                setReferenceId('LR-2001');
                setEmail('m.lin@campus.edu');
                void runLookup('LR-2001', 'm.lin@campus.edu');
              }}
              className="rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 font-mono font-semibold text-blue-700 hover:bg-blue-100"
            >
              LR-2001 (Watchlist)
            </button>
            <button
              type="button"
              onClick={() => {
                setReferenceId('CL-3002');
                setEmail('e.vance@campus.edu');
                void runLookup('CL-3002', 'e.vance@campus.edu');
              }}
              className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 font-mono font-semibold text-emerald-700 hover:bg-emerald-100"
            >
              CL-3002 (Approved Pickup PIN)
            </button>
          </div>

          {error && (
            <div
              role="alert"
              className="mt-5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-800"
            >
              {error}
            </div>
          )}

          {result && result.kind === 'lost_report' && (
            <div className="mt-6 space-y-5 border-t border-slate-200 pt-5">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span className="font-mono font-semibold text-blue-700">
                      {result.report.id}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{result.report.category}</span>
                    <span aria-hidden="true">·</span>
                    <span>{result.report.location}</span>
                  </div>
                  <h3 className="mt-1 text-base font-bold text-slate-900">
                    {result.report.name}
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Status:{' '}
                    <span
                      className={
                        result.report.status === 'active'
                          ? 'font-semibold text-amber-700'
                          : 'font-semibold text-emerald-700'
                      }
                    >
                      {result.report.status === 'active'
                        ? 'Active Watchlist Monitoring'
                        : 'Resolved'}
                    </span>
                  </p>
                </div>

                <button
                  type="button"
                  disabled={rescanLoading}
                  onClick={handleRescan}
                  className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:border-blue-300 hover:bg-blue-50 hover:text-blue-800 disabled:opacity-50"
                >
                  {rescanLoading ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <RefreshCw className="h-3.5 w-3.5 text-blue-600" aria-hidden="true" />
                  )}
                  Re-Scan Live Inventory
                </button>
              </div>

              {renderNotificationsBlock(result.notifications)}

              <div>
                <h4 className="text-xs font-semibold text-slate-700">
                  Proactive Watchlist Alerts ({result.watchlistMatches.length})
                </h4>
                {result.watchlistMatches.length === 0 ? (
                  <div className="surface-recessed mt-2 rounded-xl p-4 text-xs text-slate-600">
                    No newly turned-in items have crossed the watchlist threshold yet. Your report
                    remains active, and any new found item logged on campus is automatically checked
                    against it.
                  </div>
                ) : (
                  <div className="mt-3 space-y-3">
                    {result.watchlistMatches.map((m) => (
                      <div key={m.alertId} className="surface-recessed rounded-xl p-4">
                        <div className="grid gap-4 sm:grid-cols-[120px_1fr]">
                          <ItemVisual
                            imageUrl={m.item.imageUrl}
                            alt={m.item.name}
                            category={m.item.category}
                            className="aspect-[4/3] w-full rounded-lg border border-slate-200"
                          />
                          <div>
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="font-mono text-xs text-slate-500">
                                {m.item.id} · {m.item.location}
                              </span>
                              <span className="font-mono text-xs font-semibold tabular-nums text-blue-700">
                                {m.matchScore}/100 Match
                              </span>
                            </div>
                            <h5 className="mt-1 text-sm font-bold text-slate-900">
                              {m.item.name}
                            </h5>
                            <p className="mt-1 text-xs leading-relaxed text-slate-600">
                              {m.explanation}
                            </p>
                            <div className="mt-3 flex gap-2">
                              <button
                                type="button"
                                onClick={() => {
                                  onClose();
                                  onViewItemDetails(m.item);
                                }}
                                className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-blue-300"
                              >
                                View Item
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  onClose();
                                  onClaimItem(m.item);
                                }}
                                className="btn-primary-cobalt rounded-lg px-3 py-1.5 text-xs font-semibold text-white"
                              >
                                Claim Item
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {result && result.kind === 'claim' && (
            <div className="mt-6 space-y-4 border-t border-slate-200 pt-5">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2 text-xs text-slate-500">
                    <span className="font-mono font-semibold text-blue-700">
                      {result.claim.id}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono">{result.claim.foundItemId}</span>
                    <span aria-hidden="true">·</span>
                    <span>{result.claim.foundItemLocation}</span>
                  </div>
                  <h3 className="mt-1 text-base font-bold text-slate-900">
                    {result.claim.foundItemName}
                  </h3>
                </div>

                <div className="inline-flex items-center gap-1.5 text-xs font-semibold">
                  {result.claim.status === 'approved' ? (
                    <>
                      <CheckCircle2 className="h-4 w-4 text-emerald-600" aria-hidden="true" />
                      <span className="text-emerald-700">Approved for Pickup</span>
                    </>
                  ) : result.claim.status === 'rejected' ? (
                    <>
                      <XCircle className="h-4 w-4 text-rose-600" aria-hidden="true" />
                      <span className="text-rose-700">Rejected</span>
                    </>
                  ) : (
                    <>
                      <Clock className="h-4 w-4 text-amber-600" aria-hidden="true" />
                      <span className="text-amber-700">Pending Anti-Scam Review</span>
                    </>
                  )}
                </div>
              </div>

              {result.claim.status === 'approved' && result.claim.pickupCode && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4">
                  <div className="flex items-start gap-3">
                    <ShieldCheck
                      className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600"
                      aria-hidden="true"
                    />
                    <div>
                      <p className="text-xs font-semibold text-emerald-900">
                        In-Person Pickup Handshake Code
                      </p>
                      <p className="mt-1 font-mono text-2xl font-bold tracking-wider text-emerald-950">
                        {result.claim.pickupCode}
                      </p>
                      <p className="mt-1.5 text-xs text-emerald-800">
                        Present this code along with your official Student or Staff Photo ID at{' '}
                        <strong>{result.claim.foundItemLocation}</strong> Lost &amp; Found Desk to
                        complete handover.
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {result.claim.status === 'pending' && (
                <div className="surface-recessed rounded-xl p-4 text-xs text-slate-700">
                  Your private ownership proof is undergoing anti-scam verification by campus
                  administrators. Check back here with your reference ID to view approval and your
                  pickup handshake code.
                </div>
              )}

              {result.claim.adminNotes && (
                <p className="text-xs text-slate-600">
                  Administrator Note: {result.claim.adminNotes}
                </p>
              )}

              {renderNotificationsBlock(result.notifications)}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
