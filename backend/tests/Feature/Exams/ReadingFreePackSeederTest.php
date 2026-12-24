<?php

namespace Tests\Feature\Exams;

use App\Enums\BundleStatus;
use App\Models\ExamBundle;
use App\Models\ExamSet;
use App\Models\Passage;
use App\Models\User;
use Database\Seeders\ReadingFreePackSeeder;
use Illuminate\Support\Facades\Storage;
use Tests\Feature\Auth\AuthTestCase;

/** The free Reading pack seeder, run against three small fixtures (the real content is checked by ReadingFreePackContentTest). */
class ReadingFreePackSeederTest extends AuthTestCase
{
    private function runSeeder(): void
    {
        $seeder = app(ReadingFreePackSeeder::class);
        $seeder->dataDir = __DIR__.'/../../Fixtures/reading_free';
        app()->call([$seeder, 'run']);
    }

    public function test_it_publishes_every_file_and_builds_one_free_bundle_idempotently(): void
    {
        Storage::fake('local');
        User::factory()->admin()->create();

        $this->runSeeder();
        $this->runSeeder(); // nothing is created twice

        $this->assertSame(3, ExamSet::count());
        $this->assertSame(3, Passage::count());
        foreach (ExamSet::all() as $set) {
            $this->assertSame('PUBLISHED', $set->status->value);
            $this->assertSame('PART_TEST', $set->kind->value);
            $this->assertSame('READING', $set->skill->value);
            $this->assertSame(1, $set->versions()->count());
        }
        $this->assertNotNull(ExamSet::where('slug', 'reading-free-part3-03')->first());
        $this->assertSame('Reading Practice – Part 3 – 03', ExamSet::where('slug', 'reading-free-part3-03')->value('title'));

        $bundle = ExamBundle::where('slug', 'free-reading-pack')->sole();
        $this->assertSame(1, ExamBundle::count());
        $this->assertSame(BundleStatus::PUBLISHED, $bundle->status);
        $this->assertSame(0, $bundle->price_amount);
        $this->assertTrue($bundle->isTrial());
        $this->assertSame('USD', $bundle->currency);
        $this->assertSame(30, $bundle->validity_days);
        $this->assertEqualsCanonicalizing(ExamSet::pluck('id')->all(), $bundle->currentItems()->pluck('exam_set_id')->all());
        $this->assertSame(3, $bundle->items()->count());
    }

    public function test_it_does_nothing_without_an_admin(): void
    {
        $this->runSeeder();

        $this->assertSame(0, ExamSet::count());
        $this->assertSame(0, ExamBundle::count());
    }
}
