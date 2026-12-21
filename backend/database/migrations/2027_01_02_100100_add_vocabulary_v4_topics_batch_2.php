<?php

use App\Models\VocabTopic;
use Database\Seeders\VocabularySeeder;
use Illuminate\Database\Migrations\Migration;

/**
 * Loads the other 78 "coming soon" IELTS topics of dataset v4 (stations 23 to 100, 30 words each, ten per level) on a
 * database where the IELTS vocabulary is already loaded. Runs once: topics that exist are left alone, so what admins change
 * later stays. On a new database there are no topics yet and VocabularySeeder loads everything. Forward-only.
 */
return new class extends Migration
{
    private const TOPICS = [
        'globalisation', 'international-relations', 'human-rights-civil-liberties', 'democracy-political-participation',
        'crime-criminal-justice', 'prisons-rehabilitation', 'consumer-rights-protection', 'personal-finance-banking',
        'business-entrepreneurship', 'marketing-branding', 'global-trade-international-markets', 'taxation-public-spending',
        'tourism-hospitality', 'cultural-heritage-preservation', 'language-learning-multilingualism',
        'religion-belief-systems', 'philosophy-ethics', 'happiness-quality-life', 'mental-health-stress-management',
        'public-health-disease-prevention', 'healthcare-systems-medical-access', 'medical-ethics-biotechnology',
        'sports-recreation', 'fashion-clothing', 'beauty-personal-appearance', 'leisure-hobbies',
        'time-management-productivity', 'friendship-interpersonal-relationships', 'marriage-family-structures',
        'volunteering-community-service', 'social-cohesion-community-development', 'disability-accessibility',
        'homelessness-social-exclusion', 'rural-life-development', 'urban-planning-smart-cities',
        'architecture-interior-design', 'public-spaces-green-areas', 'infrastructure-public-facilities',
        'road-safety-traffic-management', 'aviation-air-travel', 'maritime-transport-shipping',
        'cycling-pedestrian-friendly-cities', 'water-resources-sanitation', 'ocean-conservation-marine-pollution',
        'natural-disasters-emergency-response', 'biodiversity-ecosystem-protection', 'renewable-energy-clean-technology',
        'energy-security-consumption', 'waste-management-recycling', 'sustainable-consumption-circular-economy',
        'climate-change-adaptation-resilience', 'environmental-policies-conservation', 'space-exploration-astronomy',
        'scientific-research-ethics', 'inventions-technological-innovation', 'artificial-intelligence-robotics',
        'cybersecurity-data-privacy', 'social-media-online-communities', 'digital-literacy-online-education',
        'e-commerce-digital-payments', 'journalism-freedom-speech', 'film-television-streaming', 'literature-reading-habits',
        'music-performing-arts', 'visual-arts-photography', 'museums-cultural-institutions', 'festivals-public-celebrations',
        'history-archaeology', 'national-identity-patriotism', 'multiculturalism-cultural-integration',
        'international-education-student-exchange', 'lifelong-learning-adult-education',
        'examinations-educational-assessment', 'school-discipline-student-behaviour', 'early-childhood-education',
        'university-life-higher-education', 'work-life-balance-flexible-employment', 'unemployment-job-market-trends',
    ];

    public function up(): void
    {
        if (VocabTopic::query()->where('slug', 'education-learning')->exists()) {
            app(VocabularySeeder::class)->addTopics(self::TOPICS);
        }
    }

    public function down(): void
    {
        // Forward-only.
    }
};
