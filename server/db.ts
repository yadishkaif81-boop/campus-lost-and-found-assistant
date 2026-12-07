import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type {
  ActivityLogRecord,
  AdminClaimRecord,
  AdminFoundItemRecord,
  AdminLostReportRecord,
  AuthUser,
  CameraSightingRecord,
  ClaimAntiScamAudit,
  ClaimRecommendation,
  ClaimRiskLevel,
  DashboardStats,
  EmailDispatchStatus,
  FoundApprovalStatus,
  FoundItemStatus,
  LocalityCameraNode,
  LostReportStatus,
  ProactiveAlertRecord,
  PublicFoundItem,
  StudentPortalOverview,
  TrackLookupResponse,
  UserAccountStatus,
  UserNotification,
  UserRole,
} from '../src/types/campus.ts';

const dataDir = path.resolve(process.cwd(), 'data');
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

const dbPath = path.join(dataDir, 'findit.db');
export const db = new DatabaseSync(dbPath);

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS found_items (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT NOT NULL,
    category TEXT NOT NULL,
    location TEXT NOT NULL,
    found_date TEXT NOT NULL,
    color TEXT NOT NULL,
    image_url TEXT,
    status TEXT NOT NULL DEFAULT 'available',
    reporter_contact TEXT,
    hidden_verification TEXT,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS lost_reports (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT NOT NULL,
    category TEXT NOT NULL,
    location TEXT NOT NULL,
    lost_date TEXT NOT NULL,
    color TEXT NOT NULL,
    image_data TEXT,
    reporter_name TEXT,
    reporter_contact TEXT,
    status TEXT NOT NULL DEFAULT 'active',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS claims (
    id TEXT PRIMARY KEY,
    found_item_id TEXT NOT NULL REFERENCES found_items(id) ON DELETE CASCADE,
    claimant_name TEXT NOT NULL,
    claimant_email TEXT NOT NULL,
    claimant_phone TEXT,
    ownership_proof TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending',
    admin_notes TEXT,
    pickup_code TEXT,
    ai_verification_score INTEGER,
    ai_risk_level TEXT,
    ai_verified_facts TEXT,
    ai_suspicious_signals TEXT,
    ai_recommendation TEXT,
    ai_summary TEXT,
    created_at TEXT NOT NULL,
    reviewed_at TEXT
  );

  CREATE TABLE IF NOT EXISTS proactive_alerts (
    id TEXT PRIMARY KEY,
    lost_report_id TEXT NOT NULL REFERENCES lost_reports(id) ON DELETE CASCADE,
    found_item_id TEXT NOT NULL REFERENCES found_items(id) ON DELETE CASCADE,
    match_score INTEGER NOT NULL,
    explanation TEXT NOT NULL,
    created_at TEXT NOT NULL,
    UNIQUE(lost_report_id, found_item_id)
  );

  CREATE TABLE IF NOT EXISTS notifications (
    id TEXT PRIMARY KEY,
    recipient_email TEXT NOT NULL,
    lost_report_id TEXT REFERENCES lost_reports(id) ON DELETE CASCADE,
    found_item_id TEXT REFERENCES found_items(id) ON DELETE CASCADE,
    claim_id TEXT REFERENCES claims(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    message TEXT NOT NULL,
    match_score INTEGER,
    email_status TEXT NOT NULL DEFAULT 'in_app_only',
    email_detail TEXT,
    is_read INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS admin_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS locality_cameras (
    id TEXT PRIMARY KEY,
    locality TEXT NOT NULL,
    camera_name TEXT NOT NULL,
    zone_detail TEXT NOT NULL,
    coverage_notes TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'online'
  );

  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    college_id TEXT,
    role TEXT NOT NULL DEFAULT 'student',
    contact_info TEXT,
    password_hash TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'active',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS activity_logs (
    id TEXT PRIMARY KEY,
    actor_email TEXT NOT NULL,
    actor_role TEXT NOT NULL,
    action TEXT NOT NULL,
    target_id TEXT,
    detail TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS camera_sightings (
    id TEXT PRIMARY KEY,
    camera_id TEXT NOT NULL REFERENCES locality_cameras(id) ON DELETE CASCADE,
    locality TEXT NOT NULL,
    sighting_date TEXT NOT NULL,
    sighting_time TEXT NOT NULL,
    detected_object TEXT NOT NULL,
    description TEXT NOT NULL,
    linked_found_item_id TEXT REFERENCES found_items(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL
  );
`);

function ensureColumn(table: string, column: string, definition: string): void {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
  if (!cols.some((c) => c.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

ensureColumn('found_items', 'hidden_verification', 'TEXT');
ensureColumn('found_items', 'approval_status', "TEXT NOT NULL DEFAULT 'approved'");
ensureColumn('found_items', 'approx_size', 'TEXT');
ensureColumn('found_items', 'brand_or_model', 'TEXT');
ensureColumn('found_items', 'found_time', 'TEXT');
ensureColumn('found_items', 'item_condition', 'TEXT');
ensureColumn('found_items', 'finder_name', 'TEXT');
ensureColumn('found_items', 'finder_user_id', 'TEXT');
ensureColumn('found_items', 'share_contact_publicly', 'INTEGER NOT NULL DEFAULT 0');
ensureColumn('found_items', 'rejection_reason', 'TEXT');

ensureColumn('lost_reports', 'user_id', 'TEXT');
ensureColumn('lost_reports', 'approx_size', 'TEXT');
ensureColumn('lost_reports', 'brand', 'TEXT');
ensureColumn('lost_reports', 'model', 'TEXT');
ensureColumn('lost_reports', 'unique_marks', 'TEXT');
ensureColumn('lost_reports', 'contact_info', 'TEXT');

ensureColumn('claims', 'pickup_code', 'TEXT');
ensureColumn('claims', 'ai_verification_score', 'INTEGER');
ensureColumn('claims', 'ai_risk_level', 'TEXT');
ensureColumn('claims', 'ai_verified_facts', 'TEXT');
ensureColumn('claims', 'ai_suspicious_signals', 'TEXT');
ensureColumn('claims', 'ai_recommendation', 'TEXT');
ensureColumn('claims', 'ai_summary', 'TEXT');

function formatDateOffset(daysAgo: number): string {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  return d.toISOString().slice(0, 10);
}

function seedDatabaseIfEmpty(): void {
  const countRow = db.prepare('SELECT COUNT(*) as count FROM found_items').get() as { count: number };
  if (countRow.count > 0) {
    const hiddenDefaults: Record<string, string> = {
      'FI-1042': 'Inside laptop sleeve has a yellow sticky note reading CS-310 Midterm; USB-C hub in bottom zip pocket.',
      'FI-1043': 'Engraved initials D.B. inside charging lid; left earbud mesh has tiny blue lint speck.',
      'FI-1044': 'Small dent near bottom rim and silver sharpie initials J.P. written underneath the base.',
      'FI-1045': 'Lockscreen wallpaper is a dark mountain ridge; serial ends in 94K2; matte black webcam slider attached.',
      'FI-1046': 'Inside case lid has optometrist stamp from Northside Optical and a folded parking stub.',
      'FI-1047': 'Smaller brass key is stamped 408B on the back; plastic RFID tag has a tiny white scratch on the corner.',
      'FI-1048': 'Name M. Alvarez written in faded ink inside the slide-on battery cover.',
      'FI-1049': 'Student ID ending in 4821 tucked in front pocket with campus bookstore receipt.',
    };
    const updateHidden = db.prepare(
      'UPDATE found_items SET hidden_verification = ? WHERE id = ? AND hidden_verification IS NULL'
    );
    for (const [id, secret] of Object.entries(hiddenDefaults)) {
      updateHidden.run(secret, id);
    }

    db.prepare(
      `UPDATE claims
       SET ai_verification_score = 94,
           ai_risk_level = 'low_risk',
           ai_verified_facts = ?,
           ai_suspicious_signals = '[]',
           ai_recommendation = 'approve_candidate',
           ai_summary = 'Claimant accurately described both the bottom rim dent and silver sharpie initials J.P. recorded in the hidden verification note.'
       WHERE id = 'CL-3001' AND ai_verification_score IS NULL`
    ).run(
      JSON.stringify([
        'Matches hidden bottom rim dent',
        'Matches hidden silver sharpie initials J.P. under base',
      ])
    );

    db.prepare(
      `UPDATE claims
       SET pickup_code = 'PK-4821EV'
       WHERE id = 'CL-3002' AND pickup_code IS NULL`
    ).run();

    db.prepare(
      `INSERT OR IGNORE INTO proactive_alerts (id, lost_report_id, found_item_id, match_score, explanation, created_at)
       SELECT 'PA-4001', 'LR-2001', 'FI-1042', 93,
              'Central Library black commuter backpack with padded laptop sleeve and blue keychain matches active lost report LR-2001.',
              datetime('now')
       WHERE EXISTS (SELECT 1 FROM lost_reports WHERE id = 'LR-2001')
         AND EXISTS (SELECT 1 FROM found_items WHERE id = 'FI-1042')`
    ).run();

    const notifCount = (db.prepare('SELECT COUNT(*) as count FROM notifications').get() as { count: number }).count;
    if (notifCount === 0) {
      db.prepare(
        `INSERT INTO notifications (id, recipient_email, lost_report_id, found_item_id, claim_id, title, message, match_score, email_status, email_detail, is_read, created_at)
         SELECT 'NT-5001', 'm.lin@campus.edu', 'LR-2001', 'FI-1042', NULL,
                'Possible Match Found: Black Commuter Laptop Backpack',
                'A Black Commuter Laptop Backpack (FI-1042) was logged at Central Library matching your missing item alert LR-2001.',
                93, 'in_app_only', 'In-app notification delivered.', 0, datetime('now')
         WHERE EXISTS (SELECT 1 FROM lost_reports WHERE id = 'LR-2001')
           AND EXISTS (SELECT 1 FROM found_items WHERE id = 'FI-1042')`
      ).run();
    }

    // Normalize legacy seeded categories to the 12 standardized categories
    db.exec(`
      UPDATE found_items SET category = 'Bags' WHERE category = 'Bags & Backpacks';
      UPDATE found_items SET category = 'Water bottles' WHERE category = 'Drinkware';
      UPDATE found_items SET category = 'Keys' WHERE category = 'Keys & IDs';
      UPDATE found_items SET category = 'Books' WHERE category = 'Books & Notes';
      UPDATE found_items SET category = 'Other' WHERE category = 'Eyewear & Accessories';
      UPDATE found_items SET category = 'Earphones' WHERE id = 'FI-1043' AND category = 'Electronics';
      UPDATE found_items SET category = 'Laptops' WHERE id = 'FI-1045' AND category = 'Electronics';
      UPDATE found_items SET category = 'Other' WHERE category = 'Electronics';

      UPDATE lost_reports SET category = 'Bags' WHERE category = 'Bags & Backpacks';
      UPDATE lost_reports SET category = 'Water bottles' WHERE category = 'Drinkware';
      UPDATE lost_reports SET category = 'Keys' WHERE category = 'Keys & IDs';
      UPDATE lost_reports SET category = 'Books' WHERE category = 'Books & Notes';
      UPDATE lost_reports SET category = 'Other' WHERE category = 'Eyewear & Accessories';
      UPDATE lost_reports SET category = 'Earphones' WHERE id = 'LR-2002' AND category = 'Electronics';
      UPDATE lost_reports SET category = 'Other' WHERE category = 'Electronics';

      UPDATE found_items SET approval_status = 'approved' WHERE approval_status IS NULL OR TRIM(approval_status) = '';
      UPDATE found_items SET image_url = '/src/assets/images/found_calculator_desk_1796633829107.jpg' WHERE id = 'FI-1048' AND (image_url IS NULL OR image_url = '');
      UPDATE found_items SET image_url = '/src/assets/images/found_notebook_pouch_1796633829701.jpg' WHERE id = 'FI-1049' AND (image_url IS NULL OR image_url = '');
    `);
    return;
  }

  const nowIso = new Date().toISOString();

  const sampleFoundItems = [
    {
      id: 'FI-1042',
      name: 'Black Commuter Laptop Backpack',
      description:
        'Black ballistic-nylon commuter backpack with a padded 15-inch laptop sleeve, front organizer pocket, mesh side bottle holder, and a small blue rubber campus keychain clipped to the front zipper.',
      category: 'Bags',
      location: 'Central Library',
      found_date: formatDateOffset(1),
      color: 'Black',
      image_url: '/src/assets/images/found_black_backpack_1796628639694.jpg',
      status: 'available',
      reporter_contact: 'library-desk@campus.edu',
      hidden_verification:
        'Inside laptop sleeve has a yellow sticky note reading CS-310 Midterm; USB-C hub in bottom zip pocket.',
      created_at: nowIso,
    },
    {
      id: 'FI-1043',
      name: 'Wireless Earbuds in Olive Silicone Case',
      description:
        'White wireless earbuds charging case enclosed in a matte olive-green silicone cover with a silver metal carabiner attached. Turned in after an afternoon lecture.',
      category: 'Earphones',
      location: 'Science Hall',
      found_date: formatDateOffset(1),
      color: 'Olive Green',
      image_url: '/src/assets/images/found_earbuds_case_1796628639812.jpg',
      status: 'available',
      reporter_contact: 'science-office@campus.edu',
      hidden_verification: 'Engraved initials D.B. inside charging lid; small scuff on hinge.',
      created_at: nowIso,
    },
    {
      id: 'FI-1044',
      name: 'Navy Insulated Stainless Water Bottle',
      description:
        '32oz matte navy blue insulated stainless steel bottle with a black wide-mouth loop cap and a circular green crest university sticker on the front.',
      category: 'Water bottles',
      location: 'Campus Recreation Center',
      found_date: formatDateOffset(2),
      color: 'Navy Blue',
      image_url: '/src/assets/images/found_insulated_bottle_1796628640621.jpg',
      status: 'available',
      reporter_contact: 'rec-frontdesk@campus.edu',
      hidden_verification:
        'Small dent near bottom rim and silver sharpie initials J.P. written underneath the base.',
      created_at: nowIso,
    },
    {
      id: 'FI-1045',
      name: 'Silver 14-Inch Laptop with Charcoal Felt Sleeve',
      description:
        'Silver aluminum 14-inch ultrabook found inside a dark charcoal felt protective sleeve with a small brown leather brand tab on the corner.',
      category: 'Laptops',
      location: 'Engineering Quad',
      found_date: formatDateOffset(2),
      color: 'Silver / Charcoal',
      image_url: '/src/assets/images/found_silver_laptop_1796628640624.jpg',
      status: 'available',
      reporter_contact: 'eng-lab@campus.edu',
      hidden_verification:
        'Lockscreen wallpaper is a dark mountain ridge; serial ends in 94K2; matte black webcam slider attached.',
      created_at: nowIso,
    },
    {
      id: 'FI-1046',
      name: 'Tortoiseshell Eyeglasses & Brown Leather Case',
      description:
        'Round tortoiseshell acetate prescription frames found together with a dark brown pebbled leather hard clamshell glasses case and tan microfiber cloth.',
      category: 'Other',
      location: 'Main Auditorium',
      found_date: formatDateOffset(3),
      color: 'Tortoiseshell / Brown',
      image_url: '/src/assets/images/found_glasses_case_1796628641234.jpg',
      status: 'available',
      reporter_contact: 'auditorium-staff@campus.edu',
      hidden_verification:
        'Inside case lid has optometrist stamp from Northside Optical and a folded parking stub.',
      created_at: nowIso,
    },
    {
      id: 'FI-1047',
      name: 'Dorm Keys & RFID Fob on Crimson Lanyard',
      description:
        'Set of two brass Yale keys and a black plastic RFID building access fob clipped to a woven crimson university lanyard.',
      category: 'Keys',
      location: 'North Residence Hall',
      found_date: formatDateOffset(3),
      color: 'Crimson / Brass',
      image_url: '/src/assets/images/found_keys_lanyard_1796628641935.jpg',
      status: 'available',
      reporter_contact: 'north-hall-ra@campus.edu',
      hidden_verification:
        'Smaller brass key is stamped 408B on the back; plastic RFID tag has a tiny white scratch on the corner.',
      created_at: nowIso,
    },
    {
      id: 'FI-1048',
      name: 'Graphing Calculator with Slide Cover',
      description:
        'Dark gray scientific graphing calculator with slide-on protective hard cover, left on a study table near the west cafe seating area.',
      category: 'Other',
      location: 'Student Union',
      found_date: formatDateOffset(4),
      color: 'Dark Gray',
      image_url: '/src/assets/images/found_calculator_desk_1796633829107.jpg',
      status: 'available',
      reporter_contact: 'union-info@campus.edu',
      hidden_verification: 'Name M. Alvarez written in faded ink inside the slide-on battery cover.',
      created_at: nowIso,
    },
    {
      id: 'FI-1049',
      name: 'Spiral Organic Chemistry Notebook & Pen Pouch',
      description:
        'Blue hardcover spiral notebook labeled with handwritten molecular diagrams inside, clipped together with a canvas zippered pen pouch.',
      category: 'Books',
      location: 'Dining Commons',
      found_date: formatDateOffset(5),
      color: 'Blue',
      image_url: '/src/assets/images/found_notebook_pouch_1796633829701.jpg',
      status: 'returned',
      reporter_contact: 'dining-lead@campus.edu',
      hidden_verification:
        'Student ID ending in 4821 tucked in front pocket with campus bookstore receipt.',
      created_at: nowIso,
    },
  ];

  const insertFound = db.prepare(`
    INSERT INTO found_items (id, name, description, category, location, found_date, color, image_url, status, approval_status, reporter_contact, hidden_verification, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'approved', ?, ?, ?)
  `);

  for (const item of sampleFoundItems) {
    insertFound.run(
      item.id,
      item.name,
      item.description,
      item.category,
      item.location,
      item.found_date,
      item.color,
      item.image_url,
      item.status,
      item.reporter_contact,
      item.hidden_verification,
      item.created_at
    );
  }

  const insertLost = db.prepare(`
    INSERT INTO lost_reports (id, name, description, category, location, lost_date, color, image_data, reporter_name, reporter_contact, status, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  insertLost.run(
    'LR-2001',
    'Black Laptop Backpack',
    'Left my dark laptop bag near the second-floor reading tables at the Central Library. Has a padded laptop pocket and a blue rubber tag.',
    'Bags',
    'Central Library',
    formatDateOffset(1),
    'Black',
    null,
    'Maya Lin',
    'm.lin@campus.edu',
    'active',
    nowIso
  );

  insertLost.run(
    'LR-2002',
    'Green Case Wireless Earbuds',
    'Misplaced wireless earbuds inside a sage or olive silicone sleeve with a silver hook after Chem 204.',
    'Earphones',
    'Science Hall',
    formatDateOffset(1),
    'Green',
    null,
    'Devon Brooks',
    'd.brooks@campus.edu',
    'active',
    nowIso
  );

  const insertClaim = db.prepare(`
    INSERT INTO claims (
      id, found_item_id, claimant_name, claimant_email, claimant_phone, ownership_proof,
      status, admin_notes, pickup_code, ai_verification_score, ai_risk_level,
      ai_verified_facts, ai_suspicious_signals, ai_recommendation, ai_summary,
      created_at, reviewed_at
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  insertClaim.run(
    'CL-3001',
    'FI-1044',
    'Jordan Patel',
    'j.patel@campus.edu',
    '555-0148',
    'There is a small dent near the bottom rim and my initials J.P. written in silver sharpie underneath the base.',
    'pending',
    null,
    null,
    94,
    'low_risk',
    JSON.stringify([
      'Matches hidden bottom rim dent',
      'Matches hidden silver sharpie initials J.P. under base',
    ]),
    JSON.stringify([]),
    'approve_candidate',
    'Claimant accurately described both the bottom rim dent and silver sharpie initials J.P. recorded in the hidden verification note.',
    nowIso,
    null
  );

  insertClaim.run(
    'CL-3002',
    'FI-1049',
    'Elena Vance',
    'e.vance@campus.edu',
    '555-0192',
    'Inside the front cover has my student ID ending in 4821 and a receipt from the campus bookstore dated last Tuesday.',
    'approved',
    'Verified student ID inside front cover at pickup desk.',
    'PK-4821EV',
    97,
    'low_risk',
    JSON.stringify(['Matches student ID ending in 4821', 'Matches bookstore receipt']),
    JSON.stringify([]),
    'approve_candidate',
    'Claimant verified non-public ID digits and bookstore receipt.',
    nowIso,
    nowIso
  );

  db.prepare(
    `INSERT OR IGNORE INTO proactive_alerts (id, lost_report_id, found_item_id, match_score, explanation, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(
    'PA-4001',
    'LR-2001',
    'FI-1042',
    93,
    'Central Library black commuter backpack with padded laptop sleeve and blue keychain matches active lost report LR-2001.',
    nowIso
  );

  db.prepare(
    `INSERT INTO notifications (id, recipient_email, lost_report_id, found_item_id, claim_id, title, message, match_score, email_status, email_detail, is_read, created_at)
     VALUES (?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, 0, ?)`
  ).run(
    'NT-5001',
    'm.lin@campus.edu',
    'LR-2001',
    'FI-1042',
    'Possible Match Found: Black Commuter Laptop Backpack',
    'A Black Commuter Laptop Backpack (FI-1042) was logged at Central Library matching your missing item alert LR-2001.',
    93,
    'in_app_only',
    'In-app notification delivered.',
    nowIso
  );
}

seedDatabaseIfEmpty();

function seedCameraDataIfEmpty(): void {
  const cameras: Array<{
    id: string;
    locality: string;
    camera_name: string;
    zone_detail: string;
    coverage_notes: string;
    status: 'online' | 'maintenance';
  }> = [
    { id: 'CAM-LIB-01', locality: 'Central Library', camera_name: 'Library Main Atrium Cam', zone_detail: 'Ground Floor Entrance & Turnstiles', coverage_notes: 'Covers main doors, check-in kiosk, and security desk drop-off counter.', status: 'online' },
    { id: 'CAM-LIB-02', locality: 'Central Library', camera_name: 'Reading Hall North Cam', zone_detail: '2nd Floor Quiet Study Tables & Stairwell', coverage_notes: 'Monitors study tables, power columns, and north staircase landing.', status: 'online' },
    { id: 'CAM-LIB-03', locality: 'Central Library', camera_name: 'Library Media & Poster Alcove', zone_detail: '1st Floor Group Project Pods', coverage_notes: 'Covers printing stations, plotter tables, and project workbenches.', status: 'online' },

    { id: 'CAM-ADM-01', locality: 'Admin Block', camera_name: 'Admin Reception Foyer Cam', zone_detail: 'Main Entrance & Accounts Counter', coverage_notes: 'Covers admission reception desk, waiting benches, and front doors.', status: 'online' },
    { id: 'CAM-ADM-02', locality: 'Admin Block', camera_name: 'Registrar & Exam Cell Corridor', zone_detail: '1st Floor Student Services Wing', coverage_notes: 'Monitors document submission windows and hallway seating.', status: 'online' },
    { id: 'CAM-ADM-03', locality: 'Admin Block', camera_name: 'Admin Block Courtyard Steps', zone_detail: 'East Porch & Ramp Access', coverage_notes: 'Covers outdoor steps, notice board alcove, and staff entry.', status: 'online' },

    { id: 'CAM-FBL-01', locality: 'F Block', camera_name: 'F Block Ground Lobby Cam', zone_detail: 'Main Stairwell & Lift Lobby', coverage_notes: 'Monitors elevator waiting bay, notice boards, and main corridor.', status: 'online' },
    { id: 'CAM-FBL-02', locality: 'F Block', camera_name: 'F Block 2nd Floor Lecture Wing', zone_detail: 'Rooms F-201 to F-208 Hallway', coverage_notes: 'Covers classroom exits, corridor lockers, and water cooler alcove.', status: 'online' },
    { id: 'CAM-FBL-03', locality: 'F Block', camera_name: 'F Block Lab Corridor Cam', zone_detail: '3rd Floor Computing & Project Wing', coverage_notes: 'Monitors lab entry doors and student seating benches.', status: 'online' },

    { id: 'CAM-SEM-01', locality: 'Seminar Hall', camera_name: 'Seminar Hall Foyer Cam', zone_detail: 'Registration Desk & Entrance Doors', coverage_notes: 'Covers registration tables, coat hooks, and outer foyer.', status: 'online' },
    { id: 'CAM-SEM-02', locality: 'Seminar Hall', camera_name: 'Seminar Hall Main Aisle Cam', zone_detail: 'Tiered Seating & Side Exit', coverage_notes: 'Monitors central seating aisle and side stairwell doors.', status: 'online' },
    { id: 'CAM-SEM-03', locality: 'Seminar Hall', camera_name: 'Podium & AV Control Alcove', zone_detail: 'Front Stage & Presenter Desk', coverage_notes: 'Covers speaker lectern, laptop HDMI station, and backstage hallway.', status: 'online' },

    { id: 'CAM-PHM-01', locality: 'Pharmacy Department', camera_name: 'Pharmacy Dept Atrium Cam', zone_detail: 'Ground Floor Entrance & Display Cases', coverage_notes: 'Covers main department doors, reception counter, and study benches.', status: 'online' },
    { id: 'CAM-PHM-02', locality: 'Pharmacy Department', camera_name: 'Pharmacology Lab Corridor', zone_detail: '2nd Floor Instrumentation & Wet Labs', coverage_notes: 'Monitors lab coat lockers, bag cubbies, and corridor entry.', status: 'online' },
    { id: 'CAM-PHM-03', locality: 'Pharmacy Department', camera_name: 'Pharmaceutics Seminar Wing', zone_detail: '1st Floor Faculty & Classroom Row', coverage_notes: 'Covers classroom doors, printing station, and stairwell landing.', status: 'online' },

    { id: 'CAM-LAW-01', locality: 'Law Department', camera_name: 'Law Block Moot Court Foyer', zone_detail: 'Ground Floor Moot Court Lobby', coverage_notes: 'Covers moot court doors, waiting lounge, and front reception.', status: 'online' },
    { id: 'CAM-LAW-02', locality: 'Law Department', camera_name: 'Law Reference Library Cam', zone_detail: '1st Floor Casebook Reading Room', coverage_notes: 'Monitors reading desks, bag shelves, and entrance gate.', status: 'online' },
    { id: 'CAM-LAW-03', locality: 'Law Department', camera_name: 'Legal Aid & Lecture Corridor', zone_detail: '2nd Floor Lecture Rooms L-201 to L-206', coverage_notes: 'Covers hallway benches and staircase landing.', status: 'online' },

    { id: 'CAM-MGT-01', locality: 'Management Block', camera_name: 'Management Atrium & Placement Cell', zone_detail: 'Ground Floor Lobby & Interview Pods', coverage_notes: 'Covers placement notice wall, reception desk, and lobby sofas.', status: 'online' },
    { id: 'CAM-MGT-02', locality: 'Management Block', camera_name: 'MBA Case Study Lounge Cam', zone_detail: '2nd Floor Syndicate Rooms', coverage_notes: 'Monitors group discussion tables and charging booths.', status: 'online' },
    { id: 'CAM-MGT-03', locality: 'Management Block', camera_name: 'Management Conference Corridor', zone_detail: '3rd Floor Executive Hallway', coverage_notes: 'Covers conference hall doors and elevator vestibule.', status: 'online' },

    { id: 'CAM-CNT-01', locality: 'Canteen', camera_name: 'Canteen Order & Pickup Counter', zone_detail: 'Main Food Stalls & Billing Queue', coverage_notes: 'Covers billing counter, tray pickup ledges, and main entry.', status: 'online' },
    { id: 'CAM-CNT-02', locality: 'Canteen', camera_name: 'Canteen Indoor Seating Hall', zone_detail: 'Central Tables & Beverage Bay', coverage_notes: 'Monitors indoor dining tables, charging pillar, and bag hooks.', status: 'online' },
    { id: 'CAM-CNT-03', locality: 'Canteen', camera_name: 'Canteen Veranda & Chai Kiosk', zone_detail: 'Outdoor Shaded Seating Lawn', coverage_notes: 'Covers outdoor benches, kiosk counter, and pathway toward blocks.', status: 'online' },

    { id: 'CAM-CSE-01', locality: 'Computer Science Block', camera_name: 'CS Block Main Lobby Cam', zone_detail: 'Ground Floor Innovation Atrium', coverage_notes: 'Covers front turnstiles, helpdesk, and seating pods.', status: 'online' },
    { id: 'CAM-CSE-02', locality: 'Computer Science Block', camera_name: 'Systems & AI Lab Corridor', zone_detail: '2nd Floor Server & Lab Wing', coverage_notes: 'Monitors lab entrances and hallway backpack lockers.', status: 'online' },
    { id: 'CAM-CSE-03', locality: 'Computer Science Block', camera_name: 'CS Student Lounge & Printer Bay', zone_detail: '3rd Floor Project Workspace', coverage_notes: 'Covers shared tables, whiteboard corner, and printer stand.', status: 'online' },

    { id: 'CAM-ENG-01', locality: 'Engineering Quad', camera_name: 'Fab Lab Corridor Cam', zone_detail: 'Robotics & Electronics Fabrication Wing', coverage_notes: 'Covers workbench hallway, locker cubbies, and soldering bay exit.', status: 'online' },
    { id: 'CAM-ENG-02', locality: 'Engineering Quad', camera_name: 'Engineering Courtyard East', zone_detail: 'Outdoor Benches & Walkway', coverage_notes: 'Monitors shaded concrete tables and walkway toward Lecture Hall B.', status: 'online' },
    { id: 'CAM-ENG-03', locality: 'Engineering Quad', camera_name: 'Senior Design Studio Cam', zone_detail: '3rd Floor Capstone Project Room', coverage_notes: 'Covers project storage shelves and studio door access.', status: 'online' },

    { id: 'CAM-SCI-01', locality: 'Science Hall', camera_name: 'Science Atrium South Cam', zone_detail: 'Main Lobby & Vending Alcove', coverage_notes: 'Covers seating pods and entrance toward Chemistry Wing.', status: 'online' },
    { id: 'CAM-SCI-02', locality: 'Science Hall', camera_name: 'Lecture Hall 204 Exit Cam', zone_detail: '2nd Floor Corridor', coverage_notes: 'Monitors tiered lecture room exits and hallway benches.', status: 'online' },
    { id: 'CAM-SCI-03', locality: 'Science Hall', camera_name: 'Bio Lab Locker Corridor', zone_detail: 'Ground Floor Lab Bay', coverage_notes: 'Covers lab coat hooks and student bag cubbies.', status: 'online' },

    { id: 'CAM-UNI-01', locality: 'Student Union', camera_name: 'Union Food Court West', zone_detail: 'Lower Level Booths & Charging Bar', coverage_notes: 'Monitors booth seating, charging counters, and north exit.', status: 'online' },
    { id: 'CAM-UNI-02', locality: 'Student Union', camera_name: 'Campus Plaza Entrance Cam', zone_detail: 'Main Revolving Doors', coverage_notes: 'Covers outdoor bike racks and main entry steps.', status: 'online' },
    { id: 'CAM-UNI-03', locality: 'Student Union', camera_name: 'Student Org Lounge Cam', zone_detail: '2nd Floor Meeting Rooms', coverage_notes: 'Monitors shared project tables and hallway lockers.', status: 'online' },

    { id: 'CAM-REC-01', locality: 'Campus Recreation Center', camera_name: 'Rec Check-In Desk Cam', zone_detail: 'Main Lobby & Card Scanner', coverage_notes: 'Covers hydration station, entry turnstiles, and front desk.', status: 'online' },
    { id: 'CAM-REC-02', locality: 'Campus Recreation Center', camera_name: 'Indoor Court Corridor', zone_detail: 'Basketball & Turf Bleachers', coverage_notes: 'Covers court side benches and gear cubbies.', status: 'online' },
    { id: 'CAM-REC-03', locality: 'Campus Recreation Center', camera_name: 'Locker Hallway North', zone_detail: 'Outside Men/Women Locker Entry', coverage_notes: 'Monitors water bottle refill area and hallway benches.', status: 'online' },

    { id: 'CAM-DIN-01', locality: 'Dining Commons', camera_name: 'Commons Tray Return Cam', zone_detail: 'Main Dining Exit', coverage_notes: 'Covers dish return belt and coat racks.', status: 'online' },
    { id: 'CAM-DIN-02', locality: 'Dining Commons', camera_name: 'Mezzanine Study Balcony', zone_detail: 'Upper Dining Tables', coverage_notes: 'Monitors corner study tables overlooking dining floor.', status: 'online' },
    { id: 'CAM-DIN-03', locality: 'Dining Commons', camera_name: 'Patio Walkway Cam', zone_detail: 'Outdoor Seating Terrace', coverage_notes: 'Covers umbrella tables and bike corral.', status: 'online' },

    { id: 'CAM-NRH-01', locality: 'North Residence Hall', camera_name: 'North Hall Lobby Desk Cam', zone_detail: 'Residence Check-In & Mailroom', coverage_notes: 'Covers parcel lockers, lobby sofas, and front entry.', status: 'online' },
    { id: 'CAM-NRH-02', locality: 'North Residence Hall', camera_name: '1st Floor Study Lounge Cam', zone_detail: 'Common Room & Printer Nook', coverage_notes: 'Monitors shared worktables and whiteboard wall.', status: 'online' },
    { id: 'CAM-NRH-03', locality: 'North Residence Hall', camera_name: 'Bicycle Courtyard Gate', zone_detail: 'East Side Access Gate', coverage_notes: 'Covers keycard gate and covered bike stalls.', status: 'online' },

    { id: 'CAM-HST-01', locality: 'Hostel Complex', camera_name: 'Hostel Warden Desk Cam', zone_detail: 'Main Security Gate & Parcel Desk', coverage_notes: 'Covers hostel entry gate, reception counter, and key board.', status: 'online' },
    { id: 'CAM-HST-02', locality: 'Hostel Complex', camera_name: 'Hostel Common Room Cam', zone_detail: 'Ground Floor TV & Study Lounge', coverage_notes: 'Monitors shared seating tables and vending corner.', status: 'online' },
    { id: 'CAM-HST-03', locality: 'Hostel Complex', camera_name: 'Hostel Mess & Walkway Cam', zone_detail: 'Dining Corridor & Bike Shed', coverage_notes: 'Covers mess entry steps and covered two-wheeler shed.', status: 'online' },

    { id: 'CAM-PRK-01', locality: 'Main Gate & Parking', camera_name: 'Main Campus Gate Booth Cam', zone_detail: 'Pedestrian Turnstile & Security Post', coverage_notes: 'Covers ID check lane, visitor desk, and shuttle stop.', status: 'online' },
    { id: 'CAM-PRK-02', locality: 'Main Gate & Parking', camera_name: 'Student Two-Wheeler Parking', zone_detail: 'Covered Bay A & Helmet Racks', coverage_notes: 'Monitors parking rows, helmet drop shelves, and exit lane.', status: 'online' },
    { id: 'CAM-PRK-03', locality: 'Main Gate & Parking', camera_name: 'Campus Bus & Shuttle Bay', zone_detail: 'Waiting Shelter & Benches', coverage_notes: 'Covers covered passenger shelter and main avenue walkway.', status: 'online' },

    { id: 'CAM-AUD-01', locality: 'Main Auditorium', camera_name: 'Auditorium Lobby Box Office', zone_detail: 'Main Foyer & Coat Check', coverage_notes: 'Covers foyer benches and main theater doors.', status: 'online' },
    { id: 'CAM-AUD-02', locality: 'Main Auditorium', camera_name: 'Orchestra Left Exit Cam', zone_detail: 'Lower Seating Aisle Exit', coverage_notes: 'Monitors side aisle stairs and emergency exit lobby.', status: 'online' },
    { id: 'CAM-AUD-03', locality: 'Main Auditorium', camera_name: 'Stage Back Hallway Cam', zone_detail: 'Presentation Prep Corridor', coverage_notes: 'Covers presenter staging tables and AV cart alcove.', status: 'online' },
  ];

  const insertCam = db.prepare(
    `INSERT OR IGNORE INTO locality_cameras (id, locality, camera_name, zone_detail, coverage_notes, status)
     VALUES (?, ?, ?, ?, ?, ?)`
  );
  for (const cam of cameras) {
    insertCam.run(cam.id, cam.locality, cam.camera_name, cam.zone_detail, cam.coverage_notes, cam.status);
  }

  const nowIso = new Date().toISOString();
  const sightings = [
    {
      id: 'CS-7001',
      camera_id: 'CAM-ENG-01',
      locality: 'Engineering Quad',
      sighting_date: formatDateOffset(0),
      sighting_time: '14:22',
      detected_object: 'Clear Plastic Robotics & Electronics Project Box',
      description:
        'Transparent hinged organizer box containing a microcontroller board, ultrasonic sensor module, breadboard, and colored jumper wires left unattended on workbench #4 near the soldering bay.',
      linked_found_item_id: null,
    },
    {
      id: 'CS-7002',
      camera_id: 'CAM-ENG-02',
      locality: 'Engineering Quad',
      sighting_date: formatDateOffset(1),
      sighting_time: '16:40',
      detected_object: 'Silver 14-inch Laptop in Charcoal Felt Sleeve',
      description:
        'Person left a silver aluminum laptop inside a charcoal felt sleeve on concrete courtyard bench; staff member picked it up 12 minutes later for Engineering Desk intake.',
      linked_found_item_id: 'FI-1045',
    },
    {
      id: 'CS-7003',
      camera_id: 'CAM-LIB-01',
      locality: 'Central Library',
      sighting_date: formatDateOffset(1),
      sighting_time: '18:05',
      detected_object: 'Black Commuter Laptop Backpack with Blue Keychain',
      description:
        'Black nylon backpack with padded laptop compartment and small blue rubber keychain spotted beside ground floor turnstile kiosk before being handed to Library Front Desk.',
      linked_found_item_id: 'FI-1042',
    },
    {
      id: 'CS-7004',
      camera_id: 'CAM-LIB-03',
      locality: 'Central Library',
      sighting_date: formatDateOffset(0),
      sighting_time: '11:48',
      detected_object: 'Black Telescoping Capstone Poster Tube & Spiral Project Binder',
      description:
        'Matte black cylindrical drafting/poster carrying tube with shoulder strap and spiral-bound architecture design binder seen resting under plotter table #2.',
      linked_found_item_id: null,
    },
    {
      id: 'CS-7005',
      camera_id: 'CAM-SCI-02',
      locality: 'Science Hall',
      sighting_date: formatDateOffset(1),
      sighting_time: '15:15',
      detected_object: 'Olive Silicone Earbuds Case with Carabiner',
      description:
        'Small olive-green silicone earbuds case with silver clip dropped near Lecture Hall 204 bench and turned in to Science Office.',
      linked_found_item_id: 'FI-1043',
    },
    {
      id: 'CS-7006',
      camera_id: 'CAM-REC-01',
      locality: 'Campus Recreation Center',
      sighting_date: formatDateOffset(2),
      sighting_time: '19:10',
      detected_object: 'Matte Navy Insulated Water Bottle',
      description:
        'Navy blue stainless steel water bottle with circular green university crest sticker left at hydration refill counter.',
      linked_found_item_id: 'FI-1044',
    },
    {
      id: 'CS-7007',
      camera_id: 'CAM-AUD-02',
      locality: 'Main Auditorium',
      sighting_date: formatDateOffset(2),
      sighting_time: '20:30',
      detected_object: 'Dark Brown Glasses Case',
      description:
        'Hard dark brown leather-textured glasses case retrieved from aisle row G after evening symposium.',
      linked_found_item_id: 'FI-1046',
    },
    {
      id: 'CS-7008',
      camera_id: 'CAM-DIN-02',
      locality: 'Dining Commons',
      sighting_date: formatDateOffset(1),
      sighting_time: '13:05',
      detected_object: 'Graphing Calculator with Slide Cover',
      description:
        'Black scientific graphing calculator left beside corner power outlet on mezzanine study balcony.',
      linked_found_item_id: 'FI-1048',
    },
    {
      id: 'CS-7009',
      camera_id: 'CAM-UNI-01',
      locality: 'Student Union',
      sighting_date: formatDateOffset(1),
      sighting_time: '17:20',
      detected_object: 'Yellow Lanyard with Keys and RFID Card',
      description:
        'University lanyard with brass keys and white proximity access card spotted near charging bar booth #3.',
      linked_found_item_id: 'FI-1047',
    },
    {
      id: 'CS-7010',
      camera_id: 'CAM-CNT-02',
      locality: 'Canteen',
      sighting_date: formatDateOffset(0),
      sighting_time: '13:15',
      detected_object: 'Black Leather Wallet & Student ID',
      description:
        'Slim bifold black wallet spotted beside charging pillar table #5 in the indoor canteen seating hall before being handed to counter staff.',
      linked_found_item_id: null,
    },
    {
      id: 'CS-7011',
      camera_id: 'CAM-FBL-02',
      locality: 'F Block',
      sighting_date: formatDateOffset(0),
      sighting_time: '11:30',
      detected_object: 'Silver Stainless Bottle & Spiral Notebook',
      description:
        'Insulated silver flask and blue spiral notebook left on bench outside Room F-204 during lecture change.',
      linked_found_item_id: null,
    },
    {
      id: 'CS-7012',
      camera_id: 'CAM-SEM-03',
      locality: 'Seminar Hall',
      sighting_date: formatDateOffset(0),
      sighting_time: '15:40',
      detected_object: 'USB-C Multiport Adapter & Wireless Presenter',
      description:
        'Space-gray USB-C HDMI hub and black presentation clicker left on the front podium after afternoon guest talk.',
      linked_found_item_id: null,
    },
    {
      id: 'CS-7013',
      camera_id: 'CAM-PHM-02',
      locality: 'Pharmacy Department',
      sighting_date: formatDateOffset(0),
      sighting_time: '16:10',
      detected_object: 'White Lab Coat & Black Safety Goggles Pouch',
      description:
        'Folded white lab coat with zippered black eyewear pouch left near Pharmacology Lab locker #14.',
      linked_found_item_id: null,
    },
    {
      id: 'CS-7014',
      camera_id: 'CAM-LAW-02',
      locality: 'Law Department',
      sighting_date: formatDateOffset(0),
      sighting_time: '14:05',
      detected_object: 'Tan Legal Casebook Folio & Fountain Pen',
      description:
        'Tan zippered document folio containing annotated case briefs left at desk #6 in the Law Reference Library.',
      linked_found_item_id: null,
    },
    {
      id: 'CS-7015',
      camera_id: 'CAM-MGT-02',
      locality: 'Management Block',
      sighting_date: formatDateOffset(0),
      sighting_time: '17:00',
      detected_object: 'Charcoal Laptop Sleeve & Power Adapter',
      description:
        'Charcoal 14-inch laptop sleeve with white 65W charger left in MBA Case Study Lounge booth #2.',
      linked_found_item_id: null,
    },
    {
      id: 'CS-7016',
      camera_id: 'CAM-ADM-02',
      locality: 'Admin Block',
      sighting_date: formatDateOffset(0),
      sighting_time: '12:25',
      detected_object: 'Clear Document Folder with Fee Receipts',
      description:
        'Transparent snap-button folder left on hallway seating outside the Registrar & Exam Cell counter.',
      linked_found_item_id: null,
    },
  ];

  const insertSighting = db.prepare(
    `INSERT OR IGNORE INTO camera_sightings
       (id, camera_id, locality, sighting_date, sighting_time, detected_object, description, linked_found_item_id, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  for (const s of sightings) {
    let linkedId = s.linked_found_item_id;
    if (linkedId) {
      const exists = db.prepare('SELECT 1 FROM found_items WHERE id = ?').get(linkedId);
      if (!exists) linkedId = null;
    }
    insertSighting.run(
      s.id,
      s.camera_id,
      s.locality,
      s.sighting_date,
      s.sighting_time,
      s.detected_object,
      s.description,
      linkedId,
      nowIso
    );
  }
}

seedCameraDataIfEmpty();

export function nextId(
  prefix: string,
  table:
    | 'found_items'
    | 'lost_reports'
    | 'claims'
    | 'proactive_alerts'
    | 'notifications'
    | 'camera_sightings'
    | 'users'
    | 'activity_logs'
): string {
  const base =
    prefix === 'FI'
      ? 1050
      : prefix === 'LR'
        ? 2010
        : prefix === 'CL'
          ? 3010
          : prefix === 'PA'
            ? 4010
            : prefix === 'CS'
              ? 7010
              : prefix === 'US'
                ? 8010
                : prefix === 'AL'
                  ? 9010
                  : 5010;
  const row = db.prepare(`SELECT COUNT(*) as count FROM ${table}`).get() as { count: number };
  const suffix = crypto.randomBytes(2).toString('hex').toUpperCase();
  return `${prefix}-${base + row.count}-${suffix}`;
}

export function getDashboardStats(): DashboardStats {
  const totalFound = (
    db.prepare("SELECT COUNT(*) as count FROM found_items WHERE approval_status = 'approved'").get() as {
      count: number;
    }
  ).count;
  const availableItems = (
    db
      .prepare("SELECT COUNT(*) as count FROM found_items WHERE status = 'available' AND approval_status = 'approved'")
      .get() as { count: number }
  ).count;
  const returnedItems = (
    db
      .prepare("SELECT COUNT(*) as count FROM found_items WHERE status = 'returned' AND approval_status = 'approved'")
      .get() as { count: number }
  ).count;
  const activeLostReports = (
    db.prepare("SELECT COUNT(*) as count FROM lost_reports WHERE status = 'active'").get() as { count: number }
  ).count;
  const pendingClaims = (
    db.prepare("SELECT COUNT(*) as count FROM claims WHERE status = 'pending'").get() as { count: number }
  ).count;
  const pendingFoundApprovals = (
    db.prepare("SELECT COUNT(*) as count FROM found_items WHERE approval_status = 'pending'").get() as {
      count: number;
    }
  ).count;
  const watchlistAlerts = (
    db
      .prepare(
        `SELECT COUNT(*) as count
         FROM proactive_alerts pa
         JOIN lost_reports lr ON lr.id = pa.lost_report_id
         JOIN found_items fi ON fi.id = pa.found_item_id
         WHERE lr.status = 'active' AND fi.status = 'available' AND fi.approval_status = 'approved'`
      )
      .get() as { count: number }
  ).count;

  return {
    totalFoundItems: totalFound,
    availableItems,
    returnedItems,
    activeLostReports,
    pendingClaims,
    watchlistAlerts,
    pendingFoundApprovals,
  };
}

export function listPublicFoundItems(filters?: {
  category?: string;
  location?: string;
  status?: string;
  dateRange?: string;
  search?: string;
  sort?: string;
}): PublicFoundItem[] {
  const clauses: string[] = ["approval_status = 'approved'"];
  const params: string[] = [];

  if (filters?.category && filters.category !== 'All') {
    clauses.push('category = ?');
    params.push(filters.category);
  }
  if (filters?.location && filters.location !== 'All') {
    clauses.push('location = ?');
    params.push(filters.location);
  }
  if (filters?.status && filters.status !== 'all') {
    clauses.push('status = ?');
    params.push(filters.status);
  }
  if (filters?.dateRange && filters.dateRange !== 'all') {
    const days = filters.dateRange === 'today' ? 0 : filters.dateRange === '7d' ? 7 : 30;
    clauses.push('found_date >= ?');
    params.push(formatDateOffset(days));
  }
  if (filters?.search && filters.search.trim()) {
    const q = `%${filters.search.trim()}%`;
    clauses.push(
      '(name LIKE ? OR description LIKE ? OR color LIKE ? OR location LIKE ? OR brand_or_model LIKE ? OR id LIKE ?)'
    );
    params.push(q, q, q, q, q, q);
  }

  const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
  const orderSql =
    filters?.sort === 'oldest' ? 'ORDER BY found_date ASC, created_at ASC' : 'ORDER BY found_date DESC, created_at DESC';

  const rows = db
    .prepare(
      `SELECT id, name, description, category, location, found_date, found_time, color,
              approx_size, brand_or_model, item_condition, image_url, status, approval_status,
              share_contact_publicly, reporter_contact,
              CASE WHEN hidden_verification IS NOT NULL AND TRIM(hidden_verification) != '' THEN 1 ELSE 0 END as has_hidden,
              created_at
       FROM found_items
       ${whereSql}
       ${orderSql}`
    )
    .all(...params) as Array<{
    id: string;
    name: string;
    description: string;
    category: string;
    location: string;
    found_date: string;
    found_time: string | null;
    color: string;
    approx_size: string | null;
    brand_or_model: string | null;
    item_condition: string | null;
    image_url: string | null;
    status: FoundItemStatus;
    approval_status: FoundApprovalStatus;
    share_contact_publicly: number;
    reporter_contact: string | null;
    has_hidden: number;
    created_at: string;
  }>;

  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    description: row.description,
    category: row.category,
    location: row.location,
    foundDate: row.found_date,
    foundTime: row.found_time,
    color: row.color,
    approxSize: row.approx_size,
    brandOrModel: row.brand_or_model,
    itemCondition: row.item_condition,
    imageUrl: row.image_url,
    status: row.status,
    approvalStatus: row.approval_status,
    publicFinderContact: row.share_contact_publicly === 1 ? row.reporter_contact : null,
    hasHiddenVerification: row.has_hidden === 1,
    createdAt: row.created_at,
  }));
}

export function listAvailableFoundItemsForMatching(): PublicFoundItem[] {
  return listPublicFoundItems({ status: 'available' });
}

export function getFoundItemInternal(itemId: string): {
  id: string;
  name: string;
  description: string;
  category: string;
  location: string;
  foundDate: string;
  color: string;
  approxSize: string | null;
  brandOrModel: string | null;
  itemCondition: string | null;
  status: FoundItemStatus;
  approvalStatus: FoundApprovalStatus;
  hiddenVerification: string | null;
  finderName: string | null;
  reporterContact: string | null;
} | null {
  const row = db
    .prepare(
      `SELECT id, name, description, category, location, found_date, color, approx_size, brand_or_model,
              item_condition, status, approval_status, hidden_verification, finder_name, reporter_contact
       FROM found_items
       WHERE id = ?`
    )
    .get(itemId) as
    | {
        id: string;
        name: string;
        description: string;
        category: string;
        location: string;
        found_date: string;
        color: string;
        approx_size: string | null;
        brand_or_model: string | null;
        item_condition: string | null;
        status: FoundItemStatus;
        approval_status: FoundApprovalStatus;
        hidden_verification: string | null;
        finder_name: string | null;
        reporter_contact: string | null;
      }
    | undefined;

  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    category: row.category,
    location: row.location,
    foundDate: row.found_date,
    color: row.color,
    approxSize: row.approx_size,
    brandOrModel: row.brand_or_model,
    itemCondition: row.item_condition,
    status: row.status,
    approvalStatus: row.approval_status,
    hiddenVerification: row.hidden_verification,
    finderName: row.finder_name,
    reporterContact: row.reporter_contact,
  };
}

export function insertFoundItem(input: {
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
  finderName?: string | null;
  finderUserId?: string | null;
  reporterContact: string | null;
  shareContactPublicly?: boolean;
  hiddenVerification: string | null;
}): AdminFoundItemRecord {
  const id = nextId('FI', 'found_items');
  const createdAt = new Date().toISOString();
  const shareFlag = input.shareContactPublicly ? 1 : 0;

  db.prepare(
    `INSERT INTO found_items (
       id, name, description, category, location, found_date, found_time, color,
       approx_size, brand_or_model, item_condition, image_url, status, approval_status,
       finder_name, finder_user_id, reporter_contact, share_contact_publicly, hidden_verification, created_at
     )
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'available', 'pending', ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    input.name,
    input.description,
    input.category,
    input.location,
    input.foundDate,
    input.foundTime ?? null,
    input.color,
    input.approxSize ?? null,
    input.brandOrModel ?? null,
    input.itemCondition ?? null,
    input.imageUrl,
    input.finderName ?? null,
    input.finderUserId ?? null,
    input.reporterContact,
    shareFlag,
    input.hiddenVerification,
    createdAt
  );

  return {
    id,
    name: input.name,
    description: input.description,
    category: input.category,
    location: input.location,
    foundDate: input.foundDate,
    foundTime: input.foundTime ?? null,
    color: input.color,
    approxSize: input.approxSize ?? null,
    brandOrModel: input.brandOrModel ?? null,
    itemCondition: input.itemCondition ?? null,
    imageUrl: input.imageUrl,
    status: 'available',
    approvalStatus: 'pending',
    finderName: input.finderName ?? null,
    reporterContact: input.reporterContact,
    shareContactPublicly: shareFlag === 1,
    publicFinderContact: shareFlag === 1 ? input.reporterContact : null,
    hiddenVerification: input.hiddenVerification,
    hasHiddenVerification: Boolean(input.hiddenVerification?.trim()),
    rejectionReason: null,
    createdAt,
  };
}

export function insertLostReport(input: {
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
  imageData: string | null;
  reporterName: string | null;
  reporterContact: string | null;
  contactInfo?: string | null;
}): { id: string; createdAt: string } {
  const id = nextId('LR', 'lost_reports');
  const createdAt = new Date().toISOString();

  db.prepare(
    `INSERT INTO lost_reports (
       id, user_id, name, description, category, location, lost_date, color,
       approx_size, brand, model, unique_marks, image_data, reporter_name, reporter_contact, contact_info,
       status, created_at
     )
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?)`
  ).run(
    id,
    input.userId ?? null,
    input.name,
    input.description,
    input.category,
    input.location,
    input.lostDate,
    input.color,
    input.approxSize ?? null,
    input.brand ?? null,
    input.model ?? null,
    input.uniqueMarks ?? null,
    input.imageData,
    input.reporterName,
    input.reporterContact,
    input.contactInfo ?? null,
    createdAt
  );

  return { id, createdAt };
}

export function listActiveLostReportsForWatchlist(): Array<{
  id: string;
  name: string;
  description: string;
  category: string;
  location: string;
  lostDate: string;
  color: string;
  approxSize: string | null;
  brand: string | null;
  model: string | null;
  uniqueMarks: string | null;
  reporterName: string | null;
  reporterContact: string | null;
}> {
  const rows = db
    .prepare(
      `SELECT id, name, description, category, location, lost_date, color,
              approx_size, brand, model, unique_marks, reporter_name, reporter_contact
       FROM lost_reports
       WHERE status = 'active'
       ORDER BY created_at DESC`
    )
    .all() as Array<{
    id: string;
    name: string;
    description: string;
    category: string;
    location: string;
    lost_date: string;
    color: string;
    approx_size: string | null;
    brand: string | null;
    model: string | null;
    unique_marks: string | null;
    reporter_name: string | null;
    reporter_contact: string | null;
  }>;

  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    description: r.description,
    category: r.category,
    location: r.location,
    lostDate: r.lost_date,
    color: r.color,
    approxSize: r.approx_size,
    brand: r.brand,
    model: r.model,
    uniqueMarks: r.unique_marks,
    reporterName: r.reporter_name,
    reporterContact: r.reporter_contact,
  }));
}

export function upsertProactiveAlert(input: {
  lostReportId: string;
  foundItemId: string;
  matchScore: number;
  explanation: string;
}): void {
  const id = nextId('PA', 'proactive_alerts');
  const createdAt = new Date().toISOString();
  db.prepare(
    `INSERT INTO proactive_alerts (id, lost_report_id, found_item_id, match_score, explanation, created_at)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(lost_report_id, found_item_id) DO UPDATE SET
       match_score = excluded.match_score,
       explanation = excluded.explanation`
  ).run(id, input.lostReportId, input.foundItemId, input.matchScore, input.explanation, createdAt);
}

export function notificationExistsForMatch(
  lostReportId: string,
  foundItemId: string,
  recipientEmail: string
): boolean {
  const row = db
    .prepare(
      `SELECT id FROM notifications
       WHERE lost_report_id = ? AND found_item_id = ? AND LOWER(recipient_email) = LOWER(?)`
    )
    .get(lostReportId, foundItemId, recipientEmail.trim()) as { id: string } | undefined;
  return Boolean(row);
}

export function insertNotification(input: {
  recipientEmail: string;
  lostReportId: string | null;
  foundItemId: string | null;
  claimId: string | null;
  title: string;
  message: string;
  matchScore: number | null;
  emailStatus: EmailDispatchStatus;
  emailDetail: string | null;
}): UserNotification {
  const id = nextId('NT', 'notifications');
  const createdAt = new Date().toISOString();

  db.prepare(
    `INSERT INTO notifications (id, recipient_email, lost_report_id, found_item_id, claim_id, title, message, match_score, email_status, email_detail, is_read, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`
  ).run(
    id,
    input.recipientEmail.trim().toLowerCase(),
    input.lostReportId,
    input.foundItemId,
    input.claimId,
    input.title,
    input.message,
    input.matchScore,
    input.emailStatus,
    input.emailDetail,
    createdAt
  );

  return {
    id,
    lostReportId: input.lostReportId,
    foundItemId: input.foundItemId,
    title: input.title,
    message: input.message,
    matchScore: input.matchScore,
    emailStatus: input.emailStatus,
    emailDetail: input.emailDetail,
    isRead: false,
    createdAt,
  };
}

export function getNotificationsForSession(referenceIds: string[], email: string): UserNotification[] {
  const normalizedEmail = email.trim().toLowerCase();
  const cleanRefs = referenceIds.map((r) => r.trim().toUpperCase()).filter(Boolean);
  if (cleanRefs.length === 0 || !normalizedEmail) return [];

  const placeholders = cleanRefs.map(() => '?').join(',');
  const rows = db
    .prepare(
      `SELECT n.id, n.lost_report_id, n.found_item_id, n.title, n.message, n.match_score,
              n.email_status, n.email_detail, n.is_read, n.created_at,
              fi.id as item_id, fi.name as item_name, fi.description as item_desc, fi.category as item_cat,
              fi.location as item_loc, fi.found_date as item_date, fi.color as item_color,
              fi.image_url as item_image, fi.status as item_status, fi.created_at as item_created_at
       FROM notifications n
       LEFT JOIN found_items fi ON fi.id = n.found_item_id
       WHERE LOWER(n.recipient_email) = ?
         AND (UPPER(n.lost_report_id) IN (${placeholders}) OR UPPER(n.claim_id) IN (${placeholders}))
       ORDER BY n.created_at DESC`
    )
    .all(normalizedEmail, ...cleanRefs, ...cleanRefs) as Array<{
    id: string;
    lost_report_id: string | null;
    found_item_id: string | null;
    title: string;
    message: string;
    match_score: number | null;
    email_status: EmailDispatchStatus;
    email_detail: string | null;
    is_read: number;
    created_at: string;
    item_id: string | null;
    item_name: string | null;
    item_desc: string | null;
    item_cat: string | null;
    item_loc: string | null;
    item_date: string | null;
    item_color: string | null;
    item_image: string | null;
    item_status: FoundItemStatus | null;
    item_created_at: string | null;
  }>;

  return rows.map((r) => ({
    id: r.id,
    lostReportId: r.lost_report_id,
    foundItemId: r.found_item_id,
    title: r.title,
    message: r.message,
    matchScore: r.match_score,
    emailStatus: r.email_status,
    emailDetail: r.email_detail,
    isRead: r.is_read === 1,
    createdAt: r.created_at,
    foundItem:
      r.item_id && r.item_name && r.item_desc && r.item_cat && r.item_loc && r.item_date && r.item_color && r.item_status && r.item_created_at
        ? {
            id: r.item_id,
            name: r.item_name,
            description: r.item_desc,
            category: r.item_cat,
            location: r.item_loc,
            foundDate: r.item_date,
            color: r.item_color,
            imageUrl: r.item_image,
            status: r.item_status,
            createdAt: r.item_created_at,
          }
        : null,
  }));
}

export function markNotificationRead(notificationId: string, email: string): boolean {
  const res = db
    .prepare('UPDATE notifications SET is_read = 1 WHERE id = ? AND LOWER(recipient_email) = LOWER(?)')
    .run(notificationId, email.trim());
  return res.changes > 0;
}

export function hasActiveClaimByEmail(foundItemId: string, claimantEmail: string): boolean {
  const row = db
    .prepare(
      `SELECT id FROM claims
       WHERE found_item_id = ? AND LOWER(claimant_email) = LOWER(?) AND status IN ('pending', 'approved')`
    )
    .get(foundItemId, claimantEmail.trim()) as { id: string } | undefined;
  return Boolean(row);
}

export function insertClaim(input: {
  foundItemId: string;
  claimantName: string;
  claimantEmail: string;
  claimantPhone: string | null;
  ownershipProof: string;
  audit?: ClaimAntiScamAudit | null;
}): { id: string; createdAt: string } {
  const item = db
    .prepare('SELECT id, status, approval_status FROM found_items WHERE id = ?')
    .get(input.foundItemId) as { id: string; status: string; approval_status: string } | undefined;
  if (!item || item.approval_status !== 'approved') {
    throw new Error('Found item does not exist or is pending approval.');
  }
  if (item.status === 'returned') {
    throw new Error('This item has already been returned to its owner.');
  }
  if (hasActiveClaimByEmail(input.foundItemId, input.claimantEmail)) {
    throw new Error('An active claim from this email address already exists for this item.');
  }

  const id = nextId('CL', 'claims');
  const createdAt = new Date().toISOString();

  db.prepare(
    `INSERT INTO claims (
      id, found_item_id, claimant_name, claimant_email, claimant_phone, ownership_proof,
      status, admin_notes, pickup_code, ai_verification_score, ai_risk_level,
      ai_verified_facts, ai_suspicious_signals, ai_recommendation, ai_summary,
      created_at, reviewed_at
    )
     VALUES (?, ?, ?, ?, ?, ?, 'pending', NULL, NULL, ?, ?, ?, ?, ?, ?, ?, NULL)`
  ).run(
    id,
    input.foundItemId,
    input.claimantName,
    input.claimantEmail,
    input.claimantPhone,
    input.ownershipProof,
    input.audit ? input.audit.verificationScore : null,
    input.audit ? input.audit.riskLevel : null,
    input.audit ? JSON.stringify(input.audit.verifiedFacts) : null,
    input.audit ? JSON.stringify(input.audit.suspiciousSignals) : null,
    input.audit ? input.audit.recommendedAction : null,
    input.audit ? input.audit.summary : null,
    createdAt
  );

  return { id, createdAt };
}

function safeJsonArray(raw: string | null): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function getAdminClaims(): AdminClaimRecord[] {
  const rows = db
    .prepare(
      `SELECT
         c.id,
         c.found_item_id,
         f.name as found_item_name,
         f.location as found_item_location,
         f.found_date as found_item_date,
         f.image_url as found_item_image_url,
         f.status as found_item_status,
         f.hidden_verification as hidden_verification,
         c.claimant_name,
         c.claimant_email,
         c.claimant_phone,
         c.ownership_proof,
         c.status,
         c.admin_notes,
         c.pickup_code,
         c.ai_verification_score,
         c.ai_risk_level,
         c.ai_verified_facts,
         c.ai_suspicious_signals,
         c.ai_recommendation,
         c.ai_summary,
         (SELECT COUNT(*) FROM claims c2 WHERE c2.found_item_id = c.found_item_id AND c2.status != 'rejected') as competing_claims_count,
         c.created_at,
         c.reviewed_at
       FROM claims c
       JOIN found_items f ON f.id = c.found_item_id
       ORDER BY
         CASE c.status WHEN 'pending' THEN 0 WHEN 'approved' THEN 1 ELSE 2 END,
         c.created_at DESC`
    )
    .all() as Array<{
    id: string;
    found_item_id: string;
    found_item_name: string;
    found_item_location: string;
    found_item_date: string;
    found_item_image_url: string | null;
    found_item_status: FoundItemStatus;
    hidden_verification: string | null;
    claimant_name: string;
    claimant_email: string;
    claimant_phone: string | null;
    ownership_proof: string;
    status: 'pending' | 'approved' | 'rejected';
    admin_notes: string | null;
    pickup_code: string | null;
    ai_verification_score: number | null;
    ai_risk_level: ClaimRiskLevel | null;
    ai_verified_facts: string | null;
    ai_suspicious_signals: string | null;
    ai_recommendation: ClaimRecommendation | null;
    ai_summary: string | null;
    competing_claims_count: number;
    created_at: string;
    reviewed_at: string | null;
  }>;

  return rows.map((row) => ({
    id: row.id,
    foundItemId: row.found_item_id,
    foundItemName: row.found_item_name,
    foundItemLocation: row.found_item_location,
    foundItemDate: row.found_item_date,
    foundItemImageUrl: row.found_item_image_url,
    foundItemStatus: row.found_item_status,
    hiddenVerification: row.hidden_verification,
    claimantName: row.claimant_name,
    claimantEmail: row.claimant_email,
    claimantPhone: row.claimant_phone,
    ownershipProof: row.ownership_proof,
    status: row.status,
    adminNotes: row.admin_notes,
    pickupCode: row.pickup_code,
    aiVerificationScore: row.ai_verification_score,
    aiRiskLevel: row.ai_risk_level,
    aiVerifiedFacts: safeJsonArray(row.ai_verified_facts),
    aiSuspiciousSignals: safeJsonArray(row.ai_suspicious_signals),
    aiRecommendation: row.ai_recommendation,
    aiSummary: row.ai_summary,
    competingClaimsCount: row.competing_claims_count,
    createdAt: row.created_at,
    reviewedAt: row.reviewed_at,
  }));
}

export function getAdminLostReports(): AdminLostReportRecord[] {
  const rows = db
    .prepare(
      `SELECT id, user_id, name, description, category, location, lost_date, color,
              approx_size, brand, model, unique_marks, image_data, reporter_name, reporter_contact, contact_info,
              status, created_at
       FROM lost_reports
       ORDER BY CASE status WHEN 'active' THEN 0 ELSE 1 END, created_at DESC`
    )
    .all() as Array<{
    id: string;
    user_id: string | null;
    name: string;
    description: string;
    category: string;
    location: string;
    lost_date: string;
    color: string;
    approx_size: string | null;
    brand: string | null;
    model: string | null;
    unique_marks: string | null;
    image_data: string | null;
    reporter_name: string | null;
    reporter_contact: string | null;
    contact_info: string | null;
    status: LostReportStatus;
    created_at: string;
  }>;

  return rows.map((row) => ({
    id: row.id,
    userId: row.user_id,
    name: row.name,
    description: row.description,
    category: row.category,
    location: row.location,
    lostDate: row.lost_date,
    color: row.color,
    approxSize: row.approx_size,
    brand: row.brand,
    model: row.model,
    uniqueMarks: row.unique_marks,
    imageUrl: row.image_data,
    reporterName: row.reporter_name,
    reporterContact: row.reporter_contact,
    contactInfo: row.contact_info,
    status: row.status,
    createdAt: row.created_at,
  }));
}

export function getAdminProactiveAlerts(): ProactiveAlertRecord[] {
  const rows = db
    .prepare(
      `SELECT
         pa.id,
         pa.lost_report_id,
         lr.name as lost_report_name,
         lr.location as lost_report_location,
         lr.lost_date as lost_report_date,
         lr.reporter_name,
         lr.reporter_contact,
         pa.found_item_id,
         fi.name as found_item_name,
         fi.location as found_item_location,
         fi.found_date as found_item_date,
         fi.image_url as found_item_image_url,
         pa.match_score,
         pa.explanation,
         (SELECT email_status FROM notifications n WHERE n.lost_report_id = pa.lost_report_id AND n.found_item_id = pa.found_item_id ORDER BY n.created_at DESC LIMIT 1) as email_status,
         (SELECT email_detail FROM notifications n WHERE n.lost_report_id = pa.lost_report_id AND n.found_item_id = pa.found_item_id ORDER BY n.created_at DESC LIMIT 1) as email_detail,
         pa.created_at
       FROM proactive_alerts pa
       JOIN lost_reports lr ON lr.id = pa.lost_report_id
       JOIN found_items fi ON fi.id = pa.found_item_id
       WHERE lr.status = 'active' AND fi.status = 'available' AND fi.approval_status = 'approved'
       ORDER BY pa.match_score DESC, pa.created_at DESC`
    )
    .all() as Array<{
    id: string;
    lost_report_id: string;
    lost_report_name: string;
    lost_report_location: string;
    lost_report_date: string;
    reporter_name: string | null;
    reporter_contact: string | null;
    found_item_id: string;
    found_item_name: string;
    found_item_location: string;
    found_item_date: string;
    found_item_image_url: string | null;
    match_score: number;
    explanation: string;
    email_status: EmailDispatchStatus | null;
    email_detail: string | null;
    created_at: string;
  }>;

  return rows.map((r) => ({
    id: r.id,
    lostReportId: r.lost_report_id,
    lostReportName: r.lost_report_name,
    lostReportLocation: r.lost_report_location,
    lostReportDate: r.lost_report_date,
    reporterName: r.reporter_name,
    reporterContact: r.reporter_contact,
    foundItemId: r.found_item_id,
    foundItemName: r.found_item_name,
    foundItemLocation: r.found_item_location,
    foundItemDate: r.found_item_date,
    foundItemImageUrl: r.found_item_image_url,
    matchScore: r.match_score,
    explanation: r.explanation,
    emailStatus: r.email_status,
    emailDetail: r.email_detail,
    createdAt: r.created_at,
  }));
}

export function reviewClaim(
  claimId: string,
  decision: 'approved' | 'rejected',
  adminNotes: string | null
): {
  pickupCode: string | null;
  claimantEmail: string;
  claimantName: string;
  foundItemId: string;
  foundItemName: string;
  foundLocation: string;
} {
  const existing = db
    .prepare(
      `SELECT c.id, c.found_item_id, c.pickup_code, c.claimant_email, c.claimant_name,
              f.name as found_item_name, f.location as found_location
       FROM claims c
       JOIN found_items f ON f.id = c.found_item_id
       WHERE c.id = ?`
    )
    .get(claimId) as
    | {
        id: string;
        found_item_id: string;
        pickup_code: string | null;
        claimant_email: string;
        claimant_name: string;
        found_item_name: string;
        found_location: string;
      }
    | undefined;
  if (!existing) {
    throw new Error('Claim request not found.');
  }

  const reviewedAt = new Date().toISOString();
  const pickupCode =
    decision === 'approved'
      ? existing.pickup_code || `PK-${crypto.randomBytes(3).toString('hex').toUpperCase()}`
      : null;

  db.prepare(
    'UPDATE claims SET status = ?, admin_notes = ?, pickup_code = ?, reviewed_at = ? WHERE id = ?'
  ).run(decision, adminNotes, pickupCode, reviewedAt, claimId);

  if (decision === 'approved') {
    db.prepare("UPDATE found_items SET status = 'claimed' WHERE id = ? AND status = 'available'").run(
      existing.found_item_id
    );
  }

  return {
    pickupCode,
    claimantEmail: existing.claimant_email,
    claimantName: existing.claimant_name,
    foundItemId: existing.found_item_id,
    foundItemName: existing.found_item_name,
    foundLocation: existing.found_location,
  };
}

export function completeHandoverByPickupCode(claimId: string, pickupCodeInput: string): void {
  const claim = db
    .prepare('SELECT id, found_item_id, status, pickup_code FROM claims WHERE id = ?')
    .get(claimId) as
    | { id: string; found_item_id: string; status: string; pickup_code: string | null }
    | undefined;

  if (!claim) {
    throw new Error('Claim not found.');
  }
  if (claim.status !== 'approved' || !claim.pickup_code) {
    throw new Error('Claim must be approved before handover verification.');
  }

  const a = Buffer.from(pickupCodeInput.trim().toUpperCase());
  const b = Buffer.from(claim.pickup_code.toUpperCase());
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    throw new Error('Pickup handshake code does not match.');
  }

  db.prepare("UPDATE found_items SET status = 'returned' WHERE id = ?").run(claim.found_item_id);
}

export function lookupTrackRecord(referenceId: string, email: string): TrackLookupResponse | null {
  const ref = referenceId.trim().toUpperCase();
  const normalizedEmail = email.trim().toLowerCase();

  if (ref.startsWith('LR-')) {
    const report = db
      .prepare(
        `SELECT id, name, category, location, lost_date, status, reporter_contact, created_at
         FROM lost_reports
         WHERE UPPER(id) = ?`
      )
      .get(ref) as
      | {
          id: string;
          name: string;
          category: string;
          location: string;
          lost_date: string;
          status: LostReportStatus;
          reporter_contact: string | null;
          created_at: string;
        }
      | undefined;

    if (!report || !report.reporter_contact || report.reporter_contact.trim().toLowerCase() !== normalizedEmail) {
      return null;
    }

    const alerts = db
      .prepare(
        `SELECT pa.id as alert_id, pa.match_score, pa.explanation, pa.created_at as alert_created_at,
                fi.id, fi.name, fi.description, fi.category, fi.location, fi.found_date, fi.color, fi.image_url, fi.status, fi.created_at
         FROM proactive_alerts pa
         JOIN found_items fi ON fi.id = pa.found_item_id
         WHERE pa.lost_report_id = ? AND fi.status = 'available' AND fi.approval_status = 'approved'
         ORDER BY pa.match_score DESC`
      )
      .all(report.id) as Array<{
      alert_id: string;
      match_score: number;
      explanation: string;
      alert_created_at: string;
      id: string;
      name: string;
      description: string;
      category: string;
      location: string;
      found_date: string;
      color: string;
      image_url: string | null;
      status: FoundItemStatus;
      created_at: string;
    }>;

    return {
      kind: 'lost_report',
      report: {
        id: report.id,
        name: report.name,
        category: report.category,
        location: report.location,
        lostDate: report.lost_date,
        status: report.status,
        createdAt: report.created_at,
      },
      watchlistMatches: alerts.map((a) => ({
        alertId: a.alert_id,
        matchScore: a.match_score,
        explanation: a.explanation,
        createdAt: a.alert_created_at,
        item: {
          id: a.id,
          name: a.name,
          description: a.description,
          category: a.category,
          location: a.location,
          foundDate: a.found_date,
          color: a.color,
          imageUrl: a.image_url,
          status: a.status,
          createdAt: a.created_at,
        },
      })),
      notifications: getNotificationsForSession([report.id], normalizedEmail),
    };
  }

  if (ref.startsWith('CL-')) {
    const claim = db
      .prepare(
        `SELECT c.id, c.found_item_id, fi.name as found_item_name, fi.location as found_item_location,
                fi.found_date as found_item_date, fi.status as found_item_status,
                c.claimant_email, c.status, c.admin_notes, c.pickup_code, c.created_at, c.reviewed_at
         FROM claims c
         JOIN found_items fi ON fi.id = c.found_item_id
         WHERE UPPER(c.id) = ?`
      )
      .get(ref) as
      | {
          id: string;
          found_item_id: string;
          found_item_name: string;
          found_item_location: string;
          found_item_date: string;
          found_item_status: FoundItemStatus;
          claimant_email: string;
          status: 'pending' | 'approved' | 'rejected';
          admin_notes: string | null;
          pickup_code: string | null;
          created_at: string;
          reviewed_at: string | null;
        }
      | undefined;

    if (!claim || claim.claimant_email.trim().toLowerCase() !== normalizedEmail) {
      return null;
    }

    return {
      kind: 'claim',
      claim: {
        id: claim.id,
        foundItemId: claim.found_item_id,
        foundItemName: claim.found_item_name,
        foundItemLocation: claim.found_item_location,
        foundItemDate: claim.found_item_date,
        foundItemStatus: claim.found_item_status,
        status: claim.status,
        adminNotes: claim.admin_notes,
        pickupCode: claim.status === 'approved' ? claim.pickup_code : null,
        createdAt: claim.created_at,
        reviewedAt: claim.reviewed_at,
      },
      notifications: getNotificationsForSession([claim.id], normalizedEmail),
    };
  }

  return null;
}

export function getLostReportForRescan(
  reportId: string,
  email: string
): {
  id: string;
  name: string;
  description: string;
  category: string;
  location: string;
  lostDate: string;
  color: string;
  approxSize: string | null;
  brand: string | null;
  model: string | null;
  uniqueMarks: string | null;
  imageData: string | null;
} | null {
  const row = db
    .prepare(
      `SELECT id, name, description, category, location, lost_date, color,
              approx_size, brand, model, unique_marks, image_data, reporter_contact
       FROM lost_reports
       WHERE UPPER(id) = ?`
    )
    .get(reportId.trim().toUpperCase()) as
    | {
        id: string;
        name: string;
        description: string;
        category: string;
        location: string;
        lost_date: string;
        color: string;
        approx_size: string | null;
        brand: string | null;
        model: string | null;
        unique_marks: string | null;
        image_data: string | null;
        reporter_contact: string | null;
      }
    | undefined;

  if (!row || !row.reporter_contact || row.reporter_contact.trim().toLowerCase() !== email.trim().toLowerCase()) {
    return null;
  }

  return {
    id: row.id,
    name: row.name,
    description: row.description,
    category: row.category,
    location: row.location,
    lostDate: row.lost_date,
    color: row.color,
    approxSize: row.approx_size,
    brand: row.brand,
    model: row.model,
    uniqueMarks: row.unique_marks,
    imageData: row.image_data,
  };
}

export function updateFoundItemStatus(itemId: string, status: FoundItemStatus): void {
  const res = db.prepare('UPDATE found_items SET status = ? WHERE id = ?').run(status, itemId);
  if (res.changes === 0) {
    throw new Error('Found item not found.');
  }
}

export function deleteFoundItem(itemId: string): void {
  const res = db.prepare('DELETE FROM found_items WHERE id = ?').run(itemId);
  if (res.changes === 0) {
    throw new Error('Found item not found.');
  }
}

export function updateLostReportStatus(reportId: string, status: LostReportStatus): void {
  const res = db.prepare('UPDATE lost_reports SET status = ? WHERE id = ?').run(status, reportId);
  if (res.changes === 0) {
    throw new Error('Lost report not found.');
  }
}

// --- Admin Credential Management (scrypt salted hashes, env override) ---

export function getAdminAuthStatus(): { configured: boolean; source: 'env' | 'db' | 'none' } {
  const envPasscode = process.env.ADMIN_PASSCODE?.trim();
  if (envPasscode) {
    return { configured: true, source: 'env' };
  }
  const stored = db.prepare("SELECT value FROM admin_settings WHERE key = 'admin_passcode_hash'").get() as
    | { value: string }
    | undefined;
  if (stored?.value) {
    return { configured: true, source: 'db' };
  }
  return { configured: false, source: 'none' };
}

function hashPasscode(passcode: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(passcode, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPasscodeHash(passcode: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, hexKey] = parts;
  const keyBuf = Buffer.from(hexKey, 'hex');
  const derived = crypto.scryptSync(passcode, salt, 64);
  if (keyBuf.length !== derived.length) return false;
  return crypto.timingSafeEqual(keyBuf, derived);
}

export function bootstrapAdminPasscode(passcode: string): boolean {
  const envPasscode = process.env.ADMIN_PASSCODE?.trim();
  if (envPasscode) {
    return false;
  }
  const hashed = hashPasscode(passcode);
  const res = db
    .prepare("INSERT OR IGNORE INTO admin_settings (key, value) VALUES ('admin_passcode_hash', ?)")
    .run(hashed);
  return res.changes > 0;
}

export function verifyAdminPasscode(passcode: string): boolean {
  const envPasscode = process.env.ADMIN_PASSCODE?.trim();
  if (envPasscode) {
    const a = Buffer.from(passcode);
    const b = Buffer.from(envPasscode);
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  }
  const stored = db.prepare("SELECT value FROM admin_settings WHERE key = 'admin_passcode_hash'").get() as
    | { value: string }
    | undefined;
  if (!stored?.value) return false;
  return verifyPasscodeHash(passcode, stored.value);
}

// --- Locality Cameras & Sightings ---

export function listLocalityCameras(locality?: string): LocalityCameraNode[] {
  const rows =
    locality && locality !== 'All'
      ? (db
          .prepare(
            `SELECT id, locality, camera_name, zone_detail, coverage_notes, status
             FROM locality_cameras
             WHERE locality = ?
             ORDER BY id ASC`
          )
          .all(locality) as Array<{
          id: string;
          locality: string;
          camera_name: string;
          zone_detail: string;
          coverage_notes: string;
          status: 'online' | 'maintenance';
        }>)
      : (db
          .prepare(
            `SELECT id, locality, camera_name, zone_detail, coverage_notes, status
             FROM locality_cameras
             ORDER BY locality ASC, id ASC`
          )
          .all() as Array<{
          id: string;
          locality: string;
          camera_name: string;
          zone_detail: string;
          coverage_notes: string;
          status: 'online' | 'maintenance';
        }>);

  return rows.map((r) => ({
    id: r.id,
    locality: r.locality,
    cameraName: r.camera_name,
    zoneDetail: r.zone_detail,
    coverageNotes: r.coverage_notes,
    status: r.status,
  }));
}

export function listCameraSightings(locality?: string): CameraSightingRecord[] {
  const whereClause = locality && locality !== 'All' ? 'WHERE cs.locality = ?' : '';
  const stmt = db.prepare(
    `SELECT cs.id, cs.camera_id, lc.camera_name, cs.locality, lc.zone_detail,
            cs.sighting_date, cs.sighting_time, cs.detected_object, cs.description,
            cs.linked_found_item_id, cs.created_at
     FROM camera_sightings cs
     JOIN locality_cameras lc ON lc.id = cs.camera_id
     ${whereClause}
     ORDER BY cs.sighting_date DESC, cs.sighting_time DESC`
  );
  const rows = (locality && locality !== 'All' ? stmt.all(locality) : stmt.all()) as Array<{
    id: string;
    camera_id: string;
    camera_name: string;
    locality: string;
    zone_detail: string;
    sighting_date: string;
    sighting_time: string;
    detected_object: string;
    description: string;
    linked_found_item_id: string | null;
    created_at: string;
  }>;

  return rows.map((r) => ({
    id: r.id,
    cameraId: r.camera_id,
    cameraName: r.camera_name,
    locality: r.locality,
    zoneDetail: r.zone_detail,
    sightingDate: r.sighting_date,
    sightingTime: r.sighting_time,
    detectedObject: r.detected_object,
    description: r.description,
    linkedFoundItemId: r.linked_found_item_id,
    createdAt: r.created_at,
  }));
}

export function getCameraSightingsForSearch(locality: string, targetDate: string): CameraSightingRecord[] {
  const baseDate = new Date(`${targetDate}T00:00:00Z`);
  if (Number.isNaN(baseDate.getTime())) {
    return listCameraSightings(locality);
  }
  const minDateObj = new Date(baseDate);
  minDateObj.setUTCDate(minDateObj.getUTCDate() - 3);
  const maxDateObj = new Date(baseDate);
  maxDateObj.setUTCDate(maxDateObj.getUTCDate() + 3);
  const minDate = minDateObj.toISOString().slice(0, 10);
  const maxDate = maxDateObj.toISOString().slice(0, 10);

  const rows = db
    .prepare(
      `SELECT cs.id, cs.camera_id, lc.camera_name, cs.locality, lc.zone_detail,
              cs.sighting_date, cs.sighting_time, cs.detected_object, cs.description,
              cs.linked_found_item_id, cs.created_at
       FROM camera_sightings cs
       JOIN locality_cameras lc ON lc.id = cs.camera_id
       WHERE cs.locality = ? AND cs.sighting_date >= ? AND cs.sighting_date <= ?
       ORDER BY ABS(julianday(cs.sighting_date) - julianday(?)) ASC, cs.sighting_time DESC`
    )
    .all(locality, minDate, maxDate, targetDate) as Array<{
    id: string;
    camera_id: string;
    camera_name: string;
    locality: string;
    zone_detail: string;
    sighting_date: string;
    sighting_time: string;
    detected_object: string;
    description: string;
    linked_found_item_id: string | null;
    created_at: string;
  }>;

  return rows.map((r) => ({
    id: r.id,
    cameraId: r.camera_id,
    cameraName: r.camera_name,
    locality: r.locality,
    zoneDetail: r.zone_detail,
    sightingDate: r.sighting_date,
    sightingTime: r.sighting_time,
    detectedObject: r.detected_object,
    description: r.description,
    linkedFoundItemId: r.linked_found_item_id,
    createdAt: r.created_at,
  }));
}

export function getFoundItemsForLocalityWindow(locality: string, targetDate: string): PublicFoundItem[] {
  const baseDate = new Date(`${targetDate}T00:00:00Z`);
  let minDate = targetDate;
  if (!Number.isNaN(baseDate.getTime())) {
    const d = new Date(baseDate);
    d.setUTCDate(d.getUTCDate() - 1);
    minDate = d.toISOString().slice(0, 10);
  }

  const rows = db
    .prepare(
      `SELECT id, name, description, category, location, found_date, found_time, color,
              approx_size, brand_or_model, item_condition, image_url, status, approval_status,
              share_contact_publicly, reporter_contact,
              CASE WHEN hidden_verification IS NOT NULL AND TRIM(hidden_verification) != '' THEN 1 ELSE 0 END as has_hidden,
              created_at
       FROM found_items
       WHERE location = ? AND found_date >= ? AND status != 'returned' AND approval_status = 'approved'
       ORDER BY found_date DESC, created_at DESC`
    )
    .all(locality, minDate) as Array<{
    id: string;
    name: string;
    description: string;
    category: string;
    location: string;
    found_date: string;
    found_time: string | null;
    color: string;
    approx_size: string | null;
    brand_or_model: string | null;
    item_condition: string | null;
    image_url: string | null;
    status: FoundItemStatus;
    approval_status: FoundApprovalStatus;
    share_contact_publicly: number;
    reporter_contact: string | null;
    has_hidden: number;
    created_at: string;
  }>;

  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    description: row.description,
    category: row.category,
    location: row.location,
    foundDate: row.found_date,
    foundTime: row.found_time,
    color: row.color,
    approxSize: row.approx_size,
    brandOrModel: row.brand_or_model,
    itemCondition: row.item_condition,
    imageUrl: row.image_url,
    status: row.status,
    approvalStatus: row.approval_status,
    publicFinderContact: row.share_contact_publicly === 1 ? row.reporter_contact : null,
    hasHiddenVerification: row.has_hidden === 1,
    createdAt: row.created_at,
  }));
}

export function insertCameraSighting(input: {
  cameraId: string;
  sightingDate: string;
  sightingTime: string;
  detectedObject: string;
  description: string;
  linkedFoundItemId?: string | null;
}): CameraSightingRecord {
  const cam = db
    .prepare('SELECT id, locality, camera_name, zone_detail FROM locality_cameras WHERE id = ?')
    .get(input.cameraId) as
    | { id: string; locality: string; camera_name: string; zone_detail: string }
    | undefined;
  if (!cam) {
    throw new Error('Selected camera does not exist.');
  }

  let linkedId: string | null = null;
  if (input.linkedFoundItemId?.trim()) {
    const fi = db
      .prepare('SELECT id FROM found_items WHERE UPPER(id) = ?')
      .get(input.linkedFoundItemId.trim().toUpperCase()) as { id: string } | undefined;
    if (!fi) {
      throw new Error('Linked found item ID does not exist.');
    }
    linkedId = fi.id;
  }

  const id = nextId('CS', 'camera_sightings');
  const createdAt = new Date().toISOString();
  db.prepare(
    `INSERT INTO camera_sightings
       (id, camera_id, locality, sighting_date, sighting_time, detected_object, description, linked_found_item_id, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    cam.id,
    cam.locality,
    input.sightingDate,
    input.sightingTime,
    input.detectedObject,
    input.description,
    linkedId,
    createdAt
  );

  return {
    id,
    cameraId: cam.id,
    cameraName: cam.camera_name,
    locality: cam.locality,
    zoneDetail: cam.zone_detail,
    sightingDate: input.sightingDate,
    sightingTime: input.sightingTime,
    detectedObject: input.detectedObject,
    description: input.description,
    linkedFoundItemId: linkedId,
    createdAt,
  };
}

// --- User Accounts (Students & Finders) ---

export function registerUser(input: {
  name: string;
  email: string;
  collegeId?: string | null;
  role: UserRole;
  contactInfo?: string | null;
  password: string;
}): AuthUser {
  const normalizedEmail = input.email.trim().toLowerCase();
  const existing = db
    .prepare('SELECT id FROM users WHERE LOWER(email) = ?')
    .get(normalizedEmail) as { id: string } | undefined;
  if (existing) {
    throw new Error('An account with this college email already exists.');
  }

  const id = nextId('US', 'users');
  const createdAt = new Date().toISOString();
  const passwordHash = hashPasscode(input.password);

  db.prepare(
    `INSERT INTO users (id, name, email, college_id, role, contact_info, password_hash, status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'active', ?)`
  ).run(
    id,
    input.name.trim(),
    normalizedEmail,
    input.collegeId?.trim() || null,
    input.role,
    input.contactInfo?.trim() || null,
    passwordHash,
    createdAt
  );

  return {
    id,
    name: input.name.trim(),
    email: normalizedEmail,
    collegeId: input.collegeId?.trim() || null,
    role: input.role,
    contactInfo: input.contactInfo?.trim() || null,
    status: 'active',
    createdAt,
  };
}

export function authenticateUser(email: string, password: string): AuthUser {
  const normalizedEmail = email.trim().toLowerCase();
  const row = db
    .prepare(
      `SELECT id, name, email, college_id, role, contact_info, password_hash, status, created_at
       FROM users
       WHERE LOWER(email) = ?`
    )
    .get(normalizedEmail) as
    | {
        id: string;
        name: string;
        email: string;
        college_id: string | null;
        role: UserRole;
        contact_info: string | null;
        password_hash: string;
        status: UserAccountStatus;
        created_at: string;
      }
    | undefined;

  if (!row || !verifyPasscodeHash(password, row.password_hash)) {
    throw new Error('Invalid email or password.');
  }
  if (row.status === 'suspended') {
    throw new Error('This account has been suspended by a campus administrator.');
  }

  return {
    id: row.id,
    name: row.name,
    email: row.email,
    collegeId: row.college_id,
    role: row.role,
    contactInfo: row.contact_info,
    status: row.status,
    createdAt: row.created_at,
  };
}

export function getUserById(userId: string): AuthUser | null {
  const row = db
    .prepare(
      `SELECT id, name, email, college_id, role, contact_info, status, created_at
       FROM users
       WHERE id = ?`
    )
    .get(userId) as
    | {
        id: string;
        name: string;
        email: string;
        college_id: string | null;
        role: UserRole;
        contact_info: string | null;
        status: UserAccountStatus;
        created_at: string;
      }
    | undefined;
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    collegeId: row.college_id,
    role: row.role,
    contactInfo: row.contact_info,
    status: row.status,
    createdAt: row.created_at,
  };
}

export function listUsersForAdmin(): AuthUser[] {
  const rows = db
    .prepare(
      `SELECT id, name, email, college_id, role, contact_info, status, created_at
       FROM users
       ORDER BY created_at DESC`
    )
    .all() as Array<{
    id: string;
    name: string;
    email: string;
    college_id: string | null;
    role: UserRole;
    contact_info: string | null;
    status: UserAccountStatus;
    created_at: string;
  }>;

  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    email: row.email,
    collegeId: row.college_id,
    role: row.role,
    contactInfo: row.contact_info,
    status: row.status,
    createdAt: row.created_at,
  }));
}

export function updateUserStatus(userId: string, status: UserAccountStatus): AuthUser {
  const res = db.prepare('UPDATE users SET status = ? WHERE id = ?').run(status, userId);
  if (res.changes === 0) {
    throw new Error('User account not found.');
  }
  const user = getUserById(userId);
  if (!user) throw new Error('User account not found.');
  return user;
}

// --- Activity Audit Logs ---

export function logActivity(input: {
  actorEmail: string;
  actorRole: string;
  action: string;
  targetId?: string | null;
  detail: string;
}): ActivityLogRecord {
  const id = nextId('AL', 'activity_logs');
  const createdAt = new Date().toISOString();
  db.prepare(
    `INSERT INTO activity_logs (id, actor_email, actor_role, action, target_id, detail, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(id, input.actorEmail, input.actorRole, input.action, input.targetId ?? null, input.detail, createdAt);

  return {
    id,
    actorEmail: input.actorEmail,
    actorRole: input.actorRole,
    action: input.action,
    targetId: input.targetId ?? null,
    detail: input.detail,
    createdAt,
  };
}

export function listActivityLogs(limit = 60): ActivityLogRecord[] {
  const rows = db
    .prepare(
      `SELECT id, actor_email, actor_role, action, target_id, detail, created_at
       FROM activity_logs
       ORDER BY created_at DESC
       LIMIT ?`
    )
    .all(limit) as Array<{
    id: string;
    actor_email: string;
    actor_role: string;
    action: string;
    target_id: string | null;
    detail: string;
    created_at: string;
  }>;

  return rows.map((r) => ({
    id: r.id,
    actorEmail: r.actor_email,
    actorRole: r.actor_role,
    action: r.action,
    targetId: r.target_id,
    detail: r.detail,
    createdAt: r.created_at,
  }));
}

// --- Admin Found-Item Approval & Inventory ---

export function getAdminFoundItems(): AdminFoundItemRecord[] {
  const rows = db
    .prepare(
      `SELECT id, name, description, category, location, found_date, found_time, color,
              approx_size, brand_or_model, item_condition, image_url, status, approval_status,
              finder_name, reporter_contact, share_contact_publicly, hidden_verification,
              rejection_reason, created_at
       FROM found_items
       ORDER BY
         CASE approval_status WHEN 'pending' THEN 0 WHEN 'approved' THEN 1 ELSE 2 END,
         created_at DESC`
    )
    .all() as Array<{
    id: string;
    name: string;
    description: string;
    category: string;
    location: string;
    found_date: string;
    found_time: string | null;
    color: string;
    approx_size: string | null;
    brand_or_model: string | null;
    item_condition: string | null;
    image_url: string | null;
    status: FoundItemStatus;
    approval_status: FoundApprovalStatus;
    finder_name: string | null;
    reporter_contact: string | null;
    share_contact_publicly: number;
    hidden_verification: string | null;
    rejection_reason: string | null;
    created_at: string;
  }>;

  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    description: row.description,
    category: row.category,
    location: row.location,
    foundDate: row.found_date,
    foundTime: row.found_time,
    color: row.color,
    approxSize: row.approx_size,
    brandOrModel: row.brand_or_model,
    itemCondition: row.item_condition,
    imageUrl: row.image_url,
    status: row.status,
    approvalStatus: row.approval_status,
    finderName: row.finder_name,
    reporterContact: row.reporter_contact,
    shareContactPublicly: row.share_contact_publicly === 1,
    publicFinderContact: row.share_contact_publicly === 1 ? row.reporter_contact : null,
    hiddenVerification: row.hidden_verification,
    hasHiddenVerification: Boolean(row.hidden_verification?.trim()),
    rejectionReason: row.rejection_reason,
    createdAt: row.created_at,
  }));
}

export function reviewFoundItemApproval(
  itemId: string,
  decision: 'approved' | 'rejected',
  rejectionReason: string | null
): AdminFoundItemRecord {
  const res = db
    .prepare('UPDATE found_items SET approval_status = ?, rejection_reason = ? WHERE id = ?')
    .run(decision, decision === 'rejected' ? rejectionReason : null, itemId);
  if (res.changes === 0) {
    throw new Error('Found item not found.');
  }
  const updated = getAdminFoundItems().find((item) => item.id === itemId);
  if (!updated) {
    throw new Error('Found item not found.');
  }
  return updated;
}

// --- Student/Finder Portal & Own Report Management ---

export function updateOwnLostReport(
  reportId: string,
  user: AuthUser,
  updates: {
    name: string;
    category: string;
    color: string;
    approxSize?: string | null;
    brand?: string | null;
    model?: string | null;
    description: string;
    uniqueMarks?: string | null;
    location: string;
    lostDate: string;
    contactInfo?: string | null;
    imageData?: string | null;
  }
): AdminLostReportRecord {
  const existing = db
    .prepare('SELECT id, user_id, reporter_contact FROM lost_reports WHERE id = ?')
    .get(reportId) as
    | { id: string; user_id: string | null; reporter_contact: string | null }
    | undefined;

  if (!existing) {
    throw new Error('Lost report not found.');
  }
  const ownsById = existing.user_id === user.id;
  const ownsByEmail =
    existing.reporter_contact?.trim().toLowerCase() === user.email.trim().toLowerCase();
  if (!ownsById && !ownsByEmail) {
    throw new Error('You do not have permission to edit this lost report.');
  }

  db.prepare(
    `UPDATE lost_reports
     SET name = ?, category = ?, color = ?, approx_size = ?, brand = ?, model = ?,
         description = ?, unique_marks = ?, location = ?, lost_date = ?, contact_info = ?,
         image_data = COALESCE(?, image_data)
     WHERE id = ?`
  ).run(
    updates.name,
    updates.category,
    updates.color,
    updates.approxSize ?? null,
    updates.brand ?? null,
    updates.model ?? null,
    updates.description,
    updates.uniqueMarks ?? null,
    updates.location,
    updates.lostDate,
    updates.contactInfo ?? null,
    updates.imageData === undefined ? null : updates.imageData,
    reportId
  );

  const refreshed = getAdminLostReports().find((r) => r.id === reportId);
  if (!refreshed) throw new Error('Lost report not found.');
  return refreshed;
}

export function closeOwnLostReport(reportId: string, user: AuthUser): void {
  const existing = db
    .prepare('SELECT id, user_id, reporter_contact FROM lost_reports WHERE id = ?')
    .get(reportId) as
    | { id: string; user_id: string | null; reporter_contact: string | null }
    | undefined;

  if (!existing) {
    throw new Error('Lost report not found.');
  }
  const ownsById = existing.user_id === user.id;
  const ownsByEmail =
    existing.reporter_contact?.trim().toLowerCase() === user.email.trim().toLowerCase();
  if (!ownsById && !ownsByEmail) {
    throw new Error('You do not have permission to close this lost report.');
  }

  db.prepare("UPDATE lost_reports SET status = 'resolved' WHERE id = ?").run(reportId);
}

export function getNotificationsForUser(email: string): UserNotification[] {
  const normalizedEmail = email.trim().toLowerCase();
  const rows = db
    .prepare(
      `SELECT n.id, n.lost_report_id, n.found_item_id, n.title, n.message, n.match_score,
              n.email_status, n.email_detail, n.is_read, n.created_at,
              fi.id as item_id, fi.name as item_name, fi.description as item_desc, fi.category as item_cat,
              fi.location as item_loc, fi.found_date as item_date, fi.color as item_color,
              fi.image_url as item_image, fi.status as item_status, fi.approval_status as item_approval,
              fi.created_at as item_created_at
       FROM notifications n
       LEFT JOIN found_items fi ON fi.id = n.found_item_id
       WHERE LOWER(n.recipient_email) = ?
       ORDER BY n.created_at DESC`
    )
    .all(normalizedEmail) as Array<{
    id: string;
    lost_report_id: string | null;
    found_item_id: string | null;
    title: string;
    message: string;
    match_score: number | null;
    email_status: EmailDispatchStatus;
    email_detail: string | null;
    is_read: number;
    created_at: string;
    item_id: string | null;
    item_name: string | null;
    item_desc: string | null;
    item_cat: string | null;
    item_loc: string | null;
    item_date: string | null;
    item_color: string | null;
    item_image: string | null;
    item_status: FoundItemStatus | null;
    item_approval: FoundApprovalStatus | null;
    item_created_at: string | null;
  }>;

  return rows.map((r) => ({
    id: r.id,
    lostReportId: r.lost_report_id,
    foundItemId: r.found_item_id,
    title: r.title,
    message: r.message,
    matchScore: r.match_score,
    emailStatus: r.email_status,
    emailDetail: r.email_detail,
    isRead: r.is_read === 1,
    createdAt: r.created_at,
    foundItem:
      r.item_id &&
      r.item_approval === 'approved' &&
      r.item_name &&
      r.item_desc &&
      r.item_cat &&
      r.item_loc &&
      r.item_date &&
      r.item_color &&
      r.item_status &&
      r.item_created_at
        ? {
            id: r.item_id,
            name: r.item_name,
            description: r.item_desc,
            category: r.item_cat,
            location: r.item_loc,
            foundDate: r.item_date,
            color: r.item_color,
            imageUrl: r.item_image,
            status: r.item_status,
            createdAt: r.item_created_at,
          }
        : null,
  }));
}

export function getStudentPortalOverview(user: AuthUser): StudentPortalOverview {
  const emailLower = user.email.trim().toLowerCase();

  const lostReports = db
    .prepare(
      `SELECT id, user_id, name, description, category, location, lost_date, color,
              approx_size, brand, model, unique_marks, image_data, reporter_name, reporter_contact, contact_info,
              status, created_at
       FROM lost_reports
       WHERE user_id = ? OR LOWER(reporter_contact) = ?
       ORDER BY CASE status WHEN 'active' THEN 0 ELSE 1 END, created_at DESC`
    )
    .all(user.id, emailLower) as Array<{
    id: string;
    user_id: string | null;
    name: string;
    description: string;
    category: string;
    location: string;
    lost_date: string;
    color: string;
    approx_size: string | null;
    brand: string | null;
    model: string | null;
    unique_marks: string | null;
    image_data: string | null;
    reporter_name: string | null;
    reporter_contact: string | null;
    contact_info: string | null;
    status: LostReportStatus;
    created_at: string;
  }>;

  const foundRows = db
    .prepare(
      `SELECT id, name, description, category, location, found_date, found_time, color,
              approx_size, brand_or_model, item_condition, image_url, status, approval_status,
              finder_name, reporter_contact, share_contact_publicly, hidden_verification,
              rejection_reason, created_at
       FROM found_items
       WHERE finder_user_id = ? OR LOWER(reporter_contact) = ?
       ORDER BY created_at DESC`
    )
    .all(user.id, emailLower) as Array<{
    id: string;
    name: string;
    description: string;
    category: string;
    location: string;
    found_date: string;
    found_time: string | null;
    color: string;
    approx_size: string | null;
    brand_or_model: string | null;
    item_condition: string | null;
    image_url: string | null;
    status: FoundItemStatus;
    approval_status: FoundApprovalStatus;
    finder_name: string | null;
    reporter_contact: string | null;
    share_contact_publicly: number;
    hidden_verification: string | null;
    rejection_reason: string | null;
    created_at: string;
  }>;

  const claimRows = db
    .prepare(
      `SELECT c.id, c.found_item_id, fi.name as found_item_name, fi.location as found_item_location,
              fi.found_date as found_item_date, fi.status as found_item_status,
              c.status, c.admin_notes, c.pickup_code, c.created_at, c.reviewed_at
       FROM claims c
       JOIN found_items fi ON fi.id = c.found_item_id
       WHERE LOWER(c.claimant_email) = ?
       ORDER BY c.created_at DESC`
    )
    .all(emailLower) as Array<{
    id: string;
    found_item_id: string;
    found_item_name: string;
    found_item_location: string;
    found_item_date: string;
    found_item_status: FoundItemStatus;
    status: 'pending' | 'approved' | 'rejected';
    admin_notes: string | null;
    pickup_code: string | null;
    created_at: string;
    reviewed_at: string | null;
  }>;

  const alertRows = db
    .prepare(
      `SELECT pa.id, pa.lost_report_id, lr.name as lost_report_name, lr.location as lost_report_location,
              lr.lost_date as lost_report_date, lr.reporter_name, lr.reporter_contact,
              pa.found_item_id, fi.name as found_item_name, fi.location as found_item_location,
              fi.found_date as found_item_date, fi.image_url as found_item_image_url,
              pa.match_score, pa.explanation, pa.created_at
       FROM proactive_alerts pa
       JOIN lost_reports lr ON lr.id = pa.lost_report_id
       JOIN found_items fi ON fi.id = pa.found_item_id
       WHERE (lr.user_id = ? OR LOWER(lr.reporter_contact) = ?)
         AND lr.status = 'active'
         AND fi.status = 'available'
         AND fi.approval_status = 'approved'
       ORDER BY pa.match_score DESC, pa.created_at DESC`
    )
    .all(user.id, emailLower) as Array<{
    id: string;
    lost_report_id: string;
    lost_report_name: string;
    lost_report_location: string;
    lost_report_date: string;
    reporter_name: string | null;
    reporter_contact: string | null;
    found_item_id: string;
    found_item_name: string;
    found_item_location: string;
    found_item_date: string;
    found_item_image_url: string | null;
    match_score: number;
    explanation: string;
    created_at: string;
  }>;

  return {
    user,
    lostReports: lostReports.map((row) => ({
      id: row.id,
      userId: row.user_id,
      name: row.name,
      description: row.description,
      category: row.category,
      location: row.location,
      lostDate: row.lost_date,
      color: row.color,
      approxSize: row.approx_size,
      brand: row.brand,
      model: row.model,
      uniqueMarks: row.unique_marks,
      imageUrl: row.image_data,
      reporterName: row.reporter_name,
      reporterContact: row.reporter_contact,
      contactInfo: row.contact_info,
      status: row.status,
      createdAt: row.created_at,
    })),
    foundSubmissions: foundRows.map((row) => ({
      id: row.id,
      name: row.name,
      description: row.description,
      category: row.category,
      location: row.location,
      foundDate: row.found_date,
      foundTime: row.found_time,
      color: row.color,
      approxSize: row.approx_size,
      brandOrModel: row.brand_or_model,
      itemCondition: row.item_condition,
      imageUrl: row.image_url,
      status: row.status,
      approvalStatus: row.approval_status,
      finderName: row.finder_name,
      reporterContact: row.reporter_contact,
      shareContactPublicly: row.share_contact_publicly === 1,
      publicFinderContact: row.share_contact_publicly === 1 ? row.reporter_contact : null,
      hiddenVerification: row.hidden_verification,
      hasHiddenVerification: Boolean(row.hidden_verification?.trim()),
      rejectionReason: row.rejection_reason,
      createdAt: row.created_at,
    })),
    claims: claimRows.map((c) => ({
      id: c.id,
      foundItemId: c.found_item_id,
      foundItemName: c.found_item_name,
      foundItemLocation: c.found_item_location,
      foundItemDate: c.found_item_date,
      foundItemStatus: c.found_item_status,
      status: c.status,
      adminNotes: c.admin_notes,
      pickupCode: c.status === 'approved' ? c.pickup_code : null,
      createdAt: c.created_at,
      reviewedAt: c.reviewed_at,
    })),
    notifications: getNotificationsForUser(emailLower),
    watchlistAlerts: alertRows.map((r) => ({
      id: r.id,
      lostReportId: r.lost_report_id,
      lostReportName: r.lost_report_name,
      lostReportLocation: r.lost_report_location,
      lostReportDate: r.lost_report_date,
      reporterName: r.reporter_name,
      reporterContact: r.reporter_contact,
      foundItemId: r.found_item_id,
      foundItemName: r.found_item_name,
      foundItemLocation: r.found_item_location,
      foundItemDate: r.found_item_date,
      foundItemImageUrl: r.found_item_image_url,
      matchScore: r.match_score,
      explanation: r.explanation,
      emailStatus: null,
      emailDetail: null,
      createdAt: r.created_at,
    })),
  };
}


