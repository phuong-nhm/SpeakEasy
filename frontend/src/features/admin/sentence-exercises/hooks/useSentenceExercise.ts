import {
  CreateUpdateSentenceExerciseDto,
  ExerciseType,
  SectionType,
  SentenceExerciseDto
} from "@/features/admin/sentence-exercises/types/sentence-exercise";
import { useCurriculumSelection } from "@/hooks/useCurriculumSelection";
import { useServerMutation, useServerQuery } from "@/hooks/useServerQuery";
import { contentResources } from "@/lib/queryKeys";
import { useState } from "react";

import { sentenceExerciseService } from "../services/sentenceExerciseService";

export function useSentenceExercise() {
  const { mutateAsync: mutateCreate, error: mutateCreateError, isPending: mutateCreatePending, reset: resetCreate } = useServerMutation(
    (args: Parameters<typeof sentenceExerciseService.create>) => sentenceExerciseService.create(...args),
    ["sentence-exercises", "dialogue", ...contentResources],
  );
  const { mutateAsync: mutateUpdate, error: mutateUpdateError, isPending: mutateUpdatePending, reset: resetUpdate } = useServerMutation(
    (args: Parameters<typeof sentenceExerciseService.update>) => sentenceExerciseService.update(...args),
    ["sentence-exercises", "dialogue", ...contentResources],
  );
  const { mutateAsync: mutateDelete, error: mutateDeleteError, isPending: mutateDeletePending, reset: resetDelete } = useServerMutation(
    (args: Parameters<typeof sentenceExerciseService.delete>) => sentenceExerciseService.delete(...args),
    ["sentence-exercises", "dialogue", ...contentResources],
  );
  const { mutateAsync: mutateCreateMany, error: mutateCreateManyError, isPending: mutateCreateManyPending, reset: resetCreateMany } = useServerMutation(
    (args: Parameters<typeof sentenceExerciseService.createMany>) => sentenceExerciseService.createMany(...args),
    ["sentence-exercises", "dialogue", ...contentResources],
  );

  // Cascading Filter States
  const isSubmitting = mutateCreatePending || mutateUpdatePending || mutateDeletePending || mutateCreateManyPending;
  const curriculum = useCurriculumSelection();
  const { selectedLevelId, selectedChapterId, selectedLessonId, setSelectedLevelId, setSelectedChapterId, setSelectedLessonId } = curriculum;
  const levels = curriculum.levels.map(x => ({ id: x.id, title: x.name }));
  const chapters = curriculum.chapters;
  const lessons = curriculum.lessons;
  const dataQuery = useServerQuery(["sentence-exercises", "by-lesson", selectedLessonId], signal => sentenceExerciseService.getByLessonId(selectedLessonId, signal), !!selectedLessonId);
  const exercises = dataQuery.data ?? [];
  const isLoading = curriculum.isLoading || dataQuery.isLoading;
  const loading = isLoading;
  const queryError = mutateCreateError ?? mutateUpdateError ?? mutateDeleteError ?? mutateCreateManyError ?? curriculum.queryError ?? dataQuery.error;
  // Pagination
  const [currentPage, setCurrentPage] = useState<number>(1);
  const pageSize = 10;

  // Modal Control States
  const [isModalOpen, setIsModalOpen] = useState<boolean>(false);
  const [editingExercise, setEditingExercise] =
    useState<SentenceExerciseDto | null>(null);

  // Modal Import Hàng Loạt
  const [isImportModalOpen, setIsImportModalOpen] = useState<boolean>(false);

  const resetMutationErrors = () => { resetCreate(); resetUpdate(); resetDelete(); resetCreateMany(); };
  const handleLevelChange = (id: string) => { resetMutationErrors(); setSelectedLevelId(id); setCurrentPage(1); };
  const handleChapterChange = (id: string) => { resetMutationErrors(); setSelectedChapterId(id); setCurrentPage(1); };
  const handleLessonChange = (id: string) => { resetMutationErrors(); setSelectedLessonId(id); setCurrentPage(1); };
  const totalCount = exercises.length;
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
  if (dataQuery.data && currentPage > totalPages) {
    setCurrentPage(totalPages);
  }

  const pagedExercises = (() => {
    const start = (currentPage - 1) * pageSize;
    return exercises.slice(start, start + pageSize);
  })();

  const handlePageChange = (nextPage: number) => {
    resetMutationErrors();
    const normalizedPage = Math.min(Math.max(nextPage, 1), totalPages);
    setCurrentPage(normalizedPage);
  };

  // Modal Actions
  const openAddModal = () => {
    resetMutationErrors();
    setEditingExercise(null);
    setIsModalOpen(true);
  };

  const openEditModal = (exercise: SentenceExerciseDto) => {
    resetMutationErrors();
    setEditingExercise(exercise);
    setIsModalOpen(true);
  };

  const closeModal = () => {
    setIsModalOpen(false);
    setEditingExercise(null);
  };

  const openImportModal = () => {
    resetMutationErrors();
    setIsImportModalOpen(true);
  };

  const closeImportModal = () => {
    setIsImportModalOpen(false);
  };

  const handleImportMany = async (
    rawItems: (Omit<CreateUpdateSentenceExerciseDto, "lessonId"> & {
      lessonId?: string;
    })[],
    customLessonId?: string,
  ) => {
    resetMutationErrors();
    const targetLessonId = customLessonId || selectedLessonId;

    if (!targetLessonId || rawItems.length === 0) {
      alert("Vui lòng chọn Bài học và kiểm tra danh sách bài tập câu!");
      return;
    }

    try {
      const invalidBaseIndex = rawItems.findIndex(
        (item) =>
          item == null ||
          item.sectionType == null ||
          item.exerciseType == null ||
          !item.correctSentence?.trim(),
      );

      if (invalidBaseIndex >= 0) {
        throw new Error(
          `Phần tử thứ ${invalidBaseIndex + 1} không hợp lệ: bắt buộc sectionType, exerciseType, correctSentence.`,
        );
      }

      const invalidConditionalIndex = rawItems.findIndex((item) => {
        if (item.exerciseType === ExerciseType.AnswerQuestion) {
          return !item.promptText?.trim();
        }

        if (item.exerciseType === ExerciseType.TranslateFromVietnamese) {
          return !item.vietnameseTranslation?.trim();
        }

        if (item.exerciseType === ExerciseType.ListenChoose) {
          return !item.distractorSentence?.trim();
        }

        return false;
      });

      if (invalidConditionalIndex >= 0) {
        throw new Error(
          `Phần tử thứ ${invalidConditionalIndex + 1} thiếu trường theo exerciseType (promptText / vietnameseTranslation / distractorSentence).`,
        );
      }

      const payload: CreateUpdateSentenceExerciseDto[] = rawItems.map(
        (item) => ({
          ...item,
          audioUrl:
            item.audioUrl && item.audioUrl.trim() ? item.audioUrl : undefined,
          sectionType: item.sectionType ?? SectionType.Grammar,
          exerciseType: item.exerciseType ?? ExerciseType.WordOrder,
          lessonId: item.lessonId || targetLessonId,
        }),
      );

      await mutateCreateMany([payload]);

      setIsImportModalOpen(false);

    } catch (err) {
      console.error("Lỗi khi import danh sách bài tập câu:", err);
      throw err;
    } finally {
    }
  };

  // CRUD Actions
  const createExercise = async (input: CreateUpdateSentenceExerciseDto) => {
    resetMutationErrors();
    try {
      await mutateCreate([input]);
      closeModal();
    } catch (error) {
      console.error("Failed to create exercise:", error);
    }
  };

  const updateExercise = async (
    id: string,
    input: CreateUpdateSentenceExerciseDto,
  ) => {
    resetMutationErrors();
    try {
      await mutateUpdate([id, input]);
      closeModal();
    } catch (error) {
      console.error("Failed to update exercise:", error);
    }
  };

  const deleteExercise = async (id: string) => {
    resetMutationErrors();
    if (confirm("Bạn có chắc chắn muốn xóa bài tập này?")) {
      try {
        await mutateDelete([id]);
      } catch (error) {
        console.error("Failed to delete exercise:", error);
      }
    }
  };

  return {
    resetMutationErrors,
    queryError,
    levels,
    selectedLevelId,
    handleLevelChange,
    chapters,
    selectedChapterId,
    handleChapterChange,
    lessons,
    selectedLessonId,
    setSelectedLessonId: handleLessonChange,
    filteredExercises: pagedExercises,
    loading,
    currentPage,
    pageSize,
    totalCount,
    totalPages,
    handlePageChange,
    isModalOpen,
    editingExercise,
    isImportModalOpen,
    isSubmitting,
    openAddModal,
    openEditModal,
    closeModal,
    openImportModal,
    closeImportModal,
    handleImportMany,
    createExercise,
    updateExercise,
    deleteExercise,
  };
}
