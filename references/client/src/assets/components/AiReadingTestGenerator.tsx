import { useEffect, useMemo, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Eye, LoaderCircle, Sparkles } from "lucide-react";
import type { QuestionGroup } from "@shared/schemaAdmin";
import { Editor } from "@tinymce/tinymce-react";
import { Button } from "@components/ui/button";
import { Checkbox } from "@components/ui/checkbox";
import { Dialog, DialogContent, DialogTitle } from "@components/ui/dialog";
import AiProgressDialog from "./AiProgressDialog";
import ReadingTestPage, { type Group as ExamGroup, type ReadingTest as ExamReadingTest } from "../pages/ReadingTestPage";
import { api } from "@/assets/lib/api";
import { tinymceConfig } from "../lib/utils";

type QuestionType = QuestionGroup["type"];

export type GeneratedReadingTest = {
  passage: string;
  title?: string;
  explanation: string;
  groups: QuestionGroup[];
  topic: string;
  model: string;
  question_count: number;
  part_number: number;
  start_question_number: number;
};

type AiReadingTestGeneratorProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  partNumber: number;
  startQuestionNumber: number;
  time: number;
  onFinish: (test: GeneratedReadingTest) => Promise<void>;
};

const questionTypes: { type: QuestionType; label: string; description: string }[] = [
  { type: "FILL_BLANKS", label: "Fill in the blanks", description: "Hoàn thành phần tóm tắt bằng từ trong bài đọc." },
  { type: "TFNG", label: "True / False / Not Given", description: "Đánh giá các nhận định dựa trên bài đọc." },
  { type: "YNNG", label: "Yes / No / Not Given", description: "Đánh giá quan điểm hoặc lập luận của tác giả." },
  { type: "MCQ", label: "Multiple choice", description: "Chọn một đáp án đúng." },
  { type: "MULTI", label: "Select two answers", description: "Chọn hai đáp án đúng." },
  { type: "MATCH_TABLE", label: "Matching information", description: "Nối câu hỏi với lựa chọn phù hợp." },
  { type: "DRAG_DROP", label: "Drag and drop", description: "Điền các chỗ trống được đánh số bằng lựa chọn phù hợp." },
  { type: "MATCHING_HEADER", label: "Matching headings", description: "Nối các đoạn văn trong bài đọc với tiêu đề phù hợp." },
];

const defaultQuestionCount = 3;
const defaultWordCount = 700;
const defaultParagraphCount = 5;
type GenerationMode = "ai_passage" | "questions_only";

function isGeneratedReadingTest(value: unknown): value is GeneratedReadingTest {
  if (!value || typeof value !== "object") return false;
  const result = value as Partial<GeneratedReadingTest>;
  return typeof result.passage === "string"
    && typeof result.explanation === "string"
    && Array.isArray(result.groups)
    && typeof result.question_count === "number"
    && typeof result.part_number === "number"
    && typeof result.start_question_number === "number"
    && typeof result.model === "string";
}

function getQuestionText(question: QuestionGroup["questions"][number]): string {
  return "question" in question ? question.question : "Complete the blank";
}

function getQuestionAnswer(question: QuestionGroup["questions"][number]): string {
  if (!("answer" in question)) return "";
  return Array.isArray(question.answer) ? question.answer.join(", ") : question.answer;
}

function getPlainPassage(html: string): string {
  const body = new DOMParser().parseFromString(html, "text/html").body;
  const paragraphs = Array.from(body.children).map((element) => {
    const paragraph = element.cloneNode(true) as HTMLElement;
    paragraph.querySelectorAll("br").forEach((lineBreak) => {
      lineBreak.replaceWith(document.createTextNode("\n"));
    });
    return (paragraph.textContent || "").trim();
  }).filter(Boolean);

  if (paragraphs.length) return paragraphs.join("\n\n");
  return (body.textContent || "").trim();
}

export default function AiReadingTestGenerator({
  open,
  onOpenChange,
  partNumber,
  startQuestionNumber,
  time,
  onFinish,
}: AiReadingTestGeneratorProps) {
  const [topic, setTopic] = useState("");
  const [selectedPart, setSelectedPart] = useState(partNumber);
  const [startNumber, setStartNumber] = useState(startQuestionNumber);
  const [wordCount, setWordCount] = useState("");
  const [paragraphCount, setParagraphCount] = useState("");
  const [generationMode, setGenerationMode] = useState<GenerationMode>("ai_passage");
  const [sourcePassage, setSourcePassage] = useState("");
  const [difficulty, setDifficulty] = useState<"easy" | "medium" | "hard">("medium");
  const [selectedTypes, setSelectedTypes] = useState<QuestionType[]>(["TFNG", "MCQ", "FILL_BLANKS"]);
  const [questionCounts, setQuestionCounts] = useState<Record<QuestionType, string>>(
    Object.fromEntries(questionTypes.map(({ type }) => [type, String(defaultQuestionCount)])) as Record<QuestionType, string>
  );
  const [generatedTest, setGeneratedTest] = useState<GeneratedReadingTest | null>(null);
  const [isPreviewingTest, setIsPreviewingTest] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [finishError, setFinishError] = useState("");
  const [isFinishing, setIsFinishing] = useState(false);
  const [progressStep, setProgressStep] = useState(0);
  const [hasEditedGeneratedPassage, setHasEditedGeneratedPassage] = useState(false);
  const plainSourcePassage = useMemo(() => getPlainPassage(sourcePassage), [sourcePassage]);

  useEffect(() => {
    if (open) {
      setSelectedPart(partNumber);
      setStartNumber(startQuestionNumber);
      setGeneratedTest(null);
      setHasEditedGeneratedPassage(false);
      setIsPreviewingTest(false);
      setErrorMessage("");
      setFinishError("");
    }
  }, [open, partNumber, startQuestionNumber]);

  const generateMutation = useMutation({
    mutationFn: async () => {
      setProgressStep(1);
      const result: unknown = await api.generateAiReadingTest({
        topic: topic.trim(),
        generation_mode: generationMode,
        passage: generationMode === "questions_only" ? plainSourcePassage : undefined,
        part_number: selectedPart,
        start_question_number: startNumber,
        word_count: generationMode === "ai_passage" && wordCount.trim() ? Number(wordCount) : undefined,
        paragraph_count: generationMode === "ai_passage" && paragraphCount.trim() ? Number(paragraphCount) : undefined,
        difficulty,
        types: selectedTypes,
        question_counts: Object.fromEntries(
          selectedTypes.map((type) => [
            type,
            questionCounts[type].trim() ? Number(questionCounts[type]) : defaultQuestionCount,
          ])
        ),
      });
      if (!isGeneratedReadingTest(result)) {
        throw new Error("AI trả về đề Reading không hợp lệ. Vui lòng thử lại.");
      }
      setProgressStep(2);
      return result;
    },
    onSuccess: (result) => {
      setGeneratedTest(result);
      setHasEditedGeneratedPassage(false);
      setErrorMessage("");
      setFinishError("");
    },
    onError: (error) => {
      setGeneratedTest(null);
      setErrorMessage(error instanceof Error ? error.message : "Không thể tạo đề Reading.");
    },
  });

  const resolvedWordCount = wordCount.trim() ? Number(wordCount) : defaultWordCount;
  const resolvedParagraphCount = paragraphCount.trim() ? Number(paragraphCount) : defaultParagraphCount;
  const passageParagraphCount = generationMode === "questions_only"
    ? plainSourcePassage.split(/\r?\n/).filter((paragraph) => paragraph.trim()).length
    : resolvedParagraphCount;
  const invalidSize = generationMode === "ai_passage"
    && ((wordCount.trim() !== "" && (!Number.isInteger(resolvedWordCount) || resolvedWordCount < 1 || resolvedWordCount > 1200))
      || (paragraphCount.trim() !== "" && (!Number.isInteger(resolvedParagraphCount) || resolvedParagraphCount < 1 || resolvedParagraphCount > 10)));
  const invalidQuestionCount = selectedTypes.some((type) => {
    const value = questionCounts[type].trim() ? Number(questionCounts[type]) : defaultQuestionCount;
    return !Number.isInteger(value) || value < 1 || value > 20;
  });
  const selectedQuestionSlots = selectedTypes.reduce((total, type) => {
    const count = questionCounts[type].trim() ? Number(questionCounts[type]) : defaultQuestionCount;
    return total + count * (type === "MULTI" ? 2 : 1);
  }, 0);
  const exceedsQuestionRange = startNumber + selectedQuestionSlots - 1 > 40;
  const tooManyMatchingHeadings = selectedTypes.includes("MATCHING_HEADER")
    && Number(questionCounts.MATCHING_HEADER || defaultQuestionCount) > passageParagraphCount;
  const configurationError = generationMode === "questions_only" && !plainSourcePassage
    ? "Vui lòng nhập bài đọc trước khi tạo câu hỏi."
    : generationMode === "questions_only" && plainSourcePassage.length > 30000
    ? "Bài đọc không được vượt quá 30.000 ký tự."
    : invalidSize
    ? "Số từ phải từ 1 đến 1200 và số đoạn từ 1 đến 10."
    : invalidQuestionCount
      ? "Số câu hỏi phải là số nguyên từ 1 đến 20."
      : tooManyMatchingHeadings
          ? "Số câu Matching headings không thể nhiều hơn số đoạn trong bài đọc."
          : exceedsQuestionRange
            ? "Tổng số câu vượt quá giới hạn số thứ tự câu hỏi (tối đa 40)."
            : "";

  const toggleType = (type: QuestionType, checked: boolean) => {
    setSelectedTypes((current) => checked
      ? [...current, type]
      : current.filter((item) => item !== type));
    setGeneratedTest(null);
    setFinishError("");
  };

  const handleFinish = async () => {
    if (!generatedTest) return;
    setIsFinishing(true);
    setProgressStep(0);
    setFinishError("");
    try {
      await onFinish(generatedTest);
    } catch (error) {
      setFinishError(error instanceof Error ? error.message : "Không thể lưu đề vừa tạo.");
    } finally {
      setIsFinishing(false);
    }
  };

  const handleOpenChange = (nextOpen: boolean) => {
    if (isFinishing || generateMutation.isPending) return;
    onOpenChange(nextOpen);
    if (!nextOpen) {
      setErrorMessage("");
      setFinishError("");
    }
  };

  const previewData = useMemo<ExamReadingTest | null>(() => {
    if (!generatedTest) return null;

    return {
      id: `ai-preview-${generatedTest.part_number}-${generatedTest.start_question_number}`,
      title: generatedTest.title?.trim() || generatedTest.topic.trim() || `Đề Reading - Phần ${generatedTest.part_number}`,
      time,
      passage: generatedTest.passage.split(/\r?\n/).filter((paragraph) => paragraph.trim()),
      explanation: generatedTest.explanation,
      groups: generatedTest.groups.map((group) => ({
        ...group,
        type: group.type as ExamGroup["type"],
        questions: group.questions.map((question) => ({
          ...question,
          question: "question" in question ? question.question : "",
          answers: Array.isArray(question.answer) ? question.answer : [question.answer],
        })),
      })) as ExamGroup[],
    };
  }, [generatedTest, time]);

  return (
    <>
    <Dialog
      open={open && !generateMutation.isPending && !isFinishing}
      onOpenChange={(nextOpen) => {
        if (!nextOpen && isPreviewingTest) {
          setIsPreviewingTest(false);
          return;
        }
        handleOpenChange(nextOpen);
      }}
    >
      <DialogContent className={isPreviewingTest && previewData
        ? "reading-preview-dialog !left-0 !top-0 !block !h-[100dvh] !w-screen !max-w-none !translate-x-0 !translate-y-0 overflow-hidden rounded-none border-0 p-0"
        : "max-h-[90vh] max-w-4xl overflow-y-auto"}>
        {isPreviewingTest && previewData ? (
          <>
            <DialogTitle className="sr-only">Xem trước đề Reading</DialogTitle>
            <div className="h-full w-full overflow-hidden">
              <ReadingTestPage
                key={previewData.id}
                skill="Reading"
                part={`part${generatedTest?.part_number ?? partNumber}`}
                id={previewData.id}
                previewData={previewData}
                previewMode
                onPreviewClose={() => setIsPreviewingTest(false)}
              />
            </div>
          </>
        ) : (
        <div className="space-y-5">
          <div className="flex items-start gap-3 pr-7">
            <div className="rounded-xl bg-violet-100 p-2 text-violet-700">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <DialogTitle className="text-xl">Tạo đề Reading bằng AI</DialogTitle>
              <p className="mt-1 text-sm text-slate-600">
                Chọn để AI tạo bài đọc mới hoặc tạo câu hỏi từ bài đọc bạn cung cấp.
              </p>
            </div>
          </div>

          <div className="space-y-2">
            <label htmlFor="ai-reading-generation-mode" className="text-sm font-medium text-slate-800">Cách tạo nội dung</label>
            <select
              id="ai-reading-generation-mode"
              value={generationMode}
              onChange={(event) => {
                setGenerationMode(event.target.value as GenerationMode);
                setGeneratedTest(null);
              }}
              className="h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm"
            >
              <option value="ai_passage">AI tạo bài đọc và câu hỏi</option>
              <option value="questions_only">Tôi nhập bài đọc; AI tạo câu hỏi</option>
            </select>
          </div>

          <div className={`grid gap-3 ${generationMode === "ai_passage" ? "sm:grid-cols-4" : "sm:grid-cols-2"}`}>
            <div className="space-y-2">
              <label htmlFor="ai-reading-part" className="text-sm font-medium text-slate-800">Phần Reading</label>
              <select
                id="ai-reading-part"
                value={selectedPart}
                onChange={(event) => {
                  const nextPart = Number(event.target.value);
                  setSelectedPart(nextPart);
                  setStartNumber(nextPart === partNumber
                    ? startQuestionNumber
                    : nextPart === 1 ? 1 : nextPart === 2 ? 14 : 27);
                  setGeneratedTest(null);
                }}
                className="h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm"
              >
                {[1, 2, 3].map((part) => <option key={part} value={part}>Phần {part}</option>)}
              </select>
            </div>
            {generationMode === "ai_passage" && (
              <>
                <div className="space-y-2">
                  <label htmlFor="ai-reading-word-count" className="text-sm font-medium text-slate-800">Số từ trong bài đọc</label>
                  <input
                    id="ai-reading-word-count"
                    type="number"
                    min={1}
                    max={1200}
                    value={wordCount}
                    onChange={(event) => {
                      setWordCount(event.target.value);
                      setGeneratedTest(null);
                    }}
                    placeholder={`${defaultWordCount} (mặc định)`}
                    className="h-10 w-full rounded-md border border-slate-300 px-3 text-sm"
                  />
                </div>
                <div className="space-y-2">
                  <label htmlFor="ai-reading-paragraph-count" className="text-sm font-medium text-slate-800">Số đoạn văn</label>
                  <input
                    id="ai-reading-paragraph-count"
                    type="number"
                    min={1}
                    max={10}
                    value={paragraphCount}
                    onChange={(event) => {
                      setParagraphCount(event.target.value);
                      setGeneratedTest(null);
                    }}
                    placeholder={`${defaultParagraphCount} (mặc định)`}
                    className="h-10 w-full rounded-md border border-slate-300 px-3 text-sm"
                  />
                </div>
              </>
            )}
            <div className="space-y-2">
              <label htmlFor="ai-reading-difficulty" className="text-sm font-medium text-slate-800">Độ khó</label>
              <select
                id="ai-reading-difficulty"
                value={difficulty}
                onChange={(event) => {
                  setDifficulty(event.target.value as "easy" | "medium" | "hard");
                  setGeneratedTest(null);
                }}
                className="h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm"
              >
                <option value="easy">Dễ</option>
                <option value="medium">Trung bình</option>
                <option value="hard">Khó</option>
              </select>
            </div>
          </div>

          {generationMode === "questions_only" ? (
            <div className="space-y-2">
              <label htmlFor="ai-reading-source-passage" className="text-sm font-medium text-slate-800">Bài đọc</label>
              <Editor
                id="ai-reading-source-passage"
                tinymceScriptSrc={tinymceConfig.tinymceScriptSrc}
                value={sourcePassage}
                onEditorChange={(content: string) => {
                  setSourcePassage(content);
                  if (generatedTest) {
                    setGeneratedTest((current) => current
                      ? { ...current, passage: getPlainPassage(content) }
                      : current);
                    setHasEditedGeneratedPassage(true);
                  }
                }}
                init={{
                  ...tinymceConfig.init,
                  height: 320,
                  menubar: false,
                  toolbar: "undo redo | formatselect | bold italic underline | bullist numlist | removeformat",
                }}
              />
              <p className="text-xs text-slate-500">
                Dán hoặc nhập bài đọc tại đây. Mỗi đoạn văn được giữ riêng khi tạo câu hỏi.
                <span className="ml-1">{plainSourcePassage.length.toLocaleString()} / 30.000 ký tự</span>
              </p>
              {hasEditedGeneratedPassage && (
                <p role="status" className="text-xs text-amber-700">
                  Bài đọc đã được chỉnh sửa. Vui lòng kiểm tra lại câu hỏi, đáp án và giải thích trước khi lưu.
                </p>
              )}
            </div>
          ) : (
          <div className="space-y-2">
            <label htmlFor="ai-reading-topic" className="text-sm font-medium text-slate-800">
              Chủ đề bài đọc <span className="font-normal text-slate-500">(không bắt buộc)</span>
            </label>
            <input
              id="ai-reading-topic"
              value={topic}
              onChange={(event) => {
                setTopic(event.target.value);
                setGeneratedTest(null);
              }}
              maxLength={160}
              placeholder="Ví dụ: sự phát triển của nông nghiệp đô thị"
              className="h-10 w-full rounded-md border border-slate-300 px-3 text-sm outline-none focus:border-violet-500 focus:ring-2 focus:ring-violet-100"
            />
          </div>
          )}


          <fieldset className="space-y-3">
            <legend className="text-sm font-semibold text-slate-800">Dạng câu hỏi</legend>
            <div className="grid gap-2 sm:grid-cols-2">
              {questionTypes.map(({ type, label, description }) => {
                const checked = selectedTypes.includes(type);
                return (
                  <div
                    key={type}
                    className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 transition ${
                      checked ? "border-violet-300 bg-violet-50" : "border-slate-200 bg-white hover:bg-slate-50"
                    }`}
                  >
                    <Checkbox
                      checked={checked}
                      onCheckedChange={(value) => toggleType(type, value === true)}
                      aria-label={`Chọn ${label}`}
                    />
                    <div className="min-w-0 flex-1">
                      <button
                        type="button"
                        onClick={() => toggleType(type, !checked)}
                        className="text-left"
                      >
                        <span className="block text-sm font-medium text-slate-900">{label}</span>
                        <span className="mt-0.5 block text-xs text-slate-500">{description}</span>
                      </button>
                      {checked && (
                        <label className="mt-2 flex items-center gap-2 text-xs text-slate-600">
                          Số câu hỏi
                          <input
                            type="number"
                            min={1}
                            max={20}
                            value={questionCounts[type]}
                            onChange={(event) => {
                              setQuestionCounts((current) => ({ ...current, [type]: event.target.value }));
                              setGeneratedTest(null);
                            }}
                            aria-label={`${label} - số câu hỏi`}
                            className="h-8 w-20 rounded-md border border-slate-300 bg-white px-2 text-sm text-slate-900"
                          />
                          {type === "MULTI" && <span>(mỗi câu có 2 ô trả lời)</span>}
                        </label>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
            {!selectedTypes.length && (
              <p className="text-sm text-rose-600">Vui lòng chọn ít nhất một dạng câu hỏi.</p>
            )}
            {configurationError && <p className="text-sm text-rose-600">{configurationError}</p>}
          </fieldset>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
            <p className="text-xs text-slate-500">
              Đề sử dụng khóa API Gemini đã cấu hình. Bạn có thể xem trước đề trước khi lưu.
            </p>
            <Button
              type="button"
              disabled={!selectedTypes.length || !!configurationError || generateMutation.isPending || isFinishing}
              onClick={() => {
                setErrorMessage("");
                setFinishError("");
                setProgressStep(0);
                generateMutation.mutate();
              }}
              className="bg-violet-700 text-white hover:bg-violet-800"
            >
              {generateMutation.isPending ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
              {generateMutation.isPending ? "Đang tạo..." : generatedTest ? "Tạo lại đề" : "Tạo đề"}
            </Button>
          </div>

          {errorMessage && (
            <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">
              {errorMessage}
            </p>
          )}

          {generatedTest && (
            <section className="space-y-4 rounded-2xl border border-violet-200 bg-violet-50/40 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-semibold text-slate-900">Xem trước đề</h3>
                <span className="text-xs text-slate-500">
                  Phần {generatedTest.part_number} · {generatedTest.question_count} ô trả lời · {generatedTest.model}
                </span>
              </div>

              <p className="text-sm font-semibold text-slate-800">
                {generatedTest.title?.trim() || generatedTest.topic.trim() || `Đề Reading - Phần ${generatedTest.part_number}`}
              </p>

              <div className="max-h-64 overflow-y-auto rounded-xl border border-slate-200 bg-white p-4">
                <h4 className="mb-2 font-semibold text-slate-900">Bài đọc</h4>
                <pre className="whitespace-pre-wrap font-sans text-sm leading-6 text-slate-700">{generatedTest.passage}</pre>
              </div>

              <div className="space-y-3">
                {generatedTest.groups.map((group, groupIndex) => (
                  <div key={`${group.type}-${groupIndex}`} className="rounded-xl border border-slate-200 bg-white p-4">
                    <h4 className="font-semibold text-slate-900">
                      {questionTypes.find((item) => item.type === group.type)?.label ?? group.type}
                    </h4>
                    <p className="mt-1 text-sm text-slate-600">{group.instruction}</p>
                    {"choices" in group && group.choices && (
                      <p className="mt-2 text-xs text-slate-500">Lựa chọn: {group.choices.join(" · ")}</p>
                    )}
                    <ol className="mt-3 space-y-2">
                      {group.questions.map((question) => (
                        <li key={question.number} className="text-sm text-slate-700">
                          <span className="font-semibold">{question.number}. </span>
                          {getQuestionText(question)}
                          <span className="ml-1 text-xs text-emerald-700">Đáp án: {getQuestionAnswer(question)}</span>
                        </li>
                      ))}
                    </ol>
                  </div>
                ))}
              </div>

              {finishError && (
                <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">
                  {finishError}
                </p>
              )}

              <div className="flex justify-end gap-2 border-t border-slate-200 pt-4">
                <Button
                  type="button"
                  variant="outline"
                  disabled={isFinishing}
                  onClick={() => setIsPreviewingTest(true)}
                >
                  <Eye className="h-4 w-4" />
                  Xem trước như thí sinh
                </Button>
                <Button
                  type="button"
                  disabled={isFinishing}
                  onClick={handleFinish}
                  className="bg-emerald-700 text-white hover:bg-emerald-800"
                >
                  {isFinishing && <LoaderCircle className="h-4 w-4 animate-spin" />}
                  {isFinishing ? "Đang lưu đề..." : "Hoàn tất và lưu đề"}
                </Button>
              </div>
            </section>
          )}
        </div>
        )}
      </DialogContent>
    </Dialog>
    <AiProgressDialog
      open={generateMutation.isPending || isFinishing}
      title={isFinishing ? "Đang lưu đề Reading" : "Đang tạo đề Reading bằng AI"}
      description={isFinishing
        ? "Đang lưu bài đọc và các câu hỏi."
        : generationMode === "ai_passage"
          ? "AI đang soạn bài đọc và tạo các dạng câu hỏi đã chọn."
          : "AI đang tạo câu hỏi từ bài đọc của bạn."}
      steps={isFinishing
        ? ["Đang lưu đề và câu hỏi"]
        : ["Đang chuẩn bị yêu cầu", "Đang tạo bài đọc và câu hỏi", "Đang kiểm tra đề"]}
      activeStep={progressStep}
    />
    </>
  );
}
