import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export function averageScores(score1?: string, score2?: string): number {
  const n1 = parseFloat(score1 ?? "0");
  const n2 = parseFloat(score2 ?? "0");
  return Number(((n1 + n2) / 2).toFixed(1));
}

export function calPercentage(value: number, total: number): number {
  if (!total) return 0;
  const percent = (value / total) * 100;
  return percent % 1 === 0 ? Number(percent.toFixed(0)) : Number(percent.toFixed(2));
}

export function isFillBlankAnswerCorrect(
  userAnswer: string,
  correctAnswers: string[]
): boolean {
  const normalizedUserAnswer = userAnswer.trim();
  if (!normalizedUserAnswer || !Array.isArray(correctAnswers) || correctAnswers.length === 0) {
    return false;
  }

  return correctAnswers.some((correctAnswer) => {
    if (typeof correctAnswer !== "string") return false;

    const normalizedCorrectAnswer = correctAnswer.trim();
    if (!normalizedCorrectAnswer) return false;

    if (normalizedUserAnswer === normalizedCorrectAnswer) {
      return true;
    }

    const isAllUppercase = normalizedUserAnswer === normalizedUserAnswer.toUpperCase();
    return (
      isAllUppercase &&
      normalizedUserAnswer.toLowerCase() === normalizedCorrectAnswer.toLowerCase()
    );
  });
}

type QuestionLike = {
  number?: number | string;
  type?: string;
  answers?: unknown;
};

export function getQuestionWeight(question: QuestionLike): number {
  return question.type === "MULTI" && Array.isArray(question.answers)
    ? question.answers.length
    : 1;
}

export function getQuestionsTotalWeight(questions: QuestionLike[]): number {
  return questions.reduce((sum, question) => sum + getQuestionWeight(question), 0);
}

export function getQuestionsAnsweredWeight(
  questions: QuestionLike[],
  answers: Record<string, unknown>
): number {
  return questions.reduce((sum, question) => {
    const key = String(question.number ?? "");
    const answer = answers[key];
    const weight = getQuestionWeight(question);

    if (question.type === "MULTI") {
      if (Array.isArray(answer) && answer.length > 0) {
        return sum + Math.min(answer.length, weight);
      }
      return sum;
    }

    if (question.type === "FILL_BLANKS") {
      if (typeof answer === "string" && answer.trim() !== "") return sum + 1;
      if (Array.isArray(answer) && answer[0] && String(answer[0]).trim() !== "") return sum + 1;
      if (answer && typeof answer === "object") {
        const firstVal = Object.values(answer as Record<string, unknown>)[0];
        if (firstVal && String(firstVal).trim() !== "") return sum + 1;
      }
      return sum;
    }

    if (typeof answer === "string") {
      return answer.trim() !== "" ? sum + 1 : sum;
    }

    if (Array.isArray(answer)) {
      return answer.length > 0 ? sum + 1 : sum;
    }

    if (answer && typeof answer === "object") {
      return Object.values(answer as Record<string, unknown>).some(v => String(v).trim() !== "")
        ? sum + 1
        : sum;
    }

    return sum;
  }, 0);
}

export function removeInlineStyles(html: string): string {
  const doc = new DOMParser().parseFromString(html, "text/html");
  doc.querySelectorAll("[style]").forEach(el => el.removeAttribute("style"));
  let cleanHtml = doc.body.innerHTML;
  cleanHtml = cleanHtml.replace(/<p>\s*<br\s*\/?>\s*<\/p>/gi, "");
  cleanHtml = cleanHtml.replace(/<p>\s*&nbsp;\s*<\/p>/gi, "");
  return html;
}


export const modules = {
  toolbar: [
    [{ header: [1, 2, false] }], // Tiêu đề H1, H2
    [{ size: ["small", "normal", "large", "huge"] }], // Kích thước chữ
    ["bold", "italic", "underline", "strike"], // Định dạng cơ bản
    [{ list: "ordered" }, { list: "bullet" }], // Danh sách có thứ tự và bullet
    [{ align: [] }], // Căn lề (trái, giữa, phải)
    ["blockquote", "code-block"], // Blockquote và code
    ["link", "image"], // Link và hình ảnh
    ["clean"], // Xóa định dạng
  ],
};

export const formats = [
  "header",
  "size", // Thêm hỗ trợ kích thước chữ
  "bold", "italic", "underline", "strike",
  "list", "bullet", "align",
  "blockquote", "code-block",
  "link", "image",
];

export function sanitizeContent(content: string): string {
  if (!content) return "";

  return content
    // 1. Remove empty <p> (including &nbsp;, &#160;, <br>, and empty spans)
    .replace(/<p>(\s|&nbsp;|&#160;|<br\s*\/?>)*<\/p>/gi, "")
    .replace(
      /<p[^>]*>(?:\s|&nbsp;|&#160;|<br\s*\/?>|<span[^>]*>(?:\s|&nbsp;|&#160;|<br\s*\/?>)*<\/span>)*<\/p>/gi,
      ""
    )

    // 2. Remove forced border colors (windowtext, #000, black, rgb...)
    .replace(
      /border(-\w+)?\s*:\s*[^;"]*(windowtext|#000|black|rgb\(\s*0\s*,\s*0\s*,\s*0\s*\))[^;"]*;?/gi,
      ""
    )

    // 3. Normalize <p align="..."> to style="text-align: ..." and remove align
    .replace(/<p([^>]*)>/gi, (match, attrs) => {
      const alignMatch = attrs.match(/\s*align="(left|center|right)"/i);
      if (!alignMatch) return match;

      const alignValue = alignMatch[1].toLowerCase();
      const attrsWithoutAlign = attrs.replace(/\s*align="(left|center|right)"/i, "");

      const styleMatch = attrsWithoutAlign.match(/\s*style="([^"]*)"/i);
      if (styleMatch) {
        const existing = styleMatch[1];
        // If text-align already exists, keep it (do not override with align attr).
        const newStyle = /text-align\s*:/i.test(existing)
          ? existing
          : `${existing}; text-align: ${alignValue}`;
        const attrsWithoutStyle = attrsWithoutAlign.replace(/\s*style="[^"]*"/i, "");
        return `<p${attrsWithoutStyle} style="${newStyle.trim()}">`;
      }
      return `<p${attrsWithoutAlign} style="text-align: ${alignValue}">`;
    })

    // 4. Remove inline margin styles that collapse paragraph spacing
    .replace(/style="[^"]*margin[^";]*:[^";]*;?[^"]*"/gi, (match) => {
      const cleaned = match.replace(/margin(-\w+)?\s*:\s*[^;"]*;?/gi, "");
      return cleaned.replace(/style="\s*"/gi, "");
    })

    // 4b. Remove negative text-indent (can clip leading text)
    .replace(/style="[^"]*text-indent\s*:\s*-[^";]*;?[^"]*"/gi, (match) => {
      const cleaned = match.replace(/text-indent\s*:\s*-[^;"]*;?/gi, "");
      return cleaned.replace(/style="\s*"/gi, "");
    })

    // 5. Remove empty style=""
    .replace(/style="\s*"/gi, "")

    // 6. Force left align for <p> that contains images
    .replace(/<p([^>]*)>([\s\S]*?<img[^>]*>[\s\S]*?)<\/p>/gi, (match, attrs, inner) => {
      let newAttrs = attrs.replace(/\s*align="(left|center|right)"/i, "");
      const styleMatch = newAttrs.match(/\s*style="([^"]*)"/i);
      if (styleMatch) {
        let style = styleMatch[1];
        style = style.replace(/text-align\s*:\s*[^;]+;?/i, "");
        style = style.replace(/;;+/g, ";").trim();
        newAttrs = newAttrs.replace(/\s*style="[^"]*"/i, "");
        if (style.length > 0) {
          newAttrs = `${newAttrs} style="${style.trim()}"`;
        }
      }
      return `<p${newAttrs}>${inner}</p>`;
    })

    // 6b. If image and text share the same <p>, split into separate paragraphs
    .replace(/<p([^>]*)>([\s\S]*?<img[^>]*>\s*(?:<\/[^>]+>\s*)*)([\s\S]*?)<\/p>/gi, (match, attrs, imgPart, textPart) => {
      const cleanedText = textPart
        .replace(/^(?:\s|&nbsp;|&#160;|<br\s*\/?>)*/i, "")
        .trim();
      if (!cleanedText) {
        return `<p${attrs}>${imgPart}</p>`;
      }
      return `<p${attrs}>${imgPart}</p><p>${cleanedText}</p>`;
    })

    // 6c. Remove float styles on images to prevent text wrapping
    .replace(/<img([^>]*?)style="([^"]*)"([^>]*?)>/gi, (match, pre, style, post) => {
      const cleaned = style.replace(/float\s*:\s*[^;]+;?/gi, "").trim();
      if (cleaned.length === 0) {
        return `<img${pre}${post}>`;
      }
      return `<img${pre}style="${cleaned}"${post}>`;
    })

    // 7. Collapse multiple <br> into one
    .replace(/(<br\s*\/?>\s*){2,}/gi, "<br>")

    // 8. Collapse multiple spaces
    .replace(/\s+/g, " ")

    // 9. Trim
    .trim();
}

export function passageContentToHtml(content: string): string {
  const trimmed = content.trim();
  if (!trimmed) return "";
  if (/<\/?(?:p|div|br|h[1-6]|ul|ol|li|span|strong|em|b|i|u|table|thead|tbody|tr|th|td|img|a|blockquote|sup|sub)\b/i.test(trimmed)) {
    return trimmed;
  }

  return trimmed
    .split(/\r?\n\s*\r?\n/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean)
    .map((paragraph) => {
      const escaped = paragraph
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/\r?\n/g, " ");
      return `<p>${escaped}</p>`;
    })
    .join("");
}

// src/config/tinymceConfig.ts
export const tinymceConfig = {
  tinymceScriptSrc: "../../../tinymce/tinymce.min.js",
  init: {
    license_key: 'gpl',
    height: 750,
    menubar: true,
    toolbar_mode: "wrap",
    toolbar_sticky: false,
    plugins: 'advlist autolink lists link image charmap preview anchor searchreplace visualblocks code fullscreen table insertdatetime media paste code help wordcount',
    fontsize_formats: '8pt 10pt 12pt 14pt 18pt 24pt 36pt',
    toolbar:
      'undo redo | formatselect | fontsizeselect | bullist numlist | outdent indent | bold italic underline\n' +
      'alignleft aligncenter alignright alignjustify | image | table | removeformat | help',
    content_style: 'body { font-family:Tahoma, Arial, sans-serif; font-size:16px } mark { background-color: #ffff00; }',
    extended_valid_elements: 'mark[style]',
    image_dimensions: true,
    object_resizing: 'img',
  },
};

  export function formatDate(dateString: string): any {
    return new Date(dateString).toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric'
    });
  };
