<?php

namespace App\Http\Controllers;

use App\Http\Controllers\Controller;
use Illuminate\Http\Request;
use App\Models\Exam;
use App\Models\Section;

use App\Models\FullTest;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use App\Models\QuestionGroup;
use App\Models\Question;
use App\Models\AppSetting;
use App\Services\AppNotificationService;
class ExamController extends Controller
{
    public function __construct(private readonly AppNotificationService $notificationService)
    {
    }

    private const FULL_TEST_DEFAULT_IMAGE_KEYS = [
        'Reading' => 'full_test_default_image_reading_url',
        'Listening' => 'full_test_default_image_listening_url',
    ];
    private const LEGACY_FULL_TEST_DEFAULT_IMAGE_KEY = 'full_test_default_image_url';

    private function resolveFullTestBackgroundImage(?string $backgroundImageURL, string $type): string
    {
        $imageUrl = trim((string) $backgroundImageURL);
        if ($imageUrl !== '') {
            return $imageUrl;
        }

        $settingKey = self::FULL_TEST_DEFAULT_IMAGE_KEYS[$type] ?? self::LEGACY_FULL_TEST_DEFAULT_IMAGE_KEY;
        $defaultImage = trim((string) AppSetting::getValue($settingKey, ''));
        if ($defaultImage === '') {
            $defaultImage = trim((string) AppSetting::getValue(self::LEGACY_FULL_TEST_DEFAULT_IMAGE_KEY, ''));
        }
        if ($defaultImage !== '') {
            return $defaultImage;
        }

        throw new \InvalidArgumentException("Please provide a background image or configure a default {$type} full test image.");
    }

    private function getQuestionRangeEnd($group, $question): int
    {
        $answers = $question->answers ?? [];
        $answerCount = is_array($answers) ? count($answers) : 0;
        $questionNumber = (int) ($question->number ?? 0);

        if (($group->type ?? '') === 'MULTI' && $answerCount > 0) {
            return $questionNumber + $answerCount - 1;
        }

        return $questionNumber;
    }

    private function countSectionQuestions($section): int
    {
        $questions = $section->groups
            ->flatMap(function ($group) {
                return $group->questions->map(function ($question) use ($group) {
                    return [
                        'group' => $group,
                        'question' => $question,
                    ];
                });
            })
            ->sortBy(function ($item) {
                return (int) ($item['question']->number ?? 0);
            })
            ->values();

        if ($questions->isEmpty()) {
            return 0;
        }

        $firstQuestionNumber = (int) ($questions->first()['question']->number ?? 0);
        $lastItem = $questions->last();
        $lastQuestionNumber = $this->getQuestionRangeEnd($lastItem['group'], $lastItem['question']);

        return max($lastQuestionNumber - $firstQuestionNumber + 1, 0);
    }

    public function showReadingPartList($id)
    {
        return $this->getSectionsByExamAndType($id, 'Reading');
    }

    public function showListeningPartList($id)
    {
        return $this->getSectionsByExamAndType($id, 'Listening');
    }

    public function showReadingPartListByType()
    {
        return $this->listSectionsByType('Reading');
    }

    public function showListeningPartListByType()
    {
        return $this->listSectionsByType('Listening');
    }

    public function showWritingPartListByType()
    {
        return $this->listSectionsByType('Writing');
    }

    public function showSpeakingPartListByType()
    {
        return $this->listSectionsByType('Speaking');
    }

    public function showReadingList()
    {
        return $this->listExamsBySectionType('Reading');
    }

    public function showListeningList()
    {
        return $this->listExamsBySectionType('Listening');
    }

    public function showReading($id)
    {
        $exam = Exam::with('sections.groups.questions')->find($id);

        if (!$exam) {
            return response()->json(['message' => 'Exam not found'], 404);
        }

        return response()->json([
            'id' => $exam->id,
            'reading' => $this->getSectionsByType($exam, 'Reading'),
        ]);
    }

    public function showFullExam($id)
    {
        $exam = Exam::with('sections.groups.questions')->find($id);

        if (!$exam) {
            return response()->json(['message' => 'Exam not found'], 404);
        }

        return response()->json([
            'id' => $exam->id,
            'reading' => $this->getSectionsByType($exam, 'Reading'),
            'listening' => $this->getSectionsByType($exam, 'listening'),
        ]);
    }

    public function storeReading(Request $request)
    {
        if ($request->user()->role !== 'admin') {
            return response()->json([
                'message' => 'You are not authorized to perform this action.'
            ], 403);
        }

        $data = $request->validate([
            'description' => 'required|string|max:255',
            'reading' => 'required|array|min:1',
            'reading.*.title' => 'required|string|max:255',
            'reading.*.time' => 'required',
            'reading.*.passage' => 'required|string',
            'reading.*.part_number' => 'required|integer|min:1|max:3',
            'reading.*.isBasic' => 'nullable|boolean',
            'reading.*.backgroundImageURL' => 'nullable|string|max:255',
            'reading.*.explanation' => 'nullable|string',
            'reading.*.groups' => 'required|array|min:1',
            'reading.*.groups.*.type' => 'required|string',
            'reading.*.groups.*.instruction' => 'nullable|string',
            'reading.*.groups.*.imgContent' => 'nullable|string',
            'reading.*.groups.*.paragraph' => 'nullable|string',
            'reading.*.groups.*.choices' => 'nullable|array',
            'reading.*.groups.*.questions' => 'required|array|min:1',
            'reading.*.groups.*.questions.*.number' => 'required|integer',
            'reading.*.groups.*.questions.*.question' => 'nullable|string',
            'reading.*.groups.*.questions.*.answer' => 'nullable',
            'reading.*.groups.*.questions.*.options' => 'nullable|array',
        ]);

        $exam = Exam::create([
            'description' => $data['description'],
        ]);

        $sections = $this->saveSections($exam, $data['reading'] ?? [], 'Reading');
        foreach ($sections as $section) {
            $this->notificationService->notifyNewSection($section);
        }
        return response()->json([
            'message' => 'Exam created',
            'id' => $exam->id,
            'section_id' => $sections[0]->id ?? null,
            'section_ids' => collect($sections)->pluck('id')->values(),
        ], 201);
    }


    public function storeListening(Request $request)
    {
        if ($request->user()->role !== 'admin') {
            return response()->json([
                'message' => 'You are not authorized to perform this action.'
            ], 403);
        }

        $data = $request->validate([
            'description' => 'required|string|max:255',
            'listening' => 'required|array|min:1',
            'listening.*.title' => 'required|string|max:255',
            'listening.*.time' => 'required',
            'listening.*.audio_url' => 'required|string',
            'listening.*.passage' => 'required|string',
            'listening.*.part_number' => 'required|integer|min:1|max:4',
            'listening.*.backgroundImageURL' => 'nullable|string|max:255',
            'listening.*.explanation' => 'nullable|string',
            'listening.*.groups' => 'required|array|min:1',
            'listening.*.groups.*.type' => 'required|string',
            'listening.*.groups.*.instruction' => 'nullable|string',
            'listening.*.groups.*.imgContent' => 'nullable|string',
            'listening.*.groups.*.paragraph' => 'nullable|string',
            'listening.*.groups.*.choices' => 'nullable|array',
            'listening.*.groups.*.questions' => 'required|array|min:1',
            'listening.*.groups.*.questions.*.number' => 'required|integer',
            'listening.*.groups.*.questions.*.question' => 'nullable|string',
            'listening.*.groups.*.questions.*.answer' => 'nullable',
            'listening.*.groups.*.questions.*.options' => 'nullable|array',
        ]);

        $exam = Exam::create([
            'description' => $data['description'],
        ]);

        $sections = array_map(function ($section) {
            return array_merge([
                'passage' => null,
            ], $section);
        }, $data['listening'] ?? []);

        $createdSections = $this->saveSections($exam, $sections, 'Listening');
        foreach ($createdSections as $section) {
            $this->notificationService->notifyNewSection($section);
        }
        return response()->json([
            'message' => 'Listening exam created',
            'id' => $exam->id,
            'section_id' => $createdSections[0]->id ?? null,
            'section_ids' => collect($createdSections)->pluck('id')->values(),
        ], 201);
    }

    public function storeWriting(Request $request)
    {
        if ($request->user()->role !== 'admin') {
            return response()->json([
                'message' => 'You are not authorized to perform this action.'
            ], 403);
        }

        $data = $request->validate([
            'description' => 'string',
            'writing' => 'array',
        ]);

        $exam = Exam::create([
            'description' => $data['description'],
        ]);

        $sections = $this->saveSections($exam, $data['writing'] ?? [], 'Writing');
        foreach ($sections as $section) {
            $this->notificationService->notifyNewSection($section);
        }
        return response()->json(['message' => 'Exam created', 'id' => $exam->id], 201);
    }

    public function storeSpeaking(Request $request)
    {
        if ($request->user()->role !== 'admin') {
            return response()->json([
                'message' => 'You are not authorized to perform this action.'
            ], 403);
        }

        $data = $request->validate([
            'description' => 'required|string|max:255',
            'speaking' => 'required|array|min:1',
            'speaking.*.title' => 'required|string|max:255',
            'speaking.*.time' => 'nullable',
            'speaking.*.part_number' => 'required|integer|min:1|max:3',
            'speaking.*.examContent' => 'required|string',
            'speaking.*.sampleAnswer' => 'nullable|string',
            'speaking.*.audio_url' => 'nullable|string',
            'speaking.*.backgroundImageURL' => 'nullable|string|max:255',
        ]);

        $exam = Exam::create([
            'description' => $data['description'],
        ]);

        $sections = $this->saveSections($exam, $data['speaking'] ?? [], 'Speaking');
        foreach ($sections as $section) {
            $this->notificationService->notifyNewSection($section);
        }
        return response()->json(['message' => 'Exam created', 'id' => $exam->id], 201);
    }

    public function storeExam(Request $request)
    {
        if ($request->user()->role !== 'admin') {
            return response()->json([
                'message' => 'You are not authorized to perform this action.'
            ], 403);
        }

        $data = $request->validate([
            'description' => 'required|string|max:255',
            'reading' => 'nullable|array|min:1',
            'reading.*.title' => 'required|string|max:255',
            'reading.*.time' => 'required',
            'reading.*.passage' => 'required|string',
            'reading.*.part_number' => 'required|integer|min:1|max:4',
            'reading.*.backgroundImageURL' => 'nullable|string|max:255',
            'reading.*.explanation' => 'nullable|string',
            'reading.*.groups' => 'required|array|min:1',
            'reading.*.groups.*.type' => 'required|string',
            'reading.*.groups.*.instruction' => 'nullable|string',
            'reading.*.groups.*.imgContent' => 'nullable|string',
            'reading.*.groups.*.paragraph' => 'nullable|string',
            'reading.*.groups.*.choices' => 'nullable|array',
            'reading.*.groups.*.questions' => 'required|array|min:1',
            'reading.*.groups.*.questions.*.number' => 'required|integer',
            'reading.*.groups.*.questions.*.question' => 'nullable|string',
            'reading.*.groups.*.questions.*.answer' => 'nullable',
            'reading.*.groups.*.questions.*.options' => 'nullable|array',
            'listening' => 'nullable|array|min:1',
            'listening.*.title' => 'required|string|max:255',
            'listening.*.time' => 'required',
            'listening.*.audio_url' => 'required|string',
            'listening.*.passage' => 'required|string',
            'listening.*.part_number' => 'required|integer|min:1|max:4',
            'listening.*.backgroundImageURL' => 'nullable|string|max:255',
            'listening.*.explanation' => 'nullable|string',
            'listening.*.groups' => 'required|array|min:1',
            'listening.*.groups.*.type' => 'required|string',
            'listening.*.groups.*.instruction' => 'nullable|string',
            'listening.*.groups.*.imgContent' => 'nullable|string',
            'listening.*.groups.*.paragraph' => 'nullable|string',
            'listening.*.groups.*.choices' => 'nullable|array',
            'listening.*.groups.*.questions' => 'required|array|min:1',
            'listening.*.groups.*.questions.*.number' => 'required|integer',
            'listening.*.groups.*.questions.*.question' => 'nullable|string',
            'listening.*.groups.*.questions.*.answer' => 'nullable',
            'listening.*.groups.*.questions.*.options' => 'nullable|array',
        ]);

        $exam = Exam::create([
            'description' => $data['description'],
        ]);

        $readingSections = $this->saveSections($exam, $data['reading'] ?? [], 'Reading');
        $listeningSections = $this->saveSections($exam, $data['listening'] ?? [], 'Listening');
        foreach (array_merge($readingSections, $listeningSections) as $section) {
            $this->notificationService->notifyNewSection($section);
        }
        return response()->json(['message' => 'Exam created', 'id' => $exam->id], 201);
    }

    private function getSectionsByType($exam, $type)
    {
        return $exam->sections
            ->where('type', $type)
            ->values()
            ->map(function ($section) {
                return [
                    "title" => $section->title ?? '',
                    "time" => $section->time ?? '',
                    "passage" => $section->passage ?? '',
                    "backgroundImageURL" => $section->backgroundImageURL ?? '',
                    "locked" => $section->locked ?? '',
                    "isBasic" => $section->isBasic ?? '',
                    "password" => $section->password ?? '',
                    "part_number" => $section->part_number ?? 1,
                    "explanation" => $section->explanation ?? '',
                    "sampleAnswer" => $section->sampleAnswer ?? '',
                    'groups' => $section->groups->map(function ($group) {
                        return [
                            "type" => $group->type ?? '',
                            "instruction" => $group->instruction ?? '',
                            "imgContent" => $group->imgContent ?? '',
                            "paragraph" => $group->paragraph ?? '',
                            "choices" => $group->choices ?? [],
                            'questions' => $group->questions->map(function ($question) use ($group) {
                                return [
                                    "number" => $question->number ?? 0,
                                    "question" => $question->question ?? '',
                                    "answers" => $question->answers ?? [],
                                    "options" => $question->options ?? [],
                                    "type" => $group->type ?? '' // Assuming 'single' is the default type
                                ];
                            }),
                        ];
                    }),
                ];
            });
    }

    private function saveSections($exam, $sections, $type)
    {
        $createdSections = [];
        foreach ($sections as $sectionData) {
            $section = $exam->sections()->create([
                'type' => $type,
                'title' => $sectionData['title'] ?? '',
                'time' => $sectionData['time'] ?? '',
                'passage' => $sectionData['passage'] ?? '',
                'audio_url' => $sectionData['audio_url'] ?? '',
                'backgroundImageURL' => $sectionData['backgroundImageURL'] ?? '',
                'part_number' => $sectionData['part_number'] ?? 1,
                'locked' => $sectionData['locked'] ?? 0,
                'isBasic' => $sectionData['isBasic'] ?? 0,
                'password' => $sectionData['password'] ?? '',
                'explanation' => $sectionData['explanation'] ?? '',
                'examContent' => $sectionData['examContent'] ?? '',
                'sampleAnswer' => $sectionData['sampleAnswer'] ?? '',
            ]);
            $createdSections[] = $section;

            foreach ($sectionData['groups'] ?? [] as $groupData) {
                $group = $section->groups()->create([
                    'type' => $groupData['type'] ?? '',
                    'instruction' => $groupData['instruction'] ?? '',
                    'imgContent' => $groupData['imgContent'] ?? '',
                    'paragraph' => $groupData['paragraph'] ?? '',
                    'choices' => $groupData['choices'] ?? [],
                ]);

                foreach ($groupData['questions'] ?? [] as $questionData) {
                    $group->questions()->create([
                        'number' => $questionData['number'] ?? 0,
                        'question' => $questionData['question'] ?? '',
                        'answers' => is_array($questionData['answer']) ? $questionData['answer'] : [$questionData['answer']],
                        'options' => $questionData['options'] ?? [],
                    ]);
                }
            }
        }

        return $createdSections;
    }

    private function listExamsBySectionType($type)
    {
        $exams = Exam::whereHas('sections', function ($query) use ($type) {
            $query->where('type', $type);
        })
            ->with([
                'sections' => function ($query) use ($type) {
                    $query->where('type', $type);
                }
            ])
            ->get();

        $result = $exams->map(function ($exam) use ($type) {
            return [
                'id' => $exam->id,
                'description' => $exam->description ?? '',
                'parts' => $exam->sections->count(),
            ];
        });

        return response()->json([
            'exams' => $result ?? []
        ]);
    }

    private function getSectionsByExamAndType($examId, $type)
    {
        $exam = Exam::with(['sections.groups.questions'])
            ->find($examId);

        if (!$exam) {
            return response()->json(['message' => 'Exam not found'], 404);
        }

        $sections = $exam->sections
            ->where('type', $type)
            ->values()
            ->map(function ($section) {
                $questionsCount = $this->countSectionQuestions($section);

                return [
                    'id' => $section->id,
                    'exam_id' => $section->exam_id,
                    'title' => $section->title ?? '',
                    'time' => $section->time ?? '',
                    'locked' => $section->locked ?? '',
                    'isBasic' => $section->isBasic ?? '',
                    'password' => $section->password ?? '',
                    'questions_count' => $questionsCount,
                    'part_number' => $section->part_number ?? 1,
                    "explanation" => $section->explanation ?? '',
                    'backgroundImageURL' => $section->backgroundImageURL ?? '',
                    'has_script' => trim((string) ($section->passage ?? '')) !== '',
                    'type' => $section->groups->pluck('type')->all(),
                ];
            });

        return response()->json([
            'sections' => $sections
        ]);
    }

    private function listSectionsByType($type)
    {
        // ?lite=1: bỏ các cột text lớn (explanation/examContent/sampleAnswer) cho màn hình danh sách admin,
        // thay bằng cờ has_explanation. Mặc định giữ nguyên response cũ cho các màn hình khác.
        $lite = request()->boolean('lite');

        $columns = [
            'id', 'exam_id', 'title', 'time', 'locked', 'isBasic', 'password',
            'part_number', 'backgroundImageURL', 'created_at', 'audio_url',
        ];
        if (!$lite) {
            $columns = array_merge($columns, ['explanation', 'examContent', 'sampleAnswer']);
        }

        // Không tải toàn bộ passage/explanation (rất lớn), chỉ lấy phần đầu để kiểm tra có nội dung hay không.
        $query = Section::query()
            ->select($columns)
            ->selectRaw('SUBSTR(passage, 1, 200) as passage_head')
            ->where('type', $type);
        if ($lite) {
            $query->selectRaw('SUBSTR(explanation, 1, 200) as explanation_head');
        }

        $sections = $query
            ->with([
                // Chỉ cần id/type của group và number/answers của question để đếm số câu hỏi.
                'groups:id,section_id,type',
                'groups.questions:id,group_id,number,answers',
            ])
            ->get()
            ->map(function ($section) use ($lite) {
                $questionsCount = $this->countSectionQuestions($section);

                $row = [
                    'id' => $section->id,
                    'exam_id' => $section->exam_id,
                    'title' => $section->title ?? '',
                    'time' => $section->time ?? '',
                    'questions_count' => $questionsCount,
                    'locked' => $section->locked ?? '',
                    'isBasic' => $section->isBasic ?? '',
                    'password' => $section->password ?? '',
                    'part_number' => $section->part_number ?? 1,
                    'backgroundImageURL' => $section->backgroundImageURL ?? '',
                    'has_script' => trim((string) ($section->passage_head ?? '')) !== '',
                    'created_at' => $section->created_at ?? '',
                    'audio_url' => $section->audio_url ?? '',
                    'type' => $section->groups->pluck('type')->all(),
                ];

                if ($lite) {
                    $row['has_explanation'] = trim((string) ($section->explanation_head ?? '')) !== '';
                } else {
                    $row['explanation'] = $section->explanation ?? '';
                    $row['examContent'] = $section->examContent ?? '';
                    $row['sampleAnswer'] = $section->sampleAnswer ?? '';
                }

                return $row;
            });

        return response()->json([
            'sections' => $sections
        ]);
    }

    public function getSectionById($id)
    {
        $section = Section::with(['groups.questions'])->find($id);

        if (!$section) {
            return response()->json(['message' => 'Section not found'], 404);
        }

        $questionsCount = $this->countSectionQuestions($section);

        return response()->json([
            'id' => $section->id,
            'exam_id' => $section->exam_id,
            'locked' => $section->locked ?? '',
            'isBasic' => $section->isBasic ?? '',
            'password' => $section->password ?? '',
            'title' => $section->title ?? '',
            'type' => $section->type ?? '',
            'time' => $section->time ?? '',
            'passage' => $section->passage ?? '',
            'audio_url' => $section->audio_url ?? '',
            'backgroundImageURL' => $section->backgroundImageURL ?? '',
            'part_number' => $section->part_number ?? 1,
            "explanation" => $section->explanation ?? '',
            'examContent' => $section->examContent ?? '',
            'sampleAnswer' => $section->sampleAnswer ?? '',
            'groups' => $section->groups->map(function ($group) {
                return [
                    'id' => $group->id,
                    'type' => $group->type ?? '',
                    'instruction' => $group->instruction ?? '',
                    "imgContent" => $group->imgContent ?? '',
                    'paragraph' => $group->paragraph ?? '',
                    'choices' => $group->choices ?? [],
                    'questions' => $group->questions->map(function ($question) use ($group) {
                        return [
                            'id' => $question->id,
                            'number' => $question->number ?? 0,
                            'question' => $question->question ?? '',
                            'answers' => $question->answers ?? [],
                            'options' => $question->options ?? [],
                            'type' => $group->type ?? '',
                        ];
                    }),
                ];
            }),
            'questions_count' => $questionsCount,
        ]);
    }

    public function deleteTest($id)
    {
        $exam = Exam::find($id);
        if (!$exam) {
            return response()->json(['message' => 'Exam not found'], 404);
        }
        $exam->delete();
        return response()->json(['message' => 'Exam deleted successfully']);
    }

    /**
     * Cập nhật một bài thi đã có.
     *
     * @param  \Illuminate\Http\Request  $request
     * @param  \App\Models\Exam  $exam
     * @return \Illuminate\Http\JsonResponse
     */
    public function update(Request $request, Exam $exam)
    {
        // Xác thực quyền, chỉ admin mới có quyền sửa
        if ($request->user()->role !== 'admin') {
            return response()->json(['message' => 'Bạn không có quyền thực hiện hành động này.'], 403);
        }

        // Validate dữ liệu đầu vào một cách linh hoạt hơn
        $validatedData = $request->validate([
            'description' => 'sometimes|required|string|max:255',
            'reading' => 'sometimes|required|array',
            'listening' => 'sometimes|required|array',
            'writing' => 'sometimes|required|array',
            'speaking' => 'sometimes|required|array',
        ]);

        try {
            // Bắt đầu một transaction để đảm bảo toàn vẹn dữ liệu
            DB::transaction(function () use ($exam, $validatedData) {
                // 1. Cập nhật thông tin của bản ghi Exam chính
                if (isset($validatedData['description'])) {
                    $exam->update([
                        'description' => $validatedData['description'],
                    ]);
                }

                // 2. Xác định các loại section có trong request để xóa và tạo lại
                $typesInRequest = [];
                if (isset($validatedData['reading']))
                    $typesInRequest[] = 'Reading';
                if (isset($validatedData['listening']))
                    $typesInRequest[] = 'Listening';
                if (isset($validatedData['writing']))
                    $typesInRequest[] = 'Writing';
                if (isset($validatedData['speaking']))
                    $typesInRequest[] = 'Speaking';

                // 3. Xóa các section cũ thuộc các loại có trong request
                if (!empty($typesInRequest)) {
                    // Giả định rằng bạn đã thiết lập onDelete('cascade') trong migrations
                    // Nếu không, bạn cần xóa thủ công từ dưới lên (Question -> QuestionGroup -> Section)
                    $exam->sections()->whereIn('type', $typesInRequest)->delete();
                }

                // 4. Tạo lại các section mới bằng cách tái sử dụng hàm saveSections
                if (isset($validatedData['reading'])) {
                    $this->saveSections($exam, $validatedData['reading'], 'Reading');
                }
                if (isset($validatedData['listening'])) {
                    $sections = array_map(function ($section) {
                        return array_merge(['passage' => null], $section);
                    }, $validatedData['listening']);
                    $this->saveSections($exam, $sections, 'Listening');
                }
                if (isset($validatedData['writing'])) {
                    $this->saveSections($exam, $validatedData['writing'], 'Writing');
                }
                if (isset($validatedData['speaking'])) {
                    $this->saveSections($exam, $validatedData['speaking'], 'Speaking');
                }
            });

            // Trả về exam đã được cập nhật với các quan hệ đã load
            return response()->json(['message' => 'Bài thi đã được cập nhật thành công!', 'exam' => $exam->fresh()->load('sections.groups.questions')]);
        } catch (\Exception $e) {
            Log::error('Lỗi khi cập nhật bài thi: ' . $e->getMessage());
            return response()->json(['message' => 'Đã có lỗi xảy ra trong quá trình cập nhật.', 'error' => $e->getMessage()], 500);
        }
    }

    /**
     * Cập nhật một section cụ thể.
     *
     * @param  \Illuminate\Http\Request  $request
     * @param  \App\Models\Section  $section
     * @return \Illuminate\Http\JsonResponse
     */
    public function updateSection(Request $request, Section $section)
    {
        Log::info('Request to updateSection received for section ID: ' . $section->id);

        if ($request->user()->role !== 'admin') {
            return response()->json(['message' => 'Bạn không có quyền thực hiện hành động này.'], 403);
        }

        // Validate dữ liệu
        $validatedData = $request->validate([
            'title' => 'sometimes|string',
            'time' => 'sometimes|string',
            'passage' => 'nullable|string',
            'audio_url' => 'nullable|string',
            'backgroundImageURL' => 'nullable|string|max:255',
            'part_number' => 'sometimes|integer',
            'locked' => 'sometimes|boolean',
            'isBasic' => 'sometimes|boolean',
            'password' => 'nullable|string',
            'explanation' => 'nullable|string',
            'examContent' => 'nullable|string',
            'sampleAnswer' => 'nullable|string',
            'groups' => 'sometimes|array',
            'groups.*.type' => 'string',
            'groups.*.instruction' => 'nullable|string',
            'groups.*.imgContent' => 'nullable|string',
            'groups.*.paragraph' => 'nullable|string',
            'groups.*.choices' => 'nullable|array',
            'groups.*.questions' => 'sometimes|array',
            'groups.*.questions.*.number' => 'nullable|integer',
            'groups.*.questions.*.question' => 'nullable|string',
            'groups.*.questions.*.answer' => 'nullable',
            'groups.*.questions.*.options' => 'nullable|array',
        ]);

        try {
            DB::transaction(function () use ($section, $validatedData) {
                // Tách dữ liệu section và groups
                $sectionData = collect($validatedData)->except('groups')->toArray();
                $groupsData = $validatedData['groups'] ?? [];

                // Đảm bảo 'password' không bao giờ là null nếu nó không được gửi
                if (!isset($sectionData['password'])) {
                    $sectionData['password'] = '';
                }

                // Update thông tin section
                $section->update($sectionData);

                // Xóa group cũ và tạo mới
                $section->groups()->delete();

                foreach ($groupsData as $groupData) {
                    Log::info('Đang tạo group:', $groupData);
                    $group = $section->groups()->create([
                        'type' => $groupData['type'] ?? '',
                        'instruction' => $groupData['instruction'] ?? '',
                        'imgContent' => $groupData['imgContent'] ?? '',
                        'paragraph' => $groupData['paragraph'] ?? '',
                        'choices' => $groupData['choices'] ?? [],
                    ]);

                    foreach ($groupData['questions'] ?? [] as $questionData) {
                        Log::info('Đang tạo question:', $questionData);

                        $answers = isset($questionData['answer'])
                            ? (is_array($questionData['answer']) ? $questionData['answer'] : [$questionData['answer']])
                            : [];

                        $group->questions()->create([
                            'number' => $questionData['number'] ?? 0,
                            'question' => $questionData['question'] ?? '',
                            'answers' => $answers,
                            'options' => $questionData['options'] ?? [],
                        ]);
                    }
                }
            });

            return response()->json([
                'message' => 'Phần thi đã được cập nhật thành công!',
                'section' => $section->fresh()->load('groups.questions')
            ]);
        } catch (\Exception $e) {
            Log::error('Lỗi khi cập nhật section: ' . $e->getMessage());
            return response()->json(['message' => 'Đã có lỗi xảy ra trong quá trình cập nhật.', 'error' => $e->getMessage()], 500);
        }
    }

    public function storeFullReadingTest(Request $request)
    {
        if ($request->user()->role !== 'admin') {
            return response()->json(['message' => 'Bạn không có quyền thực hiện hành động này.'], 403);
        }

        $validated = $request->validate([
            'title' => 'required|string|max:255',
            'backgroundImageURL' => 'nullable|string|max:255',
            'part_ids' => 'required|array',
            'part_ids.*' => 'integer|exists:sections,id',
        ]);

        try {
            $fullTest = DB::transaction(function () use ($validated) {
                $backgroundImageURL = $this->resolveFullTestBackgroundImage($validated['backgroundImageURL'] ?? null, 'Reading');

                $fullTest = FullTest::create([
                    'title' => $validated['title'],
                    'backgroundImageURL' => $backgroundImageURL,
                    'type' => 'Reading', // Hardcode as Reading for now
                ]);

                $fullTest->sections()->attach($validated['part_ids']);
                return $fullTest;
            });

            $this->notificationService->notifyNewFullTest($fullTest);

            return response()->json(['message' => 'Full Reading Test created successfully!', 'data' => $fullTest], 201);
        } catch (\Exception $e) {
            Log::error('Error creating Full Reading Test: ' . $e->getMessage(), ['exception' => $e]); // Ghi log chi tiết lỗi
            return response()->json(['message' => 'Failed to create full test.', 'error' => $e->getMessage()], 500);
        }
    }

    public function listFullReadingTests()
    {
        try {
            $fullTests = FullTest::where('type', 'Reading')
                ->with(['sections.groups.questions'])
                ->latest() // Sắp xếp theo thời gian tạo mới nhất
                ->get();

            $result = $fullTests->map(function ($test) {
                // Tính tổng số câu hỏi từ tất cả các part
                $totalQuestions = $test->sections->reduce(function ($carry, $section) {
                    return $carry + $this->countSectionQuestions($section);
                }, 0);

                return [
                    'id' => $test->id,
                    'title' => $test->title,
                    'backgroundImageURL' =>$test->backgroundImageURL,
                    'parts_count' => $test->sections->count(),
                    'questions_count' => $totalQuestions,
                    'created_at' => $test->created_at->toIso8601String(),
                    'parts' => $test->sections->map(function ($section) {
                        return ['id' => $section->id, 'title' => $section->title];
                    })->sortBy('part_number')->values()->all(),
                    'type' => $test->type,
                ];
            });

            return response()->json(['full_tests' => $result]);
        } catch (\Exception $e) {
            Log::error('Error fetching full reading tests: ' . $e->getMessage());
            return response()->json(['message' => 'Could not fetch full reading tests.', 'error' => $e->getMessage()], 500);
        }
    }

    public function storeFullListeningTest(Request $request)
    {
        if ($request->user()->role !== 'admin') {
            return response()->json(['message' => 'Bạn không có quyền thực hiện hành động này.'], 403);
        }

        $validated = $request->validate([
            'title' => 'required|string|max:255',
            'backgroundImageURL' => 'nullable|string|max:255',
            'part_ids' => 'required|array',
            'part_ids.*' => 'integer|exists:sections,id',
        ]);

        try {
            $fullTest = DB::transaction(function () use ($validated) {
                $backgroundImageURL = $this->resolveFullTestBackgroundImage($validated['backgroundImageURL'] ?? null, 'Listening');

                $fullTest = FullTest::create([
                    'title' => $validated['title'],
                    'backgroundImageURL' => $backgroundImageURL,
                    'type' => 'Listening', // Hardcode as Reading for now
                ]);

                $fullTest->sections()->attach($validated['part_ids']);
                return $fullTest;
            });

            $this->notificationService->notifyNewFullTest($fullTest);

            return response()->json(['message' => 'Full Listening Test created successfully!', 'data' => $fullTest], 201);
        } catch (\Exception $e) {
            Log::error('Error creating Full Listening Test: ' . $e->getMessage(), ['exception' => $e]); // Ghi log chi tiết lỗi
            return response()->json(['message' => 'Failed to create full test.', 'error' => $e->getMessage()], 500);
        }
    }

    public function listFullListeningTests()
    {
        try {
            $fullTests = FullTest::where('type', 'Listening')
                ->with(['sections.groups.questions'])
                ->latest() // Sắp xếp theo thời gian tạo mới nhất
                ->get();

            $result = $fullTests->map(function ($test) {
                // Tính tổng số câu hỏi từ tất cả các part
                $totalQuestions = $test->sections->reduce(function ($carry, $section) {
                    return $carry + $this->countSectionQuestions($section);
                }, 0);

                return [
                    'id' => $test->id,
                    'title' => $test->title,
                    'backgroundImageURL' =>$test->backgroundImageURL,
                    'parts_count' => $test->sections->count(),
                    'questions_count' => $totalQuestions,
                    'created_at' => $test->created_at->toIso8601String(),
                    'parts' => $test->sections->map(function ($section) {
                        return ['id' => $section->id, 'title' => $section->title];
                    })->sortBy('part_number')->values()->all(),
                    'type' => $test->type,
                ];
            });

            return response()->json(['full_tests' => $result]);
        } catch (\Exception $e) {
            Log::error('Error fetching full listening tests: ' . $e->getMessage());
            return response()->json(['message' => 'Could not fetch full listening tests.', 'error' => $e->getMessage()], 500);
        }
    }

    public function getPartsOfFullTest($id)
    {
        try {
            $fullTest = FullTest::with(['sections.groups.questions'])->find($id);

            if (!$fullTest) {
                return response()->json(['message' => 'Full Test not found'], 404);
            }

            $parts = $fullTest->sections->map(function ($section) {
                $questionsCount = $this->countSectionQuestions($section);

                return [
                    'id' => $section->id,
                    'exam_id' => $section->exam_id, // Giữ lại exam_id gốc nếu cần
                    'title' => $section->title ?? '',
                    'time' => $section->time ?? '',
                    'locked' => $section->locked ?? false,
                    'isBasic' => $section->isBasic ?? false,
                    'password' => $section->password ?? '',
                    'questions_count' => $questionsCount ?? 1,
                    'part_number' => $section->part_number ?? 1,
                    "explanation" => $section->explanation ?? '',
                    'type' => $section->groups->pluck('type')->all(),
                ];
            });

            // Sắp xếp các part theo part_number
            $sortedParts = $parts->sortBy('part_number')->values();

            return response()->json([
                'title' => $fullTest->title, // Thêm title của full test vào response
                'parts' => $sortedParts
            ]);
        } catch (\Exception $e) {
            Log::error('Error fetching parts of full test: ' . $e->getMessage());
            return response()->json(['message' => 'Could not fetch parts for the full test.', 'error' => $e->getMessage()], 500);
        }
    }

    public function deleteFullTest(Request $request, $id)
    {
        if ($request->user()->role !== 'admin') {
            return response()->json(['message' => 'Bạn không có quyền thực hiện hành động này.'], 403);
        }

        $fullTest = FullTest::find($id);
        if (!$fullTest) {
            return response()->json(['message' => 'Full Test not found'], 404);
        }

        // Xóa bản ghi FullTest. Các bản ghi trong bảng trung gian full_test_section sẽ tự động được xóa.
        $fullTest->delete();

        return response()->json(['message' => 'Full Test deleted successfully']);
    }

    public function getFullTest($id)
    {
        try {
            // Eager load the sections (parts) relationship
            $fullTest = FullTest::with('sections')->findOrFail($id);

            // Map sections to include id and part_number for the frontend
            $parts = $fullTest->sections->map(function ($section) {
                return [
                    'id' => $section->id,
                    'part_number' => $section->part_number,
                ];
            });

            return response()->json([
                'id' => $fullTest->id,
                'title' => $fullTest->title,
                'backgroundImageURL' => $fullTest->backgroundImageURL,
                'type' => $fullTest->type,
                'parts' => $parts,
            ]);
        } catch (\Illuminate\Database\Eloquent\ModelNotFoundException $e) {
            return response()->json(['message' => 'Full Test not found.'], 404);
        }
    }

    public function updateFullTest(Request $request, $id)
    {
        if ($request->user()->role !== 'admin') {
            return response()->json(['message' => 'Bạn không có quyền thực hiện hành động này.'], 403);
        }

        $validated = $request->validate([
            'title' => 'required|string|max:255',
            'backgroundImageURL' => 'nullable|string|max:255',
            'part_ids' => 'required|array',
            'part_ids.*' => 'integer|exists:sections,id',
        ]);

        try {
            $fullTest = FullTest::findOrFail($id);
            $backgroundImageURL = $this->resolveFullTestBackgroundImage($validated['backgroundImageURL'] ?? null, $fullTest->type ?? 'Reading');

            DB::transaction(function () use ($fullTest, $validated, $backgroundImageURL) {
                // Update the main FullTest model
                $fullTest->update([
                    'title' => $validated['title'],
                    'backgroundImageURL' => $backgroundImageURL,
                ]);

                // Sync the sections (parts) in the pivot table
                $fullTest->sections()->sync($validated['part_ids']);
            });

            return response()->json([
                'message' => 'Full Test updated successfully!',
                'data' => $fullTest->fresh()->load('sections')
            ]);
        } catch (\Illuminate\Database\Eloquent\ModelNotFoundException $e) {
            return response()->json(['message' => 'Full Test not found.'], 404);
        } catch (\Exception $e) {
            Log::error('Error updating Full Test: ' . $e->getMessage(), ['exception' => $e]);
            return response()->json(['message' => 'Failed to update full test.', 'error' => $e->getMessage()], 500);
        }
    }
}
