<?php

namespace App\Http\Controllers;

use App\Models\AppSetting;
use Illuminate\Http\Request;

class AdminSettingController extends Controller
{
    private const HOME_SETTING_KEYS = [
        'backgroundImageUrl' => 'home_background_image_url',
        'sidebarLabels' => 'home_sidebar_labels',
    ];

    private const DEFAULT_HOME_SIDEBAR_LABELS = [
        'Home',
        'Study Track',
        'Reading (file lẻ)',
        'Listening (file lẻ)',
        'Speaking',
        'Writing',
        'Full Tests (L + R)',
        'Flashcards',
        'Reviews (4 skills)',
    ];

    public function showHomeSettings()
    {
        return response()->json([
            'backgroundImageUrl' => (string) AppSetting::getValue(self::HOME_SETTING_KEYS['backgroundImageUrl'], ''),
            'sidebarLabels' => $this->getHomeSidebarLabels(),
        ]);
    }

    private function getHomeSidebarLabels(): array
    {
        $raw = AppSetting::getValue(self::HOME_SETTING_KEYS['sidebarLabels'], '');
        $labels = is_string($raw) ? json_decode($raw, true) : $raw;

        if (!is_array($labels)) {
            return self::DEFAULT_HOME_SIDEBAR_LABELS;
        }

        return array_values(array_map(
            static fn ($label, $index) => trim((string) ($label ?: (self::DEFAULT_HOME_SIDEBAR_LABELS[$index] ?? ''))),
            $labels,
            array_keys($labels)
        )) + self::DEFAULT_HOME_SIDEBAR_LABELS;
    }

    public function updateHomeSettings(Request $request)
    {
        if ($request->user()?->role !== 'admin') {
            return response()->json(['message' => 'You are not authorized to perform this action.'], 403);
        }

        $validated = $request->validate([
            'backgroundImageUrl' => ['nullable', 'string', 'max:500'],
            'sidebarLabels' => ['nullable', 'array', 'size:9'],
            'sidebarLabels.*' => ['nullable', 'string', 'max:40'],
        ]);

        AppSetting::setValue(
            self::HOME_SETTING_KEYS['backgroundImageUrl'],
            trim((string) ($validated['backgroundImageUrl'] ?? ''))
        );
        AppSetting::setValue(
            self::HOME_SETTING_KEYS['sidebarLabels'],
            json_encode($validated['sidebarLabels'] ?? self::DEFAULT_HOME_SIDEBAR_LABELS, JSON_UNESCAPED_UNICODE)
        );

        return $this->showHomeSettings();
    }

    private const FULL_TEST_DEFAULT_IMAGE_KEYS = [
        'Reading' => 'full_test_default_image_reading_url',
        'Listening' => 'full_test_default_image_listening_url',
        'Speaking' => 'speaking_default_image_url',
    ];
    private const LEGACY_FULL_TEST_DEFAULT_IMAGE_KEY = 'full_test_default_image_url';

    private function resolveKey(string $type): string
    {
        return self::FULL_TEST_DEFAULT_IMAGE_KEYS[$type] ?? self::LEGACY_FULL_TEST_DEFAULT_IMAGE_KEY;
    }

    public function showFullTestDefaultImage(Request $request)
    {
        if ($request->user()?->role !== 'admin') {
            return response()->json(['message' => 'You are not authorized to perform this action.'], 403);
        }

        $validated = $request->validate([
            'type' => ['required', 'in:Reading,Listening'],
        ]);

        $type = $validated['type'];
        $key = $this->resolveKey($type);
        $value = AppSetting::getValue($key, '');
        if ($value === '') {
            $value = AppSetting::getValue(self::LEGACY_FULL_TEST_DEFAULT_IMAGE_KEY, '');
        }

        return response()->json([
            'key' => $key,
            'type' => $type,
            'value' => $value,
        ]);
    }

    public function updateFullTestDefaultImage(Request $request)
    {
        if ($request->user()?->role !== 'admin') {
            return response()->json(['message' => 'You are not authorized to perform this action.'], 403);
        }

        $validated = $request->validate([
            'type' => ['required', 'in:Reading,Listening,Speaking'],
            'value' => ['nullable', 'string', 'max:255'],
        ]);

        $type = $validated['type'];
        $key = $this->resolveKey($type);
        $value = trim((string) ($validated['value'] ?? ''));
        AppSetting::setValue($key, $value);

        return response()->json([
            'message' => "{$type} default image updated successfully.",
            'key' => $key,
            'type' => $type,
            'value' => $value,
        ]);
    }

    public function showSpeakingDefaultImage()
    {
        return response()->json([
            'type' => 'Speaking',
            'value' => (string) AppSetting::getValue(
                self::FULL_TEST_DEFAULT_IMAGE_KEYS['Speaking'],
                'https://huy-nguyen-ielts.com/public/uploads/images/background_default_speaking.png'
            ),
        ]);
    }
}
