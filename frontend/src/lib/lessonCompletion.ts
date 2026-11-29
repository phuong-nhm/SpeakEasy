export interface CompletionSteps {
  marked: boolean;
  reviewInitialized: boolean;
  checked: boolean;
}

interface CompletionActions {
  wasCompleted: () => Promise<boolean>;
  markCompleted: () => Promise<void>;
  initializeReview: () => Promise<void>;
  invalidate: () => Promise<unknown>;
  assertSession: () => void;
}

// Keep successful steps across explicit retries. These endpoints do not expose
// an idempotency key, so a failed step is retried only at the user's request.
export async function persistLessonCompletion(saved: CompletionSteps, actions: CompletionActions) {
  actions.assertSession();
  if (!saved.checked) {
    saved.reviewInitialized = await actions.wasCompleted();
    actions.assertSession();
    saved.checked = true;
  }
  const results = await Promise.allSettled([
    saved.marked ? Promise.resolve() : actions.markCompleted().then(() => { saved.marked = true; }),
    saved.reviewInitialized ? Promise.resolve() : actions.initializeReview().then(() => { saved.reviewInitialized = true; }),
  ]);
  actions.assertSession();
  await actions.invalidate();
  const failure = results.find(result => result.status === "rejected");
  if (failure?.status === "rejected") throw failure.reason;
}
