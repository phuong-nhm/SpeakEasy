import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import Module, { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { setImmediate as nextTick } from "node:timers/promises";

const load = createRequire(import.meta.url);
const ts = load("typescript");
const { QueryClient, QueryObserver, focusManager, onlineManager } = load("@tanstack/react-query");
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

// Exercise production TypeScript with Node's test runner and the dependencies
// already installed by the app; no test framework or generated source is needed.
function loadSource(relative, dependencies = {}) {
  const filename = resolve(root, relative);
  const compiled = ts.transpileModule(readFileSync(filename, "utf8"), {
    fileName: filename,
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  });
  const compiledModule = new Module(filename);
  compiledModule.filename = filename;
  compiledModule.paths = Module._nodeModulePaths(dirname(filename));
  const originalRequire = compiledModule.require.bind(compiledModule);
  compiledModule.require = specifier => Object.hasOwn(dependencies, specifier) ? dependencies[specifier] : originalRequire(specifier);
  compiledModule._compile(compiled.outputText, filename);
  return compiledModule.exports;
}

const { queryKeys, invalidateResources } = loadSource("src/lib/queryKeys.ts");
const { shouldRetryQuery, clearSessionCache, attemptQueryOptions } = loadSource("src/lib/queryPolicy.ts");
const { persistLessonCompletion } = loadSource("src/lib/lessonCompletion.ts");
const api = loadSource("src/lib/apiClient.ts");
const client = () => new QueryClient({ defaultOptions: { queries: { gcTime: Infinity, retry: false, staleTime: 60_000 } } });

// Render hook return values with controlled query snapshots and persistent local
// state. Lifecycle tests can opt into effect setup/cleanup; no browser is used.
function hookHarness({ effects = false } = {}) {
  const state = [];
  const effectState = new Map();
  let pendingEffects = [];
  let dirty = false;
  let cursor = 0;
  return {
    react: {
      useState(initial) {
        const index = cursor++;
        if (!(index in state)) state[index] = typeof initial === "function" ? initial() : initial;
        return [state[index], value => {
          const next = typeof value === "function" ? value(state[index]) : value;
          if (!Object.is(next, state[index])) dirty = true;
          state[index] = next;
        }];
      },
      useRef(initial) {
        const index = cursor++;
        if (!(index in state)) state[index] = { current: initial };
        return state[index];
      },
      useMemo: compute => compute(),
      useCallback: callback => callback,
      useEffect(setup, dependencies) {
        if (!effects) return;
        const index = cursor++;
        const previous = effectState.get(index);
        if (!previous || dependencies.some((value, i) => !Object.is(value, previous.dependencies[i]))) {
          pendingEffects.push(() => {
            previous?.cleanup?.();
            effectState.set(index, { dependencies, cleanup: setup() });
          });
        }
      },
    },
    render(hook) {
      let result;
      let renders = 0;
      do {
        assert.ok(++renders <= 25, "hook render updates must converge");
        dirty = false; cursor = 0; pendingEffects = [];
        result = hook();
      } while (dirty);
      pendingEffects.forEach(run => run());
      return result;
    },
    unmount() { effectState.forEach(effect => effect.cleanup?.()); },
  };
}

function findElement(node, matches) {
  if (!node || typeof node !== "object") return undefined;
  if (matches(node)) return node;
  return [node.props?.children].flat(Infinity).map(child => findElement(child, matches)).find(Boolean);
}

function matchingElements(node, matches) {
  if (!node || typeof node !== "object") return [];
  return [...(matches(node) ? [node] : []), ...[node.props?.children].flat(Infinity).flatMap(child => matchingElements(child, matches))];
}

for (const modal of ["ListeningPassageModal", "ListeningDialogueModal"]) {
  test(`${modal} catches save failures inside the modal and preserves the payload for retry`, async () => {
    const harness = hookHarness();
    const queryError = loadSource("src/components/QueryError.tsx");
    const Component = loadSource(`src/features/admin/listening/components/${modal}.tsx`, {
      react: harness.react, "@/components/QueryError": queryError,
      "@/features/admin/listening/types/listening": loadSource("src/features/admin/listening/types/listening.ts"),
    })[modal];
    const payloads = [];
    let shouldFail = true, starts = 0;
    const props = { isOpen: true, isSubmitting: false, chapters: [], lessons: [{ id: "lesson" }], defaultChapterId: "chapter",
      editingDialogue: null, editingPassage: { id: "passage", chapterId: "chapter", title: "Draft title", transcript: "Draft transcript",
        questions: [{ id: "question", questionType: 1, questionText: "Question", orderIndex: 1 }] },
      error: new Error("Previous save failed"),
      onActionStart: () => { starts++; props.error = null; },
      onSubmit: async payload => { payloads.push(payload); if (shouldFail) throw new Error("API save failed"); },
      onImport: async () => { throw new Error("Server rejected JSON payload"); },
    };
    const render = () => harness.render(() => Component(props));
    const html = () => load("react-dom/server").renderToStaticMarkup(render());
    assert.match(html(), /role="alert".*Previous save failed/s);
    if (modal === "ListeningDialogueModal") {
      for (const field of matchingElements(render(), node => (node.type === "input" || node.type === "textarea") && typeof node.props.onChange === "function")) {
        field.props.onChange({ target: { value: "Draft" } });
      }
    }
    const submit = () => findElement(render(), node => node.type === "form").props.onSubmit({ preventDefault() {} });
    await assert.doesNotReject(submit());
    assert.match(html(), /role="alert".*API save failed/s);
    assert.equal(payloads.length, 1);
    if (modal === "ListeningPassageModal") assert.equal(payloads[0].transcript, "Draft transcript");
    else {
      assert.equal(payloads[0].partBCorrectSentence, "Draft");
      findElement(render(), node => node.type === "button" && node.props.children === "Import JSON").props.onClick();
      assert.doesNotMatch(html(), /API save failed/);
      findElement(render(), node => node.type === "textarea").props.onChange({ target: { value: "[{}]" } });
      await findElement(render(), node => node.type === "button" && node.props.children === "Import").props.onClick();
      assert.match(html(), /role="alert".*Server rejected JSON payload/s);
      assert.equal(findElement(render(), node => node.type === "textarea").props.value, "[{}]");
      findElement(render(), node => node.type === "button" && node.props.children === "Single Pair (A+B)").props.onClick();
      assert.doesNotMatch(html(), /Server rejected JSON payload/);
    }
    shouldFail = false;
    await submit();
    assert.deepEqual(payloads[1], payloads[0], "retry preserves the same business payload");
    assert.doesNotMatch(html(), /API save failed|Previous save failed/);
    assert.ok(starts >= 2);
  });
}

test("Listening page isolates tab errors and resets both mutation histories on tab changes", () => {
  const harness = hookHarness();
  const query = loadSource("src/components/QueryError.tsx");
  let passageResets = 0, dialogueResets = 0;
  const passage = { levels: [], chapters: [], queryError: new Error("Passage failed"), resetMutationErrors: () => { passageResets++; passage.queryError = null; } };
  const dialogue = { levels: [], chapters: [], queryError: new Error("Dialogue failed"), resetMutationErrors: () => { dialogueResets++; dialogue.queryError = null; } };
  const dependencies = {
    react: harness.react, "@/components/QueryError": query,
    "@/features/admin/listening/hooks/useAdminListening": { useAdminListening: () => passage },
    "@/features/admin/listening/hooks/useAdminListeningDialogue": { useAdminListeningDialogue: () => dialogue },
  };
  for (const name of ["ListeningDialogueModal", "ListeningDialogueTable", "ListeningFilterBar", "ListeningHeader", "ListeningImportModal", "ListeningPassageModal", "ListeningPassageTable"]) {
    dependencies[`@/features/admin/listening/components/${name}`] = { [name]: () => null };
  }
  const Page = loadSource("src/app/admin/listening/page.tsx", dependencies).default;
  const render = () => harness.render(Page);
  const error = () => findElement(render(), node => node.type === query.QueryError).props.error;
  assert.equal(error(), passage.queryError);
  findElement(render(), node => node.type === "button" && node.props.children === "Dialogue").props.onClick();
  passage.queryError = new Error("Inactive passage failed");
  dialogue.queryError = new Error("Active dialogue failed");
  assert.equal(error(), dialogue.queryError);
  findElement(render(), node => node.type === "button" && node.props.children === "Passage").props.onClick();
  assert.equal(error(), null);
  assert.equal(passageResets, 2);
  assert.equal(dialogueResets, 2);
});

test("Writing topic validation starts a fresh error state without submitting an invalid draft", () => {
  const harness = hookHarness();
  const { WritingTopicModal } = loadSource("src/features/admin/writing-topics/components/WritingTopicModal.tsx", {
    react: harness.react, "@/components/QueryError": loadSource("src/components/QueryError.tsx"),
    "@/features/admin/writing-topics/types/writing-topic": loadSource("src/features/admin/writing-topics/types/writing-topic.ts"),
  });
  let resets = 0, submits = 0;
  const props = { isOpen: true, chapters: [], selectedChapterId: "chapter", editingTopic: null, error: new Error("Stale failure"),
    onActionStart: () => { resets++; props.error = null; }, onSubmit: () => { submits++; } };
  const render = () => harness.render(() => WritingTopicModal(props));
  findElement(render(), node => node.type === "form").props.onSubmit({ preventDefault() {} });
  assert.equal(resets, 1);
  assert.equal(submits, 0);
  assert.doesNotMatch(load("react-dom/server").renderToStaticMarkup(render()), /Stale failure/);
});

for (const feature of [
  { directory: "lessons", hook: "useAdminLessons", service: "lessonService", types: "lesson", open: "openCreateModal", edit: "openEditModal", close: "closeModal", remove: "handleDelete" },
  { directory: "levels", hook: "useAdminLevels", service: "levelService", open: "openCreateModal", edit: "openEditModal", close: "closeModal", remove: "handleDelete" },
  { directory: "writing-topics", hook: "useWritingTopic", service: "writingTopicService", open: "openAddModal", edit: "openEditModal", close: "closeModal", remove: "deleteTopic" },
  { directory: "sentence-exercises", hook: "useSentenceExercise", service: "sentenceExerciseService", types: "sentence-exercise", open: "openAddModal", edit: "openEditModal", close: "closeModal", remove: "deleteExercise", bulk: "handleImportMany" },
  { directory: "listening", hook: "useAdminListening", service: "listeningService", open: "openCreateModal", edit: "openEditModal", close: "closeModal", remove: "handleDelete", bulk: "handleImport" },
  { directory: "listening", hook: "useAdminListeningDialogue", service: "sentenceExerciseService", open: "handleOpenModal", edit: "handleOpenModal", close: "handleCloseModal", remove: "handleDelete", bulk: "handleImportMany", dialogue: true },
]) {
  test(`${feature.hook} resets all mutation errors on new actions, preserves failures and clears them after success`, async t => {
    t.mock.method(console, "error", () => {});
    const originalConfirm = globalThis.confirm;
    globalThis.confirm = () => true;
    t.after(() => { globalThis.confirm = originalConfirm; });
    const harness = hookHarness();
    const failure = new Error("API rejected the action");
    let shouldFail = true, readError;
    const service = Object.fromEntries(["create", "update", "delete", "createMany", "createTopic", "updateTopic", "deleteTopic"].map(name =>
      [name, async () => { if (shouldFail) throw failure; }]));
    const record = { id: "item", title: "Draft", name: "Draft", description: "Description", lessonId: "lesson", chapterId: "chapter", lessonType: 2, dialogueGroupId: "group", orderInGroup: 1 };
    const dependencies = {
      react: harness.react,
      [`@/features/admin/${feature.directory}/services/${feature.service}`]: { [feature.service]: service },
      "../services/sentenceExerciseService": { sentenceExerciseService: service },
      "@/features/admin/sentence-exercises/services/sentenceExerciseService": { sentenceExerciseService: service },
      "@/features/admin/sentence-exercises/types/sentence-exercise": loadSource("src/features/admin/sentence-exercises/types/sentence-exercise.ts"),
      "@/lib/queryKeys": loadSource("src/lib/queryKeys.ts"),
      "@/features/frontend/auth/contexts/AuthContext": { useAuthContext: () => ({ sessionId: "A", isAuthenticated: true }) },
      "@tanstack/react-query": { useQueries: () => [{ data: [record] }] },
      "@/hooks/useCurriculumSelection": { useCurriculumSelection: () => ({
        levels: [], chapters: [{ id: "chapter" }], lessons: [{ id: "lesson" }], selectedLevelId: "level", selectedChapterId: "chapter", selectedLessonId: "lesson", queryError: readError,
        setSelectedLevelId() {}, setSelectedChapterId() {}, setSelectedLessonId() {},
      }) },
      "@/hooks/useServerQuery": {
        useServerQuery: () => ({ error: readError, data: feature.directory === "writing-topics" ? { items: [], totalCount: 0 } : [] }),
        useServerMutation: action => {
          const [error, setError] = harness.react.useState(null);
          return { error, reset: () => setError(null), mutateAsync: async args => {
            setError(null);
            try { return await action(args); }
            catch (error) { setError(error); throw error; }
          } };
        },
      },
    };
    if (feature.types) dependencies[`@/features/admin/${feature.directory}/types/${feature.types}`] = loadSource(`src/features/admin/${feature.directory}/types/${feature.types}.ts`);
    const hook = loadSource(`src/features/admin/${feature.directory}/hooks/${feature.hook}.ts`, dependencies)[feature.hook];
    const render = () => harness.render(hook);
    const event = { preventDefault() {} };
    const payload = { chapterId: "chapter", lessonId: "lesson", promptTitle: "Draft", title: "Draft", transcript: "Transcript", questions: [],
      partACorrectSentence: "A", partADistractorSentence: "B", partBCorrectSentence: "C", partBVietnameseTranslation: "D" };
    const fill = () => { const view = render(); view.setTitle?.("Draft"); view.setName?.("Draft"); };
    const submit = async editing => {
      const view = render();
      try {
        if (feature.directory === "writing-topics") await (editing ? view.updateTopic("item", payload) : view.createTopic(payload));
        else if (feature.directory === "sentence-exercises") await (editing ? view.updateExercise("item", payload) : view.createExercise(payload));
        else await view.handleSubmit(feature.directory === "listening" ? payload : event);
      } catch (error) { assert.equal(error, failure); }
    };
    await render()[feature.remove]("item");
    assert.equal(render().queryError, failure);
    render()[feature.open]();
    assert.equal(render().queryError, undefined);
    fill();
    await submit(false);
    assert.equal(render().queryError, failure);
    assert.equal(render().isModalOpen, true);
    if (feature.directory === "lessons") assert.equal(render().title, "Draft");
    if (feature.directory === "levels") assert.equal(render().name, "Draft");
    render()[feature.close]();
    assert.equal(render().queryError, failure, "error remains visible on the page after closing a failed form");
    render()[feature.edit](feature.dialogue ? "item" : record);
    assert.equal(render().queryError, undefined);
    await submit(true);
    assert.equal(render().queryError, failure);
    render()[feature.close]();
    if (feature.bulk) {
      const view = render();
      (view.openImportModal ?? view.handleOpenModal)();
      assert.equal(render().queryError, undefined);
      const item = feature.hook === "useAdminListening" ? payload : {
        lessonId: "lesson", sectionType: 3, exerciseType: 4, correctSentence: "Sentence", distractorSentence: "Other", dialogueGroupId: "group",
      };
      await assert.rejects(render()[feature.bulk]([item]), error => error === failure);
      assert.equal(render().queryError, failure);
      (render().closeImportModal ?? render().handleCloseModal)();
    }
    const filter = render().handleLevelChange ?? render().setSelectedLevelId;
    if (filter) { filter("level"); assert.equal(render().queryError, undefined); }
    render()[feature.open](); fill();
    shouldFail = false;
    await submit(false);
    assert.equal(render().queryError, undefined);
    assert.equal(render().isModalOpen, false);
    readError = new Error("List read failed"); shouldFail = true;
    await render()[feature.remove]("item");
    assert.equal(render().queryError, failure, "current mutation error takes priority over a read error");
    render()[feature.open]();
    assert.equal(render().queryError, readError, "reset does not hide a genuine query error");
  });
}

for (const [directory, modal, types] of [["lessons", "LessonModal", "lesson"], ["levels", "LevelModal"]]) {
  test(`${modal} shows its save failure inside the open form`, () => {
    const dependencies = { "@/components/QueryError": loadSource("src/components/QueryError.tsx") };
    if (types) dependencies[`@/features/admin/${directory}/types/${types}`] = loadSource(`src/features/admin/${directory}/types/${types}.ts`);
    const Component = loadSource(`src/features/admin/${directory}/components/${modal}.tsx`, dependencies)[modal];
    const props = { isOpen: true, error: directory === "levels" ? "Save failed" : new Error("Save failed"), title: "Draft", name: "Draft", description: "Draft" };
    const html = load("react-dom/server").renderToStaticMarkup(load("react").createElement(Component, props));
    assert.match(html, /<form[^>]*>.*role="alert".*Save failed/s);
  });
}

for (const [directory, modal] of [["sentence-exercises", "SentenceImportModal"], ["listening", "ListeningImportModal"]]) {
  test(`${modal} resets stale mutations before parsing and preserves API errors and JSON drafts`, async () => {
    const harness = hookHarness();
    let starts = 0, imports = 0, closed = 0;
    const Component = loadSource(`src/features/admin/${directory}/components/${modal}.tsx`, { react: harness.react })[modal];
    const wrapper = Component({ isOpen: true, onActionStart: () => { starts++; }, onClose: () => { closed++; },
      onImport: async () => { imports++; throw new Error("Server rejected JSON payload"); } });
    const render = () => harness.render(() => wrapper.type(wrapper.props));
    const textarea = () => findElement(render(), node => node.type === "textarea").props;
    const submit = () => findElement(render(), node => node.type === "button" && node.props.children === "Import").props.onClick();
    textarea().onChange({ target: { value: "[{}]" } });
    await submit();
    let html = load("react-dom/server").renderToStaticMarkup(render());
    assert.match(html, /role="alert".*Server rejected JSON payload/s);
    assert.equal(textarea().value, "[{}]");
    assert.equal(closed, 0);
    textarea().onChange({ target: { value: "invalid JSON" } });
    await submit();
    html = load("react-dom/server").renderToStaticMarkup(render());
    assert.doesNotMatch(html, /Server rejected JSON payload/);
    assert.match(html, /role="alert"/);
    assert.equal(starts, 2);
    assert.equal(imports, 1);
  });
}

for (const feature of [
  { directory: "chapters", hook: "useAdminChapters", service: "chapterService", modal: "ChapterModal" },
  { directory: "grammar-notes", hook: "useAdminGrammarNotes", service: "grammarNoteService", modal: "GrammarNoteModal", types: "grammar-note" },
  { directory: "vocabularies", hook: "useAdminVocabularies", service: "vocabularyService", modal: "VocabularyFormModal", types: "vocabulary" },
]) {
  test(`${feature.directory} resets previous mutation failures on new actions and preserves failed drafts`, async t => {
    t.mock.method(console, "error", () => {});
    const originalConfirm = globalThis.confirm;
    globalThis.confirm = () => true;
    t.after(() => { globalThis.confirm = originalConfirm; });
    const harness = hookHarness();
    const failure = new Error("Server rejected this action");
    let shouldFail = true;
    const save = async () => { if (shouldFail) throw failure; };
    const dependencies = {
      react: harness.react,
      [`@/features/admin/${feature.directory}/services/${feature.service}`]: {
        [feature.service]: { create: save, update: save, delete: save, createMany: save },
      },
      "@/lib/queryKeys": loadSource("src/lib/queryKeys.ts"),
      "@/hooks/useCurriculumSelection": { useCurriculumSelection: () => ({
        levels: [], chapters: [], lessons: [], selectedLevelId: "level", selectedChapterId: "chapter", selectedLessonId: "lesson",
        setSelectedLevelId() {}, setSelectedChapterId() {}, setSelectedLessonId() {},
      }) },
      "@/hooks/useServerQuery": {
        useServerQuery: () => ({ data: { items: [], totalCount: 0 } }),
        useServerMutation: action => {
          const [error, setError] = harness.react.useState(null);
          return { error, reset: () => setError(null), mutateAsync: async args => {
            setError(null);
            try { return await action(args); }
            catch (error) { setError(error); throw error; }
          } };
        },
      },
    };
    if (feature.types) dependencies[`@/features/admin/${feature.directory}/types/${feature.types}`] =
      loadSource(`src/features/admin/${feature.directory}/types/${feature.types}.ts`);
    const hook = loadSource(`src/features/admin/${feature.directory}/hooks/${feature.hook}.ts`, dependencies)[feature.hook];
    const render = () => harness.render(hook);
    const event = { preventDefault() {} };
    const fill = () => {
      const view = render();
      view.setTitle?.("Retained title"); view.setWord?.("word"); view.setMeaning?.("meaning");
    };
    await render().handleDelete("item");
    assert.equal(render().queryError, failure);
    render().openCreateModal();
    assert.equal(render().queryError, undefined);
    fill();
    await render().handleSubmit(event);
    let view = render();
    assert.equal(view.queryError, failure);
    assert.equal(view.isModalOpen, true);
    assert.equal(view.title ?? view.word, feature.directory === "vocabularies" ? "word" : "Retained title");
    view.closeModal();
    assert.equal(render().queryError, failure, "closing a failed form keeps the error visible on the page");
    render().openEditModal({ id: "item", title: "edit", lessonId: "lesson", word: "word", meaning: "meaning", structures: [] });
    assert.equal(render().queryError, undefined);
    await render().handleSubmit(event);
    assert.equal(render().queryError, failure);
    render().closeModal();
    if (feature.directory !== "chapters") {
      render().openImportModal();
      assert.equal(render().queryError, undefined);
      if (feature.directory === "grammar-notes") {
        render().setImportJsonText(JSON.stringify([{ title: "import", lessonId: "lesson", structures: [{ formula: "S + V" }] }]));
        await render().handleImportSubmit(event);
        assert.match(render().importError, /Server rejected/);
      } else {
        await assert.rejects(render().handleImportMany([{ word: "word", meaning: "meaning", distractor: "other", wordType: 0 }]), /Server rejected/);
      }
      assert.equal(render().queryError, failure);
      render().closeImportModal();
    }
    render().openCreateModal();
    assert.equal(render().queryError, undefined);
    if (feature.directory === "grammar-notes") assert.equal(render().importError, null);
    fill();
    shouldFail = false;
    await render().handleSubmit(event);
    assert.equal(render().queryError, undefined);
    assert.equal(render().isModalOpen, false);
  });

  test(`${feature.modal} displays API failures inside the open form`, () => {
    const dependencies = { "@/components/QueryError": loadSource("src/components/QueryError.tsx") };
    if (feature.types) dependencies[`@/features/admin/${feature.directory}/types/${feature.types}`] =
      loadSource(`src/features/admin/${feature.directory}/types/${feature.types}.ts`);
    const Modal = loadSource(`src/features/admin/${feature.directory}/components/${feature.modal}.tsx`, dependencies)[feature.modal];
    const props = { isOpen: true, error: new Error("Visible API error"), title: "Draft", word: "Draft", meaning: "Draft", lessons: [], structures: [] };
    const html = load("react-dom/server").renderToStaticMarkup(load("react").createElement(Modal, props));
    assert.match(html, /<form[^>]*>.*role="alert".*Visible API error/s);
    assert.equal(Modal({ ...props, isOpen: false }), null);
  });
}

test("vocabulary import distinguishes invalid JSON from API errors and clears errors when reopened", async () => {
  const harness = hookHarness();
  let requests = 0, resets = 0;
  const Header = () => null, ImportModal = () => null;
  const Page = loadSource("src/app/admin/vocabularies/page.tsx", {
    react: harness.react,
    "@/components/QueryError": loadSource("src/components/QueryError.tsx"),
    "@/features/admin/sentence-exercises/components/CascadingFilter": { CascadingFilter: () => null },
    "@/features/admin/vocabularies/components/VocabularyFormModal": { VocabularyFormModal: () => null },
    "@/features/admin/vocabularies/components/VocabularyHeader": { VocabularyHeader: Header },
    "@/features/admin/vocabularies/components/VocabularyImportModal": { VocabularyImportModal: ImportModal },
    "@/features/admin/vocabularies/components/VocabularyTable": { VocabularyTable: () => null },
    "@/features/admin/vocabularies/hooks/useAdminVocabularies": { useAdminVocabularies: () => ({
      resetMutationErrors: () => { resets++; }, openImportModal() {},
      handleImportMany: async () => { requests++; throw new Error("Permission denied by server"); },
    }) },
  }).default;
  const modal = () => findElement(harness.render(Page), node => node.type === ImportModal).props;
  modal().setJsonInput("[{}]");
  await modal().onImport();
  assert.equal(modal().jsonError, "Permission denied by server");
  findElement(harness.render(Page), node => node.type === Header).props.onOpenImportModal();
  assert.equal(modal().jsonError, null);
  modal().setJsonInput("invalid JSON");
  await modal().onImport();
  assert.match(modal().jsonError, /JSON không hợp lệ/);
  assert.equal(requests, 1);
  assert.equal(resets, 2);
});

for (const component of ["FlashcardReviewClient", "QuizReviewClient"]) {
  test(`${component} reports failed, pending and successful saves without promising schedule changes`, async () => {
    const harness = hookHarness();
    const mutation = { isError: true, isSuccess: false, isPending: false, error: new Error("Save failed"),
      mutateAsync: async () => { throw new Error("Save failed"); } };
    const Component = loadSource(`src/components/${component}.tsx`, {
      react: harness.react,
      "next/navigation": { useRouter: () => ({ push() {} }) },
      "@/components/QueryError": loadSource("src/components/QueryError.tsx"),
      "@/hooks/useServerQuery": {
        useAttemptQuery: () => ({ data: [{ id: "word", word: "word", optionA: "a", optionB: "b", correctOption: "A" }] }),
        useServerMutation: () => mutation,
      },
      "@/features/frontend/lesson/services/lessonService": { lessonService: {} },
      "@/features/frontend/review/services/reviewService": { reviewService: { createCompletionAttempt: () => () => {} } },
    }).default;
    const render = () => harness.render(() => Component({ lessonId: "lesson" }));
    if (component === "QuizReviewClient") findElement(render(), node => node.type === "input").props.onChange();
    const label = component === "QuizReviewClient" ? "Nộp" : "Tôi nhớ";
    findElement(render(), node => node.type === "button" && node.props.children === label).props.onClick();
    await nextTick();
    const html = () => load("react-dom/server").renderToStaticMarkup(render());
    assert.match(html(), /Chưa xác nhận lưu thành công/);
    assert.doesNotMatch(html(), /sẽ dời|sẽ quay|Đã lưu kết quả/);
    mutation.isError = false; mutation.error = null; mutation.isPending = true;
    assert.match(html(), /Đang lưu kết quả/);
    assert.doesNotMatch(html(), /Đã lưu kết quả/);
    mutation.isPending = false; mutation.isSuccess = true;
    assert.match(html(), /Đã lưu kết quả/);
    assert.doesNotMatch(html(), /Chưa xác nhận|Thử lưu lại/);
  });
}

test("roles list and user lookup share a session cache entry and one API request", async () => {
  let requests = 0;
  const roles = [{ id: "role", name: "admin", isDefault: false, isPublic: true, isStatic: true }];
  const apiDependency = { apiClient: async endpoint => {
    assert.equal(endpoint, "/api/identity/roles?maxResultCount=1000"); requests++; return { items: roles };
  } };
  const roleService = loadSource("src/features/admin/roles/services/roleService.ts", { "@/lib/apiClient": apiDependency });
  const userService = loadSource("src/features/admin/users/services/userService.ts", { "@/lib/apiClient": apiDependency });
  const requestsToFetch = [];
  for (const [file, servicePath, service, name] of [
    ["roles/hooks/useRoleManagement.ts", "../services/roleService", roleService, "useRoleManagement"],
    ["users/hooks/useUserManagement.ts", "../services/userService", userService, "useUserManagement"],
  ]) {
    const harness = hookHarness();
    const hook = loadSource(`src/features/admin/${file}`, {
      react: harness.react, "@/lib/queryKeys": { queryKeys }, [servicePath]: service,
      "@/hooks/useServerQuery": { useServerMutation: () => ({}), useServerQuery: (key, queryFn) => {
        if (key[0] === "roles") requestsToFetch.push({ queryKey: queryKeys.scoped("A", key), queryFn: ({ signal }) => queryFn(signal) });
        return {};
      } },
    })[name];
    harness.render(hook);
  }
  const qc = client();
  try {
    assert.deepEqual(requestsToFetch[0].queryKey, requestsToFetch[1].queryKey);
    const results = await Promise.all(requestsToFetch.map(options => qc.fetchQuery(options)));
    assert.equal(requests, 1);
    assert.deepEqual(results, [roles, roles]);
    await invalidateResources(qc, "A", ["roles"]);
    assert.equal(qc.getQueryState(requestsToFetch[0].queryKey).isInvalidated, true);
  } finally { qc.clear(); }
});

test("users list uses admin-users first, falls back to identity only on 404, and never masks authorization errors", async () => {
  const calls = [];
  let status;
  const { userService } = loadSource("src/features/admin/users/services/userService.ts", {
    "@/lib/apiClient": { apiClient: async endpoint => {
      calls.push(endpoint);
      if (status && endpoint.startsWith("/api/app/admin-users/")) throw Object.assign(new Error("API failed"), { status });
      return { items: [{ id: "user", roleNames: ["admin"] }], totalCount: 1 };
    } },
  });
  const result = await userService.getList({ skipCount: 10, maxResultCount: 10, roleName: "admin" });
  assert.equal(calls.length, 1);
  assert.match(calls[0], /^\/api\/app\/admin-users\/list-with-roles\?/);
  assert.match(calls[0], /skipCount=10/);
  assert.deepEqual(result.items[0].roleNames, ["admin"]);
  calls.length = 0; status = 404;
  await userService.getList();
  assert.deepEqual(calls, ["/api/app/admin-users/list-with-roles", "/api/identity/users"]);
  calls.length = 0; status = 403;
  await assert.rejects(userService.getList(), error => error.status === 403);
  assert.equal(calls.length, 1);
});

for (const mode of ["passage", "dialogue"]) {
  test(`listening ${mode} renders real data, loading, errors with retry, and empty results without mocks`, async () => {
    const harness = hookHarness();
    const { createElement } = load("react");
    const { renderToStaticMarkup } = load("react-dom/server");
    const passage = { id: "real-passage", audioUrl: "/real-passage.mp3", questions: [{ id: "real-question" }] };
    const dialogue = [{ id: "real-dialogue", audioUrl: "/real-dialogue.mp3" }];
    let retries = 0;
    const queries = {
      "listening-passage": { data: passage, isPending: false, isError: false, refetch: async () => { retries++; } },
      dialogue: { data: dialogue, isPending: false, isError: false, refetch: async () => { retries++; } },
    };
    const Page = loadSource("src/app/(main)/lesson/listening/[chapterId]/page.tsx", {
      react: harness.react,
      "next/navigation": { useRouter: () => ({ push() {} }), useParams: () => ({ chapterId: "chapter" }) },
      "@/hooks/useServerQuery": { useAttemptQuery: key => queries[key[0]] },
      "@/features/frontend/lesson/services/lessonService": { lessonService: {} },
      "@/features/frontend/lesson/components/exercises/PassageListeningExercise": {
        PassageListeningExercise: props => { assert.equal(props.passage, passage); return createElement("audio", { src: props.passage.audioUrl }); },
      },
      "@/features/frontend/lesson/components/exercises/DialogueListenExercise": {
        DialogueListenExercise: props => { assert.equal(props.questions, dialogue); return createElement("audio", { src: props.questions[0].audioUrl }); },
      },
    }).default;
    function findButton(node, label) {
      if (!node || typeof node !== "object") return undefined;
      if (node.type === "button" && node.props.children === label) return node;
      return [node.props?.children].flat(Infinity).map(child => findButton(child, label)).find(Boolean);
    }
    if (mode === "dialogue") findButton(harness.render(Page), "Hội thoại").props.onClick();
    const active = queries[mode === "passage" ? "listening-passage" : "dialogue"];
    const realData = active.data;
    const render = () => renderToStaticMarkup(harness.render(Page));
    const assertNoExercise = html => {
      assert.doesNotMatch(html, /<audio|mock|chapter-listening-demo|checkpoint-dialogue-1/);
    };
    assert.match(render(), mode === "passage" ? /real-passage\.mp3/ : /real-dialogue\.mp3/);
    active.data = undefined;
    active.isPending = true;
    let html = render();
    assert.match(html, /Đang tải dữ liệu/);
    assertNoExercise(html);
    active.isPending = false;
    active.isError = true;
    for (const data of [undefined, realData]) {
      active.data = data;
      html = render();
      assert.match(html, /role="alert"/);
      assert.match(html, /Không thể tải/);
      assertNoExercise(html);
    }
    await findButton(harness.render(Page), "Thử lại").props.onClick();
    assert.equal(retries, 1);
    active.isError = false;
    for (const data of mode === "passage" ? [null, undefined, { ...passage, questions: [] }] : [null, undefined, []]) {
      active.data = data;
      html = render();
      assert.match(html, mode === "passage" ? /Chưa có nội dung bài nghe/ : /Chưa có hội thoại/);
      assert.doesNotMatch(html, /Đang tải/);
      assertNoExercise(html);
    }
    active.data = realData;
    const inactive = queries[mode === "passage" ? "dialogue" : "listening-passage"];
    inactive.isError = true;
    assert.match(render(), mode === "passage" ? /real-passage\.mp3/ : /real-dialogue\.mp3/);
  });
}

for (const feature of [
  { name: "chapters", path: "chapters/hooks/useAdminChapters.ts", hook: "useAdminChapters", service: "@/features/admin/chapters/services/chapterService", serviceName: "chapterService", page: "pageIndex", change: "setPageIndex", items: "chapters" },
  { name: "writing topics", path: "writing-topics/hooks/useWritingTopic.ts", hook: "useWritingTopic", service: "@/features/admin/writing-topics/services/writingTopicService", serviceName: "writingTopicService", page: "currentPage", change: "handlePageChange", items: "topics" },
  { name: "student writings", path: "student-writings/hooks/useUserWriting.ts", hook: "useUserWriting", service: "@/features/admin/student-writings/services/userWritingService", serviceName: "default", page: "currentPage", change: "handlePageChange", items: "writings" },
  { name: "sentence exercises", path: "sentence-exercises/hooks/useSentenceExercise.ts", hook: "useSentenceExercise", service: "../services/sentenceExerciseService", serviceName: "sentenceExerciseService", page: "currentPage", change: "handlePageChange", items: "filteredExercises", local: true },
]) {
  test(`${feature.name} clamps shrinking totals, resets empty lists and preserves pages while loading`, () => {
    const harness = hookHarness();
    let count = 21, available = true, lastOffset;
    const hook = loadSource(`src/features/admin/${feature.path}`, {
      react: harness.react,
      [feature.service]: { [feature.serviceName]: {} },
      "@/features/admin/sentence-exercises/types/sentence-exercise": loadSource("src/features/admin/sentence-exercises/types/sentence-exercise.ts"),
      "@/lib/queryKeys": loadSource("src/lib/queryKeys.ts"),
      "@/hooks/useCurriculumSelection": { useCurriculumSelection: () => ({ levels: [], chapters: [], lessons: [], selectedLevelId: "level", selectedLessonId: "lesson" }) },
      "@/hooks/useServerQuery": {
        useServerMutation: () => ({ reset() {} }),
        useServerQuery: key => {
          const offset = key[2] && typeof key[2] === "object" ? key[2].skipCount : 0;
          if (key[1] !== "detail") lastOffset = offset;
          const items = Array.from({ length: count }, (_, i) => ({ id: String(i) }));
          return { data: available ? feature.local ? items : { items: items.slice(offset, offset + 10), totalCount: count } : undefined };
        },
      },
    })[feature.hook];
    harness.render(hook)[feature.change](3);
    assert.equal(harness.render(hook)[feature.page], 3);
    available = false;
    assert.equal(harness.render(hook)[feature.page], 3);
    available = true;
    for (const [newCount, expectedPage, expectedItems] of [[20, 2, 10], [7, 1, 7], [0, 1, 0]]) {
      count = newCount;
      const result = harness.render(hook);
      assert.equal(result[feature.page], expectedPage);
      assert.equal(result[feature.items].length, expectedItems);
      if (!feature.local) assert.equal(lastOffset, (expectedPage - 1) * 10);
      if (feature.name === "student writings") assert.equal(result.pagination.skipCount, (expectedPage - 1) * 10);
    }
  });
}

function chatHarness() {
  const harness = hookHarness({ effects: true });
  let token = "A", logouts = 0;
  const redirects = [];
  const { useChatStream } = loadSource("src/features/frontend/chat/hooks/useChatStream.ts", {
    react: harness.react,
    "next/navigation": { useRouter: () => ({ push: path => redirects.push(path) }) },
    "@/lib/apiClient": { getToken: () => token },
    "@/features/frontend/auth/contexts/AuthContext": { useAuthContext: () => ({ accessToken: token, logout: () => { logouts++; token = null; } }) },
  });
  return { ...harness, render: () => harness.render(useChatStream), setToken: value => { token = value; }, get logouts() { return logouts; }, redirects };
}

test("chat ignores an old token's 401 but logs out the current token on 401", async () => {
  const originalFetch = globalThis.fetch;
  let respond;
  globalThis.fetch = () => new Promise(resolve => { respond = resolve; });
  const chat = chatHarness();
  try {
    const oldRequest = chat.render().sendMessage("hello from A");
    chat.setToken("B");
    respond(new Response(null, { status: 401 }));
    await oldRequest;
    assert.equal(chat.logouts, 0);
    assert.deepEqual(chat.redirects, []);
    assert.equal(chat.render().error, null);
    const currentRequest = chat.render().sendMessage("hello from B");
    respond(new Response(null, { status: 401 }));
    await currentRequest;
    assert.equal(chat.logouts, 1);
    assert.deepEqual(chat.redirects, ["/"]);
  } finally { chat.unmount(); globalThis.fetch = originalFetch; }
});

test("a replacement chat stream aborts its predecessor and ignores its late completion", async () => {
  const originalFetch = globalThis.fetch;
  const requests = [];
  globalThis.fetch = (_url, options) => new Promise(resolve => requests.push({ ...options, resolve }));
  const chat = chatHarness();
  try {
    const first = chat.render().sendMessage("first");
    const second = chat.render().sendMessage("second");
    assert.equal(requests[0].signal.aborted, true);
    assert.equal(requests[1].signal.aborted, false);
    requests[0].resolve(new Response(null, { status: 401 }));
    await first;
    assert.equal(chat.logouts, 0);
    assert.equal(chat.render().isStreaming, true);
    requests[1].resolve(new Response('data: {"type":"token","content":"reply"}\n\n'));
    await second;
    const result = chat.render();
    assert.equal(result.isStreaming, false);
    assert.equal(result.messages.at(-1).content, "reply");
    assert.equal(result.error, null);
  } finally { chat.unmount(); globalThis.fetch = originalFetch; }
});

test("unmount aborts chat while awaiting headers or reading the response body", async () => {
  const originalFetch = globalThis.fetch;
  try {
    for (const streamingBody of [false, true]) {
      let signal, finish;
      globalThis.fetch = (_url, options) => {
        signal = options.signal;
        if (!streamingBody) return new Promise(resolve => { finish = () => resolve(new Response(null, { status: 401 })); });
        return Promise.resolve(new Response(new ReadableStream({ start(controller) { finish = () => controller.close(); } })));
      };
      const chat = chatHarness();
      const request = chat.render().sendMessage("hello");
      await nextTick();
      chat.unmount();
      assert.equal(signal.aborted, true);
      finish();
      await request;
      assert.equal(chat.logouts, 0);
      assert.deepEqual(chat.redirects, []);
    }
  } finally { globalThis.fetch = originalFetch; }
});

for (const roleNames of [["updated-role"], []]) {
  test(`edit modal preserves list roles ${JSON.stringify(roleNames)} over disabled detail cache`, () => {
    const harness = hookHarness();
    const detailCalls = [];
    const { useUserManagement } = loadSource("src/features/admin/users/hooks/useUserManagement.ts", {
      react: harness.react,
      "@/lib/queryKeys": { queryKeys },
      "../services/userService": { default: {} },
      "@/hooks/useServerQuery": {
        useServerMutation: () => ({}),
        useServerQuery: (key, _fetch, enabled) => {
          if (key[0] !== "user-roles") return {};
          detailCalls.push({ key, enabled });
          return { data: ["old-role"] };
        },
      },
    });
    harness.render(useUserManagement).openEditModal({ id: "user", roleNames });
    const result = harness.render(useUserManagement);
    assert.deepEqual(result.editingUser.roleNames, roleNames);
    assert.deepEqual(detailCalls.at(-1), { key: ["user-roles", "user"], enabled: false });
  });
}

for (const roleNames of [["fresh-role"], [], undefined]) {
  test(`cached detail roles errors ${roleNames ? `do not block list roles ${JSON.stringify(roleNames)}` : "still block when roles are missing"}`, async () => {
    const qc = client();
    const failure = new Error("Old roles request failed");
    const key = queryKeys.scoped("A", ["user-roles", "user"]);
    try {
      await assert.rejects(qc.fetchQuery({ queryKey: key, queryFn: async () => { throw failure; } }), /Old roles/);
      const failed = new QueryObserver(qc, { queryKey: key, enabled: false }).getCurrentResult();
      assert.equal(failed.isError, true);
      const harness = hookHarness();
      let detailEnabled;
      const { useUserManagement } = loadSource("src/features/admin/users/hooks/useUserManagement.ts", {
        react: harness.react,
        "@/lib/queryKeys": { queryKeys },
        "../services/userService": { default: {} },
        "@/hooks/useServerQuery": {
          useServerMutation: () => ({}),
          useServerQuery: (key, _fetch, enabled) => {
            if (key[0] !== "user-roles") return {};
            detailEnabled = enabled;
            return failed;
          },
        },
      });
      harness.render(useUserManagement).openEditModal({ id: "user", roleNames });
      const result = harness.render(useUserManagement);
      const hasRoles = Array.isArray(roleNames);
      assert.equal(detailEnabled, !hasRoles);
      assert.deepEqual(result.editingUser.roleNames, roleNames);
      assert.equal(result.userRolesError, hasRoles ? null : failure);
      assert.equal(result.error, hasRoles ? null : failure.message);
      const { UserModal } = loadSource("src/features/admin/users/components/UserModal.tsx");
      const { createElement } = load("react");
      const { renderToStaticMarkup } = load("react-dom/server");
      const props = { isOpen: true, editingUser: result.editingUser, roles: [],
        isLoading: result.isLoadingRoles, error: result.error, roleError: result.userRolesError, onRetryRoles() {} };
      const html = renderToStaticMarkup(createElement(UserModal, props));
      assert.equal(html.includes("<form"), hasRoles);
      if (hasRoles) {
        assert.doesNotMatch(html, /Old roles request failed/);
        // The modal also remains usable if a caller still passes the cached
        // detail error or loading flag alongside the authoritative list roles.
        const staleProps = renderToStaticMarkup(createElement(UserModal, { ...props, roleError: failure }));
        assert.match(staleProps, /<form/);
        assert.match(renderToStaticMarkup(createElement(UserModal, { ...props, isLoading: true })), /<form/);
      } else {
        assert.match(html, /Old roles request failed/);
        assert.ok(findElement(UserModal(props), node => node.type === "button" && node.props.onClick === props.onRetryRoles));
      }
    } finally { qc.clear(); }
  });
}

test("edit modal still loads detail roles when the list item omits them", () => {
  const harness = hookHarness();
  let detailEnabled;
  const { useUserManagement } = loadSource("src/features/admin/users/hooks/useUserManagement.ts", {
    react: harness.react,
    "@/lib/queryKeys": { queryKeys },
    "../services/userService": { default: {} },
    "@/hooks/useServerQuery": {
      useServerMutation: () => ({}),
      useServerQuery: (key, _fetch, enabled) => {
        if (key[0] !== "user-roles") return {};
        detailEnabled = enabled;
        return { data: key[1] === "user" ? ["detail-role"] : undefined };
      },
    },
  });
  harness.render(useUserManagement).openEditModal({ id: "user" });
  assert.deepEqual(harness.render(useUserManagement).editingUser.roleNames, ["detail-role"]);
  assert.equal(detailEnabled, true);
});

for (const hasCachedProgress of [true, false]) {
  test(`lesson progress failure ${hasCachedProgress ? "keeps cached lesson usable" : "is fatal without cached data"}`, async () => {
    const qc = client();
    const key = queryKeys.parts("lesson");
    const progress = { lessonId: "lesson", isVocabularyCompleted: true, isGrammarCompleted: false, isComprehensiveCompleted: false };
    if (hasCachedProgress) qc.setQueryData(key, progress);
    const observer = new QueryObserver(qc, { queryKey: key, queryFn: async () => { throw new Error("offline"); } });
    const unsubscribe = observer.subscribe(() => {});
    try {
      await observer.refetch();
      const failed = observer.getCurrentResult();
      assert.equal(failed.isError, true);
      assert.deepEqual(failed.data, hasCachedProgress ? progress : undefined);
      const harness = hookHarness();
      const lesson = { id: "lesson", title: "Valid lesson" };
      const { useLessonFlow } = loadSource("src/features/frontend/lesson/hooks/useLessonFlow.ts", {
        react: harness.react,
        "@tanstack/react-query": { useQueryClient: () => qc, useIsMutating: () => 0 },
        "@/features/frontend/auth/contexts/AuthContext": { useAuthContext: () => ({ sessionId: "A" }) },
        "@/hooks/useServerQuery": {
          useServerQuery: () => failed,
          useAttemptQuery: () => ({ data: { lesson, vocabularies: [], sentences: [] }, isLoading: false, isError: false }),
          useServerMutation: () => ({}),
          useInvalidateResources: () => () => {},
        },
        "@/lib/queryKeys": { queryKeys },
        "@/lib/lessonCompletion": { persistLessonCompletion },
        "../../review/services/reviewService": { reviewService: {} },
        "../services/checkSentenceAnswer": {},
        "../services/lessonService": { lessonService: {} },
        "../types/lesson": loadSource("src/features/frontend/lesson/types/lesson.ts"),
      });
      const result = harness.render(() => useLessonFlow("lesson"));
      assert.equal(result.lesson, lesson);
      assert.equal(result.loading, false);
      if (hasCachedProgress) assert.equal(result.loadError, null);
      else assert.ok(result.loadError);
    } finally {
      unsubscribe(); qc.clear();
    }
  });
}

test("keys distinguish sessions, response limits, parent IDs and pagination", () => {
  assert.notDeepEqual(queryKeys.scoped("A", queryKeys.progress), queryKeys.scoped("B", queryKeys.progress));
  assert.notDeepEqual(queryKeys.levels(100), queryKeys.levels(1000));
  assert.notDeepEqual(queryKeys.chapters("A"), queryKeys.chapters("B"));
  assert.notDeepEqual(queryKeys.chaptersPage("A", 0, 10), queryKeys.chaptersPage("A", 10, 10));
});

test("concurrent consumers deduplicate a request and reuse fresh cache", async () => {
  const qc = client();
  let calls = 0;
  const options = { queryKey: queryKeys.scoped("A", queryKeys.profile), queryFn: async () => { calls++; return { userName: "a" }; } };
  const [one, two] = await Promise.all([qc.fetchQuery(options), qc.fetchQuery(options)]);
  assert.deepEqual(one, two);
  await qc.fetchQuery(options);
  assert.equal(calls, 1);
  qc.clear();
});

test("invalidation targets the resource and session while preserving active attempts", async () => {
  const qc = client();
  const a = queryKeys.scoped("A", ["vocabulary", "list"]);
  const b = queryKeys.scoped("B", ["vocabulary", "list"]);
  const other = queryKeys.scoped("A", queryKeys.progress);
  const attempt = queryKeys.scoped("A", ["vocabulary", "review", { attempt: 1 }]);
  for (const key of [a, b, other]) qc.setQueryData(key, []);
  await qc.fetchQuery({ queryKey: attempt, queryFn: async () => ["fixed"], meta: { attempt: true } });
  await invalidateResources(qc, "A", ["vocabulary"]);
  assert.equal(qc.getQueryState(a).isInvalidated, true);
  for (const key of [b, other, attempt]) assert.equal(qc.getQueryState(key).isInvalidated, false);
  qc.clear();
});

test("session reset aborts pending requests and late results cannot repopulate cache", async () => {
  const qc = client();
  let signal;
  let finish;
  const key = queryKeys.scoped("A", queryKeys.progress);
  const pending = qc.fetchQuery({ queryKey: key, queryFn: context => {
    signal = context.signal;
    return new Promise(resolve => { finish = resolve; });
  } }).catch(() => undefined);
  clearSessionCache(qc);
  assert.equal(signal.aborted, true);
  finish(["old progress"]);
  await pending;
  assert.equal(qc.getQueryData(key), undefined);
  assert.equal(qc.getQueryData(queryKeys.scoped("B", queryKeys.progress)), undefined);
});

test("an active attempt survives focus, reconnect, invalidation and remount", async () => {
  const qc = client();
  qc.mount();
  let calls = 0;
  const options = { ...attemptQueryOptions, queryKey: queryKeys.scoped("A", ["quiz", "lesson", { attempt: 1 }]),
    queryFn: async () => [++calls] };
  const observer = new QueryObserver(qc, options);
  const unsubscribe = observer.subscribe(() => {});
  await qc.fetchQuery(options);
  focusManager.setFocused(false);
  focusManager.setFocused(true);
  onlineManager.setOnline(false);
  onlineManager.setOnline(true);
  await invalidateResources(qc, "A", ["quiz"]);
  await nextTick();
  unsubscribe();
  const remount = new QueryObserver(qc, options).subscribe(() => {});
  await nextTick();
  assert.equal(calls, 1);
  assert.deepEqual(qc.getQueryData(options.queryKey), [1]);
  await qc.fetchQuery({ ...options, queryKey: queryKeys.scoped("A", ["quiz", "lesson", { attempt: 2 }]) });
  assert.equal(calls, 2);
  remount(); qc.unmount(); qc.clear();
  focusManager.setFocused(undefined);
});

test("query retry permits one network/5xx retry and rejects 4xx and aborts", () => {
  for (const status of [400, 401, 403, 404, 409, 429]) assert.equal(shouldRetryQuery(0, Object.assign(new Error(), { status })), false);
  assert.equal(shouldRetryQuery(0, Object.assign(new Error(), { status: 503 })), true);
  assert.equal(shouldRetryQuery(1, Object.assign(new Error(), { status: 503 })), false);
  assert.equal(shouldRetryQuery(0, new Error("network")), true);
  assert.equal(shouldRetryQuery(0, Object.assign(new Error(), { name: "AbortError" })), false);
});

test("partial lesson completion retries only the failed step", async () => {
  const saved = { checked: false, marked: false, reviewInitialized: false };
  let preflight = 0, marks = 0, reviews = 0, invalidations = 0;
  const actions = {
    wasCompleted: async () => { preflight++; return false; },
    markCompleted: async () => { marks++; },
    initializeReview: async () => { if (++reviews === 1) throw new Error("review unavailable"); },
    invalidate: async () => { invalidations++; }, assertSession() {},
  };
  await assert.rejects(persistLessonCompletion(saved, actions), /review unavailable/);
  assert.equal(saved.marked, true);
  assert.equal(saved.reviewInitialized, false);
  await persistLessonCompletion(saved, actions);
  assert.deepEqual({ preflight, marks, reviews, invalidations }, { preflight: 1, marks: 1, reviews: 2, invalidations: 2 });
});

test("existing completed lessons do not initialize review again", async () => {
  let initialized = false;
  await persistLessonCompletion({ checked: false, marked: false, reviewInitialized: false }, {
    wasCompleted: async () => true, markCompleted: async () => {},
    initializeReview: async () => { initialized = true; }, invalidate: async () => {}, assertSession() {},
  });
  assert.equal(initialized, false);
});

test("a successful review write is not repeated when marking completion fails", async () => {
  const saved = { checked: false, marked: false, reviewInitialized: false };
  let marks = 0, reviews = 0;
  const actions = {
    wasCompleted: async () => false,
    markCompleted: async () => { if (++marks === 1) throw new Error("mark failed"); },
    initializeReview: async () => { reviews++; }, invalidate: async () => {}, assertSession() {},
  };
  await assert.rejects(persistLessonCompletion(saved, actions), /mark failed/);
  await persistLessonCompletion(saved, actions);
  assert.deepEqual({ marks, reviews }, { marks: 2, reviews: 1 });
});

test("failed preflight and changed sessions do not send completion writes", async () => {
  let writes = 0;
  const actions = { wasCompleted: async () => { throw new Error("offline"); },
    markCompleted: async () => { writes++; }, initializeReview: async () => { writes++; }, invalidate: async () => {}, assertSession() {}, };
  await assert.rejects(persistLessonCompletion({ checked: false, marked: false, reviewInitialized: false }, actions), /offline/);
  await assert.rejects(persistLessonCompletion({ checked: false, marked: false, reviewInitialized: false }, {
    ...actions, wasCompleted: async () => false,
    assertSession: (() => { let calls = 0; return () => { if (++calls === 2) throw new Error("changed"); }; })(),
  }), /changed/);
  assert.equal(writes, 0);
});

test("API cancellation and 401 handling preserve session isolation", async () => {
  const original = { fetch: globalThis.fetch, window: globalThis.window, storage: globalThis.localStorage };
  const values = new Map();
  const events = [];
  globalThis.localStorage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value), removeItem: key => values.delete(key) };
  globalThis.window = { dispatchEvent: event => { events.push(event.type); }, location: { href: "" } };
  try {
    api.setToken("A");
    const abort = Object.assign(new Error("aborted"), { name: "AbortError" });
    globalThis.fetch = async () => { throw abort; };
    await assert.rejects(api.apiClient("/slow"), error => error === abort);

    let finish;
    globalThis.fetch = () => new Promise(resolve => { finish = resolve; });
    const oldRequest = api.apiClient("/private");
    api.setToken("B");
    finish(new Response(null, { status: 401 }));
    await assert.rejects(oldRequest, error => error.status === 401);
    assert.equal(api.getToken(), "B");
    assert.equal(window.location.href, "");

    globalThis.fetch = async () => new Response(null, { status: 401 });
    await assert.rejects(api.apiClient("/private"), error => error.status === 401);
    assert.equal(api.getToken(), null);
    assert.equal(window.location.href, "/login");
    assert.ok(events.includes(api.AUTH_STATE_CHANGED_EVENT));
  } finally {
    globalThis.fetch = original.fetch;
    if (original.window === undefined) delete globalThis.window; else globalThis.window = original.window;
    if (original.storage === undefined) delete globalThis.localStorage; else globalThis.localStorage = original.storage;
  }
});

test("lesson completion reads lesson progress from my-progress, not the chapter percentage", async () => {
  const endpoints = [];
  const { lessonService } = loadSource("src/features/frontend/lesson/services/lessonService.ts", {
    "@/lib/apiClient": {
      apiClient: async endpoint => {
        endpoints.push(endpoint);
        if (endpoint === "/api/app/user-progress/my-progress") return [{ lessonId: "old", isCompleted: true }];
        if (endpoint === "/api/app/user-progress/progress-by-chapter/chapter") return 50;
        return undefined;
      },
    },
  });
  assert.equal(await lessonService.getProgressByChapter("chapter"), 50);
  endpoints.length = 0;
  let initialized = 0;
  await persistLessonCompletion({ checked: false, marked: false, reviewInitialized: false }, {
    wasCompleted: async () => (await lessonService.getMyProgress()).some(item => item.lessonId === "new" && item.isCompleted),
    markCompleted: () => lessonService.markLessonCompleted("new"),
    initializeReview: async () => { initialized++; }, invalidate: async () => {}, assertSession() {},
  });
  assert.deepEqual(endpoints, ["/api/app/user-progress/my-progress", "/api/app/user-progress/mark-lesson-completed/new"]);
  assert.equal(initialized, 1);
});

// Contract simulator for the backend's atomic schedule comparison. These tests
// exercise the real client service across lost replies and concurrent retries;
// they do not replace a PostgreSQL integration test of ExecuteUpdateAsync.
function reviewBackend({ stage = 1, loseFirstResponse = false } = {}) {
  const originalTime = "2026-11-01T00:00:00.123456Z";
  const nextTime = "2026-11-02T00:00:00.123456Z";
  const state = { stage, time: originalTime, completed: false, lookups: 0, writes: 0, posts: [] };
  const { reviewService } = loadSource("src/features/frontend/review/services/reviewService.ts", {
    "@/lib/apiClient": {
      apiClient: async (endpoint, options) => {
        if (endpoint.endsWith("/due-reviews")) {
          state.lookups++;
          return { count: 1, items: [{ lessonId: "lesson", nextReviewTime: state.time }] };
        }
        assert.equal(endpoint, "/api/app/user-lesson-review/complete-review");
        const input = JSON.parse(options.body);
        state.posts.push(input);
        if (input.expectedNextReviewTime === state.time && !state.completed) {
          state.writes++;
          if (input.isCorrect && state.stage === 5) state.completed = true;
          else {
            state.stage = input.isCorrect ? state.stage + 1 : 0;
            state.time = nextTime;
          }
        }
        if (loseFirstResponse && state.posts.length === 1) throw new Error("response lost after commit");
      },
    },
  });
  return { state, submit: reviewService.createCompletionAttempt(), originalTime };
}

for (const isCorrect of [true, false]) {
  test(`review retry retains the consumed schedule after a lost response (correct=${isCorrect})`, async () => {
    const { state, submit, originalTime } = reviewBackend({ loseFirstResponse: true });
    const input = { lessonId: "lesson", isCorrect };
    await assert.rejects(submit(input), /response lost/);
    // Even if the next scheduled occurrence is now due, an old retry must not
    // look up a new token and consume that occurrence with the previous answer.
    await submit(input);
    assert.equal(state.lookups, 1);
    assert.equal(state.writes, 1);
    assert.equal(state.stage, isCorrect ? 2 : 0);
    assert.deepEqual(state.posts.map(post => post.expectedNextReviewTime), [originalTime, originalTime]);
  });
}

test("concurrent review submissions share the same schedule token", async () => {
  const { state, submit } = reviewBackend();
  await Promise.all([submit({ lessonId: "lesson", isCorrect: true }), submit({ lessonId: "lesson", isCorrect: true })]);
  assert.equal(state.lookups, 1);
  assert.equal(state.writes, 1);
  assert.equal(state.stage, 2);
});

test("a lost final-stage review response can be retried without another write", async () => {
  const { state, submit } = reviewBackend({ stage: 5, loseFirstResponse: true });
  const input = { lessonId: "lesson", isCorrect: true };
  await assert.rejects(submit(input), /response lost/);
  await submit(input);
  assert.equal(state.stage, 5);
  assert.equal(state.completed, true);
  assert.equal(state.writes, 1);
});

test("failed schedule lookup can be retried without sending an unsafe POST", async () => {
  let lookups = 0, posts = 0;
  const { reviewService } = loadSource("src/features/frontend/review/services/reviewService.ts", {
    "@/lib/apiClient": { apiClient: async (endpoint, options) => {
      if (endpoint.endsWith("/due-reviews")) {
        if (++lookups === 1) throw new Error("offline before POST");
        return { items: [{ lessonId: "lesson", nextReviewTime: "2026-11-01T00:00:00Z" }] };
      }
      assert.ok(JSON.parse(options.body).expectedNextReviewTime);
      posts++;
    } },
  });
  const submit = reviewService.createCompletionAttempt();
  const input = { lessonId: "lesson", isCorrect: true };
  await assert.rejects(submit(input), /offline/);
  assert.equal(posts, 0);
  await submit(input);
  assert.equal(lookups, 2);
  assert.equal(posts, 1);
});

test("review preparation does not POST after the authenticated session changes", async () => {
  const { state, submit } = reviewBackend();
  await assert.rejects(submit({ lessonId: "lesson", isCorrect: true }, () => { throw new Error("session changed"); }), /session changed/);
  assert.equal(state.posts.length, 0);
});
