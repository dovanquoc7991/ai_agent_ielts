<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/*
 * Vocabulary types and packs (DRAFT, docs/architecture/VOCABULARY_GROUPS_AND_PACKS.md): type (vocab_groups) > pack
 * (vocab_packs) > station (system deck with pack_id) > words. Additive; old code ignores the new columns.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('vocab_groups', function (Blueprint $table) {
            $table->id();
            $table->string('slug', 40)->unique();
            $table->string('name_en', 80);
            $table->string('name_vi', 80);
            $table->string('lead_en', 160)->nullable();
            $table->string('lead_vi', 160)->nullable();
            $table->string('art', 24)->default('generic');
            $table->boolean('visible')->default(true);
            $table->unsignedSmallInteger('position')->default(0);
            $table->timestamps();
        });

        Schema::create('vocab_packs', function (Blueprint $table) {
            $table->id();
            $table->string('public_id', 26)->unique();
            $table->foreignId('group_id')->constrained('vocab_groups')->restrictOnDelete();
            $table->string('slug', 60);
            $table->string('name_en', 100);
            $table->string('name_vi', 100);
            $table->string('description_en', 255)->nullable();
            $table->string('description_vi', 255)->nullable();
            $table->unsignedTinyInteger('difficulty')->default(1);
            $table->string('range_label', 40)->nullable();
            $table->unsignedSmallInteger('target_words')->nullable();
            $table->string('art', 24)->nullable();
            $table->string('status', 16)->default('DRAFT');
            $table->unsignedSmallInteger('position')->default(0);
            $table->timestamps();

            $table->unique(['group_id', 'slug']);
            $table->index(['group_id', 'status', 'position']);
        });

        Schema::table('vocab_decks', function (Blueprint $table) {
            $table->foreignId('pack_id')->nullable()->after('topic_id')->constrained('vocab_packs')->restrictOnDelete();
            $table->string('title_vi', 120)->nullable()->after('title');
            $table->unique(['pack_id', 'topic_id']);
            $table->index(['pack_id', 'status', 'position']);
        });
    }

    public function down(): void
    {
        // Forward-only.
    }
};
