import { LessonDto } from "@/features/frontend/lesson/types/lesson";
import { apiClient } from "@/lib/apiClient";
import {
  ChapterDto,
  LevelDto,
  PagedResultDto,
  UserProgressDto,
} from "../types/roadmap";

export const roadmapService = {
  // maxResultCount mặc định 100 để tránh bị cắt bớt nếu sau này có nhiều Level
  getLevels: async (
    maxResultCount = 100, signal?: AbortSignal
  ): Promise<PagedResultDto<LevelDto>> => {
    return apiClient<PagedResultDto<LevelDto>>(
      `/api/app/level?MaxResultCount=${maxResultCount}`,
      { signal, method: "GET" },
    );
  },

  getChaptersByLevel: async (levelId: string, signal?: AbortSignal): Promise<ChapterDto[]> => {
    const chapters = await apiClient<ChapterDto[]>(`/api/app/chapter/by-level/${levelId}`, {
      signal,
      method: "GET",
    });
    return [...chapters].sort((a, b) => a.orderIndex - b.orderIndex);
  },

  getLessonsByChapter: async (chapterId: string, signal?: AbortSignal): Promise<LessonDto[]> => {
    return apiClient<LessonDto[]>(`/api/app/lesson/by-chapter/${chapterId}`, {
      signal,
      method: "GET",
    });
  },

  getMyProgress: async (signal?: AbortSignal): Promise<UserProgressDto[]> => {
    return apiClient<UserProgressDto[]>("/api/app/user-progress/my-progress", {
      signal,
      method: "GET",
    });
  },

  markLessonCompleted: async (lessonId: string): Promise<void> => {
    return apiClient<void>(
      `/api/app/user-progress/mark-lesson-completed/${lessonId}`,
      { method: "POST" },
    );
  },
};
