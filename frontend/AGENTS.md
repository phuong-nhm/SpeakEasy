<!-- BEGIN:nextjs-agent-rules -->

**# This is NOT the Next.js you know**

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.

<!-- END:nextjs-agent-rules -->

# Frontend Coding Guidelines

## TanStack Query (React Query)

- Prefer TanStack Query for client-side server state management.
- Use `useQuery` for client-side API data fetching.
- Use `useMutation` for client-side create, update, and delete operations.
- Reuse existing QueryClient, API clients, and query key conventions.
- Handle loading, error, and success states appropriately.
- Invalidate or update relevant queries after successful mutations.
- Avoid using `useEffect` + `useState` to manually fetch and synchronize server data when TanStack Query is appropriate.
- Do not introduce unnecessary duplicate API requests.

## Next.js Best Practices

- Preserve Server Components and server-side data fetching when appropriate.
- Do not convert Server Components into Client Components solely to use React Query.
- Use `useState` for local UI state such as modals, tabs, and form inputs.
- Follow the Next.js documentation rules defined above.

## Existing Features

- Do not automatically migrate or refactor existing features.
- When modifying an existing feature, inspect its current data-fetching implementation.
- If migration to React Query would be beneficial, explain the proposed changes before implementing them.
- Preserve existing behavior, API contracts, authentication, and UI/UX.

## Code Quality

- Follow existing project conventions.
- Avoid unnecessary dependencies and duplicated logic.
- Keep code simple, readable, and maintainable.
- Run relevant lint, typecheck, and tests after changes.
