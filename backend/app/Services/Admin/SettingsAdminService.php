<?php

namespace App\Services\Admin;

use App\Exceptions\ApiProblemException;
use App\Models\Order;
use App\Models\Package;
use App\Models\User;
use App\Models\WebsiteSetting;
use App\Support\AuditLogger;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class SettingsAdminService
{
    /** Private values are never copied into the audit trail (only the fact that they changed). */
    public static function auditValue(string $key, mixed $value): mixed
    {
        $def = SettingDefinitions::find($key);

        return ($def && ! $def['public']) ? ($value === null || $value === '' || $value === [] ? null : '[redacted: private setting]') : $value;
    }

    /**
     * Upsert whitelisted settings atomically. One audit row per CHANGED key (target = the setting row).
     *
     * @param  array<string, mixed>  $values
     * @return list<string> changed keys
     */
    public function update(User $actor, array $values, ?Request $request = null): array
    {
        return DB::transaction(function () use ($actor, $values, $request) {
            $changed = [];
            foreach ($values as $key => $value) {
                $def = SettingDefinitions::find($key);
                $row = WebsiteSetting::query()->where('key', $key)->first();
                $old = $row?->value;
                if ($row && $old === $value && $row->is_public === $def['public']) {
                    continue;
                }
                if ($key === 'currency' && $old !== null && $old !== $value) {
                    $this->guardCurrencyChange((string) $value);
                }

                $row ??= new WebsiteSetting(['key' => $key]);
                $row->fill(['group' => $def['group'], 'value' => $value, 'is_public' => $def['public'], 'updated_by' => $actor->id])->save();
                $changed[] = $key;

                AuditLogger::recordFor('settings.updated', $row, $actor, [
                    'key' => $key, 'value' => self::auditValue($key, $value), 'is_public' => $def['public'],
                ], ['value' => self::auditValue($key, $old)], $request);
            }

            return $changed;
        });
    }

    /** Reset one key to its default (the row is kept). */
    public function reset(User $actor, string $key, ?Request $request = null): void
    {
        $this->update($actor, [$key => SettingDefinitions::find($key)['default']], $request);
    }

    /** Currency is locked once orders exist (no silent re-pricing); before that, packages follow the setting. */
    private function guardCurrencyChange(string $new): void
    {
        if (Order::query()->exists()) {
            throw ApiProblemException::conflict('currency_locked', 'The currency cannot change after orders exist.');
        }
        Package::withTrashed()->update(['currency' => $new]);
    }

    /** @return array<string, mixed> */
    public static function present(WebsiteSetting $s): array
    {
        $def = SettingDefinitions::find($s->key);

        return [
            'key' => $s->key,
            'group' => $s->group,
            'value' => $s->value,
            'is_public' => (bool) ($def['public'] ?? $s->is_public),
            'type' => $def['type'] ?? 'string',
            'editable' => $def !== null && ! in_array($s->key, SettingDefinitions::READ_ONLY, true),
            'updated_at' => $s->updated_at?->toIso8601String(),
        ];
    }
}
