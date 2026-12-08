<?php

namespace App\Models;

use App\Services\Admin\SettingDefinitions;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;

class WebsiteSetting extends Model
{
    use HasFactory;

    public const PUBLIC_CACHE_KEY = 'website_settings.public';

    protected $fillable = ['group', 'key', 'value', 'is_public', 'updated_by'];

    protected function casts(): array
    {
        return ['value' => 'json', 'is_public' => 'boolean'];
    }

    protected static function booted(): void
    {
        // Clear AFTER commit: clearing inside the save transaction lets a concurrent reader re-cache the old
        // committed rows, and publicMap() caches forever. Outside a transaction afterCommit runs immediately.
        $bust = fn () => DB::afterCommit(fn () => Cache::forget(self::PUBLIC_CACHE_KEY));
        static::saved($bust);
        static::deleted($bust);
    }

    /** @return array<string, mixed> key => value of public settings (cached). */
    public static function publicMap(): array
    {
        return Cache::rememberForever(self::PUBLIC_CACHE_KEY, fn () => static::query()
            ->where('is_public', true)
            ->whereNotIn('key', SettingDefinitions::privateKeys())
            ->orderBy('key')
            ->get(['key', 'value'])
            ->mapWithKeys(fn (self $s) => [$s->key => $s->value])
            ->all());
    }

    public function updater(): BelongsTo
    {
        return $this->belongsTo(User::class, 'updated_by')->withTrashed();
    }
}
