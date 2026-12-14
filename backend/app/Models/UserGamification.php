<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Facades\DB;

/** One summary row per learner, created lazily. Level is a pure function of xp_total (config thresholds). */
class UserGamification extends Model
{
    use HasFactory;

    protected $table = 'user_gamification';

    protected $primaryKey = 'user_id';

    public $incrementing = false;

    public const CREATED_AT = null;

    protected $fillable = ['user_id', 'xp_total', 'level'];

    protected function casts(): array
    {
        return [
            'xp_total' => 'integer',
            'level' => 'integer',
            'ranked_xp_total' => 'integer',
            'ranked_at' => 'datetime',
        ];
    }

    /** Creates the learner's summary row if it is missing, with its public leaderboard key. */
    public static function ensureFor(int $userId): void
    {
        DB::table('user_gamification')->insertOrIgnore(['user_id' => $userId, 'xp_total' => 0, 'level' => 1,
            'leaderboard_key' => self::newLeaderboardKey()]);
        // Rows created by older code have no key yet.
        DB::table('user_gamification')->where('user_id', $userId)->whereNull('leaderboard_key')
            ->update(['leaderboard_key' => self::newLeaderboardKey()]);
    }

    /** 26 random characters of the ULID alphabet (no timestamp part): the public code is the last 4. */
    public static function newLeaderboardKey(): string
    {
        $alphabet = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
        $key = '';
        for ($i = 0; $i < 26; $i++) {
            $key .= $alphabet[random_int(0, 31)];
        }

        return $key;
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
