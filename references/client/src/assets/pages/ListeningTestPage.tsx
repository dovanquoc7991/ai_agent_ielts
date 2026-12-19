import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import QuestionNavButtons from '../components/QuestionNavButtons';
import ConfirmDialog from '../components/ConfirmDialog';
import QuestionList from '../components/QuestionList';
import ProgressBar from '../components/ProgressBar';
import ResultTable from '../components/ResultTable';
import NotesSidebar from '../components/NotesSidebar';
import '../css/ListeningTestPage.css';
import '../css/Dictation.css';
import { me, useSaveResult } from '../hooks/use-user';
import { FaArrowsAltH, FaBars, FaBell, FaClipboardCheck, FaHome, FaFileAlt, FaPlay, FaVolumeUp, FaTimes, FaCommentDots, FaRegCommentDots, FaRegComment, FaComment, FaInfoCircle, FaRegQuestionCircle, FaPalette } from 'react-icons/fa';
import OptionsModal from '../components/OptionsModal';
import ExplanationModal from '../components/ExplanationModal';
import ExplanationSidebar from '../components/ExplanationSidebar';
import ReplaySidebar from '../components/ReplaySidebar';
import AudioPlayer from '../components/AudioPlayer';
import SinglePartResultDialog from '../components/SinglePartResultDialog';
import { capitalizeFirstLetter, separateLettersAndNumbers, capitalizeEachWord, Question, QuestionType } from '../utils/helpers';
import ExamLoading from '../components/ExamLoading';
import AudioScriptPlayer, { ScriptSegment } from '../components/AudioScriptPlayer';
import { cn, isFillBlankAnswerCorrect } from '../lib/utils';
import { MdMenuBook, MdSubject } from 'react-icons/md';
import { useResultHistory } from '../lib/useResultHistory';
import ExamSystemFooter from '../components/ExamSystemFooter';
import { Popover, PopoverContent, PopoverTrigger } from '../components/ui/popover';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../components/ui/select';
import { FaRegPenToSquare } from 'react-icons/fa6';
import { FaEllipsisVertical } from 'react-icons/fa6';
import { Tooltip, TooltipContent, TooltipTrigger } from '../components/ui/tooltip';
import ToolbarTooltipButton from '../components/ToolbarTooltipButton';
import type { Note } from '../../types';
import type { NotesSidebarItem } from '../components/NotesSidebar';


export interface MatchTableColumn {
    key: string;
    label: string;
}

export interface Group {
    paragraph?: string;
    choices?: string[];
    type: QuestionType;
    instruction: string;
    questions: Question[];
    answers?: Record<string, string>;
}

export interface ListeningTest {
    id: string;
    title: string;
    time: number;
    passage: string[];
    groups: Group[];
    audio_url?: string;
    explanation?: string;
}

export interface ListeningTestPageProps {
    skill: string;
    part: string;
    id: string;
}

type NotesApiEntry = {
    notes: Note[];
    activeNoteId?: string | null;
    sourceLabel?: string;
    sourceOrder?: number;
    updateNoteContent: (noteId: string, content: string) => void;
    deleteNote: (noteId: string) => void;
    activateNote: (noteId: string) => void;
};

function getMultiRange(q: Question) {
    const match = q.question.match(/^(\d+)[\u2013-](\d+)/);
    if (match) {
        const from = parseInt(match[1], 10);
        const to = parseInt(match[2], 10);
        return { from, to };
    }
    if (Array.isArray(q.answers)) {
        return { from: q.number, to: q.number + q.answers.length - 1 };
    }
    return { from: q.number, to: q.number };
}

const parseAudioScript = (rawText: string): ScriptSegment[] => {
    const regex = /\((\d{1,2}):(\d{2})\)/g;
    const segments: ScriptSegment[] = [];

    const matches: RegExpExecArray[] = [];
    let match;
    while ((match = regex.exec(rawText)) !== null) {
        matches.push(match);
    }

    for (let i = 0; i < matches.length; i++) {
        const current = matches[i];
        const minutes = parseInt(current[1], 10);
        const seconds = parseInt(current[2], 10);
        const start = minutes * 60 + seconds;

        const textStart = current.index! + current[0].length;
        const textEnd =
            i < matches.length - 1 ? matches[i + 1].index! : rawText.length;

        const text = rawText.substring(textStart, textEnd).trim();

        if (text) {
            segments.push({
                start,
                text: text.replace(/\s+/g, " ").trim(),
            });
        }
    }

    return segments;
};

type DictationWordFeedback = {
    text: string;
    status: 'correct' | 'incorrect' | 'missing';
    expected?: string;
};

const normalizeDictationWord = (word: string) =>
    word.toLowerCase().replace(/[.,!?;:'"()[\]{}\-–—…“”‘’]/g, '');

const getDictationWordFeedback = (answer: string, expected: string): DictationWordFeedback[] => {
    const answerWords = answer.trim() ? answer.trim().split(/\s+/) : [];
    const expectedWords = expected.trim() ? expected.trim().split(/\s+/) : [];
    const distances = Array.from(
        { length: expectedWords.length + 1 },
        () => Array<number>(answerWords.length + 1).fill(0)
    );

    for (let expectedIndex = expectedWords.length; expectedIndex >= 0; expectedIndex--) {
        distances[expectedIndex][answerWords.length] = expectedWords.length - expectedIndex;
    }
    for (let answerIndex = answerWords.length; answerIndex >= 0; answerIndex--) {
        distances[expectedWords.length][answerIndex] = answerWords.length - answerIndex;
    }

    for (let expectedIndex = expectedWords.length - 1; expectedIndex >= 0; expectedIndex--) {
        for (let answerIndex = answerWords.length - 1; answerIndex >= 0; answerIndex--) {
            const isSameWord =
                normalizeDictationWord(expectedWords[expectedIndex]) ===
                normalizeDictationWord(answerWords[answerIndex]);
            distances[expectedIndex][answerIndex] = isSameWord
                ? distances[expectedIndex + 1][answerIndex + 1]
                : Math.min(
                    distances[expectedIndex + 1][answerIndex + 1] + 1,
                    distances[expectedIndex + 1][answerIndex] + 1,
                    distances[expectedIndex][answerIndex + 1] + 1
                );
        }
    }

    const feedback: DictationWordFeedback[] = [];
    let expectedIndex = 0;
    let answerIndex = 0;

    while (expectedIndex < expectedWords.length || answerIndex < answerWords.length) {
        const expectedWord = expectedWords[expectedIndex];
        const answerWord = answerWords[answerIndex];
        const isSameWord =
            expectedIndex < expectedWords.length &&
            answerIndex < answerWords.length &&
            normalizeDictationWord(expectedWord) === normalizeDictationWord(answerWord);

        if (isSameWord && distances[expectedIndex][answerIndex] === distances[expectedIndex + 1][answerIndex + 1]) {
            feedback.push({ text: answerWord, status: 'correct' });
            expectedIndex++;
            answerIndex++;
        } else if (
            expectedIndex < expectedWords.length &&
            answerIndex < answerWords.length &&
            distances[expectedIndex][answerIndex] === distances[expectedIndex + 1][answerIndex + 1] + 1
        ) {
            feedback.push({ text: answerWord, status: 'incorrect', expected: expectedWord });
            expectedIndex++;
            answerIndex++;
        } else if (
            expectedIndex < expectedWords.length &&
            distances[expectedIndex][answerIndex] === distances[expectedIndex + 1][answerIndex] + 1
        ) {
            feedback.push({ text: expectedWord, status: 'missing' });
            expectedIndex++;
        } else if (
            answerIndex < answerWords.length &&
            distances[expectedIndex][answerIndex] === distances[expectedIndex][answerIndex + 1] + 1
        ) {
            feedback.push({ text: answerWord, status: 'incorrect' });
            answerIndex++;
        } else {
            break;
        }
    }

    return feedback;
};

const ListeningTestPage: React.FC<ListeningTestPageProps> = ({ skill, part, id }) => {
    const isReviewMode =
        typeof window !== 'undefined' &&
        new URLSearchParams(window.location.search).get('review') === '1';
    const [isOptionsOpen, setIsOptionsOpen] = useState(false);
    const [timeLeft, setTimeLeft] = useState<number>(16 * 60);
    const [answers, setAnswers] = useState<Record<string, string | string[] | Record<string, string>>>({});
    const [submitted, setSubmitted] = useState(isReviewMode);
    const [score, setScore] = useState(0);
    const [leftWidth, setLeftWidth] = useState<number>(() => {
        if (typeof window !== "undefined") {
            return Math.floor(window.innerWidth / 2);
        }
        return 300;
    });
    const [isResizing, setIsResizing] = useState(false);
    const [testData, setTestData] = useState<ListeningTest | null>(null);
    const shouldScrollToHighlightedQRef = useRef(false);
    const [highlightedQ, setHighlightedQ] = useState<number | string | null>(1);
    const questionRefs = useRef<{ [key: string]: HTMLDivElement | null }>({});
    const updateHighlightedQ = (q: number | string, shouldScroll = false) => {
        shouldScrollToHighlightedQRef.current = shouldScroll;
        setHighlightedQ(q);
    };
    const navigateToHighlightedQ = (q: number | string) => updateHighlightedQ(q, true);
    const [openDialog, setOpenDialog] = useState(false);
    const [showResultDialog, setShowResultDialog] = useState(false);
    const [showExitConfirm, setShowExitConfirm] = useState(false);
    const saveResultMutation = useSaveResult();
    const currentUserInfo = me();
    const { data: resultHistory, isLoading: isResultHistoryLoading } = useResultHistory(Number(id), { enabled: isReviewMode });
    const attempts = resultHistory ?? [];
    const [selectedAttemptId, setSelectedAttemptId] = useState<number | null>(null);

    useEffect(() => {
        if (!isReviewMode) return;
        if (!attempts.length) return;

        const params = new URLSearchParams(window.location.search);
        const attemptParam = params.get('attempt');
        const initialAttemptId = attemptParam ? Number(attemptParam) : attempts[0].id;
        const initialAttempt = attempts.find(a => a.id === initialAttemptId) ?? attempts[0];

        setSelectedAttemptId(initialAttempt.id);
        setAnswers((initialAttempt.answers ?? {}) as any);
        setScore(Number(initialAttempt.correctCount ?? 0));
        setSubmitted(true);
    }, [isReviewMode, attempts]);

    useEffect(() => {
        if (!isReviewMode) return;
        if (!selectedAttemptId) return;

        const selectedAttempt = attempts.find(a => a.id === selectedAttemptId);
        if (!selectedAttempt) return;

        setAnswers((selectedAttempt.answers ?? {}) as any);
        setScore(Number(selectedAttempt.correctCount ?? 0));
        setSubmitted(true);
    }, [isReviewMode, selectedAttemptId, attempts]);

    const [showExplanation, setShowExplanation] = useState(false);
    const [explanationContent, setExplanationContent] = useState('');
    const [loadingExplanation, setLoadingExplanation] = useState(false);
    const [isAudioPanelOpen, setIsAudioPanelOpen] = useState(false);
    const [showScriptMode, setShowScriptMode] = useState(false);
    const [showDictationMode, setShowDictationMode] = useState(false);
    const [dictationAnswers, setDictationAnswers] = useState<Record<number, string>>({});
    const [checkedDictation, setCheckedDictation] = useState<Record<number, boolean>>({});
    const [revealedDictation, setRevealedDictation] = useState<Record<number, boolean>>({});
    const [speechVoices, setSpeechVoices] = useState<SpeechSynthesisVoice[]>([]);
    const [selectedSpeechVoice, setSelectedSpeechVoice] = useState<SpeechSynthesisVoice | null>(null);
    const [dictationPlaybackRate, setDictationPlaybackRate] = useState(1);
    const [speakingDictationIndex, setSpeakingDictationIndex] = useState<number | null>(null);
    const speechUtteranceRef = useRef<SpeechSynthesisUtterance | null>(null);
    const [showNotesPanel, setShowNotesPanel] = useState(false);
    useEffect(() => {
      if (showNotesPanel) window.dispatchEvent(new CustomEvent("reading-notes-open"));
    }, [showNotesPanel]);
    useEffect(() => {
      const closeNotesWhenExplanationOpens = () => setShowNotesPanel(false);
      window.addEventListener("reading-explanation-open", closeNotesWhenExplanationOpens);
      return () => window.removeEventListener("reading-explanation-open", closeNotesWhenExplanationOpens);
    }, []);
    const [notesApiMap, setNotesApiMap] = useState<Record<string, NotesApiEntry>>({});
    const [activeNoteKey, setActiveNoteKey] = useState<string | null>(null);
    const audioRef = useRef<HTMLAudioElement>(null);
    const dictationClipEndRef = useRef<number | null>(null);
    const [audioCurrentTime, setAudioCurrentTime] = useState(0);
    const [annotationColor, setAnnotationColor] = useState('#7D4A5A');
    const annotationColorKey = 'listening-annotation-color';
    // Dictation uses the same outer sidebar as Notes and Replay.
    const showContentPanel = showDictationMode;
    const showQuestionSplit = false;
    const notesPanelWidth = "var(--listening-notes-panel-width, 300px)";

    useEffect(() => {
        if (!('speechSynthesis' in window)) return;

        const loadEnglishVoices = () => {
            const voices = window.speechSynthesis.getVoices()
                .filter((voice) => voice.lang.toLowerCase().startsWith('en'))
                .sort((first, second) =>
                    Number(second.default) - Number(first.default) || first.name.localeCompare(second.name)
                );
            setSpeechVoices(voices);
            const fallbackVoice = voices.find((voice) =>
                voice.lang.toLowerCase() === 'en-us' && voice.default
            ) ?? voices[0] ?? null;
            setSelectedSpeechVoice((current) => current ?? voices[3] ?? fallbackVoice);
        };

        loadEnglishVoices();
        window.speechSynthesis.addEventListener('voiceschanged', loadEnglishVoices);
        return () => window.speechSynthesis.removeEventListener('voiceschanged', loadEnglishVoices);
    }, []);

    useEffect(() => () => {
        window.speechSynthesis?.cancel();
        speechUtteranceRef.current = null;
    }, []);

    useEffect(() => {
        if (audioRef.current) audioRef.current.playbackRate = dictationPlaybackRate;
    }, [dictationPlaybackRate, testData?.audio_url]);

    // Lấy tất cả câu hỏi từ các group
    const allQuestions = testData?.groups.flatMap(g => g.questions) || [];

    useEffect(() => {
        const fetchData = async () => {
            try {
                const token = sessionStorage.getItem('auth_token') || localStorage.getItem('auth_token');
                const { apiRequest } = await import("@/assets/lib/queryClient");
                const data = await apiRequest("GET", `/api/section/${id}`, undefined, token);
                if (data && data.id) {
                    let passage = data.passage;
                    if (typeof passage === 'string') {
                        try {
                            passage = JSON.parse(passage);
                        } catch {
                            passage = [passage];
                        }
                    }
                    // console.log("ListeningTestPage data:", data);
                    setTestData({
                        id: data.id,
                        title: data.title,
                        time: typeof data.time === "string" ? Number(data.time) : data.time,
                        passage,
                        groups: data.groups || [],
                        audio_url: data.audio_url || "",
                        explanation: data.explanation || '',
                    });
                    setHighlightedQ(data.groups[0].questions[0]?.number || 1);
                } else {
                    setTestData(null);
                }
            } catch (error) {
                setTestData(null);
            }
        };
        fetchData();
    }, [id]);

    useEffect(() => {
        const savedColor = localStorage.getItem(annotationColorKey);
        if (savedColor) setAnnotationColor(savedColor);
    }, []);

    useEffect(() => {
        localStorage.setItem(annotationColorKey, annotationColor);
    }, [annotationColor]);

    useEffect(() => {
        const handleNotesChange = (event: Event) => {
            const detail = (event as CustomEvent<{
                sourceKey: string;
                sourceLabel?: string;
                sourceOrder?: number;
                notes: Note[];
                activeNoteId: string | null;
                updateNoteContent: (noteId: string, content: string) => void;
                deleteNote: (noteId: string) => void;
                activateNote: (noteId: string) => void;
            }>).detail;

            if (!detail) return;
            setNotesApiMap((prev) => ({
                ...prev,
                [detail.sourceKey]: {
                    notes: detail.notes,
                    activeNoteId: detail.activeNoteId,
                    sourceLabel: detail.sourceLabel,
                    sourceOrder: detail.sourceOrder,
                    updateNoteContent: detail.updateNoteContent,
                    deleteNote: detail.deleteNote,
                    activateNote: detail.activateNote,
                },
            }));

            if (detail.activeNoteId) {
                setActiveNoteKey(`${detail.sourceKey}:${detail.activeNoteId}`);
                setShowNotesPanel(true);
            } else {
                setActiveNoteKey((prev) => (prev?.startsWith(`${detail.sourceKey}:`) ? null : prev));
            }
        };

        const handleNotesOpen = () => {
            setShowNotesPanel(true);
        };

        window.addEventListener("reading-notes-change", handleNotesChange as EventListener);
        window.addEventListener("reading-notes-open", handleNotesOpen as EventListener);
        return () => {
            window.removeEventListener("reading-notes-change", handleNotesChange as EventListener);
            window.removeEventListener("reading-notes-open", handleNotesOpen as EventListener);
        };
    }, []);

    const notesPanelItems = useMemo<NotesSidebarItem[]>(() => {
        return Object.entries(notesApiMap)
            .flatMap(([sourceKey, api]) => {
                return api.notes.map((note) => ({
                    ...note,
                    sourceKey,
                    noteKey: `${sourceKey}:${note.id}`,
                    sourceLabel: api.sourceLabel,
                    sourceOrder: api.sourceOrder ?? 0,
                }));
            })
            .sort((a, b) => {
                const orderDiff = (a.sourceOrder ?? 0) - (b.sourceOrder ?? 0);
                if (orderDiff !== 0) return orderDiff;
                return a.noteKey.localeCompare(b.noteKey);
            });
    }, [notesApiMap]);

    useEffect(() => {
        if (isResizing) {
            document.body.classList.add('resizing');
        } else {
            document.body.classList.remove('resizing');
        }
    }, [isResizing]);

    useEffect(() => {
        const handlePointerMove = (e: PointerEvent) => {
            if (!isResizing) return;
            const mainContainer = document.querySelector('.listening-main-container');
            if (!mainContainer) return;
            const rect = mainContainer.getBoundingClientRect();
            const newWidth = e.clientX - rect.left;
            const minPanelWidth = rect.width < 768 ? 40 : 300;
            if (newWidth >= minPanelWidth && newWidth <= rect.width - minPanelWidth) {
                setLeftWidth(newWidth);
            }
        };

        const handlePointerUp = () => setIsResizing(false);

        document.addEventListener('pointermove', handlePointerMove);
        document.addEventListener('pointerup', handlePointerUp);
        document.addEventListener('pointercancel', handlePointerUp);

        return () => {
            document.removeEventListener('pointermove', handlePointerMove);
            document.removeEventListener('pointerup', handlePointerUp);
            document.removeEventListener('pointercancel', handlePointerUp);
        };
    }, [isResizing]);

    // Scroll đến đúng câu hỏi hoặc blank khi highlightedQ thay đổi
    useEffect(() => {
    if (highlightedQ && shouldScrollToHighlightedQRef.current) {
            // Tìm câu hỏi và group tương ứng
            const questionNumber = Number(String(highlightedQ).split('-')[0]);
            const group = testData?.groups.find(g =>
                g.questions.some(q => q.number === questionNumber)
            );
            const scrollQuestionNumber =
                group?.type === 'DRAG_DROP'
                    ? group.questions[0]?.number ?? questionNumber
                    : questionNumber;

            // Chỉ scroll ở đây nếu không phải là loại câu hỏi đã có logic scroll riêng
            // Ví dụ: FILL_BLANKS đã tự scroll bên trong component của nó
            if (group && group.type !== 'FILL_BLANKS' && group.type !== 'MATCHING_HEADER') {
                const targetRef = questionRefs.current[scrollQuestionNumber];
                if (targetRef) {
                    targetRef.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                }
            }
        }
        shouldScrollToHighlightedQRef.current = false;
    }, [highlightedQ]);

    const handleChange = (q: string, value: string) => {
        setAnswers(prev => ({ ...prev, [q]: value }));
        const highlightedValue = /^\d+$/.test(q) ? Number(q) : q;
        updateHighlightedQ(highlightedValue);
    };

    const getMultiSquareColor = (q: Question, idx: number) => {
        const key = `${q.number}`;
        const userAns = Array.isArray(answers[key]) ? answers[key] : [];
        const requiredCount = Array.isArray(q.answers) ? q.answers.length : 1;
        if (!submitted) {
            return userAns.length === requiredCount ? '#4CAF50' : '#BDBDBD';
        }
        const correct = Array.isArray(q.answers) ? q.answers.map(a => a).sort() : [];
        if (userAns.length === correct.length && userAns.slice().sort().every((v, i) => v === correct[i])) {
            return '#8BC34A';
        }
        return userAns.length > 0 ? '#F44336' : '#BDBDBD';
    };

    async function handleExplainClick() {
        window.dispatchEvent(new CustomEvent("reading-explanation-open"));
        setLoadingExplanation(true);
        setShowExplanation(true);
        try {
            // console.log("testData?.explanation:", testData?.explanation);
            setExplanationContent(testData?.explanation || 'Không có lời giải cho phần này.');
        } catch (e) {
            setExplanationContent('Không thể tải lời giải. Vui lòng thử lại.');
        }
        setLoadingExplanation(false);
    }

    // Status color cho từng loại, hỗ trợ cả FILL_BLANKS
    const getSquareColor = (i: number | string): string => {
        let q: Question | undefined;
        let blankNum: string | undefined;
        if (typeof i === "string" && i.includes("-")) {
            const [qNum, bNum] = i.split("-");
            q = allQuestions.find(q => q.number === Number(qNum));
            blankNum = bNum;
        } else {
            q = allQuestions.find(q => q.number === Number(i));
        }
        if (!q) return '#BDBDBD';

        // Lấy group chứa câu hỏi này để lấy type
        const group = testData?.groups.find(g => g.questions.some(qq => qq.number === q?.number));
        const type = group?.type;
        const key = `${q.number}`;
        if (!submitted) {
            if (type === 'MULTI') {
                const requiredCount = Array.isArray(q.answers) ? q.answers.length : 1;
                return Array.isArray(answers[key]) && answers[key].length === requiredCount ? '#4CAF50' : '#BDBDBD';
            }
            return answers[key] ? '#4CAF50' : '#BDBDBD';
        }

        if (type === 'MULTI') {
            const correct = Array.isArray(q.answers) ? q.answers.map(a => a).sort() : [];
            const userAns = Array.isArray(answers[key]) ? (answers[key] as string[]).map(a => a).sort() : [];
            if (userAns.length === correct.length && userAns.every((v, i) => v === correct[i])) return '#8BC34A';
            return userAns.length > 0 ? '#F44336' : '#BDBDBD';
        } else if (type === 'FILL_BLANKS') {
            let userAns = answers[key];
            let correctAns;
            let isCorrect = false;
            if (typeof userAns === 'object' && userAns !== null && !Array.isArray(userAns)) {
                userAns = Object.values(userAns)[0] ?? '';
            } else if (Array.isArray(userAns)) {
                userAns = userAns[0] ?? '';
            }

            if (typeof userAns === 'string') {
                userAns = userAns.trim();
            } else {
                userAns = '';
            }

      const correctAnswers: string[] = Array.isArray(q.answers)
        ? q.answers.map(a => (typeof a === "string" ? a.trim() : ""))
        : [];

      isCorrect = isFillBlankAnswerCorrect(userAns, correctAnswers);
            if (isCorrect) return '#8BC34A';
            return userAns ? '#F44336' : '#BDBDBD';
        }
        else {
            const correct = Array.isArray(q.answers) ? q.answers[0] : '';
            const userAns = typeof answers[key] === 'string' ? (answers[key] as string).trim() : '';
            if (userAns && userAns === correct) return '#8BC34A';
            return userAns ? '#F44336' : '#BDBDBD';
        }
    };

    const handleSubmit = () => {
        let sc = 0;
        allQuestions.forEach(q => {
            const key = q.number;
            if (q.type === 'MULTI') {
                const correct = Array.isArray(q.answers) ? q.answers.map(a => a).sort() : [];
                const userAns = Array.isArray(answers[key]) ? (answers[key] as string[]).map(a => a).sort() : [];
                correct.forEach(opt => {
                    if (userAns.includes(opt)) sc++;
                });
            }
            else if (q.type === 'FILL_BLANKS') {
                let userAns = answers[key];
                if (typeof userAns === 'object' && userAns !== null && !Array.isArray(userAns)) {
                    userAns = Object.values(userAns)[0] ?? '';
                } else if (Array.isArray(userAns)) {
                    userAns = userAns[0] ?? '';
                }
                if (typeof userAns === 'string') {
                    userAns = userAns.trim();
                } else {
                    userAns = '';
                }

                const correctAnswers: string[] = Array.isArray(q.answers)
                    ? q.answers.map(a => (typeof a === "string" ? a.trim() : ""))
                    : [];

                if (isFillBlankAnswerCorrect(userAns, correctAnswers)) sc++;
            }
            else {
                const correct = Array.isArray(q.answers) ? q.answers[0] : '';
                const userAns = typeof answers[key] === 'string' ? (answers[key] as string).trim() : '';
                if (userAns && userAns === correct) sc++;
            }
        });
        setScore(sc);
        setSubmitted(true);
        setShowResultDialog(true);
        try {
            const totalQuestions = allQuestions.reduce((sum, q) => {
                if (q.type === 'MULTI' && Array.isArray(q.answers)) {
                    return sum + q.answers.length;
                }
                return sum + 1;
            }, 0);
            const token = sessionStorage.getItem('auth_token') || localStorage.getItem('auth_token');
            saveResultMutation.mutate({
                sectionID: Number(testData?.id),
                correctCount: sc,
                total: totalQuestions,
                answers,
                token,
            });
        } catch (e) {
            // Xử lý lỗi nếu cần
            console.error("Lưu kết quả thất bại", e);
        }
    };

    const handleSetRef = (q: Question, el: HTMLDivElement | null) => {
        questionRefs.current[q.number] = el;
        if (q.type === 'MULTI' && Array.isArray(q.answers)) {
            for (let i = 0; i < q.answers.length; i++) {
                questionRefs.current[q.number + i] = el;
            }
        }
    };

    const scriptData = React.useMemo(() => {
        if (!testData?.passage) return [];
        const rawText = Array.isArray(testData.passage) ? testData.passage.join('\n') : String(testData.passage);
        return parseAudioScript(rawText);
    }, [testData?.passage]);

    const handleAudioTimeUpdate = useCallback((time: number) => {
        setAudioCurrentTime(time);
        const clipEnd = dictationClipEndRef.current;
        if (clipEnd !== null && time >= clipEnd) {
            audioRef.current?.pause();
            dictationClipEndRef.current = null;
        }
    }, []);

    const playDictationSegment = (index: number) => {
        const audio = audioRef.current;
        const segment = scriptData[index];
        if (!audio || !segment) return;

        window.speechSynthesis?.cancel();
        speechUtteranceRef.current = null;
        setSpeakingDictationIndex(null);
        const nextSegmentStart = scriptData[index + 1]?.start;
        const clipEnd = nextSegmentStart ?? (Number.isFinite(audio.duration) ? audio.duration : null);
        dictationClipEndRef.current = clipEnd;
        audio.currentTime = segment.start;
        audio.play().catch((error) => {
            dictationClipEndRef.current = null;
            console.error('Unable to play dictation segment', error);
        });
    };

    const readDictationSegment = (index: number) => {
        if (!('speechSynthesis' in window) || !scriptData[index]) return;
        if (speakingDictationIndex === index) {
            window.speechSynthesis.cancel();
            speechUtteranceRef.current = null;
            setSpeakingDictationIndex(null);
            return;
        }

        window.speechSynthesis.cancel();
        audioRef.current?.pause();
        dictationClipEndRef.current = null;

        const utterance = new SpeechSynthesisUtterance(scriptData[index].text);
        utterance.lang = 'en-US';
        utterance.rate = dictationPlaybackRate;
        utterance.pitch = 1;
        if (selectedSpeechVoice) utterance.voice = selectedSpeechVoice;
        utterance.onend = () => {
            setSpeakingDictationIndex((current) => current === index ? null : current);
            speechUtteranceRef.current = null;
        };
        utterance.onerror = (event) => {
            console.error('Unable to read dictation sentence aloud', event.error);
            setSpeakingDictationIndex((current) => current === index ? null : current);
            speechUtteranceRef.current = null;
        };

        speechUtteranceRef.current = utterance;
        setSpeakingDictationIndex(index);
        window.speechSynthesis.resume();
        window.speechSynthesis.speak(utterance);
    };

    const normalizeDictationText = (text: string) =>
        text
            .toLowerCase()
            .replace(/[.,!?;:'"()[\]{}\-–—…“”‘’]/g, '')
            .replace(/\s+/g, ' ')
            .trim();
    const dictationCheckedCount = scriptData.filter((_, index) => checkedDictation[index]).length;
    const dictationCorrectCount = scriptData.filter(
        (segment, index) =>
            checkedDictation[index] &&
            normalizeDictationText(dictationAnswers[index] ?? '') === normalizeDictationText(segment.text)
    ).length;
    const dictationProgress = scriptData.length
        ? Math.round((dictationCheckedCount / scriptData.length) * 100)
        : 0;

    if (!testData) return <ExamLoading />;
    if (isReviewMode && isResultHistoryLoading) return <ExamLoading />;

    const firstQuestionNumber = allQuestions.length > 0 ? allQuestions[0].number : 1;
    const lastQuestionNumber = (() => {
        if (allQuestions.length === 0) return 1;
        const lastQ = allQuestions[allQuestions.length - 1];
        if (lastQ.type === 'MULTI' && Array.isArray(lastQ.answers)) {
            return lastQ.number + lastQ.answers.length - 1;
        }
        return lastQ.number;
    })();

            const getSinglePartProgress = () => {
                const total = allQuestions.reduce((sum, q) => {
                    if (q.type === 'MULTI' && Array.isArray(q.answers)) {
                        return sum + q.answers.length;
                    }
                    return sum + 1;
                }, 0);

                let answered = 0;
                allQuestions.forEach(q => {
                    const key = String(q.number);
                    const ans = answers[key];
                    if (q.type === 'MULTI') {
                        if (Array.isArray(ans) && ans.length > 0) {
                            answered += ans.length;
                        }
                        return;
                    }
                    if (q.type === 'FILL_BLANKS') {
                        if (typeof ans === 'string' && ans.trim() !== '') answered++;
                        else if (Array.isArray(ans) && ans[0] && String(ans[0]).trim() !== '') answered++;
                        else if (ans && typeof ans === 'object') {
                            const firstVal = Object.values(ans)[0];
                            if (firstVal && String(firstVal).trim() !== '') answered++;
                        }
                        return;
                    }
                    if (typeof ans === 'string') {
                        if (ans.trim() !== '') answered++;
                        return;
                    }
                    if (Array.isArray(ans)) {
                        if (ans.length > 0) answered++;
                        return;
                    }
                    if (ans && typeof ans === 'object') {
                        if (Object.values(ans).some(v => String(v).trim() !== '')) answered++;
                    }
                });

                return { answered, total };
            };

            const { answered: partAnswered, total: partTotal } = getSinglePartProgress();
            const isPartComplete = partTotal > 0 && partAnswered === partTotal;

    const questionPanel = (
        <section
            id={`${id}-right-panel`}
            className={showQuestionSplit ? 'listening-split-left' : 'listening-right-panel'}
            style={
                showQuestionSplit
                    ? {
                        width: `${leftWidth}px`,
                        flex: `0 0 ${leftWidth}px`,
                        minWidth: 0,
                        paddingBottom: 'calc(var(--exam-footer-stack-height, 56px) + 170px)',
                    }
                    : { minWidth: 0 }
            }
        >
            <QuestionList
                questions={allQuestions}
                groups={testData.groups}
                answers={answers}
                submitted={submitted}
                highlightedQ={highlightedQ}
                setAnswers={setAnswers}
                handleChange={handleChange}
                setHighlightedQ={navigateToHighlightedQ}
                setRef={handleSetRef}
            />
            <ResultTable
                allQuestions={allQuestions}
                answers={answers}
                score={score}
                submitted={submitted}
                onExplainClick={handleExplainClick}
            />
        </section>
    );
    const resizeHandle = showQuestionSplit ? (
        <div
            id="resize-bar"
            className="resize-bar"
            role="separator"
            aria-label="Resize question and content panels"
            aria-orientation="vertical"
            aria-valuemin={typeof window !== "undefined" && window.innerWidth >= 768 ? 300 : 40}
            aria-valuemax={typeof window !== "undefined"
                ? Math.max(window.innerWidth >= 768 ? 300 : 40, window.innerWidth - 300)
                : leftWidth}
            aria-valuenow={Math.round(leftWidth)}
            tabIndex={0}
            onPointerDown={(event) => {
                event.preventDefault();
                setIsResizing(true);
            }}
            onKeyDown={(event) => {
                if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
                event.preventDefault();
                const container = document.querySelector('.listening-main-container');
                if (!container) return;
                const rect = container.getBoundingClientRect();
                const minPanelWidth = rect.width < 768 ? 40 : 300;
                const maxPanelWidth = Math.max(minPanelWidth, rect.width - minPanelWidth);
                const step = event.shiftKey ? 50 : 20;
                const direction = event.key === 'ArrowRight' ? 1 : -1;
                setLeftWidth((current) =>
                    Math.min(maxPanelWidth, Math.max(minPanelWidth, current + direction * step))
                );
            }}
        >
            <div className="resize-bar-left" aria-hidden="true"></div>
            <div className="resize-bar-right" aria-hidden="true"></div>
            <span className="resize-icon" aria-hidden="true"><FaArrowsAltH /></span>
        </div>
    ) : null;

    return (
        <div
            className={cn(
                "listening-app",
                (showNotesPanel || showExplanation || showScriptMode || showDictationMode) && "listening-app--notes-open",
                showDictationMode && "listening-app--dictation-open"
            )}
            style={
                {
                    '--annotation-color': annotationColor,
                    '--annotation-text-color': '#ffffff',
                } as React.CSSProperties
            }
        >
            <nav className="top-menu-simple">
                <div className="menu-content">
                    <div className="left-section">
                        <div className="test-info">
                            <h2>{testData.title}</h2>
                            <div className="user-info">
                                <span>Test taker ID: {currentUserInfo?.data?.firstName} {currentUserInfo?.data?.lastName}</span>
                                {isReviewMode && (
                                    <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginTop: 6 }}>
                                        <span style={{ opacity: 0.8 }}>Attempts:</span>
                                        <select
                                            value={selectedAttemptId ?? ''}
                                            onChange={(e) => setSelectedAttemptId(Number(e.target.value))}
                                            disabled={!attempts.length}
                                            style={{ padding: '4px 8px', borderRadius: 6, border: '1px solid #ccc' }}
                                        >
                                            {!attempts.length ? (
                                                <option value="">No attempts</option>
                                            ) : (
                                                attempts.map((a, idx) => {
                                                    const timeLabel = a.createdAt ? new Date(a.createdAt).toLocaleString() : `Attempt ${idx + 1}`;
                                                    return (
                                                        <option key={a.id} value={a.id}>
                                                            {`#${attempts.length - idx} • ${timeLabel} • ${a.correctCount}/${a.total}`}
                                                        </option>
                                                    );
                                                })
                                            )}
                                        </select>
                                    </div>
                                )}
                            </div>

                        </div>
                    </div>
                    <div className="mobile-toolbar-slot">
                        <button
                            type="button"
                            className={cn("mobile-action-btn mobile-action-primary", showScriptMode && "mobile-action-primary-active")}
                            onClick={() => {
                                setShowScriptMode((prev) => {
                                    const next = !prev;
                                    if (next) {
                                        setShowExplanation(false);
                                        setShowNotesPanel(false);
                                        setShowDictationMode(false);
                                    }
                                    return next;
                                });
                            }}
                        >
                            <FaPlay />
                            <span>Replay</span>
                        </button>
                        <button
                            type="button"
                            className={cn("mobile-action-btn mobile-action-secondary", showDictationMode && "mobile-action-secondary-active")}
                            onClick={() => {
                                setShowDictationMode((prev) => {
                                    const next = !prev;
                                    if (next) {
                                        setShowScriptMode(false);
                                        setShowExplanation(false);
                                        setShowNotesPanel(false);
                                    }
                                    return next;
                                });
                            }}
                        >
                            <FaClipboardCheck />
                            <span>Dictation</span>
                        </button>
                        <button
                            type="button"
                            className={cn("mobile-action-btn mobile-action-secondary", showExplanation && "mobile-action-secondary-active")}
                            onClick={() => {
                                if (!showExplanation) {
                                    setShowScriptMode(false);
                                    setShowDictationMode(false);
                                    setShowNotesPanel(false);
                                    handleExplainClick();
                                } else {
                                    setShowExplanation(false);
                                }
                            }}
                        >
                            <FaRegQuestionCircle />
                            <span>Explanation</span>
                        </button>
                        <button
                            type="button"
                            className={cn("mobile-action-btn mobile-action-secondary", showNotesPanel && "mobile-action-secondary-active")}
                            onClick={() => {
                                setShowNotesPanel((value) => {
                                    const next = !value;
                                    if (next) {
                                        setShowScriptMode(false);
                                        setShowDictationMode(false);
                                        setShowExplanation(false);
                                    }
                                    return next;
                                });
                            }}
                        >
                            <FaRegPenToSquare />
                            <span>Notes</span>
                        </button>
                        <Popover>
                            <PopoverTrigger asChild>
                                <button
                                    className="icon-btn mobile-menu-btn"
                                    type="button"
                                    aria-label="Open menu"
                                    title="Open menu"
                                >
                                    <FaEllipsisVertical />
                                </button>
                            </PopoverTrigger>
                            <PopoverContent align="end" sideOffset={8} className="mobile-toolbar-menu w-72 p-3">
                                <div className="space-y-3">
                                    <div className="mobile-menu-section-title">Edit</div>
                                    <div className="mobile-menu-card">
                                        <div className="mobile-menu-section-title">Annotation color</div>
                                        <div className="mt-2 mobile-color-grid">
                                            {[
                                                { label: 'Default', value: '#7D4A5A' },
                                                { label: 'Blue', value: '#1d4ed8' },
                                                { label: 'Green', value: '#0f766e' },
                                                { label: 'Orange', value: '#b45309' },
                                                { label: 'Purple', value: '#7c3aed' },
                                                { label: 'Slate', value: '#334155' },
                                            ].map((color) => (
                                                <button
                                                    key={color.value}
                                                    type="button"
                                                    className={`mobile-color-item ${annotationColor.toLowerCase() === color.value.toLowerCase() ? 'is-active' : ''}`}
                                                    onClick={() => setAnnotationColor(color.value)}
                                                    aria-pressed={annotationColor.toLowerCase() === color.value.toLowerCase()}
                                                >
                                                    <span
                                                        className="mobile-color-dot"
                                                        style={{ backgroundColor: color.value }}
                                                    />
                                                    <span>{color.label}</span>
                                                </button>
                                            ))}
                                        </div>
                                    </div>
                                    <button
                                        type="button"
                                        className="mobile-menu-action"
                                        onClick={() => setIsOptionsOpen(true)}
                                    >
                                        <FaBars />
                                        <span>Settings</span>
                                    </button>
                                </div>
                            </PopoverContent>
                        </Popover>
                    </div>

                    <div className="right-section">
                        {testData?.audio_url && (
                            <div className="header-audio-slot">
                                <button
                                    type="button"
                                    className="icon-btn listening-audio-toggle"
                                    aria-label={isAudioPanelOpen ? "Close audio controls" : "Open audio controls"}
                                    aria-expanded={isAudioPanelOpen}
                                    aria-controls="listening-audio-panel"
                                    onClick={() => setIsAudioPanelOpen((isOpen) => !isOpen)}
                                >
                                    <FaVolumeUp />
                                </button>
                                <div
                                    id="listening-audio-panel"
                                    className={cn("header-audio-panel", isAudioPanelOpen && "header-audio-panel--open")}
                                >
                                    <div className="header-audio-panel-heading">
                                        <span>Audio controls</span>
                                        <button
                                            type="button"
                                            className="icon-btn"
                                            aria-label="Close audio controls"
                                            onClick={() => setIsAudioPanelOpen(false)}
                                        >
                                            <FaTimes />
                                        </button>
                                    </div>
                                    <AudioPlayer ref={audioRef} audioSrc={testData.audio_url} onTimeUpdate={handleAudioTimeUpdate} />
                                </div>
                            </div>
                        )}
                        <span className="toolbar-divider" aria-hidden="true" />
                        <ToolbarTooltipButton
                            tooltip="Replay sentence"
                            aria-label="Replay sentence"
                            className={cn("icon-btn toolbar-primary-btn listening-replay-toolbar-btn", showScriptMode && "toolbar-primary-btn-active")}
                            onClick={() => {
                                setShowScriptMode((prev) => {
                                    const next = !prev;
                                    if (next) {
                                        setShowExplanation(false);
                                        setShowNotesPanel(false);
                                        setShowDictationMode(false);
                                    }
                                    return next;
                                });
                            }}
                        >
                            <FaPlay />
                            <span>Replay sentence</span>
                        </ToolbarTooltipButton>
                        <ToolbarTooltipButton
                            tooltip="Listen and dictate sentence by sentence"
                            className={cn("icon-btn toolbar-secondary-btn", showDictationMode && "toolbar-secondary-btn-active")}
                            onClick={() => {
                                setShowDictationMode((prev) => {
                                    const next = !prev;
                                    if (next) {
                                        setShowScriptMode(false);
                                        setShowExplanation(false);
                                        setShowNotesPanel(false);
                                    }
                                    return next;
                                });
                            }}
                        >
                            <FaClipboardCheck />
                            <span>Dictation</span>
                        </ToolbarTooltipButton>
                        <span className="toolbar-divider" aria-hidden="true" />
                        <ToolbarTooltipButton
                            tooltip="See explanations"
                            aria-label="See explanations"
                            className={cn("icon-btn toolbar-secondary-btn listening-explanation-toolbar-btn", showExplanation && "toolbar-secondary-btn-active")}
                            onClick={() => {
                                if (!showExplanation) {
                                    setShowScriptMode(false);
                                    setShowDictationMode(false);
                                    setShowNotesPanel(false);
                                    handleExplainClick();
                                } else {
                                    setShowExplanation(false);
                                }
                            }}
                        >
                            <FaRegQuestionCircle />
                            <span>See explanations</span>
                        </ToolbarTooltipButton>
                        <span className="toolbar-divider" aria-hidden="true" />
                        <Popover>
                            <Tooltip>
                                <TooltipTrigger asChild>
                                    <PopoverTrigger asChild>
                                        <button
                                            className="icon-btn toolbar-utility-btn"
                                            type="button"
                                            aria-label="Edit annotation color"
                                        >
                                            <FaPalette />
                                        </button>
                                    </PopoverTrigger>
                                </TooltipTrigger>
                                <TooltipContent side="bottom">Edit annotation color</TooltipContent>
                            </Tooltip>
                            <PopoverContent align="end" sideOffset={8} className="w-72 p-3">
                                <div className="space-y-3">
                                    <div className="mobile-menu-section-title">Edit</div>
                                    <div className="mobile-menu-card">
                                        <div className="mobile-menu-section-title">Annotation color</div>
                                        <div className="mt-2 mobile-color-grid">
                                            {[
                                                { label: 'Default', value: '#7D4A5A' },
                                                { label: 'Blue', value: '#1d4ed8' },
                                                { label: 'Green', value: '#0f766e' },
                                                { label: 'Orange', value: '#b45309' },
                                                { label: 'Purple', value: '#7c3aed' },
                                                { label: 'Slate', value: '#334155' },
                                            ].map((color) => {
                                                const isActive = annotationColor.toLowerCase() === color.value.toLowerCase();
                                                return (
                                                    <button
                                                        key={color.value}
                                                        type="button"
                                                        className={`mobile-color-item ${isActive ? 'is-active' : ''}`}
                                                        onClick={() => setAnnotationColor(color.value)}
                                                        aria-pressed={isActive}
                                                    >
                                                        <span
                                                            className="mobile-color-dot"
                                                            style={{ backgroundColor: color.value }}
                                                        />
                                                        <span>{color.label}</span>
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    </div>
                                </div>
                            </PopoverContent>
                        </Popover>
                        <ToolbarTooltipButton
                            tooltip="Notes"
                            className={cn("icon-btn toolbar-secondary-btn toolbar-secondary-btn--icon-only", showNotesPanel && "toolbar-secondary-btn-active")}
                            type="button"
                            aria-label="Notes"
                            onClick={() => {
                                setShowNotesPanel((value) => {
                                    const next = !value;
                                    if (next) {
                                        setShowScriptMode(false);
                                        setShowDictationMode(false);
                                        setShowExplanation(false);
                                    }
                                    return next;
                                });
                            }}
                        >
                            <FaRegPenToSquare style={{ fontSize: 19 }} />
                        </ToolbarTooltipButton>
                        <span className="toolbar-divider" aria-hidden="true" />
                        <ToolbarTooltipButton
                            tooltip="Menu"
                            className="icon-btn toolbar-utility-btn"
                            onClick={() => setIsOptionsOpen(true)}
                        >
                            <FaBars />
                        </ToolbarTooltipButton>
                    </div>
                </div>
            </nav>
            <header className="listening-header">
                <div className="header-block">
                    <div className="header-title">{capitalizeFirstLetter(separateLettersAndNumbers(part))}</div>
                    <div className="header-desc">
                        Listen and answer questions {firstQuestionNumber}&ndash;{lastQuestionNumber}.
                    </div>
                </div>
            </header>

            <main className="listening-main-container">
                {questionPanel}
                {resizeHandle}

                {showContentPanel ? (
                    <div className="listening-side-panels listening-side-panels--dictation">
                        {showContentPanel ? (
                            showScriptMode || showDictationMode ? (
                                <div className="listening-split-right transcript-panel listening-side-panels__content">
                                    <div className="transcript-header transcript-header--compact">
                                        <div className="transcript-header-left">
                                            <div className={cn("transcript-title", showDictationMode && "dictation-panel-title")}>
                                                {showDictationMode ? (
                                                    <>
                                                        <span className="dictation-title-icon"><FaClipboardCheck /></span>
                                                        Dictation
                                                    </>
                                                ) : 'Transcript'}
                                            </div>
                                        </div>
                                        {!showDictationMode && (
                                            <div className="transcript-meta">
                                                {scriptData.length ? `${scriptData.length} lines` : 'No lines'}
                                            </div>
                                        )}
                                        {showDictationMode && (
                                            <button
                                                type="button"
                                                className="notes-panel__close"
                                                onClick={() => setShowDictationMode(false)}
                                                aria-label="Close dictation"
                                            >
                                                ×
                                            </button>
                                        )}
                                    </div>
                                    {showScriptMode && testData?.audio_url ? (
                                        <AudioScriptPlayer
                                            audioUrl={testData.audio_url}
                                            script={scriptData}
                                            height="calc(100% - 72px)"
                                            className="h-full transcript-body"
                                            showAudio={false}
                                            currentTime={audioCurrentTime}
                                            onSeek={(time) => {
                                                const audio = audioRef.current;
                                                if (!audio) return;
                                                audio.currentTime = time;
                                                audio.play().catch(() => { });
                                            }}
                                        />
                                    ) : showDictationMode ? (
                                        <>
                                            {testData?.audio_url && scriptData.length ? (
                                                <div className="dictation-list">
                                                    <div className="dictation-overview">
                                                        <div className="dictation-hero">
                                                            <div
                                                                className="dictation-ring"
                                                                style={{ '--dt-progress': `${dictationProgress}%` } as React.CSSProperties}
                                                                aria-label={`${dictationProgress}% checked`}
                                                            >
                                                                <span className="dictation-ring__value">{dictationProgress}<small>%</small></span>
                                                            </div>
                                                            <div className="dictation-hero__copy">
                                                                <p className="dictation-hero__eyebrow">Dictation practice</p>
                                                                <p className="dictation-hero__title">
                                                                    {dictationCheckedCount} of {scriptData.length} sentences checked
                                                                </p>
                                                                <div className="dictation-hero__stats">
                                                                    <span className="dictation-stat is-correct"><b>{dictationCorrectCount}</b> correct</span>
                                                                    <span className="dictation-stat is-incorrect"><b>{dictationCheckedCount - dictationCorrectCount}</b> to review</span>
                                                                    <span className="dictation-stat is-empty"><b>{scriptData.length - dictationCheckedCount}</b> left</span>
                                                                </div>
                                                            </div>
                                                        </div>
                                                        <p className="dictation-intro">
                                                            <FaInfoCircle aria-hidden="true" /> Play a sentence, type what you hear, then press <b>Check</b>.
                                                        </p>
                                                        <div className="dictation-audio-settings">
                                                            <div className="dictation-setting">
                                                                <span className="dictation-setting-label">Speed</span>
                                                                <Select
                                                                    value={String(dictationPlaybackRate)}
                                                                    onValueChange={(value) => {
                                                                        const rate = Number(value);
                                                                        setDictationPlaybackRate(rate);
                                                                        if (audioRef.current) audioRef.current.playbackRate = rate;
                                                                    }}
                                                                >
                                                                    <SelectTrigger className="dictation-settings-select dictation-speed-select" aria-label="Playback and read-aloud speed">
                                                                        <SelectValue />
                                                                    </SelectTrigger>
                                                                    <SelectContent align="end" className="dictation-speed-options">
                                                                        {[0.75, 1, 1.25, 1.5, 2].map((rate) => (
                                                                            <SelectItem key={rate} value={String(rate)}>
                                                                                {rate.toFixed(2).replace(/0+$/, '').replace(/\.$/, '')}×
                                                                            </SelectItem>
                                                                        ))}
                                                                    </SelectContent>
                                                                </Select>
                                                            </div>
                                                            <div className="dictation-setting dictation-voice-setting">
                                                                <span className="dictation-setting-label">Read-aloud voice</span>
                                                                <Select
                                                                    value={selectedSpeechVoice
                                                                        ? `${selectedSpeechVoice.name}|${selectedSpeechVoice.lang}|${selectedSpeechVoice.voiceURI}`
                                                                        : ''}
                                                                    onValueChange={(value) => {
                                                                        const voice = speechVoices.find(
                                                                            (item) => `${item.name}|${item.lang}|${item.voiceURI}` === value
                                                                        );
                                                                        if (voice) setSelectedSpeechVoice(voice);
                                                                    }}
                                                                    disabled={!speechVoices.length}
                                                                >
                                                                    <SelectTrigger
                                                                        className="dictation-settings-select dictation-voice-select"
                                                                        aria-label="Choose read-aloud voice"
                                                                        title={selectedSpeechVoice
                                                                            ? `${selectedSpeechVoice.name} (${selectedSpeechVoice.lang})`
                                                                            : 'No English voices available'}
                                                                    >
                                                                        <FaVolumeUp aria-hidden="true" />
                                                                        <SelectValue placeholder="No English voices available" />
                                                                    </SelectTrigger>
                                                                    <SelectContent align="end" className="dictation-voice-options">
                                                                        {speechVoices.map((voice) => (
                                                                            <SelectItem
                                                                                key={`${voice.name}|${voice.lang}|${voice.voiceURI}`}
                                                                                value={`${voice.name}|${voice.lang}|${voice.voiceURI}`}
                                                                            >
                                                                                {voice.name} ({voice.lang})
                                                                            </SelectItem>
                                                                        ))}
                                                                    </SelectContent>
                                                                </Select>
                                                            </div>
                                                        </div>
                                                    </div>
                                                    {scriptData.map((segment, index) => {
                                                        const userAnswer = dictationAnswers[index] ?? '';
                                                        const isCorrect =
                                                            normalizeDictationText(userAnswer) === normalizeDictationText(segment.text);
                                                        const isChecked = Boolean(checkedDictation[index]);
                                                        const isRevealed = Boolean(revealedDictation[index]);
                                                        const wordFeedback = isChecked
                                                            ? getDictationWordFeedback(userAnswer, segment.text)
                                                            : [];

                                                        return (
                                                            <article
                                                                className={cn(
                                                                    "dictation-card",
                                                                    isChecked && (isCorrect ? "dictation-card--correct" : "dictation-card--incorrect")
                                                                )}
                                                                key={`${segment.start}-${index}`}
                                                            >
                                                                <div className="dictation-card-header">
                                                                    <div className="dictation-card-label">
                                                                        <span className="dictation-number">{String(index + 1).padStart(2, '0')}</span>
                                                                        <span className="dictation-card-title">Sentence {index + 1}</span>
                                                                        <span className="dictation-wave" aria-hidden="true"><i /><i /><i /><i /><i /></span>
                                                                        <span
                                                                            className={cn(
                                                                                "dictation-status",
                                                                                isChecked ? (isCorrect ? "is-correct" : "is-incorrect") : userAnswer.trim() ? "is-draft" : "is-empty"
                                                                            )}
                                                                        >
                                                                            {isChecked ? (isCorrect ? 'Correct' : 'Review') : userAnswer.trim() ? 'Typing' : 'To do'}
                                                                        </span>
                                                                    </div>
                                                                    <div className="dictation-audio-actions">
                                                                        <button
                                                                            type="button"
                                                                            className="dictation-play-button"
                                                                            onClick={() => playDictationSegment(index)}
                                                                            title="Play this sentence"
                                                                            aria-label={`Play sentence ${index + 1}`}
                                                                        >
                                                                            <FaPlay />
                                                                            <span>Play audio</span>
                                                                        </button>
                                                                        <button
                                                                            type="button"
                                                                            className={cn(
                                                                                "dictation-read-button",
                                                                                speakingDictationIndex === index && "is-speaking"
                                                                            )}
                                                                            onClick={() => readDictationSegment(index)}
                                                                            disabled={!speechVoices.length}
                                                                            title={speechVoices.length ? "Read this sentence aloud" : "No English speech voice is available in this browser"}
                                                                        >
                                                                            <FaVolumeUp />
                                                                            <span>{speakingDictationIndex === index ? 'Stop reading' : 'Read aloud'}</span>
                                                                        </button>
                                                                    </div>
                                                                </div>
                                                                <textarea
                                                                    aria-label={`Your dictation for sentence ${index + 1}`}
                                                                    className="dictation-input"
                                                                    placeholder="Type what you hear..."
                                                                    value={userAnswer}
                                                                    onChange={(event) => {
                                                                        const value = event.target.value;
                                                                        setDictationAnswers((previous) => ({ ...previous, [index]: value }));
                                                                        setCheckedDictation((previous) => ({ ...previous, [index]: false }));
                                                                    }}
                                                                    rows={2}
                                                                />
                                                                {isChecked && (
                                                                    <div className="dictation-word-feedback" aria-label="Word-by-word dictation feedback">
                                                                        {wordFeedback.map((word, wordIndex) => (
                                                                            <span
                                                                                key={`${word.status}-${wordIndex}`}
                                                                                className={`dictation-word dictation-word--${word.status}`}
                                                                                title={word.expected ? `Expected: ${word.expected}` : undefined}
                                                                            >
                                                                                {word.status === 'missing' ? `Missing: ${word.text}` : word.text}
                                                                            </span>
                                                                        ))}
                                                                    </div>
                                                                )}
                                                                <div className="dictation-actions">
                                                                    <button
                                                                        type="button"
                                                                        className="dictation-check-button"
                                                                        disabled={!userAnswer.trim()}
                                                                        onClick={() => setCheckedDictation((previous) => ({ ...previous, [index]: true }))}
                                                                    >
                                                                        Check answer
                                                                    </button>
                                                                    <button
                                                                        type="button"
                                                                        className="dictation-reveal-button"
                                                                        onClick={() =>
                                                                            setRevealedDictation((previous) => ({ ...previous, [index]: !previous[index] }))
                                                                        }
                                                                    >
                                                                        {isRevealed ? 'Hide answer' : 'Show answer'}
                                                                    </button>
                                                                    {isChecked && (
                                                                        <span className={cn('dictation-feedback', isCorrect ? 'is-correct' : 'is-incorrect')}>
                                                                            {isCorrect ? 'Perfect!' : 'Review the highlighted words'}
                                                                        </span>
                                                                    )}
                                                                </div>
                                                                {isRevealed && <p className="dictation-correct-answer">{segment.text}</p>}
                                                            </article>
                                                        );
                                                    })}
                                                </div>
                                            ) : (
                                                <div style={{ padding: 16, color: '#666' }}>No transcript available.</div>
                                            )}
                                        </>
                                    ) : (
                                        <div style={{ padding: 16, color: '#666' }}>No transcript available.</div>
                                    )}
                                </div>
                            ) : (
                                <div className="listening-split-right listening-side-panels__content" style={{ display: 'flex' }}>
                                    <ExplanationModal
                                        open={showExplanation}
                                        onClose={() => setShowExplanation(false)}
                                        content={loadingExplanation ? "Đang tải..." : explanationContent}
                                        title={`Explanation`}
                                    />
                                </div>
                            )
                        ) : null}
                    </div>
                ) : null}

                {(showNotesPanel || showExplanation || showScriptMode) && (
                    <div
                        className="notes-panel-shell"
                        style={{
                            top: 0,
                            right: 0,
                            bottom: 0,
                            width: notesPanelWidth,
                            flex: `0 0 ${notesPanelWidth}`,
                        }}
                    >
                        {showExplanation ? (
                            <ExplanationSidebar
                                content={loadingExplanation ? "Đang tải..." : explanationContent}
                                onClose={() => setShowExplanation(false)}
                            />
                        ) : showScriptMode ? (
                            <ReplaySidebar
                                audioUrl={testData.audio_url}
                                script={scriptData}
                                currentTime={audioCurrentTime}
                                onSeek={(time) => {
                                    const audio = audioRef.current;
                                    if (!audio) return;
                                    audio.currentTime = time;
                                    audio.play().catch(() => {});
                                }}
                                onClose={() => setShowScriptMode(false)}
                            />
                        ) : <NotesSidebar
                            title={capitalizeFirstLetter(separateLettersAndNumbers(part))}
                            notes={notesPanelItems}
                            activeNoteKey={activeNoteKey}
                            onClosePanel={() => setShowNotesPanel(false)}
                            onChangeNote={(noteKey, content) => {
                                const note = notesPanelItems.find((item) => item.noteKey === noteKey);
                                if (!note) return;
                                notesApiMap[note.sourceKey]?.updateNoteContent(note.id, content);
                            }}
                            onDeleteNote={(noteKey) => {
                                const note = notesPanelItems.find((item) => item.noteKey === noteKey);
                                if (!note) return;
                                notesApiMap[note.sourceKey]?.deleteNote(note.id);
                            }}
                            onActivateNote={(noteKey) => {
                                const note = notesPanelItems.find((item) => item.noteKey === noteKey);
                                if (!note) return;
                                notesApiMap[note.sourceKey]?.activateNote(note.id);
                            }}
                        />}
                    </div>
                )}
            </main>

            {!showResultDialog && (
                <footer className="bottom-status">
                    {testData && !showScriptMode && !showDictationMode && !showExplanation && (
                        <QuestionNavButtons
                            current={highlightedQ}
                            questions={allQuestions}
                            onChange={navigateToHighlightedQ}
                        />
                    )}
                    <div className={`part-label ${isPartComplete ? 'complete' : 'incomplete'}`}>
                        {capitalizeEachWord(separateLettersAndNumbers(part))}
                    </div>
                    <ProgressBar
                        groups={testData.groups}
                        getMultiRange={getMultiRange}
                        getMultiSquareColor={getMultiSquareColor}
                        getSquareColor={getSquareColor}
                        setHighlightedQ={navigateToHighlightedQ}
                        current={highlightedQ}
                        variant="inline"
                    />
                </footer>
            )}
            <OptionsModal
                isOpen={isOptionsOpen}
                onClose={() => setIsOptionsOpen(false)}
            />

            <ConfirmDialog
                open={openDialog}
                onConfirm={() => {
                    setOpenDialog(false);
                    handleSubmit();
                }}
                onCancel={() => setOpenDialog(false)}
                message={''}
            />

            <ConfirmDialog
                open={showExitConfirm}
                title="Exit test?"
                message="If you exit now, your current listening test progress will be lost. Do you really want to leave this test?"
                confirmText="Exit"
                cancelText="Continue"
                onConfirm={() => {
                    setShowExitConfirm(false);
                    window.history.back();
                }}
                onCancel={() => setShowExitConfirm(false)}
            />

            <SinglePartResultDialog
                open={showResultDialog}
                onOpenChange={setShowResultDialog}
                score={score}
                total={allQuestions.reduce((sum, q) => (q.type === 'MULTI' && Array.isArray(q.answers) ? sum + q.answers.length : sum + 1), 0)}
                partNumber={Number(part.replace('part', '') || 0)}
            />
      {!showResultDialog && (
        <ExamSystemFooter
          onExit={() => setShowExitConfirm(true)}
          rightAction={
            !submitted ? (
              <button
                type="button"
                className="exam-system-footer__submit"
                onClick={() => setOpenDialog(true)}
                aria-label="Submit test"
              >
                <FaClipboardCheck />
                <span>Submit</span>
              </button>
            ) : null
          }
        />
      )}
        </div>
    );
};

export default ListeningTestPage;
