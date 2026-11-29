"use client";

import { QueryError } from "@/components/QueryError";
import { CascadingFilter } from "@/features/admin/sentence-exercises/components/CascadingFilter";
import { VocabularyFormModal } from "@/features/admin/vocabularies/components/VocabularyFormModal";
import { VocabularyHeader } from "@/features/admin/vocabularies/components/VocabularyHeader";
import { VocabularyImportModal } from "@/features/admin/vocabularies/components/VocabularyImportModal";
import { VocabularyTable } from "@/features/admin/vocabularies/components/VocabularyTable";
import { useAdminVocabularies } from "@/features/admin/vocabularies/hooks/useAdminVocabularies";
import { useState } from "react";

export default function AdminVocabularyPage() {
  const {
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
    handleLessonChange,
    openCreateModal,
    openEditModal,
    closeModal,
    openImportModal,
    closeImportModal,
    handleSubmit,
    handleImportMany,
    handleDelete,
  } = useAdminVocabularies();

  // State quản lý text JSON khi paste vào Import Modal
  const [jsonInput, setJsonInput] = useState<string>("");
  const [jsonError, setJsonError] = useState<string | null>(null);

  // Xử lý Import JSON
  const handleParseAndImport = async () => {
    resetMutationErrors();
    setJsonError(null);
    let parsedData: unknown;
    try {
      parsedData = JSON.parse(jsonInput);
      if (!Array.isArray(parsedData)) {
        setJsonError("Dữ liệu JSON phải là một mảng (Array) các từ vựng!");
        return;
      }
    } catch {
      setJsonError(
        "Định dạng JSON không hợp lệ. Vui lòng kiểm tra lại cú pháp!",
      );
      return;
    }
    try {
      await handleImportMany(parsedData);
      setJsonInput("");
    } catch (error) {
      setJsonError(error instanceof Error ? error.message : "Import từ vựng thất bại. Vui lòng thử lại.");
    }
  };

  return (
    <div className="space-y-6">
      <QueryError error={queryError} />
      {/* Header & Actions */}
      <VocabularyHeader
        selectedLessonId={selectedLessonId}
        onOpenImportModal={() => { setJsonError(null); openImportModal(); }}
        onOpenCreateModal={openCreateModal}
      />

      {/* Dropdown Lọc theo Lesson */}
      <CascadingFilter
        levels={levels}
        selectedLevelId={selectedLevelId}
        onLevelChange={handleLevelChange}
        chapters={chapters}
        selectedChapterId={selectedChapterId}
        onChapterChange={handleChapterChange}
        lessons={lessons}
        selectedLessonId={selectedLessonId}
        onLessonChange={handleLessonChange}
      />

      {/* Bảng Danh sách Từ vựng */}
      <VocabularyTable
        isLoading={isLoading}
        selectedLessonId={selectedLessonId}
        vocabularies={vocabularies}
        onEdit={openEditModal}
        onDelete={handleDelete}
      />

      {/* Modal Thêm / Sửa Đơn Lẻ */}
      <VocabularyFormModal
        error={queryError}
        isOpen={isModalOpen}
        editingVocabulary={editingVocabulary}
        word={word}
        setWord={setWord}
        meaning={meaning}
        setMeaning={setMeaning}
        imageUrl={imageUrl}
        setImageUrl={setImageUrl}
        audioUrl={audioUrl}
        setAudioUrl={setAudioUrl}
        distractor={distractor}
        setDistractor={setDistractor}
        imageHint={imageHint}
        setImageHint={setImageHint}
        wordType={wordType}
        setWordType={setWordType}
        lessonId={modalLessonId || ""}
        setLessonId={setModalLessonId}
        lessons={lessons}
        isSubmitting={isSubmitting}
        onClose={closeModal}
        onSubmit={handleSubmit}
      />

      {/* Modal Import Hàng Loạt (JSON Bulk Import) */}
      <VocabularyImportModal
        isOpen={isImportModalOpen}
        jsonInput={jsonInput}
        setJsonInput={setJsonInput}
        jsonError={jsonError}
        isSubmitting={isSubmitting}
        onClose={closeImportModal}
        onImport={handleParseAndImport}
      />
    </div>
  );
}
