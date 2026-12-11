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
        'lab_item_correct' => 2,      // VT-4: per correct lab item
        'lab_completion_bonus' => 5,  // once per lab session, only when every item was answered
        'lab_daily_cap' => 100,
        'daily_goal_bonus' => 10,    // once per local day, when the VT-2 daily goal is first met
        // Level L starts at level_step * (L - 1) * L / 2 XP: 100, 300, 600, 1000, ...
        'level_step' => 100,
        'max_level' => 50,
    ],

    /* VT-3: streak freezes (GAM-22, PO decision #5): earned, never bought, derived from dates. */
    'streak' => [
        'freeze_every' => 7,
        'freeze_max' => 2,
    ],

    /* Session starts are not heart spends and are unlimited; chargeable answers are governed by the shared heart quota. */
    'plans' => [
        'FREE' => ['games_per_day' => null, 'lab_sessions_per_day' => null],
        'PLUS' => ['games_per_day' => null, 'lab_sessions_per_day' => null],
        'PREMIUM' => ['games_per_day' => null, 'lab_sessions_per_day' => null],
    ],

    /* VT-4 (DRAFT): Listening Spelling and Numbers Lab (VOCABULARY_ARCHITECTURE 1.6, 3, 4). All numbers are ASSUMPTIONS. */
    'lab' => [
        // SIMULATION needs recorded clips: with browser speech synthesis the answer key is derivable from the script.
        // Keep false until clips exist (then a SIMULATION request is 422 `not_available`).
        'simulation_enabled' => false,
        'item_count' => 10,
        'item_count_min' => 5,
        'item_count_max' => 20,
        'session_ttl_minutes' => 60,
        // Gap (ms) after each spoken letter/digit, by level; the gap between groups is group_gap_factor times it.
        'letter_gap_ms' => [1 => 1300, 2 => 800, 3 => 550, 4 => 380, 5 => 260],
        'group_gap_factor' => 2.5,
        'correction_pct' => 30,        // level 5: share of numeric items with a "sorry, that's ..." self-correction
        'filler_pct' => 40,            // level 4+: share of items that start with a filler ("um")
        'simulation_plays' => [1 => 2, 2 => 2, 3 => 1, 4 => 1, 5 => 1], // SPL-11 (SIMULATION only)
        'lenient_zero_max_level' => 0, // levels up to this accept the letter O for 0 in digit fields (0 = off, like the real test)
        'level_window' => 10,          // spell_levels.recent_pct covers the last N answered items of a category
        'level_up_pct' => 80,
        'level_down_pct' => 50,
        'weak_spots_limit' => 10,
        'weak_share_pct' => 60,        // VT-5: share (rounded up) of an adaptive session built around the learner's top confusions
        'weak_pairs_used' => 3,        // VT-5: how many top confusion pairs drive an adaptive session
    ],

    /*
     * VT-5 (DRAFT): badges and daily quests (GAM-24, architecture 8.3), at most 8 of each, ASSUMPTIONS for the PO. Nothing is ever
     * taken away: a badge stays, a quest only fills up. A badge is awarded once its `metric` reaches `target`; `on` lists the
     * events that re-check it (review, game, spelling). Metrics: reviews, learned_words (saved words reviewed at least once),
     * games (finished), lab_sessions (submitted), lab_correct (correct lab items), goal_days (days the daily goal was met).
     * A quest counts one `event` per finished unit (game and spelling only when something was answered) per local day; `xp` is
     * paid once per quest and day (ledger key quest:{key}:{day}) and is not counted against the activity caps.
     */
    'achievements' => [
        'badges' => [
            'first_review' => ['metric' => 'reviews', 'target' => 1, 'on' => ['review']],
            'words_50' => ['metric' => 'learned_words', 'target' => 50, 'on' => ['review']],
            'reviews_500' => ['metric' => 'reviews', 'target' => 500, 'on' => ['review']],
            'goal_7_days' => ['metric' => 'goal_days', 'target' => 7, 'on' => ['review']],
            'first_game' => ['metric' => 'games', 'target' => 1, 'on' => ['game']],
            'games_10' => ['metric' => 'games', 'target' => 10, 'on' => ['game']],
            'first_lab' => ['metric' => 'lab_sessions', 'target' => 1, 'on' => ['spelling']],
            'lab_100_correct' => ['metric' => 'lab_correct', 'target' => 100, 'on' => ['spelling']],
        ],
        'quests' => [
            'review_10' => ['event' => 'review', 'target' => 10, 'xp' => 10],
            'play_game' => ['event' => 'game', 'target' => 1, 'xp' => 10],
            'spelling_session' => ['event' => 'spelling', 'target' => 1, 'xp' => 10],
        ],
    ],

    /* VT-5: analytics windows (VOC-60..62). */
    'analytics' => [
        'retention_days' => 30,     // retention rate and lab accuracy look back this many local days
        'retention_min_box' => 3,   // retention counts reviews of cards that were in this box or higher
        'learned_days' => 7,        // "words learned this week" = first review within the last N days, today included
    ],
];
