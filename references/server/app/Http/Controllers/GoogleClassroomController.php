<?php

namespace App\Http\Controllers;

use App\Models\GoogleClassroomConnection;
use App\Services\GoogleClassroomService;
use Illuminate\Http\Client\RequestException;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Str;
use Throwable;

class GoogleClassroomController extends Controller
{
    public function __construct(private readonly GoogleClassroomService $googleClassroomService)
    {
    }

    public function connect(Request $request)
    {
        if (!$this->googleClassroomService->isConfigured()) {
            return response()->json([
                'message' => 'Google Classroom OAuth is not configured. Please set GOOGLE_CLASSROOM_CLIENT_ID, GOOGLE_CLASSROOM_CLIENT_SECRET, and GOOGLE_CLASSROOM_REDIRECT_URI.',
            ], 503);
        }

        $state = Str::random(64);

        Cache::put(
            $this->stateKey($state),
            ['user_id' => $request->user()->id],
            now()->addMinutes(15)
        );

        return response()->json([
            'auth_url' => $this->googleClassroomService->buildAuthorizationUrl($state),
        ]);
    }

    public function callback(Request $request)
    {
        $data = $request->validate([
            'code' => ['required', 'string'],
            'state' => ['required', 'string'],
        ]);

        $statePayload = Cache::pull($this->stateKey($data['state']));

        if (!$statePayload || empty($statePayload['user_id'])) {
            return response()->json(['message' => 'Invalid or expired Google Classroom state.'], 419);
        }

        $userId = (int) $statePayload['user_id'];
        $tokenData = $this->googleClassroomService->exchangeCodeForToken($data['code']);
        $existingConnection = GoogleClassroomConnection::where('user_id', $userId)->first();

        GoogleClassroomConnection::updateOrCreate(
            ['user_id' => $userId],
            [
                'access_token' => $tokenData['access_token'],
                'refresh_token' => $tokenData['refresh_token'] ?? $existingConnection?->refresh_token,
                'token_type' => $tokenData['token_type'] ?? null,
                'scope' => $tokenData['scope'] ?? null,
                'expires_at' => isset($tokenData['expires_in']) ? Carbon::now()->addSeconds((int) $tokenData['expires_in']) : null,
                'connected_at' => now(),
                'metadata' => [
                    'connected_via' => 'oauth',
                ],
            ]
        );

        $redirectUrl = rtrim(config('services.google_classroom.frontend_url', config('app.url')), '/')
            . '/home?google_classroom=connected';

        return redirect()->away($redirectUrl);
    }

    public function status(Request $request)
    {
        return response()->json([
            'connected' => $request->user()->googleClassroomConnection()->exists(),
            'connection' => $request->user()->googleClassroomConnection,
        ]);
    }

    public function disconnect(Request $request)
    {
        $request->user()->googleClassroomConnection()->delete();

        return response()->json(['message' => 'Google Classroom disconnected.']);
    }

    public function courses(Request $request)
    {
        try {
            $connection = $this->connectionForUser($request);

            return response()->json([
                'courses' => $this->googleClassroomService->listCourses($connection, [
                    'courseStates' => $request->query('courseStates', 'ACTIVE'),
                    'pageSize' => (int) $request->query('pageSize', 100),
                ]),
            ]);
        } catch (Throwable $e) {
            return $this->classroomErrorResponse($e);
        }
    }

    public function coursework(Request $request, string $courseId)
    {
        try {
            $connection = $this->connectionForUser($request);

            return response()->json([
                'courseWork' => $this->googleClassroomService->listCourseWork($connection, $courseId, [
                    'courseWorkStates' => $request->query('courseWorkStates', 'PUBLISHED'),
                    'pageSize' => (int) $request->query('pageSize', 100),
                ]),
            ]);
        } catch (Throwable $e) {
            return $this->classroomErrorResponse($e);
        }
    }

    public function submissions(Request $request, string $courseId, string $courseWorkId = '-')
    {
        try {
            $connection = $this->connectionForUser($request);

            return response()->json([
                'studentSubmissions' => $this->googleClassroomService->listStudentSubmissions($connection, $courseId, $courseWorkId, [
                    'pageSize' => (int) $request->query('pageSize', 100),
                    'late' => $request->query('late'),
                ]),
            ]);
        } catch (Throwable $e) {
            return $this->classroomErrorResponse($e);
        }
    }

    public function sync(Request $request)
    {
        try {
            $connection = $this->connectionForUser($request);
            $result = $this->googleClassroomService->syncSnapshot($connection);

            if (!empty($result['new_coursework'])) {
                app(AppNotificationService::class)->notifyNewClassroomAssignments($result['new_coursework']);
            }

            return response()->json($result);
        } catch (Throwable $e) {
            return $this->classroomErrorResponse($e);
        }
    }

    private function connectionForUser(Request $request): GoogleClassroomConnection
    {
        $connection = $request->user()->googleClassroomConnection;

        if (!$connection) {
            abort(404, 'Google Classroom is not connected for this account.');
        }

        return $connection;
    }

    private function stateKey(string $state): string
    {
        return "google_classroom_oauth_state:{$state}";
    }

    private function classroomErrorResponse(Throwable $e)
    {
        $status = 500;
        $message = 'Failed to load Google Classroom data.';

        if ($e instanceof RequestException && $e->response) {
            $status = $e->response->status();
            $error = $e->response->json('error');
            if (is_array($error)) {
                $message = $error['message'] ?? $message;
            }
        } elseif ($e instanceof \RuntimeException) {
            $message = $e->getMessage();
        }

        if (is_string($message)) {
            $message = preg_replace('/^@[^\\s]+\\s+/', '', $message);
        }

        if ($status === 403 && $message === 'Failed to load Google Classroom data.') {
            $message = 'The connected Google account does not have permission to access Classroom data.';
        }

        return response()->json([
            'message' => $message,
        ], $status);
    }
}
