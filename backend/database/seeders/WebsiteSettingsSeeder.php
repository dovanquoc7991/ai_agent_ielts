<?php

namespace Database\Seeders;

use App\Models\WebsiteSetting;
use Illuminate\Database\Seeder;

/**
 * Production-safe defaults. Idempotent: only creates missing keys, never overwrites admin edits.
 * Contact info and social links are intentionally empty (set by an admin, never invented).
 */
class WebsiteSettingsSeeder extends Seeder
{
    public function run(): void
    {
        $defaults = [
            // [group, key, value, is_public]
            ['general', 'site_name', 'IELTS Mock Test Platform', true],
            ['general', 'site_tagline', '', true],
            ['general', 'logo_path', null, true],
            ['commerce', 'currency', 'USD', true],
            ['commerce', 'tax_rate', null, true],
            ['commerce', 'email_verification_required_for_checkout', true, true],
            ['commerce', 'bank_transfer_instructions', '', false],
            // Free text shown ONLY inside the authenticated order payload (never public). Empty = not configured.
            ['commerce', 'payment_manual_instructions', '', false],
            ['commerce', 'payment_manual_instruction_fields', [], false],
            ['contact', 'contact_email', '', true],
            ['contact', 'phone', '', true],
            ['contact', 'address', '', true],
            ['social', 'social_facebook', '', true],
            ['social', 'social_instagram', '', true],
            ['social', 'social_youtube', '', true],
            ['social', 'social_x', '', true],
            ['social', 'social_linkedin', '', true],
            ['social', 'social_tiktok', '', true],
            ['contact', 'support_hours', '', true],
            ['home', 'hero_title', '', true],
            ['home', 'hero_subtitle', '', true],
            ['home', 'faq', [], true],
            ['seo', 'seo_title', '', true],
            ['seo', 'seo_description', '', true],
            ['seo', 'og_image', null, true],
        ];

        foreach ($defaults as [$group, $key, $value, $public]) {
            WebsiteSetting::firstOrCreate(
                ['key' => $key],
                ['group' => $group, 'value' => $value, 'is_public' => $public],
            );
        }
    }
}
