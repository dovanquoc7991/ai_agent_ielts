import * as mammoth from "mammoth";
import JSZip from "jszip";
import type { QuestionGroup } from "@shared/schemaAdmin";

/**
 * Parses two Word files (question paper + answer key) of an IELTS Reading part
 * into the data shape used by the "Create Reading Test" page.
 *
 * Supported question types: List of Headings (MATCHING_HEADER), TRUE/FALSE/NOT GIVEN,
 * YES/NO/NOT GIVEN, multiple choice (MCQ), choose-N-letters (MULTI), matching with
 * a letter table (MATCH_TABLE), Drag & Drop, and completion with dotted blanks (FILL_BLANKS).
 * Anything that can't be recognised is skipped and reported in `warnings`.
 */

export interface ParsedReadingTest {
  title: string;
  partNumber: number | null;
  startQuestionNumber: number | null;
  passageHtml: string;
  explanation: string;
  groups: QuestionGroup[];
  warnings: string[];
}

export interface ExtractedReadingDocx {
  text: string;
  documentHtml: string;
  passageTitle: string;
  passageTitleHtml: string;
  tables: { index: number; html: string; text: string }[];
  images: { index: number; html: string }[];
}

interface Block {
  html: string;
  lines: string[];
  isTable: boolean;
}

function isFormattedPassageHeading(block: Block): boolean {
  const text = block.lines.join(" ").trim();
  if (!text || text.length > 180) return false;

  const doc = new DOMParser().parseFromString(block.html, "text/html");
  const element = doc.body.firstElementChild;
  if (!element) return false;
  if (/^H[1-6]$/.test(element.tagName)) return true;

  const walker = doc.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  const textNodes: Text[] = [];
  while (walker.nextNode()) {
    const node = walker.currentNode as Text;
    if (node.data.trim()) textNodes.push(node);
  }
  return textNodes.length > 0 && textNodes.every((node) => {
    let parent = node.parentElement;
    while (parent && parent !== element) {
      if (parent.matches("strong,b") || /^(bold|[6-9]00)$/.test(parent.style.fontWeight)) return true;
      parent = parent.parentElement;
    }
    return false;
  });
}

interface MammothElement {
  type: string;
  children?: MammothElement[];
  styleId?: string | null;
  styleName?: string | null;
  isBold?: boolean;
}

interface ColoredTextRange {
  start: number;
  end: number;
  color?: string;
  backgroundColor?: string;
}

interface TextFormatting {
  color: string | null;
  backgroundColor: string | null;
}

interface GroupHeader {
  start: number;
  end: number;
  rest: string;
  label: string;
}

type AnswerKey = Map<number, string>;

const GROUP_HEADER = /^questions?\s+(\d{1,3})(?:\s*(?:[-–—]|to|and|&)\s*(\d{1,3}))?\b[\s:.,–-]*(.*)$/i;
const LONE_LETTER = /^[A-J][.)]?$/;
const LABELLED_OPTION = /^([A-J])[.)]\s*(\S.*)$/;
const MATCHING_OPTION = /^([A-J])[.)]?\s+(\S.*)$/;
const BLANK_RUN = "[.…_]{3,}";

const clean = (s: string | null | undefined) =>
  (s ?? "").replace(/\s+/g, " ").trim(); // \s also matches non-breaking spaces

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const paragraphs = (lines: string[]) => lines.map((l) => `<p>${esc(l)}</p>`).join("");

const range = (start: number, end: number) =>
  Array.from({ length: Math.max(0, end - start + 1) }, (_, i) => start + i);

function replaceTextRange(root: ParentNode, start: number, end: number, replacement: string) {
  const nodes: Text[] = [];
  const collect = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      nodes.push(node as Text);
      return;
    }
    node.childNodes.forEach(collect);
  };
  collect(root as Node);

  let offset = 0;
  let inserted = false;
  for (const node of nodes) {
    const nodeStart = offset;
    const nodeEnd = nodeStart + node.data.length;
    offset = nodeEnd;
    if (nodeEnd <= start || nodeStart >= end) continue;

    const localStart = Math.max(0, start - nodeStart);
    const localEnd = Math.min(node.data.length, end - nodeStart);
    if (!inserted) {
      node.data = node.data.slice(0, localStart) + replacement + node.data.slice(localEnd);
      inserted = true;
    } else {
      node.data = node.data.slice(localEnd);
    }
  }
}

function transformFillBlankHtml(
  html: string,
  start: number,
  end: number,
  sequence: { next: number }
): string {
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, "text/html");
  const root = doc.body;
  const getText = () => root.textContent ?? "";

  const label = getText().match(/^\s*(\d{1,3})[.)]?\s+(?=\D)/);
  if (label && Number(label[1]) >= start && Number(label[1]) <= end) {
    sequence.next = Number(label[1]);
    const labelStart = label.index ?? 0;
    replaceTextRange(root, labelStart, labelStart + label[0].length, label[0].replace(label[0].trim(), ""));
  }

  const text = getText();
  const blankPattern = /(?:(\d{1,3})\s*)?([.…_]{3,})/g;
  const replacements: { start: number; end: number; value: string }[] = [];
  for (const match of text.matchAll(blankPattern)) {
    const explicitNumber = match[1] ? Number(match[1]) : null;
    const number =
      explicitNumber !== null && explicitNumber >= start && explicitNumber <= end
        ? explicitNumber
        : sequence.next;
    sequence.next = number + 1;
    const matchStart = match.index ?? 0;
    replacements.push({
      start: matchStart,
      end: matchStart + match[0].length,
      value: `{${number}}`,
    });
  }

  replacements.reverse().forEach(({ start: from, end: to, value }) =>
    replaceTextRange(root, from, to, value)
  );
  return root.innerHTML;
}

function originalChoiceListHtml(blocks: Block[], title: string, choiceCount: number): string {
  const start = blocks.findIndex((block) =>
    block.lines.some((line) => line.toLowerCase() === title.toLowerCase())
  );
  if (start < 0) return "";

  const selected: Block[] = [];
  for (const block of blocks.slice(start)) {
    selected.push(block);
    const optionCount = mergeLabels(selected.flatMap((item) => item.lines))
      .filter((line) => LABELLED_OPTION.test(line)).length;
    if (optionCount >= choiceCount) break;
  }
  return selected.map((block) => block.html).join("");
}

// ---------------------------------------------------------------- reading docx

function preserveExplicitRunFormatting(element: MammothElement): MammothElement {
  const children = element.children?.map(preserveExplicitRunFormatting);
  const transformed = children ? { ...element, children } : { ...element };

  if (
    transformed.type === "run" &&
    (transformed.styleId?.toLowerCase() === "strong" ||
      transformed.styleName?.toLowerCase() === "strong") &&
    !transformed.isBold
  ) {
    transformed.styleId = null;
    transformed.styleName = null;
  }

  return transformed;
}

async function readBlocks(file: File): Promise<Block[]> {
  const arrayBuffer = await file.arrayBuffer();
  const { value } = await mammoth.convertToHtml(
    { arrayBuffer },
    {
      transformDocument: preserveExplicitRunFormatting,
      styleMap: ["highlight => mark"],
    }
  );
  const html = await preserveDocxTextColors(value, arrayBuffer);
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, "text/html");

  return Array.from(doc.body.children).map((el) => {
    const isTable = el.tagName === "TABLE";
    const copy = el.cloneNode(true) as Element;
    copy.querySelectorAll("br").forEach((br) => br.replaceWith(" "));
    const cellSelector = isTable ? "td,th" : el.matches("ul,ol") ? "li" : null;
    const parts = cellSelector
      ? Array.from(copy.querySelectorAll(cellSelector)).map((c) => c.textContent)
      : [copy.textContent];
    return { html: el.outerHTML, isTable, lines: parts.map(clean).filter(Boolean) };
  });
}

export async function extractReadingDocxData(file: File): Promise<ExtractedReadingDocx> {
  const blocks = await readBlocks(file);
  const firstHeader = blocks.findIndex((block) => headerOf(block) !== null);
  const preface = firstHeader >= 0 ? blocks.slice(0, firstHeader) : blocks;
  const nonEmpty = preface.map((block, index) => ({ block, index })).filter(({ block }) => block.lines.length > 0);
  const lastIntro = nonEmpty
    .filter(({ block }) => /reading\s+passage|^(you should spend|read the text|answer questions?)/i.test(block.lines[0]))
    .reduce((max, { index }) => Math.max(max, index), -1);
  const titleEntry = nonEmpty.find(({ index }) => index > lastIntro);
  const passageHeadingBlocks = titleEntry ? [titleEntry.block] : [];
  if (titleEntry) {
    for (const entry of nonEmpty.filter(({ index }) => index > titleEntry.index)) {
      if (!isFormattedPassageHeading(entry.block)) break;
      passageHeadingBlocks.push(entry.block);
    }
  }
  const passageHeadingSet = new Set(passageHeadingBlocks);
  let tableIndex = 0;
  let imageIndex = 0;
  const tables: ExtractedReadingDocx["tables"] = [];
  const images: ExtractedReadingDocx["images"] = [];

  const text = blocks
    .map((block) => {
      if (passageHeadingSet.has(block)) return "";
      let text = block.lines.join("\n");
      if (block.isTable) {
        const doc = new DOMParser().parseFromString(block.html, "text/html");
        text = Array.from(doc.querySelectorAll("tr"))
          .map((row) => Array.from(row.querySelectorAll("th,td")).map((cell) => clean(cell.textContent)).join(" | "))
          .filter(Boolean)
          .join("\n");
        tableIndex += 1;
        tables.push({ index: tableIndex, html: block.html, text });
      }

      const marker = block.isTable ? `[[TABLE ${tableIndex}]]\n` : "";
      let imageMarkers = "";
      if (!block.isTable) {
        const doc = new DOMParser().parseFromString(block.html, "text/html");
        imageMarkers = Array.from(doc.querySelectorAll("img")).map((image) => {
          imageIndex += 1;
          images.push({ index: imageIndex, html: image.outerHTML });
          return `[[IMAGE ${imageIndex}]]`;
        }).join("\n");
      }
      return [marker.trimEnd(), text, imageMarkers].filter(Boolean).join("\n");
    })
    .filter(Boolean)
    .join("\n");

  return {
    text,
    documentHtml: blocks.map((block) => block.html).join(""),
    passageTitle: titleEntry?.block.lines.join(" ") ?? "",
    passageTitleHtml: passageHeadingBlocks.map((block) => block.html).join(""),
    tables,
    images,
  };
}

export async function extractReadingDocxText(file: File): Promise<string> {
  return (await extractReadingDocxData(file)).text;
}

export function formatDocxTableForQuestions(html: string, questionNumbers: number[]): string {
  if (!questionNumbers.length) return html;
  const numbers = [...questionNumbers].sort((a, b) => a - b);
  const sequence = { next: numbers[0] };
  const transformed = transformFillBlankHtml(html, numbers[0], numbers[numbers.length - 1], sequence);
  const doc = new DOMParser().parseFromString(`<body>${transformed}</body>`, "text/html");
  const table = doc.body.querySelector("table");
  if (!table) return transformed;

  table.classList.add("docx-import-table");
  table.style.borderCollapse = "collapse";
  table.querySelectorAll("td,th").forEach((cell) => {
    const element = cell as HTMLElement;
    if (!element.style.border) element.style.border = "1px solid #555";
    if (!element.style.padding) element.style.padding = "4px 8px";
    element.style.verticalAlign = "middle";
  });

  return doc.body.innerHTML;
}

export function restoreDocxImages(
  passageHtml: string,
  images: ExtractedReadingDocx["images"],
  referencedImageNumbers: number[]
): { passageHtml: string; warnings: string[] } {
  const referenced = [...new Set(referencedImageNumbers)];
  const warnings: string[] = [];
  let result = passageHtml;

  for (const index of referenced) {
    const image = images.find((item) => item.index === index);
    if (!image) {
      warnings.push(`AI referenced image ${index}, but it could not be found in the Word file.`);
      continue;
    }

    const marker = `[[IMAGE ${index}]]`;
    const doc = new DOMParser().parseFromString(`<body>${image.html}</body>`, "text/html");
    const element = doc.body.querySelector("img");
    if (!element) {
      warnings.push(`Image ${index} from the Word file could not be restored.`);
      continue;
    }
    if (!element.style.maxWidth) element.style.maxWidth = "100%";
    if (!element.style.height) element.style.height = "auto";
    const imageHtml = element.outerHTML;
    if (result.includes(marker)) {
      result = result.split(marker).join(imageHtml);
    } else {
      result += `<p>${imageHtml}</p>`;
      warnings.push(`Image ${index} was added at the end of the passage because AI did not return its original position.`);
    }
  }

  result = result.replace(/\[\[IMAGE\s+\d+\]\]/g, "");
  return { passageHtml: result, warnings };
}

function normalizedText(text: string): { value: string; ranges: { start: number; end: number }[] } {
  let value = "";
  const ranges: { start: number; end: number }[] = [];
  for (let index = 0; index < text.length; index++) {
    if (/\s/.test(text[index])) {
      if (value.length > 0 && value[value.length - 1] !== " ") {
        value += " ";
        ranges.push({ start: index, end: index + 1 });
      } else if (value.length > 0) {
        ranges[ranges.length - 1].end = index + 1;
      }
    } else {
      value += text[index];
      ranges.push({ start: index, end: index + 1 });
    }
  }
  if (value.endsWith(" ")) {
    value = value.slice(0, -1);
    ranges.pop();
  }
  return { value, ranges };
}

function wrapTextRange(
  root: Element,
  start: number,
  end: number,
  formatting: TextFormatting
) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  while (walker.nextNode()) nodes.push(walker.currentNode as Text);

  let offset = 0;
  for (const node of nodes) {
    const nodeStart = offset;
    const nodeEnd = nodeStart + node.length;
    offset = nodeEnd;
    if (nodeEnd <= start || nodeStart >= end) continue;

    const from = Math.max(0, start - nodeStart);
    const to = Math.min(node.length, end - nodeStart);
    const selected = node.splitText(from);
    selected.splitText(to - from);
    const wrapper = formatting.backgroundColor
      ? document.createElement("mark")
      : document.createElement("span");
    if (formatting.color) wrapper.style.color = formatting.color;
    if (formatting.backgroundColor) {
      wrapper.style.setProperty("background-color", formatting.backgroundColor, "important");
    }
    selected.parentNode?.replaceChild(wrapper, selected);
    wrapper.appendChild(selected);
  }
}

function docxHighlightColor(value: string | null): string | null {
  if (!value || value.toLowerCase() === "none") return null;
  if (/^[0-9a-f]{6}$/i.test(value)) return `#${value}`;

  const colors: Record<string, string> = {
    black: "#000000",
    blue: "#0000FF",
    cyan: "#00FFFF",
    darkBlue: "#000080",
    darkCyan: "#008080",
    darkGray: "#808080",
    darkGreen: "#008000",
    darkMagenta: "#800080",
    darkRed: "#800000",
    darkYellow: "#808000",
    green: "#00FF00",
    lightGray: "#C0C0C0",
    magenta: "#FF00FF",
    red: "#FF0000",
    white: "#FFFFFF",
    yellow: "#FFFF00",
  };
  return colors[value] ?? null;
}

async function preserveDocxTextColors(html: string, arrayBuffer: ArrayBuffer): Promise<string> {
  const zip = await JSZip.loadAsync(arrayBuffer);
  const documentXml = await zip.file("word/document.xml")?.async("string");
  if (!documentXml) throw new Error("The Word document does not contain document.xml.");

  const source = new DOMParser().parseFromString(documentXml, "application/xml");
  const sourceParagraphs = Array.from(
    source.getElementsByTagNameNS("http://schemas.openxmlformats.org/wordprocessingml/2006/main", "p")
  );
  const result = new DOMParser().parseFromString(`<body>${html}</body>`, "text/html");
  const outputParagraphs = Array.from(result.body.querySelectorAll("p"));
  const wNamespace = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
  let outputParagraphIndex = 0;

  sourceParagraphs.forEach((sourceParagraph) => {
    const sourceCharacters: { character: string; formatting: TextFormatting }[] = [];
    Array.from(sourceParagraph.getElementsByTagNameNS(wNamespace, "r")).forEach((run) => {
      const properties = run.getElementsByTagNameNS(wNamespace, "rPr")[0];
      const colorElement = properties?.getElementsByTagNameNS(wNamespace, "color")[0];
      const rawColor = colorElement?.getAttributeNS(wNamespace, "val") ??
        colorElement?.getAttribute("w:val");
      const color = rawColor && /^[0-9a-f]{6}$/i.test(rawColor) ? `#${rawColor}` : null;
      const highlightElement = properties?.getElementsByTagNameNS(wNamespace, "highlight")[0];
      const shadingElement = properties?.getElementsByTagNameNS(wNamespace, "shd")[0];
      const rawHighlight = highlightElement?.getAttributeNS(wNamespace, "val") ??
        highlightElement?.getAttribute("w:val") ??
        shadingElement?.getAttributeNS(wNamespace, "fill") ??
        shadingElement?.getAttribute("w:fill") ?? null;
      const backgroundColor = docxHighlightColor(rawHighlight);
      const formatting = { color, backgroundColor };
      const text = Array.from(run.getElementsByTagNameNS(wNamespace, "t"))
        .map((textNode) => textNode.textContent ?? "")
        .join("");
      for (const character of text) sourceCharacters.push({ character, formatting });
    });

    const sourceText = normalizedText(sourceCharacters.map(({ character }) => character).join(""));
    if (!sourceText.value) return;

    let outputParagraph: Element | undefined;
    let outputText: ReturnType<typeof normalizedText> | undefined;
    const matchIndex = outputParagraphs.findIndex((candidate, index) =>
      index >= outputParagraphIndex &&
      normalizedText(candidate.textContent ?? "").value === sourceText.value
    );
    if (matchIndex >= 0) {
      outputParagraph = outputParagraphs[matchIndex];
      outputText = normalizedText(outputParagraph.textContent ?? "");
      outputParagraphIndex = matchIndex + 1;
    }
    if (!outputParagraph || !outputText) return;

    const ranges: ColoredTextRange[] = [];
    sourceText.ranges.forEach((sourceRange, index) => {
      const formatting = sourceCharacters[sourceRange.start]?.formatting;
      if (!formatting?.color && !formatting?.backgroundColor) return;
      const outputRange = outputText.ranges[index];
      const previous = ranges[ranges.length - 1];
      if (
        previous?.color === formatting.color &&
        previous.backgroundColor === formatting.backgroundColor &&
        previous.end === outputRange.start
      ) {
        previous.end = outputRange.end;
      } else {
        ranges.push({
          start: outputRange.start,
          end: outputRange.end,
          color: formatting.color ?? undefined,
          backgroundColor: formatting.backgroundColor ?? undefined,
        });
      }
    });
    ranges.reverse().forEach(({ start, end, color, backgroundColor }) =>
      wrapTextRange(outputParagraph, start, end, { color: color ?? null, backgroundColor: backgroundColor ?? null })
    );
  });

  return result.body.innerHTML;
}

function headerOf(block: Block): GroupHeader | null {
  const first = block.lines[0];
  const m = first?.match(GROUP_HEADER);
  if (!m) return null;
  const rest = clean(m[3]);
  return {
    start: Number(m[1]),
    end: m[2] ? Number(m[2]) : Number(m[1]),
    rest,
    label: clean(first.slice(0, first.length - m[3].length)).replace(/[:.,\s]+$/, ""),
  };
}

// ------------------------------------------------------------------- answer key

/** "27 I — loans 28 G — x 36 YES 37 NOT GIVEN" on a single line -> [[27, "I — loans"], ...] */
function splitInlineAnswers(line: string): [number, string][] | null {
  const starts = Array.from(
    line.matchAll(/(?<![\d.])(\d{1,3})\s+(?=(?:[A-J]\s*[—–-]\s|(?:YES|NO|NOT GIVEN|TRUE|FALSE|NG)\b))/gi)
  );
  if (starts.length < 2 || starts[0].index !== 0) return null;
  return starts.map((m, i) => {
    const from = (m.index ?? 0) + m[0].length;
    const to = starts[i + 1]?.index ?? line.length;
    return [Number(m[1]), clean(line.slice(from, to))] as [number, string];
  });
}

function parseKey(blocks: Block[]): { answers: AnswerKey; title: string; explanation: string } {
  const answers: AnswerKey = new Map();
  const set = (n: number, v: string, replace = false) => {
    if (v && (replace || !answers.has(n))) answers.set(n, clean(v));
  };

  const ingest = (n1: number, n2: number | null, raw: string) => {
    const v = raw.replace(/^answers?(?:\s*key)?\s*[:\-]?\s*/i, "").trim();
    if (n2 !== null && n2 > n1 && n2 - n1 < 10) {
      const items = v.split(/\s*(?:,|&|\band\b|\/)\s*|\s+/).filter(Boolean);
      if (items.length === n2 - n1 + 1) {
        items.forEach((item, i) => set(n1 + i, item));
        return;
      }
    }
    set(n1, v);
  };

  const ingestNumberedCells = (raw: string) => {
    const entries = Array.from(raw.matchAll(/(\d{1,3})[.)]\s*/g));
    entries.forEach((entry, index) => {
      const number = Number(entry[1]);
      const answerStart = (entry.index ?? 0) + entry[0].length;
      const answerEnd = entries[index + 1]?.index ?? raw.length;
      const answer = raw.slice(answerStart, answerEnd).trim();
      if (answer) set(number, answer);
    });
  };

  for (let index = 0; index < blocks.length; index++) {
    const block = blocks[index];
    if (block.isTable) continue;
    for (const line of block.lines) {
      const detail = line.match(/^\s*(\d{1,3})\b.*?\banswer\s*key\s*[:\-]\s*(.+)$/i);
      if (!detail) continue;
      const number = Number(detail[1]);
      const answer = clean(detail[2]);
      set(number, answer, true);
    }
  }

  const summaryPattern = /(\d{1,3})\s+(?=[ivxlcdm]{1,6}\s*[.)]|[a-h]\s*[.)]|[a-z])/gi;
  const ingestSummary = (raw: string) => {
    const text = raw.replace(/^\s*answer\s*keys?\s*[|:–-]?\s*/i, "").trim();
    const entries = Array.from(text.matchAll(summaryPattern));
    entries.forEach((entry, index) => {
      const number = Number(entry[1]);
      const valueStart = (entry.index ?? 0) + entry[0].length;
      const valueEnd = entries[index + 1]?.index ?? text.length;
      const answer = text.slice(valueStart, valueEnd).replace(/^[|:–-]\s*/, "").trim();
      if (answer) set(number, answer);
    });
  };

  for (const block of blocks) {
    if (block.isTable) {
      block.lines.forEach((cell, i) => {
        if (/^\d{1,3}$/.test(cell) && block.lines[i + 1] && !/^\d{1,3}$/.test(block.lines[i + 1])) {
          ingest(Number(cell), null, block.lines[i + 1]);
        }
        ingestNumberedCells(cell);
        ingestSummary(cell);
      });
      continue;
    }
    for (const line of block.lines) {
      if (/^\s*\d{1,3}\b.*?\banswer\s*key\s*[:\-]/i.test(line)) continue;
      const inline = splitInlineAnswers(line);
      if (inline) {
        inline.forEach(([number, value]) => set(number, value));
        continue;
      }
      if (/answer\s*keys?\b/i.test(line)) ingestSummary(line);
      if (Array.from(line.matchAll(/\d{1,3}[.)]\s*/g)).length > 1) {
        ingestNumberedCells(line);
        continue;
      }
      const m = line.match(/^(\d{1,3})(?:\s*[-–&,]\s*(\d{1,3}))?\s*[.):\-–]?\s+(.+)$/);
      if (m) ingest(Number(m[1]), m[2] ? Number(m[2]) : null, m[3]);
    }
  }

  const firstLine = blocks.flatMap((b) => b.lines)[0] ?? "";
  const t = firstLine.match(/^[^:\d][^:]{0,24}:\s*(.+)$/);
  return {
    answers,
    title: t ? clean(t[1]) : "",
    explanation: blocks.map((block) => block.html).join(""),
  };
}

// ---------------------------------------------------------------------- helpers

function isItemLine(line: string, start: number, end: number): boolean {
  if (/^list of\b/i.test(line) || LONE_LETTER.test(line) || LABELLED_OPTION.test(line)) return true;
  if (new RegExp(BLANK_RUN).test(line)) return true;
  const m = line.match(/^(\d{1,3})[.)]?(?:\s|$)/);
  return !!m && Number(m[1]) >= start && Number(m[1]) <= end;
}

/** Heading + any instruction text that precedes the first question item. */
function splitInstruction(
  blocks: Block[],
  hdr: GroupHeader,
  cue?: RegExp
): { instruction: string; rest: Block[] } {
  const lines: string[] = [];
  let i = 1;
  for (; i < blocks.length; i++) {
    const b = blocks[i];
    if (b.lines.length === 0) continue;
    if (cue ? !cue.test(b.lines[0]) : b.isTable || b.lines.some((l) => isItemLine(l, hdr.start, hdr.end))) break;
    lines.push(...b.lines);
  }
  return {
    instruction: paragraphs([hdr.rest, ...lines].filter(Boolean)),
    rest: blocks.slice(i),
  };
}

function numberedItems(lines: string[], start: number, end: number): Map<number, string> {
  const map = new Map<number, string>();
  lines.forEach((line, i) => {
    const m = line.match(/^(\d{1,3})[.)]?(?:\s+(.*))?$/);
    if (!m) return;
    const n = Number(m[1]);
    if (n < start || n > end || map.has(n)) return;
    let text = m[2] ?? "";
    const next = lines[i + 1];
    if (!text && next && !/^\d{1,3}[.)]?$/.test(next)) text = next;
    map.set(n, text.trim());
  });
  return map;
}

/** "A." followed by its text on the next line -> "A. text". */
function mergeLabels(lines: string[]): string[] {
  const out: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const next = lines[i + 1];
    if (LONE_LETTER.test(line) && next && !LONE_LETTER.test(next)) {
      out.push(`${line.replace(/[.)]$/, "")}. ${next}`);
      i++;
    } else {
      out.push(line);
    }
  }
  return out;
}

function matchingOptions(lines: string[]): string[] {
  return mergeLabels(lines).flatMap((line) => {
    const markers = Array.from(line.matchAll(/([A-H])[.)]?\s+(?=[A-Z])/g));
    return markers.flatMap((marker, index) => {
      const start = (marker.index ?? 0) + marker[0].length;
      const end = markers[index + 1]?.index ?? line.length;
      const label = marker[1];
      const text = line.slice(start, end).trim();
      return text ? [`${label}. ${text}`] : [];
    });
  });
}

function matchingGrid(blocks: Block[], start: number, end: number) {
  for (const block of blocks) {
    if (!block.isTable) continue;
    const table = new DOMParser().parseFromString(block.html, "text/html").querySelector("table");
    if (!table) continue;
    const rows = Array.from(table.rows).map((row) =>
      Array.from(row.cells).map((cell) => clean(cell.textContent))
    );
    const header = rows.find((row) => {
      const letters = row.slice(1).filter((cell) => /^[A-H][.)]?$/.test(cell));
      return letters.length >= 3 && letters.length === row.length - 1;
    });
    if (!header) continue;

    const choices = header.slice(1).map((cell) => cell.match(/^([A-H])/)![1]);
    const questions = rows.flatMap((row) => {
      const item = row[0]?.match(/^(\d{1,3})[.)]?\s+(.+)$/);
      if (!item || row.length !== choices.length + 1) return [];
      const number = Number(item[1]);
      return number >= start && number <= end
        ? [{ number, question: item[2].trim() }]
        : [];
    });
    if (questions.length > 0) return { choices, questions };
  }
  return null;
}

function resolveChoice(value: string | undefined, choices: string[]): string {
  if (!value) return "";
  const norm = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();
  const exact = choices.find((c) => norm(c) === norm(value));
  if (exact) return exact;
  const label = (s: string) => s.match(/^([A-Za-z]+|\d+)\s*[.)]?(?:\s|$)/)?.[1]?.toLowerCase();
  const wanted = label(value);
  return wanted ? choices.find((c) => label(c) === wanted) ?? "" : "";
}

function normalizeTriState(value: string | undefined, yesNo: boolean): string | null {
  const u = (value ?? "").toUpperCase().replace(/[^A-Z ]/g, "").trim();
  if (["NG", "NOT GIVEN", "NOTGIVEN"].includes(u)) return "NOT GIVEN";
  if (yesNo) return u === "Y" || u === "YES" ? "YES" : u === "N" || u === "NO" ? "NO" : null;
  return u === "T" || u === "TRUE" ? "TRUE" : u === "F" || u === "FALSE" ? "FALSE" : null;
}

// ----------------------------------------------------------------- group builders

export type GroupKind =
  | "MATCHING_HEADER"
  | "TFNG"
  | "YNNG"
  | "MATCH_TABLE"
  | "DRAG_DROP"
  | "FILL_BLANKS"
  | "MULTI"
  | "MCQ";

export const GROUP_KIND_LABELS: Record<GroupKind, string> = {
  MATCHING_HEADER: "Matching Headings",
  TFNG: "True / False / Not Given",
  YNNG: "Yes / No / Not Given",
  MATCH_TABLE: "Matching (table of letters)",
  DRAG_DROP: "Drag & Drop (list of words)",
  FILL_BLANKS: "Fill in the blanks",
  MULTI: "Choose N letters (multi-select)",
  MCQ: "Multiple choice",
};

const DRAG_CUE = /drag\s*(?:and|&)\s*drop|using the list of (?:words|phrases|options)/;

/** Matches "A." "B." ... in sequence (starting at `firstLetter`) inside one line. */
function labelledChain(line: string, firstLetter: string) {
  const out: { letter: string; at: number; textAt: number }[] = [];
  let expected = firstLetter;
  for (const m of line.matchAll(/(?:^|\s|(?<=[a-z]))([A-J])[.)]\s*(?=\S)/g)) {
    if (m[1] !== expected) continue;
    const index = m.index ?? 0;
    out.push({ letter: m[1], at: index + (m[0].length - m[0].trimStart().length), textAt: index + m[0].length });
    expected = String.fromCharCode(expected.charCodeAt(0) + 1);
  }
  return out;
}

/** Lettered words/phrases for drag & drop, possibly many on one line: "A. foo   B. bar". */
function dragOptions(lines: string[]): string[] {
  const out: string[] = [];
  for (const line of mergeLabels(lines)) {
    const chain = labelledChain(line, String.fromCharCode(65 + out.length));
    chain.forEach((item, i) => {
      const text = line.slice(item.textAt, chain[i + 1]?.at ?? line.length).trim();
      if (text) out.push(`${item.letter}. ${text}`);
    });
  }
  return out.length >= 2 ? out : [];
}

/** "A. x B. y C. z" on one line -> separate lines. */
function expandInlineOptions(lines: string[]): string[] {
  return lines.flatMap((line) => {
    const chain = labelledChain(line, "A");
    if (chain.length < 2) return [line];
    const parts = chain.map((item, i) => `${item.letter}. ${line.slice(item.textAt, chain[i + 1]?.at ?? line.length).trim()}`);
    const prefix = line.slice(0, chain[0].at).trim();
    return prefix ? [prefix, ...parts] : parts;
  });
}

function detectKind(blocks: Block[]): GroupKind | null {
  const hdr = headerOf(blocks[0])!;
  const lines = blocks.flatMap((b) => b.lines);
  const instructionText = clean([hdr.rest, ...lines.slice(1, 6)].join(" ")).toLowerCase();

  if (lines.some((l) => /^list of headings/i.test(l))) return "MATCHING_HEADER";
  if (/not given/.test(instructionText)) {
    return /\byes\b/.test(instructionText) && /\bno\b/.test(instructionText) ? "YNNG" : "TFNG";
  }

  const listAt = lines.findIndex((l) => /^list of\b/i.test(l));
  const grid = matchingGrid(blocks, hdr.start, hdr.end);
  const hasDottedBlanks = lines.some((line) => new RegExp(BLANK_RUN).test(line));
  const matchingPrompt = clean([
    hdr.rest,
    ...(listAt >= 0 ? lines.slice(0, listAt) : lines.slice(0, 6)),
  ].join(" "));
  const isMatching = /\bmatch(?:es|ed|ing)?\b/i.test(matchingPrompt);

  if (grid && listAt >= 0 && isMatching) return "MATCH_TABLE";
  if (DRAG_CUE.test(instructionText) && dragOptions(lines).length > 0) return "DRAG_DROP";
  if (listAt >= 0 && isMatching && (hasDottedBlanks || !grid)) return "DRAG_DROP";
  if (hasDottedBlanks) return "FILL_BLANKS";

  const tableLetters = blocks.some((b) => b.isTable && b.lines.filter((l) => /^[A-H]$/.test(l)).length >= 3);
  if (listAt >= 0 || tableLetters) return "MATCH_TABLE";

  const optionLines = expandInlineOptions(mergeLabels(lines));
  if (optionLines.some((l) => LABELLED_OPTION.test(l))) {
    return /choose\s+(two|three|four|2|3|4)\b/.test(instructionText) ? "MULTI" : "MCQ";
  }
  return null;
}

export interface DetectedGroup {
  start: number;
  end: number;
  /** Heading + the first few lines of the group, for the user to recognise it. */
  preview: string;
  detected: GroupKind | null;
}

function chunkQuestionBlocks(questionBlocks: Block[]): { firstHeader: number; chunks: Block[][] } {
  const firstHeader = questionBlocks.findIndex((b) => headerOf(b) !== null);
  const chunks: Block[][] = [];
  if (firstHeader >= 0) {
    for (const block of questionBlocks.slice(firstHeader)) {
      if (headerOf(block)) chunks.push([block]);
      else chunks[chunks.length - 1].push(block);
    }
  }
  return { firstHeader, chunks };
}

function detectPartNumber(questionBlocks: Block[], firstHeader: number, startQuestion: number | null): number | null {
  const preface = firstHeader >= 0 ? questionBlocks.slice(0, firstHeader) : questionBlocks;
  for (const block of preface) {
    const m = block.lines[0]?.match(/reading\s+(?:passage|part|section)\s+(\d)/i);
    if (m) return Number(m[1]);
  }
  if (startQuestion === null) return null;
  return startQuestion >= 27 ? 3 : startQuestion >= 14 ? 2 : 1;
}

export interface ReadingDocxAnalysis {
  partNumber: number | null;
  groups: DetectedGroup[];
}

/** First pass: find the part and the question groups, with a best guess of each group's type. */
export async function analyzeReadingDocx(questionFile: File): Promise<ReadingDocxAnalysis> {
  const questionBlocks = await readBlocks(questionFile);
  const { firstHeader, chunks } = chunkQuestionBlocks(questionBlocks);
  const startQuestion = chunks.length ? headerOf(chunks[0][0])!.start : null;
  return {
    partNumber: detectPartNumber(questionBlocks, firstHeader, startQuestion),
    groups: chunks.map((chunk) => {
      const hdr = headerOf(chunk[0])!;
      const preview = clean(
        [hdr.label, hdr.rest, ...chunk.slice(1).flatMap((b) => b.lines)].filter(Boolean).join(" ")
      );
      return {
        start: hdr.start,
        end: hdr.end,
        preview: preview.length > 220 ? `${preview.slice(0, 220)}…` : preview,
        detected: detectKind(chunk),
      };
    }),
  };
}

function buildGroup(
  blocks: Block[],
  key: AnswerKey,
  warnings: string[],
  forced?: GroupKind
): QuestionGroup | null {
  const hdr = headerOf(blocks[0])!;
  const { start, end } = hdr;
  const where = `Questions ${start}–${end}`;
  const lines = blocks.flatMap((b) => b.lines);
  const head = splitInstruction(blocks, hdr);
  const instructionText = clean([hdr.rest, ...lines.slice(1, 6)].join(" ")).toLowerCase();
  const missing = (n: number) => warnings.push(`${where}: no answer found in key for question ${n}`);
  const detected = detectKind(blocks);
  const kind = forced ?? detected;

  // --- List of Headings
  const headingsAt = lines.findIndex((l) => /^list of headings/i.test(l));
  if (kind === "MATCHING_HEADER") {
    const headingBlock = blocks.find((block) =>
      block.lines.some((line) => /^list of headings/i.test(line))
    );
    const choices = mergeLabels(lines.slice(headingsAt + 1)).filter((l) =>
      /^(?:[ivxlcdm]{1,6}|\d{1,2}|[A-Z])[.)]\s*\S/i.test(l)
    );
    const questions = range(start, end).map((n) => {
      const answer = resolveChoice(key.get(n), choices);
      if (!answer) key.has(n) ? warnings.push(`${where}: answer "${key.get(n)}" for ${n} doesn't match any heading`) : missing(n);
      return { number: n, type: "MATCHING_HEADER", question: "", answer };
    });
    const instruction = headingBlock
      ? `${head.instruction}${headingBlock.html}`
      : head.instruction;
    return { type: "MATCHING_HEADER", instruction, choices, paragraph: "", questions } as unknown as QuestionGroup;
  }

  // --- TRUE/FALSE/NOT GIVEN and YES/NO/NOT GIVEN
  if (kind === "TFNG" || kind === "YNNG") {
    const yesNo = kind === "YNNG";
    const items = numberedItems(lines, start, end);
    const questions = range(start, end).map((n) => {
      const answer = normalizeTriState(key.get(n), yesNo);
      if (!answer) key.has(n) ? warnings.push(`${where}: unrecognised answer "${key.get(n)}" for ${n}`) : missing(n);
      if (!items.get(n)) warnings.push(`${where}: statement for question ${n} not found`);
      return { number: n, question: items.get(n) ?? "", answer: answer ?? "NOT GIVEN" };
    });
    return { type: yesNo ? "YNNG" : "TFNG", instruction: head.instruction, questions } as unknown as QuestionGroup;
  }

  const listAt = lines.findIndex((l) => /^list of\b/i.test(l));
  const listBlockIndex = blocks.findIndex((block) =>
    block.lines.some((line) => /^list of\b/i.test(line))
  );
  const listOptions = listAt >= 0 ? matchingOptions(lines.slice(listAt)) : [];
  const grid = matchingGrid(blocks, start, end);
  const hasDottedBlanks = lines.some((line) => new RegExp(BLANK_RUN).test(line));
  const matchingPrompt = clean([
    hdr.rest,
    ...(listAt >= 0 ? lines.slice(0, listAt) : lines.slice(0, 6)),
  ].join(" "));

  // Matrix-style matching tables are answered by selecting a column per row.
  const gridMatching = !!grid && listAt >= 0 && /\bmatch(?:es|ed|ing)?\b/i.test(matchingPrompt);
  if (kind === "MATCH_TABLE" && grid && (gridMatching || (forced && detected !== "MATCH_TABLE"))) {
    const choiceBlock = blocks.find((block) =>
      block.lines.some((line) => /^list of\b/i.test(line))
    );
    const questions = range(start, end).map((number) => {
      const item = grid.questions.find((question) => question.number === number);
      const answer = resolveChoice(key.get(number), grid.choices);
      if (!item) warnings.push(`${where}: statement for question ${number} not found`);
      if (!answer) key.has(number) ? warnings.push(`${where}: unrecognised answer "${key.get(number)}" for ${number}`) : missing(number);
      return {
        number,
        type: "MATCH_TABLE",
        question: item?.question ?? "",
        answer,
      };
    });
    return {
      type: "MATCH_TABLE",
      instruction: head.instruction,
      choices: grid.choices,
      imgContent: choiceBlock?.html ?? "",
      questions,
    } as unknown as QuestionGroup;
  }

  // An explicit matching prompt with lettered choices and text blanks is drag-and-drop.
  if (kind === "DRAG_DROP") {
    const choices = listOptions.length > 0 ? listOptions : dragOptions(lines);
    if (choices.length === 0) warnings.push(`${where}: could not read the lettered matching choices`);
    // Without a "List of ..." legend, only the instruction sentence precedes the passage; a title
    // such as "Tourism – an ideal export?" belongs to the paragraph.
    const body = listAt >= 0
      ? splitInstruction(blocks, hdr)
      : splitInstruction(blocks, hdr, /^(complete|choose|use |using|write|answer|fill|drag|look at|from the|do not|you may|in boxes)/i);
    const instruction = listAt >= 0 ? head.instruction : body.instruction;
    let removeFollowingOptionText = false;
    const paragraphBlocks = body.rest.filter((block) => {
      const blockIndex = blocks.indexOf(block);
      if (blockIndex === listBlockIndex || block.lines.some((line) => /^list of\b/i.test(line))) {
        removeFollowingOptionText = false;
        return false;
      }

      const isQuestionItem = block.lines.some((line) => {
        const item = line.match(/^(\d{1,3})[.)]?(?:\s|$)/);
        return item && Number(item[1]) >= start && Number(item[1]) <= end;
      });
      if (isQuestionItem) {
        removeFollowingOptionText = false;
        return true;
      }
      if (removeFollowingOptionText) {
        removeFollowingOptionText = false;
        return false;
      }

      const isLetterTable = blockIndex > listBlockIndex && block.isTable &&
        block.lines.some((line) => /^[A-H][.)]?(?:\s|$)/.test(line));
      if (isLetterTable) return false;

      const isOptionBlock = block.lines.length > 0 &&
        block.lines.every((line) =>
          // Un-punctuated "A word" is only an option inside a "List of ..." legend; otherwise it
          // could be an ordinary sentence starting with "A " (e.g. "A developing country ...").
          (listAt >= 0 ? MATCHING_OPTION.test(line) : LABELLED_OPTION.test(line)) || LONE_LETTER.test(line));
      if (isOptionBlock) {
        removeFollowingOptionText = block.lines.some((line) => LONE_LETTER.test(line));
        return false;
      }
      return true;
    });
    const sequence = { next: start };
    const formattedParagraph = paragraphBlocks
      .map((block) => transformFillBlankHtml(block.html, start, end, sequence))
      .join("");
    const questions = range(start, end).map((n) => {
      if (!formattedParagraph.includes(`{${n}}`)) warnings.push(`${where}: no blank found for question ${n}`);
      const answer = resolveChoice(key.get(n), choices);
      if (!answer) key.has(n)
        ? warnings.push(`${where}: unrecognised answer "${key.get(n)}" for ${n}`)
        : missing(n);
      return { number: n, type: "DRAG_DROP", question: "", answer };
    });
    return {
      type: "DRAG_DROP",
      instruction,
      choices,
      paragraph: formattedParagraph,
      questions,
    } as unknown as QuestionGroup;
  }

  // --- Completion with dotted blanks
  if (kind === "FILL_BLANKS") {
    const cue = /^(complete|write|choose|no more than|use |answer|fill|look at|the (?:notes|sentences|summary|table|diagram|flow|text)|from the|do not|you may|in boxes)/i;
    const body = splitInstruction(blocks, hdr, cue);
    const sequence = { next: start };
    const paragraph = body.rest
      .map((block) => transformFillBlankHtml(block.html, start, end, sequence))
      .join("");
    const questions = range(start, end).map((n) => {
      if (!paragraph.includes(`{${n}}`)) warnings.push(`${where}: no blank found for question ${n}`);
      const answers = (key.get(n) ?? "").split(/\s*\/\s*/).filter(Boolean);
      if (answers.length === 0) missing(n);
      return { number: n, type: "FILL_BLANKS", answer: answers.length ? answers : [""] };
    });
    return { type: "FILL_BLANKS", instruction: body.instruction, paragraph, questions } as unknown as QuestionGroup;
  }

  // --- Matching with a table of letters (and an optional "List of ..." legend)
  const tableLetters = blocks.some((b) => b.isTable && b.lines.filter((l) => /^[A-H]$/.test(l)).length >= 3);
  if (kind === "MATCH_TABLE") {
    const legend = listAt >= 0 ? mergeLabels(lines.slice(listAt + 1)).filter((l) => LABELLED_OPTION.test(l)) : [];
    let choices = legend.map((l) => l.charAt(0).toUpperCase());
    if (choices.length === 0) {
      choices = Array.from(new Set(lines.filter((l) => /^[A-H]$/.test(l))));
    }
    if (choices.length === 0) {
      choices = ["A", "B", "C", "D"];
      warnings.push(`${where}: could not read the A–D columns, defaulted to A, B, C, D`);
    }
    const items = numberedItems(listAt >= 0 ? lines.slice(0, listAt) : lines, start, end);
    const questions = range(start, end).map((n) => {
      const letter = (key.get(n) ?? "").match(/^([A-Ha-h])\b/)?.[1]?.toUpperCase() ?? "";
      if (!letter || !choices.includes(letter)) key.has(n) ? warnings.push(`${where}: unrecognised answer "${key.get(n)}" for ${n}`) : missing(n);
      if (!items.get(n)) warnings.push(`${where}: statement for question ${n} not found`);
      return { number: n, type: "MATCH_TABLE", question: items.get(n) ?? "", answer: choices.includes(letter) ? letter : "" };
    });
    const imgContent = listAt >= 0 ? originalChoiceListHtml(blocks, lines[listAt], legend.length) : "";
    return { type: "MATCH_TABLE", instruction: head.instruction, choices, imgContent, questions } as unknown as QuestionGroup;
  }

  // --- Choose N letters
  const optionLines = expandInlineOptions(mergeLabels(lines));
  if (kind === "MULTI" && optionLines.some((l) => LABELLED_OPTION.test(l))) {
    const options = optionLines.map((l) => l.match(LABELLED_OPTION)).filter((m): m is RegExpMatchArray => !!m);
    const letters = range(start, end).flatMap((n) => (key.get(n) ?? "").toUpperCase().match(/\b[A-H]\b/g) ?? []);
    const answer = Array.from(new Set(letters)).map((L) => options.find((m) => m[1] === L)?.[2] ?? "").filter(Boolean);
    if (answer.length !== end - start + 1) warnings.push(`${where}: expected ${end - start + 1} answers, found ${answer.length}`);
    return {
      type: "MULTI",
      instruction: head.instruction,
      questions: [{ number: start, type: "MULTI", question: "", options: options.map((m) => m[2]), answer }],
    } as unknown as QuestionGroup;
  }

  // --- Multiple choice
  if (kind === "MCQ" && optionLines.some((l) => LABELLED_OPTION.test(l))) {
    const qs: { number: number; question: string; options: string[]; letters: string[] }[] = [];
    for (const line of optionLines.slice(optionLines.findIndex((l) => isItemLine(l, start, end)))) {
      const numbered = line.match(/^(\d{1,3})[.)]?\s+(.+)$/);
      const opt = line.match(LABELLED_OPTION);
      const cur = qs[qs.length - 1];
      if (numbered && Number(numbered[1]) >= start && Number(numbered[1]) <= end) {
        qs.push({ number: Number(numbered[1]), question: numbered[2], options: [], letters: [] });
      } else if (opt && cur) {
        cur.options.push(opt[2]);
        cur.letters.push(opt[1]);
      } else if (cur && cur.options.length === 0) {
        cur.question += ` ${line}`;
      }
    }
    if (qs.length > 0) {
      const questions = qs.map((q) => {
        const raw = key.get(q.number) ?? "";
        const idx = q.letters.indexOf((raw.match(/^([A-Ha-h])\b/)?.[1] ?? "").toUpperCase());
        const byText = q.options.findIndex((o) => o.toLowerCase() === raw.toLowerCase());
        const pick = idx >= 0 ? idx : byText;
        if (pick < 0) raw ? warnings.push(`${where}: unrecognised answer "${raw}" for ${q.number}`) : missing(q.number);
        return { number: q.number, type: "MCQ", question: q.question, options: q.options, answer: pick >= 0 ? q.options[pick] : "" };
      });
      return { type: "MCQ", instruction: head.instruction, questions } as unknown as QuestionGroup;
    }
  }

  warnings.push(`${where}: question type not recognised – please add this group manually`);
  return null;
}

// ------------------------------------------------------------------- entry point

export interface ParseOverrides {
  /** Part confirmed by the user. */
  partNumber?: number | null;
  /** Question type confirmed by the user for each group, in document order. */
  kinds?: (GroupKind | null)[];
}

export async function parseReadingDocx(
  questionFile: File,
  keyFile: File,
  overrides: ParseOverrides = {}
): Promise<ParsedReadingTest> {
  const [questionBlocks, keyBlocks] = await Promise.all([readBlocks(questionFile), readBlocks(keyFile)]);
  const warnings: string[] = [];
  const key = parseKey(keyBlocks);
  if (key.answers.size === 0) {
    warnings.push(
      "No answers were found. Check that the answer key contains editable text; answers embedded only in images cannot be read."
    );
  }

  const firstHeader = questionBlocks.findIndex((b) => headerOf(b) !== null);
  const preface = firstHeader >= 0 ? questionBlocks.slice(0, firstHeader) : questionBlocks;
  if (firstHeader < 0) warnings.push('No "Questions x–y" heading found – only the passage was imported.');

  // Title / part number / passage
  const nonEmpty = preface.map((b, i) => ({ b, i })).filter(({ b }) => b.lines.length > 0);
  const firstStart = firstHeader >= 0 ? headerOf(questionBlocks[firstHeader])!.start : null;
  const partNumber =
    overrides.partNumber !== undefined
      ? overrides.partNumber
      : detectPartNumber(questionBlocks, firstHeader, firstStart);
  const lastIntro = nonEmpty
    .filter(({ b }) => /reading\s+passage|^(you should spend|read the text|answer questions?)/i.test(b.lines[0]))
    .reduce((max, { i }) => Math.max(max, i), -1);
  const titleBlock = nonEmpty.find(({ i }) => i > lastIntro);
  const title = titleBlock ? titleBlock.b.lines.join(" ") : key.title;
  const passageBlocks = preface
    .slice(titleBlock ? titleBlock.i + 1 : 0)
    .filter((b) => !(b.lines.length === 0 && !/<img/i.test(b.html)));

  // Question groups
  const groups: QuestionGroup[] = [];
  let startQuestionNumber: number | null = null;
  if (firstHeader >= 0) {
    const { chunks } = chunkQuestionBlocks(questionBlocks);
    startQuestionNumber = headerOf(chunks[0][0])!.start;
    chunks.forEach((chunk, index) => {
      const group = buildGroup(chunk, key.answers, warnings, overrides.kinds?.[index] ?? undefined);
      if (group) groups.push(group);
    });
  }

  const matchingHeaderNumbers = new Set(
    groups
      .filter((group) => group.type === "MATCHING_HEADER" || group.type === "DRAG_DROP")
      .flatMap((group) => group.questions.map((question) => question.number))
  );
  const passageHtml = passageBlocks
    .map((block) => {
      const number = block.lines.length === 1 && block.lines[0].match(/^(\d{1,3})$/)?.[1];
      if (!number) return block.html;
      return matchingHeaderNumbers.has(Number(number)) ? `<p>{${number}}</p>` : "";
    })
    .join("");
  if (!passageHtml.trim()) warnings.push("The passage text is empty.");

  return {
    title,
    partNumber,
    startQuestionNumber,
    passageHtml,
    explanation: key.explanation,
    groups,
    warnings,
  };
}
