<?php

namespace App\Services\Schedule;

use App\Enums\NotificationTrigger;
use App\Models\NotificationRead;
use App\Models\User;
use App\Services\Gamification\RewardNotices;
use Illuminate\Support\Carbon;

/**
 * Derived notifications (ADR-019, DRAFT): nothing is stored per user except the read state. Every visible schedule item
 * has four triggers (start - 30 min, start - 15 min, start, end when set); a trigger is "fired" once its time has
 * passed, and listed for 7 days but never from before the user registered. The same gathered items also give
 * `next_trigger_at`, the earliest trigger of the next 24 hours, so a client can refetch on time. Key = "{item id}:{base36 epoch of starts_at}:{TRIGGER}" (a re-scheduled item gets fresh keys).
 */
class NotificationFeedService
{
    public const WINDOW_DAYS = 7;

    public const LIST_LIMIT = 30;

    public const LOOKAHEAD_HOURS = 24;

    /** Where a reward notice leads: the page with the quests and medals. */
    private const REWARD_LINK = '/dashboard/quests';

    public function __construct(private readonly ScheduleService $schedule, private readonly RewardNotices $rewards) {}

    /** @return array{unread_count: int, server_now: string, next_trigger_at: ?string, items: list<array<string, mixed>>} */
    public function feed(User $user, ?Carbon $now = null): array
    {
        $now ??= now();
        $since = $this->windowStart($user, $now);
        $items = $this->schedule->itemsFiring($user, $since, $now->copy()->addHours(self::LOOKAHEAD_HOURS));
        $fired = $this->fired($user, $items, $since, $now);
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
            'next_trigger_at' => $this->nextTriggerAt($items, $now)?->toIso8601String(),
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
        $since = $this->windowStart($user, $now);
        $fired = $this->fired($user, $this->schedule->itemsFiring($user, $since, $now), $since, $now);
        $valid = array_intersect(array_unique($keys), array_column($fired, 'key'));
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

    /** The 7-day window, never reaching back before the user registered. */
    private function windowStart(User $user, Carbon $now): Carbon
    {
        $since = $now->copy()->subDays(self::WINDOW_DAYS);

        return $user->created_at !== null && $user->created_at->gt($since) ? $user->created_at->copy() : $since;
    }

    /**
     * Every fired trigger and every reward (trigger EARNED) in the user's window, newest first.
     *
     * @param  list<array<string, mixed>>  $items
     * @return list<array{key: string, trigger: string, fired_at: Carbon, item: array<string, mixed>}>
     */
    private function fired(User $user, array $items, Carbon $since, Carbon $now): array
    {
        $out = [];
        foreach ($this->rewards->between($user, $since, $now) as $reward) {
            $out[] = ['key' => $reward['key'], 'trigger' => 'EARNED', 'fired_at' => $reward['at'], 'item' => [
                'kind' => $reward['kind'], 'title' => $reward['title'], 'starts_at' => $reward['at'], 'ends_at' => null,
                'all_day' => false, 'link' => self::REWARD_LINK,
            ]];
        }
        foreach ($items as $item) {
            foreach ($this->triggers($item) as [$trigger, $at]) {
                if ($at->gt($now) || $at->lt($since)) {
                    continue;
                }
                // END is tokened by the end time, so extending a session raises a fresh END notice.
                $anchor = $trigger->value === 'END' ? $at : $item['starts_at'];
                $token = base_convert((string) $anchor->getTimestamp(), 10, 36);
                $out[] = ['key' => $item['id'].':'.$token.':'.$trigger->value, 'trigger' => $trigger->value, 'fired_at' => $at, 'item' => $item];
            }
        }
        usort($out, fn (array $a, array $b) => [$b['fired_at']->getTimestamp(), $a['key']] <=> [$a['fired_at']->getTimestamp(), $b['key']]);

        return $out;
    }

    /**
     * The earliest trigger strictly after now and at most 24 hours ahead.
     *
     * @param  list<array<string, mixed>>  $items
     */
    private function nextTriggerAt(array $items, Carbon $now): ?Carbon
    {
        $until = $now->copy()->addHours(self::LOOKAHEAD_HOURS);
        $next = null;
        foreach ($items as $item) {
            foreach ($this->triggers($item) as [, $at]) {
                if ($at->gt($now) && $at->lte($until) && ($next === null || $at->lt($next))) {
                    $next = $at;
                }
            }
        }

        return $next;
    }

    /**
     * The triggers an item has, whether or not they have fired yet.
     *
     * @param  array<string, mixed>  $item
     * @return list<array{0: NotificationTrigger, 1: Carbon}>
     */
    private function triggers(array $item): array
    {
        $out = [];
        foreach (NotificationTrigger::cases() as $trigger) {
            // All-day items only notify at their start (the date is anchored to the admin's local midnight).
            if ($item['all_day'] && $trigger !== NotificationTrigger::START) {
                continue;
            }
            $at = match ($trigger) {
                NotificationTrigger::END => $item['ends_at'],
                default => $item['starts_at']->copy()->subMinutes($trigger->minutesBefore()),
            };
            if ($at === null) {
                continue;
            }
            // A "before" notice must not appear late: it only exists if the time was known to the user early enough.
            if ($trigger->minutesBefore() > 0 && $item['known_at'] !== null && $at->lt($item['known_at'])) {
                continue;
            }
            $out[] = [$trigger, $at];
        }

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
