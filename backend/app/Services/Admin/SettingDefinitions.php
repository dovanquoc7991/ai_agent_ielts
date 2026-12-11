<?php

namespace App\Services\Admin;

/**
 * Whitelist of website settings the admin API may write, with group, visibility and validation per key.
 * Visibility (`public`) is decided HERE, never by the client.
 */
class SettingDefinitions
{
    /** Keys that exist as settings but can only be changed by their own endpoint (or never). */
    public const READ_ONLY = ['logo_path', 'faq'];

    /** @return array<string, array{group: string, public: bool, default: mixed, rules: array, type: string}> */
    public static function all(): array
    {
        $url = ['nullable', 'string', 'max:255', 'url:http,https', 'regex:/^https?:\/\//i'];
        $text = fn (int $max) => ['nullable', 'string', 'max:'.$max];

        return [
            'site_name' => ['group' => 'general', 'public' => true, 'default' => 'The Test Room Platform', 'type' => 'string', 'rules' => ['required', 'string', 'min:1', 'max:120']],
            'site_tagline' => ['group' => 'general', 'public' => true, 'default' => '', 'type' => 'string', 'rules' => $text(200)],
            'contact_email' => ['group' => 'contact', 'public' => true, 'default' => '', 'type' => 'string', 'rules' => ['nullable', 'email:rfc', 'max:254']],
            'phone' => ['group' => 'contact', 'public' => true, 'default' => '', 'type' => 'string', 'rules' => ['nullable', 'string', 'max:32', 'regex:/^[0-9+()\-. ]*$/']],
            'address' => ['group' => 'contact', 'public' => true, 'default' => '', 'type' => 'string', 'rules' => $text(300)],
            'support_hours' => ['group' => 'contact', 'public' => true, 'default' => '', 'type' => 'string', 'rules' => $text(200)],
            'social_facebook' => ['group' => 'social', 'public' => true, 'default' => '', 'type' => 'url', 'rules' => $url],
            'social_instagram' => ['group' => 'social', 'public' => true, 'default' => '', 'type' => 'url', 'rules' => $url],
            'social_youtube' => ['group' => 'social', 'public' => true, 'default' => '', 'type' => 'url', 'rules' => $url],
            'social_x' => ['group' => 'social', 'public' => true, 'default' => '', 'type' => 'url', 'rules' => $url],
            'social_linkedin' => ['group' => 'social', 'public' => true, 'default' => '', 'type' => 'url', 'rules' => $url],
            'social_tiktok' => ['group' => 'social', 'public' => true, 'default' => '', 'type' => 'url', 'rules' => $url],
            'hero_title' => ['group' => 'home', 'public' => true, 'default' => '', 'type' => 'string', 'rules' => $text(150)],
            'hero_subtitle' => ['group' => 'home', 'public' => true, 'default' => '', 'type' => 'string', 'rules' => $text(300)],
            'seo_title' => ['group' => 'seo', 'public' => true, 'default' => '', 'type' => 'string', 'rules' => $text(120)],
            'seo_description' => ['group' => 'seo', 'public' => true, 'default' => '', 'type' => 'string', 'rules' => $text(320)],
            'og_image' => ['group' => 'seo', 'public' => true, 'default' => null, 'type' => 'url', 'rules' => $url],
        ];
    }

    /** Extra nested rules for structured values. */
    public static function nestedRules(string $key): array
    {
        return [];
    }

    public static function find(string $key): ?array
    {
        return self::all()[$key] ?? null;
    }

    /** @return list<string> keys that must never leave through the public endpoint. */
    public static function privateKeys(): array
    {
        return array_keys(array_filter(self::all(), fn ($d) => ! $d['public']));
    }
}
