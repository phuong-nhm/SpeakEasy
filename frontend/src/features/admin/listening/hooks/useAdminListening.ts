"use client";

import { listeningService } from "@/features/admin/listening/services/listeningService";
import {
  CreateUpdateListeningPassageDto,
  ListeningPassageDto,
} from "@/features/admin/listening/types/listening";
import { useCurriculumSelection } from "@/hooks/useCurriculumSelection";
import { useServerMutation, useServerQuery } from "@/hooks/useServerQuery";
import { useState } from "react";

export function useAdminListening() {
  const { mutateAsync: mutateCreate, error: mutateCreateError, reset: resetCreate } = useServerMutation(
    (args: Parameters<typeof listeningService.create>) => listeningService.create(...args),
    ["listening-passages", "listening-passage"],
  );
  const { mutateAsync: mutateUpdate, error: mutateUpdateError, reset: resetUpdate } = useServerMutation(
    (args: Parameters<typeof listeningService.update>) => listeningService.update(...args),
    ["listening-passages", "listening-passage"],
  );
  const { mutateAsync: mutateDelete, error: mutateDeleteError, reset: resetDelete } = useServerMutation(
    (args: Parameters<typeof listeningService.delete>) => listeningService.delete(...args),
    ["listening-passages", "listening-passage"],
  );
  const { mutateAsync: mutateCreateMany, error: mutateCreateManyError, reset: resetCreateMany } = useServerMutation(
    (args: Parameters<typeof listeningService.createMany>) => listeningService.createMany(...args),
    ["listening-passages", "listening-passage"],
  );

  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [isImportSubmitting, setIsImportSubmitting] = useState(false);
  const curriculum = useCurriculumSelection({ loadLessons: false });
  const { levels, chapters, selectedLevelId, selectedChapterId, setSelectedLevelId, setSelectedChapterId } = curriculum;
  const passagesQuery = useServerQuery(["listening-passages", "by-level", selectedLevelId], signal => listeningService.getList(selectedLevelId, signal), !!selectedLevelId);
  const passages = passagesQuery.data ?? [];
  const isLoading = curriculum.isLoading || passagesQuery.isLoading;
  const queryError = mutateCreateError ?? mutateUpdateError ?? mutateDeleteError ?? mutateCreateManyError ?? curriculum.queryError ?? passagesQuery.error;
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingPassage, setEditingPassage] =
    useState<ListeningPassageDto | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isGeneratingAudio, setIsGeneratingAudio] = useState(false);
  const resetMutationErrors = () => { resetCreate(); resetUpdate(); resetDelete(); resetCreateMany(); };

  const openImportModal = () => {
    resetMutationErrors();
    setIsImportModalOpen(true);
  };

  const closeImportModal = () => {
    setIsImportModalOpen(false);
  };

  const handleImport = async (items: CreateUpdateListeningPassageDto[]) => {
    resetMutationErrors();
    setIsImportSubmitting(true);
    try {
      await mutateCreateMany([items]);
      closeImportModal();
    } finally {
      setIsImportSubmitting(false);
    }
  };

  const visiblePassages = (() => {
    const chapterOrder = new Map(
      chapters.map((chapter, index) => [chapter.id, index]),
    );

    return [...passages]
      .filter(
        (passage) =>
          chapterOrder.has(passage.chapterId) &&
          (!selectedChapterId || passage.chapterId === selectedChapterId),
      )
      .sort((a, b) => {
        const chapterOrderDiff =
          (chapterOrder.get(a.chapterId) ?? 0) -
          (chapterOrder.get(b.chapterId) ?? 0);
        if (chapterOrderDiff !== 0) return chapterOrderDiff;
        return a.title.localeCompare(b.title);
      });
  })();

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
    setEditingPassage(null);
    setIsModalOpen(true);
  };

  const openEditModal = (passage: ListeningPassageDto) => {
    resetMutationErrors();
    setEditingPassage(passage);
    setIsModalOpen(true);
  };

  const closeModal = () => {
    setEditingPassage(null);
    setIsModalOpen(false);
  };

  const handleGenerateAudio = async (transcript: string) => {
    resetMutationErrors();
    setIsGeneratingAudio(true);
    try {
      return await listeningService.generateAudioFromTranscript(transcript);
    } finally {
      setIsGeneratingAudio(false);
    }
  };

  const handleSubmit = async (payload: CreateUpdateListeningPassageDto) => {
    resetMutationErrors();
    setIsSubmitting(true);
    try {
      if (editingPassage) {
        await mutateUpdate([editingPassage.id, payload]);
      } else {
        await mutateCreate([payload]);
      }

      closeModal();
    } catch (error) {
      console.error("Lỗi lưu bài nghe:", error);
      throw error;
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async (id: string) => {
    resetMutationErrors();
    if (!confirm("Bạn có chắc chắn muốn xóa bài nghe này?")) {
      return;
    }

    try {
      await mutateDelete([id]);
    } catch (error) {
      console.error("Lỗi khi xóa bài nghe:", error);
    }
  };

  return {
    resetMutationErrors,
    queryError,
    levels,
    selectedLevelId,
    chapters,
    selectedChapterId,
    visiblePassages,
    isLoading,
    isModalOpen,
    editingPassage,
    isSubmitting,
    isGeneratingAudio,
    handleLevelChange,
    handleChapterChange,
    openCreateModal,
    openEditModal,
    closeModal,
    handleGenerateAudio,
    handleSubmit,
    handleDelete,
    isImportModalOpen,
    isImportSubmitting,
    openImportModal,
    closeImportModal,
    handleImport,
  };
}
