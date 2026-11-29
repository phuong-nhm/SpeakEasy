import {
  ChapterDto,
  LevelDto,
  PagedResultDto,
} from "@/features/frontend/dashboard/types/roadmap";
import {
  CheckMatchingAnswerRequest,
  MatchingGameDto,
} from "@/features/frontend/lesson/types/lesson";
import { apiClient } from "@/lib/apiClient";

export const matchingGameService = {
  getLevels: async (signal?: AbortSignal): Promise<PagedResultDto<LevelDto>> => {
    return apiClient<PagedResultDto<LevelDto>>(
      "/api/app/level?MaxResultCount=100",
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

  getGameForChapter: async (
    chapterId: string,
    count?: number, signal?: AbortSignal
  ): Promise<MatchingGameDto> => {
    const query = count ? `?count=${count}` : "";
    return apiClient<MatchingGameDto>(
      `/api/app/matching-game/game-for-chapter/${chapterId}${query}`,
      { signal, method: "GET" },
    );
  },

  checkAnswer: async (input: CheckMatchingAnswerRequest): Promise<boolean> => {
    return apiClient<boolean>("/api/app/matching-game/check-answer", {
      method: "POST",
      body: JSON.stringify(input),
    });
  },
};
