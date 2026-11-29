"use client";

import { chapterService } from "@/features/admin/chapters/services/chapterService";
import { lessonService } from "@/features/admin/lessons/services/lessonService";
import { levelService } from "@/features/admin/levels/services/levelService";
import { queryKeys } from "@/lib/queryKeys";
import { useState } from "react";
import { useServerQuery } from "./useServerQuery";

export const ALL_CHAPTER_ID = "__all_chapters__";
export const ALL_LESSON_ID = "__all_lessons__";
const empty: never[] = [];

export function useCurriculumSelection({ allChapters = false, allLessons = false, loadLessons = true, loadChapters = true } = {}) {
  const [levelChoice, setLevelChoice] = useState<string | null>(null);
  const [chapterChoice, setChapterChoice] = useState<string | null>(null);
  const [lessonChoice, setLessonChoice] = useState<string | null>(null);
  const levelsQuery = useServerQuery(queryKeys.levels(), signal => levelService.getList(signal));
  const levels = levelsQuery.data ?? empty;
  const selectedLevelId = levelChoice === "" ? "" : levels.find(x => x.id === levelChoice)?.id ?? levels[0]?.id ?? "";
  const chaptersQuery = useServerQuery(queryKeys.chapters(selectedLevelId), signal => chapterService.getByLevelId(selectedLevelId, signal), loadChapters && !!selectedLevelId);
  const chapters = chaptersQuery.data ?? empty;
  const selectedChapterId = chapterChoice === "" ? "" : allChapters && chapterChoice === ALL_CHAPTER_ID ? ALL_CHAPTER_ID :
    chapters.find(x => x.id === chapterChoice)?.id ?? chapters[0]?.id ?? (allChapters && selectedLevelId ? ALL_CHAPTER_ID : "");
  const lessonsQuery = useServerQuery(queryKeys.lessons(selectedChapterId), signal => lessonService.getByChapterId(selectedChapterId, signal),
    loadLessons && !!selectedChapterId && selectedChapterId !== ALL_CHAPTER_ID);
  const lessons = lessonsQuery.data ?? empty;
  const selectedLessonId = lessonChoice === "" ? "" : allLessons && selectedChapterId ?
    (lessons.find(x => x.id === lessonChoice)?.id ?? ALL_LESSON_ID) : lessons.find(x => x.id === lessonChoice)?.id ?? lessons[0]?.id ?? "";

  const setSelectedLevelId = (id: string) => { setLevelChoice(id); setChapterChoice(null); setLessonChoice(null); };
  const setSelectedChapterId = (id: string) => { setChapterChoice(id); setLessonChoice(null); };
  return {
    levels, chapters, lessons, selectedLevelId, selectedChapterId, selectedLessonId,
    setSelectedLevelId, setSelectedChapterId, setSelectedLessonId: setLessonChoice,
    isLoading: levelsQuery.isLoading || chaptersQuery.isLoading || lessonsQuery.isLoading,
    queryError: levelsQuery.error ?? chaptersQuery.error ?? lessonsQuery.error,
  };
}
