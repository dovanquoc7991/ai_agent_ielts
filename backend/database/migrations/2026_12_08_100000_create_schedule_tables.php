<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/*
 * Schedule, minimal courses and derived notifications (DRAFT, ADR-019 proposed). Additive and forward-only.
 * Notifications are not stored per user: only the read state is (notification_reads + users.notifications_read_before).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('events', function (Blueprint $table) {
            $table->id();
            $table->string('public_id', 26)->unique();
            $table->string('title', 160);
            $table->text('description')->nullable();
            $table->timestamp('starts_at');
            $table->timestamp('ends_at')->nullable();
            $table->boolean('all_day')->default(false);
            $table->string('status', 16)->default('ACTIVE'); // ACTIVE, CANCELLED
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();

            $table->index(['status', 'starts_at']);
        });

        Schema::create('courses', function (Blueprint $table) {
            $table->id();
            $table->string('public_id', 26)->unique();
            $table->string('title', 160);
            $table->text('description')->nullable();
            $table->string('status', 16)->default('DRAFT'); // DRAFT, PUBLISHED, ARCHIVED
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
            $table->softDeletes();

            $table->index('status');
        });

        Schema::create('course_sessions', function (Blueprint $table) {
            $table->id();
            $table->foreignId('course_id')->constrained('courses')->cascadeOnDelete();
            $table->string('title', 160);
            $table->timestamp('starts_at');
            $table->timestamp('ends_at');
            $table->timestamps();

            $table->index(['course_id', 'starts_at']);
            $table->index('starts_at');
        });

        Schema::create('course_enrollments', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained('users')->cascadeOnDelete();
            $table->foreignId('course_id')->constrained('courses')->cascadeOnDelete();
            $table->timestamp('enrolled_at');
            $table->timestamps();

            $table->unique(['user_id', 'course_id']);
            $table->index('course_id');
        });

        Schema::table('exam_sets', function (Blueprint $table) {
            $table->timestamp('scheduled_start_at')->nullable()->after('first_published_at');
            $table->timestamp('scheduled_end_at')->nullable()->after('scheduled_start_at');

            $table->index('scheduled_start_at');
            $table->index('scheduled_end_at');
        });

        Schema::create('notification_reads', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained('users')->cascadeOnDelete();
            $table->string('key', 80); // {type}:{id}:{trigger}
            $table->timestamp('read_at');

            $table->unique(['user_id', 'key']);
        });

        Schema::table('users', function (Blueprint $table) {
            $table->timestamp('notifications_read_before')->nullable();
        });
    }

    public function down(): void {}
};
