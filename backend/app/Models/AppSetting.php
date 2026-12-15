<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\Crypt;
use Throwable;

/** Runtime setting override. A secret's `value` column holds ciphertext; read it only through plain(). */
class AppSetting extends Model
{
    use HasFactory;

    protected $fillable = ['key', 'value', 'is_secret', 'updated_by'];

    protected $hidden = ['value'];

    protected function casts(): array
    {
        return ['is_secret' => 'boolean'];
    }

    /** Store a value; a secret is encrypted before it reaches the column. */
    public function setPlain(?string $value): void
    {
        $this->attributes['value'] = $value !== null && $this->is_secret ? Crypt::encryptString($value) : $value;
    }

    public function plain(): ?string
    {
        $raw = $this->attributes['value'] ?? null;
        if ($raw === null || ! $this->is_secret) {
            return $raw;
        }
        try {
            return Crypt::decryptString($raw);
        } catch (Throwable) {
            return null; // unreadable (APP_KEY rotated): behave as not set
        }
    }
}
