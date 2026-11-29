"use client";

import { levelService } from "@/features/admin/levels/services/levelService";
import { LevelDto } from "@/features/admin/levels/types/level";
import { useServerMutation, useServerQuery } from "@/hooks/useServerQuery";
import { queryKeys } from "@/lib/queryKeys";
import { useState } from "react";

export function useAdminLevels() {
  const { mutateAsync: mutateCreate, error: mutateCreateError, reset: resetCreate } = useServerMutation(
    (args: Parameters<typeof levelService.create>) => levelService.create(...args),
    ["levels", "chapters", "lessons"],
  );
  const { mutateAsync: mutateUpdate, error: mutateUpdateError, reset: resetUpdate } = useServerMutation(
    (args: Parameters<typeof levelService.update>) => levelService.update(...args),
    ["levels", "chapters", "lessons"],
  );
  const { mutateAsync: mutateDelete, error: mutateDeleteError, reset: resetDelete } = useServerMutation(
    (args: Parameters<typeof levelService.delete>) => levelService.delete(...args),
    ["levels", "chapters", "lessons"],
  );

  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [isModalOpen, setIsModalOpen] = useState<boolean>(false);
  const [editingLevel, setEditingLevel] = useState<LevelDto | null>(null);
  const [name, setName] = useState<string>("");
  const [description, setDescription] = useState<string>("");
  const [error, setError] = useState<string>("");

  const levelsQuery = useServerQuery(queryKeys.levels(), signal => levelService.getList(signal));
  const levels = levelsQuery.data ?? [];
  const isLoading = levelsQuery.isLoading;
  const queryError = mutateCreateError ?? mutateUpdateError ?? mutateDeleteError ?? levelsQuery.error;
  const resetMutationErrors = () => { resetCreate(); resetUpdate(); resetDelete(); setError(""); };

  const resetForm = () => {
    setName("");
    setDescription("");
    setError("");
  };

  const openCreateModal = () => {
    resetMutationErrors();
    setEditingLevel(null);
    resetForm();
    setIsModalOpen(true);
  };

  const openEditModal = (level: LevelDto) => {
    resetMutationErrors();
    setEditingLevel(level);
    setName(level.name);
    setDescription(level.description);
    setError("");
    setIsModalOpen(true);
  };

  const closeModal = () => {
    setIsModalOpen(false);
    setEditingLevel(null);
    resetForm();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    resetMutationErrors();
    const trimmedName = name.trim();
    const trimmedDescription = description.trim();

    if (!trimmedName) {
      setError("Tên Level không được để trống!");
      return;
    }

    setIsSubmitting(true);
    setError("");

    try {
      if (editingLevel) {
        await mutateUpdate([editingLevel.id, {
          name: trimmedName,
          description: trimmedDescription,
        }]);
      } else {
        await mutateCreate([{
          name: trimmedName,
          description: trimmedDescription,
        }]);
      }
      closeModal();
    } catch (err) {
      if (err instanceof Error) {
        setError(err.message);
      } else {
        setError("Có lỗi xảy ra!");
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async (id: string) => {
    resetMutationErrors();
    if (!confirm("Bạn có chắc chắn muốn xóa Level này?")) return;

    try {
      await mutateDelete([id]);
    } catch (error) {
      console.error("Failed to delete level:", error);
    }
  };

  return {
    levels,
    queryError,
    isLoading,
    isSubmitting,
    isModalOpen,
    editingLevel,
    name,
    setName,
    description,
    setDescription,
    error,
    openCreateModal,
    openEditModal,
    closeModal,
    handleSubmit,
    handleDelete,
  };
}
