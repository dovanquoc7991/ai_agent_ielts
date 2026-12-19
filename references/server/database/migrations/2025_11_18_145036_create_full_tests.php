<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        Schema::create('full_tests', function (Blueprint $table) {
            $table->id();
            $table->string('title');
            $table->string('type'); // e.g., 'Reading', 'Listening'
            $table->timestamps();
        });

        Schema::create('full_test_section', function (Blueprint $table) {
            $table->foreignId('full_test_id')->constrained('full_tests')->onDelete('cascade');
            $table->foreignId('section_id')->constrained('sections')->onDelete('cascade');
            $table->primary(['full_test_id', 'section_id']);
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('full_test_section');
        Schema::dropIfExists('full_tests');
    }
};
