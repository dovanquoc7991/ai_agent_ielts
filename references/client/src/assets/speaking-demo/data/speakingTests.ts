import type { SpeakingTest } from "../types";

const partOne = [
  ["Do you work or study?", "Tell me about your work or studies."],
  ["What is your hometown like?", "Describe the place where you grew up."],
  ["Do you enjoy reading books?", "Give reasons for your answer."],
  ["What kind of music do you like?", "Explain what you enjoy listening to."],
  ["Do you prefer shopping online?", "Tell me why or why not."],
  ["How often do you exercise?", "Describe your usual routine."],
  ["Do you like to cook?", "Talk about something you like to prepare."],
  ["What is your favorite season?", "Explain what makes it special."],
  ["Do you like watching movies?", "Tell me about a movie you enjoyed."],
  ["How do you usually travel?", "Describe your preferred way to get around."],
  ["Do you prefer spending time alone?", "Give reasons and examples."],
  ["What do you like about your school or work?", "Tell me about the best part."],
];

export const speakingTests: SpeakingTest[] = Array.from({ length: 5 }, (_, testIndex) => ({
  id: `practice-test-${testIndex + 1}`,
  title: `Practice Test ${testIndex + 1}`,
  part: "Part 1 · Introduction & Interview",
  duration: 20 * 60,
  questions: partOne.map(([prompt, instruction], index) => ({ id: index + 1, prompt, instruction })),
}));

