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

    // Skills the student attempt engine serves (catalog, start). Listening + Reading (ADR-018 release scope).
    'served_skills' => ['LISTENING', 'READING'],

    // Monthly exam quotas per plan and mode (ADR-018 user decision); null = unlimited. The month is the calendar month
    // in `quota_timezone`. An attempt counts once `quota_count_threshold` of its questions are answered (minimum 1)
    // or when it is submitted. `new_badge_days`: catalog "new" label lifetime from exam_sets.first_published_at.
    'plan_quotas' => [
        'FREE' => ['FULL_MOCK' => 1, 'PRACTICE' => 3, 'PART_TEST' => 5],
        'PLUS' => ['FULL_MOCK' => 30, 'PRACTICE' => 50, 'PART_TEST' => 70],
        'PREMIUM' => ['FULL_MOCK' => null, 'PRACTICE' => null, 'PART_TEST' => null],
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

    // Defaults per mode; merged under exam_versions.config[mode] and exam_sections.config.
    'modes' => [
        'PRACTICE' => [
            'timer' => ['scope' => 'none', 'seconds' => null, 'enforced' => false],
            'navigation' => ['order' => 'free', 'return_to_previous_section' => true],
            'feedback' => ['mode' => 'immediate', 'explanations' => true],
            'audio' => ['replay' => true, 'pausable' => true],
            'review' => ['flagging' => true, 'highlight' => true, 'notes' => true],
            'retry' => ['allowed' => true],
            'entitlement' => ['cost' => 0],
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
