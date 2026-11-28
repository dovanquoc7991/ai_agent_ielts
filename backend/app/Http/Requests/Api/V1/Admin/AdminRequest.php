<?php

namespace App\Http\Requests\Api\V1\Admin;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Support\Facades\Gate;

/** Base for admin Form Requests: second authorization line behind the `role:ADMIN` middleware. */
abstract class AdminRequest extends FormRequest
{
    public function authorize(): bool
    {
        return $this->user() !== null && Gate::forUser($this->user())->allows('admin-access');
    }

    public function perPage(int $default = 15, int $max = 50): int
    {
        return min($max, max(1, (int) $this->input('per_page', $default)));
    }

    /** Escape LIKE wildcards of a user search term. */
    public function like(string $key): ?string
    {
        // Wildcards are removed (not escaped): LIKE escaping differs between SQLite and MySQL/PostgreSQL.
        $q = trim(str_replace(['%', '_', '\\'], '', (string) $this->input($key, '')));

        return $q === '' ? null : '%'.$q.'%';
    }

    protected function stripTags(array $keys): void
    {
        $merge = [];
        foreach ($keys as $k) {
            if ($this->has($k) && is_string($this->input($k))) {
                $merge[$k] = trim(strip_tags($this->input($k)));
            }
        }
        $this->merge($merge);
    }
}
