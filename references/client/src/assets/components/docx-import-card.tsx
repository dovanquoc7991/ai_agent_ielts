import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@components/ui/card";
import { Button } from "@components/ui/button";
import AiProgressDialog from "./AiProgressDialog";
import { api } from "../lib/api";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@components/ui/dialog";
import {
  analyzeReadingDocx,
  extractReadingDocxData,
  formatDocxTableForQuestions,
  GROUP_KIND_LABELS,
  parseReadingDocx,
  restoreDocxImages,
  type GroupKind,
  type ParsedReadingTest,
  type ReadingDocxAnalysis,
} from "../lib/docx-test-parser";
import type { QuestionGroup } from "@shared/schemaAdmin";

type AiTableReference = {
  group_index: number;
  table_index: number;
  question_numbers: number[];
};

type AiImageReference = {
  passage_image_ids: number[];
};

interface Props {
  onImported: (result: ParsedReadingTest) => void;
}

export default function DocxImportCard({ onImported }: Props) {
  const [questionFile, setQuestionFile] = useState<File | null>(null);
  const [keyFile, setKeyFile] = useState<File | null>(null);
  const [loadingMode, setLoadingMode] = useState<"parser" | "ai" | null>(null);
  const [aiProgressStep, setAiProgressStep] = useState(0);
  const [error, setError] = useState("");
  const [summary, setSummary] = useState<ParsedReadingTest | null>(null);

  const [analysis, setAnalysis] = useState<ReadingDocxAnalysis | null>(null);
  const [confirmedKinds, setConfirmedKinds] = useState<(GroupKind | "")[]>([]);
  const [confirmedPart, setConfirmedPart] = useState<number | "">("");

  // Step 1: detect the part and each group's type, then ask the user to confirm.
  const handleImport = async () => {
    if (!questionFile || !keyFile) return;
    setLoadingMode("parser");
    setError("");
    setSummary(null);
    try {
      const result = await analyzeReadingDocx(questionFile);
      setConfirmedKinds(result.groups.map((group) => group.detected ?? ""));
      setConfirmedPart(result.partNumber ?? "");
      setAnalysis(result);
    } catch (e) {
      console.error(e);
      setError("Could not read the Word files. Please make sure both are valid .docx files.");
    } finally {
      setLoadingMode(null);
    }
  };

  // Step 2: parse the content using the confirmed types.
  const handleConfirmImport = async () => {
    if (!questionFile || !keyFile || !analysis) return;
    setLoadingMode("parser");
    setError("");
    try {
      const result = await parseReadingDocx(questionFile, keyFile, {
        partNumber: confirmedPart === "" ? null : confirmedPart,
        kinds: confirmedKinds.map((kind) => kind || null),
      });
      onImported(result);
      setSummary(result);
      setAnalysis(null);
    } catch (e) {
      console.error(e);
      setAnalysis(null);
      setError("Could not read the Word files. Please make sure both are valid .docx files.");
    } finally {
      setLoadingMode(null);
    }
  };

  const handleAiImport = async () => {
    if (!questionFile || !keyFile) return;
    setLoadingMode("ai");
    setAiProgressStep(0);
    setError("");
    setSummary(null);
    try {
      const [questionDoc, answerKeyDoc, sourceTest] = await Promise.all([
        extractReadingDocxData(questionFile),
        extractReadingDocxData(keyFile),
        parseReadingDocx(questionFile, keyFile).catch((error: unknown) => {
          console.warn("Could not recover the original fill-in-the-blank layout.", error);
          return null;
        }),
      ]);
      setAiProgressStep(1);
      if (questionDoc.text.length > 60000 || answerKeyDoc.text.length > 60000) {
        throw new Error("The extracted text is too long for AI import. Try smaller Word files or use standard import.");
      }

      const result: unknown = await api.importAiReadingDocx({
        question_document: questionDoc.text,
        answer_key_document: answerKeyDoc.text,
      });
      setAiProgressStep(2);
      if (
        !result
        || typeof result !== "object"
        || typeof (result as ParsedReadingTest).passageHtml !== "string"
        || !Array.isArray((result as ParsedReadingTest).groups)
        || !Array.isArray((result as ParsedReadingTest).warnings)
      ) {
        throw new Error("AI returned an invalid Reading test. Please try standard import or check the source files.");
      }

      const aiResult = result as ParsedReadingTest & {
        table_references?: AiTableReference[];
        image_references?: AiImageReference;
      };
      if (
        !aiResult.image_references
        || !Array.isArray(aiResult.image_references.passage_image_ids)
      ) {
        throw new Error("AI did not return passage image locations. Please retry the import.");
      }
      const imported: ParsedReadingTest = {
        ...aiResult,
        title: questionDoc.passageTitle || aiResult.title,
        passageHtml: questionDoc.passageTitleHtml
          ? `${questionDoc.passageTitleHtml}${aiResult.passageHtml}`
          : aiResult.passageHtml,
        explanation: answerKeyDoc.documentHtml || aiResult.explanation,
        groups: [...aiResult.groups],
        warnings: [...aiResult.warnings],
      };
      if (aiResult.table_references !== undefined && !Array.isArray(aiResult.table_references)) {
        throw new Error("AI returned invalid table references. Please retry the import.");
      }
      const tableGroupIndexes = new Set(
        (aiResult.table_references ?? []).map((reference) => reference.group_index)
      );
      imported.groups = imported.groups.map((group, groupIndex) => {
        if (
          !["FILL_BLANKS", "DRAG_DROP"].includes(group.type)
          || (group.type === "FILL_BLANKS" && tableGroupIndexes.has(groupIndex))
        ) {
          return group;
        }
        const questionNumbers = group.questions.map((question) => question.number).sort((a, b) => a - b);
        const hasMatchingLayout = (candidate: { paragraph: string; questions: { number: number }[] }) =>
          candidate.paragraph.trim() !== ""
          && candidate.questions.length === questionNumbers.length
          && candidate.questions
            .map((question) => question.number)
            .sort((a, b) => a - b)
            .every((number, index) => number === questionNumbers[index]);
        const sourceGroup = sourceTest?.groups.find((candidate) => {
          if (group.type === "FILL_BLANKS") {
            return candidate.type === "FILL_BLANKS" && hasMatchingLayout(candidate);
          }
          if (group.type === "DRAG_DROP") {
            return candidate.type === "DRAG_DROP" && hasMatchingLayout(candidate);
          }
          return false;
        });
        if (!sourceGroup) {
          imported.warnings.push(
            `Questions ${questionNumbers[0]}–${questionNumbers[questionNumbers.length - 1]}: original Word layout could not be matched; review the ${group.type === "FILL_BLANKS" ? "fill-in-the-blank" : "drag-and-drop"} formatting or use standard import.`
          );
          return group;
        }
        return {
          ...group,
          instruction: sourceGroup.instruction || group.instruction,
          paragraph: sourceGroup.paragraph,
        };
      });
      const imageNumbers = aiResult.image_references.passage_image_ids;
      if (imageNumbers.some((number) => !Number.isInteger(number) || number < 1)) {
        throw new Error("AI returned invalid image references. Please retry the import.");
      }
      const restoredImages = restoreDocxImages(imported.passageHtml, questionDoc.images, imageNumbers);
      imported.passageHtml = restoredImages.passageHtml;
      imported.warnings.push(...restoredImages.warnings);
      if (aiResult.table_references !== undefined) {
        for (const reference of aiResult.table_references) {
          if (
            !Number.isInteger(reference.group_index)
            || !Number.isInteger(reference.table_index)
            || !Array.isArray(reference.question_numbers)
          ) {
            throw new Error("AI returned invalid table references. Please retry the import.");
          }
          const table = questionDoc.tables.find((item) => item.index === reference.table_index);
          const group = imported.groups[reference.group_index];
          if (
            !table
            || !group
            || group.type !== "FILL_BLANKS"
            || reference.question_numbers.some((number) => !Number.isInteger(number) || number < 1 || number > 40)
          ) {
            throw new Error("AI could not match a question table to the Word document. Please check the AI import result.");
          }

          (imported.groups as QuestionGroup[])[reference.group_index] = {
            ...group,
            paragraph: formatDocxTableForQuestions(table.html, reference.question_numbers),
          };
        }
      }

      onImported(imported);
      setSummary(imported);
    } catch (e) {
      console.error(e);
      setError(e instanceof Error ? e.message : "AI could not read these Word files. Please check the files and try again.");
    } finally {
      setLoadingMode(null);
    }
  };

  const questionCount = summary?.groups.reduce((sum, g) => sum + g.questions.length, 0) ?? 0;

  return (
    <>
      <Card className="mb-8">
        <CardHeader>
          <CardTitle className="flex items-center">
            <i className="fas fa-file-word text-blue-600 mr-3"></i>
            Import from Word
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
        <p className="text-sm text-gray-600">
          Upload the question paper and the answer key (.docx). The passage, question groups and
          answers are filled in automatically — review everything below before publishing.
        </p>
        <p className="text-xs text-gray-500">
          AI uses extracted text to find passage images, then restores the original images from the Word file. Review image placement before publishing.
        </p>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <label className="block text-sm font-medium text-gray-700">
            Question paper (.docx)
            <input
              type="file"
              accept=".docx"
              className="mt-1 block w-full text-sm"
              onChange={(e) => {
                setQuestionFile(e.target.files?.[0] ?? null);
                setSummary(null);
                setError("");
              }}
            />
          </label>
          <label className="block text-sm font-medium text-gray-700">
            Answer key (.docx)
            <input
              type="file"
              accept=".docx"
              className="mt-1 block w-full text-sm"
              onChange={(e) => {
                setKeyFile(e.target.files?.[0] ?? null);
                setSummary(null);
                setError("");
              }}
            />
          </label>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" onClick={handleImport} disabled={!questionFile || !keyFile || loadingMode !== null}>
            {loadingMode === "parser" ? "Reading files..." : "Import"}
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={handleAiImport}
            disabled={!questionFile || !keyFile || loadingMode !== null}
          >
            {loadingMode === "ai" ? "AI is reading files..." : "AI read & import"}
          </Button>
        </div>

        {error && <p className="text-sm text-red-600">{error}</p>}

        {summary && (
          <div className="rounded-md border border-gray-200 bg-gray-50 p-3 text-sm space-y-2">
            <p className="text-green-700">
              Imported “{summary.title || "(no title)"}”: {summary.groups.length} question group(s),{" "}
              {questionCount} question(s).
            </p>
            {summary.warnings.length > 0 && (
              <div>
                <p className="font-medium text-amber-700">Please check:</p>
                <ul className="list-disc pl-5 text-amber-700">
                  {summary.warnings.map((w, i) => (
                    <li key={i}>{w}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
        </CardContent>
      </Card>
      <Dialog open={analysis !== null} onOpenChange={(open) => !open && setAnalysis(null)}>
        <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Confirm question types</DialogTitle>
            <DialogDescription>
              Check the part and the type of each question group. The content is imported only after you confirm.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <label className="flex items-center gap-3 text-sm font-medium text-gray-700">
              Part
              <select
                className="rounded-md border border-gray-300 px-2 py-1 text-sm"
                value={confirmedPart}
                onChange={(e) => setConfirmedPart(e.target.value === "" ? "" : Number(e.target.value))}
              >
                <option value="">(not set)</option>
                <option value={1}>Part 1</option>
                <option value={2}>Part 2</option>
                <option value={3}>Part 3</option>
              </select>
            </label>
            {analysis?.groups.map((group, index) => (
              <div key={index} className="rounded-md border border-gray-200 p-3 space-y-2">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-sm font-semibold">
                    Questions {group.start}–{group.end}
                  </span>
                  <select
                    className="rounded-md border border-gray-300 px-2 py-1 text-sm"
                    value={confirmedKinds[index] ?? ""}
                    onChange={(e) =>
                      setConfirmedKinds((prev) => prev.map((k, i) => (i === index ? (e.target.value as GroupKind | "") : k)))
                    }
                  >
                    <option value="">Select type…</option>
                    {(Object.keys(GROUP_KIND_LABELS) as GroupKind[]).map((kind) => (
                      <option key={kind} value={kind}>
                        {GROUP_KIND_LABELS[kind]}
                        {kind === group.detected ? " (detected)" : ""}
                      </option>
                    ))}
                  </select>
                </div>
                <p className="text-xs text-gray-500">{group.preview}</p>
                {!confirmedKinds[index] && (
                  <p className="text-xs text-amber-700">Type not detected – choose one or this group will be skipped.</p>
                )}
              </div>
            ))}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setAnalysis(null)}>
              Cancel
            </Button>
            <Button type="button" onClick={handleConfirmImport} disabled={loadingMode !== null}>
              {loadingMode === "parser" ? "Importing..." : "Confirm & import"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <AiProgressDialog
        open={loadingMode === "ai"}
        title="Importing Reading test with AI"
        description="AI is reading your Word files and preparing the test."
        steps={[
          "Reading and preparing the Word files",
          "AI is analyzing the passage, questions, and answer key",
          "Restoring the original formatting and importing",
        ]}
        activeStep={aiProgressStep}
      />
    </>
  );
}
