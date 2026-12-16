<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->string('terms_version', 20)->nullable()->after('locale');
            $table->timestamp('terms_accepted_at')->nullable()->after('terms_version');
        });
    }

    /** Forward-only: dropping the columns would erase the record of who accepted. */
    public function down(): void {}
};
