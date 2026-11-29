# TanStack Query migration

Client API reads now use session-scoped queries. CMS writes, lesson/review progress,
writing/listening submissions and account operations use mutations. Existing REST
payloads, Server Components, profile/leaderboard mocks and chat streaming are preserved.
The checkpoint unlock route is still a mock; this change does not implement backend unlock logic.

## Cache and session rules

- Use `queryKeys.scoped(sessionId, key)` through `useServerQuery`. Session IDs are
  random identifiers, not access tokens. Logout, login and cross-tab token changes
  cancel requests and clear the cache; protected component state also resets.
- Keys start with a resource and include response shape, parent IDs and API filters.
  The 100-item paged levels response and 1,000-item CMS array have separate keys.
- Reads stay fresh for 60 seconds, do not refetch on window focus, and retry network
  or 5xx failures once. Mutations never retry automatically.
- `useAttemptQuery` pins a lesson, quiz, generated game or writing topic to a local
  attempt. Focus, reconnect and content invalidation cannot replace active questions.
  Restart explicitly creates a new attempt; a new mount gets a new instance.
- Mutations invalidate affected resource families only in their own session. CMS
  content writes refresh related lists; active exercise attempts remain pinned.
- Auth and account settings share the raw account-profile query. Form drafts remain
  local and retain their concurrency stamp until save. Do not mirror lists into state.

## Validation

Run from `frontend/`:

```text
npm run lint
npx tsc --noEmit --incremental false
npm run test:query
npm run build
```

`test:query` uses Node's test runner and the existing TypeScript dependency. It covers
session separation, cancellation, request deduplication, invalidation, retry policy,
late 401 responses and partial lesson completion. It does not simulate browser UI.

Before deployment, exercise these flows against a development backend:

1. Log in as A, start a slow request, log out and log in as B; no A data may appear.
2. Switch CMS filters quickly with responses arriving out of order; check pagination,
   modal drafts, CRUD and multi-lesson imports, including 403 and concurrency errors.
3. Open listening administration; shared levels/chapters/lessons should not be fetched
   twice for the two tabs. Verify passage and dialogue edits/imports independently.
4. Finish lesson parts and a review, then revisit the roadmap/review list. Simulate one
   failed completion write and retry; previously successful steps must not be repeated.
5. Change focus/reconnect during an exercise; questions, score and draft must stay put.
   Retry a checkpoint failure explicitly; unlocking must not loop in the background.
6. Submit writing/listening essays with a network failure; keep the draft and require
   an explicit retry. Verify user/profile saves that succeed while role assignment fails.

The backend has no completion idempotency key. A lost response after a successful
write is ambiguous; explicit retries cannot provide exactly-once delivery.
