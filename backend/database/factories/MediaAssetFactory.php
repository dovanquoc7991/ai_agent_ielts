<?php

namespace Database\Factories;

use App\Enums\MediaKind;
use App\Enums\MediaStatus;
use App\Models\MediaAsset;
use App\Models\User;
use Illuminate\Database\Eloquent\Factories\Factory;
use Illuminate\Support\Str;

/** @extends Factory<MediaAsset> */
class MediaAssetFactory extends Factory
{
    protected $model = MediaAsset::class;

    public function definition(): array
    {
        $uploader = User::factory()->admin();

        return [
            'kind' => MediaKind::AUDIO,
            'disk' => 'local',
            'path' => 'exam-media/audio/'.Str::lower(Str::random(32)).'.mp3',
            'mime_type' => 'audio/mpeg',
            'size_bytes' => 2048,
            'sha256' => hash('sha256', Str::random(32)),
            'original_name' => 'section-1.mp3',
            'status' => MediaStatus::READY,
            'source' => 'Authored by the content team',
            'original_content_confirmed_at' => now(),
            'original_content_confirmed_by' => $uploader,
            'uploaded_by' => $uploader,
        ];
    }

    public function image(): static
    {
        return $this->state(fn () => [
            'kind' => MediaKind::DIAGRAM,
            'path' => 'exam-media/diagram/'.Str::lower(Str::random(32)).'.png',
            'mime_type' => 'image/png',
            'width' => 400,
            'height' => 300,
            'original_name' => 'plan.png',
        ]);
    }

    public function unconfirmed(): static
    {
        return $this->state(fn () => ['original_content_confirmed_at' => null, 'original_content_confirmed_by' => null]);
    }
}
