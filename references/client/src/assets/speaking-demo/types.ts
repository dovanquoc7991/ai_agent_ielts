export type SpeakingQuestion = { id: number; prompt: string; instruction: string };
export type SpeakingTest = { id: string; title: string; part: string; duration: number; questions: SpeakingQuestion[] };

