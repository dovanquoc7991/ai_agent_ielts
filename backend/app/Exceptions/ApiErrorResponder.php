<?php

namespace App\Exceptions;

use Illuminate\Auth\Access\AuthorizationException;
use Illuminate\Auth\AuthenticationException;
use Illuminate\Database\Eloquent\ModelNotFoundException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Session\TokenMismatchException;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\AccessDeniedHttpException;
use Symfony\Component\HttpKernel\Exception\HttpExceptionInterface;
use Symfony\Component\HttpKernel\Exception\MethodNotAllowedHttpException;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;
use Symfony\Component\HttpKernel\Exception\TooManyRequestsHttpException;
use Throwable;

/**
 * Standard JSON error envelope: { message, code, errors?, request_id }.
 */
class ApiErrorResponder
{
    public static function isApi(Request $request): bool
    {
        return $request->is('api/*') || $request->expectsJson();
    }

    public static function render(Throwable $e, Request $request): JsonResponse
    {
        $headers = [];
        $errors = null;

        if ($e instanceof ModelNotFoundException) {
            $e = new NotFoundHttpException('Resource not found.', $e);
        } elseif ($e instanceof AuthorizationException) {
            $e = new AccessDeniedHttpException($e->getMessage() ?: 'This action is unauthorized.', $e);
        }

        if ($e instanceof ValidationException) {
            [$status, $code, $message, $errors] = [422, 'validation_failed', 'The given data was invalid.', $e->errors()];
        } elseif ($e instanceof AuthenticationException) {
            [$status, $code, $message] = [401, 'unauthenticated', 'Unauthenticated.'];
        } elseif ($e instanceof TokenMismatchException) {
            [$status, $code, $message] = [419, 'csrf_token_mismatch', 'CSRF token mismatch.'];
        } elseif ($e instanceof HttpExceptionInterface) {
            $status = $e->getStatusCode();
            $headers = $e->getHeaders();
            $code = match (true) {
                $e instanceof NotFoundHttpException => 'not_found',
                $e instanceof MethodNotAllowedHttpException => 'method_not_allowed',
                $e instanceof OnboardingRequiredException => 'onboarding_required',
                $e instanceof TooManyRequestsHttpException || $status === 429 => 'rate_limited',
                $status === 401 => 'unauthenticated',
                $status === 403 => 'forbidden',
                $status === 409 => 'conflict',
                $status === 419 => 'csrf_token_mismatch',
                $status === 422 => 'validation_failed',
                $status >= 500 => 'server_error',
                default => 'http_error',
            };
            $message = match ($code) {
                'not_found' => 'Resource not found.',
                'method_not_allowed' => 'Method not allowed.',
                'rate_limited' => 'Too many requests. Please try again later.',
                'server_error' => 'Server error.',
                default => $e->getMessage() ?: 'Request failed.',
            };
        } else {
            [$status, $code] = [500, 'server_error'];
            // Never leak internals unless debugging.
            $message = config('app.debug') ? $e->getMessage() : 'Server error.';
        }

        $requestId = $request->attributes->get('request_id')
            ?? (preg_match('/^[A-Za-z0-9._-]{8,64}$/', (string) $request->header('X-Request-Id')) ? $request->header('X-Request-Id') : (string) Str::ulid());
        $headers['X-Request-Id'] = $requestId;

        $body = ['message' => $message, 'code' => $code];
        if ($e instanceof HasApiReason) {
            $body['reason'] = $e->apiReason();
        }
        if ($errors !== null) {
            $body['errors'] = $errors;
        }
        $body['request_id'] = $requestId;
        if ($e instanceof HasApiReason) {
            // e.g. `data` (the refreshed cart) on 409 price_changed; can never override the standard keys.
            $body += array_diff_key($e->apiExtra(), $body);
        }

        return response()->json($body, $status, $headers);
    }
}
