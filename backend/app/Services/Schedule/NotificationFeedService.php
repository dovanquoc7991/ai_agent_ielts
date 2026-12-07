<?php

namespace App\Services\Schedule;

use App\Enums\NotificationTrigger;
use App\Models\NotificationRead;
use App\Models\User;
use Illuminate\Support\Carbon;

/**
 * Derived notifications (ADR-019, DRAFT): nothing is stored per user except the read state. Every visible schedule item
 * has four triggers (start - 30 min, start - 15 min, start, end when set); a trigger is "fired" once its time has
 * passed, and listed for 7 days but never from before the user registered. Key = "{item id}:{base36 epoch of starts_at}:{TRIGGER}" (a re-scheduled item gets fresh keys).
 */
class NotificationFeedService
{
    public const WINDOW_DAYS = 7;

    public const LIST_LIMIT = 30;

    public function __construct(private readonly ScheduleService $schedule) {}

    /** @return array{unread_count: int, server_now: string, items: list<array<string, mixed>>} */
    public function feed(User $user, ?Carbon $now = null): array
    {
        $now ??= now();
        $fired = $this->fired($user, $now);
        $readKeys = $this->readKeys($user, array_column($fired, 'key'));

        $unread = 0;
        foreach ($fired as &$n) {
            $n['read'] = ($user->notifications_read_before !== null && $n['fired_at']->lte($user->notifications_read_before))
                || isset($readKeys[$n['key']]);
            $unread += $n['read'] ? 0 : 1;
        }
        unset($n);

        return [
            'unread_count' => $unread,
            'server_now' => $now->toIso8601String(),
            'items' => array_map(fn (array $n) => [
                'key' => $n['key'],
                'kind' => $n['item']['kind'],
                'trigger' => $n['trigger'],
                'item_title' => $n['item']['title'],
                'fired_at' => $n['fired_at']->toIso8601String(),
                'starts_at' => $n['item']['starts_at']->toIso8601String(),
                'ends_at' => $n['item']['ends_at']?->toIso8601String(),
                'all_day' => $n['item']['all_day'],
                'link' => $n['item']['link'],
                'read' => $n['read'],
            ], array_slice($fired, 0, self::LIST_LIMIT)),
        ];
    }

    /** Marks the given keys read. Keys that are not fired notifications of this user are ignored. Idempotent. */
    public function markRead(User $user, array $keys): void
    {
        $now = now();
        $valid = array_intersect(array_unique($keys), array_column($this->fired($user, $now), 'key'));
        if ($valid === []) {
            return;
        }
        NotificationRead::query()->insertOrIgnore(array_map(
            fn (string $key) => ['user_id' => $user->id, 'key' => $key, 'read_at' => $now],
            array_values($valid),
        ));
    }

    public function markAllRead(User $user): void
    {
        $user->forceFill(['notifications_read_before' => now()])->save();
    }

    /**
     * Every fired trigger in the user's window, newest first.
     *
     * @return list<array{key: string, trigger: string, fired_at: Carbon, item: array<string, mixed>}>
     */
    private function fired(User $user, Carbon $now): array
    {
        $since = $now->copy()->subDays(self::WINDOW_DAYS);
        if ($user->created_at !== null && $user->created_at->gt($since)) {
            $since = $user->created_at->copy();
        }

        $out = [];
        foreach ($this->schedule->itemsFiring($user, $since, $now) as $item) {
            $token = base_convert((string) $item['starts_at']->getTimestamp(), 10, 36);
            foreach (NotificationTrigger::cases() as $trigger) {
                // All-day items only notify at their start (the date is anchored to the admin's local midnight).
                if ($item['all_day'] && $trigger !== NotificationTrigger::START) {
                    continue;
                }
                $at = match ($trigger) {
                    NotificationTrigger::END => $item['ends_at'],
                    default => $item['starts_at']->copy()->subMinutes($trigger->minutesBefore()),
                };
                if ($at === null || $at->gt($now) || $at->lt($since)) {
                    continue;
                }
                // A "before" notice must not appear late: it only exists if the item was known to the user in time.
                if ($trigger->minutesBefore() > 0 && $item['known_at'] !== null && $at->lt($item['known_at'])) {
                    continue;
                }
                $out[] = ['key' => $item['id'].':'.$token.':'.$trigger->value, 'trigger' => $trigger->value, 'fired_at' => $at, 'item' => $item];
            }
        }
        usort($out, fn (array $a, array $b) => [$b['fired_at']->getTimestamp(), $a['key']] <=> [$a['fired_at']->getTimestamp(), $b['key']]);

        return $out;
    }

    /**
     * @param  list<string>  $keys
     * @return array<string, true>
     */
    private function readKeys(User $user, array $keys): array
    {
        $read = [];
        foreach (array_chunk($keys, 500) as $chunk) {
            foreach (NotificationRead::query()->where('user_id', $user->id)->whereIn('key', $chunk)->pluck('key') as $key) {
                $read[$key] = true;
            }
        }

        return $read;
    }
}
