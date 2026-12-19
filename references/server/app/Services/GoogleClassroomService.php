<?php

namespace App\Services;

use App\Models\GoogleClassroomConnection;
use Illuminate\Http\Client\Response;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Http;
use RuntimeException;

class GoogleClassroomService
{
    private const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
    private const TOKEN_URL = 'https://oauth2.googleapis.com/token';
    private const API_BASE_URL = 'https://classroom.googleapis.com/v1';

    public function scopes(): array
    {
        return config('services.google_classroom.scopes', []);
    }

    public function isConfigured(): bool
    {
        return (bool) config('services.google_classroom.client_id')
            && (bool) config('services.google_classroom.client_secret')
            && (bool) config('services.google_classroom.redirect_uri');
    }

    public function buildAuthorizationUrl(string $state): string
    {
        if (!$this->isConfigured()) {
            throw new RuntimeException(
                'Google Classroom OAuth is not configured. Please set GOOGLE_CLASSROOM_CLIENT_ID, GOOGLE_CLASSROOM_CLIENT_SECRET, and GOOGLE_CLASSROOM_REDIRECT_URI.'
            );
        }

        $query = http_build_query([
            'client_id' => config('services.google_classroom.client_id'),
            'redirect_uri' => config('services.google_classroom.redirect_uri'),
            'response_type' => 'code',
            'scope' => implode(' ', $this->scopes()),
            'access_type' => 'offline',
            'prompt' => 'consent',
            'include_granted_scopes' => 'true',
            'state' => $state,
        ]);

        return self::AUTH_URL . '?' . $query;
    }

    public function exchangeCodeForToken(string $code): array
    {
        $response = Http::asForm()->post(self::TOKEN_URL, [
            'code' => $code,
            'client_id' => config('services.google_classroom.client_id'),
            'client_secret' => config('services.google_classroom.client_secret'),
            'redirect_uri' => config('services.google_classroom.redirect_uri'),
            'grant_type' => 'authorization_code',
        ]);

        return $this->decode($response);
    }

    public function refreshAccessToken(GoogleClassroomConnection $connection): GoogleClassroomConnection
    {
        if (!$connection->refresh_token) {
            throw new RuntimeException('Missing refresh token for Google Classroom connection.');
        }

        $response = Http::asForm()->post(self::TOKEN_URL, [
            'refresh_token' => $connection->refresh_token,
            'client_id' => config('services.google_classroom.client_id'),
            'client_secret' => config('services.google_classroom.client_secret'),
            'grant_type' => 'refresh_token',
        ]);

        $data = $this->decode($response);

        $connection->forceFill([
            'access_token' => $data['access_token'],
            'token_type' => $data['token_type'] ?? $connection->token_type,
            'scope' => $data['scope'] ?? $connection->scope,
            'expires_at' => isset($data['expires_in'])
                ? Carbon::now()->addSeconds((int) $data['expires_in'])
                : $connection->expires_at,
        ])->save();

        return $connection->refresh();
    }

    public function listCourses(GoogleClassroomConnection $connection, array $query = []): array
    {
        return $this->listAll($connection, '/courses', $query, 'courses');
    }

    public function listCourseWork(GoogleClassroomConnection $connection, string|int $courseId, array $query = []): array
    {
        return $this->listAll($connection, "/courses/{$courseId}/courseWork", $query, 'courseWork');
    }

    public function listStudentSubmissions(GoogleClassroomConnection $connection, string|int $courseId, string|int $courseWorkId = '-', array $query = []): array
    {
        return $this->listAll($connection, "/courses/{$courseId}/courseWork/{$courseWorkId}/studentSubmissions", $query, 'studentSubmissions');
    }

    public function syncSnapshot(GoogleClassroomConnection $connection): array
    {
        $metadata = is_array($connection->metadata) ? $connection->metadata : [];
        $hasPreviousSnapshot = array_key_exists('synced_coursework_ids', $metadata);
        $previousSnapshot = $metadata['synced_coursework_ids'] ?? [];
        $previousSnapshot = is_array($previousSnapshot) ? $previousSnapshot : [];
        $currentSnapshot = [];
        $newCourseWorkItems = [];

        $courses = $this->listCourses($connection, [
            'courseStates' => 'ACTIVE',
            'pageSize' => 100,
        ]);

        $syncedCourses = [];

        foreach ($courses as $course) {
            $courseWork = $this->listCourseWork($connection, $course['id'], [
                'courseWorkStates' => 'PUBLISHED',
                'pageSize' => 100,
            ]);

            foreach ($courseWork as $work) {
                $snapshotKey = $course['id'] . ':' . $work['id'];
                $currentSnapshot[] = $snapshotKey;

                if ($hasPreviousSnapshot && !in_array($snapshotKey, $previousSnapshot, true)) {
                    $newCourseWorkItems[] = [
                        'course' => $course,
                        'courseWork' => $work,
                    ];
                }
            }

            $syncedCourses[] = [
                'course' => $course,
                'courseWork' => $courseWork,
            ];
        }

        $connection->forceFill([
            'last_synced_at' => now(),
            'metadata' => array_merge($metadata, [
                'synced_coursework_ids' => $currentSnapshot,
            ]),
        ])->save();

        return [
            'courses' => $syncedCourses,
            'new_coursework' => $newCourseWorkItems,
            'synced_at' => now()->toIso8601String(),
        ];
    }

    private function accessToken(GoogleClassroomConnection $connection): string
    {
        if ($connection->expires_at && $connection->expires_at->isPast()) {
            $connection = $this->refreshAccessToken($connection);
        }

        return $connection->access_token;
    }

    private function listAll(GoogleClassroomConnection $connection, string $path, array $query, string $key): array
    {
        $items = [];
        $pageToken = null;

        do {
            $payload = array_filter($query, fn ($value) => $value !== null && $value !== '');
            if ($pageToken) {
                $payload['pageToken'] = $pageToken;
            }

            $response = Http::withToken($this->accessToken($connection))
                ->get(self::API_BASE_URL . $path, $payload);

            $data = $this->decode($response);
            $items = array_merge($items, $data[$key] ?? []);
            $pageToken = $data['nextPageToken'] ?? null;
        } while ($pageToken);

        return $items;
    }

    private function decode(Response $response): array
    {
        $response->throw();

        $data = $response->json();
        return is_array($data) ? $data : [];
    }
}
