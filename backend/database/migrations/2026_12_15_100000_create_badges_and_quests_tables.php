<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/* Vocabulary Track VT-5, badges and daily quests (GAM-24, docs/architecture/VOCABULARY_ARCHITECTURE.md 1.7). Additive, forward-only.
   Definitions live in config/vocabulary.php (`achievements`), so there are no definition tables. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('user_badges', function (Blueprint $table) {
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('badge_key', 40);
            $table->timestamp('awarded_at')->useCurrent();

            $table->primary(['user_id', 'badge_key']);
        });

        Schema::create('user_quests', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('quest_key', 40);
            $table->string('period_key', 10); // local day, e.g. 2026-12-08
            $table->unsignedSmallInteger('progress')->default(0);
            $table->unsignedSmallInteger('target');
            $table->timestamp('completed_at')->nullable();

            $table->unique(['user_id', 'quest_key', 'period_key']);
        });
    }

    public function down(): void {}
};
