import { useEffect, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  ArrowUpDown,
  BellRing,
  Calendar,
  CheckCircle2,
  Info,
  Loader2,
  Mail,
  MapPin,
  Sparkles,
} from 'lucide-react';
import {
  CAMPUS_LOCATIONS,
  ITEM_CATEGORIES,
  type DashboardStats,
  type PublicFoundItem,
  type SemanticMatch,
  type SemanticMatchResponse,
} from '../types/campus';
import { ItemVisual } from './ItemVisual';

interface MatchResultsSectionProps {
  results: SemanticMatchResponse | null;
  loading: boolean;
  error: string | null;
  searchQuery?: string;
  sortMode: 'relevance' | 'newest';
  onChangeSortMode: (mode: 'relevance' | 'newest') => void;
  onViewDetails: (item: PublicFoundItem) => void;
  onClaimItem: (item: PublicFoundItem) => void;
  onClearResults: () => void;
  onWatchlistCreated?: (
    reportId: string,
    email: string,
    smtpConfigured: boolean,
    stats: DashboardStats
  ) => void;
}

function getConfidenceLabel(confidence: SemanticMatch['confidence']) {
  switch (confidence) {
    case 'high':
      return {
        text: 'High Estimated Relevance',
        badgeClass: 'border-emerald-200 bg-emerald-50 text-emerald-700',
        barClass: 'bg-emerald-600',
        scoreClass: 'text-emerald-700',
      };
    case 'medium':
      return {
        text: 'Moderate Estimated Relevance',
        badgeClass: 'border-blue-200 bg-blue-50 text-blue-700',
        barClass: 'bg-blue-600',
        scoreClass: 'text-blue-700',
      };
    default:
      return {
        text: 'Low Estimated Relevance',
        badgeClass: 'border-slate-200 bg-slate-100 text-slate-600',
        barClass: 'bg-slate-400',
        scoreClass: 'text-slate-600',
      };
  }
}

export function MatchResultsSection({
  results,
  loading,
  error,
  searchQuery = '',
  sortMode,
  onChangeSortMode,
  onViewDetails,
  onClaimItem,
  onClearResults,
  onWatchlistCreated,
}: MatchResultsSectionProps) {
  const [alertOpen, setAlertOpen] = useState(false);
  const [itemName, setItemName] = useState('');
  const [itemDescription, setItemDescription] = useState('');
  const [itemCategory, setItemCategory] = useState<string>(ITEM_CATEGORIES[0]);
  const [itemLocation, setItemLocation] = useState<string>(CAMPUS_LOCATIONS[0]);
  const [itemColor, setItemColor] = useState('');
  const [reporterName, setReporterName] = useState('');
  const [alertEmail, setAlertEmail] = useState('');
  const [alertSubmitting, setAlertSubmitting] = useState(false);
  const [alertError, setAlertError] = useState<string | null>(null);
  const [alertSaved, setAlertSaved] = useState<{
    reportId: string;
    email: string;
    smtpConfigured: boolean;
  } | null>(null);

  useEffect(() => {
    setAlertSaved(null);
    setAlertError(null);
    if (results && results.matches.length === 0) {
      setAlertOpen(true);
    } else {
      setAlertOpen(false);
    }
    const clean = searchQuery.trim();
    if (clean) {
      setItemDescription(clean);
      if (!itemName) {
        setItemName(clean.length > 48 ? `${clean.slice(0, 45).trim()}...` : clean);
      }
    }
  }, [results, searchQuery]);

  if (!loading && !error && !results) {
    return null;
  }

  const sortedMatches = results
    ? [...results.matches].sort((a, b) => {
        if (sortMode === 'newest') {
          const dateA = a.item?.foundDate || '';
          const dateB = b.item?.foundDate || '';
          return dateB.localeCompare(dateA);
        }
        return b.matchScore - a.matchScore;
      })
    : [];

  async function handleWatchlistAlertSubmit(e: FormEvent) {
    e.preventDefault();
    setAlertError(null);
    setAlertSubmitting(true);

    if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'default') {
      try {
        void Notification.requestPermission();
      } catch {
        // Ignore browser notification permission blocks inside embedded frames
      }
    }

    try {
      const today = new Date().toISOString().slice(0, 10);
      const res = await fetch('/api/watchlist-alerts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: itemName.trim(),
          description: itemDescription.trim(),
          category: itemCategory,
          location: itemLocation,
          lostDate: today,
          color: itemColor.trim() || 'Unspecified',
          reporterName: reporterName.trim() || null,
          email: alertEmail.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not register availability notification.');
      }

      setAlertSaved({
        reportId: data.reportId,
        email: data.email,
        smtpConfigured: Boolean(data.smtpConfigured),
      });
      onWatchlistCreated?.(data.reportId, data.email, Boolean(data.smtpConfigured), data.stats);
    } catch (err) {
      setAlertError(err instanceof Error ? err.message : 'Unable to save alert.');
    } finally {
      setAlertSubmitting(false);
    }
  }

  function renderNotifyMePanel() {
    if (alertSaved) {
      return (
        <div className="mt-6 rounded-2xl border border-emerald-200 bg-emerald-50 p-5 text-left shadow-xs">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" aria-hidden="true" />
            <div className="flex-1">
              <div className="flex flex-wrap items-center gap-2 text-xs text-emerald-700">
                <span className="font-mono font-semibold text-emerald-800">
                  {alertSaved.reportId}
                </span>
                <span aria-hidden="true">·</span>
                <span>{alertSaved.email}</span>
              </div>
              <h3 className="mt-1 text-sm font-semibold text-emerald-950">
                Availability Alert Armed — You Will Be Notified Automatically
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-emerald-800">
                Your item details are saved on the Campus Watchlist. Whenever someone turns in a
                matching item later, FindIt AI will automatically match it, trigger a live in-app
                notification here, and{' '}
                {alertSaved.smtpConfigured
                  ? `dispatch an alert email to ${alertSaved.email}.`
                  : `queue an email notice for ${alertSaved.email} (add SMTP credentials in Settings > Secrets for external email delivery).`}
              </p>
            </div>
          </div>
        </div>
      );
    }

    if (!alertOpen) {
      return (
        <div className="surface-card mt-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl px-5 py-4">
          <div className="flex items-start gap-3">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-blue-200 bg-blue-50 text-blue-600">
              <BellRing className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <p className="text-sm font-semibold text-slate-900">
                Don&apos;t see your item yet?
              </p>
              <p className="text-xs text-slate-600">
                Save your item details and email to get an automatic email and live notification when
                it becomes available later.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setAlertOpen(true)}
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl border border-blue-200 bg-blue-50 px-4 py-2 text-xs font-semibold text-blue-700 transition-colors hover:border-blue-300 hover:bg-blue-100"
          >
            <Mail className="h-3.5 w-3.5" aria-hidden="true" />
            Notify Me When Available
          </button>
        </div>
      );
    }

    return (
      <div className="surface-card mt-6 rounded-2xl p-6 text-left">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-4">
          <div className="flex items-start gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-blue-200 bg-blue-50 text-blue-600">
              <BellRing className="h-4.5 w-4.5" aria-hidden="true" />
            </span>
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Item Not Available Yet? Notify Me When Found
              </h3>
              <p className="mt-0.5 text-xs text-slate-600">
                Add your item details and email below. As soon as a matching item is turned in on
                campus later, we send an email and surface a live notification here.
              </p>
            </div>
          </div>
          {sortedMatches.length > 0 && (
            <button
              type="button"
              onClick={() => setAlertOpen(false)}
              className="text-xs font-semibold text-slate-500 hover:text-slate-800"
            >
              Hide Form
            </button>
          )}
        </div>

        <form onSubmit={handleWatchlistAlertSubmit} className="mt-4 space-y-4">
          {alertError && (
            <div
              role="alert"
              className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800"
            >
              {alertError}
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label htmlFor="alert-item-name" className="block text-xs font-semibold text-slate-700">
                Item Name
              </label>
              <input
                id="alert-item-name"
                type="text"
                required
                minLength={2}
                placeholder="e.g., Black Laptop Bag"
                value={itemName}
                onChange={(e) => setItemName(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-500/15"
              />
            </div>

            <div>
              <label htmlFor="alert-item-color" className="block text-xs font-semibold text-slate-700">
                Color
              </label>
              <input
                id="alert-item-color"
                type="text"
                required
                placeholder="e.g., Matte Black"
                value={itemColor}
                onChange={(e) => setItemColor(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-500/15"
              />
            </div>

            <div>
              <label htmlFor="alert-email" className="block text-xs font-semibold text-slate-700">
                Notification Email
              </label>
              <input
                id="alert-email"
                type="email"
                required
                placeholder="you@campus.edu"
                value={alertEmail}
                onChange={(e) => setAlertEmail(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-500/15"
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label htmlFor="alert-category" className="block text-xs font-semibold text-slate-700">
                Category
              </label>
              <select
                id="alert-category"
                value={itemCategory}
                onChange={(e) => setItemCategory(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-500/15"
              >
                {ITEM_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="alert-location" className="block text-xs font-semibold text-slate-700">
                Last Seen Location
              </label>
              <select
                id="alert-location"
                value={itemLocation}
                onChange={(e) => setItemLocation(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-500/15"
              >
                {CAMPUS_LOCATIONS.map((loc) => (
                  <option key={loc} value={loc}>
                    {loc}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="alert-reporter" className="block text-xs font-semibold text-slate-700">
                Your Name <span className="font-normal text-slate-400">(Optional)</span>
              </label>
              <input
                id="alert-reporter"
                type="text"
                placeholder="Student or staff name"
                value={reporterName}
                onChange={(e) => setReporterName(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-500/15"
              />
            </div>
          </div>

          <div>
            <label htmlFor="alert-desc" className="block text-xs font-semibold text-slate-700">
              Item Details for Future AI Matching
            </label>
            <textarea
              id="alert-desc"
              required
              minLength={10}
              rows={2}
              value={itemDescription}
              onChange={(e) => setItemDescription(e.target.value)}
              placeholder="Brand, distinctive markings, keychain, stickers, or accessories..."
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-500/15"
            />
          </div>

          <div className="flex flex-wrap items-center justify-end gap-3">
            <button
              type="submit"
              disabled={alertSubmitting}
              className="btn-primary-cobalt inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl px-4 py-2.5 text-xs font-semibold text-white disabled:opacity-60"
            >
              {alertSubmitting ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <BellRing className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {alertSubmitting ? 'Saving Alert...' : 'Save Details & Notify Me'}
            </button>
          </div>
        </form>
      </div>
    );
  }

  return (
    <section aria-labelledby="ai-match-results-heading" className="py-8 sm:py-10">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-blue-700">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Gemini Semantic &amp; Visual Ranking</span>
            </div>
            <h2
              id="ai-match-results-heading"
              className="mt-1 text-2xl font-bold tracking-tight text-slate-900"
            >
              AI Semantic Match Results
            </h2>
            {results && <p className="mt-1 text-sm text-slate-600">{results.summary}</p>}
          </div>

          <div className="flex items-center gap-3">
            {results && results.matches.length > 1 && (
              <div className="flex items-center gap-1 rounded-xl border border-slate-200 bg-white p-1 shadow-2xs">
                <ArrowUpDown className="ml-2 h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                <button
                  type="button"
                  onClick={() => onChangeSortMode('relevance')}
                  className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                    sortMode === 'relevance'
                      ? 'bg-blue-50 text-blue-700'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Relevance
                </button>
                <button
                  type="button"
                  onClick={() => onChangeSortMode('newest')}
                  className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                    sortMode === 'newest'
                      ? 'bg-blue-50 text-blue-700'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Newest Found
                </button>
              </div>
            )}

            {!loading && (
              <button
                type="button"
                onClick={onClearResults}
                className="whitespace-nowrap rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition-colors hover:border-blue-300 hover:text-blue-800"
              >
                Clear Results
              </button>
            )}
          </div>
        </div>

        {loading && (
          <div className="mt-6 grid gap-5 md:grid-cols-2">
            {[1, 2].map((n) => (
              <div key={n} className="surface-card animate-pulse rounded-2xl p-5">
                <div className="flex gap-4">
                  <div className="h-28 w-36 shrink-0 rounded-xl bg-slate-200/75" />
                  <div className="flex-1 space-y-3">
                    <div className="h-4 w-1/3 rounded bg-slate-200/75" />
                    <div className="h-5 w-3/4 rounded bg-slate-200/75" />
                    <div className="h-3 w-full rounded bg-slate-200/75" />
                    <div className="h-3 w-2/3 rounded bg-slate-200/75" />
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="mt-6 flex items-start gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" aria-hidden="true" />
            <div>
              <p className="font-semibold">Unable to run AI semantic matching</p>
              <p className="mt-1 text-rose-700">{error}</p>
            </div>
          </div>
        )}

        {results && !loading && (
          <>
            <div className="mt-5 flex items-start gap-3 rounded-xl border border-blue-200 bg-blue-50/80 px-4 py-3 text-xs text-slate-700">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-blue-600" aria-hidden="true" />
              <p>
                <span className="font-semibold text-slate-900">Verification Notice:</span>{' '}
                {results.warning} Relevance scores (0–100) estimate semantic similarity, not
                probability of ownership. Administrators verify private ownership details before
                releasing any item.
              </p>
            </div>

            {sortedMatches.length === 0 ? (
              <div className="mt-6">
                <div className="surface-card rounded-2xl p-8 text-center">
                  <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl border border-blue-200 bg-blue-50 text-blue-600">
                    <BellRing className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <p className="mt-3 text-base font-semibold text-slate-900">
                    No matching item is available in the found inventory yet.
                  </p>
                  <p className="mt-1 text-sm text-slate-600">
                    Save your item details and email below so you receive an email and live
                    notification as soon as a match is turned in.
                  </p>
                </div>
                {renderNotifyMePanel()}
              </div>
            ) : (
              <>
                <div className="mt-6 space-y-5">
                  {sortedMatches.map((match) => {
                    const item = match.item;
                    if (!item) return null;
                    const confidenceMeta = getConfidenceLabel(match.confidence);

                    return (
                      <article
                        key={match.itemId}
                        className="surface-card-interactive group rounded-2xl p-5 sm:p-6"
                      >
                        <div className="grid gap-6 md:grid-cols-[240px_1fr]">
                          <ItemVisual
                            imageUrl={item.imageUrl}
                            alt={item.name}
                            category={item.category}
                            className="aspect-[4/3] w-full rounded-xl border border-slate-200"
                          />

                          <div className="flex flex-col justify-between">
                            <div>
                              <div className="flex flex-wrap items-start justify-between gap-4">
                                <div>
                                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                                    <span className="font-mono font-semibold text-blue-700">
                                      {item.id}
                                    </span>
                                    <span aria-hidden="true">·</span>
                                    <span>{item.category}</span>
                                    <span aria-hidden="true">·</span>
                                    <span>{item.color}</span>
                                  </div>
                                  <h3 className="mt-1 text-lg font-bold text-slate-900">
                                    {item.name}
                                  </h3>
                                </div>

                                <div className="min-w-[170px] rounded-xl border border-slate-200 bg-slate-50/80 px-3.5 py-2.5 text-right">
                                  <div className="flex items-baseline justify-end gap-1.5">
                                    <span
                                      className={`font-mono text-xl font-bold tabular-nums ${confidenceMeta.scoreClass}`}
                                    >
                                      {match.matchScore}
                                    </span>
                                    <span className="font-mono text-xs text-slate-400">/100</span>
                                  </div>
                                  <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                                    <div
                                      className={`h-full rounded-full ${confidenceMeta.barClass}`}
                                      style={{ width: `${Math.max(8, Math.min(100, match.matchScore))}%` }}
                                    />
                                  </div>
                                  <div
                                    className={`mt-1.5 inline-block rounded-full border px-2 py-0.5 text-[11px] font-semibold ${confidenceMeta.badgeClass}`}
                                  >
                                    {confidenceMeta.text}
                                  </div>
                                </div>
                              </div>

                              <div className="mt-2.5 flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-slate-600">
                                <span className="inline-flex items-center gap-1.5 font-medium">
                                  <MapPin className="h-3.5 w-3.5 text-blue-500" aria-hidden="true" />
                                  {item.location}
                                </span>
                                <span className="inline-flex items-center gap-1.5 font-mono tabular-nums text-slate-500">
                                  <Calendar className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                                  Found {item.foundDate}
                                </span>
                              </div>

                              <p className="mt-3 text-sm leading-relaxed text-slate-700">
                                {match.explanation}
                              </p>

                              <div className="mt-4 grid gap-3.5 sm:grid-cols-2">
                                <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3.5">
                                  <h4 className="text-xs font-semibold text-emerald-900">
                                    Matching Clues
                                  </h4>
                                  {match.matchingClues.length > 0 ? (
                                    <ul className="mt-2 space-y-1.5 text-xs text-emerald-900">
                                      {match.matchingClues.map((clue, idx) => (
                                        <li key={idx} className="flex items-start gap-1.5">
                                          <CheckCircle2
                                            className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600"
                                            aria-hidden="true"
                                          />
                                          <span>{clue}</span>
                                        </li>
                                      ))}
                                    </ul>
                                  ) : (
                                    <p className="mt-1.5 text-xs text-emerald-700/80">
                                      No specific clues listed.
                                    </p>
                                  )}
                                </div>

                                <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-3.5">
                                  <h4 className="text-xs font-semibold text-amber-900">
                                    Differences &amp; Uncertainties
                                  </h4>
                                  {match.differences.length > 0 ? (
                                    <ul className="mt-2 space-y-1.5 text-xs text-amber-900">
                                      {match.differences.map((diff, idx) => (
                                        <li key={idx} className="flex items-start gap-1.5">
                                          <AlertTriangle
                                            className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600"
                                            aria-hidden="true"
                                          />
                                          <span>{diff}</span>
                                        </li>
                                      ))}
                                    </ul>
                                  ) : (
                                    <p className="mt-1.5 text-xs text-amber-800/80">
                                      No major discrepancies detected in description.
                                    </p>
                                  )}
                                </div>
                              </div>
                            </div>

                            <div className="mt-5 flex flex-wrap items-center justify-end gap-3 border-t border-slate-100 pt-4">
                              <button
                                type="button"
                                onClick={() => onViewDetails(item)}
                                className="whitespace-nowrap rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 transition-colors hover:border-blue-300 hover:bg-blue-50/60 hover:text-blue-800"
                              >
                                View Details
                              </button>
                              <button
                                type="button"
                                onClick={() => onClaimItem(item)}
                                disabled={item.status !== 'available'}
                                className={`whitespace-nowrap rounded-xl px-4 py-2 text-xs font-semibold ${
                                  item.status === 'available'
                                    ? 'btn-primary-cobalt text-white'
                                    : 'cursor-not-allowed border border-slate-200 bg-slate-100 text-slate-400'
                                }`}
                              >
                                {item.status === 'available'
                                  ? 'Claim Item'
                                  : 'Claim Pending / Closed'}
                              </button>
                            </div>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
                {renderNotifyMePanel()}
              </>
            )}
          </>
        )}
      </div>
    </section>
  );
}
