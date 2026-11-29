"use client";

import { lessonService } from "@/features/admin/lessons/services/lessonService";
import { LessonDto, LessonType } from "@/features/admin/lessons/types/lesson";
import { useCurriculumSelection } from "@/hooks/useCurriculumSelection";
import { useServerMutation } from "@/hooks/useServerQuery";
import { contentResources } from "@/lib/queryKeys";
import { useState } from "react";

export function useAdminLessons() {
  const { mutateAsync: mutateCreate, error: mutateCreateError, reset: resetCreate } = useServerMutation(
    (args: Parameters<typeof lessonService.create>) => lessonService.create(...args),
    ["lessons", "user-progress", ...contentResources],
  );
  const { mutateAsync: mutateUpdate, error: mutateUpdateError, reset: resetUpdate } = useServerMutation(
    (args: Parameters<typeof lessonService.update>) => lessonService.update(...args),
    ["lessons", "user-progress", ...contentResources],
  );
  const { mutateAsync: mutateDelete, error: mutateDeleteError, reset: resetDelete } = useServerMutation(
    (args: Parameters<typeof lessonService.delete>) => lessonService.delete(...args),
    ["lessons", "user-progress", ...contentResources],
  );

  const { levels, chapters, lessons, selectedLevelId, selectedChapterId,
    setSelectedLevelId, setSelectedChapterId, isLoading, queryError: curriculumError } = useCurriculumSelection();
  const queryError = mutateCreateError ?? mutateUpdateError ?? mutateDeleteError ?? curriculumError;
  // Modal States
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingLesson, setEditingLesson] = useState<LessonDto | null>(null);
  const [title, setTitle] = useState("");
  const [lessonType, setLessonType] = useState<LessonType>(LessonType.Combined);
  const [orderIndex, setOrderIndex] = useState(1);
  const [grammarTopic, setGrammarTopic] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const resetMutationErrors = () => { resetCreate(); resetUpdate(); resetDelete(); };

  // Handlers
  const handleLevelChange = (levelId: string) => {
    resetMutationErrors();
    setSelectedLevelId(levelId);
  };

  const handleChapterChange = (chapterId: string) => {
    resetMutationErrors();
    setSelectedChapterId(chapterId);
  };

  const openCreateModal = () => {
    resetMutationErrors();
    setEditingLesson(null);
    setTitle("");
    setLessonType(LessonType.Combined);
    setOrderIndex(lessons.length + 1);
    setGrammarTopic("");
    setIsModalOpen(true);
  };

  const openEditModal = (les: LessonDto) => {
    resetMutationErrors();
    setEditingLesson(les);
    setTitle(les.title);
    setLessonType(les.lessonType);
    setOrderIndex(les.orderIndex);
    setGrammarTopic(les.grammarTopic ?? "");
    setIsModalOpen(true);
  };

  const closeModal = () => {
    setIsModalOpen(false);
    setEditingLesson(null);
    setTitle("");
    setGrammarTopic("");
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    resetMutationErrors();
    if (!title.trim() || !selectedChapterId) return;

    setIsSubmitting(true);
    try {
      const payload = {
        title,
        lessonType: Number(lessonType),
        orderIndex,
        chapterId: selectedChapterId,
        grammarTopic: grammarTopic.trim() || undefined,
      };

      if (editingLesson) {
        await mutateUpdate([editingLesson.id, payload]);
      } else {
        await mutateCreate([payload]);
      }

      closeModal();
    } catch (err) {
      console.error("Lỗi khi lưu lesson:", err);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async (id: string) => {
    resetMutationErrors();
    if (!confirm("Bạn có chắc chắn muốn xóa bài học này?")) return;

    try {
      await mutateDelete([id]);
    } catch (err) {
      console.error("Lỗi khi xóa lesson:", err);
    }
  };

  return {
    queryError,
    levels,
    selectedLevelId,
    chapters,
    selectedChapterId,
    lessons,
    isLoading,
    isModalOpen,
    editingLesson,
    title,
    setTitle,
    lessonType,
    setLessonType,
    orderIndex,
    setOrderIndex,
    grammarTopic,
    setGrammarTopic,
    isSubmitting,
    handleLevelChange,
    handleChapterChange,
    openCreateModal,
    openEditModal,
    closeModal,
    handleSubmit,
    handleDelete,
  };
}
