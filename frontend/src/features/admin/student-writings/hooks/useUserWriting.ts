import userWritingService from "@/features/admin/student-writings/services/userWritingService";
import { useServerMutation, useServerQuery } from "@/hooks/useServerQuery";
import { useState } from "react";

type UserWritingFilter = {
  userId?: string;
  topicId?: string;
};

export function useUserWriting() {
  const [mutationError, setError] = useState<string | null>(null);
  const [skipCount, setSkipCount] = useState(0);
  const [maxResultCount, setMaxResultCount] = useState(10);
  const [currentPage, setCurrentPage] = useState(1);
  const [filter, setFilter] = useState<UserWritingFilter>({});
  const [selectedWritingId, setSelectedWritingId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");

  const params = { ...filter, skipCount, maxResultCount };
  const listQuery = useServerQuery(["student-writings", "list", params], signal => userWritingService.getListForAdmin(params, signal));
  const detailQuery = useServerQuery(["student-writings", "detail", selectedWritingId], async signal => (await userWritingService.getDetailForAdmin(selectedWritingId!, signal)) ?? null, !!selectedWritingId);
  const { mutateAsync: removeWriting, isPending: deleting } = useServerMutation(userWritingService.deleteWriting, ["student-writings"]);
  const data = listQuery.data?.items ?? [];
  const totalCount = listQuery.data?.totalCount ?? 0;
  const selectedWriting = detailQuery.data ?? null;
  const loading = listQuery.isLoading || deleting;
  const detailLoading = detailQuery.isLoading;
  const queryError = listQuery.error ?? detailQuery.error;
  const error = mutationError ?? queryError?.message ?? null;
  const loadData = () => listQuery.refetch();
  const updateFilter = (nextFilter: Partial<UserWritingFilter>) => {
    setFilter((previous) => ({
      ...previous,
      ...nextFilter,
    }));
    setSkipCount(0);
    setCurrentPage(1);
  };

  const totalPages = Math.max(1, Math.ceil(totalCount / maxResultCount));
  if (listQuery.data && (currentPage > totalPages || skipCount > (totalPages - 1) * maxResultCount)) {
    setCurrentPage(totalPages);
    setSkipCount((totalPages - 1) * maxResultCount);
  }

  const handlePageChange = (nextPage: number) => {
    const normalizedPage = Math.min(Math.max(nextPage, 1), totalPages);
    const nextSkipCount = (normalizedPage - 1) * maxResultCount;

    setCurrentPage(normalizedPage);
    setSkipCount(nextSkipCount);
  };

  const openDetailModal = (id: string) => { setError(null); setSelectedWritingId(id); };
  const closeDetailModal = () => setSelectedWritingId(null);
  const deleteWriting = async (id: string) => {
    setError(null);
    try {
      await removeWriting(id);
      if (selectedWritingId === id) setSelectedWritingId(null);
    } catch (error) { setError(error instanceof Error ? error.message : "Failed to delete writing."); }
  };
  return {
    data,
    writings: data,
    loading,
    detailLoading,
    error,
    pagination: {
      skipCount,
      maxResultCount,
      totalCount,
      currentPage,
      totalPages,
    },
    filter,
    userId: filter.userId,
    topicId: filter.topicId,
    setFilter: updateFilter,
    setUserId: (userId?: string) => updateFilter({ userId }),
    setTopicId: (topicId?: string) => updateFilter({ topicId }),
    setSkipCount,
    setMaxResultCount: (value: number) => {
      setMaxResultCount(value);
      setSkipCount(0);
      setCurrentPage(1);
    },
    currentPage,
    totalPages,
    handlePageChange,
    searchQuery,
    setSearchQuery,
    selectedWriting,
    openDetailModal,
    closeDetailModal,
    loadData,
    deleteWriting,
  };
}
