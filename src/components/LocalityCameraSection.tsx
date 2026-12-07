import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BellRing,
  Calendar,
  Camera,
  Check,
  CheckCircle2,
  Clock,
  ImagePlus,
  Info,
  Loader2,
  MapPin,
  Search,
  Video,
  X,
} from 'lucide-react';
import {
  CAMPUS_LOCATIONS,
  ITEM_CATEGORIES,
  type CameraSearchResponse,
  type DashboardStats,
  type LocalityCameraNode,
  type PublicFoundItem,
} from '../types/campus';
import { compressImageFileToDataUrl } from './ReportItemForms';

interface LocalityCameraSectionProps {
  onViewDetails: (item: PublicFoundItem) => void;
  onClaimItem: (item: PublicFoundItem) => void;
  onWatchlistCreated?: (
    reportId: string,
    email: string,
    smtpConfigured: boolean,
    stats: DashboardStats
  ) => void;
}

const CAMERA_EXAMPLES = [
  {
    label: 'Canteen · Black wallet',
    locality: 'Canteen',
    areaDetail: 'Indoor seating table #5',
    description: 'Slim black leather bifold wallet with student ID left beside charging pillar',
    daysAgo: 0,
  },
  {
    label: 'F Block · Silver bottle & notebook',
    locality: 'F Block',
    areaDetail: 'Outside Room F-204',
    description: 'Insulated silver stainless bottle and blue spiral notebook on corridor bench',
    daysAgo: 0,
  },
  {
    label: 'Engineering Quad · Robotics box',
    locality: 'Engineering Quad',
    areaDetail: 'Fabrication Lab workbench',
    description:
      'Clear plastic electronics project box with microcontroller board, sensor module, and jumper wires',
    daysAgo: 0,
  },
  {
    label: 'Central Library · Capstone tube',
    locality: 'Central Library',
    areaDetail: 'Plotter and group study pods',
    description:
      'Black telescoping poster carrying tube with shoulder strap and spiral project binder',
    daysAgo: 0,
  },
];

const QUICK_CAMERA_LOCALITIES = [
  'Admin Block',
  'F Block',
  'Central Library',
  'Canteen',
  'Seminar Hall',
  'Pharmacy Department',
  'Law Department',
  'Management Block',
] as const;

const CAMERA_STEPS = [
  { number: 1, title: 'Pick Area & Date' },
  { number: 2, title: 'Describe Item' },
  { number: 3, title: 'Camera Verdict' },
] as const;

function formatOffsetDate(daysAgo: number): string {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  return d.toISOString().slice(0, 10);
}

export function LocalityCameraSection({
  onViewDetails,
  onClaimItem,
  onWatchlistCreated,
}: LocalityCameraSectionProps) {
  const today = formatOffsetDate(0);
  const yesterday = formatOffsetDate(1);
  const twoDaysAgo = formatOffsetDate(2);

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [lostDate, setLostDate] = useState(today);
  const [locality, setLocality] = useState<string>('Admin Block');
  const [areaDetail, setAreaDetail] = useState('');
  const [itemDescription, setItemDescription] = useState('');
  const [imageDataUrl, setImageDataUrl] = useState<string | null>(null);
  const [imageName, setImageName] = useState('');

  const [localityCameras, setLocalityCameras] = useState<LocalityCameraNode[]>([]);
  const [camerasLoading, setCamerasLoading] = useState(false);

  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<CameraSearchResponse | null>(null);

  // Follow-up Watchlist / Camera Hold Alert state
  const [notifyOpen, setNotifyOpen] = useState(false);
  const [notifyEmail, setNotifyEmail] = useState('');
  const [notifyColor, setNotifyColor] = useState('');
  const [notifyCategory, setNotifyCategory] = useState<string>(ITEM_CATEGORIES[1]);
  const [notifySubmitting, setNotifySubmitting] = useState(false);
  const [notifyError, setNotifyError] = useState<string | null>(null);
  const [notifySavedId, setNotifySavedId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setCamerasLoading(true);
    fetch(`/api/cameras?locality=${encodeURIComponent(locality)}`)
      .then((res) => res.json())
      .then((data) => {
        if (active && Array.isArray(data.cameras)) {
          setLocalityCameras(data.cameras);
        }
      })
      .catch(() => {
        if (active) setLocalityCameras([]);
      })
      .finally(() => {
        if (active) setCamerasLoading(false);
      });
    return () => {
      active = false;
    };
  }, [locality]);

  async function handleImageUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    try {
      const dataUrl = await compressImageFileToDataUrl(file);
      setImageDataUrl(dataUrl);
      setImageName(file.name);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to process reference photo.');
    }
  }

  async function runCameraSearch(override?: {
    locality: string;
    lostDate: string;
    areaDetail: string;
    itemDescription: string;
  }) {
    const targetLocality = override?.locality ?? locality;
    const targetDate = override?.lostDate ?? lostDate;
    const targetArea = override?.areaDetail ?? areaDetail;
    const targetDesc = (override?.itemDescription ?? itemDescription).trim();

    if (targetDesc.length < 4) {
      setError('Please describe the project or item you lost before searching locality cameras.');
      return;
    }

    setSearching(true);
    setError(null);
    setNotifyOpen(false);
    setNotifySavedId(null);
    setNotifyError(null);
    setStep(3);

    try {
      const res = await fetch('/api/camera-search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          locality: targetLocality,
          lostDate: targetDate,
          areaDetail: targetArea.trim() || undefined,
          itemDescription: targetDesc,
          imageDataUrl,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Unable to inspect locality camera logs.');
      }
      setResults(data as CameraSearchResponse);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Locality camera search failed.');
      setResults(null);
      setStep(2);
    } finally {
      setSearching(false);
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (step === 1) {
      setError(null);
      setStep(2);
      return;
    }
    if (step === 2) {
      void runCameraSearch();
    }
  }

  async function handleNotifySubmit(e: FormEvent) {
    e.preventDefault();
    setNotifyError(null);
    setNotifySubmitting(true);
    try {
      const trimmedDesc = itemDescription.trim();
      const shortName =
        trimmedDesc.length > 48 ? `${trimmedDesc.slice(0, 45).trim()}...` : trimmedDesc;
      const res = await fetch('/api/watchlist-alerts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: shortName,
          description: areaDetail.trim()
            ? `${trimmedDesc} (Lost around ${areaDetail.trim()})`
            : trimmedDesc,
          category: notifyCategory,
          location: locality,
          lostDate,
          color: notifyColor.trim() || 'Unspecified',
          email: notifyEmail.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not register camera follow-up alert.');
      }
      setNotifySavedId(data.reportId);
      onWatchlistCreated?.(data.reportId, data.email, Boolean(data.smtpConfigured), data.stats);
    } catch (err) {
      setNotifyError(err instanceof Error ? err.message : 'Unable to save alert.');
    } finally {
      setNotifySubmitting(false);
    }
  }

  return (
    <section id="locality-cameras" aria-labelledby="locality-camera-heading" className="py-8 sm:py-10">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="max-w-3xl">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-blue-700">
              <Video className="h-4 w-4" aria-hidden="true" />
              <span>Campus Security Camera Sighting Index · Step {step} of 3</span>
            </div>
            <h2
              id="locality-camera-heading"
              className="mt-1.5 text-2xl font-bold tracking-tight text-slate-900"
            >
              Search All Cameras in Your Locality
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Follow the 3 quick steps below to scan every camera node in a campus building or try a
              1-click example.
            </p>
          </div>

          <div className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-right font-mono text-xs font-semibold tabular-nums text-blue-800">
            {camerasLoading
              ? 'Loading locality cameras...'
              : `${localityCameras.length} cameras monitored in ${locality}`}
          </div>
        </div>

        {/* 3-Step Bar */}
        <div
          role="tablist"
          aria-label="Camera scan steps"
          className="mt-5 grid grid-cols-3 divide-x divide-slate-200 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xs"
        >
          {CAMERA_STEPS.map((s) => {
            const isCurrent = s.number === step;
            const isCompleted = s.number < step || (s.number === 3 && results !== null && step === 3);
            const canJump =
              s.number === 1 || s.number === 2 || (s.number === 3 && (results !== null || searching));
            return (
              <button
                key={s.number}
                type="button"
                role="tab"
                aria-selected={isCurrent}
                disabled={!canJump}
                onClick={() => {
                  if (canJump) {
                    setError(null);
                    setStep(s.number);
                  }
                }}
                className={`flex items-center justify-center gap-2 px-3 py-3 text-left text-xs font-semibold transition-colors sm:justify-start sm:px-4 ${
                  isCurrent
                    ? 'bg-blue-50 text-blue-900'
                    : canJump
                      ? 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                      : 'cursor-not-allowed text-slate-400'
                }`}
              >
                <span
                  className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md font-mono text-[11px] font-semibold tabular-nums ${
                    isCurrent
                      ? 'btn-primary-cobalt text-white'
                      : isCompleted
                        ? 'border border-emerald-200 bg-emerald-50 text-emerald-700'
                        : 'bg-slate-100 text-slate-500'
                  }`}
                >
                  {isCompleted && s.number < step ? (
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    `0${s.number}`
                  )}
                </span>
                <span className="truncate">{s.title}</span>
              </button>
            );
          })}
        </div>

        {error && (
          <div
            role="alert"
            className="mt-5 flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm font-medium text-rose-800"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        {/* Step 1: Pick Area & Date */}
        {step === 1 && (
          <form onSubmit={handleSubmit} className="surface-card mt-5 rounded-2xl p-5 sm:p-6">
            <div className="mb-4 border-b border-slate-100 pb-4">
              <span className="block text-xs font-semibold text-slate-600">
                Quick Select Locality Area
              </span>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {QUICK_CAMERA_LOCALITIES.map((loc) => (
                  <button
                    key={loc}
                    type="button"
                    onClick={() => setLocality(loc)}
                    className={`whitespace-nowrap rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                      locality === loc
                        ? 'border-blue-600 bg-blue-50 text-blue-800'
                        : 'border-slate-200 bg-slate-50 text-slate-600 hover:border-blue-300 hover:text-blue-700'
                    }`}
                  >
                    {loc}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="cam-lost-date" className="block text-xs font-semibold text-slate-700">
                    Date Lost
                  </label>
                  <div className="flex gap-1 text-[11px] font-medium">
                    <button
                      type="button"
                      onClick={() => setLostDate(today)}
                      className={`rounded px-1.5 py-0.5 ${
                        lostDate === today
                          ? 'bg-blue-100 font-semibold text-blue-800'
                          : 'text-slate-500 hover:text-slate-900'
                      }`}
                    >
                      Today
                    </button>
                    <button
                      type="button"
                      onClick={() => setLostDate(yesterday)}
                      className={`rounded px-1.5 py-0.5 ${
                        lostDate === yesterday
                          ? 'bg-blue-100 font-semibold text-blue-800'
                          : 'text-slate-500 hover:text-slate-900'
                      }`}
                    >
                      Yesterday
                    </button>
                    <button
                      type="button"
                      onClick={() => setLostDate(twoDaysAgo)}
                      className={`rounded px-1.5 py-0.5 ${
                        lostDate === twoDaysAgo
                          ? 'bg-blue-100 font-semibold text-blue-800'
                          : 'text-slate-500 hover:text-slate-900'
                      }`}
                    >
                      2d ago
                    </button>
                  </div>
                </div>
                <div className="relative mt-1.5">
                  <Calendar
                    className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                    aria-hidden="true"
                  />
                  <input
                    id="cam-lost-date"
                    type="date"
                    required
                    value={lostDate}
                    onChange={(e) => setLostDate(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pl-9 pr-3 font-mono text-xs tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-500/15"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="cam-locality" className="block text-xs font-semibold text-slate-700">
                  All Campus Localities
                </label>
                <div className="relative mt-1.5">
                  <MapPin
                    className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                    aria-hidden="true"
                  />
                  <select
                    id="cam-locality"
                    value={locality}
                    onChange={(e) => setLocality(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pl-9 pr-3 text-xs font-medium text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-500/15"
                  >
                    {CAMPUS_LOCATIONS.map((loc) => (
                      <option key={loc} value={loc}>
                        {loc}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="sm:col-span-2">
                <label htmlFor="cam-area-detail" className="block text-xs font-semibold text-slate-700">
                  Specific Spot, Floor, or Landmark{' '}
                  <span className="font-normal text-slate-400">(Optional)</span>
                </label>
                <input
                  id="cam-area-detail"
                  type="text"
                  value={areaDetail}
                  onChange={(e) => setAreaDetail(e.target.value)}
                  placeholder="e.g., Table #5, Room F-204 bench, or reception counter"
                  className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-500/15"
                />
              </div>
            </div>

            {/* Active cameras in selected area + 1-click examples */}
            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4 text-xs">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-slate-500">
                <span className="font-semibold text-slate-700">Cameras in {locality}:</span>
                {localityCameras.length === 0 ? (
                  <span>None registered</span>
                ) : (
                  localityCameras.map((cam, idx) => (
                    <span key={cam.id} className="inline-flex items-center gap-1.5">
                      {idx > 0 && <span aria-hidden="true">·</span>}
                      <span className="font-mono font-semibold text-blue-700">{cam.id}</span>
                      <span>({cam.cameraName})</span>
                    </span>
                  ))
                )}
              </div>

              <button
                type="submit"
                className="btn-primary-cobalt inline-flex items-center gap-2 whitespace-nowrap rounded-xl px-5 py-2.5 text-xs font-semibold text-white"
              >
                <span>Next: Describe Item</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3.5 text-xs">
              <span className="font-medium text-slate-500">Quick Examples (runs immediately):</span>
              {CAMERA_EXAMPLES.map((ex, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => {
                    const targetDate = formatOffsetDate(ex.daysAgo);
                    setLocality(ex.locality);
                    setLostDate(targetDate);
                    setAreaDetail(ex.areaDetail);
                    setItemDescription(ex.description);
                    void runCameraSearch({
                      locality: ex.locality,
                      lostDate: targetDate,
                      areaDetail: ex.areaDetail,
                      itemDescription: ex.description,
                    });
                  }}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 transition-colors hover:border-blue-300 hover:bg-blue-50 hover:text-blue-800"
                >
                  {ex.label}
                </button>
              ))}
            </div>
          </form>
        )}

        {/* Step 2: Describe Item & Run Scan */}
        {step === 2 && (
          <form onSubmit={handleSubmit} className="surface-card mt-5 rounded-2xl p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3.5 text-xs">
              <div className="flex flex-wrap items-center gap-2 text-slate-600">
                <span className="font-semibold text-slate-900">{locality}</span>
                <span aria-hidden="true" className="text-slate-300">
                  ·
                </span>
                <span className="font-mono tabular-nums">{lostDate}</span>
                {areaDetail.trim() && (
                  <>
                    <span aria-hidden="true" className="text-slate-300">
                      ·
                    </span>
                    <span>{areaDetail.trim()}</span>
                  </>
                )}
                <span aria-hidden="true" className="text-slate-300">
                  ·
                </span>
                <span className="font-mono font-semibold tabular-nums text-blue-700">
                  {localityCameras.length} cameras queued
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setStep(1);
                }}
                className="font-semibold text-blue-700 hover:underline"
              >
                Change Area / Date
              </button>
            </div>

            <div className="mt-4">
              <label htmlFor="cam-project-desc" className="block text-xs font-semibold text-slate-700">
                Lost Project or Item Description
              </label>
              <textarea
                id="cam-project-desc"
                required
                minLength={4}
                rows={3}
                value={itemDescription}
                onChange={(e) => setItemDescription(e.target.value)}
                placeholder='Describe your project or item (e.g., "Clear robotics sensor box with microcontroller" or "Black capstone poster tube")'
                className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-500/15"
              />
            </div>

            <div className="mt-4">
              {imageDataUrl ? (
                <div className="surface-recessed flex items-center justify-between rounded-xl px-3.5 py-2.5 text-xs text-slate-700">
                  <div className="flex items-center gap-2.5">
                    <img
                      src={imageDataUrl}
                      alt="Lost project reference"
                      className="h-9 w-12 rounded-md border border-slate-200 object-cover"
                    />
                    <span className="font-medium">{imageName}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setImageDataUrl(null);
                      setImageName('');
                    }}
                    className="text-slate-500 hover:text-slate-900"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              ) : (
                <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-dashed border-blue-300 bg-blue-50/50 px-4 py-2.5 text-xs font-semibold text-blue-700 transition-colors hover:border-blue-400 hover:bg-blue-50">
                  <ImagePlus className="h-4 w-4 text-blue-600" aria-hidden="true" />
                  <span>Attach Reference Photo (Optional)</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={handleImageUpload}
                    className="sr-only"
                  />
                </label>
              )}
            </div>

            <div className="mt-5 flex items-center justify-between gap-3 border-t border-slate-100 pt-4">
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setStep(1);
                }}
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:border-slate-300 hover:bg-slate-50"
              >
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                Back
              </button>
              <button
                type="submit"
                disabled={searching}
                className="btn-primary-cobalt inline-flex items-center gap-2 whitespace-nowrap rounded-xl px-5 py-2.5 text-xs font-semibold text-white disabled:opacity-60"
              >
                {searching ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Search className="h-4 w-4" aria-hidden="true" />
                )}
                {searching ? 'Checking Cameras...' : 'Search Locality Cameras'}
              </button>
            </div>
          </form>
        )}

        {/* Step 3: Camera Verdict & Sightings */}
        {step === 3 && (
          <div className="mt-5 space-y-5">
            {searching ? (
              <div className="surface-card rounded-2xl p-10 text-center">
                <Loader2
                  className="mx-auto h-7 w-7 animate-spin text-blue-600"
                  aria-hidden="true"
                />
                <p className="mt-3 text-sm font-semibold text-slate-900">
                  Scanning {locality} cameras for {lostDate}...
                </p>
                <p className="mt-1 text-xs text-slate-600">
                  Comparing frame logs and nearby desk intakes.
                </p>
              </div>
            ) : results ? (
              <>
                <div className="surface-card rounded-2xl p-5 sm:p-6">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <span className="font-mono font-semibold text-blue-700">
                          {results.locality}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">{results.searchedDate}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          {results.totalCamerasChecked} Cameras Searched
                        </span>
                      </div>
                      <h3 className="mt-1.5 flex items-center gap-2 text-lg font-bold text-slate-900">
                        {results.verdict === 'spotted_on_camera' ? (
                          <>
                            <CheckCircle2 className="h-5 w-5 text-emerald-600" aria-hidden="true" />
                            <span>Possible Sighting Found on Locality Camera</span>
                          </>
                        ) : results.verdict === 'turned_in_nearby' ? (
                          <>
                            <Info className="h-5 w-5 text-blue-600" aria-hidden="true" />
                            <span>No Camera Frame Match, Item Turned In Nearby</span>
                          </>
                        ) : (
                          <>
                            <AlertTriangle className="h-5 w-5 text-amber-600" aria-hidden="true" />
                            <span>Not Spotted on Checked Locality Cameras</span>
                          </>
                        )}
                      </h3>
                      <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
                        {results.summary}
                      </p>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setStep(2)}
                        className="whitespace-nowrap rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:border-blue-300 hover:text-blue-700"
                      >
                        Refine Description
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setResults(null);
                          setStep(1);
                        }}
                        className="whitespace-nowrap rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:border-blue-300 hover:bg-blue-50 hover:text-blue-800"
                      >
                        New Camera Check
                      </button>
                    </div>
                  </div>

                  <div className="mt-4 flex items-start gap-2.5 border-t border-slate-100 pt-3 text-xs text-slate-600">
                    <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-blue-600" aria-hidden="true" />
                    <span>{results.notice}</span>
                  </div>
                </div>

                {/* Per-Camera Inspection Grid */}
                <div className="grid gap-4 md:grid-cols-3">
                  {results.cameraResults.map((cam) => (
                    <article
                      key={cam.cameraId}
                      className={`surface-card flex flex-col justify-between rounded-2xl p-4 ${
                        cam.sighted ? 'border-emerald-300 bg-emerald-50/30' : 'border-slate-200'
                      }`}
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2 text-xs text-slate-500">
                            <Camera
                              className={`h-4 w-4 shrink-0 ${
                                cam.sighted ? 'text-emerald-600' : 'text-slate-400'
                              }`}
                              aria-hidden="true"
                            />
                            <span className="font-mono font-semibold text-slate-900">
                              {cam.cameraId}
                            </span>
                          </div>
                          {cam.sighted ? (
                            <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-emerald-700">
                              {cam.matchScore}/100 Sighting
                            </span>
                          ) : (
                            <span className="rounded-full border border-slate-200 bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                              Checked · Clear
                            </span>
                          )}
                        </div>

                        <h4 className="mt-2.5 text-sm font-semibold text-slate-900">
                          {cam.cameraName}
                        </h4>
                        <p className="text-xs text-slate-500">{cam.zoneDetail}</p>

                        {cam.sighted && cam.sightingDate && (
                          <p className="mt-2 inline-flex items-center gap-1.5 font-mono text-xs font-medium tabular-nums text-emerald-700">
                            <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                            Logged {cam.sightingDate} at {cam.sightingTime}
                          </p>
                        )}

                        <p className="mt-2.5 text-xs leading-relaxed text-slate-700">
                          {cam.observation}
                        </p>

                        {cam.differences.length > 0 && (
                          <ul className="mt-2 space-y-1 border-t border-slate-200/80 pt-2 text-[11px] font-medium text-amber-700">
                            {cam.differences.map((d, i) => (
                              <li key={i}>Note: {d}</li>
                            ))}
                          </ul>
                        )}
                      </div>

                      {cam.linkedFoundItem && (
                        <div className="mt-4 border-t border-slate-200/80 pt-3">
                          <p className="text-[11px] font-medium text-slate-500">
                            Linked Desk Intake:{' '}
                            <span className="font-mono font-semibold text-blue-700">
                              {cam.linkedFoundItem.id}
                            </span>
                          </p>
                          <div className="mt-2 flex gap-2">
                            <button
                              type="button"
                              onClick={() => onViewDetails(cam.linkedFoundItem!)}
                              className="flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:border-blue-300 hover:text-blue-700"
                            >
                              View Item
                            </button>
                            <button
                              type="button"
                              disabled={cam.linkedFoundItem.status !== 'available'}
                              onClick={() => onClaimItem(cam.linkedFoundItem!)}
                              className={`flex-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold ${
                                cam.linkedFoundItem.status === 'available'
                                  ? 'btn-primary-cobalt text-white'
                                  : 'bg-slate-100 text-slate-400'
                              }`}
                            >
                              {cam.linkedFoundItem.status === 'available' ? 'Claim Item' : 'Claimed'}
                            </button>
                          </div>
                        </div>
                      )}
                    </article>
                  ))}
                </div>

                {/* Follow-up Alert / Footage Hold Action */}
                {notifySavedId ? (
                  <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-xs text-emerald-800">
                    <strong className="font-mono text-emerald-950">{notifySavedId}</strong> saved
                    for <strong>{locality}</strong> ({lostDate}). You will receive an email and
                    live notification if a matching project or item is turned in.
                  </div>
                ) : !notifyOpen ? (
                  <div className="surface-card flex flex-wrap items-center justify-between gap-4 rounded-2xl px-5 py-4">
                    <div>
                      <p className="text-sm font-semibold text-slate-900">
                        Need Campus Safety to watch for your project or email you if it is turned in?
                      </p>
                      <p className="text-xs text-slate-600">
                        Register this locality search ({locality} on {lostDate}) on the Watchlist for
                        automatic email &amp; live alerts.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setNotifyOpen(true)}
                      className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl border border-blue-200 bg-blue-50 px-4 py-2 text-xs font-semibold text-blue-700 transition-colors hover:border-blue-300 hover:bg-blue-100"
                    >
                      <BellRing className="h-3.5 w-3.5" aria-hidden="true" />
                      Watch This Locality &amp; Notify Me
                    </button>
                  </div>
                ) : (
                  <form onSubmit={handleNotifySubmit} className="surface-card rounded-2xl p-5">
                    <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                      <h4 className="text-sm font-semibold text-slate-900">
                        Save Locality Watchlist Alert ({locality} · {lostDate})
                      </h4>
                      <button
                        type="button"
                        onClick={() => setNotifyOpen(false)}
                        className="text-xs font-semibold text-slate-500 hover:text-slate-900"
                      >
                        Cancel
                      </button>
                    </div>
                    {notifyError && (
                      <p role="alert" className="mt-3 text-xs font-medium text-rose-700">
                        {notifyError}
                      </p>
                    )}
                    <div className="mt-4 grid gap-4 sm:grid-cols-4">
                      <div>
                        <label
                          htmlFor="cam-notify-email"
                          className="block text-xs font-semibold text-slate-700"
                        >
                          Your Email
                        </label>
                        <input
                          id="cam-notify-email"
                          type="email"
                          required
                          placeholder="you@campus.edu"
                          value={notifyEmail}
                          onChange={(e) => setNotifyEmail(e.target.value)}
                          className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-500/15"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="cam-notify-color"
                          className="block text-xs font-semibold text-slate-700"
                        >
                          Primary Color
                        </label>
                        <input
                          id="cam-notify-color"
                          type="text"
                          required
                          placeholder="e.g., Clear / Black"
                          value={notifyColor}
                          onChange={(e) => setNotifyColor(e.target.value)}
                          className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-500/15"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="cam-notify-cat"
                          className="block text-xs font-semibold text-slate-700"
                        >
                          Category
                        </label>
                        <select
                          id="cam-notify-cat"
                          value={notifyCategory}
                          onChange={(e) => setNotifyCategory(e.target.value)}
                          className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-500/15"
                        >
                          {ITEM_CATEGORIES.map((c) => (
                            <option key={c} value={c}>
                              {c}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="flex items-end">
                        <button
                          type="submit"
                          disabled={notifySubmitting}
                          className="btn-primary-cobalt w-full rounded-xl px-4 py-2 text-xs font-semibold text-white disabled:opacity-60"
                        >
                          {notifySubmitting ? 'Saving...' : 'Arm Alert'}
                        </button>
                      </div>
                    </div>
                  </form>
                )}
              </>
            ) : null}
          </div>
        )}
      </div>
    </section>
  );
}
