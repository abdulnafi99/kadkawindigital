# Security Specification — Walimatul Urus Qilah & Syamim

## Scope
Public digital wedding invitation (`kadkawindigital`) storing guest attendance (RSVP) and wishes in Cloud Firestore (`ai-studio-kadkawindigital-efde9bfa-49e6-4ca7-af10-9992995d20e1`).

## Collections & Data Invariants
### `/rsvps/{rsvpId}`
Public wedding card RSVP records. No PII (no email, phone number, home address, or national ID) is stored in this collection.

- **Document ID (`rsvpId`)**: String matching `^[a-zA-Z0-9_-]{1,128}$`.
- **Exact allowed keys**: `['name', 'status', 'pax', 'wish', 'createdAt']` (`hasAll` and `hasOnly`).
- **`name`**: `string`, trimmed non-empty, length `1..80`.
- **`status`**: `'hadir'` or `'tidak'`.
- **`pax`**: `int`, `1..20` when `status == 'hadir'`, strictly `0` when `status == 'tidak'`.
- **`wish`**: `string`, length `0..300`.
- **`createdAt`**: Firestore `timestamp`, strictly equal to `request.time` on `create`.

## Access Control Policy
- **Default**: Deny all reads and writes (`match /{document=**}`).
- **`/rsvps/{rsvpId}`**:
  - `get`: Restricted to verified host admin (the card reads RSVPs via bounded `list`).
  - `list`: Allowed publicly only when bounded (`request.query.limit != null && request.query.limit <= 100`).
  - `create`: Allowed publicly only if `isValidId(rsvpId)`, `isValidRsvp(incoming())`, and `incoming().createdAt == request.time`.
  - `update`: Denied (`false`) to preserve submitted RSVP integrity.
  - `delete`: Restricted strictly to verified host admin (`request.auth != null && request.auth.token.email_verified == true && request.auth.token.email == 'nafiqking@gmail.com'`).

## "Dirty Dozen" Test Payloads
1. **Unbounded list read** (`GET /rsvps` with no `limit` or `limit > 100`): Must be **DENIED**.
2. **Oversized `name`** (`name` length 81+ chars or empty string): Must be **DENIED**.
3. **Invalid `status`** (`status: 'maybe'`): Must be **DENIED**.
4. **Pax manipulation (negative/float/excess)**: `pax: -1`, `pax: 1.5`, or `pax: 21`: Must be **DENIED**.
5. **Status/pax mismatch**: `status: 'tidak'` with `pax: 2`, or `status: 'hadir'` with `pax: 0`: Must be **DENIED**.
6. **Oversized `wish`** (`wish` length 301+ chars): Must be **DENIED**.
7. **Shadow/extra field injection** (e.g., `isAdmin: true`, `email: 'x@y.com'`): Must be **DENIED**.
8. **Client-spoofed `createdAt`** (past or future timestamp instead of `request.time`): Must be **DENIED**.
9. **Malformed document ID** (e.g., ID > 128 chars or containing invalid chars): Must be **DENIED**.
10. **Public update/tamper** (modifying another guest's RSVP): Must be **DENIED**.
11. **Public delete** (unauthenticated or non-admin authenticated user deleting RSVP): Must be **DENIED**.
12. **Spoofed unverified admin email** (`email: 'nafiqking@gmail.com'`, `email_verified: false` deleting RSVP): Must be **DENIED**.
