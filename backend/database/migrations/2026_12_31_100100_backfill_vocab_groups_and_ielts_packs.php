<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/*
 * Data step of the vocabulary types and packs (DRAFT): types IELTS, TOEIC, Conversation; the three IELTS packs (one per
 * App\Enums\IeltsVocabLevel); pack_id on every system deck by ielts_level (null counts as FUNDAMENTAL, as the roadmap does).
 * Idempotent: rows that exist are kept as they are, and only decks without a pack are touched. Topics, decks, words and
 * learner rows are not changed otherwise. Values are written out here so the migration does not depend on later code changes.
 */
return new class extends Migration
{
    public function up(): void
    {
        DB::transaction(function () {
            $now = now();
            $groups = [
                ['ielts', 'IELTS', 'IELTS', 'Academic words for every band', 'Từ vựng học thuật cho mọi band điểm', 'ielts', 1],
                ['toeic', 'TOEIC', 'TOEIC', 'Words for the workplace', 'Từ vựng cho môi trường công sở', 'toeic', 2],
                ['conversation', 'Conversation', 'Giao tiếp', 'Everyday words and phrases', 'Từ vựng và cụm từ hằng ngày', 'talk', 3],
            ];
            foreach ($groups as [$slug, $nameEn, $nameVi, $leadEn, $leadVi, $art, $position]) {
                if (! DB::table('vocab_groups')->where('slug', $slug)->exists()) {
                    DB::table('vocab_groups')->insert([
                        'slug' => $slug, 'name_en' => $nameEn, 'name_vi' => $nameVi, 'lead_en' => $leadEn, 'lead_vi' => $leadVi,
                        'art' => $art, 'visible' => true, 'position' => $position, 'created_at' => $now, 'updated_at' => $now,
                    ]);
                }
            }

            $ielts = DB::table('vocab_groups')->where('slug', 'ielts')->value('id');
            $packs = [
                ['basic', 'Basic', 'Cơ bản', '3.0-4.5', 1],
                ['fundamental', 'Fundamental', 'Nền tảng', '5.0-6.0', 2],
                ['advanced', 'Advanced', 'Nâng cao', '6.5-8.0', 3],
            ];
            foreach ($packs as [$slug, $nameEn, $nameVi, $range, $n]) {
                $row = DB::table('vocab_packs')->where('group_id', $ielts)->where('slug', $slug)->first();
                $id = $row?->id ?? DB::table('vocab_packs')->insertGetId([
                    'public_id' => (string) Str::ulid(), 'group_id' => $ielts, 'slug' => $slug, 'name_en' => $nameEn, 'name_vi' => $nameVi,
                    'difficulty' => $n, 'range_label' => $range, 'status' => 'PUBLISHED', 'position' => $n,
                    'created_at' => $now, 'updated_at' => $now,
                ]);
                $level = DB::table('vocab_decks')->whereNull('owner_user_id')->whereNull('pack_id');
                $level = $slug === 'fundamental'
                    ? $level->where(fn ($q) => $q->where('ielts_level', 'FUNDAMENTAL')->orWhereNull('ielts_level'))
                    : $level->where('ielts_level', strtoupper($slug));
                $level->update(['pack_id' => $id]);
            }
        });
    }

    public function down(): void
    {
        // Forward-only.
    }
};
