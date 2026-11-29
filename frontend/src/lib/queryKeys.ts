import type { QueryClient, QueryKey } from "@tanstack/react-query";

// Resource first, then response shape and every API parameter. Session scopes
// never contain credentials and prevent reuse across authentication changes.
export const queryKeys = {
  scoped: (session: string, key: QueryKey) => ["session", session, ...key] as const,
  profile: ["account-profile"] as const,
  roles: ["roles", "list", { maxResultCount: 1000 }] as const,
  levels: (maxResultCount = 1000) => ["levels", "list", { maxResultCount }] as const,
  chapters: (levelId: string) => ["chapters", "by-level", levelId] as const,
  chaptersPage: (levelId: string, skipCount: number, maxResultCount: number) =>
    ["chapters", "paged", { levelId, skipCount, maxResultCount }] as const,
  lessons: (chapterId: string) => ["lessons", "by-chapter", chapterId] as const,
  lessonContent: (lessonId: string) => ["lesson-content", lessonId] as const,
  grammar: (lessonId: string) => ["grammar-note", lessonId] as const,
  parts: (lessonId: string) => ["part-progress", lessonId] as const,
  progress: ["user-progress"] as const,
  reviews: ["due-reviews"] as const,
};

export function invalidateResources(client: QueryClient, session: string, resources: readonly string[]) {
  return client.invalidateQueries({
    predicate: ({ queryKey, meta }) => !meta?.attempt && queryKey[0] === "session" && queryKey[1] === session &&
      resources.includes(String(queryKey[2])),
  });
}

export const contentResources = [
  "lesson-content", "grammar-note", "vocabulary", "quiz", "dialogue",
  "checkpoint", "matching-game", "passive-recall",
] as const;
