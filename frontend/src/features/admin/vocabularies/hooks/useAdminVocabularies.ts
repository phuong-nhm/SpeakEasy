"use client";

import { vocabularyService } from "@/features/admin/vocabularies/services/vocabularyService";
import {
  CreateUpdateVocabularyDto,
  VocabularyDto,
  WordType,
} from "@/features/admin/vocabularies/types/vocabulary";
import { useCurriculumSelection } from "@/hooks/useCurriculumSelection";
import { useServerMutation, useServerQuery } from "@/hooks/useServerQuery";
import { contentResources } from "@/lib/queryKeys";
import { useState } from "react";

export function useAdminVocabularies() {
  const { mutateAsync: mutateCreate, error: mutateCreateError, reset: resetCreate } = useServerMutation(
    (args: Parameters<typeof vocabularyService.create>) => vocabularyService.create(...args),
    ["vocabulary", "dialogue", ...contentResources],
  );
  const { mutateAsync: mutateUpdate, error: mutateUpdateError, reset: resetUpdate } = useServerMutation(
    (args: Parameters<typeof vocabularyService.update>) => vocabularyService.update(...args),
    ["vocabulary", "dialogue", ...contentResources],
  );
  const { mutateAsync: mutateDelete, error: mutateDeleteError, reset: resetDelete } = useServerMutation(
    (args: Parameters<typeof vocabularyService.delete>) => vocabularyService.delete(...args),
    ["vocabulary", "dialogue", ...contentResources],
  );
  const { mutateAsync: mutateCreateMany, error: mutateCreateManyError, reset: resetCreateMany } = useServerMutation(
    (args: Parameters<typeof vocabularyService.createMany>) => vocabularyService.createMany(...args),
    ["vocabulary", "dialogue", ...contentResources],
  );

  const curriculum = useCurriculumSelection();
  const { selectedLevelId, selectedChapterId, selectedLessonId, setSelectedLevelId, setSelectedChapterId, setSelectedLessonId } = curriculum;
  const levels = curriculum.levels.map(x => ({ id: x.id, title: x.name }));
  const chapters = curriculum.chapters;
  const lessons = curriculum.lessons;
  const dataQuery = useServerQuery(["vocabulary", "by-lesson", selectedLessonId], signal => vocabularyService.getByLessonId(selectedLessonId, signal), !!selectedLessonId);
  const vocabularies = dataQuery.data ?? [];
  const isLoading = curriculum.isLoading || dataQuery.isLoading;
  const queryError = mutateCreateError ?? mutateUpdateError ?? mutateDeleteError ?? mutateCreateManyError ?? curriculum.queryError ?? dataQuery.error;
  const [isModalOpen, setIsModalOpen] = useState<boolean>(false);
  const [editingVocabulary, setEditingVocabulary] =
    useState<VocabularyDto | null>(null);

  const [isImportModalOpen, setIsImportModalOpen] = useState<boolean>(false);

  const [word, setWord] = useState<string>("");
  const [meaning, setMeaning] = useState<string>("");
  const [imageUrl, setImageUrl] = useState<string>("");
  const [audioUrl, setAudioUrl] = useState<string>("");
  const [distractor, setDistractor] = useState<string>("");
  const [imageHint, setImageHint] = useState<string>("");
  const [wordType, setWordType] = useState<WordType>(WordType.Noun);
  const [modalLessonId, setModalLessonId] = useState<string>("");
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const resetMutationErrors = () => { resetCreate(); resetUpdate(); resetDelete(); resetCreateMany(); };

  const handleLevelChange = (id: string) => { resetMutationErrors(); setSelectedLevelId(id); };
  const handleChapterChange = (id: string) => { resetMutationErrors(); setSelectedChapterId(id); };
  const handleLessonChange = (id: string) => { resetMutationErrors(); setSelectedLessonId(id); };
  const openCreateModal = () => {
    resetMutationErrors();
    setEditingVocabulary(null);
    setModalLessonId(selectedLessonId);
    setWord("");
    setMeaning("");
    setImageUrl("");
    setAudioUrl("");
    setDistractor("");
    setImageHint("");
    setWordType(WordType.Noun);
    setIsModalOpen(true);
  };

  const openEditModal = (vocab: VocabularyDto) => {
    resetMutationErrors();
    setEditingVocabulary(vocab);
    setWord(vocab.word || "");
    setMeaning(vocab.meaning || "");
    setImageUrl(vocab.imageUrl || "");
    setAudioUrl(vocab.audioUrl || "");
    setModalLessonId(vocab.lessonId || selectedLessonId);
    setDistractor(vocab.distractor || "");
    setImageHint(vocab.imageHint || "");
    setWordType(vocab.wordType ?? WordType.Noun);
    setIsModalOpen(true);
  };

  const closeModal = () => {
    setIsModalOpen(false);
    setEditingVocabulary(null);
  };

  const openImportModal = () => {
    resetMutationErrors();
    setIsImportModalOpen(true);
  };

  const closeImportModal = () => {
    setIsImportModalOpen(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    resetMutationErrors();
    if (!word.trim() || !meaning.trim() || !modalLessonId) {
      return;
    }

    setIsSubmitting(true);

    const payload: CreateUpdateVocabularyDto = {
      lessonId: modalLessonId,
      word,
      meaning,
      imageUrl,
      audioUrl,
      distractor,
      imageHint,
      wordType,
    };

    try {
      if (editingVocabulary) {
        await mutateUpdate([editingVocabulary.id, payload]);
      } else {
        await mutateCreate([payload]);
      }

      setIsModalOpen(false);
    } catch (err) {
      console.error("Lỗi khi lưu từ vựng:", err);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleImportMany = async (
    rawItems: (Omit<CreateUpdateVocabularyDto, "lessonId"> & {
      lessonId?: string;
    })[],
    customLessonId?: string,
  ) => {
    resetMutationErrors();
    const targetLessonId = customLessonId || selectedLessonId;

    if (!targetLessonId || rawItems.length === 0) {
      alert("Vui lòng chọn Bài học và kiểm tra danh sách từ vựng!");
      return;
    }

    setIsSubmitting(true);

    try {
      const invalidIndex = rawItems.findIndex(
        (item) =>
          !item ||
          !item.word?.trim() ||
          !item.meaning?.trim() ||
          !item.distractor?.trim() ||
          item.wordType == null,
      );

      if (invalidIndex >= 0) {
        throw new Error(
          `Phần tử thứ ${invalidIndex + 1} không hợp lệ: cần word, meaning, distractor, wordType.`,
        );
      }

      const payload: CreateUpdateVocabularyDto[] = rawItems.map((item) => ({
        ...item,
        wordType: item.wordType ?? WordType.Noun,
        lessonId: item.lessonId || targetLessonId,
      }));

      await mutateCreateMany([payload]);

      setIsImportModalOpen(false);
    } catch (err) {
      console.error("Lỗi khi import danh sách từ vựng:", err);
      throw err;
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async (id: string) => {
    resetMutationErrors();
    if (!confirm("Bạn có chắc muốn xóa từ vựng này?")) return;

    try {
      await mutateDelete([id]);

      if (selectedLessonId) {
      }
    } catch (err) {
      console.error("Lỗi khi xóa từ vựng:", err);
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
    modalLessonId,
    setModalLessonId,
    handleLessonChange,
    vocabularies,
    isLoading,
    isModalOpen,
    editingVocabulary,
    isImportModalOpen,
    word,
    setWord,
    meaning,
    setMeaning,
    imageUrl,
    setImageUrl,
    audioUrl,
    setAudioUrl,
    distractor,
    setDistractor,
    imageHint,
    setImageHint,
    wordType,
    setWordType,
    isSubmitting,
    openCreateModal,
    openEditModal,
    closeModal,
    openImportModal,
    closeImportModal,
    handleSubmit,
    handleImportMany,
    handleDelete,
  };
}
