"use client";

import { useParams, useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";

import { AnswerQuestionExercise } from "@/features/frontend/lesson/components/exercises/AnswerQuestionExercise";
import { DialogueListenExercise } from "@/features/frontend/lesson/components/exercises/DialogueListenExercise";
import { FillInBlankExercise } from "@/features/frontend/lesson/components/exercises/FillInBlankExercise";
import { TranslateExercise } from "@/features/frontend/lesson/components/exercises/TranslateExercise";
import { WordOrderExercise } from "@/features/frontend/lesson/components/exercises/WordOrderExercise";
import { checkSentenceAnswerLocal } from "@/features/frontend/lesson/services/checkSentenceAnswer";
import { lessonService } from "@/features/frontend/lesson/services/lessonService";
import {
  CheckSentenceAnswerRequest,
  ExerciseType,
  SentenceExerciseDto,
} from "@/features/frontend/lesson/types/lesson";
import { useAttemptQuery, useServerMutation } from "@/hooks/useServerQuery";
const PASS_PERCENT = 80;
const DEFAULT_HEARTS = 3;

type CheckResult = "correct" | "incorrect" | null;

const getQuestionHeading = (question: SentenceExerciseDto): string => {
  switch (question.exerciseType) {
    case ExerciseType.WordOrder:
      return "Sắp xếp các từ thành câu đúng";
    case ExerciseType.FillInBlank:
      return question.displaySentence ?? "Điền từ vào chỗ trống";
    case ExerciseType.AnswerQuestion:
      return question.promptText ?? "Trả lời câu hỏi";
    case ExerciseType.TranslateFromVietnamese:
      return question.vietnameseTranslation ?? "Dịch câu sau sang tiếng Anh";
    case ExerciseType.ListenChoose:
      return "Nghe và chọn câu đúng";
    default:
      return "Exercise";
  }
};

const normalizeCheckpointList = (items: SentenceExerciseDto[]) => {
  const visitedGroups = new Set<string>();
  const normalized: SentenceExerciseDto[] = [];

  items.forEach((exercise) => {
    if (!exercise.dialogueGroupId) {
      normalized.push(exercise);
      return;
    }

    if (visitedGroups.has(exercise.dialogueGroupId)) {
      return;
    }

    visitedGroups.add(exercise.dialogueGroupId);

    const dialogueGroup = items
      .filter(
        (candidate) => candidate.dialogueGroupId === exercise.dialogueGroupId,
      )
      .sort((left, right) => {
        const orderLeft = left.orderInGroup ?? Number.MAX_SAFE_INTEGER;
        const orderRight = right.orderInGroup ?? Number.MAX_SAFE_INTEGER;

        return orderLeft - orderRight;
      });

    normalized.push(...dialogueGroup);
  });

  return normalized;
};

export default function CheckpointChapterPage() {
  const params = useParams<{ chapterId: string; }>();
  return <CheckpointAttempt key={params.chapterId} chapterId={params.chapterId} />;
}

function CheckpointAttempt({ chapterId }: { chapterId: string; }) {
  const router = useRouter();
  const questionsQuery = useAttemptQuery(["checkpoint", { chapterId, count: 20 }], signal => lessonService.getCheckpointExercises(chapterId, signal), !!chapterId);
  const questions = useMemo(() => normalizeCheckpointList(questionsQuery.data ?? []), [questionsQuery.data]);
  const isLoading = questionsQuery.isLoading;
  const loadError = questionsQuery.error?.message;
  const autoUnlockStarted = useRef(false);
  const unlock = useServerMutation(async () => {
    const response = await fetch(`/api/app/chapter/${encodeURIComponent(chapterId)}/unlock-checkpoint`, {
      method: "POST", headers: { "Content-Type": "application/json" },
    });
    if (!response.ok) throw Object.assign(new Error("Mở khóa checkpoint chưa thành công. Hãy thử lại."), { status: response.status });
    return response.json();
  }, ["user-progress"]);
  const isUnlocking = unlock.isPending;
  const unlockError = unlock.error?.message;
  const [currentIndex, setCurrentIndex] = useState(0);
  const [selectedWords, setSelectedWords] = useState<string[]>([]);
  const [selectedText, setSelectedText] = useState("");
  const isChecking = false;
  const [isChecked, setIsChecked] = useState(false);
  const [resultType, setResultType] = useState<CheckResult>(null);

  const [hearts, setHearts] = useState(DEFAULT_HEARTS);
  const [correctCount, setCorrectCount] = useState(0);
  const [answeredCount, setAnsweredCount] = useState(0);


  const resetAnswerState = () => {
    setSelectedWords([]);
    setSelectedText("");
    setIsChecked(false);
    setResultType(null);
  };

  const loadCheckpoint = () => {
    questionsQuery.resetAttempt(); autoUnlockStarted.current = false; unlock.reset();
    setCurrentIndex(0); resetAnswerState(); setHearts(DEFAULT_HEARTS); setCorrectCount(0); setAnsweredCount(0);
  };

  const totalQuestions = questions.length;
  const currentQuestion = questions[currentIndex] ?? null;

  const currentDialogueGroup = useMemo(() => {
    if (!currentQuestion?.dialogueGroupId) return [];
    return questions
      .filter(
        (question) =>
          question.dialogueGroupId === currentQuestion.dialogueGroupId,
      )
      .sort((left, right) => {
        const orderLeft = left.orderInGroup ?? Number.MAX_SAFE_INTEGER;
        const orderRight = right.orderInGroup ?? Number.MAX_SAFE_INTEGER;
        return orderLeft - orderRight;
      });
  }, [currentQuestion, questions]);

  const showSingleQuestion =
    currentQuestion !== null && currentDialogueGroup.length === 0;

  const progressPercent =
    totalQuestions > 0
      ? Math.min(100, Math.round((answeredCount / totalQuestions) * 100))
      : 0;

  const accuracyPercent =
    totalQuestions > 0 ? Math.round((correctCount / totalQuestions) * 100) : 0;

  const isPassed = accuracyPercent >= PASS_PERCENT;

  const isFinished =
    totalQuestions > 0 && (hearts <= 0 || answeredCount >= totalQuestions);

  const { mutate: unlockCheckpoint } = unlock;
  useEffect(() => {
    if (!isFinished || !isPassed || autoUnlockStarted.current) return;
    autoUnlockStarted.current = true;
    unlockCheckpoint(undefined, { onSuccess: () => router.push("/dashboard") });
  }, [isFinished, isPassed, unlockCheckpoint, router]);

  const applyQuestionResult = (isCorrect: boolean) => {
    setAnsweredCount((count) => count + 1);

    if (isCorrect) {
      setCorrectCount((count) => count + 1);
      return;
    }

    setHearts((value) => Math.max(0, value - 1));
  };

  const hasAnswerSelected = () => {
    if (!currentQuestion) return false;
    switch (currentQuestion.exerciseType) {
      case ExerciseType.WordOrder:
      case ExerciseType.TranslateFromVietnamese:
        return selectedWords.length > 0;
      case ExerciseType.FillInBlank:
      case ExerciseType.AnswerQuestion:
        return selectedText.trim().length > 0;
      default:
        return false;
    }
  };

  const canCheck = hasAnswerSelected() && !isChecked && !isChecking;

  const evaluateCurrentAnswer = () => {
    if (!currentQuestion || isChecked || isChecking || !hasAnswerSelected()) {
      return;
    }

    const request: Omit<CheckSentenceAnswerRequest, "exerciseId"> = {};

    switch (currentQuestion.exerciseType) {
      case ExerciseType.WordOrder:
      case ExerciseType.TranslateFromVietnamese:
        request.userOrderedWords = selectedWords;
        break;
      case ExerciseType.FillInBlank:
        request.userAnswerText = selectedText;
        request.blankIndex = currentQuestion.blankIndex;
        break;
      case ExerciseType.AnswerQuestion:
        request.userAnswerText = selectedText;
        break;
      default:
        return;
    }

    const isCorrect = checkSentenceAnswerLocal(currentQuestion, request);
    setIsChecked(true);
    setResultType(isCorrect ? "correct" : "incorrect");
    applyQuestionResult(isCorrect);
  };
  const moveNext = () => {
    setCurrentIndex((index) => index + 1);
    resetAnswerState();
  };

  const handleContinue = () => {
    if (isFinished) return;
    moveNext();
  };

  const onDialogueResult = (isCorrect: boolean) => {
    applyQuestionResult(isCorrect);
  };

  const onDialogueComplete = () => {
    setCurrentIndex((index) => index + currentDialogueGroup.length);
    resetAnswerState();
  };

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 p-4">
        <div className="h-5 w-56 animate-pulse rounded-full bg-slate-200" />
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="min-h-screen bg-slate-50 py-10">
        <main className="mx-auto max-w-2xl px-4">
          <div className="rounded-3xl border border-rose-200 bg-white p-6 text-center shadow-sm">
            <p className="text-sm font-semibold text-rose-600">{loadError}</p>
            <button
              type="button"
              onClick={() => void loadCheckpoint()}
              className="mt-4 rounded-2xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white"
            >
              Thử tải lại
            </button>
          </div>
        </main>
      </div>
    );
  }

  if (isFinished) {
    return (
      <div className="min-h-screen bg-slate-50 py-10">
        <main className="mx-auto max-w-2xl px-4">
          <div className="rounded-[28px] border bg-white p-6 shadow-sm">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-slate-500">
              Checkpoint summary
            </p>
            <h2 className="mt-3 text-3xl font-black text-slate-900">
              {isPassed ? "Bạn đã vượt qua checkpoint" : "Checkpoint chưa đạt"}
            </h2>

            <div className="mt-5 grid gap-3 sm:grid-cols-3">
              <div className="rounded-2xl bg-indigo-50 p-4 text-center">
                <p className="text-xs uppercase tracking-[0.18em] text-indigo-600">
                  Đúng
                </p>
                <p className="mt-2 text-2xl font-black text-slate-900">
                  {correctCount}/{totalQuestions}
                </p>
              </div>
              <div className="rounded-2xl bg-emerald-50 p-4 text-center">
                <p className="text-xs uppercase tracking-[0.18em] text-emerald-600">
                  Tỷ lệ
                </p>
                <p className="mt-2 text-2xl font-black text-slate-900">
                  {accuracyPercent}%
                </p>
              </div>
              <div className="rounded-2xl bg-amber-50 p-4 text-center">
                <p className="text-xs uppercase tracking-[0.18em] text-amber-600">
                  Heart còn
                </p>
                <p className="mt-2 text-2xl font-black text-slate-900">
                  {hearts}
                </p>
              </div>
            </div>

            {isPassed ? (
              <>
                <p className="mt-5 text-sm text-slate-600">
                  Đạt yêu cầu {PASS_PERCENT}%. Hệ thống đang mở khóa checkpoint
                  và chuyển về dashboard.
                </p>
                {unlockError && (
                  <p className="mt-3 text-sm font-semibold text-rose-600">
                    {unlockError}
                  </p>
                )}
                {unlockError && <button disabled={isUnlocking} onClick={() => unlockCheckpoint(undefined, { onSuccess: () => router.push("/dashboard") })}>Thử mở khóa lại</button>}
                {unlockError && (
                  <button
                    type="button"
                    onClick={() => router.push("/dashboard")}
                    className="mt-4 rounded-2xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white"
                  >
                    Về dashboard
                  </button>
                )}
              </>
            ) : (
              <div className="mt-5 flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={() => void loadCheckpoint()}
                  className="rounded-2xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
                >
                  Làm lại với bộ câu mới
                </button>
                <button
                  type="button"
                  onClick={() => router.push("/dashboard")}
                  className="rounded-2xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100"
                >
                  Quay lại dashboard
                </button>
              </div>
            )}
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 pb-10">
      <header className="sticky top-0 z-10 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto max-w-4xl px-4 py-3">
          <div className="mb-2 flex items-center justify-between gap-3">
            <p className="text-sm font-semibold text-slate-700">Checkpoint</p>
            <p className="text-sm font-bold text-rose-600">
              Hearts: {"❤️".repeat(hearts)}
            </p>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200">
            <div
              className="h-full rounded-full bg-indigo-600 transition-all"
              style={{ width: `${progressPercent}%` }}
            />
          </div>
        </div>
      </header>

      <main className="mx-auto mt-6 max-w-4xl px-4">
        <div className="rounded-2xl border bg-white p-5 shadow-sm">
          <div className="mb-4 flex items-center justify-between text-sm text-slate-500">
            <span>
              Câu {Math.min(answeredCount + 1, totalQuestions)}/{totalQuestions}
            </span>
            <span>{accuracyPercent}% đúng</span>
          </div>

          {currentDialogueGroup.length > 0 ? (
            <DialogueListenExercise
              questions={currentDialogueGroup}
              onQuestionResult={onDialogueResult}
              onComplete={onDialogueComplete}
            />
          ) : showSingleQuestion && currentQuestion ? (
            <div className="space-y-5">
              <h3 className="text-lg font-bold text-slate-900">
                {getQuestionHeading(currentQuestion)}
              </h3>

              {currentQuestion.exerciseType === ExerciseType.WordOrder && (
                <WordOrderExercise
                  question={currentQuestion}
                  selectedWords={selectedWords}
                  onWordsChange={setSelectedWords}
                  isChecked={isChecked}
                />
              )}

              {currentQuestion.exerciseType === ExerciseType.FillInBlank && (
                <FillInBlankExercise
                  question={currentQuestion}
                  selectedText={selectedText}
                  onTextChange={setSelectedText}
                  isChecked={isChecked}
                />
              )}

              {currentQuestion.exerciseType === ExerciseType.AnswerQuestion && (
                <AnswerQuestionExercise
                  question={currentQuestion}
                  selectedText={selectedText}
                  onTextChange={setSelectedText}
                  isChecked={isChecked}
                />
              )}

              {currentQuestion.exerciseType ===
                ExerciseType.TranslateFromVietnamese && (
                  <TranslateExercise
                    question={currentQuestion}
                    selectedWords={selectedWords}
                    onWordsChange={setSelectedWords}
                    isChecked={isChecked}
                  />
                )}

              {isChecked && (
                <div
                  className={`rounded-2xl border px-4 py-3 text-sm font-medium ${resultType === "correct"
                    ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                    : "border-rose-200 bg-rose-50 text-rose-700"
                    }`}
                >
                  <p className="font-semibold">
                    {resultType === "correct"
                      ? "Chính xác!"
                      : "Chưa đúng, tiếp tục câu kế tiếp nhé."}
                  </p>
                  {currentQuestion?.correctSentence && (
                    <p className="mt-2 text-sm font-semibold">
                      Đáp án đúng: {currentQuestion.correctSentence}
                    </p>
                  )}
                  {currentQuestion?.vietnameseTranslation && (
                    <p className="mt-1 text-xs italic opacity-80">
                      Nghĩa: {currentQuestion.vietnameseTranslation}
                    </p>
                  )}
                </div>
              )}

              <div className="flex flex-wrap gap-3">
                {!isChecked ? (
                  <button
                    type="button"
                    onClick={() => void evaluateCurrentAnswer()}
                    disabled={!canCheck}
                    className="rounded-2xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {isChecking ? "ĐANG KIỂM TRA..." : "KIỂM TRA"}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleContinue}
                    className="rounded-2xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
                  >
                    TIẾP TỤC
                  </button>
                )}
              </div>
            </div>
          ) : (
            <p className="text-sm text-slate-500">
              Không còn câu hỏi để hiển thị.
            </p>
          )}
        </div>
      </main>
    </div>
  );
}
