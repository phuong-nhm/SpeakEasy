"use client";

import { sentenceExerciseService } from "@/features/admin/sentence-exercises/services/sentenceExerciseService";
import {
  CreateUpdateSentenceExerciseDto,
  ExerciseType,
  SectionType,
  SentenceExerciseDto,
} from "@/features/admin/sentence-exercises/types/sentence-exercise";
import { useAuthContext } from "@/features/frontend/auth/contexts/AuthContext";
import { useCurriculumSelection } from "@/hooks/useCurriculumSelection";
import { useServerMutation } from "@/hooks/useServerQuery";
import { contentResources, queryKeys } from "@/lib/queryKeys";
import { useQueries } from "@tanstack/react-query";
import { useState } from "react";

interface DialogueSubmitInput {
  lessonId: string;
  partACorrectSentence: string;
  partADistractorSentence: string;
  partBCorrectSentence: string;
  partBVietnameseTranslation: string;
}

const buildUuid = () => {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }

  return `${Date.now()}-${Math.random().toString(16).slice(2)}-${Math.random().toString(16).slice(2)}`;
};

const sortDialogues = (items: SentenceExerciseDto[]): SentenceExerciseDto[] =>
  [...items].sort((a, b) => {
    const groupCompare = (a.dialogueGroupId || "").localeCompare(
      b.dialogueGroupId || "",
    );
    if (groupCompare !== 0) return groupCompare;
    return (a.orderInGroup ?? 0) - (b.orderInGroup ?? 0);
  });

export function useAdminListeningDialogue() {
  const { mutateAsync: mutateUpdate, error: mutateUpdateError, reset: resetUpdate } = useServerMutation(
    (args: Parameters<typeof sentenceExerciseService.update>) => sentenceExerciseService.update(...args),
    ["sentence-exercises", "dialogue", ...contentResources],
  );
  const { mutateAsync: mutateDelete, error: mutateDeleteError, reset: resetDelete } = useServerMutation(
    (args: Parameters<typeof sentenceExerciseService.delete>) => sentenceExerciseService.delete(...args),
    ["sentence-exercises", "dialogue", ...contentResources],
  );
  const { mutateAsync: mutateCreateMany, error: mutateCreateManyError, reset: resetCreateMany } = useServerMutation(
    (args: Parameters<typeof sentenceExerciseService.createMany>) => sentenceExerciseService.createMany(...args),
    ["sentence-exercises", "dialogue", ...contentResources],
  );

  const curriculum = useCurriculumSelection();
  const { levels, chapters, lessons, selectedLevelId, selectedChapterId, setSelectedLevelId, setSelectedChapterId } = curriculum;
  const { sessionId, isAuthenticated } = useAuthContext();
  const exercises = useQueries({
    queries: lessons.map(lesson => ({
      queryKey: queryKeys.scoped(sessionId, ["sentence-exercises", "by-lesson", lesson.id]),
      queryFn: ({ signal }: { signal: AbortSignal; }) => sentenceExerciseService.getByLessonId(lesson.id, signal),
      enabled: isAuthenticated,
    }))
  });
  const dialogues = sortDialogues(exercises.flatMap(query => query.data ?? []).filter(item => !!item.dialogueGroupId?.trim()));
  const isLoading = curriculum.isLoading || exercises.some(query => query.isLoading);
  const queryError = mutateUpdateError ?? mutateDeleteError ?? mutateCreateManyError ?? curriculum.queryError ?? exercises.find(query => query.error)?.error;
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const resetMutationErrors = () => { resetUpdate(); resetDelete(); resetCreateMany(); };

  const editingDialogue = (() => dialogues.find((item) => item.id === editingId) || null)();

  const handleSelectChapter = (chapterId: string) => {
    resetMutationErrors();
    setSelectedChapterId(chapterId);
    setEditingId(null);
  };

  const handleLevelChange = (levelId: string) => {
    resetMutationErrors();
    setSelectedLevelId(levelId);
    setEditingId(null);
  };

  const handleOpenModal = (id?: string) => {
    resetMutationErrors();
    setEditingId(id ?? null);
    setIsModalOpen(true);
  };

  const handleCloseModal = () => {
    setIsModalOpen(false);
    setEditingId(null);
  };

  const handleSubmit = async (input: DialogueSubmitInput) => {
    resetMutationErrors();
    setIsSubmitting(true);
    try {
      const dialogueGroupId = buildUuid();
      const payload: CreateUpdateSentenceExerciseDto[] = [
        {
          lessonId: input.lessonId,
          sectionType: SectionType.Dialogue,
          exerciseType: ExerciseType.ListenChoose,
          correctSentence: input.partACorrectSentence.trim(),
          distractorSentence: input.partADistractorSentence.trim(),
          promptText: "",
          dialogueGroupId,
          orderInGroup: 1,
        },
        {
          lessonId: input.lessonId,
          sectionType: SectionType.Dialogue,
          exerciseType: ExerciseType.TranslateFromVietnamese,
          correctSentence: input.partBCorrectSentence.trim(),
          vietnameseTranslation: input.partBVietnameseTranslation.trim(),
          distractorSentence: "",
          promptText: "",
          dialogueGroupId,
          orderInGroup: 2,
        },
      ];

      if (editingDialogue) {
        const payloadForEdit: CreateUpdateSentenceExerciseDto = {
          lessonId: input.lessonId,
          sectionType: SectionType.Dialogue,
          exerciseType: ExerciseType.ListenChoose,
          correctSentence: input.partACorrectSentence.trim(),
          distractorSentence: input.partADistractorSentence.trim(),
          dialogueGroupId: editingDialogue.dialogueGroupId || dialogueGroupId,
          orderInGroup: editingDialogue.orderInGroup ?? 1,
        };

        await mutateUpdate([editingDialogue.id,
          payloadForEdit]);
      } else {
        await mutateCreateMany([payload]);
      }

      handleCloseModal();
    } catch (error) {
      console.error("Lỗi lưu dialogue:", error);
      throw error;
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleImportMany = async (
    rawItems: (Omit<CreateUpdateSentenceExerciseDto, "lessonId"> & {
      lessonId?: string;
    })[],
  ): Promise<number> => {
    resetMutationErrors();
    if (rawItems.length === 0) {
      throw new Error("Danh sách import rỗng.");
    }

    setIsSubmitting(true);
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
      const dialogueGroupMap = new Map<number, string>();
      const payload: CreateUpdateSentenceExerciseDto[] = rawItems.map(
        (item, index) => {
          let groupId: string;

          if (item.dialogueGroupId?.trim().toLowerCase() === "auto") {
            // Part A (orderInGroup=1) → tạo UUID mới
            if (item.orderInGroup === 1) {
              groupId = buildUuid();
              dialogueGroupMap.set(index, groupId);
            }
            // Part B (orderInGroup=2) → dùng UUID của Part A trước nó
            else if (item.orderInGroup === 2) {
              groupId = dialogueGroupMap.get(index - 1) || buildUuid();
            } else {
              groupId = buildUuid();
            }
          } else {
            groupId = item.dialogueGroupId?.trim() || "";
          }

          return {
            lessonId: (item.lessonId || "").trim(),
            sectionType: item.sectionType,
            exerciseType: item.exerciseType,
            correctSentence: item.correctSentence.trim(),
            audioUrl:
              item.audioUrl && item.audioUrl.trim()
                ? item.audioUrl.trim()
                : undefined,
            promptText: item.promptText?.trim() || "",
            vietnameseTranslation:
              item.vietnameseTranslation?.trim() || undefined,
            distractorSentence: item.distractorSentence?.trim() || "",
            dialogueGroupId: groupId || undefined, // ← Thêm cái này
            orderInGroup: item.orderInGroup,
          };
        },
      );

      const invalidLessonIndex = payload.findIndex(
        (item) => !item.lessonId?.trim(),
      );
      if (invalidLessonIndex >= 0) {
        throw new Error(
          `Phần tử thứ ${invalidLessonIndex + 1} thiếu lessonId.`,
        );
      }

      const invalidDialogueIndex = payload.findIndex(
        (item) => item.sectionType !== SectionType.Dialogue,
      );
      if (invalidDialogueIndex >= 0) {
        throw new Error(
          `Phần tử thứ ${invalidDialogueIndex + 1} phải có sectionType = Dialogue (3).`,
        );
      }

      const invalidExerciseTypeIndex = payload.findIndex(
        (item) =>
          item.exerciseType !== ExerciseType.ListenChoose &&
          item.exerciseType !== ExerciseType.TranslateFromVietnamese,
      );
      if (invalidExerciseTypeIndex >= 0) {
        throw new Error(
          `Phần tử thứ ${invalidExerciseTypeIndex + 1} chỉ hỗ trợ exerciseType = ListenChoose (4) hoặc TranslateFromVietnamese (3).`,
        );
      }

      const invalidConditionalIndex = payload.findIndex((item) => {
        if (item.exerciseType === ExerciseType.ListenChoose) {
          return !item.distractorSentence?.trim();
        }

        if (item.exerciseType === ExerciseType.TranslateFromVietnamese) {
          return !item.vietnameseTranslation?.trim();
        }

        return false;
      });
      if (invalidConditionalIndex >= 0) {
        throw new Error(
          `Phần tử thứ ${invalidConditionalIndex + 1} thiếu trường bắt buộc theo exerciseType.`,
        );
      }

      await mutateCreateMany([payload]);

      handleCloseModal();
      return payload.length;
    } catch (error) {
      console.error("Lỗi import dialogue:", error);
      throw error;
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async (id: string) => {
    resetMutationErrors();
    if (!confirm("Bạn có chắc chắn muốn xóa dialogue sentence này?")) {
      return;
    }

    try {
      await mutateDelete([id]);
    } catch (error) {
      console.error("Lỗi xóa dialogue:", error);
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
    lessons,
    dialogues,
    editingId,
    editingDialogue,
    isLoading,
    isModalOpen,
    isSubmitting,
    handleSelectChapter,
    handleOpenModal,
    handleCloseModal,
    handleSubmit,
    handleImportMany,
    handleDelete,
  };
}
