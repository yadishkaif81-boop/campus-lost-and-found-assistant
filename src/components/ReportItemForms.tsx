import { useState, type ChangeEvent, type FormEvent } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Clock,
  ImagePlus,
  Loader2,
  Lock,
  X,
} from 'lucide-react';
import {
  CAMPUS_LOCATIONS,
  ITEM_CATEGORIES,
  ITEM_CONDITIONS,
  type AdminFoundItemRecord,
  type AuthUser,
  type DashboardStats,
  type SemanticMatchResponse,
} from '../types/campus';

const QUICK_ITEM_PRESETS = [
  { label: 'Mobile Phone', category: 'Mobile phones', name: 'Smartphone', size: 'Pocket-sized' },
  { label: 'Laptop / Charger', category: 'Laptops', name: 'Laptop', size: '14-inch' },
  { label: 'Backpack', category: 'Bags', name: 'Backpack', size: 'Medium' },
  { label: 'Wallet', category: 'Wallets', name: 'Wallet', size: 'Compact' },
  { label: 'ID Card', category: 'ID cards', name: 'Student ID Card', size: 'Standard card' },
  { label: 'Keys', category: 'Keys', name: 'Keychain & Keys', size: 'Small' },
  { label: 'Earphones', category: 'Earphones', name: 'Wireless Earbuds', size: 'Pocket case' },
  { label: 'Water Bottle', category: 'Water bottles', name: 'Insulated Bottle', size: '32oz' },
  { label: 'Books / Notes', category: 'Books', name: 'Notebook / Textbook', size: 'A4 / Standard' },
  { label: 'Documents', category: 'Documents', name: 'Document Folder', size: 'A4 folder' },
] as const;

const QUICK_LOCATIONS = [
  'Admin Block',
  'F Block',
  'Central Library',
  'Canteen',
  'Seminar Hall',
  'Pharmacy Department',
  'Law Department',
  'Management Block',
] as const;

const QUICK_COLORS = [
  { label: 'Black', swatchClass: 'bg-slate-950 border-slate-700' },
  { label: 'White', swatchClass: 'bg-white border-slate-300' },
  { label: 'Silver / Gray', swatchClass: 'bg-slate-400 border-slate-500' },
  { label: 'Navy Blue', swatchClass: 'bg-blue-800 border-blue-900' },
  { label: 'Brown', swatchClass: 'bg-amber-800 border-amber-900' },
  { label: 'Green', swatchClass: 'bg-emerald-600 border-emerald-700' },
  { label: 'Red', swatchClass: 'bg-rose-600 border-rose-700' },
] as const;

function getOffsetDate(daysAgo: number): string {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  return d.toISOString().slice(0, 10);
}

export async function compressImageFileToDataUrl(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please upload a PNG, JPG, or WebP image file.');
  }
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('Failed to load selected image.'));
      image.src = objectUrl;
    });

    const maxDim = 1024;
    let width = img.naturalWidth;
    let height = img.naturalHeight;
    if (width > maxDim || height > maxDim) {
      if (width >= height) {
        height = Math.round((height * maxDim) / width);
        width = maxDim;
      } else {
        width = Math.round((width * maxDim) / height);
        height = maxDim;
      }
    }

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Could not process uploaded image.');
    }
    ctx.drawImage(img, 0, 0, width, height);
    return canvas.toDataURL('image/jpeg', 0.82);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

interface WizardStepDef {
  number: 1 | 2 | 3;
  title: string;
}

function WizardStepBar({
  steps,
  currentStep,
  onSelectStep,
}: {
  steps: readonly WizardStepDef[];
  currentStep: 1 | 2 | 3;
  onSelectStep: (step: 1 | 2 | 3) => void;
}) {
  return (
    <div
      role="tablist"
      aria-label="Form progress steps"
      className="mt-5 grid grid-cols-3 divide-x divide-slate-200 overflow-hidden rounded-2xl border border-slate-200 bg-slate-50"
    >
      {steps.map((s) => {
        const isCurrent = s.number === currentStep;
        const isCompleted = s.number < currentStep;
        const canJump = s.number <= currentStep;
        return (
          <button
            key={s.number}
            type="button"
            role="tab"
            aria-selected={isCurrent}
            disabled={!canJump}
            onClick={() => {
              if (canJump) onSelectStep(s.number);
            }}
            className={`flex items-center justify-center gap-2 px-3 py-3 text-left text-xs font-semibold transition-colors sm:justify-start sm:px-4 ${
              isCurrent
                ? 'bg-blue-50 text-blue-900'
                : isCompleted
                  ? 'bg-white text-slate-700 hover:bg-slate-50'
                  : 'cursor-not-allowed text-slate-400'
            }`}
          >
            <span
              className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md font-mono text-[11px] font-semibold tabular-nums ${
                isCurrent
                  ? 'btn-primary-cobalt text-white'
                  : isCompleted
                    ? 'border border-emerald-200 bg-emerald-50 text-emerald-700'
                    : 'bg-slate-200/80 text-slate-500'
              }`}
            >
              {isCompleted ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : `0${s.number}`}
            </span>
            <span className="truncate">{s.title}</span>
          </button>
        );
      })}
    </div>
  );
}

interface ReportLostFormProps {
  currentUser?: AuthUser | null;
  userToken?: string | null;
  onSuccessWithMatches: (
    reportId: string,
    reporterEmail: string | null,
    matches: SemanticMatchResponse | null,
    matchError: string | null,
    stats: DashboardStats
  ) => void;
  onCancel: () => void;
}

const LOST_STEPS: readonly WizardStepDef[] = [
  { number: 1, title: 'Item & Colour' },
  { number: 2, title: 'Where & When' },
  { number: 3, title: 'Contact & Submit' },
];

export function ReportLostForm({
  currentUser,
  userToken,
  onSuccessWithMatches,
  onCancel,
}: ReportLostFormProps) {
  const today = getOffsetDate(0);
  const yesterday = getOffsetDate(1);
  const [step, setStep] = useState<1 | 2 | 3>(1);

  const [name, setName] = useState('');
  const [category, setCategory] = useState<string>(ITEM_CATEGORIES[0]);
  const [color, setColor] = useState('');
  const [approxSize, setApproxSize] = useState('');
  const [brand, setBrand] = useState('');
  const [model, setModel] = useState('');
  const [description, setDescription] = useState('');
  const [uniqueMarks, setUniqueMarks] = useState('');
  const [location, setLocation] = useState<string>(CAMPUS_LOCATIONS[0]);
  const [lostDate, setLostDate] = useState(today);
  const [reporterName, setReporterName] = useState(currentUser?.name || '');
  const [reporterContact, setReporterContact] = useState(currentUser?.email || '');
  const [contactInfo, setContactInfo] = useState(currentUser?.contactInfo || '');
  const [imageData, setImageData] = useState<string | null>(null);
  const [imageName, setImageName] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    try {
      const dataUrl = await compressImageFileToDataUrl(file);
      setImageData(dataUrl);
      setImageName(file.name);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to process image.');
    }
  }

  function validateStep(targetStep: 1 | 2): boolean {
    setError(null);
    if (targetStep === 1) {
      if (name.trim().length < 2) {
        setError('Please enter an item name (or pick a quick preset above).');
        return false;
      }
      if (!color.trim()) {
        setError('Please select or enter the item colour.');
        return false;
      }
      return true;
    }

    if (!lostDate) {
      setError('Please select the date when the item was lost.');
      return false;
    }
    if (description.trim().length < 10) {
      setError('Please enter a brief description (at least 10 characters) for AI matching.');
      return false;
    }
    return true;
  }

  function handleNext() {
    if (step === 1 && validateStep(1)) {
      setStep(2);
    } else if (step === 2 && validateStep(2)) {
      setStep(3);
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (step < 3) {
      handleNext();
      return;
    }

    setError(null);
    if (reporterName.trim().length < 2) {
      setError('Please enter your name.');
      return;
    }
    if (!reporterContact.trim().includes('@')) {
      setError('Please enter a valid college email address for match alerts.');
      return;
    }

    setSubmitting(true);
    try {
      const cleanEmail = reporterContact.trim() || null;
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (userToken) {
        headers.Authorization = `Bearer ${userToken}`;
      }

      const res = await fetch('/api/lost-reports', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          name: name.trim(),
          category,
          color: color.trim() || 'Unspecified',
          approxSize: approxSize.trim() || null,
          brand: brand.trim() || null,
          model: model.trim() || null,
          description: description.trim(),
          uniqueMarks: uniqueMarks.trim() || null,
          location,
          lostDate,
          imageData,
          reporterName: reporterName.trim() || null,
          reporterContact: cleanEmail,
          contactInfo: contactInfo.trim() || null,
          runMatch: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to submit lost item report.');
      }
      onSuccessWithMatches(
        data.report.id,
        cleanEmail,
        data.matchResults ?? null,
        data.matchError ?? null,
        data.stats
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit report.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6 sm:py-10">
      <div className="surface-card rounded-2xl p-6 sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4">
          <div>
            <p className="font-mono text-xs font-semibold uppercase tracking-wider tabular-nums text-blue-700">
              Step {step} of 3
            </p>
            <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">
              Report a Lost Item
            </h1>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="whitespace-nowrap rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition-colors hover:border-blue-300 hover:bg-blue-50 hover:text-blue-800"
          >
            Back to Home
          </button>
        </div>

        <WizardStepBar
          steps={LOST_STEPS}
          currentStep={step}
          onSelectStep={(next) => {
            setError(null);
            setStep(next);
          }}
        />

        <form onSubmit={handleSubmit} className="mt-6 space-y-5">
          {error && (
            <div
              role="alert"
              className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-800"
            >
              {error}
            </div>
          )}

          {step === 1 && (
            <div className="space-y-5">
              <div>
                <span className="block text-xs font-semibold text-slate-600">
                  Quick Fill Item Type (1 click)
                </span>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {QUICK_ITEM_PRESETS.map((preset) => {
                    const active = category === preset.category;
                    return (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => {
                          setCategory(preset.category);
                          if (!name.trim()) setName(preset.name);
                          if (!approxSize.trim()) setApproxSize(preset.size);
                        }}
                        className={`whitespace-nowrap rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                          active
                            ? 'border-blue-600 bg-blue-50 text-blue-800'
                            : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-blue-300 hover:text-blue-700'
                        }`}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="lost-name" className="block text-sm font-semibold text-slate-800">
                    Item Name
                  </label>
                  <input
                    id="lost-name"
                    type="text"
                    required
                    minLength={2}
                    placeholder="e.g., Black Dell Laptop Backpack"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-500/15"
                  />
                </div>

                <div>
                  <label
                    htmlFor="lost-category"
                    className="block text-sm font-semibold text-slate-800"
                  >
                    Item Category
                  </label>
                  <select
                    id="lost-category"
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-500/15"
                  >
                    {ITEM_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label htmlFor="lost-color" className="block text-sm font-semibold text-slate-800">
                    Item Colour
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {QUICK_COLORS.map((c) => (
                      <button
                        key={c.label}
                        type="button"
                        onClick={() => setColor(c.label)}
                        className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                          color === c.label
                            ? 'border-blue-600 bg-blue-50 text-blue-800'
                            : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-blue-300 hover:text-blue-700'
                        }`}
                      >
                        <span
                          className={`h-2.5 w-2.5 rounded-full border ${c.swatchClass}`}
                          aria-hidden="true"
                        />
                        {c.label}
                      </button>
                    ))}
                  </div>
                </div>
                <input
                  id="lost-color"
                  type="text"
                  required
                  placeholder="Select above or type exact shade (e.g., Matte Black)"
                  value={color}
                  onChange={(e) => setColor(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-500/15"
                />
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-5">
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-slate-800">
                    Last Seen Locality &amp; Date
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => setLostDate(today)}
                      className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                        lostDate === today
                          ? 'border-blue-600 bg-blue-50 text-blue-800'
                          : 'border-slate-200 bg-slate-50 text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Today
                    </button>
                    <button
                      type="button"
                      onClick={() => setLostDate(yesterday)}
                      className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                        lostDate === yesterday
                          ? 'border-blue-600 bg-blue-50 text-blue-800'
                          : 'border-slate-200 bg-slate-50 text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Yesterday
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {QUICK_LOCATIONS.map((loc) => (
                    <button
                      key={loc}
                      type="button"
                      onClick={() => setLocation(loc)}
                      className={`whitespace-nowrap rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                        location === loc
                          ? 'border-blue-600 bg-blue-50 text-blue-800'
                          : 'border-slate-200 bg-slate-50 text-slate-600 hover:border-blue-300 hover:text-blue-700'
                      }`}
                    >
                      {loc}
                    </button>
                  ))}
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <select
                    aria-label="Last seen location"
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-500/15"
                  >
                    {CAMPUS_LOCATIONS.map((loc) => (
                      <option key={loc} value={loc}>
                        {loc}
                      </option>
                    ))}
                  </select>

                  <input
                    aria-label="Lost date"
                    type="date"
                    required
                    value={lostDate}
                    onChange={(e) => setLostDate(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 font-mono text-sm tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-500/15"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="lost-description"
                  className="block text-sm font-semibold text-slate-800"
                >
                  Description
                </label>
                <textarea
                  id="lost-description"
                  required
                  minLength={10}
                  rows={2}
                  placeholder="Briefly describe appearance, accessories, case, or what was inside..."
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-500/15"
                />
              </div>

              <div className="surface-recessed grid gap-3 rounded-xl p-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="lost-brand" className="block text-xs font-semibold text-slate-700">
                    Brand <span className="font-normal text-slate-400">(Optional)</span>
                  </label>
                  <input
                    id="lost-brand"
                    type="text"
                    placeholder="e.g., Apple, Dell, Nike"
                    value={brand}
                    onChange={(e) => setBrand(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
                  />
                </div>

                <div>
                  <label htmlFor="lost-model" className="block text-xs font-semibold text-slate-700">
                    Model <span className="font-normal text-slate-400">(Optional)</span>
                  </label>
                  <input
                    id="lost-model"
                    type="text"
                    placeholder="e.g., iPhone 15, XPS 13"
                    value={model}
                    onChange={(e) => setModel(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
                  />
                </div>

                <div>
                  <label htmlFor="lost-size" className="block text-xs font-semibold text-slate-700">
                    Approximate Size <span className="font-normal text-slate-400">(Optional)</span>
                  </label>
                  <input
                    id="lost-size"
                    type="text"
                    placeholder="e.g., 15-inch / Medium"
                    value={approxSize}
                    onChange={(e) => setApproxSize(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
                  />
                </div>

                <div>
                  <label htmlFor="lost-marks" className="block text-xs font-semibold text-slate-700">
                    Unique Marks <span className="font-normal text-slate-400">(Optional)</span>
                  </label>
                  <input
                    id="lost-marks"
                    type="text"
                    placeholder="Keychain, sticker, initials, dent..."
                    value={uniqueMarks}
                    onChange={(e) => setUniqueMarks(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                {imageData ? (
                  <div className="surface-recessed flex items-center gap-4 rounded-xl p-3">
                    <img
                      src={imageData}
                      alt="Uploaded reference"
                      className="h-12 w-16 rounded-lg border border-slate-200 object-cover"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-semibold text-slate-900">{imageName}</p>
                      <p className="text-[11px] font-medium text-emerald-700">
                        Visual AI matching enabled
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setImageData(null);
                        setImageName('');
                      }}
                      aria-label="Remove uploaded photo"
                      className="rounded-lg p-1.5 text-slate-500 hover:bg-white hover:text-slate-900"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                ) : (
                  <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-blue-300 bg-blue-50/50 px-4 py-3.5 text-xs font-semibold text-blue-700 transition-colors hover:border-blue-400 hover:bg-blue-50">
                    <ImagePlus className="h-4 w-4 text-blue-600" aria-hidden="true" />
                    <span>Attach Optional Reference Photo (PNG, JPG, WebP)</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={handleFileChange}
                      className="sr-only"
                    />
                  </label>
                )}
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-5">
              <div className="surface-recessed rounded-xl p-4">
                <div className="flex items-center justify-between gap-2 border-b border-blue-100 pb-2.5">
                  <span className="text-xs font-semibold text-slate-900">Report Summary</span>
                  <button
                    type="button"
                    onClick={() => setStep(1)}
                    className="text-xs font-semibold text-blue-700 hover:underline"
                  >
                    Edit Item Details
                  </button>
                </div>
                <dl className="mt-3 grid gap-2 text-xs sm:grid-cols-2">
                  <div className="flex justify-between gap-2">
                    <dt className="text-slate-500">Item</dt>
                    <dd className="font-semibold text-slate-900">
                      {name} ({color})
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-slate-500">Category</dt>
                    <dd className="font-medium text-slate-800">{category}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-slate-500">Last Seen</dt>
                    <dd className="font-medium text-slate-800">{location}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-slate-500">Lost Date</dt>
                    <dd className="font-mono font-medium tabular-nums text-slate-800">
                      {lostDate}
                    </dd>
                  </div>
                </dl>
                <p className="mt-2.5 border-t border-blue-100 pt-2.5 text-xs text-slate-700">
                  {description}
                </p>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="lost-reporter-name"
                    className="block text-xs font-semibold text-slate-700"
                  >
                    Student Name
                  </label>
                  <input
                    id="lost-reporter-name"
                    type="text"
                    required
                    placeholder="Your full name"
                    value={reporterName}
                    onChange={(e) => setReporterName(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-500/15"
                  />
                </div>

                <div>
                  <label
                    htmlFor="lost-reporter-contact"
                    className="block text-xs font-semibold text-slate-700"
                  >
                    College Email (for match alerts)
                  </label>
                  <input
                    id="lost-reporter-contact"
                    type="email"
                    required
                    placeholder="you@college.edu"
                    value={reporterContact}
                    onChange={(e) => setReporterContact(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-500/15"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="lost-contact-info"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Phone / Dorm <span className="font-normal text-slate-400">(Optional)</span>
                </label>
                <input
                  id="lost-contact-info"
                  type="text"
                  placeholder="Phone number or residence hall room"
                  value={contactInfo}
                  onChange={(e) => setContactInfo(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-500/15"
                />
              </div>
            </div>
          )}

          <div className="flex items-center justify-between gap-3 border-t border-slate-200 pt-5">
            {step === 1 ? (
              <button
                type="button"
                onClick={onCancel}
                className="whitespace-nowrap rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-50"
              >
                Cancel
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setStep(step === 3 ? 2 : 1);
                }}
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-50"
              >
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                Back
              </button>
            )}

            {step < 3 ? (
              <button
                type="button"
                onClick={handleNext}
                className="btn-primary-cobalt inline-flex items-center gap-2 whitespace-nowrap rounded-xl px-5 py-2.5 text-sm font-semibold text-white"
              >
                <span>{step === 1 ? 'Next: Where & When' : 'Next: Contact & Review'}</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
            ) : (
              <button
                type="submit"
                disabled={submitting}
                className="btn-primary-cobalt inline-flex items-center gap-2 whitespace-nowrap rounded-xl px-5 py-2.5 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-60"
              >
                {submitting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                {submitting ? 'Searching & Saving...' : 'Submit & Find Matches'}
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}

interface ReportFoundFormProps {
  currentUser?: AuthUser | null;
  userToken?: string | null;
  onSuccess: (item: AdminFoundItemRecord, stats: DashboardStats) => void;
  onCancel: () => void;
}

const FOUND_STEPS: readonly WizardStepDef[] = [
  { number: 1, title: 'Item Details' },
  { number: 2, title: 'Location & Security' },
  { number: 3, title: 'Finder Info & Submit' },
];

export function ReportFoundForm({
  currentUser,
  userToken,
  onSuccess,
  onCancel,
}: ReportFoundFormProps) {
  const today = getOffsetDate(0);
  const yesterday = getOffsetDate(1);
  const [step, setStep] = useState<1 | 2 | 3>(1);

  const [name, setName] = useState('');
  const [category, setCategory] = useState<string>(ITEM_CATEGORIES[0]);
  const [color, setColor] = useState('');
  const [approxSize, setApproxSize] = useState('');
  const [brandOrModel, setBrandOrModel] = useState('');
  const [location, setLocation] = useState<string>(CAMPUS_LOCATIONS[0]);
  const [foundDate, setFoundDate] = useState(today);
  const [foundTime, setFoundTime] = useState('');
  const [itemCondition, setItemCondition] = useState<string>(ITEM_CONDITIONS[1]);
  const [description, setDescription] = useState('');
  const [hiddenVerification, setHiddenVerification] = useState('');
  const [finderName, setFinderName] = useState(currentUser?.name || '');
  const [reporterContact, setReporterContact] = useState(currentUser?.email || '');
  const [shareContactPublicly, setShareContactPublicly] = useState(false);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [imageName, setImageName] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdItem, setCreatedItem] = useState<AdminFoundItemRecord | null>(null);

  async function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    try {
      const dataUrl = await compressImageFileToDataUrl(file);
      setImageUrl(dataUrl);
      setImageName(file.name);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to process image.');
    }
  }

  function validateStep(targetStep: 1 | 2): boolean {
    setError(null);
    if (targetStep === 1) {
      if (name.trim().length < 2) {
        setError('Please enter the item name (or pick a quick preset above).');
        return false;
      }
      if (!color.trim()) {
        setError('Please select or enter the item colour.');
        return false;
      }
      return true;
    }

    if (!foundDate) {
      setError('Please select the date the item was found.');
      return false;
    }
    if (description.trim().length < 10) {
      setError('Please enter a public listing description (at least 10 characters).');
      return false;
    }
    return true;
  }

  function handleNext() {
    if (step === 1 && validateStep(1)) {
      setStep(2);
    } else if (step === 2 && validateStep(2)) {
      setStep(3);
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (step < 3) {
      handleNext();
      return;
    }

    setError(null);
    if (finderName.trim().length < 2) {
      setError('Please enter your name or campus desk.');
      return;
    }
    if (!reporterContact.trim().includes('@')) {
      setError('Please enter a valid finder email address.');
      return;
    }

    setSubmitting(true);
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (userToken) {
        headers.Authorization = `Bearer ${userToken}`;
      }

      const res = await fetch('/api/found-items', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          name: name.trim(),
          category,
          color: color.trim() || 'Unspecified',
          approxSize: approxSize.trim() || null,
          brandOrModel: brandOrModel.trim() || null,
          location,
          foundDate,
          foundTime: foundTime.trim() || null,
          itemCondition,
          description: description.trim(),
          imageUrl,
          finderName: finderName.trim() || null,
          reporterContact: reporterContact.trim() || null,
          shareContactPublicly,
          hiddenVerification: hiddenVerification.trim() || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to log found item.');
      }
      setCreatedItem(data.item);
      onSuccess(data.item, data.stats);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save found item.');
    } finally {
      setSubmitting(false);
    }
  }

  if (createdItem) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-12 sm:px-6">
        <div className="surface-card rounded-2xl p-8 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-amber-200 bg-amber-50 text-amber-600">
            <Clock className="h-6 w-6" aria-hidden="true" />
          </div>
          <h2 className="mt-4 text-xl font-bold text-slate-900">
            Submitted for Admin Approval ({createdItem.id})
          </h2>
          <p className="mt-2 text-sm text-slate-600">
            <strong className="text-slate-900">{createdItem.name}</strong> is saved with{' '}
            <span className="font-semibold text-amber-700">Pending Approval</span> status.
          </p>
          <p className="mt-2 text-xs leading-relaxed text-slate-500">
            Campus administrators review new submissions before publishing them and notifying waiting
            owners.
          </p>
          <div className="mt-6 flex justify-center gap-3">
            <button
              type="button"
              onClick={() => {
                setCreatedItem(null);
                setStep(1);
                setName('');
                setDescription('');
                setHiddenVerification('');
                setColor('');
                setApproxSize('');
                setBrandOrModel('');
                setImageUrl(null);
                setImageName('');
              }}
              className="whitespace-nowrap rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:border-blue-300 hover:bg-blue-50 hover:text-blue-800"
            >
              Submit Another Item
            </button>
            <button
              type="button"
              onClick={onCancel}
              className="btn-primary-cobalt whitespace-nowrap rounded-xl px-4 py-2 text-sm font-semibold text-white"
            >
              Return to Catalog
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6 sm:py-10">
      <div className="surface-card rounded-2xl p-6 sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4">
          <div>
            <p className="font-mono text-xs font-semibold uppercase tracking-wider tabular-nums text-emerald-700">
              Step {step} of 3
            </p>
            <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">
              Report a Found Item
            </h1>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="whitespace-nowrap rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition-colors hover:border-blue-300 hover:bg-blue-50 hover:text-blue-800"
          >
            Back to Home
          </button>
        </div>

        <WizardStepBar
          steps={FOUND_STEPS}
          currentStep={step}
          onSelectStep={(next) => {
            setError(null);
            setStep(next);
          }}
        />

        <form onSubmit={handleSubmit} className="mt-6 space-y-5">
          {error && (
            <div
              role="alert"
              className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-800"
            >
              {error}
            </div>
          )}

          {step === 1 && (
            <div className="space-y-5">
              <div>
                <span className="block text-xs font-semibold text-slate-600">
                  Quick Fill Item Type (1 click)
                </span>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {QUICK_ITEM_PRESETS.map((preset) => {
                    const active = category === preset.category;
                    return (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => {
                          setCategory(preset.category);
                          if (!name.trim()) setName(preset.name);
                          if (!approxSize.trim()) setApproxSize(preset.size);
                        }}
                        className={`whitespace-nowrap rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                          active
                            ? 'border-blue-600 bg-blue-50 text-blue-800'
                            : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-blue-300 hover:text-blue-700'
                        }`}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="found-name" className="block text-sm font-semibold text-slate-800">
                    Item Name
                  </label>
                  <input
                    id="found-name"
                    type="text"
                    required
                    minLength={2}
                    placeholder="e.g., Matte Navy Water Bottle"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-500/15"
                  />
                </div>

                <div>
                  <label
                    htmlFor="found-category"
                    className="block text-sm font-semibold text-slate-800"
                  >
                    Category
                  </label>
                  <select
                    id="found-category"
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-500/15"
                  >
                    {ITEM_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label htmlFor="found-color" className="block text-sm font-semibold text-slate-800">
                    Colour
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {QUICK_COLORS.map((c) => (
                      <button
                        key={c.label}
                        type="button"
                        onClick={() => setColor(c.label)}
                        className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                          color === c.label
                            ? 'border-blue-600 bg-blue-50 text-blue-800'
                            : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-blue-300 hover:text-blue-700'
                        }`}
                      >
                        <span
                          className={`h-2.5 w-2.5 rounded-full border ${c.swatchClass}`}
                          aria-hidden="true"
                        />
                        {c.label}
                      </button>
                    ))}
                  </div>
                </div>
                <input
                  id="found-color"
                  type="text"
                  required
                  placeholder="Select above or type colour"
                  value={color}
                  onChange={(e) => setColor(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-500/15"
                />
              </div>

              <div className="surface-recessed grid gap-3 rounded-xl p-4 sm:grid-cols-3">
                <div>
                  <label htmlFor="found-brand" className="block text-xs font-semibold text-slate-700">
                    Brand / Model <span className="font-normal text-slate-400">(Optional)</span>
                  </label>
                  <input
                    id="found-brand"
                    type="text"
                    placeholder="e.g., Hydro Flask"
                    value={brandOrModel}
                    onChange={(e) => setBrandOrModel(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="found-size" className="block text-xs font-semibold text-slate-700">
                    Approx. Size <span className="font-normal text-slate-400">(Optional)</span>
                  </label>
                  <input
                    id="found-size"
                    type="text"
                    placeholder="e.g., 32oz / Small"
                    value={approxSize}
                    onChange={(e) => setApproxSize(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="found-condition"
                    className="block text-xs font-semibold text-slate-700"
                  >
                    Item Condition
                  </label>
                  <select
                    id="found-condition"
                    value={itemCondition}
                    onChange={(e) => setItemCondition(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                  >
                    {ITEM_CONDITIONS.map((cond) => (
                      <option key={cond} value={cond}>
                        {cond}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-5">
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-slate-800">
                    Found Locality, Date &amp; Time
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => setFoundDate(today)}
                      className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                        foundDate === today
                          ? 'border-blue-600 bg-blue-50 text-blue-800'
                          : 'border-slate-200 bg-slate-50 text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Today
                    </button>
                    <button
                      type="button"
                      onClick={() => setFoundDate(yesterday)}
                      className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                        foundDate === yesterday
                          ? 'border-blue-600 bg-blue-50 text-blue-800'
                          : 'border-slate-200 bg-slate-50 text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Yesterday
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {QUICK_LOCATIONS.map((loc) => (
                    <button
                      key={loc}
                      type="button"
                      onClick={() => setLocation(loc)}
                      className={`whitespace-nowrap rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                        location === loc
                          ? 'border-blue-600 bg-blue-50 text-blue-800'
                          : 'border-slate-200 bg-slate-50 text-slate-600 hover:border-blue-300 hover:text-blue-700'
                      }`}
                    >
                      {loc}
                    </button>
                  ))}
                </div>

                <div className="grid gap-4 sm:grid-cols-3">
                  <select
                    aria-label="Found location"
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-500/15"
                  >
                    {CAMPUS_LOCATIONS.map((loc) => (
                      <option key={loc} value={loc}>
                        {loc}
                      </option>
                    ))}
                  </select>

                  <input
                    aria-label="Found date"
                    type="date"
                    required
                    value={foundDate}
                    onChange={(e) => setFoundDate(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 font-mono text-sm tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-500/15"
                  />

                  <input
                    aria-label="Found time optional"
                    type="time"
                    value={foundTime}
                    onChange={(e) => setFoundTime(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 font-mono text-sm tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-500/15"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="found-description"
                  className="block text-sm font-semibold text-slate-800"
                >
                  Public Listing Description
                </label>
                <textarea
                  id="found-description"
                  required
                  minLength={10}
                  rows={2}
                  placeholder="Describe general appearance and where in the building it was found..."
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-500/15"
                />
              </div>

              <div className="surface-recessed rounded-xl p-4">
                <label
                  htmlFor="found-hidden-secret"
                  className="flex items-center gap-1.5 text-xs font-semibold text-slate-900"
                >
                  <Lock className="h-3.5 w-3.5 text-blue-600" aria-hidden="true" />
                  Private Anti-Scam Verification Note{' '}
                  <span className="font-normal text-slate-500">(Hidden from Public)</span>
                </label>
                <textarea
                  id="found-hidden-secret"
                  rows={2}
                  placeholder="Secret detail only the true owner knows (contents, initials, wallpaper)..."
                  value={hiddenVerification}
                  onChange={(e) => setHiddenVerification(e.target.value)}
                  className="mt-2 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
                />
              </div>

              <div>
                {imageUrl ? (
                  <div className="surface-recessed flex items-center gap-4 rounded-xl p-3">
                    <img
                      src={imageUrl}
                      alt="Found item upload"
                      className="h-12 w-16 rounded-lg border border-slate-200 object-cover"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-semibold text-slate-900">{imageName}</p>
                      <p className="text-[11px] font-medium text-emerald-700">Photo attached</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setImageUrl(null);
                        setImageName('');
                      }}
                      aria-label="Remove uploaded photo"
                      className="rounded-lg p-1.5 text-slate-500 hover:bg-white hover:text-slate-900"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                ) : (
                  <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-blue-300 bg-blue-50/50 px-4 py-3.5 text-xs font-semibold text-blue-700 transition-colors hover:border-blue-400 hover:bg-blue-50">
                    <ImagePlus className="h-4 w-4 text-blue-600" aria-hidden="true" />
                    <span>Upload Clear Item Photo (PNG, JPG, WebP — Optional)</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={handleFileChange}
                      className="sr-only"
                    />
                  </label>
                )}
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-5">
              <div className="surface-recessed rounded-xl p-4">
                <div className="flex items-center justify-between gap-2 border-b border-blue-100 pb-2.5">
                  <span className="text-xs font-semibold text-slate-900">Found Intake Summary</span>
                  <button
                    type="button"
                    onClick={() => setStep(1)}
                    className="text-xs font-semibold text-blue-700 hover:underline"
                  >
                    Edit Item Details
                  </button>
                </div>
                <dl className="mt-3 grid gap-2 text-xs sm:grid-cols-2">
                  <div className="flex justify-between gap-2">
                    <dt className="text-slate-500">Item</dt>
                    <dd className="font-semibold text-slate-900">
                      {name} ({color})
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-slate-500">Category · Condition</dt>
                    <dd className="font-medium text-slate-800">
                      {category} · {itemCondition}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-slate-500">Found At</dt>
                    <dd className="font-medium text-slate-800">{location}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-slate-500">Date</dt>
                    <dd className="font-mono font-medium tabular-nums text-slate-800">
                      {foundDate}
                      {foundTime ? ` · ${foundTime}` : ''}
                    </dd>
                  </div>
                </dl>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="found-finder-name"
                    className="block text-xs font-semibold text-slate-700"
                  >
                    Finder Name
                  </label>
                  <input
                    id="found-finder-name"
                    type="text"
                    required
                    placeholder="Your name or campus desk"
                    value={finderName}
                    onChange={(e) => setFinderName(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-500/15"
                  />
                </div>

                <div>
                  <label
                    htmlFor="found-contact"
                    className="block text-xs font-semibold text-slate-700"
                  >
                    Finder Email
                  </label>
                  <input
                    id="found-contact"
                    type="email"
                    required
                    placeholder="finder@college.edu"
                    value={reporterContact}
                    onChange={(e) => setReporterContact(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-500/15"
                  />
                </div>
              </div>

              <label className="surface-recessed flex cursor-pointer items-start gap-2.5 rounded-xl p-3.5 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={shareContactPublicly}
                  onChange={(e) => setShareContactPublicly(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                />
                <span>
                  <strong className="text-slate-900">Share my finder email publicly</strong> once
                  approved (leave unchecked to keep contact private with Campus Admin only).
                </span>
              </label>
            </div>
          )}

          <div className="flex items-center justify-between gap-3 border-t border-slate-200 pt-5">
            {step === 1 ? (
              <button
                type="button"
                onClick={onCancel}
                className="whitespace-nowrap rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-50"
              >
                Cancel
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setStep(step === 3 ? 2 : 1);
                }}
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-50"
              >
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                Back
              </button>
            )}

            {step < 3 ? (
              <button
                type="button"
                onClick={handleNext}
                className="btn-primary-cobalt inline-flex items-center gap-2 whitespace-nowrap rounded-xl px-5 py-2.5 text-sm font-semibold text-white"
              >
                <span>{step === 1 ? 'Next: Location & Security' : 'Next: Finder Info'}</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
            ) : (
              <button
                type="submit"
                disabled={submitting}
                className="btn-primary-cobalt inline-flex items-center gap-2 whitespace-nowrap rounded-xl px-5 py-2.5 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-60"
              >
                {submitting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                {submitting ? 'Submitting for Review...' : 'Submit Found Report'}
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}
