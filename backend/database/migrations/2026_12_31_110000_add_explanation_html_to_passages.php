<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('passages', function (Blueprint $table) {
            $table->longText('explanation_html')->nullable()->after('transcript'); // sanitised answer explanation of the whole part
        });
    }

    public function down(): void
    {
        // Forward-only project: no rollback path.
    }
};
