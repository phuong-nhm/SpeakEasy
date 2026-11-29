"use client";

import { QueryError } from "@/components/QueryError";
import { LessonHeader } from "@/features/admin/lessons/components/LessonHeader";
import { LessonModal } from "@/features/admin/lessons/components/LessonModal";
import { LessonTable } from "@/features/admin/lessons/components/LessonTable";
import { useAdminLessons } from "@/features/admin/lessons/hooks/useAdminLessons";

export default function AdminLessonsPage() {
  const {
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
  } = useAdminLessons();

  return (
    <div className="space-y-6">
      <QueryError error={queryError} />
      <LessonHeader
        levels={levels}
        selectedLevelId={selectedLevelId}
        onLevelChange={handleLevelChange}
        chapters={chapters}
        selectedChapterId={selectedChapterId}
        onChapterChange={handleChapterChange}
        onOpenCreateModal={openCreateModal}
      />

      <LessonTable
        lessons={lessons}
        isLoading={isLoading}
        onOpenEditModal={openEditModal}
        onDelete={handleDelete}
      />

      <LessonModal
        error={queryError}
        isOpen={isModalOpen}
        editingLesson={editingLesson}
        title={title}
        setTitle={setTitle}
        lessonType={lessonType}
        setLessonType={setLessonType}
        orderIndex={orderIndex}
        setOrderIndex={setOrderIndex}
        grammarTopic={grammarTopic}
        setGrammarTopic={setGrammarTopic}
        isSubmitting={isSubmitting}
        onClose={closeModal}
        onSubmit={handleSubmit}
      />
    </div>
  );
}
