import {
  CreateUpdateWritingTopicDto,
  WritingTopicDto,
} from "@/features/admin/writing-topics/types/writing-topic";
import { useCurriculumSelection } from "@/hooks/useCurriculumSelection";
import { useServerMutation, useServerQuery } from "@/hooks/useServerQuery";
import { useState } from "react";

import { writingTopicService } from "@/features/admin/writing-topics/services/writingTopicService";

export function useWritingTopic() {
  const { mutateAsync: mutateCreateTopic, error: mutateCreateTopicError, isPending: mutateCreateTopicPending, reset: resetCreate } = useServerMutation(
    (args: Parameters<typeof writingTopicService.createTopic>) => writingTopicService.createTopic(...args),
    ["writing-topics", "writing-topic"],
  );
  const { mutateAsync: mutateUpdateTopic, error: mutateUpdateTopicError, isPending: mutateUpdateTopicPending, reset: resetUpdate } = useServerMutation(
    (args: Parameters<typeof writingTopicService.updateTopic>) => writingTopicService.updateTopic(...args),
    ["writing-topics", "writing-topic"],
  );
  const { mutateAsync: mutateDeleteTopic, error: mutateDeleteTopicError, isPending: mutateDeleteTopicPending, reset: resetDelete } = useServerMutation(
    (args: Parameters<typeof writingTopicService.deleteTopic>) => writingTopicService.deleteTopic(...args),
    ["writing-topics", "writing-topic"],
  );

  const isSubmitting = mutateCreateTopicPending || mutateUpdateTopicPending || mutateDeleteTopicPending;
  const curriculum = useCurriculumSelection({ loadLessons: false });
  const { levels, chapters, selectedLevelId, selectedChapterId, setSelectedLevelId, setSelectedChapterId } = curriculum;
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 10;
  const topicsQuery = useServerQuery(["writing-topics", "by-level", { levelId: selectedLevelId, skipCount: (currentPage - 1) * pageSize, maxResultCount: pageSize }],
    signal => writingTopicService.getTopicsByLevel(selectedLevelId, (currentPage - 1) * pageSize, pageSize, signal), !!selectedLevelId);
  const topics = topicsQuery.data?.items ?? [];
  const totalCount = topicsQuery.data?.totalCount ?? 0;
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
  if (topicsQuery.data && currentPage > totalPages) {
    setCurrentPage(totalPages);
  }
  const loading = curriculum.isLoading || topicsQuery.isLoading;
  const queryError = mutateCreateTopicError ?? mutateUpdateTopicError ?? mutateDeleteTopicError ?? curriculum.queryError ?? topicsQuery.error;
  // Modal Control State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingTopic, setEditingTopic] = useState<WritingTopicDto | null>(
    null,
  );

  const resetMutationErrors = () => { resetCreate(); resetUpdate(); resetDelete(); };
  const handleSelectLevel = (id: string) => { resetMutationErrors(); setSelectedLevelId(id); setCurrentPage(1); };
  const handlePageChange = (page: number) => { resetMutationErrors(); setCurrentPage(Math.min(Math.max(1, page), Math.max(1, Math.ceil(totalCount / pageSize)))); };
  // Modal Actions
  const openAddModal = () => {
    resetMutationErrors();
    setEditingTopic(null);
    setIsModalOpen(true);
  };

  const openEditModal = (topic: WritingTopicDto) => {
    resetMutationErrors();
    setEditingTopic(topic);
    setIsModalOpen(true);
  };

  const closeModal = () => {
    setIsModalOpen(false);
    setEditingTopic(null);
  };

  const createTopic = async (input: CreateUpdateWritingTopicDto) => {
    resetMutationErrors();
    try {
      await mutateCreateTopic([input]);
      closeModal();
    } catch (error) {
      console.error("Failed to create topic:", error);
    }
  };

  const updateTopic = async (
    id: string,
    input: CreateUpdateWritingTopicDto,
  ) => {
    resetMutationErrors();
    try {
      await mutateUpdateTopic([id, input]);
      closeModal();
    } catch (error) {
      console.error("Failed to update topic:", error);
    }
  };

  const deleteTopic = async (id: string) => {
    resetMutationErrors();
    if (confirm("Bạn có chắc chắn muốn xóa chủ đề bài viết này?")) {
      try {
        await mutateDeleteTopic([id]);
      } catch (error) {
        console.error("Failed to delete topic:", error);
      }
    }
  };

  return {
    resetMutationErrors,
    isSubmitting,
    queryError,
    levels,
    selectedLevelId,
    setSelectedLevelId: handleSelectLevel,
    chapters,
    selectedChapterId,
    setSelectedChapterId: (id: string) => { resetMutationErrors(); setSelectedChapterId(id); },
    topics,
    loading,
    isModalOpen,
    editingTopic,
    currentPage,
    pageSize,
    totalCount,
    totalPages,
    openAddModal,
    openEditModal,
    closeModal,
    createTopic,
    updateTopic,
    deleteTopic,
    handlePageChange,
  };
}
