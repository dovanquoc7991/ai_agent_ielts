# Fluent Emoji (Flat)

Vendored icons from Microsoft Fluent Emoji, used for the dashboard home blocks, the onboarding wizard and the emoji avatars (the sidebar uses lucide line icons since 2026-12-01).

- Source: https://github.com/microsoft/fluentui-emoji
- Commit: `1ffb34c752ecf5d402f04cfb4b392c77f57c54bc`
- Download base: `https://raw.githubusercontent.com/microsoft/fluentui-emoji/1ffb34c752ecf5d402f04cfb4b392c77f57c54bc/assets/`
- License: MIT, Copyright (c) Microsoft Corporation. See `LICENSE` in this folder (copied verbatim) and `THIRD_PARTY_NOTICES.md` at the repository root.
- The files are **unmodified**: only renamed to kebab-case. Each was checked to contain only `<svg>`, `<path>` and `<rect>` elements (no scripts, no external references).

Rendered through `src/components/ui/Emoji.tsx`; the name-to-file map is `src/components/ui/emojiAssets.ts`. To add an emoji, download the Flat SVG from the same commit, inspect it, add a row below and an entry in `emojiAssets.ts`.

| Original path (under `assets/`) | Local file |
|---|---|
| `Bar chart/Flat/bar_chart_flat.svg` | `bar-chart.svg` |
| `Bell/Flat/bell_flat.svg` | `bell.svg` |
| `Books/Flat/books_flat.svg` | `books.svg` |
| `Brain/Flat/brain_flat.svg` | `brain.svg` |
| `Bullseye/Flat/bullseye_flat.svg` | `bullseye.svg` |
| `Cat face/Flat/cat_face_flat.svg` | `cat-face.svg` |
| `Check mark button/Flat/check_mark_button_flat.svg` | `check-mark-button.svg` |
| `Dog face/Flat/dog_face_flat.svg` | `dog-face.svg` |
| `Fire/Flat/fire_flat.svg` | `fire.svg` |
| `Fox/Flat/fox_flat.svg` | `fox.svg` |
| `Frog/Flat/frog_flat.svg` | `frog.svg` |
| `Gem stone/Flat/gem_stone_flat.svg` | `gem-stone.svg` |
| `Graduation cap/Flat/graduation_cap_flat.svg` | `graduation-cap.svg` |
| `Hamster/Flat/hamster_flat.svg` | `hamster.svg` |
| `Headphone/Flat/headphone_flat.svg` | `headphone.svg` |
| `Koala/Flat/koala_flat.svg` | `koala.svg` |
| `Light bulb/Flat/light_bulb_flat.svg` | `light-bulb.svg` |
| `Microphone/Flat/microphone_flat.svg` | `microphone.svg` |
| `Open book/Flat/open_book_flat.svg` | `open-book.svg` |
| `Owl/Flat/owl_flat.svg` | `owl.svg` |
| `Package/Flat/package_flat.svg` | `package.svg` |
| `Panda/Flat/panda_flat.svg` | `panda.svg` |
| `Penguin/Flat/penguin_flat.svg` | `penguin.svg` |
| `Rabbit face/Flat/rabbit_face_flat.svg` | `rabbit-face.svg` |
| `Scroll/Flat/scroll_flat.svg` | `scroll.svg` |
| `Sparkles/Flat/sparkles_flat.svg` | `sparkles.svg` |
| `Stopwatch/Flat/stopwatch_flat.svg` | `stopwatch.svg` |
| `Tiger face/Flat/tiger_face_flat.svg` | `tiger-face.svg` |
| `Trophy/Flat/trophy_flat.svg` | `trophy.svg` |
| `Unicorn/Flat/unicorn_flat.svg` | `unicorn.svg` |
| `Writing hand/Default/Flat/writing_hand_flat_default.svg` | `writing-hand.svg` |

"Direct hit" (🎯) is published as `Bullseye` in the repository. The twelve animal faces (cat face to unicorn) are the avatar set (keys in `src/features/onboarding/options.ts`, matching the backend allow-list in `config/onboarding.php`).
