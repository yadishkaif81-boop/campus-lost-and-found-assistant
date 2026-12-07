import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  ArrowRight,
  BellRing,
  Calendar,
  Compass,
  FilePlus2,
  ImagePlus,
  Loader2,
  Mail,
  MapPin,
  Menu,
  PackagePlus,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Video,
  X,
} from 'lucide-react';
import { AccountModal } from './components/AccountModal';
import { AdminDashboard } from './components/AdminDashboard';
import { ClaimItemModal, ItemDetailsModal } from './components/ItemModals';
import { ItemVisual } from './components/ItemVisual';
import { LocalityCameraSection } from './components/LocalityCameraSection';
import { MatchResultsSection } from './components/MatchResultsSection';
import { MyPortalView } from './components/MyPortalView';
import {
  compressImageFileToDataUrl,
  ReportFoundForm,
  ReportLostForm,
} from './components/ReportItemForms';
import { TrackStatusModal } from './components/TrackStatusModal';
import {
  CAMPUS_LOCATIONS,
  ITEM_CATEGORIES,
  type AuthUser,
  type DashboardStats,
  type PublicFoundItem,
  type SemanticMatchResponse,
  type UserNotification,
} from './types/campus';

type ActiveView = 'dashboard' | 'my-portal' | 'report-lost' | 'report-found' | 'admin';
type WorkspaceTab = 'catalog' | 'cameras' | 'matches';

const QUICK_LOCALITY_FILTERS = [
  'Admin Block',
  'F Block',
  'Central Library',
  'Canteen',
  'Seminar Hall',
  'Pharmacy Department',
  'Law Department',
  'Management Block',
] as const;

const EXAMPLE_QUERIES = [
  'I lost my dark laptop bag near the college library. It has a laptop compartment and a small blue keychain.',
  'White wireless earphones inside an olive green protective cover with a silver clip, lost near Science Hall.',
  'Tortoiseshell prescription glasses in a dark brown leather case left in the auditorium.',
];

export default function App() {
  const [view, setView] = useState<ActiveView>('dashboard');
  const [workspaceTab, setWorkspaceTab] = useState<WorkspaceTab>('catalog');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [stats, setStats] = useState<DashboardStats>({
    totalFoundItems: 0,
    availableItems: 0,
    returnedItems: 0,
    activeLostReports: 0,
    pendingClaims: 0,
    watchlistAlerts: 0,
  });
  const [foundItems, setFoundItems] = useState<PublicFoundItem[]>([]);
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [catalogError, setCatalogError] = useState<string | null>(null);

  // AI Semantic Search state
  const [aiQuery, setAiQuery] = useState('');
  const [aiImageData, setAiImageData] = useState<string | null>(null);
  const [aiImageName, setAiImageName] = useState('');
  const [matchLoading, setMatchLoading] = useState(false);
  const [matchError, setMatchError] = useState<string | null>(null);
  const [matchResults, setMatchResults] = useState<SemanticMatchResponse | null>(null);
  const [matchSortMode, setMatchSortMode] = useState<'relevance' | 'newest'>('relevance');
  const [lastLostReportBanner, setLastLostReportBanner] = useState<{
    message: string;
    refId?: string;
    email?: string;
  } | null>(null);

  // Catalog Filters
  const [filterSearch, setFilterSearch] = useState('');
  const [filterCategory, setFilterCategory] = useState('All');
  const [filterLocation, setFilterLocation] = useState('All');
  const [filterDateRange, setFilterDateRange] = useState<'all' | 'today' | '7d' | '30d'>('all');
  const [filterSort, setFilterSort] = useState<'newest' | 'oldest'>('newest');

  // Modals & User Auth (strictly held in React memory)
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [userToken, setUserToken] = useState<string | null>(null);
  const [accountModalOpen, setAccountModalOpen] = useState(false);
  const [detailItem, setDetailItem] = useState<PublicFoundItem | null>(null);
  const [claimItem, setClaimItem] = useState<PublicFoundItem | null>(null);
  const [trackOpen, setTrackOpen] = useState(false);
  const [trackDefaults, setTrackDefaults] = useState<{ refId: string; email: string }>({
    refId: '',
    email: '',
  });
  const [watchedSession, setWatchedSession] = useState<{
    email: string;
    referenceIds: string[];
  } | null>(null);
  const [liveNotifications, setLiveNotifications] = useState<UserNotification[]>([]);

  const searchInputRef = useRef<HTMLInputElement>(null);
  const workspaceRef = useRef<HTMLDivElement>(null);
  const seenBrowserNoticeIdsRef = useRef<Set<string>>(new Set());

  const handleAuthenticated = useCallback(async (token: string, user: AuthUser) => {
    setUserToken(token);
    setAuthUser(user);
    try {
      const res = await fetch('/api/my/dashboard', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) return;
      const data = (await res.json()) as {
        lostReports?: Array<{ id: string }>;
        claims?: Array<{ id: string }>;
        notifications?: UserNotification[];
      };
      const refs = [
        ...(data.lostReports ?? []).map((r) => r.id),
        ...(data.claims ?? []).map((c) => c.id),
      ];
      if (refs.length > 0) {
        setWatchedSession({ email: user.email, referenceIds: refs });
      }
      if (Array.isArray(data.notifications)) {
        setLiveNotifications(data.notifications);
      }
    } catch {
      // Non-blocking sync
    }
  }, []);

  const handleSignOut = useCallback(() => {
    setUserToken(null);
    setAuthUser(null);
    setWatchedSession(null);
    setLiveNotifications([]);
  }, []);

  const registerWatchedReference = useCallback((email: string, referenceId: string) => {
    const cleanEmail = email.trim();
    const cleanRef = referenceId.trim();
    if (!cleanEmail || !cleanEmail.includes('@') || !cleanRef) return;
    setWatchedSession((prev) => {
      if (!prev || prev.email.toLowerCase() !== cleanEmail.toLowerCase()) {
        return { email: cleanEmail, referenceIds: [cleanRef] };
      }
      if (prev.referenceIds.includes(cleanRef)) return prev;
      return { email: prev.email, referenceIds: [...prev.referenceIds, cleanRef] };
    });
  }, []);

  const checkSessionNotifications = useCallback(
    async (sessionOverride?: { email: string; referenceIds: string[] } | null) => {
      const target = sessionOverride ?? watchedSession;
      if (!target || target.referenceIds.length === 0) return;
      try {
        const res = await fetch('/api/notifications/check', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email: target.email,
            referenceIds: target.referenceIds,
          }),
        });
        if (!res.ok) return;
        const data = (await res.json()) as { notifications: UserNotification[] };
        const items = data.notifications || [];
        setLiveNotifications(items);

        if (
          typeof window !== 'undefined' &&
          'Notification' in window &&
          Notification.permission === 'granted'
        ) {
          for (const n of items) {
            if (!n.isRead && !seenBrowserNoticeIdsRef.current.has(n.id)) {
              seenBrowserNoticeIdsRef.current.add(n.id);
              try {
                new Notification(n.title, { body: n.message });
              } catch {
                // Ignore Notification constructor errors in restricted frames
              }
            }
          }
        }
      } catch {
        // Ignore transient poll errors
      }
    },
    [watchedSession]
  );

  const dismissNotification = useCallback(
    async (notificationId: string) => {
      setLiveNotifications((prev) =>
        prev.map((n) => (n.id === notificationId ? { ...n, isRead: true } : n))
      );
      if (!watchedSession?.email) return;
      try {
        await fetch('/api/notifications/mark-read', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ notificationId, email: watchedSession.email }),
        });
      } catch {
        // Ignore network errors
      }
    },
    [watchedSession]
  );

  const loadStatsAndCatalog = useCallback(async () => {
    setCatalogLoading(true);
    setCatalogError(null);
    try {
      const [statsRes, itemsRes] = await Promise.all([
        fetch('/api/stats'),
        fetch('/api/found-items?status=all'),
      ]);
      if (!statsRes.ok || !itemsRes.ok) {
        throw new Error('Failed to load campus catalog.');
      }
      const statsData = (await statsRes.json()) as DashboardStats;
      const itemsData = (await itemsRes.json()) as { items: PublicFoundItem[] };
      setStats(statsData);
      setFoundItems(itemsData.items);
    } catch (err) {
      setCatalogError(err instanceof Error ? err.message : 'Unable to connect to server.');
    } finally {
      setCatalogLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadStatsAndCatalog();
  }, [loadStatsAndCatalog]);

  useEffect(() => {
    if (!watchedSession) return;
    void checkSessionNotifications(watchedSession);
    const interval = window.setInterval(() => {
      void checkSessionNotifications(watchedSession);
    }, 8000);
    return () => window.clearInterval(interval);
  }, [watchedSession, checkSessionNotifications]);

  async function runAiSearch(queryText: string, imageDataUrl?: string | null) {
    const trimmed = queryText.trim();
    if (trimmed.length < 3) {
      setMatchError('Please enter at least a few words describing the item you lost.');
      return;
    }

    setView('dashboard');
    setWorkspaceTab('matches');
    setLastLostReportBanner(null);
    setMatchLoading(true);
    setMatchError(null);
    setMatchSortMode('relevance');
    requestAnimationFrame(() => {
      workspaceRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });

    try {
      const res = await fetch('/api/match', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          queryText: trimmed,
          category: filterCategory !== 'All' ? filterCategory : undefined,
          location: filterLocation !== 'All' ? filterLocation : undefined,
          imageDataUrl: imageDataUrl ?? null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'AI semantic matching failed.');
      }
      setMatchResults(data as SemanticMatchResponse);
    } catch (err) {
      setMatchError(err instanceof Error ? err.message : 'Unable to run AI matching.');
      setMatchResults(null);
    } finally {
      setMatchLoading(false);
    }
  }

  function handleSearchSubmit(e: FormEvent) {
    e.preventDefault();
    void runAiSearch(aiQuery, aiImageData);
  }

  async function handleSearchImageUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setMatchError(null);
    try {
      const dataUrl = await compressImageFileToDataUrl(file);
      setAiImageData(dataUrl);
      setAiImageName(file.name);
    } catch (err) {
      setMatchError(err instanceof Error ? err.message : 'Could not load image.');
    }
  }

  const filteredItems = useMemo(() => {
    const now = new Date();
    const q = filterSearch.trim().toLowerCase();

    const list = foundItems.filter((item) => {
      if (filterCategory !== 'All' && item.category !== filterCategory) return false;
      if (filterLocation !== 'All' && item.location !== filterLocation) return false;
      if (filterDateRange !== 'all') {
        const itemDate = new Date(`${item.foundDate}T00:00:00`);
        const diffDays = (now.getTime() - itemDate.getTime()) / (1000 * 60 * 60 * 24);
        if (filterDateRange === 'today' && diffDays > 1.5) return false;
        if (filterDateRange === '7d' && diffDays > 7.5) return false;
        if (filterDateRange === '30d' && diffDays > 30.5) return false;
      }
      if (q) {
        const haystack =
          `${item.id} ${item.name} ${item.description} ${item.color} ${item.brandOrModel || ''} ${item.approxSize || ''} ${item.location} ${item.category}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });

    return list.sort((a, b) => {
      if (filterSort === 'oldest') {
        return a.foundDate.localeCompare(b.foundDate);
      }
      return b.foundDate.localeCompare(a.foundDate);
    });
  }, [foundItems, filterCategory, filterLocation, filterDateRange, filterSearch, filterSort]);

  const categoryCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of foundItems) {
      counts.set(item.category, (counts.get(item.category) ?? 0) + 1);
    }
    return counts;
  }, [foundItems]);

  function navigateTo(nextView: ActiveView, scrollTarget?: 'catalog' | 'cameras' | 'search') {
    setView(nextView);
    setMobileMenuOpen(false);
    if (nextView === 'dashboard' && (scrollTarget === 'catalog' || scrollTarget === 'cameras')) {
      setWorkspaceTab(scrollTarget);
      requestAnimationFrame(() => {
        workspaceRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    } else if (nextView === 'dashboard' && scrollTarget === 'search') {
      requestAnimationFrame(() => {
        searchInputRef.current?.focus();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }

  return (
    <div className="min-h-screen bg-transparent text-slate-900">
      {/* Top Bar: Clean 3-Zone SaaS Navigation */}
      <header className="sticky top-0 z-40 border-b border-slate-200/90 bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-8 px-4 py-3.5 sm:px-6">
          {/* Zone 1: Brand Emblem & Wordmark */}
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              navigateTo('dashboard');
            }}
            className="inline-flex shrink-0 items-center gap-2.5 whitespace-nowrap font-display text-lg font-bold tracking-tight text-slate-900"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-blue-900 to-blue-600 text-white shadow-sm">
              <Compass className="h-4.5 w-4.5" aria-hidden="true" />
            </span>
            <span>
              FindIt <span className="text-blue-600">AI</span>
            </span>
          </a>

          {/* Zone 2: 5 Concise Single-Line Navigation Links */}
          <nav
            aria-label="Primary navigation"
            className="hidden items-center gap-6 text-sm font-medium text-slate-600 md:flex"
          >
            <button
              type="button"
              onClick={() => navigateTo('dashboard', 'catalog')}
              className={`shrink-0 whitespace-nowrap py-1 transition-colors hover:text-blue-700 ${
                view === 'dashboard'
                  ? 'font-semibold text-blue-700 underline decoration-blue-600 decoration-2 underline-offset-8'
                  : ''
              }`}
            >
              Browse Items
            </button>
            <button
              type="button"
              onClick={() => navigateTo('my-portal')}
              className={`shrink-0 whitespace-nowrap py-1 transition-colors hover:text-blue-700 ${
                view === 'my-portal'
                  ? 'font-semibold text-blue-700 underline decoration-blue-600 decoration-2 underline-offset-8'
                  : ''
              }`}
            >
              My Portal
            </button>
            <button
              type="button"
              onClick={() => navigateTo('report-lost')}
              className={`shrink-0 whitespace-nowrap py-1 transition-colors hover:text-blue-700 ${
                view === 'report-lost'
                  ? 'font-semibold text-blue-700 underline decoration-blue-600 decoration-2 underline-offset-8'
                  : ''
              }`}
            >
              Report Lost
            </button>
            <button
              type="button"
              onClick={() => navigateTo('report-found')}
              className={`shrink-0 whitespace-nowrap py-1 transition-colors hover:text-blue-700 ${
                view === 'report-found'
                  ? 'font-semibold text-blue-700 underline decoration-blue-600 decoration-2 underline-offset-8'
                  : ''
              }`}
            >
              Report Found
            </button>
            <button
              type="button"
              onClick={() => navigateTo('admin')}
              className={`shrink-0 whitespace-nowrap py-1 transition-colors hover:text-blue-700 ${
                view === 'admin'
                  ? 'font-semibold text-blue-700 underline decoration-blue-600 decoration-2 underline-offset-8'
                  : ''
              }`}
            >
              Admin
            </button>
          </nav>

          {/* Zone 3: 1 Primary Account CTA + Mobile Toggle */}
          <div className="flex shrink-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setAccountModalOpen(true)}
              className="btn-primary-cobalt shrink-0 whitespace-nowrap rounded-lg px-4 py-2 text-xs font-semibold text-white"
            >
              {authUser ? `${authUser.name.split(' ')[0]} · Account` : 'Sign In / Register'}
            </button>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-label="Toggle navigation menu"
              aria-expanded={mobileMenuOpen}
              className="rounded-lg border border-slate-200 bg-white p-2 text-slate-700 transition-colors hover:bg-slate-50 md:hidden"
            >
              {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <nav
            aria-label="Mobile navigation"
            className="border-t border-slate-200 bg-white px-4 py-3 shadow-md md:hidden"
          >
            <div className="flex flex-col gap-1.5 text-sm font-medium text-slate-700">
              <button
                type="button"
                onClick={() => navigateTo('dashboard', 'catalog')}
                className="rounded-lg px-3 py-2 text-left transition-colors hover:bg-blue-50 hover:text-blue-700"
              >
                Browse Items
              </button>
              <button
                type="button"
                onClick={() => navigateTo('my-portal')}
                className="rounded-lg px-3 py-2 text-left transition-colors hover:bg-blue-50 hover:text-blue-700"
              >
                My Portal
              </button>
              <button
                type="button"
                onClick={() => navigateTo('report-lost')}
                className="rounded-lg px-3 py-2 text-left transition-colors hover:bg-blue-50 hover:text-blue-700"
              >
                Report Lost
              </button>
              <button
                type="button"
                onClick={() => navigateTo('report-found')}
                className="rounded-lg px-3 py-2 text-left transition-colors hover:bg-blue-50 hover:text-blue-700"
              >
                Report Found
              </button>
              <button
                type="button"
                onClick={() => navigateTo('admin')}
                className="rounded-lg px-3 py-2 text-left transition-colors hover:bg-blue-50 hover:text-blue-700"
              >
                Admin
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setAccountModalOpen(true);
                }}
                className="rounded-lg px-3 py-2 text-left font-semibold text-blue-700 transition-colors hover:bg-blue-50"
              >
                {authUser ? `${authUser.name} · Account` : 'Sign In / Register'}
              </button>
            </div>
          </nav>
        )}
      </header>

      <main id="top">
        {view === 'my-portal' && (
          <MyPortalView
            currentUser={authUser}
            userToken={userToken}
            onOpenAuthModal={() => setAccountModalOpen(true)}
            onSignOut={handleSignOut}
            onNavigateReportLost={() => navigateTo('report-lost')}
            onNavigateReportFound={() => navigateTo('report-found')}
            onViewItemDetails={(item) => setDetailItem(item)}
            onClaimItem={(item) => setClaimItem(item)}
            onStatsRefresh={() => {
              void loadStatsAndCatalog();
            }}
          />
        )}

        {view === 'report-lost' && (
          <ReportLostForm
            currentUser={authUser}
            userToken={userToken}
            onCancel={() => navigateTo('dashboard')}
            onSuccessWithMatches={(reportId, reporterEmail, matches, err, nextStats) => {
              setStats(nextStats);
              setMatchResults(matches);
              setMatchError(err);
              if (reporterEmail) {
                registerWatchedReference(reporterEmail, reportId);
              }
              setLastLostReportBanner({
                message: reporterEmail
                  ? `Lost report ${reportId} is active on the Campus Watchlist. You will receive an email and live notification to ${reporterEmail} when a matching item is approved.`
                  : `Lost report ${reportId} is now on the Campus Watchlist. Track it anytime even if your item turns up later.`,
                refId: reportId,
                email: reporterEmail || '',
              });
              setView('dashboard');
              setWorkspaceTab('matches');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
          />
        )}

        {view === 'report-found' && (
          <ReportFoundForm
            currentUser={authUser}
            userToken={userToken}
            onCancel={() => navigateTo('dashboard')}
            onSuccess={(newItem, nextStats) => {
              setStats(nextStats);
              setLastLostReportBanner({
                message: `Found item ${newItem.id} submitted with Pending Approval status. Only administrator-approved items appear in public search results.`,
              });
              void checkSessionNotifications();
            }}
          />
        )}

        {view === 'admin' && (
          <AdminDashboard
            onStatsUpdated={(nextStats) => setStats(nextStats)}
            onCatalogUpdated={() => {
              void loadStatsAndCatalog();
            }}
          />
        )}

        {view === 'dashboard' && (
          <>
            {/* Hero: Navy, White & Light Blue SaaS Split Layout */}
            <section className="border-b border-slate-200 bg-gradient-to-b from-blue-50/90 via-sky-50/40 to-white py-9 sm:py-12">
              <div className="mx-auto max-w-6xl px-4 sm:px-6">
                <div className="grid items-stretch gap-8 lg:grid-cols-[1.25fr_0.95fr]">
                  <div className="flex flex-col justify-between">
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-wider text-blue-700">
                        Campus Student Services &amp; Lost &amp; Found
                      </p>
                      <h1 className="mt-2.5 text-balance text-3xl font-bold tracking-tight text-slate-900 sm:text-5xl sm:leading-[1.12]">
                        Lost Something on Campus?{' '}
                        <span className="bg-gradient-to-r from-blue-900 via-blue-600 to-sky-500 bg-clip-text text-transparent">
                          Let&apos;s Find It.
                        </span>
                      </h1>
                      <p className="mt-3.5 max-w-xl text-sm leading-relaxed text-slate-600 sm:text-base">
                        Describe what you misplaced or upload a photo to run instant AI matching
                        against verified campus desk intakes, or check locality security cameras.
                      </p>

                      {/* Prominent AI Search Bar */}
                      <form onSubmit={handleSearchSubmit} className="mt-6">
                        <div className="rounded-2xl border border-blue-200/90 bg-white p-2 shadow-[0_10px_30px_-8px_rgba(30,64,175,0.14)] transition-all focus-within:border-blue-600 focus-within:ring-4 focus-within:ring-blue-500/12">
                          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                            <div className="flex flex-1 items-center gap-3 px-2.5">
                              <Search
                                className="h-5 w-5 shrink-0 text-blue-600"
                                aria-hidden="true"
                              />
                              <input
                                ref={searchInputRef}
                                type="text"
                                value={aiQuery}
                                onChange={(e) => setAiQuery(e.target.value)}
                                placeholder='Describe lost item (e.g., "Black laptop bag near library")'
                                aria-label="Describe your lost item for AI semantic matching"
                                className="w-full bg-transparent py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
                              />
                            </div>

                            <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-2 sm:border-t-0 sm:pt-0">
                              <label
                                title="Attach optional reference photo"
                                className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2.5 text-xs font-semibold text-blue-700 transition-colors hover:border-blue-300 hover:bg-blue-100"
                              >
                                <ImagePlus className="h-4 w-4 text-blue-600" aria-hidden="true" />
                                <span>{aiImageData ? 'Photo Ready' : 'Photo'}</span>
                                <input
                                  type="file"
                                  accept="image/png,image/jpeg,image/webp"
                                  onChange={handleSearchImageUpload}
                                  className="sr-only"
                                />
                              </label>

                              <button
                                type="submit"
                                disabled={matchLoading}
                                className="btn-primary-cobalt inline-flex items-center gap-2 whitespace-nowrap rounded-xl px-5 py-2.5 text-xs font-semibold text-white disabled:opacity-60 sm:text-sm"
                              >
                                {matchLoading ? (
                                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                                ) : (
                                  <Sparkles className="h-4 w-4" aria-hidden="true" />
                                )}
                                {matchLoading ? 'Searching...' : 'AI Search'}
                              </button>
                            </div>
                          </div>

                          {aiImageData && (
                            <div className="mt-2 flex items-center justify-between border-t border-slate-100 px-2.5 pt-2 text-xs text-slate-600">
                              <div className="flex items-center gap-2.5">
                                <img
                                  src={aiImageData}
                                  alt="Query reference"
                                  className="h-9 w-12 rounded-md border border-slate-200 object-cover"
                                />
                                <span>
                                  Visual matching enabled for{' '}
                                  <strong className="text-slate-900">{aiImageName}</strong>
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={() => {
                                  setAiImageData(null);
                                  setAiImageName('');
                                }}
                                className="rounded-md px-2 py-1 font-medium text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900"
                              >
                                Remove
                              </button>
                            </div>
                          )}
                        </div>
                      </form>

                      {/* 1-Click Sample Search */}
                      <div className="mt-3.5 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <span className="font-medium">Quick search:</span>
                        {EXAMPLE_QUERIES.map((example, idx) => (
                          <button
                            key={idx}
                            type="button"
                            onClick={() => {
                              setAiQuery(example);
                              void runAiSearch(example, aiImageData);
                            }}
                            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 shadow-2xs transition-colors hover:border-blue-300 hover:bg-blue-50 hover:text-blue-800"
                          >
                            {idx === 0
                              ? 'Laptop bag · Library'
                              : idx === 1
                                ? 'Earbuds · Science Hall'
                                : 'Glasses · Auditorium'}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* 4-Tile Fast Action Launcher */}
                    <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
                      <button
                        type="button"
                        onClick={() => navigateTo('report-lost')}
                        className="surface-card-interactive group flex flex-col justify-between rounded-xl p-3.5 text-left"
                      >
                        <div className="flex items-center justify-between">
                          <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-blue-200 bg-blue-50 text-blue-700">
                            <FilePlus2 className="h-4 w-4" aria-hidden="true" />
                          </span>
                          <ArrowRight
                            className="h-3.5 w-3.5 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-blue-600"
                            aria-hidden="true"
                          />
                        </div>
                        <div className="mt-3">
                          <p className="text-xs font-semibold text-slate-900">Report Lost</p>
                          <p className="mt-0.5 text-[11px] text-slate-500">Alert &amp; AI match</p>
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => navigateTo('report-found')}
                        className="surface-card-interactive group flex flex-col justify-between rounded-xl p-3.5 text-left"
                      >
                        <div className="flex items-center justify-between">
                          <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700">
                            <PackagePlus className="h-4 w-4" aria-hidden="true" />
                          </span>
                          <ArrowRight
                            className="h-3.5 w-3.5 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-emerald-600"
                            aria-hidden="true"
                          />
                        </div>
                        <div className="mt-3">
                          <p className="text-xs font-semibold text-slate-900">Report Found</p>
                          <p className="mt-0.5 text-[11px] text-slate-500">Log desk turn-in</p>
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => navigateTo('dashboard', 'cameras')}
                        className="surface-card-interactive group flex flex-col justify-between rounded-xl p-3.5 text-left"
                      >
                        <div className="flex items-center justify-between">
                          <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-sky-200 bg-sky-50 text-sky-700">
                            <Video className="h-4 w-4" aria-hidden="true" />
                          </span>
                          <ArrowRight
                            className="h-3.5 w-3.5 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-sky-600"
                            aria-hidden="true"
                          />
                        </div>
                        <div className="mt-3">
                          <p className="text-xs font-semibold text-slate-900">Check Cameras</p>
                          <p className="mt-0.5 text-[11px] text-slate-500">Scan by campus area</p>
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setTrackDefaults({
                            refId: watchedSession?.referenceIds[0] || '',
                            email: watchedSession?.email || '',
                          });
                          setTrackOpen(true);
                        }}
                        className="surface-card-interactive group flex flex-col justify-between rounded-xl p-3.5 text-left"
                      >
                        <div className="flex items-center justify-between">
                          <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-indigo-200 bg-indigo-50 text-indigo-700">
                            <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                          </span>
                          <ArrowRight
                            className="h-3.5 w-3.5 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-indigo-600"
                            aria-hidden="true"
                          />
                        </div>
                        <div className="mt-3">
                          <p className="text-xs font-semibold text-slate-900">
                            Track Status
                            {liveNotifications.filter((n) => !n.isRead).length > 0
                              ? ` (${liveNotifications.filter((n) => !n.isRead).length})`
                              : ''}
                          </p>
                          <p className="mt-0.5 text-[11px] text-slate-500">Matches &amp; Pickup PIN</p>
                        </div>
                      </button>
                    </div>
                  </div>

                  {/* Right Column: Photorealistic Campus Lost & Found Desk Visual */}
                  <div className="surface-card relative min-h-[260px] overflow-hidden rounded-2xl">
                    <img
                      src="/src/assets/images/campus_desk_hero_1796633829114.jpg"
                      alt="University Student Services and Lost and Found desk lobby"
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                    <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/92 via-slate-900/70 to-transparent p-5 sm:p-6">
                      <p className="text-xs font-semibold uppercase tracking-wider text-sky-300">
                        Verified Campus Handover Desk
                      </p>
                      <p className="mt-1 text-base font-semibold text-white">
                        Admin Block · Library · Department Counters
                      </p>
                      <p className="mt-1 text-xs leading-relaxed text-slate-200">
                        Every turned-in item is reviewed by staff and protected by private ownership
                        checks before releasing a pickup code.
                      </p>
                    </div>
                  </div>
                </div>

                {/* Full-Width 4-Column Statistics Strip */}
                <div className="surface-card mt-7 grid grid-cols-2 divide-y divide-slate-200 rounded-2xl sm:grid-cols-4 sm:divide-x sm:divide-y-0">
                  <div className="p-4 sm:p-5">
                    <p className="text-xs font-medium text-slate-500">Verified Found Items</p>
                    <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-slate-900">
                      {stats.totalFoundItems}
                    </p>
                  </div>
                  <div className="p-4 sm:p-5">
                    <p className="text-xs font-medium text-slate-500">Returned to Owners</p>
                    <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-emerald-700">
                      {stats.returnedItems}
                    </p>
                  </div>
                  <div className="p-4 sm:p-5">
                    <p className="text-xs font-medium text-slate-500">Active Watchlist Reports</p>
                    <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-blue-700">
                      {stats.activeLostReports}
                    </p>
                  </div>
                  <div className="p-4 sm:p-5">
                    <p className="text-xs font-medium text-slate-500">Pending Claim Audits</p>
                    <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-amber-700">
                      {stats.pendingClaims}
                    </p>
                  </div>
                </div>
              </div>
            </section>

            {lastLostReportBanner && (
              <div className="border-b border-emerald-200 bg-emerald-50 py-3">
                <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 text-sm text-emerald-900 sm:px-6">
                  <span className="font-medium">{lastLostReportBanner.message}</span>
                  <div className="flex items-center gap-4">
                    {lastLostReportBanner.refId && lastLostReportBanner.email && (
                      <button
                        type="button"
                        onClick={() => {
                          setTrackDefaults({
                            refId: lastLostReportBanner.refId || '',
                            email: lastLostReportBanner.email || '',
                          });
                          setTrackOpen(true);
                        }}
                        className="text-xs font-semibold text-emerald-800 underline underline-offset-2 hover:text-emerald-950"
                      >
                        Open Watchlist Tracker
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setLastLostReportBanner(null)}
                      className="text-xs font-medium text-emerald-700 hover:underline"
                    >
                      Dismiss
                    </button>
                  </div>
                </div>
              </div>
            )}

            {liveNotifications.filter((n) => !n.isRead).length > 0 && (
              <section
                aria-label="Live availability notifications"
                className="border-b border-blue-200 bg-blue-50/75 py-4"
              >
                <div className="mx-auto max-w-6xl space-y-3 px-4 sm:px-6">
                  {liveNotifications
                    .filter((n) => !n.isRead)
                    .map((n) => (
                      <div
                        key={n.id}
                        className="surface-card flex flex-wrap items-center justify-between gap-4 rounded-xl border-blue-200 px-4 py-3"
                      >
                        <div className="flex items-start gap-3">
                          <BellRing
                            className="mt-0.5 h-4 w-4 shrink-0 text-blue-600"
                            aria-hidden="true"
                          />
                          <div>
                            <div className="flex flex-wrap items-center gap-2 text-xs">
                              <span className="font-semibold text-slate-900">{n.title}</span>
                              <span aria-hidden="true" className="text-slate-300">
                                ·
                              </span>
                              <span
                                className={`inline-flex items-center gap-1 font-medium ${
                                  n.emailStatus === 'sent'
                                    ? 'text-emerald-700'
                                    : n.emailStatus === 'failed'
                                      ? 'text-amber-700'
                                      : 'text-blue-700'
                                }`}
                              >
                                <Mail className="h-3 w-3" aria-hidden="true" />
                                {n.emailStatus === 'sent'
                                  ? 'Email Sent'
                                  : n.emailStatus === 'failed'
                                    ? 'Email Failed · Saved In-App'
                                    : 'In-App Alert'}
                              </span>
                            </div>
                            <p className="mt-0.5 text-xs text-slate-600">{n.message}</p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          {n.foundItem && (
                            <>
                              <button
                                type="button"
                                onClick={() => setDetailItem(n.foundItem!)}
                                className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:border-blue-300 hover:text-blue-700"
                              >
                                View Item
                              </button>
                              <button
                                type="button"
                                onClick={() => setClaimItem(n.foundItem!)}
                                className="btn-primary-cobalt rounded-lg px-3 py-1.5 text-xs font-semibold text-white"
                              >
                                Claim Item
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            onClick={() => void dismissNotification(n.id)}
                            className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-800"
                          >
                            Mark Read
                          </button>
                        </div>
                      </div>
                    ))}
                </div>
              </section>
            )}

            {/* In-Place Workspace Switcher */}
            <div ref={workspaceRef} className="border-b border-slate-200 bg-white">
              <div className="mx-auto max-w-6xl px-4 sm:px-6">
                <div
                  role="tablist"
                  aria-label="Campus portal workspaces"
                  className="flex items-center gap-2 overflow-x-auto py-3.5"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={workspaceTab === 'catalog'}
                    onClick={() => setWorkspaceTab('catalog')}
                    className={`inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-xl border px-4 py-2 text-xs font-semibold transition-all sm:text-sm ${
                      workspaceTab === 'catalog'
                        ? 'border-blue-600 bg-blue-950 text-white shadow-sm'
                        : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-blue-300 hover:bg-blue-50/70 hover:text-blue-800'
                    }`}
                  >
                    <span>Found Items Catalog</span>
                    <span
                      className={`rounded-md px-1.5 py-0.5 font-mono text-xs tabular-nums ${
                        workspaceTab === 'catalog'
                          ? 'bg-blue-800/80 text-sky-200'
                          : 'bg-white text-blue-700'
                      }`}
                    >
                      {foundItems.length}
                    </span>
                  </button>

                  <button
                    type="button"
                    role="tab"
                    aria-selected={workspaceTab === 'cameras'}
                    onClick={() => setWorkspaceTab('cameras')}
                    className={`inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-xl border px-4 py-2 text-xs font-semibold transition-all sm:text-sm ${
                      workspaceTab === 'cameras'
                        ? 'border-blue-600 bg-blue-950 text-white shadow-sm'
                        : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-blue-300 hover:bg-blue-50/70 hover:text-blue-800'
                    }`}
                  >
                    <Video
                      className={`h-4 w-4 ${workspaceTab === 'cameras' ? 'text-sky-300' : 'text-blue-600'}`}
                      aria-hidden="true"
                    />
                    <span>Locality Security Cameras</span>
                  </button>

                  <button
                    type="button"
                    role="tab"
                    aria-selected={workspaceTab === 'matches'}
                    onClick={() => setWorkspaceTab('matches')}
                    className={`inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-xl border px-4 py-2 text-xs font-semibold transition-all sm:text-sm ${
                      workspaceTab === 'matches'
                        ? 'border-blue-600 bg-blue-950 text-white shadow-sm'
                        : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-blue-300 hover:bg-blue-50/70 hover:text-blue-800'
                    }`}
                  >
                    <Sparkles
                      className={`h-4 w-4 ${workspaceTab === 'matches' ? 'text-sky-300' : 'text-blue-600'}`}
                      aria-hidden="true"
                    />
                    <span>AI Match Results</span>
                    {matchResults && (
                      <span
                        className={`rounded-md px-1.5 py-0.5 font-mono text-xs tabular-nums ${
                          workspaceTab === 'matches'
                            ? 'bg-blue-800/80 text-sky-200'
                            : 'bg-white text-blue-700'
                        }`}
                      >
                        {matchResults.matches.length}
                      </span>
                    )}
                  </button>
                </div>
              </div>
            </div>

            {/* Active Workspace Panel 1: AI Semantic Match Results */}
            {workspaceTab === 'matches' && (
              <>
                <MatchResultsSection
                  results={matchResults}
                  loading={matchLoading}
                  error={matchError}
                  searchQuery={aiQuery}
                  sortMode={matchSortMode}
                  onChangeSortMode={setMatchSortMode}
                  onViewDetails={(item) => setDetailItem(item)}
                  onClaimItem={(item) => setClaimItem(item)}
                  onClearResults={() => {
                    setMatchResults(null);
                    setMatchError(null);
                  }}
                  onWatchlistCreated={(reportId, email, smtpConfigured, nextStats) => {
                    setStats(nextStats);
                    registerWatchedReference(email, reportId);
                    setLastLostReportBanner({
                      message: smtpConfigured
                        ? `Availability alert ${reportId} armed. We will email ${email} and show a live notification as soon as a match is turned in.`
                        : `Availability alert ${reportId} armed for ${email}. Live in-app notifications are active (add SMTP_* secrets to enable external emails).`,
                      refId: reportId,
                      email,
                    });
                  }}
                />
                {!matchLoading && !matchError && !matchResults && (
                  <section className="py-12">
                    <div className="mx-auto max-w-4xl px-4 sm:px-6">
                      <div className="surface-card rounded-2xl p-10 text-center">
                        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-blue-200 bg-blue-50 text-blue-600">
                          <Sparkles className="h-6 w-6" aria-hidden="true" />
                        </div>
                        <h2 className="mt-4 text-lg font-semibold text-slate-900">
                          Ready for AI Semantic Matching
                        </h2>
                        <p className="mx-auto mt-1.5 max-w-lg text-sm text-slate-600">
                          Describe your lost item in the search bar above or pick a quick example
                          below to compare meanings against all verified campus desk intakes.
                        </p>
                        <div className="mt-5 flex flex-wrap justify-center gap-2.5">
                          {EXAMPLE_QUERIES.map((example, idx) => (
                            <button
                              key={idx}
                              type="button"
                              onClick={() => {
                                setAiQuery(example);
                                void runAiSearch(example, aiImageData);
                              }}
                              className="rounded-xl border border-blue-200 bg-blue-50/70 px-4 py-2 text-xs font-semibold text-blue-800 transition-colors hover:border-blue-400 hover:bg-blue-100"
                            >
                              {idx === 0
                                ? 'Try: Laptop bag · Library'
                                : idx === 1
                                  ? 'Try: Earbuds · Science Hall'
                                  : 'Try: Glasses · Auditorium'}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  </section>
                )}
              </>
            )}

            {/* Active Workspace Panel 2: Locality Security Camera Sighting Search */}
            {workspaceTab === 'cameras' && (
              <LocalityCameraSection
                onViewDetails={(item) => setDetailItem(item)}
                onClaimItem={(item) => setClaimItem(item)}
                onWatchlistCreated={(reportId, email, smtpConfigured, nextStats) => {
                  setStats(nextStats);
                  registerWatchedReference(email, reportId);
                  setLastLostReportBanner({
                    message: smtpConfigured
                      ? `Locality Watchlist alert ${reportId} armed. We will email ${email} and show a live notification if your project turns up.`
                      : `Locality Watchlist alert ${reportId} armed for ${email}. Live in-app notifications are active (add SMTP_* secrets to enable external emails).`,
                    refId: reportId,
                    email,
                  });
                }}
              />
            )}

            {/* Active Workspace Panel 3: Filterable Recently Found Items Catalog */}
            {workspaceTab === 'catalog' && (
              <section aria-labelledby="catalog-heading" className="py-8 sm:py-10">
                <div className="mx-auto max-w-6xl px-4 sm:px-6">
                  <div className="flex flex-wrap items-end justify-between gap-4">
                    <div>
                      <h2
                        id="catalog-heading"
                        className="text-2xl font-bold tracking-tight text-slate-900"
                      >
                        Recently Found Items
                      </h2>
                      <p className="mt-1 text-sm text-slate-600">
                        Browse items turned in across campus desks, or filter by building, category,
                        and date.
                      </p>
                    </div>
                    <p className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-mono text-xs font-medium tabular-nums text-slate-600 shadow-2xs">
                      Showing {filteredItems.length} of {foundItems.length} logged items
                    </p>
                  </div>

                  {/* 1-Click Segmented Category Tabs & Locality Quick Select */}
                  <div className="mt-6 space-y-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setFilterCategory('All')}
                        className={`whitespace-nowrap rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                          filterCategory === 'All'
                            ? 'border-blue-600 bg-blue-50 text-blue-800 shadow-2xs'
                            : 'border-slate-200 bg-white text-slate-600 hover:border-blue-300 hover:text-blue-700'
                        }`}
                      >
                        All Items ({foundItems.length})
                      </button>
                      {ITEM_CATEGORIES.filter(
                        (cat) => (categoryCounts.get(cat) ?? 0) > 0 || filterCategory === cat
                      ).map((cat) => (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => setFilterCategory(cat)}
                          className={`whitespace-nowrap rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                            filterCategory === cat
                              ? 'border-blue-600 bg-blue-50 text-blue-800 shadow-2xs'
                              : 'border-slate-200 bg-white text-slate-600 hover:border-blue-300 hover:text-blue-700'
                          }`}
                        >
                          {cat} ({categoryCounts.get(cat) ?? 0})
                        </button>
                      ))}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="mr-1 text-xs font-semibold text-slate-500">Quick Area:</span>
                      <button
                        type="button"
                        onClick={() => setFilterLocation('All')}
                        className={`whitespace-nowrap rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
                          filterLocation === 'All'
                            ? 'border-blue-600 bg-blue-50 text-blue-800'
                            : 'border-slate-200 bg-white text-slate-600 hover:border-blue-300 hover:text-blue-700'
                        }`}
                      >
                        All Areas
                      </button>
                      {QUICK_LOCALITY_FILTERS.map((loc) => (
                        <button
                          key={loc}
                          type="button"
                          onClick={() => setFilterLocation(loc)}
                          className={`whitespace-nowrap rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
                            filterLocation === loc
                              ? 'border-blue-600 bg-blue-50 text-blue-800'
                              : 'border-slate-200 bg-white text-slate-600 hover:border-blue-300 hover:text-blue-700'
                          }`}
                        >
                          {loc}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Search & Detailed Filter Controls */}
                  <div className="surface-card mt-4 grid gap-3 rounded-2xl p-3.5 sm:grid-cols-2 lg:grid-cols-5">
                    <div className="relative lg:col-span-1">
                      <SlidersHorizontal
                        className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                        aria-hidden="true"
                      />
                      <input
                        type="text"
                        value={filterSearch}
                        onChange={(e) => setFilterSearch(e.target.value)}
                        placeholder="Filter keywords or ID..."
                        aria-label="Filter catalog by keyword"
                        className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none"
                      />
                    </div>

                    <select
                      aria-label="Filter by category"
                      value={filterCategory}
                      onChange={(e) => setFilterCategory(e.target.value)}
                      className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 focus:border-blue-600 focus:bg-white focus:outline-none"
                    >
                      <option value="All">All Categories</option>
                      {ITEM_CATEGORIES.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </select>

                    <select
                      aria-label="Filter by campus location"
                      value={filterLocation}
                      onChange={(e) => setFilterLocation(e.target.value)}
                      className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 focus:border-blue-600 focus:bg-white focus:outline-none"
                    >
                      <option value="All">All Campus Locations</option>
                      {CAMPUS_LOCATIONS.map((loc) => (
                        <option key={loc} value={loc}>
                          {loc}
                        </option>
                      ))}
                    </select>

                    <select
                      aria-label="Filter by date range"
                      value={filterDateRange}
                      onChange={(e) =>
                        setFilterDateRange(e.target.value as 'all' | 'today' | '7d' | '30d')
                      }
                      className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 focus:border-blue-600 focus:bg-white focus:outline-none"
                    >
                      <option value="all">Any Date</option>
                      <option value="today">Today</option>
                      <option value="7d">Last 7 Days</option>
                      <option value="30d">Last 30 Days</option>
                    </select>

                    <select
                      aria-label="Sort found items"
                      value={filterSort}
                      onChange={(e) => setFilterSort(e.target.value as 'newest' | 'oldest')}
                      className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 focus:border-blue-600 focus:bg-white focus:outline-none"
                    >
                      <option value="newest">Sort: Newest First</option>
                      <option value="oldest">Sort: Oldest First</option>
                    </select>
                  </div>

                  {catalogError && (
                    <div
                      role="alert"
                      className="mt-6 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm font-medium text-rose-800"
                    >
                      {catalogError}
                    </div>
                  )}

                  {catalogLoading ? (
                    <div className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
                      {[1, 2, 3].map((n) => (
                        <div
                          key={n}
                          className="surface-card animate-pulse rounded-2xl p-4"
                        >
                          <div className="aspect-[4/3] w-full rounded-xl bg-slate-200/75" />
                          <div className="mt-4 h-3 w-1/2 rounded bg-slate-200/75" />
                          <div className="mt-2.5 h-5 w-3/4 rounded bg-slate-200/75" />
                          <div className="mt-3 h-3 w-full rounded bg-slate-200/75" />
                        </div>
                      ))}
                    </div>
                  ) : filteredItems.length === 0 ? (
                    <div className="surface-card mt-6 rounded-2xl p-12 text-center">
                      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-blue-200 bg-blue-50 text-blue-600">
                        <Search className="h-5 w-5" aria-hidden="true" />
                      </div>
                      <p className="mt-4 text-base font-semibold text-slate-900">
                        No found items match your current filters.
                      </p>
                      <p className="mt-1 text-sm text-slate-600">
                        Try clearing your filters or run an AI Search in the bar above.
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setFilterSearch('');
                          setFilterCategory('All');
                          setFilterLocation('All');
                          setFilterDateRange('all');
                        }}
                        className="mt-5 rounded-xl border border-blue-200 bg-blue-50 px-4 py-2 text-xs font-semibold text-blue-700 transition-colors hover:bg-blue-100"
                      >
                        Reset Filters
                      </button>
                    </div>
                  ) : (
                    <div className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
                      {filteredItems.map((item) => (
                        <article
                          key={item.id}
                          className="surface-card-interactive group flex flex-col justify-between rounded-2xl p-4"
                        >
                          <div>
                            <ItemVisual
                              imageUrl={item.imageUrl}
                              alt={item.name}
                              category={item.category}
                              className="aspect-[4/3] w-full rounded-xl border border-slate-200/80"
                            />

                            {/* Clean metadata row with crisp status badge */}
                            <div className="mt-3.5 flex items-center justify-between gap-2 text-xs">
                              <div className="flex min-w-0 items-center gap-1.5 text-slate-500">
                                <span className="font-mono font-semibold text-blue-700">
                                  {item.id}
                                </span>
                                <span aria-hidden="true">·</span>
                                <span className="truncate">{item.category}</span>
                              </div>
                              <span
                                className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                                  item.status === 'available'
                                    ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                                    : item.status === 'claimed'
                                      ? 'border-amber-200 bg-amber-50 text-amber-700'
                                      : 'border-slate-200 bg-slate-100 text-slate-600'
                                }`}
                              >
                                {item.status === 'available'
                                  ? 'Available'
                                  : item.status === 'claimed'
                                    ? 'Claim Pending'
                                    : 'Returned'}
                              </span>
                            </div>

                            <h3 className="mt-2 text-base font-semibold leading-snug text-slate-900">
                              {item.name}
                            </h3>

                            <p className="mt-1.5 line-clamp-2 text-sm leading-relaxed text-slate-600">
                              {item.description}
                            </p>
                          </div>

                          <div className="mt-4 border-t border-slate-100 pt-3">
                            <div className="flex items-center justify-between text-xs text-slate-500">
                              <span className="inline-flex items-center gap-1 truncate font-medium text-slate-600">
                                <MapPin
                                  className="h-3.5 w-3.5 shrink-0 text-blue-500"
                                  aria-hidden="true"
                                />
                                <span className="truncate">{item.location}</span>
                              </span>
                              <span className="inline-flex items-center gap-1 whitespace-nowrap font-mono tabular-nums text-slate-500">
                                <Calendar className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                                {item.foundDate}
                              </span>
                            </div>

                            <div className="mt-3.5 flex items-center gap-2.5">
                              <button
                                type="button"
                                onClick={() => setDetailItem(item)}
                                className="flex-1 whitespace-nowrap rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition-colors hover:border-blue-300 hover:bg-blue-50/50 hover:text-blue-800"
                              >
                                View Details
                              </button>
                              <button
                                type="button"
                                disabled={item.status !== 'available'}
                                onClick={() => setClaimItem(item)}
                                className={`flex-1 whitespace-nowrap rounded-xl px-3 py-2 text-xs font-semibold ${
                                  item.status === 'available'
                                    ? 'btn-primary-cobalt text-white'
                                    : 'cursor-not-allowed border border-slate-200 bg-slate-100 text-slate-400'
                                }`}
                              >
                                {item.status === 'available'
                                  ? 'Claim Item'
                                  : item.status === 'claimed'
                                    ? 'Claimed'
                                    : 'Returned'}
                              </button>
                            </div>
                          </div>
                        </article>
                      ))}
                    </div>
                  )}
                </div>
              </section>
            )}
          </>
        )}
      </main>

      <footer className="border-t border-slate-200 bg-white py-8">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 text-xs text-slate-500 sm:px-6">
          <div className="flex items-center gap-2">
            <span className="font-display font-semibold text-slate-900">FindIt AI</span>
            <span aria-hidden="true">·</span>
            <span>Campus Lost &amp; Found Portal</span>
          </div>
          <div className="flex flex-wrap items-center gap-5 font-medium">
            <button
              type="button"
              onClick={() => navigateTo('my-portal')}
              className="transition-colors hover:text-blue-700"
            >
              My Portal
            </button>
            <button
              type="button"
              onClick={() => {
                setTrackDefaults({ refId: '', email: '' });
                setTrackOpen(true);
              }}
              className="transition-colors hover:text-blue-700"
            >
              Track Report / Claim
            </button>
            <button
              type="button"
              onClick={() => navigateTo('report-lost')}
              className="transition-colors hover:text-blue-700"
            >
              Report Lost
            </button>
            <button
              type="button"
              onClick={() => navigateTo('report-found')}
              className="transition-colors hover:text-blue-700"
            >
              Report Found
            </button>
            <button
              type="button"
              onClick={() => navigateTo('admin')}
              className="transition-colors hover:text-blue-700"
            >
              Admin Console
            </button>
          </div>
        </div>
      </footer>

      <ItemDetailsModal
        item={detailItem}
        onClose={() => setDetailItem(null)}
        onOpenClaim={(item) => setClaimItem(item)}
      />

      <ClaimItemModal
        item={claimItem}
        currentUser={authUser}
        userToken={userToken}
        onClose={() => setClaimItem(null)}
        onClaimSubmitted={(nextStats, claimId, claimantEmail) => {
          setStats(nextStats);
          registerWatchedReference(claimantEmail, claimId);
          setTrackDefaults({ refId: claimId, email: claimantEmail });
        }}
      />

      <AccountModal
        open={accountModalOpen}
        currentUser={authUser}
        onClose={() => setAccountModalOpen(false)}
        onAuthenticated={(token, user) => {
          void handleAuthenticated(token, user);
        }}
        onSignOut={handleSignOut}
        onOpenPortal={() => navigateTo('my-portal')}
      />

      <TrackStatusModal
        key={`${trackOpen}-${trackDefaults.refId}-${trackDefaults.email}`}
        open={trackOpen}
        initialReferenceId={trackDefaults.refId}
        initialEmail={trackDefaults.email}
        onClose={() => setTrackOpen(false)}
        onViewItemDetails={(item) => setDetailItem(item)}
        onClaimItem={(item) => setClaimItem(item)}
        onNotificationRead={(notificationId) => {
          setLiveNotifications((prev) =>
            prev.map((n) => (n.id === notificationId ? { ...n, isRead: true } : n))
          );
        }}
        onRescanResults={(results, reportId) => {
          setMatchResults(results);
          setMatchError(null);
          setView('dashboard');
          setWorkspaceTab('matches');
          setLastLostReportBanner({
            message: `Live AI re-scan completed for watchlist report ${reportId}.`,
          });
        }}
      />
    </div>
  );
}
