<?php

/*
 * Exam engine configuration (Phase 2). Timing values follow the "official IELTS" direction of
 * EXAM_ENGINE_ARCHITECTURE.md section 4A and are UNVERIFIED defaults: the Product Owner must confirm them.
 * Per-version and per-section overrides live in exam_versions.config / exam_sections.config.
 */
return [
    // Private filesystem disk for exam media (Listening audio, images, diagrams). Never the `public` disk.
    'media_disk' => env('EXAM_MEDIA_DISK', 'local'),

    // Upload limits in KB. The effective limit is also capped by PHP upload_max_filesize / post_max_size.
    'media_max_audio_kb' => (int) env('EXAM_MEDIA_MAX_AUDIO_KB', 20480),
    'media_max_image_kb' => (int) env('EXAM_MEDIA_MAX_IMAGE_KB', 5120),

    // Reading/Listening fast import (docs/architecture/EXAM_IMPORT.md): server caps for POST /admin/exam-imports*.
    'import' => ['max_kb' => 2048, 'max_parts' => 8, 'max_groups' => 30, 'max_questions' => 60],

    // Skills the student attempt engine serves (catalog, start): Listening + Reading (ADR-018 release scope). Hosting can
    // hold Reading back with EXAM_SERVED_SKILLS=LISTENING (comma list).
    'served_skills' => array_values(array_filter(array_map('trim', explode(',', strtoupper((string) env('EXAM_SERVED_SKILLS', 'LISTENING,READING')))))),

    // Monthly exam quotas per plan and mode (ADR-018 user decision); null = unlimited. The month is the calendar month
    // in `quota_timezone`. An attempt counts once `quota_count_threshold` of its questions are answered (minimum 1)
    // or when it is submitted. `new_badge_days`: catalog "new" label lifetime from exam_sets.first_published_at.
    'plan_quotas' => [
        'FREE' => ['FULL_MOCK' => 1, 'SKILL_TEST' => 3, 'PART_TEST' => 5],
        'PLUS' => ['FULL_MOCK' => 30, 'SKILL_TEST' => 50, 'PART_TEST' => 70],
        'PREMIUM' => ['FULL_MOCK' => null, 'SKILL_TEST' => null, 'PART_TEST' => null],
    ],
    'quota_timezone' => 'Asia/Ho_Chi_Minh',
    'quota_count_threshold' => 0.10,
    'new_badge_days' => 7,

    // Section timers (seconds) used when a configuration enforces a section timer without an explicit value.
    // Also the fallback deadline of a single-scope attempt whose audio lengths are unknown (Sprint 8).
    'section_seconds' => ['LISTENING' => 1800, 'READING' => 3600, 'WRITING' => 3600, 'SPEAKING' => 840],

    // Attempt engine (Sprint 8): media grant lifetime = audio length + slack (the default applies when the length is
    // unknown and for images); expiry sweep batch size; idle cut-off for attempts without a hard deadline (the sweep
    // moves them to ABANDONED, ungraded; 0 disables it); anti-abuse cap on attempt starts per user per rolling window (ADR-018).
    'attempt' => [
        'media_grant_slack_seconds' => 60,
        'media_grant_default_seconds' => 3600,
        'expire_batch' => 200,
        'idle_abandon_days' => 7,
        'start_limit' => 30,
        'start_window_hours' => 24,
        // Active study time: a gap between activity signals above this adds 0 (idle); at or below it is counted.
        'heartbeat_gap_seconds' => 90,
    ],

    // Writing practice and AI evaluation (Sprint 10). Word minimums are guidance only (AC8); the counting rule lives in
    // App\Support\WordCount. AI numbers are ASSUMPTIONS until the PO fixes vendor, budget and entitlement (OQ-7, OQ-18).
    'writing' => [
        'min_words' => ['TASK_1' => 150, 'TASK_2' => 250],
        'max_chars' => (int) env('EXAM_WRITING_MAX_CHARS', 20000), // per Writing answer; other answers keep the 500 limit
        'ai_in_part_test' => (bool) env('EXAM_WRITING_AI_IN_PART_TEST', false), // AC3: no AI feedback in a formal Part Test
        'rubric_version' => 'ielts-writing-v1',
        'ai' => [
            'enabled' => (bool) env('WRITING_AI_ENABLED', true),
            'provider' => env('WRITING_AI_PROVIDER', 'gemini'), // gemini | openai | anthropic | openai_compatible | fake (fake: canned result, non-production only)
            'timeout' => (int) env('WRITING_AI_TIMEOUT', env('GEMINI_TIMEOUT', 45)), // HTTP seconds, all providers
            'connect_timeout' => (int) env('WRITING_AI_CONNECT_TIMEOUT', env('GEMINI_CONNECT_TIMEOUT', 10)),
            'consent_version' => 'v1',
            'monthly_user_limit' => (int) env('WRITING_AI_MONTHLY_USER_LIMIT', 20), // requests per user and UTC month
            'monthly_global_cap' => (int) env('WRITING_AI_MONTHLY_GLOBAL_CAP', 1000), // requests over all users in the month
            'rate_per_minute' => (int) env('WRITING_AI_RATE_PER_MINUTE', 3), // short window, per user
            'job_tries' => 3,
            'job_backoff' => [30, 120], // seconds between tries
            'job_timeout' => 90, // seconds; above the HTTP timeout above
            // Draft wording: final text and legal review are open (SCORING_AND_ANALYTICS section 7).
            'disclosure' => [
                'en' => 'Your Writing answer (text only, without your name, email or account details) is sent to a third-party AI service (:provider) to produce an estimated band and feedback. The result is an estimate, not an official IELTS score. Nothing is sent unless you agree.',
                'vi' => 'Bài viết của bạn (chỉ văn bản, không kèm tên, email hay thông tin tài khoản) sẽ được gửi tới dịch vụ AI bên thứ ba (:provider) để tạo điểm ước tính và nhận xét. Kết quả chỉ là ước tính, không phải điểm IELTS chính thức. Không có gì được gửi đi nếu bạn không đồng ý.',
            ],
        ],
    ],

    // Speaking recording pipeline (Sprint 11). ALL VALUES ARE ASSUMPTIONS (OQ-19 open, hosting limits unknown,
    // SPEAKING_RECORDING_ARCHITECTURE sections 5, 6A); defaults are conservative for shared hosting.
    // `disk` is a private disk (never `public`). Sizes in bytes, durations in ms or seconds as named.
    'recordings' => [
        'disk' => env('EXAM_RECORDINGS_DISK', 'recordings'),
        'timeslice_ms' => 5000,
        'segment_max_bytes' => 262144, // 256 KB; 5 s of Opus at 48 kbps is about 30 KB
        'max_segments' => 150, // per recording: 5 min cap at 5 s slices is 60, 2.5x headroom
        'max_duration_ms' => 300000, // per recording; per-question limits in the exam config may lower it
        'max_total_bytes' => 26214400, // 25 MB per recording hard cap
        'max_attempt_duration_ms' => 3600000, // 60 min of audio per attempt
        'upload_grace_seconds' => 600, // after lock, unfinished takes may still finish
        'stale_after_hours' => 24, // inactivity before temp segments are swept / take becomes INTERRUPTED
        'retention_months' => 12, // OQ-11 (PO-DELEGATED): retain_until = locked_at + this
        'playback_ttl_seconds' => 90,
        'purge_batch' => 200,
        'duration_tolerance_ms' => 10000, // a take may exceed its configured response time by this much (finalize check)
        'open_take_idle_seconds' => 60, // an open take without segments for this long no longer blocks a new take of the attempt
        'orphan_after_hours' => 24, // recordings:sweep removes leftover segment files of discarded/interrupted takes after this
    ],

    // Speaking practice (Sprint 11). ASSUMPTIONS: official-IELTS-like defaults, to be confirmed by the PO (EXAM_ENGINE_ARCHITECTURE
    // section 4A). A question's own payload `prep_seconds` / `response_seconds` override `parts`. AI evaluation of audio is NOT
    // built (no transcription capability); `ai_enabled` only reserves the extension point (App\Services\Speaking\SpeakingEvaluationProvider).
    'speaking' => [
        'ai_enabled' => (bool) env('EXAM_SPEAKING_AI_ENABLED', false),
        'rubric_version' => 'ielts-speaking-v1',
        'parts' => [
            1 => ['prep_seconds' => 0, 'response_seconds' => 60],
            2 => ['prep_seconds' => 60, 'response_seconds' => 120],
            3 => ['prep_seconds' => 0, 'response_seconds' => 90],
        ],
        // Per attempt mode: takes allowed per question (a discard is only possible when above 1), whether the student may
        // play back own takes, whether the UI may offer pause.
        'modes' => [
            'FULL_MOCK' => ['max_takes' => 1, 'playback_allowed' => false, 'pausable' => false],
            'SKILL_TEST' => ['max_takes' => 3, 'playback_allowed' => true, 'pausable' => false],
            'PART_TEST' => ['max_takes' => 3, 'playback_allowed' => true, 'pausable' => false],
        ],
    ],

    // Defaults per mode; merged under exam_versions.config[mode] and exam_sections.config.
    'modes' => [
        // A timed test of one whole skill: the section timer (section_seconds of the set's skill unless timer.seconds
        // is set), free navigation within the section, review after submit with explanations, audio played once.
        'SKILL_TEST' => [
            'timer' => ['scope' => 'section', 'seconds' => null, 'enforced' => true],
            'navigation' => ['order' => 'free', 'return_to_previous_section' => true],
            'feedback' => ['mode' => 'after_submit', 'explanations' => true],
            'audio' => ['replay' => false, 'pausable' => false],
            'review' => ['flagging' => true, 'highlight' => true, 'notes' => true],
            'retry' => ['allowed' => true],
            'entitlement' => ['cost' => 1],
            'autosave' => ['interval_ms' => 3000, 'grace_seconds' => 10],
        ],
        'PART_TEST' => [
            'timer' => ['scope' => 'part', 'seconds' => null, 'enforced' => true],
            'navigation' => ['order' => 'free', 'return_to_previous_section' => true],
            // Product default: a Part Test review shows raw score and per-question correctness only (no keys,
            // explanations or transcripts); an admin can opt in per version with feedback.explanations.
            'feedback' => ['mode' => 'after_submit', 'explanations' => false],
            'audio' => ['replay' => false, 'pausable' => false],
            'review' => ['flagging' => true, 'highlight' => true, 'notes' => true],
            'retry' => ['allowed' => true],
            'entitlement' => ['cost' => 1],
            'autosave' => ['interval_ms' => 3000, 'grace_seconds' => 10],
        ],
        'FULL_MOCK' => [
            'timer' => ['scope' => 'section', 'seconds' => null, 'enforced' => true],
            'navigation' => ['order' => 'forward_only', 'return_to_previous_section' => false],
            'feedback' => ['mode' => 'after_submit', 'explanations' => true],
            'audio' => ['replay' => false, 'pausable' => false],
            'review' => ['flagging' => true, 'highlight' => true, 'notes' => true],
            'retry' => ['allowed' => true],
            'entitlement' => ['cost' => 1],
            'autosave' => ['interval_ms' => 3000, 'grace_seconds' => 10],
        ],
    ],
];
