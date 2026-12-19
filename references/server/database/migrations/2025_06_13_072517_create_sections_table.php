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
        Schema::create('sections', function (Blueprint $table) {
            $table->id();
            $table->foreignId('exam_id')->constrained()->onDelete('cascade');
            $table->string('type'); // listening, reading, writing, speaking
            $table->string('title')->nullable();
            $table->longText('explanation')->nullable(); // Thêm trường giải thích
            $table->longText('passage');
            $table->string('audio_url')->nullable(); // Thêm trường URL audio
            $table->string('time');
            $table->integer('part_number');
            $table->boolean('locked')->default(false); // Thêm trường khóa phần thi
            $table->boolean('isBasic')->default(false); // Thêm trường đánh dấu cơ bản
            $table->string('password')->nullable(); // Thêm trường mật khẩu
            $table->longText('examContent')->nullable(); // Thêm trường nội dung bài thi
            $table->timestamps();
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('sections');
    }
};
