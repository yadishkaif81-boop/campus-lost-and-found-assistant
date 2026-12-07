export const ITEM_CATEGORIES = [
  'Mobile phones',
  'Laptops',
  'Bags',
  'Wallets',
  'ID cards',
  'Books',
  'Keys',
  'Watches',
  'Earphones',
  'Water bottles',
  'Documents',
  'Other',
] as const;

export type ItemCategory = (typeof ITEM_CATEGORIES)[number];

export const CAMPUS_LOCATIONS = [
  'Admin Block',
  'F Block',
  'Central Library',
  'Seminar Hall',
  'Pharmacy Department',
  'Law Department',
  'Management Block',
  'Canteen',
  'Computer Science Block',
  'Engineering Quad',
  'Science Hall',
  'Student Union',
  'Dining Commons',
  'Main Auditorium',
  'Campus Recreation Center',
  'North Residence Hall',
  'Hostel Complex',
  'Main Gate & Parking',
] as const;

export type CampusLocation = (typeof CAMPUS_LOCATIONS)[number];

export const ITEM_CONDITIONS = [
  'Like New',
  'Good',
  'Minor Wear',
  'Damaged',
] as const;

export type UserRole = 'student' | 'finder';
export type UserAccountStatus = 'active' | 'suspended';
export type FoundItemStatus = 'available' | 'claimed' | 'returned';
export type FoundApprovalStatus = 'pending' | 'approved' | 'rejected';
export type ClaimStatus = 'pending' | 'approved' | 'rejected';
export type LostReportStatus = 'active' | 'resolved';
export type ClaimRiskLevel = 'low_risk' | 'needs_review' | 'high_risk';
export type ClaimRecommendation =
  | 'approve_candidate'
  | 'request_in_person_id'
  | 'reject_likely_false';
export type EmailDispatchStatus = 'sent' | 'failed' | 'in_app_only';

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  collegeId: string | null;
  role: UserRole;
  contactInfo: string | null;
  status: UserAccountStatus;
  createdAt: string;
}

export interface PublicFoundItem {
  id: string;
  name: string;
  description: string;
  category: string;
  location: string;
  foundDate: string;
  foundTime?: string | null;
  color: string;
  approxSize?: string | null;
  brandOrModel?: string | null;
  itemCondition?: string | null;
  imageUrl: string | null;
  status: FoundItemStatus;
  approvalStatus?: FoundApprovalStatus;
  publicFinderContact?: string | null;
  hasHiddenVerification?: boolean;
  createdAt: string;
}

export interface AdminFoundItemRecord extends PublicFoundItem {
  approvalStatus: FoundApprovalStatus;
  finderName: string | null;
  reporterContact: string | null;
  shareContactPublicly: boolean;
  hiddenVerification: string | null;
  rejectionReason: string | null;
}

export interface DashboardStats {
  totalFoundItems: number;
  availableItems: number;
  returnedItems: number;
  activeLostReports: number;
  pendingClaims: number;
  watchlistAlerts: number;
  pendingFoundApprovals?: number;
}

export interface SemanticMatch {
  itemId: string;
  matchScore: number;
  confidence: 'high' | 'medium' | 'low';
  matchingClues: string[];
  differences: string[];
  explanation: string;
  item?: PublicFoundItem;
}

export interface SemanticMatchResponse {
  matches: SemanticMatch[];
  summary: string;
  warning: string;
}

export interface ClaimAntiScamAudit {
  verificationScore: number;
  riskLevel: ClaimRiskLevel;
  verifiedFacts: string[];
  suspiciousSignals: string[];
  recommendedAction: ClaimRecommendation;
  summary: string;
}

export interface AdminClaimRecord {
  id: string;
  foundItemId: string;
  foundItemName: string;
  foundItemLocation: string;
  foundItemDate: string;
  foundItemImageUrl: string | null;
  foundItemStatus: FoundItemStatus;
  hiddenVerification: string | null;
  claimantName: string;
  claimantEmail: string;
  claimantPhone: string | null;
  ownershipProof: string;
  status: ClaimStatus;
  adminNotes: string | null;
  pickupCode: string | null;
  aiVerificationScore: number | null;
  aiRiskLevel: ClaimRiskLevel | null;
  aiVerifiedFacts: string[];
  aiSuspiciousSignals: string[];
  aiRecommendation: ClaimRecommendation | null;
  aiSummary: string | null;
  competingClaimsCount: number;
  createdAt: string;
  reviewedAt: string | null;
}

export interface AdminLostReportRecord {
  id: string;
  userId?: string | null;
  name: string;
  description: string;
  category: string;
  location: string;
  lostDate: string;
  color: string;
  approxSize?: string | null;
  brand?: string | null;
  model?: string | null;
  uniqueMarks?: string | null;
  imageUrl: string | null;
  reporterName: string | null;
  reporterContact: string | null;
  contactInfo?: string | null;
  status: LostReportStatus;
  createdAt: string;
}

export interface ActivityLogRecord {
  id: string;
  actorEmail: string;
  actorRole: string;
  action: string;
  targetId: string | null;
  detail: string;
  createdAt: string;
}

export interface ProactiveAlertRecord {
  id: string;
  lostReportId: string;
  lostReportName: string;
  lostReportLocation: string;
  lostReportDate: string;
  reporterName: string | null;
  reporterContact: string | null;
  foundItemId: string;
  foundItemName: string;
  foundItemLocation: string;
  foundItemDate: string;
  foundItemImageUrl: string | null;
  matchScore: number;
  explanation: string;
  emailStatus: EmailDispatchStatus | null;
  emailDetail: string | null;
  createdAt: string;
}

export interface UserNotification {
  id: string;
  lostReportId: string | null;
  foundItemId: string | null;
  title: string;
  message: string;
  matchScore: number | null;
  emailStatus: EmailDispatchStatus;
  emailDetail: string | null;
  isRead: boolean;
  createdAt: string;
  foundItem?: PublicFoundItem | null;
}

export interface StudentPortalOverview {
  user: AuthUser;
  lostReports: AdminLostReportRecord[];
  foundSubmissions: AdminFoundItemRecord[];
  claims: Array<{
    id: string;
    foundItemId: string;
    foundItemName: string;
    foundItemLocation: string;
    foundItemDate: string;
    foundItemStatus: FoundItemStatus;
    status: ClaimStatus;
    adminNotes: string | null;
    pickupCode: string | null;
    createdAt: string;
    reviewedAt: string | null;
  }>;
  notifications: UserNotification[];
  watchlistAlerts: ProactiveAlertRecord[];
}

export type TrackLookupResponse =
  | {
      kind: 'lost_report';
      report: {
        id: string;
        name: string;
        category: string;
        location: string;
        lostDate: string;
        status: LostReportStatus;
        createdAt: string;
      };
      watchlistMatches: Array<{
        alertId: string;
        matchScore: number;
        explanation: string;
        createdAt: string;
        item: PublicFoundItem;
      }>;
      notifications: UserNotification[];
    }
  | {
      kind: 'claim';
      claim: {
        id: string;
        foundItemId: string;
        foundItemName: string;
        foundItemLocation: string;
        foundItemDate: string;
        foundItemStatus: FoundItemStatus;
        status: ClaimStatus;
        adminNotes: string | null;
        pickupCode: string | null;
        createdAt: string;
        reviewedAt: string | null;
      };
      notifications: UserNotification[];
    };

export interface LocalityCameraNode {
  id: string;
  locality: string;
  cameraName: string;
  zoneDetail: string;
  coverageNotes: string;
  status: 'online' | 'maintenance';
}

export interface CameraSightingRecord {
  id: string;
  cameraId: string;
  cameraName: string;
  locality: string;
  zoneDetail: string;
  sightingDate: string;
  sightingTime: string;
  detectedObject: string;
  description: string;
  linkedFoundItemId: string | null;
  createdAt: string;
}

export interface CameraSearchMatchResult {
  cameraId: string;
  cameraName: string;
  zoneDetail: string;
  sightingId: string | null;
  sighted: boolean;
  sightingDate: string | null;
  sightingTime: string | null;
  matchScore: number;
  observation: string;
  differences: string[];
  linkedFoundItem?: PublicFoundItem | null;
}

export interface CameraSearchResponse {
  locality: string;
  searchedDate: string;
  totalCamerasChecked: number;
  verdict: 'spotted_on_camera' | 'turned_in_nearby' | 'not_spotted';
  summary: string;
  notice: string;
  cameraResults: CameraSearchMatchResult[];
  nearbyFoundItems: PublicFoundItem[];
}


