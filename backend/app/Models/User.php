<?php

namespace App\Models;

use App\Enums\CurrentLevel;
use App\Enums\Gender;
use App\Enums\Role;
use App\Enums\StudyPurpose;
use App\Enums\UserStatus;
use App\Notifications\ResetPasswordNotification;
use App\Notifications\VerifyEmailNotification;
use Database\Factories\UserFactory;
use Illuminate\Contracts\Auth\MustVerifyEmail;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;
use Illuminate\Database\Eloquent\SoftDeletes;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Illuminate\Notifications\Notifiable;
use Laravel\Sanctum\HasApiTokens;

class User extends Authenticatable implements MustVerifyEmail
{
    /** @use HasFactory<UserFactory> */
    use HasApiTokens, HasFactory, Notifiable, SoftDeletes;

    // role/status are NOT mass assignable (privilege escalation guard).
    // Onboarding profile columns are not mass assignable either; they are written via forceFill()
    // from validated input.
    protected $fillable = ['name', 'nickname', 'email', 'password', 'phone', 'locale'];

    protected $hidden = ['password', 'remember_token'];

    protected function casts(): array
    {
        return [
            'email_verified_at' => 'datetime',
            'last_login_at' => 'datetime',
            'password' => 'hashed',
            'role' => Role::class,
            'status' => UserStatus::class,
            'date_of_birth' => 'date',
            'gender' => Gender::class,
            'target_band' => 'decimal:1',
            'exam_date' => 'date',
            'study_purpose' => StudyPurpose::class,
            'current_level' => CurrentLevel::class,
            'daily_study_minutes' => 'integer',
            'weekly_study_minutes' => 'integer',
            'monthly_study_minutes' => 'integer',
            'onboarding_completed_at' => 'datetime',
            'notifications_read_before' => 'datetime',
        ];
    }

    public function sendEmailVerificationNotification(): void
    {
        $this->notify(new VerifyEmailNotification);
    }

    public function sendPasswordResetNotification($token): void
    {
        $this->notify(new ResetPasswordNotification($token));
    }

    public function isAdmin(): bool
    {
        return $this->role === Role::ADMIN;
    }

    public function isOnboarded(): bool
    {
        return $this->onboarding_completed_at !== null;
    }

    public function orders(): HasMany
    {
        return $this->hasMany(Order::class);
    }

    public function payments(): HasMany
    {
        return $this->hasMany(Payment::class);
    }

    public function entitlements(): HasMany
    {
        return $this->hasMany(UserEntitlement::class);
    }

    public function socialAccounts(): HasMany
    {
        return $this->hasMany(SocialAccount::class);
    }

    public function cart(): HasOne
    {
        return $this->hasOne(Cart::class);
    }

    public function courses(): BelongsToMany
    {
        return $this->belongsToMany(Course::class, 'course_enrollments')->withPivot('enrolled_at')->withTimestamps();
    }

    public function studySessions(): HasMany
    {
        return $this->hasMany(StudySession::class);
    }
}
