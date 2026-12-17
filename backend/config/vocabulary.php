<?php

return [
    /* Vocabulary Track VT-1 (DRAFT): per-learner caps that bound storage; exceeding one is 422 `limit_reached`. */
    'limits' => [
        'user_words' => 5000,
        'decks' => 100,
        'deck_words' => 500,
    ],

    /* IELTS vocabulary roadmap (DRAFT): how a system deck is split into practice sessions and quizzes (DeckStepService). */
    'steps' => [
        'session_words' => 10,
        'session_min_words' => 5,     // a shorter last group joins the session before it
        'sessions_per_quiz' => 3,     // plus one quiz after the last session
        'quiz_words' => 20,           // at most this many random words of the sessions since the last quiz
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
        'game_round_correct' => 2,
        'game_completion_bonus' => 5, // once per session, only when every round was answered
        'lab_item_correct' => 2,      // VT-4: per correct lab item
        'lab_completion_bonus' => 5,  // once per lab session, only when every item was answered
        'daily_goal_bonus' => 10,    // once per local day, when the VT-2 daily goal is first met
        // Level L starts at level_step * (L - 1) * L / 2 XP: 100, 300, 600, 1000, ...
        'level_step' => 100,
        'max_level' => 50,
    ],

    /* XP leaderboard (ADR-021). Days and weeks follow the learning timezone above. */
    'leaderboard' => [
        'top' => 50,                // entries of a board
    ],

    /* VT-3: streak freezes (GAM-22, PO decision #5): earned, never bought, derived from dates. */
    'streak' => [
        'freeze_every' => 7,
        'freeze_max' => 2,
    ],

    /* Shared daily hearts (null = unlimited). At 0 hearts a FREE learner cannot start or answer games, spelling or reviews; only AGAIN / wrong answers spend one. */
    'hearts' => [
        'daily_limit' => ['FREE' => 5, 'PLUS' => null, 'PREMIUM' => null],
        'timezone' => 'Asia/Ho_Chi_Minh',
        // HRT-07 (DRAFT): a FREE learner below the limit regains one heart every N minutes.
        'regen_minutes' => 60,
        // HRT-01..06 (DRAFT, ASSUMPTIONS): "practice to restore" sessions (FREE only). need_correct = ceil(items * pass_pct / 100).
        'restore' => ['items' => 8, 'pass_pct' => 80, 'daily_cap' => 3, 'min_mistakes' => 4, 'session_minutes' => 30],
    ],

    /* Per-day caps on session starts (null = unlimited); hearts are governed by the `hearts` block above. */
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
     * Badges, quests and the XP of activities outside the vocabulary pages (GAM-23/24, DRAFT). All numbers are
     * ASSUMPTIONS. Nothing is ever taken away: a badge stays, a quest only fills up.
     *
     * A badge is awarded once its `metric` reaches `target`; `on` lists the events that re-check it; `xp`, when set, is paid
     * once with the badge.
     *
     * A quest belongs to one local day or one week (Monday based, keyed by its Monday). Without a `measure` it counts one
     * per finished `event` (`min_score`: only results with at least that percentage). With a `measure` its progress is
     * recalculated from stored data on the events in `on`. The quest XP is paid once per quest and period and is not
     * counted against the activity caps: every activity keeps its own XP whether or not a quest asks for it.
     */
    'achievements' => [
        /*
         * Milestones (one badge each) and achievement families of four tiers. A tier badge carries `family` and `tier`
         * (1..4), pays `xp` once and unlocks a title the learner may wear. Band targets are the band times ten.
         */
        'badges' => (static function (): array {
            $all = ['review', 'word', 'game', 'spelling', 'exam', 'study'];
            $badges = [
                'first_review' => ['metric' => 'reviews', 'target' => 1, 'on' => ['review']],
                'goal_7_days' => ['metric' => 'goal_days', 'target' => 7, 'on' => ['review']],
                'first_game' => ['metric' => 'games', 'target' => 1, 'on' => ['game']],
                'first_lab' => ['metric' => 'lab_sessions', 'target' => 1, 'on' => ['spelling']],
                'perfect_spelling' => ['metric' => 'perfect_labs', 'target' => 1, 'on' => ['spelling']],
                // ADR-021: first place of a closed leaderboard week (awarded by `leaderboard:close-week`).
                'weekly_champion' => ['metric' => 'weekly_wins', 'target' => 1, 'on' => ['week_close']],
            ];
            $families = [
                'vocabulary' => ['learned_words', ['review'], ['words_50' => 50, 'words_200' => 200, 'words_500' => 500, 'words_1000' => 1000]],
                'review' => ['reviews', ['review'], ['reviews_100' => 100, 'reviews_500' => 500, 'reviews_2000' => 2000, 'reviews_5000' => 5000]],
                'streak' => ['streak', ['review', 'game', 'spelling', 'exam'], ['streak_7' => 7, 'streak_30' => 30, 'streak_100' => 100, 'streak_365' => 365]],
                'spelling' => ['lab_correct', ['spelling'], ['lab_100_correct' => 100, 'lab_500_correct' => 500, 'lab_1500_correct' => 1500, 'lab_3000_correct' => 3000]],
                'game' => ['games', ['game'], ['games_10' => 10, 'games_50' => 50, 'games_200' => 200, 'games_500' => 500]],
                'exam' => ['exams', ['exam'], ['first_exam' => 1, 'exams_10' => 10, 'exams_30' => 30, 'exams_100' => 100]],
                'listening' => ['listening_band', ['exam'], ['listening_55' => 55, 'listening_65' => 65, 'listening_70' => 70, 'listening_80' => 80]],
                'reading' => ['reading_band', ['exam'], ['reading_55' => 55, 'reading_65' => 65, 'reading_70' => 70, 'reading_80' => 80]],
                'level' => ['level', $all, ['level_10' => 10, 'level_20' => 20, 'level_30' => 30, 'level_40' => 40]],
            ];
            foreach ($families as $family => [$metric, $on, $tiers]) {
                $tier = 0;
                foreach ($tiers as $key => $target) {
                    $badges[$key] = ['metric' => $metric, 'target' => $target, 'on' => $on, 'family' => $family,
                        'tier' => $tier + 1, 'xp' => [25, 50, 150, 400][$tier]];
                    $tier++;
                }
            }

            return $badges;
        })(),
        'quests' => [
            // Daily.
            'study_15' => ['period' => 'day', 'event' => 'study', 'measure' => 'study_minutes', 'on' => ['study'], 'target' => 15, 'xp' => 15],
            'review_10' => ['period' => 'day', 'event' => 'review', 'target' => 10, 'xp' => 10],
            'review_30' => ['period' => 'day', 'event' => 'review', 'target' => 30, 'xp' => 20],
            'save_words_5' => ['period' => 'day', 'event' => 'word', 'target' => 5, 'xp' => 10],
            'play_game' => ['period' => 'day', 'event' => 'game', 'target' => 1, 'xp' => 10],
            'game_score' => ['period' => 'day', 'event' => 'game', 'target' => 1, 'min_score' => 80, 'xp' => 15],
            'spelling_session' => ['period' => 'day', 'event' => 'spelling', 'target' => 1, 'xp' => 10],
            'spelling_perfect' => ['period' => 'day', 'event' => 'spelling', 'target' => 1, 'min_score' => 100, 'xp' => 20],
            'exam_day' => ['period' => 'day', 'event' => 'exam', 'measure' => 'exams', 'on' => ['exam'], 'target' => 1, 'xp' => 30],
            // Weekly.
            'week_days_5' => ['period' => 'week', 'event' => 'study', 'measure' => 'study_days', 'on' => ['study', 'review', 'game', 'spelling'], 'target' => 5, 'xp' => 60],
            'week_review_100' => ['period' => 'week', 'event' => 'review', 'target' => 100, 'xp' => 50],
            'week_games_5' => ['period' => 'week', 'event' => 'game', 'target' => 5, 'xp' => 40],
            'week_game_types' => ['period' => 'week', 'event' => 'game', 'measure' => 'game_types', 'on' => ['game'], 'target' => 4, 'xp' => 40],
            'week_spelling_5' => ['period' => 'week', 'event' => 'spelling', 'target' => 5, 'xp' => 50],
            'week_exams_2' => ['period' => 'week', 'event' => 'exam', 'measure' => 'exams', 'on' => ['exam'], 'target' => 2, 'xp' => 80],
            'week_exam_skills' => ['period' => 'week', 'event' => 'exam', 'measure' => 'exam_skills', 'on' => ['exam'], 'target' => 2, 'xp' => 60],
            'week_quests_20' => ['period' => 'week', 'event' => 'level', 'measure' => 'daily_quests', 'on' => ['quest'], 'target' => 20, 'xp' => 80],
        ],
    ],

    /* XP of submitted exam attempts: only when at least `min_answered_pct` of the questions were answered. */
    'exam_xp' => [
        'points' => ['FULL_MOCK' => 100, 'SKILL_TEST' => 50, 'PART_TEST' => 20],
        'min_answered_pct' => 50,
    ],

    /* Levels at which the avatar aura changes (tier 1 to 5). */
    'aura_levels' => [5, 10, 20, 30, 40],

    /* VT-5: analytics windows (VOC-60..62). */
    'analytics' => [
        'retention_days' => 30,     // retention rate and lab accuracy look back this many local days
        'retention_min_box' => 3,   // retention counts reviews of cards that were in this box or higher
        'learned_days' => 7,        // "words learned this week" = first review within the last N days, today included
    ],
];
