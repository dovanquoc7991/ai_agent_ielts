<?php

namespace App\Services\Exams;

use App\Models\ExamVersion;

/**
 * Student-facing question numbers (QUESTION_BANK_DESIGN section 7): walking sections, parts and items in order,
 * numbers run consecutively per section, one per question of each numbered group. Writing tasks and Speaking prompts
 * are not numbered. The same group therefore carries different numbers in different exams without being copied.
 */
class ExamNumbering
{
    /**
     * Requires sections.parts.items.group with a `questions_count`.
     *
     * @return array<int, array{0: ?int, 1: ?int}> exam_items.id => [number_start, number_end]
     */
    public static function assign(ExamVersion $version): array
    {
        $numbers = [];
        foreach ($version->sections as $section) {
            $next = 1;
            foreach ($section->parts as $part) {
                foreach ($part->items as $item) {
                    $group = $item->group;
                    $count = (int) ($group->questions_count ?? $group->questions->count());
                    if ($group->question_type->isNumbered() && $count > 0) {
                        $numbers[$item->id] = [$next, $next + $count - 1];
                        $next += $count;
                    } else {
                        $numbers[$item->id] = [null, null];
                    }
                }
            }
        }

        return $numbers;
    }
}
