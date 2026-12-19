<?php

namespace App\Services\Exams;

use App\Enums\ExamMode;
use App\Enums\Skill;

/**
 * Per-mode configuration (EXAM_ENGINE_ARCHITECTURE section 4): code defaults in config/exam.php, overridden by
 * exam_versions.config[MODE] and then exam_sections.config (a flat document applied in every mode). Plain PHP
 * validation, no rules engine. Only the keys below exist so far (autosave arrived in Sprint 8); Speaking and scoring keys arrive with
 * the sprints that use them (unknown keys are rejected, so nothing is silently ignored).
 */
class ExamConfig
{
    /** key => [type, ...args]; `enum` args = allowed values, `int` args = [min, max, nullable]. */
    private const SPEC = [
        'timer.scope' => ['enum', ['none', 'attempt', 'section', 'part']],
        'timer.seconds' => ['int', 1, 21600, true],
        'timer.enforced' => ['bool'],
        'timer.review_seconds' => ['int', 0, 3600, false],
        'navigation.order' => ['enum', ['free', 'forward_only']],
        'navigation.return_to_previous_section' => ['bool'],
        'feedback.mode' => ['enum', ['immediate', 'after_submit', 'none']],
        'feedback.explanations' => ['bool'],
        'audio.replay' => ['bool'],
        'audio.pausable' => ['bool'],
        'audio.full_asset_id' => ['ulid'], // section-level only: one full-test audio replacing the per-part audio (Listening)
        'review.flagging' => ['bool'],
        'review.highlight' => ['bool'],
        'review.notes' => ['bool'],
        'retry.allowed' => ['bool'],
        'entitlement.cost' => ['int', 0, 100, false],
        'autosave.interval_ms' => ['int', 500, 60000, false],
        'autosave.grace_seconds' => ['int', 0, 120, false],
    ];

    /**
     * Validates an exam_versions.config document (keyed by mode) and returns messages keyed by path.
     *
     * @return array<string, list<string>>
     */
    public static function validateVersionConfig(mixed $config, string $path = 'config'): array
    {
        if ($config === null) {
            return [];
        }
        if (! is_array($config) || ($config !== [] && array_is_list($config))) {
            return [$path => ['config must be an object keyed by mode (FULL_MOCK, SKILL_TEST, PART_TEST).']];
        }
        $errors = [];
        foreach ($config as $mode => $overrides) {
            if (ExamMode::tryFrom((string) $mode) === null) {
                $errors["$path.$mode"][] = "Unknown mode '$mode'. Use FULL_MOCK, SKILL_TEST or PART_TEST.";

                continue;
            }
            $errors += self::validateOverrides($overrides, "$path.$mode");
        }

        return $errors;
    }

    /** @return array<string, list<string>> */
    public static function validateOverrides(mixed $overrides, string $path): array
    {
        if ($overrides === null) {
            return [];
        }
        if (! is_array($overrides) || ($overrides !== [] && array_is_list($overrides))) {
            return [$path => ['The configuration must be an object.']];
        }
        $errors = [];
        foreach ($overrides as $group => $values) {
            if (! is_array($values) || ($values !== [] && array_is_list($values))) {
                $errors["$path.$group"][] = "'$group' must be an object.";

                continue;
            }
            foreach ($values as $key => $value) {
                $spec = self::SPEC["$group.$key"] ?? null;
                if ($spec === null) {
                    $errors["$path.$group.$key"][] = "Unknown configuration key '$group.$key'.";

                    continue;
                }
                if (($message = self::check($spec, $value, "$group.$key")) !== null) {
                    $errors["$path.$group.$key"][] = $message;
                }
            }
        }

        return $errors;
    }

    /** Effective configuration for one mode and section: defaults, then version[mode], then section override. */
    public static function resolve(ExamMode $mode, ?array $versionConfig, ?array $sectionConfig = null, ?Skill $skill = null): array
    {
        $resolved = array_replace_recursive(
            (array) config("exam.modes.{$mode->value}", []),
            (array) ($versionConfig[$mode->value] ?? []),
            (array) $sectionConfig,
        );
        if (($resolved['timer']['scope'] ?? 'none') === 'section' && ($resolved['timer']['seconds'] ?? null) === null && $skill !== null) {
            $resolved['timer']['seconds'] = config("exam.section_seconds.{$skill->value}");
        }

        return $resolved;
    }

    /** The full-test audio media id of a section config, if any. */
    public static function fullAudioId(?array $sectionConfig): ?string
    {
        $id = $sectionConfig['audio']['full_asset_id'] ?? null;

        return is_string($id) && $id !== '' ? $id : null;
    }

    private static function check(array $spec, mixed $value, string $key): ?string
    {
        return match ($spec[0]) {
            'bool' => is_bool($value) ? null : "$key must be true or false.",
            'enum' => in_array($value, $spec[1], true) ? null : "$key must be one of: ".implode(', ', $spec[1]).'.',
            'ulid' => $value === null || (is_string($value) && preg_match('/^[0-9A-Za-z]{26}$/', $value) === 1) ? null : "$key must be a media id or null.",
            'int' => ($value === null && $spec[3]) || (is_int($value) && $value >= $spec[1] && $value <= $spec[2])
                ? null : "$key must be a whole number from {$spec[1]} to {$spec[2]}".($spec[3] ? ' or null.' : '.'),
        };
    }
}
