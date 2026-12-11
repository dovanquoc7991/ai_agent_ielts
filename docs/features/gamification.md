# Gamification Domain

Status: DRAFT

## Purpose

Increase engagement and reinforce learning through game-based practice.

## Proposed Capabilities

- Short learning games.
- Skill-specific challenges.
- Vocabulary games.
- Score and progress tracking.
- Difficulty levels.
- Daily or weekly challenges.

## Potential Game Mechanics

- Points.
- Streaks.
- Levels.
- Achievements.
- Leaderboards.

All game mechanics are PROPOSED, not approved requirements.

Related: vocabulary games, XP, streak and freeze proposals for the Vocabulary Track are in `docs/features/vocabulary-learning.md` (sections 4-5, DRAFT).

## Open Questions

- Competitive versus individual experiences.
- Reward system.
- Leaderboard privacy.
- Anti-cheating requirements.
- Relationship with subscription entitlements.

## Implemented preview: XP, levels, quests and badges (DRAFT)

Numbers are assumptions kept in `backend/config/vocabulary.php` (`xp`, `exam_xp`, `achievements`, `aura_levels`).

- `/dashboard/quests`: level, daily and weekly quests and achievement cards. Each card shows the highest medal won (grey until the first one) and upgrades when the next tier is earned; titles appear on the profile, not on the cards. Activity XP and quest XP are counted apart.
- Every finished activity earns its own XP; quest rewards come on top. XP has no daily limit (product decision, 2026-12-14); every answered word of a practice round also earns review XP.
- Level L starts at 100 x (L-1) x L / 2 XP, up to level 50.
- Avatar aura from level 5, 10, 20, 30 and 40; the learner can hide it. Only the learner sees it.
- Achievements (product decision, 2026-12-14): 9 families of 4 tiers (bronze, silver, gold, diamond), each tier with its own medal picture and a title, plus 5 milestones without tiers. An earned title can be worn; it shows under the name on the profile and in the sidebar. The medals are practice rewards, not IELTS certificates.
- Known limit: vocabulary and review tiers rest on practice results reported by the browser.
- The profile banner shows the avatar with its aura, the level (no XP bar) and plan, and under them the worn title behind its medal; a medal shows only with its title. Titles appear on the profile only. The aura switch and the title choice are in the profile edit view and are saved with it.
- Pop-up notices (2026-12-14): XP gained, level up, completed quest and new medal, on any page. The app compares XP after each successful write; nothing pops up over a running test, and rewards already held when the app opens are not announced.
- Not built: course XP, leaderboard, back-payment for earlier activity, XP for deck practice that posts no results.

The learner sidebar no longer has a Vocabulary tab; its pages were removed and old addresses redirect to Practice. Browsing the system word bank and the single-word page have no replacement.
