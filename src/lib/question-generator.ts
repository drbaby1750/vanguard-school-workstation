export interface GeneratedQuestionDraft {
  type: 'MCQ' | 'SHORT_ANSWER' | 'ESSAY';
  questionText: string;
  options: string[] | null;
  correctAnswer: string;
  explanation: string;
  marks: number;
}

/**
 * Generates structured draft exam questions from a teacher's lesson note text.
 */
export function generateQuestionsFromNote(input: {
  title: string;
  topic: string;
  content: string;
  mcqCount?: number;
  shortAnswerCount?: number;
  essayCount?: number;
}): GeneratedQuestionDraft[] {
  const mcqCount = Math.min(Math.max(input.mcqCount ?? 3, 0), 10);
  const shortAnswerCount = Math.min(Math.max(input.shortAnswerCount ?? 2, 0), 5);
  const essayCount = Math.min(Math.max(input.essayCount ?? 1, 0), 3);

  const sentences = input.content
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 25);

  const drafts: GeneratedQuestionDraft[] = [];

  for (let i = 0; i < mcqCount; i++) {
    const sourceSentence =
      sentences[i % Math.max(sentences.length, 1)] ??
      `${input.topic} covers core foundational principles covered in ${input.title}.`;

    const words = sourceSentence
      .replace(/[^\w\s-]/g, '')
      .split(/\s+/)
      .filter((w) => w.length > 4);
    const keyWord = words[Math.min(2, words.length - 1)] ?? input.topic;
    const maskedSentence = sourceSentence.replace(keyWord, '__________');

    drafts.push({
      type: 'MCQ',
      questionText: `Based on "${input.topic}", complete the statement: "${maskedSentence}"`,
      options: [
        keyWord,
        `Unrelated ${keyWord.toLowerCase()} variant`,
        `Inverse of ${input.topic}`,
        'None of the above',
      ],
      correctAnswer: keyWord,
      explanation: `Derived directly from lesson note (${input.title}): "${sourceSentence}"`,
      marks: 2,
    });
  }

  for (let i = 0; i < shortAnswerCount; i++) {
    const focus =
      sentences[(i + mcqCount) % Math.max(sentences.length, 1)] ??
      `Key concepts in ${input.topic}`;
    drafts.push({
      type: 'SHORT_ANSWER',
      questionText: `Briefly explain the core principle in "${input.topic}" related to: "${focus.slice(0, 90)}${focus.length > 90 ? '...' : ''}"`,
      options: null,
      correctAnswer: focus,
      explanation: `Students should accurately state the key principle from ${input.title}.`,
      marks: 5,
    });
  }

  for (let i = 0; i < essayCount; i++) {
    drafts.push({
      type: 'ESSAY',
      questionText: `Discuss ${input.topic} in detail based on "${input.title}". State key definitions, rules, and practical applications with clear examples.`,
      options: null,
      correctAnswer: `Comprehensive discussion covering definitions, core methodology, and applications of ${input.topic}.`,
      explanation: 'Award marks for structured explanation, accuracy of terms, and worked examples.',
      marks: 10,
    });
  }

  return drafts;
}
