<?php

namespace App\Services;

use App\Models\AppNotification;
use App\Models\FullTest;
use App\Models\Post;
use App\Models\Section;
use App\Models\User;
use Illuminate\Support\Collection;

class AppNotificationService
{
    private function recipientIds(): Collection
    {
        return User::query()->pluck('id');
    }

    private function insertForRecipients(string $type, string $title, string $message, ?string $link = null, array $metadata = []): int
    {
        $recipientIds = $this->recipientIds();

        if ($recipientIds->isEmpty()) {
            return 0;
        }

        $now = now();
        $rows = $recipientIds->map(function ($userId) use ($type, $title, $message, $link, $metadata, $now) {
            return [
                'user_id' => $userId,
                'type' => $type,
                'title' => $title,
                'message' => $message,
                'link' => $link,
                'metadata' => !empty($metadata)
                    ? json_encode($metadata, JSON_UNESCAPED_UNICODE)
                    : null,
                'created_at' => $now,
                'updated_at' => $now,
            ];
        })->all();

        AppNotification::query()->insert($rows);

        return count($rows);
    }

    public function notifyNewPost(Post $post): int
    {
        return $this->insertForRecipients(
            'post.created',
            'New post published',
            $post->title,
            '/home',
            [
                'post_id' => $post->id,
                'post_type' => $post->type,
            ]
        );
    }

    public function notifyNewSection(Section $section): int
    {
        $skill = strtolower((string) $section->type);
        $title = sprintf('New %s part added', ucfirst($skill));
        $message = trim((string) $section->title) !== ''
            ? $section->title
            : sprintf('%s Part %s', ucfirst($skill), $section->part_number ?? 1);

        return $this->insertForRecipients(
            "{$skill}.section.created",
            $title,
            $message,
            sprintf('/practice/%s', $skill),
            [
                'section_id' => $section->id,
                'section_type' => $section->type,
                'part_number' => $section->part_number,
            ]
        );
    }

    public function notifyNewFullTest(FullTest $fullTest): int
    {
        $skill = strtolower((string) $fullTest->type);

        return $this->insertForRecipients(
            "{$skill}.full_test.created",
            sprintf('New full %s test added', ucfirst($skill)),
            $fullTest->title,
            sprintf('/practice/%s/full-test/%s', $skill, $fullTest->id),
            [
                'full_test_id' => $fullTest->id,
                'full_test_type' => $fullTest->type,
            ]
        );
    }

    public function notifyNewClassroomAssignments(array $items): int
    {
        $count = 0;

        foreach ($items as $item) {
            $course = $item['course'] ?? [];
            $work = $item['courseWork'] ?? [];
            $courseId = $course['id'] ?? null;
            if (!$courseId) {
                continue;
            }

            $count += $this->insertForRecipients(
                'classroom.assignment.created',
                'New Classroom assignment',
                trim(($course['name'] ?? 'Google Classroom') . ' - ' . ($work['title'] ?? 'Untitled assignment')),
                '/classroom?courseId=' . urlencode((string) $courseId),
                [
                    'course_id' => $courseId,
                    'course_name' => $course['name'] ?? null,
                    'course_work_id' => $work['id'] ?? null,
                    'course_work_title' => $work['title'] ?? null,
                    'alternate_link' => $work['alternateLink'] ?? null,
                ]
            );
        }

        return $count;
    }
}
