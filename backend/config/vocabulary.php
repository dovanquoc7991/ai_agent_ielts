<?php

return [
    /* Vocabulary Track VT-1 (DRAFT): per-learner caps that bound storage; exceeding one is 422 `limit_reached`. */
    'limits' => [
        'user_words' => 5000,
        'decks' => 100,
        'deck_words' => 500,
    ],

    /* VT-2 (DRAFT): the learner's "day" (due_on, day_key, daily caps). null = config('exam.quota_timezone'). */
    'timezone' => null,

    /* VT-2: Leitner scheduler (VOCABULARY_ARCHITECTURE 2.2). intervals[i] = days for box i+1. */
    'srs' => [
        'intervals' => [1, 2, 4, 8, 16],
        'leech_lapses' => 5,
        'leech_clear_correct' => 3,
        'mastered_correct' => 2,
    ],

    /* VT-2: daily session (2.4) and review submission (2.5). */
    'daily' => [
        'new_per_day_choices' => [5, 10, 15, 20],
        'new_per_day_default' => 10,
        'review_batch' => 30,
        'max_batch' => 50,
        'max_events_per_request' => 100,
        'client_time_max_past_hours' => 72,
        'client_time_max_future_minutes' => 2,
    ],

    /* VT-3 (DRAFT): games (VOCABULARY_ARCHITECTURE 1.5, 6). All numbers are ASSUMPTIONS for the PO. */
    'games' => [
        'min_words' => 6,             // GAM-10: fewer eligible words is 422 not_enough_words
        'round_count' => 10,          // default rounds of a session
        'round_count_max' => 20,
        'match_rounds' => 5,          // MATCH_PAIRS: boards per session (each board has `match_pairs` pairs)
        'match_rounds_max' => 10,
        'match_pairs' => 6,
        'options' => 4,               // choices per multiple-choice / cloze round
        'pool_max' => 80,             // words loaded per session (a seeded sample of the source)
        'fallback_distractors' => 40, // published bank words used when the source has too few distractors
        'session_ttl_minutes' => 60,  // after this an ACTIVE session is ABANDONED (no XP)
        'points_per_correct' => 10,   // `score` = correct rounds * this (no penalty, GAM-11)
    ],

    /* VT-3: XP (VOCABULARY_ARCHITECTURE 8.1), ASSUMPTIONS. Caps are XP per local day and event type. */
    'xp' => [
        'review_card' => 1,
        'review_daily_cap' => 100,
        'game_round_correct' => 2,
        'game_completion_bonus' => 5, // once per session, only when every round was answered
        'game_daily_cap' => 100,
        'daily_goal_bonus' => 10,     // once per local day, when the VT-2 daily goal is first met
        // Level L starts at level_step * (L - 1) * L / 2 XP: 100, 300, 600, 1000, ...
        'level_step' => 100,
        'max_level' => 50,
    ],

    /* VT-3: streak freezes (GAM-22, PO decision #5): earned, never bought, derived from dates. */
    'streak' => [
        'freeze_every' => 7,
        'freeze_max' => 2,
    ],

    /* VT-3: limits per plan tier (PO decision #4), PLACEHOLDERS. null = unlimited. Reviewing is never limited. */
    'plans' => [
        'FREE' => ['games_per_day' => 5],
        'PLUS' => ['games_per_day' => null],
        'PREMIUM' => ['games_per_day' => null],
    ],
];
