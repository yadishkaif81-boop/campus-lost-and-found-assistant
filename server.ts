import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import express, { type NextFunction, type Request, type Response } from 'express';
import { createServer as createViteServer } from 'vite';
import { z } from 'zod';
import {
  authenticateUser,
  bootstrapAdminPasscode,
  closeOwnLostReport,
  completeHandoverByPickupCode,
  deleteFoundItem,
  getAdminAuthStatus,
  getAdminClaims,
  getAdminFoundItems,
  getAdminLostReports,
  getAdminProactiveAlerts,
  getCameraSightingsForSearch,
  getDashboardStats,
  getFoundItemInternal,
  getFoundItemsForLocalityWindow,
  getLostReportForRescan,
  getNotificationsForSession,
  getStudentPortalOverview,
  getUserById,
  hasActiveClaimByEmail,
  insertCameraSighting,
  insertClaim,
  insertFoundItem,
  insertLostReport,
  insertNotification,
  listActiveLostReportsForWatchlist,
  listActivityLogs,
  listAvailableFoundItemsForMatching,
  listCameraSightings,
  listLocalityCameras,
  listPublicFoundItems,
  listUsersForAdmin,
  logActivity,
  lookupTrackRecord,
  markNotificationRead,
  notificationExistsForMatch,
  registerUser,
  reviewClaim,
  reviewFoundItemApproval,
  updateFoundItemStatus,
  updateLostReportStatus,
  updateOwnLostReport,
  updateUserStatus,
  upsertProactiveAlert,
  verifyAdminPasscode,
} from './server/db.ts';
import {
  analyzeLocalityCameras,
  auditClaimAgainstItem,
  findSemanticMatches,
  matchFoundItemAgainstLostReports,
} from './server/gemini.ts';
import {
  isSmtpConfigured,
  sendAvailabilityEmail,
  sendClaimDecisionEmail,
  sendFoundReportDecisionEmail,
} from './server/mailer.ts';
import type { AuthUser } from './src/types/campus.ts';

dotenv.config();

const PORT = Number(process.env.PORT || 3000);
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const TOKEN_TTL_MS = 1000 * 60 * 60 * 8; // 8 hours

interface AuthedRequest extends Request {
  authUser?: AuthUser;
}

function signAdminToken(): string {
  const payload = Buffer.from(
    JSON.stringify({
      role: 'admin',
      exp: Date.now() + TOKEN_TTL_MS,
    })
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifyAdminToken(token: string): boolean {
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [payload, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return false;
  }
  try {
    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      role?: string;
      exp?: number;
    };
    return decoded.role === 'admin' && typeof decoded.exp === 'number' && decoded.exp > Date.now();
  } catch {
    return false;
  }
}

function signUserToken(user: AuthUser): string {
  const payload = Buffer.from(
    JSON.stringify({
      sub: user.id,
      role: user.role,
      exp: Date.now() + TOKEN_TTL_MS,
    })
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifyUserToken(token: string): AuthUser | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }
  try {
    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      sub?: string;
      role?: string;
      exp?: number;
    };
    if (!decoded.sub || (decoded.role !== 'student' && decoded.role !== 'finder')) return null;
    if (typeof decoded.exp !== 'number' || decoded.exp <= Date.now()) return null;
    const user = getUserById(decoded.sub);
    if (!user || user.status === 'suspended') return null;
    return user;
  } catch {
    return null;
  }
}

function requireAdminAuth(req: Request, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Admin authentication required.' });
    return;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  if (!verifyAdminToken(token)) {
    res.status(401).json({ error: 'Invalid or expired admin session. Please sign in again.' });
    return;
  }
  next();
}

function requireUserAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Please sign in with your campus account.' });
    return;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  const user = verifyUserToken(token);
  if (!user) {
    res.status(401).json({ error: 'Invalid or expired session. Please sign in again.' });
    return;
  }
  req.authUser = user;
  next();
}

function optionalUserAuth(req: AuthedRequest, _res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice('Bearer '.length).trim();
    const user = verifyUserToken(token);
    if (user) {
      req.authUser = user;
    }
  }
  next();
}

const SafeImageDataUrlSchema = z
  .string()
  .max(6_000_000, 'Image upload exceeds 4.5MB limit.')
  .regex(/^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/, 'Invalid image format.')
  .nullable()
  .optional();

const RegisterSchema = z.object({
  name: z.string().trim().min(2, 'Full name is required.').max(100),
  email: z.string().trim().email('Enter a valid college email address.').max(120),
  collegeId: z.string().trim().max(40).nullable().optional(),
  role: z.enum(['student', 'finder']).default('student'),
  contactInfo: z.string().trim().max(120).nullable().optional(),
  password: z.string().min(6, 'Password must be at least 6 characters.').max(128),
});

const LoginSchema = z.object({
  email: z.string().trim().email('Enter your registered email address.').max(120),
  password: z.string().min(1, 'Password is required.').max(128),
});

const CreateFoundItemSchema = z.object({
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().min(10).max(2000),
  category: z.string().trim().min(2).max(60),
  location: z.string().trim().min(2).max(100),
  foundDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  foundTime: z.string().trim().max(20).nullable().optional(),
  color: z.string().trim().min(1).max(60),
  approxSize: z.string().trim().max(60).nullable().optional(),
  brandOrModel: z.string().trim().max(100).nullable().optional(),
  itemCondition: z.string().trim().max(60).nullable().optional(),
  imageUrl: SafeImageDataUrlSchema,
  finderName: z.string().trim().max(100).nullable().optional(),
  reporterContact: z.string().trim().max(120).nullable().optional(),
  shareContactPublicly: z.boolean().optional(),
  hiddenVerification: z.string().trim().max(1000).nullable().optional(),
});

const CreateLostReportSchema = z.object({
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().min(10).max(2000),
  category: z.string().trim().min(2).max(60),
  location: z.string().trim().min(2).max(100),
  lostDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  color: z.string().trim().min(1).max(60),
  approxSize: z.string().trim().max(60).nullable().optional(),
  brand: z.string().trim().max(80).nullable().optional(),
  model: z.string().trim().max(80).nullable().optional(),
  uniqueMarks: z.string().trim().max(500).nullable().optional(),
  imageData: SafeImageDataUrlSchema,
  reporterName: z.string().trim().max(100).nullable().optional(),
  reporterContact: z.string().trim().max(120).nullable().optional(),
  contactInfo: z.string().trim().max(120).nullable().optional(),
  runMatch: z.boolean().optional(),
});

const UpdateLostReportSchema = z.object({
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().min(10).max(2000),
  category: z.string().trim().min(2).max(60),
  location: z.string().trim().min(2).max(100),
  lostDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  color: z.string().trim().min(1).max(60),
  approxSize: z.string().trim().max(60).nullable().optional(),
  brand: z.string().trim().max(80).nullable().optional(),
  model: z.string().trim().max(80).nullable().optional(),
  uniqueMarks: z.string().trim().max(500).nullable().optional(),
  contactInfo: z.string().trim().max(120).nullable().optional(),
  imageData: SafeImageDataUrlSchema,
});

const CreateWatchlistAlertSchema = z.object({
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().min(5).max(2000),
  category: z.string().trim().min(2).max(60).default('Other'),
  location: z.string().trim().min(2).max(100).default('Central Library'),
  lostDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  color: z.string().trim().min(1).max(60).default('Unspecified'),
  email: z.string().trim().email('Please enter a valid email address for notifications.').max(120),
  reporterName: z.string().trim().max(100).nullable().optional(),
  imageData: SafeImageDataUrlSchema,
});

const SemanticSearchSchema = z.object({
  queryText: z.string().trim().min(3).max(2000),
  itemName: z.string().trim().max(120).optional(),
  category: z.string().trim().max(60).optional(),
  location: z.string().trim().max(100).optional(),
  lostDate: z.string().trim().max(20).optional(),
  color: z.string().trim().max(60).optional(),
  approxSize: z.string().trim().max(60).optional(),
  brand: z.string().trim().max(80).optional(),
  model: z.string().trim().max(80).optional(),
  uniqueMarks: z.string().trim().max(500).optional(),
  imageDataUrl: SafeImageDataUrlSchema,
});

const CreateClaimSchema = z.object({
  foundItemId: z.string().trim().min(2).max(40),
  claimantName: z.string().trim().min(2).max(100),
  claimantEmail: z.string().trim().email().max(120),
  claimantPhone: z.string().trim().max(30).nullable().optional(),
  ownershipProof: z.string().trim().min(10).max(2000),
});

const TrackLookupSchema = z.object({
  referenceId: z.string().trim().min(3).max(40),
  email: z.string().trim().email().max(120),
});

const CheckNotificationsSchema = z.object({
  referenceIds: z.array(z.string().trim().min(3).max(40)).min(1).max(20),
  email: z.string().trim().email().max(120),
});

const MarkNotificationReadSchema = z.object({
  notificationId: z.string().trim().min(3).max(40),
  email: z.string().trim().email().max(120),
});

const AdminPasscodeSchema = z.object({
  passcode: z.string().min(6, 'Passcode must be at least 6 characters.').max(128),
});

const ReviewClaimSchema = z.object({
  decision: z.enum(['approved', 'rejected']),
  adminNotes: z.string().trim().max(500).nullable().optional(),
});

const ReviewFoundApprovalSchema = z.object({
  decision: z.enum(['approved', 'rejected']),
  rejectionReason: z.string().trim().max(400).nullable().optional(),
});

const UpdateUserStatusSchema = z.object({
  status: z.enum(['active', 'suspended']),
});

const HandoverSchema = z.object({
  pickupCode: z.string().trim().min(3).max(30),
});

const UpdateItemStatusSchema = z.object({
  status: z.enum(['available', 'claimed', 'returned']),
});

const UpdateReportStatusSchema = z.object({
  status: z.enum(['active', 'resolved']),
});

const CameraSearchSchema = z.object({
  locality: z.string().trim().min(2).max(100),
  lostDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Valid date (YYYY-MM-DD) is required.'),
  areaDetail: z.string().trim().max(150).optional(),
  itemDescription: z.string().trim().min(4, 'Describe your lost project or item.').max(1500),
  imageDataUrl: SafeImageDataUrlSchema,
});

const CreateCameraSightingSchema = z.object({
  cameraId: z.string().trim().min(3).max(40),
  sightingDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  sightingTime: z.string().regex(/^\d{2}:\d{2}$/),
  detectedObject: z.string().trim().min(3).max(150),
  description: z.string().trim().min(10).max(1500),
  linkedFoundItemId: z.string().trim().max(40).nullable().optional(),
});

async function startServer(): Promise<void> {
  const app = express();
  app.use(express.json({ limit: '8mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, smtpConfigured: isSmtpConfigured() });
  });

  app.get('/api/stats', (_req, res) => {
    res.json(getDashboardStats());
  });

  // --- Student & Finder Authentication + Portal ---

  app.post('/api/auth/register', (req, res) => {
    const parsed = RegisterSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid registration details.' });
      return;
    }
    try {
      const user = registerUser({
        name: parsed.data.name,
        email: parsed.data.email,
        collegeId: parsed.data.collegeId ?? null,
        role: parsed.data.role,
        contactInfo: parsed.data.contactInfo ?? null,
        password: parsed.data.password,
      });
      logActivity({
        actorEmail: user.email,
        actorRole: user.role,
        action: 'user_registered',
        targetId: user.id,
        detail: `Registered new ${user.role} account (${user.name}).`,
      });
      res.status(201).json({
        token: signUserToken(user),
        user,
      });
    } catch (err) {
      res.status(409).json({ error: err instanceof Error ? err.message : 'Unable to register account.' });
    }
  });

  app.post('/api/auth/login', (req, res) => {
    const parsed = LoginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Email and password required.' });
      return;
    }
    try {
      const user = authenticateUser(parsed.data.email, parsed.data.password);
      logActivity({
        actorEmail: user.email,
        actorRole: user.role,
        action: 'user_login',
        targetId: user.id,
        detail: `Signed in to ${user.role} portal.`,
      });
      res.json({
        token: signUserToken(user),
        user,
      });
    } catch (err) {
      res.status(401).json({ error: err instanceof Error ? err.message : 'Sign-in failed.' });
    }
  });

  app.get('/api/auth/me', requireUserAuth, (req: AuthedRequest, res) => {
    res.json({ user: req.authUser });
  });

  app.get('/api/my/dashboard', requireUserAuth, (req: AuthedRequest, res) => {
    res.json(getStudentPortalOverview(req.authUser!));
  });

  app.patch('/api/lost-reports/:id', requireUserAuth, (req: AuthedRequest, res) => {
    const parsed = UpdateLostReportSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid lost report updates.' });
      return;
    }
    try {
      const report = updateOwnLostReport(req.params.id, req.authUser!, {
        name: parsed.data.name,
        description: parsed.data.description,
        category: parsed.data.category,
        location: parsed.data.location,
        lostDate: parsed.data.lostDate,
        color: parsed.data.color,
        approxSize: parsed.data.approxSize ?? null,
        brand: parsed.data.brand ?? null,
        model: parsed.data.model ?? null,
        uniqueMarks: parsed.data.uniqueMarks ?? null,
        contactInfo: parsed.data.contactInfo ?? null,
        imageData: parsed.data.imageData,
      });
      logActivity({
        actorEmail: req.authUser!.email,
        actorRole: req.authUser!.role,
        action: 'lost_report_updated',
        targetId: report.id,
        detail: `Updated lost item report "${report.name}".`,
      });
      res.json({ report });
    } catch (err) {
      res.status(403).json({ error: err instanceof Error ? err.message : 'Unable to update report.' });
    }
  });

  app.patch('/api/lost-reports/:id/close', requireUserAuth, (req: AuthedRequest, res) => {
    try {
      closeOwnLostReport(req.params.id, req.authUser!);
      logActivity({
        actorEmail: req.authUser!.email,
        actorRole: req.authUser!.role,
        action: 'lost_report_closed',
        targetId: req.params.id,
        detail: 'Closed own lost item report.',
      });
      res.json({ ok: true, stats: getDashboardStats() });
    } catch (err) {
      res.status(403).json({ error: err instanceof Error ? err.message : 'Unable to close report.' });
    }
  });

  app.get('/api/cameras', (req, res) => {
    const locality = typeof req.query.locality === 'string' ? req.query.locality : undefined;
    res.json({ cameras: listLocalityCameras(locality) });
  });

  app.post('/api/camera-search', async (req, res) => {
    const parsed = CameraSearchSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid camera search input.' });
      return;
    }

    const cameras = listLocalityCameras(parsed.data.locality);
    const sightings = getCameraSightingsForSearch(parsed.data.locality, parsed.data.lostDate);
    const nearbyFoundItems = getFoundItemsForLocalityWindow(parsed.data.locality, parsed.data.lostDate);

    try {
      const result = await analyzeLocalityCameras({
        locality: parsed.data.locality,
        lostDate: parsed.data.lostDate,
        areaDetail: parsed.data.areaDetail,
        itemDescription: parsed.data.itemDescription,
        imageDataUrl: parsed.data.imageDataUrl ?? null,
        cameras,
        sightings,
        nearbyFoundItems,
      });
      res.json(result);
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Unable to analyze locality cameras.',
      });
    }
  });

  app.get('/api/found-items', (req, res) => {
    const { category, location, status, dateRange, search, sort } = req.query;
    const items = listPublicFoundItems({
      category: typeof category === 'string' ? category : undefined,
      location: typeof location === 'string' ? location : undefined,
      status: typeof status === 'string' ? status : undefined,
      dateRange: typeof dateRange === 'string' ? dateRange : undefined,
      search: typeof search === 'string' ? search : undefined,
      sort: typeof sort === 'string' ? sort : undefined,
    });
    res.json({ items });
  });

  app.post('/api/found-items', optionalUserAuth, (req: AuthedRequest, res) => {
    const parsed = CreateFoundItemSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid found item details.' });
      return;
    }

    const finderEmail = parsed.data.reporterContact?.trim() || req.authUser?.email || null;
    const finderName = parsed.data.finderName?.trim() || req.authUser?.name || null;

    const item = insertFoundItem({
      name: parsed.data.name,
      description: parsed.data.description,
      category: parsed.data.category,
      location: parsed.data.location,
      foundDate: parsed.data.foundDate,
      foundTime: parsed.data.foundTime ?? null,
      color: parsed.data.color,
      approxSize: parsed.data.approxSize ?? null,
      brandOrModel: parsed.data.brandOrModel ?? null,
      itemCondition: parsed.data.itemCondition ?? null,
      imageUrl: parsed.data.imageUrl ?? null,
      finderName,
      finderUserId: req.authUser?.id ?? null,
      reporterContact: finderEmail,
      shareContactPublicly: Boolean(parsed.data.shareContactPublicly),
      hiddenVerification: parsed.data.hiddenVerification ?? null,
    });

    logActivity({
      actorEmail: finderEmail || 'anonymous-finder',
      actorRole: req.authUser?.role || 'finder',
      action: 'found_item_submitted',
      targetId: item.id,
      detail: `Submitted found item "${item.name}" at ${item.location} (Pending Admin Approval).`,
    });

    res.status(201).json({
      item,
      approvalStatus: 'pending',
      message:
        'Found item submitted and queued for administrator approval before appearing in public search and AI matching.',
      stats: getDashboardStats(),
    });
  });

  app.post('/api/watchlist-alerts', optionalUserAuth, (req: AuthedRequest, res) => {
    const parsed = CreateWatchlistAlertSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid alert details.' });
      return;
    }

    const report = insertLostReport({
      userId: req.authUser?.id ?? null,
      name: parsed.data.name,
      description: parsed.data.description,
      category: parsed.data.category,
      location: parsed.data.location,
      lostDate: parsed.data.lostDate,
      color: parsed.data.color,
      imageData: parsed.data.imageData ?? null,
      reporterName: parsed.data.reporterName ?? req.authUser?.name ?? null,
      reporterContact: parsed.data.email,
      contactInfo: req.authUser?.contactInfo ?? null,
    });

    logActivity({
      actorEmail: parsed.data.email,
      actorRole: req.authUser?.role || 'student',
      action: 'watchlist_alert_created',
      targetId: report.id,
      detail: `Activated availability alert for "${parsed.data.name}".`,
    });

    res.status(201).json({
      reportId: report.id,
      email: parsed.data.email,
      smtpConfigured: isSmtpConfigured(),
      stats: getDashboardStats(),
    });
  });

  app.post('/api/lost-reports', optionalUserAuth, async (req: AuthedRequest, res) => {
    const parsed = CreateLostReportSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid lost item report.' });
      return;
    }

    const reporterEmail = parsed.data.reporterContact?.trim() || req.authUser?.email || null;
    const reporterName = parsed.data.reporterName?.trim() || req.authUser?.name || null;

    const report = insertLostReport({
      userId: req.authUser?.id ?? null,
      name: parsed.data.name,
      description: parsed.data.description,
      category: parsed.data.category,
      location: parsed.data.location,
      lostDate: parsed.data.lostDate,
      color: parsed.data.color,
      approxSize: parsed.data.approxSize ?? null,
      brand: parsed.data.brand ?? null,
      model: parsed.data.model ?? null,
      uniqueMarks: parsed.data.uniqueMarks ?? null,
      imageData: parsed.data.imageData ?? null,
      reporterName,
      reporterContact: reporterEmail,
      contactInfo: parsed.data.contactInfo ?? req.authUser?.contactInfo ?? null,
    });

    logActivity({
      actorEmail: reporterEmail || 'anonymous-student',
      actorRole: req.authUser?.role || 'student',
      action: 'lost_report_submitted',
      targetId: report.id,
      detail: `Submitted lost report "${parsed.data.name}" last seen at ${parsed.data.location}.`,
    });

    if (parsed.data.runMatch === false) {
      res.status(201).json({ report, stats: getDashboardStats() });
      return;
    }

    try {
      const candidates = listAvailableFoundItemsForMatching();
      const matchResults = await findSemanticMatches(
        {
          queryText: parsed.data.description,
          itemName: parsed.data.name,
          category: parsed.data.category,
          location: parsed.data.location,
          lostDate: parsed.data.lostDate,
          color: parsed.data.color,
          approxSize: parsed.data.approxSize ?? undefined,
          brand: parsed.data.brand ?? undefined,
          model: parsed.data.model ?? undefined,
          uniqueMarks: parsed.data.uniqueMarks ?? undefined,
          imageDataUrl: parsed.data.imageData ?? null,
        },
        candidates
      );
      for (const m of matchResults.matches) {
        if (m.matchScore >= 55) {
          upsertProactiveAlert({
            lostReportId: report.id,
            foundItemId: m.itemId,
            matchScore: m.matchScore,
            explanation: m.explanation,
          });
        }
      }
      res.status(201).json({
        report,
        matchResults,
        stats: getDashboardStats(),
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'AI matching failed.';
      res.status(201).json({
        report,
        matchError: message,
        stats: getDashboardStats(),
      });
    }
  });

  app.post('/api/match', async (req, res) => {
    const parsed = SemanticSearchSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Please enter a description to search.' });
      return;
    }

    try {
      const candidates = listAvailableFoundItemsForMatching();
      const matchResults = await findSemanticMatches(
        {
          queryText: parsed.data.queryText,
          itemName: parsed.data.itemName,
          category: parsed.data.category,
          location: parsed.data.location,
          lostDate: parsed.data.lostDate,
          color: parsed.data.color,
          approxSize: parsed.data.approxSize,
          brand: parsed.data.brand,
          model: parsed.data.model,
          uniqueMarks: parsed.data.uniqueMarks,
          imageDataUrl: parsed.data.imageDataUrl ?? null,
        },
        candidates
      );
      res.json(matchResults);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to complete AI semantic matching.';
      res.status(502).json({ error: message });
    }
  });

  app.post('/api/claims', optionalUserAuth, async (req: AuthedRequest, res) => {
    const parsed = CreateClaimSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid claim details.' });
      return;
    }

    const foundItem = getFoundItemInternal(parsed.data.foundItemId);
    if (!foundItem || foundItem.approvalStatus !== 'approved') {
      res.status(404).json({ error: 'Found item does not exist or is pending administrator approval.' });
      return;
    }
    if (foundItem.status === 'returned') {
      res.status(400).json({ error: 'This item has already been returned to its owner.' });
      return;
    }
    if (hasActiveClaimByEmail(parsed.data.foundItemId, parsed.data.claimantEmail)) {
      res.status(409).json({
        error: 'An active claim from this email address already exists for this item.',
      });
      return;
    }

    let auditResult = null;
    if (process.env.GEMINI_API_KEY?.trim()) {
      try {
        auditResult = await auditClaimAgainstItem({
          item: foundItem,
          claimantOwnershipProof: parsed.data.ownershipProof,
        });
      } catch {
        auditResult = {
          verificationScore: 50,
          riskLevel: 'needs_review' as const,
          verifiedFacts: [],
          suspiciousSignals: ['Automated AI audit unavailable; manual staff verification required.'],
          recommendedAction: 'request_in_person_id' as const,
          summary: 'Automated verification could not complete; require in-person ID and secret check.',
        };
      }
    }

    try {
      const claim = insertClaim({
        foundItemId: parsed.data.foundItemId,
        claimantName: parsed.data.claimantName,
        claimantEmail: parsed.data.claimantEmail,
        claimantPhone: parsed.data.claimantPhone ?? null,
        ownershipProof: parsed.data.ownershipProof,
        audit: auditResult,
      });
      logActivity({
        actorEmail: parsed.data.claimantEmail,
        actorRole: req.authUser?.role || 'student',
        action: 'claim_submitted',
        targetId: claim.id,
        detail: `Submitted ownership claim for ${foundItem.name} (${foundItem.id}).`,
      });
      res.status(201).json({
        claimId: claim.id,
        createdAt: claim.createdAt,
        message: 'Claim request submitted for anti-scam and administrator verification.',
        stats: getDashboardStats(),
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to submit claim.';
      res.status(400).json({ error: message });
    }
  });

  app.post('/api/track', (req, res) => {
    const parsed = TrackLookupSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Enter a valid Reference ID and matching email address.' });
      return;
    }

    const record = lookupTrackRecord(parsed.data.referenceId, parsed.data.email);
    if (!record) {
      res.status(404).json({
        error: 'No matching report or claim found for that Reference ID and email combination.',
      });
      return;
    }
    res.json(record);
  });

  app.post('/api/track/rescan', async (req, res) => {
    const parsed = TrackLookupSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Valid Report ID and matching email required.' });
      return;
    }

    const report = getLostReportForRescan(parsed.data.referenceId, parsed.data.email);
    if (!report) {
      res.status(404).json({ error: 'Lost report not found for that email address.' });
      return;
    }

    try {
      const candidates = listAvailableFoundItemsForMatching();
      const matchResults = await findSemanticMatches(
        {
          queryText: report.description,
          itemName: report.name,
          category: report.category,
          location: report.location,
          lostDate: report.lostDate,
          color: report.color,
          approxSize: report.approxSize ?? undefined,
          brand: report.brand ?? undefined,
          model: report.model ?? undefined,
          uniqueMarks: report.uniqueMarks ?? undefined,
          imageDataUrl: report.imageData,
        },
        candidates
      );
      for (const m of matchResults.matches) {
        if (m.matchScore >= 55) {
          upsertProactiveAlert({
            lostReportId: report.id,
            foundItemId: m.itemId,
            matchScore: m.matchScore,
            explanation: m.explanation,
          });
        }
      }
      res.json(matchResults);
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Unable to re-scan campus inventory.',
      });
    }
  });

  app.post('/api/notifications/check', (req, res) => {
    const parsed = CheckNotificationsSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Valid reference IDs and email required.' });
      return;
    }
    const notifications = getNotificationsForSession(parsed.data.referenceIds, parsed.data.email);
    res.json({ notifications });
  });

  app.post('/api/notifications/mark-read', (req, res) => {
    const parsed = MarkNotificationReadSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid notification request.' });
      return;
    }
    const updated = markNotificationRead(parsed.data.notificationId, parsed.data.email);
    res.json({ ok: updated });
  });

  // --- Admin Auth & Protected Management Routes ---

  app.get('/api/admin/status', (_req, res) => {
    res.json(getAdminAuthStatus());
  });

  app.post('/api/admin/bootstrap', (req, res) => {
    const status = getAdminAuthStatus();
    if (status.configured) {
      res.status(403).json({ error: 'Admin passcode is already configured.' });
      return;
    }
    const parsed = AdminPasscodeSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid passcode.' });
      return;
    }
    const created = bootstrapAdminPasscode(parsed.data.passcode);
    if (!created) {
      res.status(409).json({ error: 'Admin passcode was already initialized.' });
      return;
    }
    res.status(201).json({ token: signAdminToken() });
  });

  app.post('/api/admin/login', (req, res) => {
    const parsed = z.object({ passcode: z.string().min(1) }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Passcode is required.' });
      return;
    }
    if (!verifyAdminPasscode(parsed.data.passcode)) {
      res.status(401).json({ error: 'Incorrect admin passcode.' });
      return;
    }
    res.json({ token: signAdminToken() });
  });

  app.get('/api/admin/overview', requireAdminAuth, (_req, res) => {
    res.json({
      stats: getDashboardStats(),
      claims: getAdminClaims(),
      lostReports: getAdminLostReports(),
      foundItems: getAdminFoundItems(),
      proactiveAlerts: getAdminProactiveAlerts(),
      cameras: listLocalityCameras(),
      cameraSightings: listCameraSightings(),
      users: listUsersForAdmin(),
      activityLogs: listActivityLogs(60),
    });
  });

  app.patch('/api/admin/found-items/:id/approval', requireAdminAuth, async (req, res) => {
    const parsed = ReviewFoundApprovalSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid approval decision.' });
      return;
    }

    try {
      const item = reviewFoundItemApproval(
        req.params.id,
        parsed.data.decision,
        parsed.data.rejectionReason ?? null
      );

      logActivity({
        actorEmail: 'campus-admin',
        actorRole: 'admin',
        action: parsed.data.decision === 'approved' ? 'found_item_approved' : 'found_item_rejected',
        targetId: item.id,
        detail:
          parsed.data.decision === 'approved'
            ? `Approved found item "${item.name}" for public catalog & AI matching.`
            : `Rejected found item "${item.name}"${parsed.data.rejectionReason ? `: ${parsed.data.rejectionReason}` : '.'}`,
      });

      let watchlistMatchCount = 0;
      let notificationsDispatched = 0;

      if (parsed.data.decision === 'approved') {
        try {
          const activeReports = listActiveLostReportsForWatchlist();
          if (activeReports.length > 0 && process.env.GEMINI_API_KEY?.trim()) {
            const reverseMatches = await matchFoundItemAgainstLostReports(item, activeReports);
            const reportMap = new Map(activeReports.map((r) => [r.id, r]));

            for (const m of reverseMatches) {
              upsertProactiveAlert({
                lostReportId: m.lostReportId,
                foundItemId: item.id,
                matchScore: m.matchScore,
                explanation: m.explanation,
              });
              watchlistMatchCount += 1;

              const report = reportMap.get(m.lostReportId);
              const recipientEmail = report?.reporterContact?.trim();
              if (
                report &&
                recipientEmail &&
                recipientEmail.includes('@') &&
                !notificationExistsForMatch(report.id, item.id, recipientEmail)
              ) {
                const emailResult = await sendAvailabilityEmail({
                  toEmail: recipientEmail,
                  recipientName: report.reporterName,
                  lostReportId: report.id,
                  lostItemName: report.name,
                  foundItemId: item.id,
                  foundItemName: item.name,
                  foundLocation: item.location,
                  foundDate: item.foundDate,
                  matchScore: m.matchScore,
                  explanation: m.explanation,
                });

                insertNotification({
                  recipientEmail,
                  lostReportId: report.id,
                  foundItemId: item.id,
                  claimId: null,
                  title: `Possible Match Available: ${item.name}`,
                  message: `${item.name} (${item.id}) was approved at ${item.location} (${m.matchScore}/100 relevance) matching your missing report ${report.id}.`,
                  matchScore: m.matchScore,
                  emailStatus: emailResult.status,
                  emailDetail: emailResult.detail,
                });
                notificationsDispatched += 1;
              }
            }
          }
        } catch {
          // Non-fatal: item approval still succeeds even if AI watchlist pass errors
        }
      }

      if (item.reporterContact?.includes('@')) {
        const finderEmailResult = await sendFoundReportDecisionEmail({
          toEmail: item.reporterContact,
          recipientName: item.finderName,
          foundItemId: item.id,
          foundItemName: item.name,
          decision: parsed.data.decision,
          rejectionReason: parsed.data.rejectionReason ?? null,
        });
        insertNotification({
          recipientEmail: item.reporterContact,
          lostReportId: null,
          foundItemId: item.id,
          claimId: null,
          title:
            parsed.data.decision === 'approved'
              ? `Found Report Published: ${item.name}`
              : `Found Report Declined: ${item.name}`,
          message:
            parsed.data.decision === 'approved'
              ? `Your found-item report (${item.id}) was approved by campus staff and published for owner matching.`
              : `Your found-item report (${item.id}) was not published.${parsed.data.rejectionReason ? ` Reason: ${parsed.data.rejectionReason}` : ''}`,
          matchScore: null,
          emailStatus: finderEmailResult.status,
          emailDetail: finderEmailResult.detail,
        });
      }

      res.json({
        item,
        watchlistMatchCount,
        notificationsDispatched,
        stats: getDashboardStats(),
        foundItems: getAdminFoundItems(),
        proactiveAlerts: getAdminProactiveAlerts(),
        activityLogs: listActivityLogs(60),
      });
    } catch (err) {
      res.status(404).json({ error: err instanceof Error ? err.message : 'Found item not found.' });
    }
  });

  app.patch('/api/admin/users/:id/status', requireAdminAuth, (req, res) => {
    const parsed = UpdateUserStatusSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid user account status.' });
      return;
    }
    try {
      const updatedUser = updateUserStatus(req.params.id, parsed.data.status);
      logActivity({
        actorEmail: 'campus-admin',
        actorRole: 'admin',
        action: 'user_status_updated',
        targetId: updatedUser.id,
        detail: `Set account ${updatedUser.email} to ${parsed.data.status}.`,
      });
      res.json({
        user: updatedUser,
        users: listUsersForAdmin(),
        activityLogs: listActivityLogs(60),
      });
    } catch (err) {
      res.status(404).json({ error: err instanceof Error ? err.message : 'User not found.' });
    }
  });

  app.post('/api/admin/camera-sightings', requireAdminAuth, (req, res) => {
    const parsed = CreateCameraSightingSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid camera sighting details.' });
      return;
    }
    try {
      const sighting = insertCameraSighting({
        cameraId: parsed.data.cameraId,
        sightingDate: parsed.data.sightingDate,
        sightingTime: parsed.data.sightingTime,
        detectedObject: parsed.data.detectedObject,
        description: parsed.data.description,
        linkedFoundItemId: parsed.data.linkedFoundItemId ?? null,
      });
      logActivity({
        actorEmail: 'campus-admin',
        actorRole: 'admin',
        action: 'camera_sighting_logged',
        targetId: sighting.id,
        detail: `Logged camera sighting "${sighting.detectedObject}" on ${sighting.cameraName}.`,
      });
      res.status(201).json({
        sighting,
        cameraSightings: listCameraSightings(),
        activityLogs: listActivityLogs(60),
      });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to log camera sighting.' });
    }
  });

  app.patch('/api/admin/claims/:id', requireAdminAuth, async (req, res) => {
    const parsed = ReviewClaimSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid claim decision.' });
      return;
    }
    try {
      const reviewed = reviewClaim(
        req.params.id,
        parsed.data.decision,
        parsed.data.adminNotes ?? null
      );

      logActivity({
        actorEmail: 'campus-admin',
        actorRole: 'admin',
        action: parsed.data.decision === 'approved' ? 'claim_approved' : 'claim_rejected',
        targetId: req.params.id,
        detail: `${parsed.data.decision === 'approved' ? 'Approved' : 'Rejected'} claim for ${reviewed.foundItemName} (${reviewed.claimantEmail}).`,
      });

      const emailResult = await sendClaimDecisionEmail({
        toEmail: reviewed.claimantEmail,
        recipientName: reviewed.claimantName,
        claimId: req.params.id,
        foundItemId: reviewed.foundItemId,
        foundItemName: reviewed.foundItemName,
        foundLocation: reviewed.foundLocation,
        decision: parsed.data.decision,
        pickupCode: reviewed.pickupCode,
        adminNotes: parsed.data.adminNotes ?? null,
      });

      insertNotification({
        recipientEmail: reviewed.claimantEmail,
        lostReportId: null,
        foundItemId: reviewed.foundItemId,
        claimId: req.params.id,
        title:
          parsed.data.decision === 'approved'
            ? `Claim Approved: ${reviewed.foundItemName}`
            : `Claim Update: ${reviewed.foundItemName}`,
        message:
          parsed.data.decision === 'approved'
            ? `Your claim (${req.params.id}) was approved. Pickup Code: ${reviewed.pickupCode} at ${reviewed.foundLocation}.`
            : `Your claim (${req.params.id}) could not be approved.`,
        matchScore: null,
        emailStatus: emailResult.status,
        emailDetail: emailResult.detail,
      });

      res.json({
        pickupCode: reviewed.pickupCode,
        emailStatus: emailResult.status,
        stats: getDashboardStats(),
        claims: getAdminClaims(),
        foundItems: getAdminFoundItems(),
        proactiveAlerts: getAdminProactiveAlerts(),
        activityLogs: listActivityLogs(60),
      });
    } catch (err) {
      res.status(404).json({ error: err instanceof Error ? err.message : 'Claim not found.' });
    }
  });

  app.post('/api/admin/claims/:id/complete-handover', requireAdminAuth, (req, res) => {
    const parsed = HandoverSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Pickup handshake code is required.' });
      return;
    }
    try {
      completeHandoverByPickupCode(req.params.id, parsed.data.pickupCode);
      logActivity({
        actorEmail: 'campus-admin',
        actorRole: 'admin',
        action: 'handover_completed',
        targetId: req.params.id,
        detail: 'Verified pickup handshake code and marked item returned.',
      });
      res.json({
        stats: getDashboardStats(),
        claims: getAdminClaims(),
        foundItems: getAdminFoundItems(),
        proactiveAlerts: getAdminProactiveAlerts(),
        activityLogs: listActivityLogs(60),
      });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Handover verification failed.' });
    }
  });

  app.patch('/api/admin/found-items/:id/status', requireAdminAuth, (req, res) => {
    const parsed = UpdateItemStatusSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid item status.' });
      return;
    }
    try {
      updateFoundItemStatus(req.params.id, parsed.data.status);
      logActivity({
        actorEmail: 'campus-admin',
        actorRole: 'admin',
        action: 'found_item_status_updated',
        targetId: req.params.id,
        detail: `Changed item status to ${parsed.data.status}.`,
      });
      res.json({
        stats: getDashboardStats(),
        foundItems: getAdminFoundItems(),
        claims: getAdminClaims(),
        proactiveAlerts: getAdminProactiveAlerts(),
        activityLogs: listActivityLogs(60),
      });
    } catch (err) {
      res.status(404).json({ error: err instanceof Error ? err.message : 'Item not found.' });
    }
  });

  app.delete('/api/admin/found-items/:id', requireAdminAuth, (req, res) => {
    try {
      deleteFoundItem(req.params.id);
      logActivity({
        actorEmail: 'campus-admin',
        actorRole: 'admin',
        action: 'found_item_deleted',
        targetId: req.params.id,
        detail: 'Removed found item record from catalog.',
      });
      res.json({
        stats: getDashboardStats(),
        foundItems: getAdminFoundItems(),
        claims: getAdminClaims(),
        proactiveAlerts: getAdminProactiveAlerts(),
        activityLogs: listActivityLogs(60),
      });
    } catch (err) {
      res.status(404).json({ error: err instanceof Error ? err.message : 'Item not found.' });
    }
  });

  app.patch('/api/admin/lost-reports/:id/status', requireAdminAuth, (req, res) => {
    const parsed = UpdateReportStatusSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid report status.' });
      return;
    }
    try {
      updateLostReportStatus(req.params.id, parsed.data.status);
      logActivity({
        actorEmail: 'campus-admin',
        actorRole: 'admin',
        action: 'lost_report_status_updated',
        targetId: req.params.id,
        detail: `Marked lost report as ${parsed.data.status}.`,
      });
      res.json({
        stats: getDashboardStats(),
        lostReports: getAdminLostReports(),
        proactiveAlerts: getAdminProactiveAlerts(),
        activityLogs: listActivityLogs(60),
      });
    } catch (err) {
      res.status(404).json({ error: err instanceof Error ? err.message : 'Report not found.' });
    }
  });

  // --- Vite Dev Middleware or Production Static Serving ---
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`FindIt AI server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start FindIt AI server:', err);
  process.exit(1);
});
