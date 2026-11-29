"use client";

import { grammarNoteService } from "@/features/admin/grammar-notes/services/grammarNoteService";
import {
  CreateUpdateGrammarNoteDto,
  GrammarFormType,
  GrammarNoteDto,
  GrammarStructureItemDto,
} from "@/features/admin/grammar-notes/types/grammar-note";
import { useCurriculumSelection } from "@/hooks/useCurriculumSelection";
import { useServerMutation, useServerQuery } from "@/hooks/useServerQuery";
import { contentResources } from "@/lib/queryKeys";
import { useState } from "react";

const ALL_CHAPTER_ID = "__all_chapters__";
const ALL_LESSON_ID = "__all_lessons__";

const createStructureItem = (): GrammarStructureItemDto => ({
  formType: GrammarFormType.Affirmative,
  formula: "",
  example: "",
  orderIndex: 1,
});

export function useAdminGrammarNotes() {
  const { mutateAsync: mutateCreate, error: mutateCreateError, reset: resetCreate } = useServerMutation(
    (args: Parameters<typeof grammarNoteService.create>) => grammarNoteService.create(...args),
    ["grammar-notes", ...contentResources],
  );
  const { mutateAsync: mutateUpdate, error: mutateUpdateError, reset: resetUpdate } = useServerMutation(
    (args: Parameters<typeof grammarNoteService.update>) => grammarNoteService.update(...args),
    ["grammar-notes", ...contentResources],
  );
  const { mutateAsync: mutateDelete, error: mutateDeleteError, reset: resetDelete } = useServerMutation(
    (args: Parameters<typeof grammarNoteService.delete>) => grammarNoteService.delete(...args),
    ["grammar-notes", ...contentResources],
  );
  const { mutateAsync: mutateCreateMany, error: mutateCreateManyError, reset: resetCreateMany } = useServerMutation(
    (args: Parameters<typeof grammarNoteService.createMany>) => grammarNoteService.createMany(...args),
    ["grammar-notes", ...contentResources],
  );

  const curriculum = useCurriculumSelection({ allChapters: true, allLessons: true });
  const { selectedLevelId, selectedChapterId, selectedLessonId, setSelectedLevelId, setSelectedChapterId, setSelectedLessonId } = curriculum;
  const levels = curriculum.levels.map(x => ({ id: x.id, title: x.name }));
  const chapters = [{ id: ALL_CHAPTER_ID, title: "Tất cả chapter" }, ...curriculum.chapters];
  const lessons = [{ id: ALL_LESSON_ID, title: "Tất cả bài học" }, ...curriculum.lessons];
  const lessonEntities = curriculum.lessons;
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 10;
  const notesQuery = useServerQuery(["grammar-notes", { levelId: selectedLevelId, chapterId: selectedChapterId, lessonId: selectedLessonId, page: currentPage, pageSize }], async signal => {
    if (selectedChapterId === ALL_CHAPTER_ID) return grammarNoteService.getByLevelIdPaged(selectedLevelId, (currentPage - 1) * pageSize, pageSize, undefined, signal);
    const items = selectedLessonId === ALL_LESSON_ID ? await grammarNoteService.getByChapterId(selectedChapterId, signal) : await grammarNoteService.getByLessonId(selectedLessonId, signal);
    return { items, totalCount: items.length };
  }, !!selectedLevelId && !!selectedChapterId && !!selectedLessonId);
  const grammarNotes = notesQuery.data?.items ?? [];
  const totalCount = notesQuery.data?.totalCount ?? 0;
  const isLoading = curriculum.isLoading || notesQuery.isLoading;
  const queryError = mutateCreateError ?? mutateUpdateError ?? mutateDeleteError ?? mutateCreateManyError ?? curriculum.queryError ?? notesQuery.error;
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingNote, setEditingNote] = useState<GrammarNoteDto | null>(null);
  const [modalLessonId, setModalLessonId] = useState<string>("");
  const [title, setTitle] = useState("");
  const [usageNote, setUsageNote] = useState("");
  const [structures, setStructures] = useState<GrammarStructureItemDto[]>([
    createStructureItem(),
  ]);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [importJsonText, setImportJsonText] = useState("");
  const [importError, setImportError] = useState<string | null>(null);
  const [isImportSubmitting, setIsImportSubmitting] = useState(false);
  const resetMutationErrors = () => {
    resetCreate(); resetUpdate(); resetDelete(); resetCreateMany(); setImportError(null);
  };

  const handleLevelChange = (id: string) => { resetMutationErrors(); setSelectedLevelId(id); setCurrentPage(1); };
  const handleChapterChange = (id: string) => { resetMutationErrors(); setSelectedChapterId(id); setCurrentPage(1); };
  const handleLessonChange = (id: string) => { resetMutationErrors(); setSelectedLessonId(id); setCurrentPage(1); if (!isModalOpen && id !== ALL_LESSON_ID) setModalLessonId(id); };
  const openCreateModal = () => {
    resetMutationErrors();
    setEditingNote(null);
    setTitle("");
    setUsageNote("");
    setStructures([createStructureItem()]);
    const fallbackLessonId =
      selectedLessonId && selectedLessonId !== ALL_LESSON_ID
        ? selectedLessonId
        : lessonEntities[0]?.id || "";
    setModalLessonId(fallbackLessonId);
    setIsModalOpen(true);
  };

  const openEditModal = (note: GrammarNoteDto) => {
    resetMutationErrors();
    setEditingNote(note);
    setModalLessonId(note.lessonId);
    setTitle(note.title);
    setUsageNote(note.usageNote ?? "");
    setStructures(
      (note.structures ?? []).map((item, index) => ({
        ...item,
        orderIndex: index + 1,
      })),
    );
    setIsModalOpen(true);
  };

  const closeModal = () => {
    setIsModalOpen(false);
    setEditingNote(null);
    setTitle("");
    setUsageNote("");
    setStructures([createStructureItem()]);
    const fallbackLessonId =
      selectedLessonId && selectedLessonId !== ALL_LESSON_ID
        ? selectedLessonId
        : lessonEntities[0]?.id || "";
    setModalLessonId(fallbackLessonId);
  };

  const handlePageChange = async (nextPage: number) => {
    resetMutationErrors();
    const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
    const normalizedPage = Math.min(Math.max(nextPage, 1), totalPages);
    setCurrentPage(normalizedPage);
  };

  const openImportModal = () => {
    resetMutationErrors();
    setImportJsonText("");
    setImportError(null);
    setIsImportModalOpen(true);
  };

  const closeImportModal = () => {
    setIsImportModalOpen(false);
    setImportError(null);
  };

  const handleStructureFieldChange = (index: number, field: keyof GrammarStructureItemDto, value: string) => {
    setStructures((prev) =>
      prev.map((item, itemIndex) => {
        if (itemIndex !== index) return item;
        if (field === "formType") {
          return { ...item, [field]: value as unknown as GrammarFormType };
        }
        return { ...item, [field]: value };
      }),
    );
  };

  const addStructure = () => {
    setStructures((prev) => [
      ...prev,
      {
        ...createStructureItem(),
        orderIndex: prev.length + 1,
      },
    ]);
  };

  const removeStructure = (index: number) => {
    setStructures((prev) => {
      const next = prev.filter((_, itemIndex) => itemIndex !== index);
      return next.length > 0
        ? next.map((item, itemIndex) => ({
          ...item,
          orderIndex: itemIndex + 1,
        }))
        : [createStructureItem()];
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    resetMutationErrors();

    if (!modalLessonId || !title.trim()) return;

    const payload: CreateUpdateGrammarNoteDto = {
      lessonId: modalLessonId,
      title: title.trim(),
      usageNote: usageNote.trim() || undefined,
      structures: structures
        .filter((item) => item.formula.trim() || item.example.trim())
        .map((item, index) => ({
          ...item,
          formType: item.formType,
          formula: item.formula.trim(),
          example: item.example.trim(),
          orderIndex: index + 1,
        })),
    };

    if (payload.structures.length === 0) {
      payload.structures = [createStructureItem()];
    }

    try {
      setIsSubmitting(true);

      if (editingNote) {
        await mutateUpdate([editingNote.id, payload]);
      } else {
        await mutateCreate([payload]);
      }

      closeModal();

      if (selectedLessonId !== modalLessonId) {
        setSelectedLessonId(modalLessonId);
      }
    } catch (error) {
      console.error("Lỗi khi lưu Grammar Note:", error);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async (noteId: string) => {
    resetMutationErrors();
    if (!confirm("Bạn có chắc chắn muốn xóa Grammar Note này?")) return;

    try {
      await mutateDelete([noteId]);
    } catch (error) {
      console.error("Lỗi khi xóa Grammar Note:", error);
    }
  };

  const handleImportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    resetMutationErrors();

    let parsed: unknown;
    try {
      parsed = JSON.parse(importJsonText);
    } catch {
      setImportError(
        "JSON không hợp lệ. Vui lòng kiểm tra dấu ngoặc, dấu phẩy và chuỗi ký tự.",
      );
      return;
    }

    if (!Array.isArray(parsed)) {
      setImportError("Dữ liệu import phải là một mảng JSON (array).");
      return;
    }

    const rawInputs = parsed as CreateUpdateGrammarNoteDto[];
    if (rawInputs.length === 0) {
      setImportError("Danh sách import đang rỗng.");
      return;
    }

    const inputs = rawInputs.map((item) => ({
      ...item,
      lessonId: item.lessonId || selectedLessonId,
    }));

    const invalidItemIndex = inputs.findIndex(
      (item) =>
        !item ||
        !item.lessonId ||
        !item.title ||
        !Array.isArray(item.structures) ||
        item.structures.length === 0 ||
        item.structures.some((structure) => !structure.formula?.trim()),
    );

    if (invalidItemIndex >= 0) {
      setImportError(
        `Phần tử thứ ${invalidItemIndex + 1} không hợp lệ: cần lessonId, title, structures và mỗi structure phải có formula không rỗng.`,
      );
      return;
    }

    try {
      setIsImportSubmitting(true);
      await mutateCreateMany([inputs]);
      closeImportModal();
    } catch (error) {
      const rawMessage =
        error instanceof Error
          ? error.message
          : "Import thất bại do lỗi không xác định.";

      if (rawMessage.toLowerCase().includes("lesson")) {
        setImportError(
          `Import thất bại do trùng Grammar Note theo Lesson. Chi tiết từ backend: ${rawMessage}`,
        );
        return;
      }

      setImportError(`Import thất bại: ${rawMessage}`);
    } finally {
      setIsImportSubmitting(false);
    }
  };

  const isAllChapterSelected = selectedChapterId === ALL_CHAPTER_ID;
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));

  return {
    queryError,
    levels,
    selectedLevelId,
    handleLevelChange,
    chapters,
    selectedChapterId,
    handleChapterChange,
    lessons,
    selectedLessonId,
    handleLessonChange,
    grammarNotes,
    totalCount,
    currentPage,
    pageSize,
    totalPages,
    isAllChapterSelected,
    isLoading,
    isModalOpen,
    editingNote,
    modalLessonId,
    setModalLessonId,
    title,
    setTitle,
    usageNote,
    setUsageNote,
    structures,
    isSubmitting,
    isImportModalOpen,
    importJsonText,
    setImportJsonText,
    importError,
    isImportSubmitting,
    handleStructureFieldChange,
    addStructure,
    removeStructure,
    handlePageChange,
    openCreateModal,
    openImportModal,
    openEditModal,
    closeModal,
    closeImportModal,
    handleSubmit,
    handleImportSubmit,
    handleDelete,
    modalLessons: lessonEntities,
  };
}
