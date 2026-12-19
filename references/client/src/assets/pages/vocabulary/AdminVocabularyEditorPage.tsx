import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRoute } from "wouter";
import { navigate } from "wouter/use-browser-location";
import {
  AlertTriangle,
  ArrowLeft,
  BookOpenText,
  CheckCircle2,
  Circle,
  Eye,
  Info,
  Languages,
  Link2,
  Loader2,
  PenLine,
  Plus,
  Save,
  Send,
  Sparkles,
  Undo2,
} from "lucide-react";
import { adminVocabApi, vocabAiApi } from "@/assets/lib/vocabulary/api";
import {
  IELTS_TOPICS,
  PARTS_OF_SPEECH,
  TYPE_LABEL,
  VOCAB_LEVELS,
  VOCAB_TYPES,
  emptyVocabularyInput,
  toInput,
  type AiVocabularyDraft,
  type VocabLevel,
  type VocabStatus,
  type VocabType,
  type VocabularyInput,
} from "@/assets/lib/vocabulary/types";
import { FilterSelect } from "@/assets/components/FilterSelect";
import ConfirmDialog from "@/assets/components/ConfirmDialog";
import { useToast } from "@/assets/hooks/use-toast";
import { DemoDataBanner, ErrorState } from "@/assets/components/vocabulary/shared";
import { AiProgress, ExampleEditor, Field, TagInput, type EditorExample, type FieldOrigin } from "@/assets/components/vocabulary/admin/EditorParts";
import { VocabularyPreviewDialog } from "@/assets/components/vocabulary/admin/VocabularyPreview";
import "../../css/AdminVocabulary.css";

type FormFields = Omit<VocabularyInput, "examples">;
type FieldKey = Exclude<keyof FormFields, "creation_mode" | "status">;
type Mode = "manual" | "ai";
type ExampleBusy = "regenerate" | "improve" | "translate";

const LIST_KEY = "admin-vocabularies";
let keySeq = 0;
const newKey = () => `k${Date.now().toString(36)}${(keySeq++).toString(36)}`;

const blankExample = (): EditorExample => ({ _key: newKey(), sentence: "", translation_vi: "", highlight: "", source: "manual" });

const AI_FIELDS: FieldKey[] = [
  "term", "type", "ipa", "part_of_speech", "definition_en", "meaning_vi", "level", "topic",
  "synonyms", "antonyms", "collocations", "related_phrases", "usage_note",
];

const splitInput = (input: VocabularyInput): { fields: FormFields; examples: EditorExample[] } => {
  const { examples, ...fields } = input;
  return { fields, examples: examples.map((e) => ({ ...e, highlight: e.highlight ?? "", _key: newKey() })) };
};

export default function AdminVocabularyEditorPage() {
  const [isEdit, params] = useRoute("/admin/vocabulary/:id/edit");
  const editId = isEdit ? Number(params?.id) : null;
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const initialMode: Mode = new URLSearchParams(window.location.search).get("mode") === "ai" ? "ai" : "manual";
  const [mode, setMode] = useState<Mode>(editId ? "manual" : initialMode);

  const initial = useMemo(() => splitInput(emptyVocabularyInput()), []);
  const [fields, setFields] = useState<FormFields>(initial.fields);
  const [examples, setExamples] = useState<EditorExample[]>(initial.examples);
  const [origin, setOrigin] = useState<Partial<Record<FieldKey, FieldOrigin>>>({});
  const [aiIsMock, setAiIsMock] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [errors, setErrors] = useState<{ term?: string; examples?: string; meaning?: string; aiTerm?: string }>({});

  // AI generator
  const [aiForm, setAiForm] = useState({ term: "", examples_count: 3, level: "" as VocabLevel | "", topic: "", instructions: "" });
  const [aiStep, setAiStep] = useState<number | null>(null);
  const [aiNotice, setAiNotice] = useState<string | null>(null);
  const [generated, setGenerated] = useState(false);
  const [confirmRegenerate, setConfirmRegenerate] = useState(false);

  // example-level AI
  const [busy, setBusy] = useState<Record<string, ExampleBusy>>({});
  const [moreCount, setMoreCount] = useState(2);
  const [moreBusy, setMoreBusy] = useState(false);
  const [translateAllBusy, setTranslateAllBusy] = useState(false);

  const [saving, setSaving] = useState<VocabStatus | null>(null);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const loadedRef = useRef(false);

  /* ---------- load for edit ---------- */
  const { data: existing, isLoading, isError, error, refetch } = useQuery({
    queryKey: [LIST_KEY, "detail", editId],
    queryFn: () => adminVocabApi.get(editId as number),
    enabled: editId !== null,
    staleTime: 0,
  });

  useEffect(() => {
    if (!existing || loadedRef.current) return;
    loadedRef.current = true;
    const s = splitInput(toInput(existing));
    setFields(s.fields);
    setExamples(s.examples.length ? s.examples : [blankExample()]);
    setGenerated(true);
  }, [existing]);

  /* ---------- leave guard ---------- */
  useEffect(() => {
    if (!dirty) return;
    const handler = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [dirty]);

  /* ---------- helpers ---------- */
  const setField = <K extends FieldKey>(key: K, value: FormFields[K]) => {
    setFields((f) => ({ ...f, [key]: value }));
    setOrigin((o) => (o[key] === "ai" ? { ...o, [key]: "edited" } : o));
    setDirty(true);
    if (key === "term") setErrors((e) => ({ ...e, term: undefined }));
    if (key === "meaning_vi" || key === "definition_en") setErrors((e) => ({ ...e, meaning: undefined }));
  };

  const updateExample = (key: string, patch: Partial<EditorExample>) => {
    setExamples((list) => list.map((e) => (e._key === key ? { ...e, ...patch } : e)));
    setDirty(true);
    setErrors((e) => ({ ...e, examples: undefined }));
  };

  const removeExample = (key: string) => {
    setExamples((list) => {
      const next = list.filter((e) => e._key !== key);
      return next.length ? next : [blankExample()];
    });
    setDirty(true);
  };

  const moveExample = (key: string, dir: -1 | 1) => {
    setExamples((list) => {
      const i = list.findIndex((e) => e._key === key);
      const j = i + dir;
      if (i < 0 || j < 0 || j >= list.length) return list;
      const next = [...list];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });
    setDirty(true);
  };

  const demoToast = (notice?: string) =>
    toast({ title: "Demo AI content", description: notice ?? "The AI service is unavailable; placeholder content was used." });

  /* ---------- generate whole entry ---------- */
  const applyDraft = (draft: AiVocabularyDraft, isMock: boolean) => {
    setFields((f) => ({
      ...f,
      term: draft.term || aiForm.term.trim(),
      type: (VOCAB_TYPES as readonly string[]).includes(draft.type) ? draft.type : "word",
      ipa: draft.ipa ?? "",
      part_of_speech: draft.part_of_speech ?? "",
      definition_en: draft.definition_en ?? "",
      meaning_vi: draft.meaning_vi ?? "",
      level: (VOCAB_LEVELS as readonly string[]).includes(draft.level ?? "") ? (draft.level as VocabLevel) : aiForm.level,
      topic: draft.topic || aiForm.topic,
      synonyms: draft.synonyms ?? [],
      antonyms: draft.antonyms ?? [],
      collocations: draft.collocations ?? [],
      related_phrases: draft.related_phrases ?? [],
      usage_note: draft.usage_note ?? "",
      creation_mode: "ai",
    }));
    const nextOrigin: Partial<Record<FieldKey, FieldOrigin>> = {};
    AI_FIELDS.forEach((k) => { nextOrigin[k] = "ai"; });
    setOrigin(nextOrigin);
    setExamples(
      draft.examples.length
        ? draft.examples.map((e) => ({ _key: newKey(), sentence: e.sentence, translation_vi: e.translation_vi ?? "", highlight: e.highlight ?? "", source: "ai", _mock: isMock }))
        : [blankExample()]
    );
    setAiIsMock(isMock);
  };

  const runGenerate = async () => {
    if (!aiForm.term.trim()) {
      setErrors((e) => ({ ...e, aiTerm: "Enter a word or phrase first." }));
      return;
    }
    setConfirmRegenerate(false);
    setAiNotice(null);
    setAiStep(0);
    const timer = window.setInterval(() => setAiStep((s) => (s === null ? s : Math.min(3, s + 1))), 900);
    try {
      const res = await vocabAiApi.generate({
        term: aiForm.term.trim(),
        examples_count: aiForm.examples_count,
        level: aiForm.level,
        topic: aiForm.topic,
        instructions: aiForm.instructions,
      });
      applyDraft(res.data, res.isMock);
      setAiNotice(res.isMock ? res.notice ?? "Demo content" : null);
      setGenerated(true);
      setDirty(true);
      setAiStep(4);
      if (res.isMock) demoToast(res.notice);
      else toast({ title: "Content generated", description: "Review every field below before saving." });
      window.setTimeout(() => document.getElementById("av-editor-start")?.scrollIntoView({ behavior: "smooth", block: "start" }), 150);
    } catch (e) {
      toast({ title: "Generation failed", description: (e as Error).message, variant: "destructive" });
    } finally {
      window.clearInterval(timer);
      window.setTimeout(() => setAiStep(null), 600);
    }
  };

  const requestGenerate = () => (generated && dirty ? setConfirmRegenerate(true) : runGenerate());

  /* ---------- per-example AI ---------- */
  const term = fields.term.trim();
  const aiContext = { term, level: fields.level, topic: fields.topic };

  const exampleAi = async (ex: EditorExample, action: ExampleBusy) => {
    if (!term) {
      setErrors((e) => ({ ...e, term: "Enter the word or phrase first." }));
      return;
    }
    setBusy((b) => ({ ...b, [ex._key]: action }));
    try {
      if (action === "translate") {
        const res = await vocabAiApi.translate(term, [ex.sentence]);
        updateExample(ex._key, { translation_vi: res.data[0] ?? ex.translation_vi });
        if (res.isMock) demoToast(res.notice);
      } else {
        const others = examples.filter((e) => e._key !== ex._key).map((e) => e.sentence).filter(Boolean);
        const res = await vocabAiApi.examples({ ...aiContext, mode: action, sentence: ex.sentence, existing_sentences: others });
        const next = res.data[0];
        if (next) {
          // Only this example changes; its id is kept so the server updates it in place.
          updateExample(ex._key, { sentence: next.sentence, translation_vi: next.translation_vi ?? "", highlight: next.highlight ?? "", source: "ai", _mock: res.isMock, _edited: false });
        }
        if (res.isMock) demoToast(res.notice);
      }
    } catch (e) {
      toast({ title: "AI action failed", description: (e as Error).message, variant: "destructive" });
    } finally {
      setBusy((b) => {
        const next = { ...b };
        delete next[ex._key];
        return next;
      });
    }
  };

  const generateMore = async () => {
    if (!term) {
      setErrors((e) => ({ ...e, term: "Enter the word or phrase first." }));
      return;
    }
    setMoreBusy(true);
    try {
      const res = await vocabAiApi.examples({ ...aiContext, mode: "more", count: moreCount, existing_sentences: examples.map((e) => e.sentence).filter(Boolean) });
      setExamples((list) => {
        const kept = list.filter((e) => e.sentence.trim() || e.translation_vi.trim());
        return [...kept, ...res.data.map((e) => ({ _key: newKey(), sentence: e.sentence, translation_vi: e.translation_vi ?? "", highlight: e.highlight ?? "", source: "ai" as const, _mock: res.isMock }))];
      });
      setDirty(true);
      if (res.isMock) demoToast(res.notice);
    } catch (e) {
      toast({ title: "Could not generate examples", description: (e as Error).message, variant: "destructive" });
    } finally {
      setMoreBusy(false);
    }
  };

  const translateAll = async () => {
    const targets = examples.filter((e) => e.sentence.trim());
    if (!term || !targets.length) return;
    setTranslateAllBusy(true);
    try {
      const res = await vocabAiApi.translate(term, targets.map((e) => e.sentence));
      const byKey = new Map(targets.map((e, i) => [e._key, res.data[i]]));
      setExamples((list) => list.map((e) => (byKey.get(e._key) ? { ...e, translation_vi: byKey.get(e._key) as string } : e)));
      setDirty(true);
      if (res.isMock) demoToast(res.notice);
      else toast({ title: "Translations updated", description: `${targets.length} sentence(s) translated.` });
    } catch (e) {
      toast({ title: "Translation failed", description: (e as Error).message, variant: "destructive" });
    } finally {
      setTranslateAllBusy(false);
    }
  };

  /* ---------- validation & save ---------- */
  const filledExamples = examples.filter((e) => e.sentence.trim());
  const checklist = [
    { ok: !!term, label: "Word or phrase" },
    { ok: !!(fields.meaning_vi.trim() || fields.definition_en.trim()), label: "Definition or Vietnamese meaning" },
    { ok: filledExamples.length > 0, label: "At least one example sentence" },
    { ok: filledExamples.length > 0 && filledExamples.every((e) => e.translation_vi.trim()), label: "Translations for every example" },
    { ok: !!fields.level, label: "English level", optional: true },
  ];

  const validate = (status: VocabStatus) => {
    const next: typeof errors = {};
    if (!term) next.term = "Word or phrase is required.";
    if (status === "published") {
      if (!fields.meaning_vi.trim() && !fields.definition_en.trim()) next.meaning = "Add a definition or a Vietnamese meaning before publishing.";
      if (!filledExamples.length) next.examples = "Add at least one example sentence before publishing.";
    }
    setErrors(next);
    if (Object.keys(next).length) {
      document.querySelector(".av-input.is-invalid, .av-textarea.is-invalid, .av-error-text")?.scrollIntoView({ behavior: "smooth", block: "center" });
      return false;
    }
    return true;
  };

  const save = async (status: VocabStatus) => {
    if (!validate(status)) return;
    const input: VocabularyInput = {
      ...fields,
      term,
      status,
      examples: filledExamples.map((e, i) => ({
        id: e.id,
        sentence: e.sentence.trim(),
        translation_vi: e.translation_vi.trim(),
        highlight: e.highlight?.trim() || null,
        source: e.source,
        position: i,
      })),
    };
    setSaving(status);
    try {
      const saved = editId ? await adminVocabApi.update(editId, input) : await adminVocabApi.create(input);
      setDirty(false);
      queryClient.invalidateQueries({ queryKey: [LIST_KEY] });
      toast({
        title: status === "published" ? (fields.status === "published" && editId ? "Changes published" : "Published") : "Saved as draft",
        description: `"${saved.term}" ${status === "published" ? "is visible to students." : "is saved and hidden from students."}`,
      });
      navigate("/admin/vocabulary");
    } catch (e) {
      toast({ title: "Save failed", description: (e as Error).message, variant: "destructive" });
    } finally {
      setSaving(null);
    }
  };

  const cancel = () => (dirty ? setConfirmLeave(true) : navigate("/admin/vocabulary"));

  /* ---------- render ---------- */
  if (editId !== null && isLoading) {
    return (
      <div className="av-page vc-scope">
        <div className="av-panel av-section" style={{ display: "grid", gap: 12 }}>
          {Array.from({ length: 6 }).map((_, i) => <div key={i} className="av-skel" style={{ width: `${85 - i * 8}%`, height: 16 }} />)}
        </div>
      </div>
    );
  }

  if (editId !== null && (isError || (!isLoading && !existing))) {
    return (
      <div className="av-page vc-scope">
        <ErrorState message={(error as Error)?.message || "This vocabulary could not be found."} onRetry={() => refetch()} />
        <button type="button" className="av-btn" onClick={() => navigate("/admin/vocabulary")} style={{ justifySelf: "start" }}>
          <ArrowLeft size={15} /> Back to list
        </button>
      </div>
    );
  }

  const showEditor = mode === "manual" || generated;
  const isPublished = !!editId && fields.status === "published";
  const anyBusy = saving !== null || aiStep !== null;

  const actions = (compact = false) => (
    <>
      {!compact && (
        <button type="button" className="av-btn" onClick={() => setPreviewOpen(true)} disabled={!term}>
          <Eye size={15} /> Preview as student
        </button>
      )}
      <button type="button" className="av-btn" onClick={() => save("draft")} disabled={anyBusy}>
        {saving === "draft" ? <Loader2 size={15} className="animate-spin" /> : isPublished ? <Undo2 size={15} /> : <Save size={15} />}
        {isPublished ? (compact ? "Unpublish" : "Unpublish & save") : compact ? "Draft" : "Save as draft"}
      </button>
      <button type="button" className="av-btn av-btn--primary" onClick={() => save("published")} disabled={anyBusy}>
        {saving === "published" ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />}
        {isPublished ? (compact ? "Update" : "Update published") : "Publish"}
      </button>
    </>
  );

  return (
    <div className="av-page vc-scope">
      <DemoDataBanner />

      <header className="av-hero">
        <div>
          <button type="button" className="av-btn av-btn--ghost av-btn--sm" onClick={cancel} style={{ marginLeft: -8, marginBottom: 4 }}>
            <ArrowLeft size={15} /> Vocabulary bank
          </button>
          <p className="av-hero__eyebrow">{editId ? "Edit vocabulary" : "New vocabulary"}</p>
          <h1 className="av-hero__title">{editId ? fields.term || "Edit vocabulary" : mode === "ai" ? "Create with AI" : "Add vocabulary"}</h1>
          <p className="av-hero__sub">
            {editId
              ? `Status: ${fields.status === "published" ? "Published — visible to students" : "Draft — hidden from students"} · Created ${fields.creation_mode === "ai" ? "with AI" : "manually"}`
              : "Fill in the word and its examples. AI-generated content is marked and stays fully editable before you save."}
          </p>
        </div>
        {!editId && (
          <div className="av-modes" role="tablist" aria-label="Creation mode">
            <button type="button" role="tab" aria-selected={mode === "manual"} className="av-mode-tab" onClick={() => setMode("manual")}>
              <PenLine size={15} /> Manual
            </button>
            <button type="button" role="tab" aria-selected={mode === "ai"} className="av-mode-tab av-mode-tab--ai" onClick={() => setMode("ai")}>
              <Sparkles size={15} /> AI-assisted
            </button>
          </div>
        )}
      </header>

      {/* ---------- AI generator ---------- */}
      {mode === "ai" && !editId && (
        <section className="av-panel av-ai-card av-section">
          <div className="av-section__head">
            <div>
              <h2 className="av-section__title"><Sparkles size={18} /> Generate with AI</h2>
              <p className="av-section__sub">Enter a word or phrase. AI drafts the definition, meaning, IPA, examples, translations and related words.</p>
            </div>
          </div>
          <div className="av-grid av-grid--3">
            <Field label="Word / Phrase *" htmlFor="ai-term" error={errors.aiTerm} className="av-span-all">
              <input
                id="ai-term"
                className={`av-input ${errors.aiTerm ? "is-invalid" : ""}`}
                value={aiForm.term}
                onChange={(e) => { setAiForm((f) => ({ ...f, term: e.target.value })); setErrors((er) => ({ ...er, aiTerm: undefined })); }}
                onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); requestGenerate(); } }}
                placeholder="e.g. mitigate, a blessing in disguise"
                disabled={aiStep !== null}
              />
            </Field>
            <Field label="Number of examples" htmlFor="ai-count">
              <input
                id="ai-count"
                type="number"
                min={1}
                max={10}
                className="av-input"
                value={aiForm.examples_count}
                onChange={(e) => setAiForm((f) => ({ ...f, examples_count: Math.min(10, Math.max(1, Number(e.target.value) || 1)) }))}
                disabled={aiStep !== null}
              />
            </Field>
            <Field label="Target English level">
              <FilterSelect
                ariaLabel="Target English level"
                value={aiForm.level}
                onChange={(v) => setAiForm((f) => ({ ...f, level: v as VocabLevel | "" }))}
                options={[{ value: "", label: "Let AI decide" }, ...VOCAB_LEVELS.map((l) => ({ value: l, label: l }))]}
              />
            </Field>
            <Field label="IELTS topic (optional)">
              <FilterSelect
                ariaLabel="IELTS topic"
                value={aiForm.topic}
                onChange={(v) => setAiForm((f) => ({ ...f, topic: v }))}
                options={[{ value: "", label: "Any topic" }, ...IELTS_TOPICS.map((t) => ({ value: t, label: t }))]}
              />
            </Field>
            <Field label="Additional instructions (optional)" htmlFor="ai-ins" className="av-span-all">
              <textarea
                id="ai-ins"
                className="av-textarea"
                rows={2}
                value={aiForm.instructions}
                onChange={(e) => setAiForm((f) => ({ ...f, instructions: e.target.value.slice(0, 1000) }))}
                placeholder="e.g. Focus on Writing Task 2, use formal register, avoid idioms in examples."
                disabled={aiStep !== null}
              />
            </Field>
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10, marginTop: 14 }}>
            <button type="button" className="av-btn av-btn--ai" onClick={requestGenerate} disabled={aiStep !== null}>
              {aiStep !== null ? <Loader2 size={16} className="animate-spin" /> : <Sparkles size={16} />}
              {aiStep !== null ? "Generating…" : generated ? "Generate again" : "Generate with AI"}
            </button>
            {generated && aiStep === null && <span className="av-field__hint">Generating again replaces all fields and examples below.</span>}
          </div>
          {aiStep !== null && <AiProgress step={aiStep} />}
        </section>
      )}

      {showEditor && (
        <div className="av-editor" id="av-editor-start">
          <div className="av-editor__main">
            {aiNotice && (
              <div className="av-notice av-notice--demo" role="status">
                <AlertTriangle size={16} />
                <span><b>Demo content.</b> {aiNotice}</span>
              </div>
            )}
            {!aiNotice && generated && fields.creation_mode === "ai" && !editId && (
              <div className="av-notice av-notice--ai" role="status">
                <Sparkles size={16} />
                <span>Fields marked <b>AI</b> were generated. Check them carefully — everything stays editable until you save.</span>
              </div>
            )}

            {/* ---------- Word information ---------- */}
            <section className="av-panel av-section">
              <div className="av-section__head">
                <div>
                  <h2 className="av-section__title"><BookOpenText size={18} /> Word information</h2>
                  <p className="av-section__sub">What students see at the top of the vocabulary page.</p>
                </div>
              </div>
              <div className="av-grid">
                <Field label="Word / Phrase *" htmlFor="f-term" origin={origin.term} mock={aiIsMock} error={errors.term} className="av-span-all">
                  <input id="f-term" className={`av-input ${errors.term ? "is-invalid" : ""}`} value={fields.term} onChange={(e) => setField("term", e.target.value)} placeholder="e.g. sustainable" />
                </Field>
                <Field label="Vocabulary type" origin={origin.type} mock={aiIsMock}>
                  <FilterSelect ariaLabel="Vocabulary type" value={fields.type} onChange={(v) => setField("type", v as VocabType)} options={VOCAB_TYPES.map((t) => ({ value: t, label: TYPE_LABEL[t] }))} />
                </Field>
                <Field label="Part of speech" origin={origin.part_of_speech} mock={aiIsMock}>
                  <FilterSelect
                    ariaLabel="Part of speech"
                    value={fields.part_of_speech}
                    onChange={(v) => setField("part_of_speech", v)}
                    options={[
                      { value: "", label: "Not set" },
                      ...Array.from(new Set([...PARTS_OF_SPEECH, ...(fields.part_of_speech ? [fields.part_of_speech] : [])])).map((p) => ({ value: p, label: p })),
                    ]}
                  />
                </Field>
                <Field label="IPA pronunciation" htmlFor="f-ipa" origin={origin.ipa} mock={aiIsMock} hint="e.g. /səˈsteɪnəbl/">
                  <input id="f-ipa" className="av-input" value={fields.ipa} onChange={(e) => setField("ipa", e.target.value)} placeholder="/…/" />
                </Field>
                <Field label="English level" origin={origin.level} mock={aiIsMock}>
                  <FilterSelect ariaLabel="English level" value={fields.level} onChange={(v) => setField("level", v as VocabLevel | "")} options={[{ value: "", label: "Not set" }, ...VOCAB_LEVELS.map((l) => ({ value: l, label: l }))]} />
                </Field>
                <Field label="IELTS topic" origin={origin.topic} mock={aiIsMock} className="av-span-all">
                  <FilterSelect
                    ariaLabel="IELTS topic"
                    value={fields.topic}
                    onChange={(v) => setField("topic", v)}
                    options={[
                      { value: "", label: "No topic" },
                      ...Array.from(new Set([...IELTS_TOPICS, ...(fields.topic ? [fields.topic] : [])])).map((t) => ({ value: t, label: t })),
                    ]}
                  />
                </Field>
              </div>
            </section>

            {/* ---------- Meaning ---------- */}
            <section className="av-panel av-section">
              <div className="av-section__head">
                <h2 className="av-section__title"><Languages size={18} /> Meaning</h2>
              </div>
              <div className="av-grid">
                <Field label="English definition" htmlFor="f-def" origin={origin.definition_en} mock={aiIsMock} error={errors.meaning}>
                  <textarea id="f-def" className={`av-textarea ${errors.meaning ? "is-invalid" : ""}`} value={fields.definition_en} onChange={(e) => setField("definition_en", e.target.value)} placeholder="Explain the meaning in simple English…" />
                </Field>
                <Field label="Vietnamese meaning" htmlFor="f-vi" origin={origin.meaning_vi} mock={aiIsMock}>
                  <textarea id="f-vi" className={`av-textarea ${errors.meaning ? "is-invalid" : ""}`} value={fields.meaning_vi} onChange={(e) => setField("meaning_vi", e.target.value)} placeholder="Nghĩa tiếng Việt…" />
                </Field>
                <Field label="IELTS usage note" htmlFor="f-note" origin={origin.usage_note} mock={aiIsMock} hint="Optional tip shown to students, e.g. register or typical Writing/Speaking usage." className="av-span-all">
                  <textarea id="f-note" className="av-textarea" rows={2} value={fields.usage_note} onChange={(e) => setField("usage_note", e.target.value)} placeholder="e.g. Formal — useful in Writing Task 2 when discussing solutions." />
                </Field>
              </div>
            </section>

            {/* ---------- Examples ---------- */}
            <section className="av-panel av-section">
              <div className="av-section__head">
                <div>
                  <h2 className="av-section__title"><BookOpenText size={18} /> Example sentences ({filledExamples.length})</h2>
                  <p className="av-section__sub">Each example is saved separately. AI tools change only the example you use them on.</p>
                </div>
                <button type="button" className="av-btn av-btn--sm" onClick={translateAll} disabled={translateAllBusy || !term || !filledExamples.length}>
                  {translateAllBusy ? <Loader2 size={14} className="animate-spin" /> : <Languages size={14} />} Regenerate all translations
                </button>
              </div>
              {errors.examples && <p className="av-error-text" style={{ margin: "0 0 10px" }}>{errors.examples}</p>}
              <div className="av-examples">
                {examples.map((ex, i) => (
                  <ExampleEditor
                    key={ex._key}
                    example={ex}
                    index={i}
                    total={examples.length}
                    term={term}
                    busy={busy[ex._key] ?? null}
                    aiDisabled={false}
                    onChange={(patch) => updateExample(ex._key, patch)}
                    onRemove={() => removeExample(ex._key)}
                    onMove={(dir) => moveExample(ex._key, dir)}
                    onAi={(action) => exampleAi(ex, action)}
                  />
                ))}
              </div>
              <div className="av-examples__footer">
                <button type="button" className="av-btn av-btn--sm" onClick={() => { setExamples((l) => [...l, blankExample()]); setDirty(true); }}>
                  <Plus size={14} /> Add example
                </button>
                <span className="av-inline">
                  <button type="button" className="av-btn av-btn--sm av-btn--ai" onClick={generateMore} disabled={moreBusy || !term}>
                    {moreBusy ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />} Generate
                  </button>
                  <input
                    type="number"
                    min={1}
                    max={5}
                    className="av-input"
                    value={moreCount}
                    onChange={(e) => setMoreCount(Math.min(5, Math.max(1, Number(e.target.value) || 1)))}
                    aria-label="Number of examples to generate"
                  />
                  <span className="av-field__hint">more with AI</span>
                </span>
              </div>
            </section>

            {/* ---------- Related ---------- */}
            <section className="av-panel av-section">
              <div className="av-section__head">
                <div>
                  <h2 className="av-section__title"><Link2 size={18} /> Related vocabulary</h2>
                  <p className="av-section__sub">Press Enter or comma to add an item.</p>
                </div>
              </div>
              <div className="av-grid">
                <Field label="Synonyms" origin={origin.synonyms} mock={aiIsMock}>
                  <TagInput label="Synonyms" value={fields.synonyms} onChange={(v) => setField("synonyms", v)} placeholder="e.g. eco-friendly" />
                </Field>
                <Field label="Antonyms" origin={origin.antonyms} mock={aiIsMock}>
                  <TagInput label="Antonyms" value={fields.antonyms} onChange={(v) => setField("antonyms", v)} placeholder="e.g. unsustainable" />
                </Field>
                <Field label="Collocations" origin={origin.collocations} mock={aiIsMock}>
                  <TagInput label="Collocations" value={fields.collocations} onChange={(v) => setField("collocations", v)} placeholder="e.g. sustainable development" />
                </Field>
                <Field label="Related phrases" origin={origin.related_phrases} mock={aiIsMock}>
                  <TagInput label="Related phrases" value={fields.related_phrases} onChange={(v) => setField("related_phrases", v)} placeholder="e.g. go green" />
                </Field>
              </div>
            </section>
          </div>

          {/* ---------- side ---------- */}
          <aside className="av-editor__side">
            <div className="av-panel av-side-card">
              <h3>Ready to publish?</h3>
              <ul className="av-checklist">
                {checklist.map((c) => (
                  <li key={c.label} className={c.ok ? "is-ok" : ""}>
                    {c.ok ? <CheckCircle2 size={16} /> : <Circle size={16} />}
                    {c.label}{c.optional ? " (optional)" : ""}
                  </li>
                ))}
              </ul>
            </div>
            <div className="av-panel av-side-card">
              <h3>Actions</h3>
              <div className="av-side-actions">
                {actions()}
                <button type="button" className="av-btn av-btn--ghost" onClick={cancel} disabled={saving !== null}>Cancel</button>
              </div>
            </div>
            <div className="av-panel av-side-card" style={{ fontSize: 12.5, color: "#4d5f7a", display: "flex", gap: 8 }}>
              <Info size={16} style={{ flex: "none", color: "#2563eb" }} />
              <span>Only <b>published</b> vocabulary is visible to students. Drafts can be edited and published later.</span>
            </div>
          </aside>
        </div>
      )}

      {showEditor && (
        <div className="av-actionbar">
          <button type="button" className="av-btn" onClick={() => setPreviewOpen(true)} disabled={!term}><Eye size={15} /> Preview</button>
          {actions(true)}
        </div>
      )}

      <ConfirmDialog
        open={confirmLeave}
        title="Discard unsaved changes?"
        message="You have changes that are not saved. Leaving now will lose them."
        confirmText="Discard"
        cancelText="Keep editing"
        onConfirm={() => { setDirty(false); setConfirmLeave(false); navigate("/admin/vocabulary"); }}
        onCancel={() => setConfirmLeave(false)}
      />
      <ConfirmDialog
        open={confirmRegenerate}
        title="Replace the current content?"
        message="Generating again overwrites every field and example sentence below, including your edits."
        confirmText="Generate again"
        cancelText="Keep my edits"
        onConfirm={runGenerate}
        onCancel={() => setConfirmRegenerate(false)}
      />
      <VocabularyPreviewDialog
        open={previewOpen}
        data={{ ...fields, examples: filledExamples }}
        onClose={() => setPreviewOpen(false)}
      />
    </div>
  );
}
