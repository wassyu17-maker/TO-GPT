const QUESTION_START = /^(\d{1,3})\s*[\.\)]\s+(.+)$/;
const OPTION_START = /^([A-E])\s*[\.\)]\s+(.+)$/i;
const INLINE_ANSWER = /^(?:jawaban|kunci(?:\s+jawaban)?)\s*[:\-]\s*([A-E])\b/i;
const EXPLANATION_START = /^(?:pembahasan|penjelasan)\s*[:\-]?\s*(.*)$/i;

export function parseQuestionPdf(pages, limit = Infinity) {
  const answerKey = extractAnswerKey(pages);
  const candidates = [];
  let current = null;

  for (const page of pages) {
    const lines = normalizeLines(page.text);
    let insideAnswerKey = false;

    for (const line of lines) {
      if (/^kunci\s+jawaban\b/i.test(line)) {
        insideAnswerKey = true;
        continue;
      }
      if (insideAnswerKey) continue;

      const questionMatch = line.match(QUESTION_START);
      if (questionMatch) {
        finishCandidate(current, candidates, answerKey);
        current = {
          number: Number(questionMatch[1]),
          questionParts: [questionMatch[2]],
          options: [],
          answer: null,
          explanationParts: [],
          mode: "question",
          pageNumber: page.pageNumber,
        };
        continue;
      }

      if (!current) continue;

      const optionMatch = line.match(OPTION_START);
      if (optionMatch) {
        current.options.push({
          label: optionMatch[1].toUpperCase(),
          parts: [optionMatch[2]],
        });
        current.mode = "option";
        continue;
      }

      const answerMatch = line.match(INLINE_ANSWER);
      if (answerMatch) {
        current.answer = letterToIndex(answerMatch[1]);
        current.mode = "answer";
        continue;
      }

      const explanationMatch = line.match(EXPLANATION_START);
      if (explanationMatch) {
        if (explanationMatch[1]) current.explanationParts.push(explanationMatch[1]);
        current.mode = "explanation";
        continue;
      }

      if (current.mode === "option" && current.options.length) {
        current.options[current.options.length - 1].parts.push(line);
      } else if (current.mode === "explanation") {
        current.explanationParts.push(line);
      } else if (current.mode === "question") {
        current.questionParts.push(line);
      }
    }
  }

  finishCandidate(current, candidates, answerKey);

  const detectedCount = candidates.length;
  const questionsWithAnswers = candidates.filter(question => Number.isInteger(question.answer));

  return {
    questions: questionsWithAnswers.slice(0, limit),
    detectedCount,
    missingAnswers: detectedCount - questionsWithAnswers.length,
  };
}

export function textItemsToLines(items) {
  const rows = new Map();

  for (const item of items) {
    const value = String(item.str || "").trim();
    if (!value) continue;
    const y = Math.round(item.transform?.[5] || 0);
    const x = item.transform?.[4] || 0;
    if (!rows.has(y)) rows.set(y, []);
    rows.get(y).push({ x, value });
  }

  return [...rows.entries()]
    .sort(([a], [b]) => b - a)
    .map(([, row]) => row.sort((a, b) => a.x - b.x).map(item => item.value).join(" "))
    .join("\n");
}

function extractAnswerKey(pages) {
  const key = new Map();

  for (const page of pages) {
    const text = page.text.replace(/\r/g, "\n");
    const keyHeading = text.search(/kunci\s+jawaban/i);
    if (keyHeading === -1) continue;

    const keyText = text.slice(keyHeading);
    const pattern = /(?:^|\s)(\d{1,3})\s*[\.\)\-:]?\s*([A-E])(?=\s|$|[,;])/gim;
    for (const match of keyText.matchAll(pattern)) {
      key.set(Number(match[1]), letterToIndex(match[2]));
    }
  }

  return key;
}

function finishCandidate(candidate, candidates, answerKey) {
  if (!candidate || candidate.options.length < 2) return;

  const options = candidate.options
    .sort((a, b) => a.label.localeCompare(b.label))
    .map(option => cleanText(option.parts));

  if (options.length < 2 || options.some(option => !option)) return;

  candidates.push({
    question: cleanText(candidate.questionParts),
    options,
    answer: candidate.answer ?? answerKey.get(candidate.number) ?? null,
    explanation: cleanText(candidate.explanationParts) || "Pembahasan belum tersedia di dalam PDF.",
    source: `Halaman ${candidate.pageNumber}`,
    originalNumber: candidate.number,
  });
}

function normalizeLines(text) {
  return String(text)
    .replace(/\u00a0/g, " ")
    .replace(/[ \t]+/g, " ")
    .split(/\n+/)
    .map(line => line.trim())
    .filter(Boolean);
}

function cleanText(parts) {
  return parts.join(" ").replace(/\s+/g, " ").trim();
}

function letterToIndex(letter) {
  return letter.toUpperCase().charCodeAt(0) - 65;
}
