
import { useState, useEffect, useRef } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useRoute } from "wouter";
import AudioUpload from "../components/audio-upload";
import QuestionGroupForm from "@components/question-group-form";
import JsonPreviewModal from "@components/json-preview-modal";
import BackgroundImagePicker from "@components/background-image-picker";
import { Card, CardContent, CardHeader, CardTitle } from "@components/ui/card";
import { Button } from "@components/ui/button";
import JsonImportCard from "@components/json-import-card";
import type { ExportedTest } from "../lib/test-json";
import { Checkbox } from "@components/ui/checkbox";
import { Input } from "@components/ui/input";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@components/ui/form";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@components/ui/select";
import { Textarea } from "@components/ui/textarea";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useToast } from "@hooks/use-toast";
import { apiRequest, queryClient } from "@lib/queryClient";
import { generateTestJSON } from "@lib/test-utils";
import type { QuestionGroup, Test } from "@shared/schemaAdmin";
import { api } from "../lib/api";
import { Editor } from "@tinymce/tinymce-react";
import { tinymceConfig } from "../lib/utils";
import { navigate } from "wouter/use-browser-location";
import { Eye, EyeOff } from "lucide-react";

const listeningFormSchema = z.object({
    title: z.string().min(1, "Title is required"),
    time: z.number().min(1, "Time must be at least 1 minute"),
    test_type: z.enum(["single_part", "full_test"]),
    part_number: z.number().min(1).max(4).optional(),
    audio_url: z.string().url("Audio URL is required").optional(),
    start_question_number: z.number().min(1, "Start question number must be at least 1").default(1),
    locked: z.boolean().default(false),
    password: z.string().optional(),
    testLevel: z.enum(["normal", "basic"]).default("normal"),
    explanation: z.string().optional(),
    script: z.string().optional(),
    backgroundImageURL: z.string().optional(),
}).refine(data => {
    if (data.locked && (!data.password || data.password.length < 4)) {
        return false;
    }
    return true;
}, {
    message: "Password must be at least 4 characters long when the test is locked.",
    path: ["password"],
});

type ListeningFormData = z.infer<typeof listeningFormSchema>;

export default function CreateListeningTest() {
    const [, params] = useRoute("/admin/create-listening-test/:id");
    const testId = params?.id ? parseInt(params.id) : null;
    const isEditing = testId !== null;

    const { toast } = useToast();
    const [questionGroups, setQuestionGroups] = useState<QuestionGroup[]>([]);
    const [currentPart, setCurrentPart] = useState(1);
    const [formKey, setFormKey] = useState(0);
    const [isTranscribingScript, setIsTranscribingScript] = useState(false);
    const [parts, setParts] = useState<{
        [key: number]: {
            audio_url: string;
            groups: QuestionGroup[];
        }
    }>({
        1: { audio_url: "", groups: [] },
        2: { audio_url: "", groups: [] },
        3: { audio_url: "", groups: [] },
        4: { audio_url: "", groups: [] }
    });
    const [showJsonPreview, setShowJsonPreview] = useState(false);
    const [showPassword, setShowPassword] = useState(false);
    const pendingAudioCleanupRef = useRef<string>("");

    const form = useForm<ListeningFormData>({
        resolver: zodResolver(listeningFormSchema),
        defaultValues: {
            title: "",
            time: 30,
            test_type: "single_part",
            part_number: 1,
            audio_url: "",
            start_question_number: 1,
            locked: false,
            password: "",
            testLevel: "normal",
            explanation: "",
            script: "",
            backgroundImageURL: "",
        },
    });

    const watchedPartNumber = form.watch("part_number");
    const watchedTestType = form.watch("test_type");

    const getDefaultStartQuestionNumber = (partNumber?: number) => {
        switch (partNumber) {
            case 2:
                return 11;
            case 3:
                return 21;
            case 4:
                return 31;
            case 1:
            default:
                return 1;
        }
    };

    const normalizeMediaUrl = (url?: string | null) => {
        const trimmed = (url || "").trim();
        if (!trimmed) return "";
        return trimmed.split("?")[0].split("#")[0];
    };

    const deleteUploadedAudio = async (url?: string | null, showToastOnError = false) => {
        const normalizedUrl = normalizeMediaUrl(url);
        if (!normalizedUrl) return;

        try {
            await api.deleteUploadedAudio(normalizedUrl);
        } catch (error) {
            console.error("Failed to delete uploaded audio:", error);
            if (showToastOnError) {
                toast({
                    title: "Warning",
                    description: "Audio was removed from the form, but the file could not be deleted from the server.",
                    variant: "destructive",
                    duration: 4000,
                });
            }
        }
    };

    const handleAudioUploadStart = (currentUrl: string) => {
        pendingAudioCleanupRef.current = normalizeMediaUrl(currentUrl || form.getValues("audio_url"));
    };

    const handleAudioUploadSuccess = (url: string, transcript?: string) => {
        const previousUrl = pendingAudioCleanupRef.current;
        pendingAudioCleanupRef.current = "";

        setTimeout(async () => {
            form.setValue("audio_url", `${url}?t=${Date.now()}`);
            if (transcript && transcript.trim()) {
                form.setValue("script", transcript.trim(), {
                    shouldDirty: true,
                    shouldTouch: true,
                    shouldValidate: true,
                });
                toast({
                    title: "Transcript generated",
                    description: "Audio Script (with timestamps) was filled automatically.",
                    duration: 4000,
                });
            }
            if (previousUrl && previousUrl !== normalizeMediaUrl(url)) {
                await deleteUploadedAudio(previousUrl);
            }
        }, 1800);
    };

    // Load existing test if editing
    const { data: existingTest, isLoading: isLoadingTest } = useQuery<Test>({
        queryKey: ["/api/tests", testId],
        queryFn: () => api.getListeningPartDetail(testId!),
        enabled: isEditing,
    });

    useEffect(() => {
        if (existingTest) {
            console.log("Loaded existing test:", existingTest);
            form.reset({
                title: existingTest.title || "",
                time: Number(existingTest.time) || 20, // Đảm bảo time là một số
                test_type: "single_part",
                part_number: existingTest.part_number || 1,
                audio_url: existingTest.audio_url || "",
                start_question_number: getDefaultStartQuestionNumber(existingTest.part_number || 1),
                locked: !!existingTest.locked, // Đảm bảo locked là một boolean
                password: existingTest.password || "",
                testLevel: existingTest.isBasic ? "basic" : "normal",
                explanation: existingTest.explanation || "",
                script: Array.isArray(existingTest.passage) ? existingTest.passage.join('\n') : (existingTest.passage || ""),
                backgroundImageURL: existingTest.backgroundImageURL || "",
            });

            // Tạo một bản sao sâu (deep copy) để đảm bảo các component con nhận được prop mới và render lại
            if (Array.isArray(existingTest.groups)) {
                // --- GIẢI PHÁP: Chuyển đổi dữ liệu trước khi set state ---
                // Vấn đề gốc rễ là cấu trúc dữ liệu từ API (existingTest) có thể không
                // khớp 100% với cấu trúc mà component QuestionGroupForm mong đợi.
                // Ví dụ: API có thể trả về `answers: ["Đáp án A"]` (một mảng),
                // nhưng form bên trong lại cần một trường tên là `answer: "Đáp án A"` (một chuỗi).
                // Ta cần chuyển đổi (map) dữ liệu cho đúng.
                const transformedGroups = existingTest.groups.map(group => ({
                    ...group,
                    questions: group.questions.map((q: { answers: any[] }) => {
                        let newAnswer;
                        const apiAnswers = q.answers;

                        // Tùy thuộc vào loại câu hỏi, trường 'answer' phải là một chuỗi hoặc một mảng.
                        // Chúng ta chuyển đổi mảng `answers` thô từ API sang định dạng chính xác.
                        switch (group.type) {
                            case "TFNG":
                            case "YNNG":
                            case "MCQ":
                            case "MATCH_TABLE":
                            case "DRAG_DROP":
                            case "DROPDOWN":
                                // Các loại này mong đợi một câu trả lời chuỗi duy nhất.
                                newAnswer = Array.isArray(apiAnswers) ? apiAnswers[0] || "" : "";
                                break;
                            case "MULTI":
                            case "FILL_BLANKS":
                                // Các loại này mong đợi một mảng câu trả lời.
                                newAnswer = Array.isArray(apiAnswers) ? apiAnswers : [];
                                break;
                            default:
                                newAnswer = Array.isArray(apiAnswers) ? apiAnswers : [];
                        }
                        return { ...q, answer: newAnswer };
                    })
                }));

                setQuestionGroups(transformedGroups);
                setFormKey(prevKey => prevKey + 1); // Thay đổi key để buộc re-mount
            }
        }
    }, [existingTest, form]);

    useEffect(() => {
        if (watchedTestType !== "single_part") return;

        form.setValue("start_question_number", getDefaultStartQuestionNumber(watchedPartNumber || 1), {
            shouldDirty: false,
            shouldTouch: false,
            shouldValidate: true,
        });
    }, [form, watchedPartNumber, watchedTestType]);

    const handleJsonImported = (t: ExportedTest) => {
        const opts = { shouldDirty: true, shouldValidate: true };
        form.setValue("test_type", "single_part", opts);
        form.setValue("title", t.title, opts);
        form.setValue("time", Number(t.time) || 20, opts);
        form.setValue("explanation", t.explanation ?? "", opts);
        form.setValue("testLevel", t.isBasic ? "basic" : "normal", opts);
        form.setValue("backgroundImageURL", t.backgroundImageURL ?? "", opts);
        form.setValue("audio_url", t.audio_url ?? "", opts);
        form.setValue("script", t.passage ?? "", opts);
        form.setValue("part_number", t.part_number, opts);
        setQuestionGroups(t.groups as QuestionGroup[]);
        setFormKey((k) => k + 1); // re-mount group forms so editors pick up the imported content
    };

    // Mutation for creating test
    const createListeningMutation = useMutation({
        mutationFn: (payload: any) => api.createListeningTest(payload),
        onSuccess: (data, variables) => {
            queryClient.invalidateQueries({ queryKey: ["part-list-by-type", "Reading"] });
            queryClient.invalidateQueries({ queryKey: ["part-list-by-type", "Listening"] });
            toast({
                title: "Success",
                description: "Listening test created successfully",
                duration: 3000,
            });
            if (variables?.test_type === "single_part" && data?.section_id) {
                navigate(`/admin/create-listening-test/${data.section_id}`, { replace: true });
                return;
            }
            form.reset();
            setQuestionGroups([]);
            setParts({
                1: { audio_url: "", groups: [] },
                2: { audio_url: "", groups: [] },
                3: { audio_url: "", groups: [] },
                4: { audio_url: "", groups: [] }
            });
        },
        onError: () => {
            toast({
                title: "Error",
                description: "Failed to create listening test",
                variant: "destructive",
                duration: 3000,
            });
        },
    });

    // Mutation for updating test
    const updateListeningMutation = useMutation({
        mutationFn: (payload: any) => {
            if (!testId) { // Giữ nguyên kiểm tra testId
                return Promise.reject(new Error("Cannot update test: Existing section ID not found."));
            }
            return api.updateListeningPart(testId, payload); // Giữ nguyên, đã đúng
        },
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ["/api/tests", testId] });
            queryClient.invalidateQueries({ queryKey: ["part-list-by-type", "Reading"] });
            queryClient.invalidateQueries({ queryKey: ["part-list-by-type", "Listening"] });
            toast({
                title: "Success",
                description: "Listening test updated successfully",
                duration: 3000,
            });
            navigate("/admin/tests?type=listening", { replace: true });
        },
        onError: (error) => {
            console.error("Failed to update test:", error);
            toast({
                title: "Error",
                description: "Failed to update test",
                variant: "destructive",
                duration: 3000,
            });
        },
    });

    // Handle submit
    const onSubmit = (data: ListeningFormData) => {
        if (isEditing) { // Sửa logic cho trường hợp update
            const payload = {
                title: data.title,
                time: String(data.time), // Chuyển time thành chuỗi
                audio_url: data.audio_url,
                part_number: data.part_number || 1,
                groups: questionGroups,
                locked: data.locked,
                isBasic: data.testLevel === 'basic',
                password: data.password,
                explanation: data.explanation,
                passage: data.script || "",
                backgroundImageURL: data.backgroundImageURL || "",
            };
            updateListeningMutation.mutate(payload);
        } else {
            // Logic cho trường hợp create (giữ nguyên)
            const listeningSections = data.test_type === "full_test"
                ? Object.values(parts).map((part, idx) => ({
                    title: data.title + ` - Part ${idx + 1}`, time: String(data.time), audio_url: part.audio_url, part_number: idx + 1, passage: data.script || "", groups: part.groups, locked: data.locked, password: data.password, explanation: data.explanation, backgroundImageURL: "",
                }))
                : [{
                    title: data.title, time: String(data.time), audio_url: data.audio_url, part_number: data.part_number || 1, passage: data.script || "", groups: questionGroups, locked: data.locked, password: data.password, isBasic: data.testLevel === 'basic', explanation: data.explanation, backgroundImageURL: data.backgroundImageURL || "",
                }];

            const payload = {
                description: data.title,
                test_type: data.test_type,
                listening: listeningSections,
            };
            createListeningMutation.mutate(payload);
        }
    };

    const handleFetchAudioScript = async () => {
        const audioUrl = normalizeMediaUrl(form.getValues("audio_url"));

        if (!audioUrl) {
            toast({
                title: "Missing audio",
                description: "Please add an audio file before fetching the script.",
                variant: "destructive",
                duration: 4000,
            });
            return;
        }

        setIsTranscribingScript(true);
        try {
            const response = await api.transcribeUploadedAudio({ url: audioUrl });
            const script = response?.transcript?.script || response?.transcript_script || "";

            if (!script || !String(script).trim()) {
                toast({
                    title: "Transcript unavailable",
                    description: response?.transcription_warning || "The API could not generate a script for this audio.",
                    variant: "destructive",
                    duration: 5000,
                });
                return;
            }

            form.setValue("script", String(script).trim(), {
                shouldDirty: true,
                shouldTouch: true,
                shouldValidate: true,
            });

            toast({
                title: "Transcript loaded",
                description: "Audio Script (with timestamps) was filled automatically.",
                duration: 3000,
            });
        } catch (error) {
            console.error("Failed to fetch audio transcript:", error);
            toast({
                title: "Error",
                description: "Failed to fetch script from audio.",
                variant: "destructive",
                duration: 5000,
            });
        } finally {
            setIsTranscribingScript(false);
        }
    };

    const addQuestionGroup = (type: QuestionGroup["type"]) => {
        const newGroup: QuestionGroup = {
            type,
            instruction: "",
            questions: [],
        } as QuestionGroup;

        if (form.watch("test_type") === "full_test") {
            setParts(prev => ({
                ...prev,
                [currentPart]: {
                    ...prev[currentPart],
                    groups: [...prev[currentPart].groups, newGroup]
                }
            }));
        } else {
            setQuestionGroups([...questionGroups, newGroup]);
        }
    };

    const updateQuestionGroup = (index: number, group: QuestionGroup) => {
        const updated = [...questionGroups];
        updated[index] = group;
        setQuestionGroups(updated);
    };

    const removeQuestionGroup = (index: number) => {
        setQuestionGroups(questionGroups.filter((_, i) => i !== index));
    };

    const totalQuestions = questionGroups.reduce((sum, group) => sum + group.questions.length, 0);

    const readyToPublish =
        !!form.watch("title") &&
        (
            form.watch("test_type") === "full_test"
                ? Object.values(parts).some(
                    part =>
                        (part?.audio_url || "").trim() &&
                        (part?.groups || []).length > 0 &&
                        (part?.groups || []).some(group => (group?.questions || []).length > 0)
                )
                : (form.watch("audio_url") || "").trim() && questionGroups.length > 0 && totalQuestions > 0
        );

    if (isEditing && isLoadingTest) {
        return (
            <div className="flex h-screen items-center justify-center">
                <span className="text-lg text-gray-600">Loading test data...</span>
            </div>
        );
    }

    return (
        <>

            <header className="bg-white shadow-sm border-b border-gray-200 px-8 py-6">
                <div className="flex items-center justify-between">
                    <div>
                        <h2 className="text-2xl font-bold text-gray-900">
                            {isEditing ? "Edit Listening Test" : "Create New IELTS Listening Test"}
                        </h2>
                        <p className="text-gray-600 mt-1">
                            Design and configure your IELTS listening test with multiple question types
                        </p>
                    </div>
            <div className="flex items-center space-x-4">
                        {isEditing && (
                            <Button
                                type="button"
                                variant="outline"
                                onClick={() => navigate("/admin/tests?type=listening", { replace: true })}
                            >
                                Cancel
                            </Button>
                        )}
                        <Button
                            type="submit"
                            form="test-form-listening"
                            disabled={createListeningMutation.isPending || updateListeningMutation.isPending || !readyToPublish}
                            className="bg-blue-600 hover:bg-blue-700"
                        >
                            <i className="fas fa-check mr-2"></i>
                            {isEditing ? "Update Test" : "Publish Test"}
                        </Button>
                    </div>
                </div>
            </header>

            <div className="p-8">
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
                    <div className="lg:col-span-2 space-y-8">
                        {!isEditing && <JsonImportCard type="Listening" onImported={handleJsonImported} />}
                        <Form {...form}>
                            <form id="test-form-listening" onSubmit={form.handleSubmit(onSubmit, (errors) => {
                                console.log("VALIDATE ERROR", errors);
                            })}>
                                <Card className="mb-8">
                                    <CardHeader>
                                        <CardTitle className="flex items-center">
                                            <i className="fas fa-info-circle text-blue-600 mr-3"></i>
                                            Basic Information
                                        </CardTitle>
                                    </CardHeader>
                                    <CardContent className="space-y-6">
                                        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                                            {form.watch("test_type") === "single_part" && (
                                                <FormField
                                                    control={form.control}
                                                    name="part_number"
                                                    render={({ field }) => (
                                                        <FormItem>
                                                            <FormLabel>Part Number</FormLabel>
                                                            <FormControl>
                                                                <Select
                                                                    value={field.value?.toString()}
                                                                    onValueChange={(value) => {
                                                                        const nextPart = parseInt(value);
                                                                        field.onChange(nextPart);
                                                                        if (form.watch("test_type") === "single_part") {
                                                                            form.setValue("start_question_number", getDefaultStartQuestionNumber(nextPart), {
                                                                                shouldDirty: false,
                                                                                shouldTouch: false,
                                                                                shouldValidate: true,
                                                                            });
                                                                        }
                                                                    }}
                                                                >
                                                                    <SelectTrigger>
                                                                        <SelectValue placeholder="Select part" />
                                                                    </SelectTrigger>
                                                                    <SelectContent>
                                                                        <SelectItem value="1">Part 1</SelectItem>
                                                                        <SelectItem value="2">Part 2</SelectItem>
                                                                        <SelectItem value="3">Part 3</SelectItem>
                                                                        <SelectItem value="4">Part 4</SelectItem>
                                                                    </SelectContent>
                                                                </Select>
                                                            </FormControl>
                                                            <FormMessage />
                                                        </FormItem>
                                                    )}
                                                />
                                            )}

                                            <FormField
                                                control={form.control}
                                                name="time"
                                                render={({ field }) => (
                                                    <FormItem>
                                                        <FormLabel>Listening Time (minutes)</FormLabel>
                                                        <FormControl>
                                                            <Input
                                                                type="number"
                                                                {...field}
                                                                onChange={(e) => field.onChange(parseInt(e.target.value))}
                                                            />
                                                        </FormControl>
                                                        <FormMessage />
                                                    </FormItem>
                                                )}
                                            />
                                            <FormField
                                                control={form.control}
                                                name="start_question_number"
                                                render={({ field }) => (
                                                    <FormItem>
                                                        <FormLabel>Start Question Number</FormLabel>
                                                        <FormControl>
                                                            <Input
                                                                type="number"
                                                                min={1}
                                                                {...field}
                                                                onChange={e => field.onChange(Number(e.target.value))}
                                                            />
                                                        </FormControl>
                                                        <FormMessage />
                                                    </FormItem>
                                                )}
                                            />
                                        </div>

                                        <FormField
                                            control={form.control}
                                            name="title"
                                            render={({ field }) => (
                                                <FormItem>
                                                    <FormLabel>Test Name</FormLabel>
                                                    <FormControl>
                                                        <Input
                                                            type="text"
                                                            {...field}
                                                            onChange={(e) => field.onChange(e.target.value)}
                                                        />
                                                    </FormControl>
                                                    <FormMessage />
                                                </FormItem>
                                            )}
                                        />

                                        {form.watch("test_type") === "single_part" && (
                                            <FormField
                                                control={form.control}
                                                name="backgroundImageURL"
                                                render={({ field }) => (
                                                    <FormItem className="space-y-3">
                                                        <FormControl>
                                                            <BackgroundImagePicker
                                                                value={field.value || ""}
                                                                onChange={field.onChange}
                                                                title="Listening background image"
                                                                helperText="Pick a reusable background from the shared full test collection."
                                                            />
                                                        </FormControl>
                                                        <FormMessage />
                                                    </FormItem>
                                                )}
                                            />
                                        )}

                                        <FormField
                                            control={form.control}
                                            name="testLevel"
                                            render={({ field }) => (
                                                <FormItem>
                                                    <FormLabel>Test Level</FormLabel>
                                                    <Select onValueChange={field.onChange} value={field.value}>
                                                        <FormControl>
                                                            <SelectTrigger>
                                                                <SelectValue placeholder="Select a level" />
                                                            </SelectTrigger>
                                                        </FormControl>
                                                        <SelectContent>
                                                            <SelectItem value="normal">Normal</SelectItem>
                                                            <SelectItem value="basic">Basic</SelectItem>
                                                        </SelectContent>
                                                    </Select>
                                                    <FormMessage />
                                                </FormItem>
                                            )}
                                        />
                                        <FormField
                                            control={form.control}
                                            name="explanation"
                                            render={({ field }) => (
                                                <FormItem>
                                                    <FormLabel>Explanation</FormLabel>
                                                    <FormControl>
                                                        <Editor
                                                            tinymceScriptSrc="../../../tinymce/tinymce.min.js"
                                                            value={field.value}
                                                            onEditorChange={field.onChange}
                                                            init={tinymceConfig.init}
                                                        />
                                                    </FormControl>
                                                    <FormMessage />
                                                </FormItem>
                                            )}
                                        />

                                        <FormField
                                            control={form.control}
                                            name="script"
                                            render={({ field }) => (
                                                <FormItem>
                                                    <div className="mb-1 flex items-center justify-between gap-3">
                                                        <FormLabel>Audio Script (with timestamps)</FormLabel>
                                                        {isEditing && (
                                                            <Button
                                                                type="button"
                                                                variant="outline"
                                                                size="sm"
                                                                onClick={handleFetchAudioScript}
                                                                disabled={isTranscribingScript || !normalizeMediaUrl(form.watch("audio_url"))}
                                                            >
                                                                <i className="fas fa-magic mr-2"></i>
                                                                {isTranscribingScript ? "Fetching..." : "AI Fetch Script"}
                                                            </Button>
                                                        )}
                                                    </div>
                                                    <FormControl>
                                                        <Textarea
                                                            placeholder="(0:00) Section 1..."
                                                            className="min-h-[200px]"
                                                            {...field}
                                                        />
                                                    </FormControl>
                                                    <FormMessage />
                                                </FormItem>
                                            )}
                                        />

                                        <FormField
                                            control={form.control}
                                            name="locked"
                                            render={({ field }) => (
                                                <FormItem className="flex flex-row items-center space-x-3 space-y-0 rounded-md border p-4 shadow-sm">
                                                    <FormControl>
                                                        <Checkbox
                                                            checked={field.value}
                                                            onCheckedChange={field.onChange}
                                                        />
                                                    </FormControl>
                                                    <div className="space-y-1 leading-none">
                                                        <FormLabel>
                                                            Lock this test with a password
                                                        </FormLabel>
                                                    </div>
                                                </FormItem>
                                            )}
                                        />

                                        {form.watch("locked") && (
                                            <FormField
                                                control={form.control}
                                                name="password"
                                                render={({ field }) => (
                                                    <FormItem>
                                                        <FormLabel>Test Password</FormLabel>
                                                        <FormControl>
                                                            <div className="relative">
                                                                <Input
                                                                    type={showPassword ? "text" : "password"}
                                                                    placeholder="Enter password (min. 4 characters)"
                                                                    className={isEditing ? "pr-10" : undefined}
                                                                    {...field}
                                                                    value={field.value || ""}
                                                                />
                                                                {isEditing && (
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => setShowPassword((visible) => !visible)}
                                                                        className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-500 hover:text-gray-700"
                                                                        aria-label={showPassword ? "Hide test password" : "Show test password"}
                                                                        aria-pressed={showPassword}
                                                                    >
                                                                        {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                                                                    </button>
                                                                )}
                                                            </div>
                                                        </FormControl>
                                                        <FormMessage />
                                                    </FormItem>
                                                )}
                                            />
                                        )}
                                    </CardContent>
                                </Card>

                                {/* Audio URL Section */}
                                <Card className="mb-8">
                                    <CardHeader>
                                        <CardTitle className="flex items-center">
                                            <i className="fas fa-volume-up text-blue-600 mr-3"></i>
                                            Audio File
                                        </CardTitle>
                                    </CardHeader>
                                    <CardContent>


                                        <div className="space-y-4">
                                            <AudioUpload
                                                currentUrl={normalizeMediaUrl(form.watch("audio_url"))}
                                                onUploadStart={handleAudioUploadStart}
                                                onUploadSuccess={handleAudioUploadSuccess}
                                                onUploadError={(message) => {
                                                    toast({
                                                        title: "Transcript warning",
                                                        description: message,
                                                        duration: 5000,
                                                    });
                                                }}
                                                onRemoveCurrent={async (currentUrl) => {
                                                    await deleteUploadedAudio(currentUrl, true);
                                                    form.setValue("audio_url", "");
                                                    pendingAudioCleanupRef.current = "";
                                                }}
                                            />
                                        </div>
                                    </CardContent>
                                </Card>
                            </form>
                        </Form>

                        {/* Questions Section */}
                        <Card>
                            <CardHeader>
                                <div className="flex items-center justify-between">
                                    <CardTitle className="flex items-center">
                                        <i className="fas fa-question-circle text-blue-600 mr-3"></i>
                                        Questions ({
                                            form.watch("test_type") === "full_test"
                                                ? (parts[currentPart]?.groups || []).reduce((sum, group) => sum + (group?.questions || []).length, 0)
                                                : totalQuestions
                                        })
                                        {form.watch("test_type") === "full_test" && (
                                            <span className="ml-2 text-sm font-normal text-gray-600">
                                                - Part {currentPart}
                                            </span>
                                        )}
                                    </CardTitle>
                                </div>
                            </CardHeader>
                            <CardContent>
                                <div className="space-y-6">
                                    {(form.watch("test_type") === "full_test" ? (parts[currentPart]?.groups || []) : questionGroups).map((group, index, arr) => {
                                        const getUsedQuestionNumbers = (groups: any[]) =>
                                            groups.reduce((sum, group) => {
                                                if (group.type === "MULTI") {
                                                    return sum + (group.questions?.reduce((s: number, q: any) => s + (Array.isArray(q.answer) ? q.answer.length : 1), 0) || 0);
                                                }
                                                return sum + (group.questions?.length || 0);
                                            }, 0);

                                        const startNumber = form.watch("start_question_number") + getUsedQuestionNumbers(arr.slice(0, index)) - 1;

                                        return (
                                            <QuestionGroupForm
                                                key={`${formKey}-${index}`}
                                                group={group}
                                                onChange={(updatedGroup) => {
                                                    if (form.watch("test_type") === "full_test") {
                                                        setParts(prev => ({
                                                            ...prev,
                                                            [currentPart]: {
                                                                ...prev[currentPart],
                                                                groups: (prev[currentPart]?.groups || []).map((g, i) => i === index ? updatedGroup : g)
                                                            }
                                                        }));
                                                    } else {
                                                        updateQuestionGroup(index, updatedGroup);
                                                    }
                                                }}
                                                onRemove={() => {
                                                    if (form.watch("test_type") === "full_test") {
                                                        setParts(prev => ({
                                                            ...prev,
                                                            [currentPart]: {
                                                                ...prev[currentPart],
                                                                groups: (prev[currentPart]?.groups || []).filter((_, i) => i !== index)
                                                            }
                                                        }));
                                                    } else {
                                                        removeQuestionGroup(index);
                                                    }
                                                }}
                                                startNumber={startNumber}
                                            />
                                        );
                                    })}

                                    {/* Add Question Group */}
                                    <div className="border-2 border-dashed border-gray-300 rounded-lg p-6 text-center">
                                        <div className="mb-4">
                                            <i className="fas fa-plus-circle text-3xl text-gray-400"></i>
                                        </div>
                                        <h4 className="text-lg font-medium text-gray-900 mb-2">Add Question Group</h4>
                                        <p className="text-gray-600 mb-4">Choose a question type to add to your test</p>

                                        <div className="grid grid-cols-2 md:grid-cols-3 gap-3 max-w-2xl mx-auto">
                                            <Button
                                                type="button"
                                                variant="outline"
                                                className="p-3 h-auto flex-col"
                                                onClick={() => addQuestionGroup("FILL_BLANKS")}
                                            >
                                                <i className="fas fa-edit text-blue-500 mb-2"></i>
                                                <div className="font-medium">Fill Blanks</div>
                                            </Button>
                                            <Button
                                                type="button"
                                                variant="outline"
                                                className="p-3 h-auto flex-col"
                                                onClick={() => addQuestionGroup("TFNG")}
                                            >
                                                <i className="fas fa-check-circle text-green-500 mb-2"></i>
                                                <div className="font-medium">True/False/NG</div>
                                            </Button>
                                            <Button
                                                type="button"
                                                variant="outline"
                                                className="p-3 h-auto flex-col"
                                                onClick={() => addQuestionGroup("YNNG" as any)}
                                            >
                                                <i className="fas fa-check-square text-green-500 mb-2"></i>
                                                <div className="font-medium">Yes/No/NG</div>
                                            </Button>
                                            <Button
                                                type="button"
                                                variant="outline"
                                                className="p-3 h-auto flex-col"
                                                onClick={() => addQuestionGroup("MCQ")}
                                            >
                                                <i className="fas fa-list text-purple-500 mb-2"></i>
                                                <div className="font-medium">Multiple Choice</div>
                                            </Button>
                                            <Button
                                                type="button"
                                                variant="outline"
                                                className="p-3 h-auto flex-col"
                                                onClick={() => addQuestionGroup("MULTI")}
                                            >
                                                <i className="fas fa-check-double text-orange-500 mb-2"></i>
                                                <div className="font-medium">Multiple Select</div>
                                            </Button>
                                            <Button
                                                type="button"
                                                variant="outline"
                                                className="p-3 h-auto flex-col"
                                                onClick={() => addQuestionGroup("MATCH_TABLE")}
                                            >
                                                <i className="fas fa-table text-red-500 mb-2"></i>
                                                <div className="font-medium">Match Table</div>
                                            </Button>
                                            <Button
                                                type="button"
                                                variant="outline"
                                                className="p-3 h-auto flex-col"
                                                onClick={() => addQuestionGroup("DRAG_DROP")}
                                            >
                                                <i className="fas fa-hand-rock text-indigo-500 mb-2"></i>
                                                <div className="font-medium">Drag & Drop</div>
                                            </Button>
                                            <Button
                                                type="button"
                                                variant="outline"
                                                className="p-3 h-auto flex-col"
                                                onClick={() => addQuestionGroup("DROPDOWN")}
                                            >
                                                <i className="fas fa-caret-square-down text-teal-500 mb-2"></i>
                                                <div className="font-medium">Dropdown</div>
                                            </Button>
                                        </div>
                                    </div>
                                </div>
                            </CardContent>
                        </Card>
                    </div>

                    {/* Right Column - Stats and Tools */}
                    <div className="space-y-6">
                        <Card>
                            <CardHeader>
                                <CardTitle>Test Statistics</CardTitle>
                            </CardHeader>
                            <CardContent className="space-y-4">
                                <div className="flex justify-between items-center">
                                    <span className="text-gray-600">Total Questions</span>
                                    <span className="font-semibold text-gray-900">
                                        {form.watch("test_type") === "full_test"
                                            ? Object.values(parts).reduce((sum, part) => sum + (part?.groups || []).reduce((partSum, group) => partSum + (group?.questions || []).length, 0), 0)
                                            : totalQuestions
                                        }
                                    </span>
                                </div>
                                <div className="flex justify-between items-center">
                                    <span className="text-gray-600">Question Groups</span>
                                    <span className="font-semibold text-gray-900">
                                        {form.watch("test_type") === "full_test"
                                            ? Object.values(parts).reduce((sum, part) => sum + (part?.groups || []).length, 0)
                                            : questionGroups.length
                                        }
                                    </span>
                                </div>
                                <div className="flex justify-between items-center">
                                    <span className="text-gray-600">Listening Time</span>
                                    <span className="font-semibold text-gray-900">{form.watch("time")} min</span>
                                </div>
                            </CardContent>
                        </Card>

                        <Card>
                            <CardHeader>
                                <CardTitle>Validation Status</CardTitle>
                            </CardHeader>
                            <CardContent className="space-y-3">
                                <div className="flex items-center space-x-3">
                                    <i className={`fas fa-${form.watch("title") ? "check-circle text-green-500" : "times-circle text-red-500"}`}></i>
                                    <span className="text-sm text-gray-700">Title provided</span>
                                </div>
                                <div className="flex items-center space-x-3">
                                    <i className={`fas fa-${form.watch("test_type") === "full_test"
                                        ? Object.values(parts).some(part => (part?.audio_url || "").trim()) ? "check-circle text-green-500" : "times-circle text-red-500"
                                        : (form.watch("audio_url") || "").trim() ? "check-circle text-green-500" : "times-circle text-red-500"
                                        }`}></i>
                                    <span className="text-sm text-gray-700">Audio file added</span>
                                </div>
                                <div className="flex items-center space-x-3">
                                    <i className={`fas fa-${form.watch("test_type") === "full_test"
                                        ? Object.values(parts).some(part => (part?.groups || []).length > 0) ? "check-circle text-green-500" : "times-circle text-red-500"
                                        : questionGroups.length > 0 ? "check-circle text-green-500" : "times-circle text-red-500"
                                        }`}></i>
                                    <span className="text-sm text-gray-700">Questions configured</span>
                                </div>
                                <div className="flex items-center space-x-3">
                                    <i className={`fas fa-${form.watch("test_type") === "full_test"
                                        ? Object.values(parts).some(part => (part?.groups || []).some(group => (group?.questions || []).length > 0)) ? "check-circle text-green-500" : "times-circle text-red-500"
                                        : totalQuestions > 0 ? "check-circle text-green-500" : "times-circle text-red-500"
                                        }`}></i>
                                    <span className="text-sm text-gray-700">Has questions</span>
                                </div>

                                {form.watch("title") &&
                                    (form.watch("test_type") === "full_test"
                                        ? Object.values(parts).some(part => (part?.audio_url || "").trim() && (part?.groups || []).length > 0 && (part?.groups || []).some(group => (group?.questions || []).length > 0))
                                        : (form.watch("audio_url") || "").trim() && questionGroups.length > 0 && totalQuestions > 0
                                    ) && (
                                        <div className="pt-3 border-t border-gray-200">
                                            <div className="flex items-center space-x-2">
                                                <div className="w-2 h-2 bg-green-500 rounded-full"></div>
                                                <span className="text-sm font-medium text-green-700">Ready to publish</span>
                                            </div>
                                        </div>
                                    )}
                            </CardContent>
                        </Card>
                    </div>
                </div>
            </div>
            <JsonPreviewModal
                isOpen={showJsonPreview}
                onClose={() => setShowJsonPreview(false)}
                testData={generateTestJSON(
                    form.getValues(),
                    form.watch("audio_url") || "",
                    questionGroups,
                    form.watch("test_type") === "full_test"
                        ? Object.fromEntries(
                            Object.entries(parts).map(([k, v]) => [
                                k,
                                {
                                    passage: "",
                                    audio_url: v.audio_url,
                                    groups: v.groups
                                }
                            ])
                        )
                        : undefined
                )}
            />
        </>
    );
}
