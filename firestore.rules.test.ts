/**
 * Security Rules Test Matrix — Walimatul Urus Qilah & Syamim
 * Covers the 12 adversarial ("Dirty Dozen") payloads defined in security_spec.md
 * plus valid happy-path create, bounded list, and verified-admin delete cases.
 *
 * Designed for execution with @firebase/rules-unit-testing against a local
 * Firestore emulator when running automated rules tests.
 */

export interface RulesTestCase {
  id: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  auth: { uid: string; email?: string; email_verified?: boolean } | null;
  limit?: number;
  data?: Record<string, unknown>;
  expectAllow: boolean;
}

export const RULES_TEST_CASES: RulesTestCase[] = [
  {
    id: 'happy_public_create_hadir',
    operation: 'create',
    path: 'rsvps/rsvp_001',
    auth: null,
    data: { name: 'Ahmad Ali', status: 'hadir', pax: 2, wish: 'Tahniah!', createdAt: 'SERVER_TIME' },
    expectAllow: true
  },
  {
    id: 'happy_public_create_tidak',
    operation: 'create',
    path: 'rsvps/rsvp_002',
    auth: null,
    data: { name: 'Siti Aminah', status: 'tidak', pax: 0, wish: 'Semoga bahagia.', createdAt: 'SERVER_TIME' },
    expectAllow: true
  },
  {
    id: 'happy_bounded_list',
    operation: 'list',
    path: 'rsvps',
    auth: null,
    limit: 100,
    expectAllow: true
  },
  {
    id: 'happy_admin_delete',
    operation: 'delete',
    path: 'rsvps/rsvp_001',
    auth: { uid: 'admin_uid', email: 'nafiqking@gmail.com', email_verified: true },
    expectAllow: true
  },
  {
    id: 'dirty_01_unbounded_list',
    operation: 'list',
    path: 'rsvps',
    auth: null,
    expectAllow: false
  },
  {
    id: 'dirty_02_oversized_name',
    operation: 'create',
    path: 'rsvps/rsvp_bad_name',
    auth: null,
    data: { name: 'A'.repeat(81), status: 'hadir', pax: 1, wish: '', createdAt: 'SERVER_TIME' },
    expectAllow: false
  },
  {
    id: 'dirty_03_invalid_status',
    operation: 'create',
    path: 'rsvps/rsvp_bad_status',
    auth: null,
    data: { name: 'Ali', status: 'maybe', pax: 1, wish: '', createdAt: 'SERVER_TIME' },
    expectAllow: false
  },
  {
    id: 'dirty_04_pax_out_of_range',
    operation: 'create',
    path: 'rsvps/rsvp_bad_pax',
    auth: null,
    data: { name: 'Ali', status: 'hadir', pax: 21, wish: '', createdAt: 'SERVER_TIME' },
    expectAllow: false
  },
  {
    id: 'dirty_05_status_pax_mismatch',
    operation: 'create',
    path: 'rsvps/rsvp_mismatch',
    auth: null,
    data: { name: 'Ali', status: 'tidak', pax: 2, wish: '', createdAt: 'SERVER_TIME' },
    expectAllow: false
  },
  {
    id: 'dirty_06_oversized_wish',
    operation: 'create',
    path: 'rsvps/rsvp_bad_wish',
    auth: null,
    data: { name: 'Ali', status: 'hadir', pax: 1, wish: 'W'.repeat(301), createdAt: 'SERVER_TIME' },
    expectAllow: false
  },
  {
    id: 'dirty_07_shadow_field_injection',
    operation: 'create',
    path: 'rsvps/rsvp_shadow',
    auth: null,
    data: { name: 'Ali', status: 'hadir', pax: 1, wish: '', isAdmin: true, createdAt: 'SERVER_TIME' },
    expectAllow: false
  },
  {
    id: 'dirty_08_spoofed_timestamp',
    operation: 'create',
    path: 'rsvps/rsvp_spoof_time',
    auth: null,
    data: { name: 'Ali', status: 'hadir', pax: 1, wish: '', createdAt: '2020-01-01T00:00:00Z' },
    expectAllow: false
  },
  {
    id: 'dirty_09_invalid_doc_id',
    operation: 'create',
    path: 'rsvps/bad.id$chars',
    auth: null,
    data: { name: 'Ali', status: 'hadir', pax: 1, wish: '', createdAt: 'SERVER_TIME' },
    expectAllow: false
  },
  {
    id: 'dirty_10_public_update_denied',
    operation: 'update',
    path: 'rsvps/rsvp_001',
    auth: null,
    data: { name: 'Tampered', status: 'tidak', pax: 0, wish: '', createdAt: 'SERVER_TIME' },
    expectAllow: false
  },
  {
    id: 'dirty_11_public_delete_denied',
    operation: 'delete',
    path: 'rsvps/rsvp_001',
    auth: { uid: 'guest_uid', email: 'guest@example.com', email_verified: true },
    expectAllow: false
  },
  {
    id: 'dirty_12_unverified_admin_email_denied',
    operation: 'delete',
    path: 'rsvps/rsvp_001',
    auth: { uid: 'spoof_uid', email: 'nafiqking@gmail.com', email_verified: false },
    expectAllow: false
  }
];
