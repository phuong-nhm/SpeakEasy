"use client";

import { useAttemptQuery } from "@/hooks/useServerQuery";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";

import { DialogueListenExercise } from "@/features/frontend/lesson/components/exercises/DialogueListenExercise";
import { PassageListeningExercise } from "@/features/frontend/lesson/components/exercises/PassageListeningExercise";
import { lessonService } from "@/features/frontend/lesson/services/lessonService";
import type { AiFeedbackDto } from "@/features/frontend/lesson/types/lesson";

type ListeningMode = "passage" | "dialogue";

export default function ListeningChapterPage() {
  const router = useRouter();
  const params = useParams<{ chapterId: string; }>();

  const chapterId: string = params?.chapterId ?? "unknown";

  const passageQuery = useAttemptQuery(["listening-passage", chapterId], signal => lessonService.getPassageByChapter(chapterId, signal), !!chapterId);
  const dialogueQuery = useAttemptQuery(["dialogue", chapterId], signal => lessonService.getDialogueByChapter(chapterId, signal), !!chapterId);
  const listeningPassage = passageQuery.data;
  const dialogueQuestions = dialogueQuery.data ?? [];
  const [listeningMode, setListeningMode] = useState<ListeningMode>("passage");
  const [score, setScore] = useState(0);
  const activeQuery = listeningMode === "passage" ? passageQuery : dialogueQuery;

  const handleModeChange = (mode: ListeningMode) => {
    setListeningMode(mode);
    setScore(0);
  };

  const handleCorrect = () => setScore((value) => value + 1);

  const handleEssaySubmitted = (feedback: AiFeedbackDto) => {
    if ((feedback.score ?? 0) >= 80) {
      setScore((value) => value + 1);
      return;
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 py-8">
      <main className="mx-auto max-w-3xl space-y-6 px-4">
        <div className="rounded-2xl border bg-white p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-bold">Listening</h2>
          </div>
          <p className="mt-2 text-sm text-slate-600">
            Chọn dạng bài nghe bạn muốn luyện.
          </p>
        </div>

        <div className="rounded-2xl border bg-white p-4">
          <div className="inline-flex rounded-full border border-slate-200 bg-slate-50 p-1 text-sm font-semibold text-slate-600">
            <button
              type="button"
              onClick={() => handleModeChange("passage")}
              className={`rounded-full px-3 py-1.5 transition ${listeningMode === "passage"
                ? "bg-indigo-600 text-white shadow-sm"
                : "hover:bg-slate-100"
                }`}
            >
              Đoạn dài
            </button>
            <button
              type="button"
              onClick={() => handleModeChange("dialogue")}
              className={`rounded-full px-3 py-1.5 transition ${listeningMode === "dialogue"
                ? "bg-indigo-600 text-white shadow-sm"
                : "hover:bg-slate-100"
                }`}
            >
              Hội thoại
            </button>
          </div>

          <div className="mt-4">
            {activeQuery.isPending ? (
              <p role="status" className="text-sm text-slate-500">Đang tải dữ liệu...</p>
            ) : activeQuery.isError ? (
              <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
                <p>Không thể tải {listeningMode === "passage" ? "bài nghe" : "hội thoại"}. Vui lòng thử lại.</p>
                <button
                  type="button"
                  onClick={() => activeQuery.refetch()}
                  className="mt-3 rounded-lg border border-rose-300 px-3 py-2 font-semibold hover:bg-rose-100"
                >
                  Thử lại
                </button>
              </div>
            ) : listeningMode === "passage" && listeningPassage?.questions?.length ? (
              <PassageListeningExercise
                passage={listeningPassage}
                onQuestionCorrect={handleCorrect}
                onEssaySubmitted={handleEssaySubmitted}
              />
            ) : listeningMode === "dialogue" && dialogueQuestions.length > 0 ? (
              <DialogueListenExercise
                key={chapterId}
                questions={dialogueQuestions}
                onQuestionResult={(isCorrect) => {
                  if (isCorrect) handleCorrect();
                }}
                onComplete={() => {
                  // dialogue component already tracks completion state internally.
                }}
              />
            ) : (
              <p role="status" className="text-sm text-slate-500">
                {listeningMode === "passage" ? "Chưa có nội dung bài nghe cho chương này." : "Chưa có hội thoại cho chương này."}
              </p>
            )}
          </div>
        </div>

        <div className="rounded-2xl border bg-white p-4 text-sm text-slate-600">
          Score hiện tại:{" "}
          <span className="font-semibold text-slate-900">{score}</span>
        </div>

        <button
          type="button"
          onClick={() => router.push("/dashboard")}
          className="rounded-2xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800"
        >
          Quay lại dashboard
        </button>
      </main>
    </div>
  );
}
