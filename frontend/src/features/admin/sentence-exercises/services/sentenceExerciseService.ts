import { lessonService } from "@/features/admin/lessons/services/lessonService";
import {
  CreateUpdateSentenceExerciseDto,
  SentenceExerciseDto,
} from "@/features/admin/sentence-exercises/types/sentence-exercise";
import { API_BASE_URL, apiClient, resolveMediaUrl } from "@/lib/apiClient";

const API_BASE_ORIGIN = (() => {
  try {
    return new URL(API_BASE_URL).origin;
  } catch {
    return "";
  }
})();

const normalizeExercise = (
  exercise: SentenceExerciseDto,
): SentenceExerciseDto => ({
  ...exercise,
  audioUrl: resolveMediaUrl(exercise.audioUrl),
});

const toRelativeAudioUrl = (audioUrl?: string): string | undefined => {
  if (!audioUrl) {
    return undefined;
  }

  // NẾU LÀ LINK CLOUDINARY HOẶC LINK HTTP KHÁC -> GIỮ NGUYÊN GỐC
  if (/^https?:\/\//i.test(audioUrl)) {
    try {
      const parsed = new URL(audioUrl);
      if (parsed.origin === API_BASE_ORIGIN) {
        return `${parsed.pathname}${parsed.search}${parsed.hash}`;
      }
      return audioUrl; // Giữ nguyên link Cloudinary, không bóc tách hay thêm dấu /
    } catch {
      return audioUrl;
    }
  }

  if (audioUrl.startsWith("/")) {
    return audioUrl;
  }

  return `/${audioUrl}`;
};
const normalizeInputForWrite = (
  input: CreateUpdateSentenceExerciseDto,
): CreateUpdateSentenceExerciseDto => ({
  ...input,
  audioUrl: toRelativeAudioUrl(input.audioUrl),
});

export const sentenceExerciseService = {
  getByChapterId: async (chapterId: string, signal?: AbortSignal): Promise<SentenceExerciseDto[]> => {
    if (!chapterId) {
      return [];
    }

    const lessons = await lessonService.getByChapterId(chapterId, signal);
    const byLesson = await Promise.all(
      lessons.map((lesson) => sentenceExerciseService.getByLessonId(lesson.id, signal)),
    );

    return byLesson
      .flat()
      .filter((exercise) => !!exercise.dialogueGroupId)
      .sort((a, b) => {
        const groupCompare = (a.dialogueGroupId || "").localeCompare(
          b.dialogueGroupId || "",
        );
        if (groupCompare !== 0) return groupCompare;
        return (a.orderInGroup ?? 0) - (b.orderInGroup ?? 0);
      });
  },

  getByLessonId: async (lessonId: string, signal?: AbortSignal): Promise<SentenceExerciseDto[]> => {
    const data = await apiClient<SentenceExerciseDto[]>(
      `/api/app/sentence-exercise/by-lesson/${lessonId}`, { signal },
    );
    return data.map(normalizeExercise);
  },

  createMany: async (
    inputs: CreateUpdateSentenceExerciseDto[],
  ): Promise<SentenceExerciseDto[]> => {
    const normalizedInputs = inputs.map(normalizeInputForWrite);
    const data = await apiClient<SentenceExerciseDto[]>(
      "/api/app/sentence-exercise/many",
      {
        method: "POST",
        body: JSON.stringify(normalizedInputs),
      },
    );
    return data.map(normalizeExercise);
  },

  create: async (
    input: CreateUpdateSentenceExerciseDto,
  ): Promise<SentenceExerciseDto> => {
    const normalizedInput = normalizeInputForWrite(input);
    const data = await apiClient<SentenceExerciseDto>(
      "/api/app/sentence-exercise",
      {
        method: "POST",
        body: JSON.stringify(normalizedInput),
      },
    );
    return normalizeExercise(data);
  },

  update: async (
    id: string,
    input: CreateUpdateSentenceExerciseDto,
  ): Promise<SentenceExerciseDto> => {
    const normalizedInput = normalizeInputForWrite(input);
    const data = await apiClient<SentenceExerciseDto>(
      `/api/app/sentence-exercise/${id}`,
      {
        method: "PUT",
        body: JSON.stringify(normalizedInput),
      },
    );
    return normalizeExercise(data);
  },

  delete: async (id: string): Promise<void> => {
    await apiClient<void>(`/api/app/sentence-exercise/${id}`, {
      method: "DELETE",
    });
  },
};
