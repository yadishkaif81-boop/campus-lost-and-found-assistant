import { useEffect, useState, type FormEvent } from 'react';
import { Calendar, CheckCircle2, Lock, Mail, MapPin, ShieldCheck, X } from 'lucide-react';
import type { AuthUser, DashboardStats, PublicFoundItem } from '../types/campus';
import { ItemVisual } from './ItemVisual';

interface ItemDetailsModalProps {
  item: PublicFoundItem | null;
  onClose: () => void;
  onOpenClaim: (item: PublicFoundItem) => void;
}

export function ItemDetailsModal({ item, onClose, onOpenClaim }: ItemDetailsModalProps) {
  if (!item) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="item-detail-title"
    >
      <div className="surface-card max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <span className="font-mono font-semibold text-blue-700">{item.id}</span>
            <span aria-hidden="true">·</span>
            <span>{item.category}</span>
            <span aria-hidden="true">·</span>
            <span
              className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold capitalize ${
                item.status === 'available'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                  : 'border-amber-200 bg-amber-50 text-amber-700'
              }`}
            >
              {item.status === 'available' ? 'Available for Claim' : item.status}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close item details"
            className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-900"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-6">
          <ItemVisual
            imageUrl={item.imageUrl}
            alt={item.name}
            category={item.category}
            className="aspect-[4/3] w-full rounded-xl border border-slate-200"
          />

          <h2 id="item-detail-title" className="mt-5 text-xl font-bold text-slate-900">
            {item.name}
          </h2>

          <div className="mt-3 grid grid-cols-2 gap-4 border-y border-slate-200 py-3.5 text-xs sm:grid-cols-3">
            <div>
              <span className="block text-slate-500">Found Location</span>
              <span className="mt-0.5 inline-flex items-center gap-1 font-semibold text-slate-900">
                <MapPin className="h-3.5 w-3.5 text-blue-600" aria-hidden="true" />
                {item.location}
              </span>
            </div>
            <div>
              <span className="block text-slate-500">Found Date</span>
              <span className="mt-0.5 inline-flex items-center gap-1 font-mono font-semibold tabular-nums text-slate-900">
                <Calendar className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                {item.foundDate}
                {item.foundTime ? ` · ${item.foundTime}` : ''}
              </span>
            </div>
            <div>
              <span className="block text-slate-500">Colour</span>
              <span className="mt-0.5 block font-semibold text-slate-900">{item.color}</span>
            </div>
            {item.brandOrModel && (
              <div>
                <span className="block text-slate-500">Brand / Model</span>
                <span className="mt-0.5 block font-semibold text-slate-900">{item.brandOrModel}</span>
              </div>
            )}
            {item.approxSize && (
              <div>
                <span className="block text-slate-500">Approximate Size</span>
                <span className="mt-0.5 block font-semibold text-slate-900">{item.approxSize}</span>
              </div>
            )}
            {item.itemCondition && (
              <div>
                <span className="block text-slate-500">Condition</span>
                <span className="mt-0.5 block font-semibold text-slate-900">{item.itemCondition}</span>
              </div>
            )}
          </div>

          <div className="mt-4">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Recorded Description
            </h3>
            <p className="mt-1.5 text-sm leading-relaxed text-slate-700">{item.description}</p>
          </div>

          {item.publicFinderContact && (
            <div className="surface-recessed mt-4 flex items-center gap-2 rounded-xl px-3.5 py-2.5 text-xs text-slate-700">
              <Mail className="h-3.5 w-3.5 text-blue-600" aria-hidden="true" />
              <span>
                Finder Contact (Shared Publicly):{' '}
                <strong className="text-slate-900">{item.publicFinderContact}</strong>
              </span>
            </div>
          )}

          <div className="surface-recessed mt-5 flex items-start gap-2.5 rounded-xl p-3.5 text-xs text-slate-600">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-blue-600" aria-hidden="true" />
            <p>
              {item.hasHiddenVerification
                ? 'Protected by Blind Anti-Scam Check: undisclosed intake identifiers are withheld from public view and verified by AI and Campus Admins before issuing a pickup code.'
                : 'To protect item owners, claim requests require a private ownership description reviewed by Campus Lost & Found administrators and an in-person ID check.'}
            </p>
          </div>

          <div className="mt-6 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="whitespace-nowrap rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:border-slate-300 hover:bg-slate-50"
            >
              Close
            </button>
            <button
              type="button"
              disabled={item.status !== 'available'}
              onClick={() => {
                onClose();
                onOpenClaim(item);
              }}
              className={`whitespace-nowrap rounded-xl px-5 py-2 text-sm font-semibold ${
                item.status === 'available'
                  ? 'btn-primary-cobalt text-white'
                  : 'cursor-not-allowed bg-slate-100 text-slate-400'
              }`}
            >
              {item.status === 'available' ? 'Claim This Item' : 'Claim Pending / Closed'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

interface ClaimItemModalProps {
  item: PublicFoundItem | null;
  currentUser?: AuthUser | null;
  userToken?: string | null;
  onClose: () => void;
  onClaimSubmitted: (stats: DashboardStats, claimId: string, claimantEmail: string) => void;
}

export function ClaimItemModal({
  item,
  currentUser,
  userToken,
  onClose,
  onClaimSubmitted,
}: ClaimItemModalProps) {
  const [claimantName, setClaimantName] = useState(currentUser?.name || '');
  const [claimantEmail, setClaimantEmail] = useState(currentUser?.email || '');
  const [claimantPhone, setClaimantPhone] = useState(currentUser?.contactInfo || '');
  const [ownershipProof, setOwnershipProof] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submittedClaimId, setSubmittedClaimId] = useState<string | null>(null);

  useEffect(() => {
    if (currentUser) {
      setClaimantName((prev) => prev || currentUser.name);
      setClaimantEmail((prev) => prev || currentUser.email);
      setClaimantPhone((prev) => prev || currentUser.contactInfo || '');
    }
  }, [currentUser]);

  if (!item) return null;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!item) return;
    setError(null);
    setSubmitting(true);

    try {
      const cleanEmail = claimantEmail.trim();
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (userToken) {
        headers.Authorization = `Bearer ${userToken}`;
      }
      const res = await fetch('/api/claims', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          foundItemId: item.id,
          claimantName,
          claimantEmail: cleanEmail,
          claimantPhone: claimantPhone.trim() || null,
          ownershipProof,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not submit claim request.');
      }
      setSubmittedClaimId(data.claimId);
      onClaimSubmitted(data.stats, data.claimId, cleanEmail);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit claim.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="claim-modal-title"
    >
      <div className="surface-card max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <h2 id="claim-modal-title" className="text-lg font-bold text-slate-900">
            Submit Anti-Scam Verified Claim
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close claim dialog"
            className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-900"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {submittedClaimId ? (
          <div className="p-6 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-emerald-200 bg-emerald-50 text-emerald-600">
              <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
            </div>
            <h3 className="mt-4 text-lg font-bold text-slate-900">
              Claim Queued for Anti-Scam Verification
            </h3>
            <p className="mt-1 font-mono text-sm font-semibold text-blue-700">
              Reference: {submittedClaimId}
            </p>
            <p className="mt-3 text-sm text-slate-600">
              Your private ownership proof for <strong className="text-slate-900">{item.name}</strong>{' '}
              (<span className="font-mono">{item.id}</span>) has been audited and queued for
              administrator review. Save your reference ID above to retrieve your Pickup Handshake
              Code once approved.
            </p>
            <button
              type="button"
              onClick={onClose}
              className="btn-primary-cobalt mt-6 rounded-xl px-5 py-2.5 text-sm font-semibold text-white"
            >
              Done
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4 p-6">
            <div className="surface-recessed rounded-xl px-4 py-3 text-xs text-slate-700">
              <span className="font-mono font-semibold text-blue-700">{item.id}</span>
              <span className="mx-2 text-slate-300">·</span>
              <span className="font-semibold text-slate-900">{item.name}</span>
              <span className="mx-2 text-slate-300">·</span>
              <span>{item.location}</span>
            </div>

            {error && (
              <div
                role="alert"
                className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm font-medium text-rose-800"
              >
                {error}
              </div>
            )}

            <div>
              <label htmlFor="claim-name" className="block text-sm font-semibold text-slate-800">
                Full Name
              </label>
              <input
                id="claim-name"
                type="text"
                required
                minLength={2}
                placeholder="Your full name"
                value={claimantName}
                onChange={(e) => setClaimantName(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-500/15"
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="claim-email" className="block text-sm font-semibold text-slate-800">
                  University Email
                </label>
                <input
                  id="claim-email"
                  type="email"
                  required
                  placeholder="name@campus.edu"
                  value={claimantEmail}
                  onChange={(e) => setClaimantEmail(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-500/15"
                />
              </div>

              <div>
                <label htmlFor="claim-phone" className="block text-sm font-semibold text-slate-800">
                  Phone <span className="font-normal text-slate-400">(Optional)</span>
                </label>
                <input
                  id="claim-phone"
                  type="tel"
                  placeholder="555-0199"
                  value={claimantPhone}
                  onChange={(e) => setClaimantPhone(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-500/15"
                />
              </div>
            </div>

            <div>
              <label htmlFor="claim-proof" className="block text-sm font-semibold text-slate-800">
                Private Ownership Proof
              </label>
              <textarea
                id="claim-proof"
                required
                minLength={10}
                rows={4}
                placeholder="Provide specific non-public details NOT listed in the public post: hidden contents, lockscreen image, engraved initials, serial digits, or distinctive marks..."
                value={ownershipProof}
                onChange={(e) => setOwnershipProof(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-500/15"
              />
              <p className="mt-1.5 flex items-center gap-1.5 text-xs text-slate-500">
                <Lock className="h-3.5 w-3.5 text-blue-600" aria-hidden="true" />
                Screened by Gemini Anti-Scam Audit against hidden intake notes. Student ID +
                Pickup Code required at desk.
              </p>
            </div>

            <div className="flex items-center justify-end gap-3 border-t border-slate-200 pt-4">
              <button
                type="button"
                onClick={onClose}
                className="whitespace-nowrap rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:border-slate-300 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="btn-primary-cobalt whitespace-nowrap rounded-xl px-5 py-2 text-sm font-semibold text-white disabled:opacity-60"
              >
                {submitting ? 'Auditing & Submitting...' : 'Submit Claim Request'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
