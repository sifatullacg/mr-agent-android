# Security Specification — Mr AGENT Command Center (Firestore)

## 1. Data Invariants
1. **Default Deny**: All paths are denied unless explicitly matched and permitted.
2. **PII Isolation**: `/users/{userId}` stores the user's `email`. Only the authenticated, verified owner (`request.auth.uid == userId`) can `get`, `create`, or `update` their own profile; `list` and `delete` are denied.
3. **Owner-Only Shortcuts**: `/users/{userId}/shortcuts/{shortcutId}` is strictly readable and writable only by the owning verified user (`ownerId == request.auth.uid == userId`).
4. **Verified Community Authorship**: `/community_posts/{postId}` requires `email_verified == true` and `authorId == request.auth.uid` on create. Updates are disallowed (immutable posts); only the author can delete their own post.
5. **Emergency Broadcast Terminal Lock**: `/emergency_alerts/{alertId}` requires `email_verified == true` and `senderId == request.auth.uid` on create with initial `status == 'active'`. Any verified signed-in user may transition an `'active'` alert to `'resolved'` via `affectedKeys().hasOnly(['status', 'resolvedBy', 'updatedAt'])`. Once `status == 'resolved'`, no further updates are permitted.
6. **Strict Schema & Bounds**: Every string field enforces a `maxLength` matching `firebase-blueprint.json` verbatim, and every document ID matches `^[a-zA-Z0-9_\-]+$` (<= 128 chars).

## 2. The "Dirty Dozen" Attack Payloads
1. Unauthenticated read of `/users/alice` -> DENIED
2. Authenticated Bob reading `/users/alice` (PII leak) -> DENIED
3. Authenticated Bob listing `/users` -> DENIED
4. Shadow field injection `{ ..., isAdmin: true }` on `/users/alice` create -> DENIED
5. Spoofed `ownerId` (`ownerId: 'victim'`) on `/users/alice/shortcuts/s1` create -> DENIED
6. Unverified email user creating `/community_posts/p1` -> DENIED
7. Post ID poisoning (`1.5KB` or spaces/slashes) on `/community_posts/{postId}` -> DENIED
8. Oversized prompt (`prompt` > 2000 chars) on `/users/alice/shortcuts/s1` -> DENIED
9. Spoofed `authorId` on `/community_posts/p1` delete by non-author -> DENIED
10. Creating `/emergency_alerts/a1` directly with `status: 'resolved'` -> DENIED
11. Updating a `resolved` emergency alert back to `active` -> DENIED
12. Modifying `title` or `message` during an emergency alert resolve action -> DENIED
