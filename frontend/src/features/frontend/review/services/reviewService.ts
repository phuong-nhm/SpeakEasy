import { apiClient } from "@/lib/apiClient";
import { CompleteReviewRequest, DueReviewSummaryDto } from "../types/review";

export const reviewService = {
  initReview: async (lessonId: string): Promise<void> => {
    return apiClient<void>(
      `/api/app/user-lesson-review/init-review/${lessonId}`,
      { method: "POST" },
    );
  },

  getDueReviews: async (signal?: AbortSignal): Promise<DueReviewSummaryDto> => {
    return apiClient<DueReviewSummaryDto>(
      "/api/app/user-lesson-review/due-reviews",
      { signal, method: "GET" },
    );
  },

  completeReview: async (input: CompleteReviewRequest): Promise<void> => {
    return apiClient<void>("/api/app/user-lesson-review/complete-review", {
      method: "POST",
      body: JSON.stringify(input),
    });
  },

  // Resolve the schedule once before the first POST. A retry must retain this
  // token even if the first response was lost or the next review becomes due.
  createCompletionAttempt: () => {
    let prepared: Promise<CompleteReviewRequest> | null = null;
    return async (
      input: Omit<CompleteReviewRequest, "expectedNextReviewTime">,
      assertSession: () => void = () => {},
    ): Promise<void> => {
      if (!prepared) {
        prepared = reviewService.getDueReviews().then(({ items }) => {
          const review = items.find(item => item.lessonId === input.lessonId);
          if (!review) throw new Error("This lesson has no due review. Reload the review list.");
          return { ...input, expectedNextReviewTime: review.nextReviewTime };
        });
      }
      let request: CompleteReviewRequest;
      try {
        request = await prepared;
      } catch (error) {
        // No POST was sent, so retrying the schedule lookup is safe.
        prepared = null;
        throw error;
      }
      if (request.lessonId !== input.lessonId || request.isCorrect !== input.isCorrect) {
        throw new Error("The review attempt has changed. Reload the review list.");
      }
      assertSession();
      await reviewService.completeReview(request);
    };
  },
};
