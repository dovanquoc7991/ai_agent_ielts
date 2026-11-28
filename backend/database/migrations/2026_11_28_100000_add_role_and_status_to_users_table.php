<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->string('role', 16)->default('CUSTOMER')->after('password');
            $table->string('status', 16)->default('ACTIVE')->after('role');
            $table->string('phone', 32)->nullable()->after('status');
            $table->string('locale', 8)->nullable()->after('phone');
            $table->timestamp('last_login_at')->nullable()->after('locale');
            $table->softDeletes();

            $table->index('role');
            $table->index('status');
            $table->index('name');
        });
    }

    public function down(): void
    {
        // Forward-only project: no rollback path.
    }
};
