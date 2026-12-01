<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->string('avatar_id', 32)->nullable()->after('avatar_emoji');
            $table->string('avatar_image_path', 255)->nullable()->after('avatar_id');
        });
    }

    public function down(): void
    {
        // Forward-only project: no rollback path.
    }
};
