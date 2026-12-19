<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('full_test_results', function (Blueprint $table) {
            if (!Schema::hasColumn('full_test_results', 'correct_count')) {
                $table->integer('correct_count')->nullable()->after('score');
            }
            if (!Schema::hasColumn('full_test_results', 'total')) {
                $table->integer('total')->nullable()->after('correct_count');
            }
        });
    }

    public function down(): void
    {
        Schema::table('full_test_results', function (Blueprint $table) {
            if (Schema::hasColumn('full_test_results', 'total')) {
                $table->dropColumn('total');
            }
            if (Schema::hasColumn('full_test_results', 'correct_count')) {
                $table->dropColumn('correct_count');
            }
        });
    }
};
