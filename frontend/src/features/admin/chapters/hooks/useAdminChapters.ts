"use client";

import { chapterService } from "@/features/admin/chapters/services/chapterService";
import { ChapterDto } from "@/features/admin/chapters/types/chapter";
import { useCurriculumSelection } from "@/hooks/useCurriculumSelection";
import { useServerMutation, useServerQuery } from "@/hooks/useServerQuery";
import { contentResources, queryKeys } from "@/lib/queryKeys";
import { useState } from "react";

export function useAdminChapters() {
  const { mutateAsync: mutateCreate, error: mutateCreateError, reset: resetCreate } = useServerMutation(
    (args: Parameters<typeof chapterService.create>) => chapterService.create(...args),
    ["chapters", "lessons", ...contentResources],
  );
  const { mutateAsync: mutateUpdate, error: mutateUpdateError, reset: resetUpdate } = useServerMutation(
    (args: Parameters<typeof chapterService.update>) => chapterService.update(...args),
    ["chapters", "lessons", ...contentResources],
  );
  const { mutateAsync: mutateDelete, error: mutateDeleteError, reset: resetDelete } = useServerMutation(
    (args: Parameters<typeof chapterService.delete>) => chapterService.delete(...args),
    ["chapters", "lessons", ...contentResources],
  );

  const curriculum = useCurriculumSelection({ loadLessons: false, loadChapters: false });
  const { levels, selectedLevelId, setSelectedLevelId } = curriculum;
  const [pageIndex, setPageIndex] = useState(1);
  const pageSize = 10;
  const chaptersQuery = useServerQuery(queryKeys.chaptersPage(selectedLevelId, (pageIndex - 1) * pageSize, pageSize),
    signal => chapterService.getByLevelIdPaged(selectedLevelId, { skipCount: (pageIndex - 1) * pageSize, maxResultCount: pageSize }, signal), !!selectedLevelId);
  const chapters = chaptersQuery.data?.items ?? [];
  const totalCount = chaptersQuery.data?.totalCount ?? 0;
  const isLoading = curriculum.isLoading || chaptersQuery.isLoading;
  const queryError = mutateCreateError ?? mutateUpdateError ?? mutateDeleteError ?? curriculum.queryError ?? chaptersQuery.error;
  const [isModalOpen, setIsModalOpen] = useState<boolean>(false);
  const [editingChapter, setEditingChapter] = useState<ChapterDto | null>(null);
  const [title, setTitle] = useState<string>("");
  const [orderIndex, setOrderIndex] = useState<number>(1);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const resetMutationErrors = () => { resetCreate(); resetUpdate(); resetDelete(); };

  // Handlers
  const handleLevelChange = (levelId: string) => {
    resetMutationErrors();
    setSelectedLevelId(levelId);
    setPageIndex(1);
  };

  const openCreateModal = () => {
    resetMutationErrors();
    setEditingChapter(null);
    setTitle("");
    setOrderIndex((pageIndex - 1) * pageSize + chapters.length + 1);
    setIsModalOpen(true);
  };

  const openEditModal = (chap: ChapterDto) => {
    resetMutationErrors();
    setEditingChapter(chap);
    setTitle(chap.title);
    setOrderIndex(chap.orderIndex);
    setIsModalOpen(true);
  };

  const closeModal = () => {
    setIsModalOpen(false);
    setEditingChapter(null);
    setTitle("");
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    resetMutationErrors();
    if (!title.trim() || !selectedLevelId) return;

    setIsSubmitting(true);
    try {
      if (editingChapter) {
        await mutateUpdate([editingChapter.id, {
          title,
          orderIndex,
          levelId: selectedLevelId,
        }]);
      } else {
        await mutateCreate([{
          title,
          orderIndex,
          levelId: selectedLevelId,
        }]);
      }
      closeModal();
    } catch (err) {
      console.error("Lỗi khi lưu chapter:", err);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async (id: string) => {
    resetMutationErrors();
    if (!confirm("Bạn có chắc muốn xóa Chapter này?")) return;

    try {
      await mutateDelete([id]);
    } catch (err) {
      console.error("Lỗi khi xóa chapter:", err);
    }
  };

  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize) || 1);
  if (chaptersQuery.data && pageIndex > totalPages) {
    setPageIndex(totalPages);
  }

  return {
    queryError,
    levels,
    selectedLevelId,
    chapters,
    totalCount,
    pageIndex,
    pageSize,
    totalPages,
    setPageIndex: (page: React.SetStateAction<number>) => { resetMutationErrors(); setPageIndex(page); },
    isLoading,
    isModalOpen,
    editingChapter,
    title,
    setTitle,
    orderIndex,
    setOrderIndex,
    isSubmitting,
    handleLevelChange,
    openCreateModal,
    openEditModal,
    closeModal,
    handleSubmit,
    handleDelete,
  };
}
