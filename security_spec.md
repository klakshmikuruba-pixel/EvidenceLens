# EvidenceLens Firestore Security Specification

## 1. Data Invariants

1. **Default Deny**: Every collection path outside explicitly defined user-owned schemas is denied for all reads and writes.
2. **Verified Email Gate**: Unauthenticated and unverified (`request.auth.token.email_verified != true`) accounts cannot read or write any private user document or subcollection.
3. **Strict Owner Isolation (PII Protection)**: `users/{uid}` and all subcollections (`resumes`, `evidence`, `savedJobs`, `applications`, `roadmaps`, `activity`) are readable and writable strictly when `request.auth.uid == uid`. Listing `/users` is strictly forbidden (`allow list: if false`).
4. **Master Gate Parent Existence**: Subcollection document writes (`create` / `update`) verify that the parent `users/{uid}` document exists (`exists(/databases/$(database)/documents/users/$(uid))`).
5. **Immutable Identity & Server Timestamps**: `uid`, `email`, and `createdAt` cannot be altered after creation. `createdAt` on create and `updatedAt` on update must equal `request.time`.
6. **Bounded Strings & Arrays (Anti-Exhaustion)**: Every string has an explicit `.size()` bound, every ID matches `^[a-zA-Z0-9_\-]+$` with length `<= 128`, and every array is bounded with type checks on its contents.
7. **No Shadow Fields**: `create` enforces exact `hasAll` + `hasOnly` key sets; `update` enforces action-scoped `affectedKeys().hasOnly(...)` and runs full entity validation.

## 2. The "Dirty Dozen" Adversarial Payloads (Must All Be Denied)

1. **Unauthenticated Profile Read**: `GET /users/user_a` with `auth == null` -> `PERMISSION_DENIED`.
2. **Unverified User Profile Create**: `CREATE /users/user_a` with `auth.uid == 'user_a'` and `email_verified == false` -> `PERMISSION_DENIED`.
3. **Cross-User PII Read**: `GET /users/user_b` with verified `auth.uid == 'user_a'` -> `PERMISSION_DENIED`.
4. **Users Collection Scrape**: `LIST /users` with verified `auth.uid == 'user_a'` -> `PERMISSION_DENIED`.
5. **Identity Spoofing on Create**: `CREATE /users/user_a` with `{ uid: 'user_b', ... }` -> `PERMISSION_DENIED`.
6. **Shadow / Privilege Escalation Field**: `CREATE /users/user_a` or `UPDATE /users/user_a` injecting `{ isAdmin: true }` or `{ role: 'admin' }` -> `PERMISSION_DENIED`.
7. **Immutable Email Tampering**: `UPDATE /users/user_a` changing `email` after creation -> `PERMISSION_DENIED`.
8. **Backdated Client Timestamp**: `CREATE /users/user_a` setting `createdAt` to a client timestamp != `request.time` -> `PERMISSION_DENIED`.
9. **Oversized String / Resource Poisoning**: `UPDATE /users/user_a` with `displayName` of 5,000 characters or `preferredLocations` array with 50 entries -> `PERMISSION_DENIED`.
10. **ID Poisoning**: `CREATE /users/user_a/evidence/../../../evil` or ID > 128 chars -> `PERMISSION_DENIED`.
11. **Orphaned Subcollection Write**: `CREATE /users/user_a/evidence/ev_1` when `/users/user_a` does not exist -> `PERMISSION_DENIED`.
12. **Cross-User Subcollection Access**: `GET /users/user_b/applications/app_1` or `LIST /users/user_b/savedJobs` as verified `auth.uid == 'user_a'` -> `PERMISSION_DENIED`.
