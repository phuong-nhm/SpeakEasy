"use client";

import { useAuthContext } from "@/features/frontend/auth/contexts/AuthContext";
import { useServerMutation, useServerQuery } from "@/hooks/useServerQuery";
import { queryKeys } from "@/lib/queryKeys";
import { useQueries } from "@tanstack/react-query";
import { useCallback, useMemo, useState } from "react";

import { LessonDto } from "@/features/frontend/lesson/types/lesson";
import { roadmapService } from "../services/roadmapService";
import {
  ChapterDto,
  LessonStatus,
  LevelDto,
  RoadmapChapterView,
  RoadmapLessonView,
  UserProgressDto,
} from "../types/roadmap";

const sortByOrderIndex = <T extends { orderIndex: number; }>(items: T[]) =>
  [...items].sort((a, b) => a.orderIndex - b.orderIndex);

function buildLessonViews(
  lessons: LessonDto[],
  chapterId: string,
  completedLessonIds: Set<string>,
): RoadmapLessonView[] {
  const sorted = sortByOrderIndex(lessons);

  return sorted.reduce<RoadmapLessonView[]>((acc, lesson, index) => {
    const isCompleted = completedLessonIds.has(lesson.id);
    const previousCompleted =
      index === 0 || acc[index - 1].status === "completed";

    let status: LessonStatus;
    if (isCompleted) {
      status = "completed";
    } else if (previousCompleted) {
      status = "unlocked";
    } else {
      status = "locked";
    }

    acc.push({
      id: lesson.id,
      chapterId,
      title: lesson.title,
      orderIndex: lesson.orderIndex,
      lessonType: lesson.lessonType,
      status,
    });

    return acc;
  }, []);
}

function getChapterStatus(lessons: RoadmapLessonView[]): LessonStatus {
  if (lessons.length === 0) return "locked";
  if (lessons.every((lesson) => lesson.status === "completed")) {
    return "completed";
  }
  if (lessons[0].status === "locked") {
    return "locked";
  }
  return "unlocked";
}

const empty: never[] = [];

export function useRoadmap() {
  const { sessionId, isAuthenticated } = useAuthContext();

  const [selectedLevelId, setSelectedLevelIdState] = useState<string | null>(
    null,
  );
  const [selectedChapterId, setSelectedChapterIdState] = useState<
    string | null
  >(null);

  // ==========================================
  // BÀI TẬP 1: Khởi tạo các Query cơ bản
  // ==========================================
  const levelsQuery = useServerQuery(queryKeys.levels(100), signal => roadmapService.getLevels(100, signal));
  const progressQuery = useServerQuery(queryKeys.progress, signal => roadmapService.getMyProgress(signal));

  const levels: LevelDto[] = levelsQuery.data?.items ?? empty;
  const progress: UserProgressDto[] = progressQuery.data ?? empty;

  // Level đang hiệu lực: cái user bấm chọn, hoặc cái đầu tiên nếu chưa chọn gì
  const effectiveLevelId = selectedLevelId ?? levels[0]?.id ?? null;

  // ==========================================
  // BÀI TẬP 2: Dependent Query (chaptersQuery)
  // ==========================================
  const chaptersQuery = useServerQuery(queryKeys.chapters(effectiveLevelId ?? ""), signal => roadmapService.getChaptersByLevel(effectiveLevelId!, signal), !!effectiveLevelId);

  const chapters: ChapterDto[] = useMemo(
    () => sortByOrderIndex(chaptersQuery.data ?? []),
    [chaptersQuery.data],
  );

  // ==========================================
  // BÀI TẬP 3: Đa truy vấn động với useQueries
  // ==========================================
  const lessonQueries = useQueries({
    queries: chapters.map((chapter) => ({
      queryKey: queryKeys.scoped(sessionId, queryKeys.lessons(chapter.id)),
      queryFn: ({ signal }: { signal: AbortSignal; }) => roadmapService.getLessonsByChapter(chapter.id, signal),
      enabled: isAuthenticated,
    })),
  });

  const loadingLessons = lessonQueries.some((q) => q.isLoading);
  const lessonsUpdatedKey = lessonQueries.map((q) => q.dataUpdatedAt).join(",");
  const lessonsByChapter = useMemo(() => {
    const map: Record<string, LessonDto[]> = {};
    chapters.forEach((chapter, index) => {
      map[chapter.id] = lessonQueries[index]?.data ?? [];
    });
    return map;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chapters, lessonsUpdatedKey]);

  const completedLessonIds = useMemo(() => {
    return new Set(
      progress.filter((p) => p.isCompleted).map((p) => p.lessonId),
    );
  }, [progress]);

  // 4. Ráp Chapter + Lesson thô thành cây có status đầy đủ
  const roadmapChapters: RoadmapChapterView[] = useMemo(() => {
    return chapters.reduce<RoadmapChapterView[]>((acc, chapter, index) => {
      const lessons = buildLessonViews(
        lessonsByChapter[chapter.id] ?? [],
        chapter.id,
        completedLessonIds,
      );

      const naturalStatus = getChapterStatus(lessons);
      const previousChapterCompleted =
        index === 0 || acc[index - 1].status === "completed";
      const status: LessonStatus = previousChapterCompleted
        ? naturalStatus
        : "locked";

      acc.push({
        id: chapter.id,
        levelId: chapter.levelId,
        title: chapter.title,
        orderIndex: chapter.orderIndex,
        lessons,
        status,
      });

      return acc;
    }, []);
  }, [chapters, lessonsByChapter, completedLessonIds]);

  const selectedLevel = useMemo(
    () => levels.find((level) => level.id === effectiveLevelId) ?? null,
    [levels, effectiveLevelId],
  );

  const effectiveChapterId =
    selectedChapterId ?? roadmapChapters[0]?.id ?? null;

  const selectedChapter = useMemo(
    () =>
      roadmapChapters.find((chapter) => chapter.id === effectiveChapterId) ??
      roadmapChapters[0] ??
      null,
    [roadmapChapters, effectiveChapterId],
  );

  const handleSelectLevel = useCallback((levelId: string) => {
    setSelectedLevelIdState(levelId);
    setSelectedChapterIdState(null);
  }, []);

  const handleSelectChapter = useCallback((chapterId: string) => {
    setSelectedChapterIdState(chapterId);
  }, []);

  // ==========================================
  // Lưu tiến độ rồi invalidate cache sau khi mutation thành công.
  // ==========================================
  const markLessonMutation = useServerMutation(roadmapService.markLessonCompleted, ["user-progress"]);

  const markLessonCompleted = useCallback(
    async (lessonId: string) => {
      try {
        await markLessonMutation.mutateAsync(lessonId);
      } catch {
        // TODO: thêm toast báo lỗi nếu cần
      }
    },
    [markLessonMutation],
  );

  const error =
    levelsQuery.isError || progressQuery.isError || chaptersQuery.isError || lessonQueries.some(query => query.isError)
      ? "Không thể tải dữ liệu lộ trình học."
      : null;

  return {
    levels,
    selectedLevel,
    selectedLevelId: effectiveLevelId,
    chapters: roadmapChapters,
    selectedChapter,
    selectedChapterId: effectiveChapterId,
    loading: levelsQuery.isLoading || progressQuery.isLoading,
    loadingLevelDetail: chaptersQuery.isLoading || loadingLessons,
    error,
    setSelectedLevelId: handleSelectLevel,
    setSelectedChapterId: handleSelectChapter,
    markLessonCompleted,
  };
}
