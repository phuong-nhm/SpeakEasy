"use client";

import { QueryError } from "@/components/QueryError";
import { ListeningDialogueModal } from "@/features/admin/listening/components/ListeningDialogueModal";
import { ListeningDialogueTable } from "@/features/admin/listening/components/ListeningDialogueTable";
import { ListeningFilterBar } from "@/features/admin/listening/components/ListeningFilterBar";
import { ListeningHeader } from "@/features/admin/listening/components/ListeningHeader";
import { ListeningImportModal } from "@/features/admin/listening/components/ListeningImportModal";
import { ListeningPassageModal } from "@/features/admin/listening/components/ListeningPassageModal";
import { ListeningPassageTable } from "@/features/admin/listening/components/ListeningPassageTable";
import { useAdminListening } from "@/features/admin/listening/hooks/useAdminListening";
import { useAdminListeningDialogue } from "@/features/admin/listening/hooks/useAdminListeningDialogue";
import { useState } from "react";

export default function AdminListeningPage() {
  const [activeTab, setActiveTab] = useState<"passage" | "dialogue">("passage");

  const {
    resetMutationErrors: resetPassageErrors,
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
    isImportModalOpen,
    isImportSubmitting,
    handleLevelChange,
    handleChapterChange,
    openCreateModal,
    openEditModal,
    closeModal,
    handleGenerateAudio,
    handleSubmit,
    handleDelete,
    openImportModal,
    closeImportModal,
    handleImport,
  } = useAdminListening();

  const {
    resetMutationErrors: resetDialogueErrors,
    queryError: dialogueQueryError,
    levels: dialogueLevels,
    selectedLevelId: selectedDialogueLevelId,
    selectedChapterId: selectedDialogueChapterId,
    chapters: dialogueChapters,
    lessons,
    dialogues,
    editingDialogue,
    isLoading: isDialogueLoading,
    isModalOpen: isDialogueModalOpen,
    isSubmitting: isDialogueSubmitting,
    handleLevelChange: handleDialogueLevelChange,
    handleSelectChapter,
    handleOpenModal,
    handleCloseModal,
    handleSubmit: handleDialogueSubmit,
    handleImportMany: handleDialogueImport,
    handleDelete: handleDialogueDelete,
  } = useAdminListeningDialogue();

  const isPassageTab = activeTab === "passage";
  const handleTabChange = (tab: "passage" | "dialogue") => {
    resetPassageErrors(); resetDialogueErrors(); setActiveTab(tab);
  };
  const levelOptions = isPassageTab ? levels : dialogueLevels;
  const selectedLevel = isPassageTab
    ? selectedLevelId
    : selectedDialogueLevelId;
  const handleLevelSelect = isPassageTab
    ? handleLevelChange
    : handleDialogueLevelChange;
  const chapterOptions = isPassageTab ? chapters : dialogueChapters;
  const selectedChapter = isPassageTab
    ? selectedChapterId
    : selectedDialogueChapterId;
  const handleChapterSelect = isPassageTab
    ? handleChapterChange
    : handleSelectChapter;

  return (
    <div className="space-y-6">
      <QueryError error={isPassageTab ? queryError : dialogueQueryError} />
      <ListeningHeader
        onOpenCreate={
          isPassageTab ? openCreateModal : () => handleOpenModal(undefined)
        }
        isDisabled={isPassageTab ? !selectedLevelId : !selectedChapter}
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-lg border border-slate-200 bg-white p-1">
          <button
            type="button"
            onClick={() => handleTabChange("passage")}
            className={`rounded-md px-4 py-2 text-sm font-medium transition ${isPassageTab
              ? "bg-indigo-600 text-white"
              : "text-slate-600 hover:bg-slate-100"
              }`}
          >
            Passage
          </button>
          <button
            type="button"
            onClick={() => handleTabChange("dialogue")}
            className={`rounded-md px-4 py-2 text-sm font-medium transition ${!isPassageTab
              ? "bg-indigo-600 text-white"
              : "text-slate-600 hover:bg-slate-100"
              }`}
          >
            Dialogue
          </button>
        </div>

        {isPassageTab && (
          <button
            type="button"
            onClick={openImportModal}
            className="rounded-lg border border-indigo-200 bg-indigo-50 px-4 py-2 text-sm font-semibold text-indigo-700 hover:bg-indigo-100"
          >
            Import Hàng Loạt
          </button>
        )}
      </div>

      <ListeningFilterBar
        levels={levelOptions}
        selectedLevelId={selectedLevel}
        onLevelChange={handleLevelSelect}
        chapters={chapterOptions}
        selectedChapterId={selectedChapter}
        onChapterChange={handleChapterSelect}
      />

      {isPassageTab ? (
        <>
          <ListeningPassageTable
            passages={visiblePassages}
            chapters={chapters}
            isLoading={isLoading}
            onOpenEditModal={openEditModal}
            onDelete={handleDelete}
          />

          <ListeningPassageModal
            error={queryError}
            onActionStart={resetPassageErrors}
            isOpen={isModalOpen}
            editingPassage={editingPassage}
            chapters={chapters}
            defaultChapterId={chapters[0]?.id ?? ""}
            isSubmitting={isSubmitting}
            isGeneratingAudio={isGeneratingAudio}
            onClose={closeModal}
            onSubmit={handleSubmit}
            onGenerateAudio={handleGenerateAudio}
          />

          <ListeningImportModal
            onActionStart={resetPassageErrors}
            isOpen={isImportModalOpen}
            onClose={closeImportModal}
            onImport={handleImport}
            isSubmitting={isImportSubmitting}
          />
        </>
      ) : (
        <>
          <ListeningDialogueTable
            dialogues={dialogues}
            isLoading={isDialogueLoading}
            onEdit={(dialogue) => handleOpenModal(dialogue.id)}
            onDelete={handleDialogueDelete}
          />

          <ListeningDialogueModal
            error={dialogueQueryError}
            onActionStart={resetDialogueErrors}
            isOpen={isDialogueModalOpen}
            isSubmitting={isDialogueSubmitting}
            lessons={lessons}
            editingDialogue={editingDialogue}
            onClose={handleCloseModal}
            onSubmit={handleDialogueSubmit}
            onImport={handleDialogueImport}
          />
        </>
      )}
    </div>
  );
}
