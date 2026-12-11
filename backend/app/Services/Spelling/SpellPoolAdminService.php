<?php

namespace App\Services\Spelling;

use App\Models\SpellPoolEntry;
use App\Models\User;
use App\Support\AuditLogger;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/** Admin side of the lab pools (VT-4): create, edit and enable/disable entries. Every write is audited. No delete: disable instead. */
class SpellPoolAdminService
{
    private const AUDIT_FIELDS = ['category', 'value', 'locale_tags', 'difficulty', 'spoken_hint', 'enabled', 'source', 'licence'];

    public function create(array $data, User $actor, Request $request): SpellPoolEntry
    {
        return DB::transaction(function () use ($data, $actor, $request) {
            $entry = SpellPoolEntry::create($data + ['enabled' => true]);
            AuditLogger::recordFor('spell_pool.created', $entry, $actor, $entry->only(self::AUDIT_FIELDS), request: $request);

            return $entry;
        });
    }

    public function update(SpellPoolEntry $entry, array $data, User $actor, Request $request): SpellPoolEntry
    {
        return DB::transaction(function () use ($entry, $data, $actor, $request) {
            $before = $entry->only(self::AUDIT_FIELDS);
            $entry->fill($data)->save();
            AuditLogger::recordFor('spell_pool.updated', $entry, $actor, $entry->only(self::AUDIT_FIELDS), $before, $request);

            return $entry;
        });
    }
}
