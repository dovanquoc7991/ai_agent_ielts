/*
 * Fluent Emoji Flat SVGs (Microsoft, MIT), vendored unmodified in src/assets/fluent-emoji/
 * (source commit and licence in that folder's README.md). `?no-inline` keeps them out of the JS bundle:
 * each is a separate, cacheable file.
 */
import type { AvatarEmoji } from '../../api'
import barChart from '../../assets/fluent-emoji/bar-chart.svg?no-inline'
import bell from '../../assets/fluent-emoji/bell.svg?no-inline'
import books from '../../assets/fluent-emoji/books.svg?no-inline'
import brain from '../../assets/fluent-emoji/brain.svg?no-inline'
import bullseye from '../../assets/fluent-emoji/bullseye.svg?no-inline'
import catFace from '../../assets/fluent-emoji/cat-face.svg?no-inline'
import checkMarkButton from '../../assets/fluent-emoji/check-mark-button.svg?no-inline'
import dogFace from '../../assets/fluent-emoji/dog-face.svg?no-inline'
import fire from '../../assets/fluent-emoji/fire.svg?no-inline'
import fox from '../../assets/fluent-emoji/fox.svg?no-inline'
import frog from '../../assets/fluent-emoji/frog.svg?no-inline'
import gemStone from '../../assets/fluent-emoji/gem-stone.svg?no-inline'
import graduationCap from '../../assets/fluent-emoji/graduation-cap.svg?no-inline'
import hamster from '../../assets/fluent-emoji/hamster.svg?no-inline'
import headphone from '../../assets/fluent-emoji/headphone.svg?no-inline'
import koala from '../../assets/fluent-emoji/koala.svg?no-inline'
import lightBulb from '../../assets/fluent-emoji/light-bulb.svg?no-inline'
import microphone from '../../assets/fluent-emoji/microphone.svg?no-inline'
import openBook from '../../assets/fluent-emoji/open-book.svg?no-inline'
import owl from '../../assets/fluent-emoji/owl.svg?no-inline'
import packageBox from '../../assets/fluent-emoji/package.svg?no-inline'
import panda from '../../assets/fluent-emoji/panda.svg?no-inline'
import penguin from '../../assets/fluent-emoji/penguin.svg?no-inline'
import rabbitFace from '../../assets/fluent-emoji/rabbit-face.svg?no-inline'
import scroll from '../../assets/fluent-emoji/scroll.svg?no-inline'
import sparkles from '../../assets/fluent-emoji/sparkles.svg?no-inline'
import stopwatch from '../../assets/fluent-emoji/stopwatch.svg?no-inline'
import tigerFace from '../../assets/fluent-emoji/tiger-face.svg?no-inline'
import trophy from '../../assets/fluent-emoji/trophy.svg?no-inline'
import unicorn from '../../assets/fluent-emoji/unicorn.svg?no-inline'
import writingHand from '../../assets/fluent-emoji/writing-hand.svg?no-inline'

export const EMOJI = {
  'bar-chart': barChart,
  bell,
  books,
  brain,
  bullseye,
  'cat-face': catFace,
  'check-mark-button': checkMarkButton,
  'dog-face': dogFace,
  fire,
  fox,
  frog,
  'gem-stone': gemStone,
  'graduation-cap': graduationCap,
  hamster,
  headphone,
  koala,
  'light-bulb': lightBulb,
  microphone,
  'open-book': openBook,
  owl,
  package: packageBox,
  panda,
  penguin,
  'rabbit-face': rabbitFace,
  scroll,
  sparkles,
  stopwatch,
  'tiger-face': tigerFace,
  trophy,
  unicorn,
  'writing-hand': writingHand,
} as const satisfies Record<string, string>

export type EmojiName = keyof typeof EMOJI

/** Avatar keys stored on the user (server allow-list, ADR-014) mapped to their emoji. */
export const AVATAR_EMOJI = {
  cat: 'cat-face',
  dog: 'dog-face',
  fox: 'fox',
  panda: 'panda',
  koala: 'koala',
  tiger: 'tiger-face',
  owl: 'owl',
  penguin: 'penguin',
  unicorn: 'unicorn',
  frog: 'frog',
  rabbit: 'rabbit-face',
  hamster: 'hamster',
} as const satisfies Record<AvatarEmoji, EmojiName>
