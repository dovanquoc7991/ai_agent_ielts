<?php

namespace Database\Seeders;

use App\Enums\SpellCategory;
use App\Models\SpellPoolEntry;
use Illuminate\Database\Seeder;

/**
 * Vocabulary Track VT-4 (DRAFT): original pools of the Listening Spelling and Numbers Lab. Idempotent: keyed by
 * (category, value) and never overwrites an existing row, so admin edits (difficulty, enabled) survive a re-run. Safe
 * for production; not part of DatabaseSeeder. Phone formats stay inside ranges reserved for fiction (verify before
 * launch, SPL-50); streets and towns are invented and may coincide with real places by chance.
 *
 * Names: `Name` gets a difficulty from its shape (short and plain = 1, doubles or longer = 2, long = 3); `Name:4` and
 * `Name:5` mark unusual spellings. NAME rows carry the tag `first` or `surname` next to their accents.
 */
class SpellPoolSeeder extends Seeder
{
    public const SOURCE = 'Project original (draft)';

    public const LICENCE = 'Project original';

    private const ALL = ['en-GB', 'en-AU', 'en-US'];

    private const FIRST = 'Adam Beth Carl Dina Evan Faye Gary Hana Ivan Jade Kyle Lena Mark Nora Owen Paula Ravi Sara Tom Uma Vera Will Yara Zane Hannah Matthew Rebecca Jessica Kimberly Annabel Russell Stella Callum Bridget Francesca Nicholas Philippa Theodore Wilhelmina Isabella Mohammed Priyanka Takeshi Mei Chen Aisha Omar Kofi Lucia Mateo Ingrid Dmitri Olga Bao Linh Tran Anh Siobhan:4 Niamh:4 Aoife:4 Caoimhe:5 Eoghan:5 Xiomara:4 Gwyneth:4 Cathal:4 Saoirse:4 Ruairi:5 Alessandra Bartholomew Cassandra Jeremiah Ottoline Penelope Rosalind Sebastian Tabitha Ursula Valentina Wolfgang Yvonne Zachary Ellis Frances';

    private const SURNAME = 'Clark Brown Green Hall King Lewis Moore Nash Page Quinn Reed Shaw Webb Young Adams Baker Cooper Davies Evans Foster Graham Harris Jenkins Knight Mitchell Palmer Roberts Simmons Thompson Walker Williams Anderson Bennett Campbell Donnelly Fitzgerald Hendricks Kowalski Lindqvist Morrison Nakamura Ostrowski Patterson Ramirez Sullivan Tennyson Underwood Vasquez Whitfield Yamamoto Zielinski Abbott Barrett Cavanagh Dunphy Gallagher Hutchinson Jorgensen Kavanagh McAllister:4 MacDonald:4 Featherstonehaugh:5 Cholmondeley:5 Beauchamp:4 Wojciechowski:5 Papadopoulos:4 Szczepanski:5 Nguyen Pham Okafor Mwangi Haddad Rahman Siddiqui Chowdhury Fernandes Delacroix Bergstrom Thorsen Lamberti Moretti Castellano Hargreaves Pemberton';

    private const STREET = 'Ashgrove Road,Birchfield Lane,Cedar Court,Dunmore Avenue,Elmstead Close,Fairholme Drive,Glenmoor Way,Hawthorne Crescent,Ivybridge Street,Juniper Place,Kingsley Terrace,Larkspur Road,Meadowvale Avenue,Nettlefold Lane,Oakridge Drive,Pinecroft Close,Quarryhill Road,Rosewell Street,Sycamore Way,Thistledown Court,Upperton Road,Violet Lane,Willowbrook Avenue,Yarrow Close,Aldermoor Street,Brambleton Road,Copperfield Drive,Daffodil Way,Eastwick Avenue,Foxglove Lane,Greystone Road,Heatherdown Close,Ironbridge Street,Jasmine Court,Kestrel Drive,Lindenhurst Avenue,Marlowe Road,Northgate Street,Orchard Boulevard,Primrose Terrace';

    private const TOWN = 'Brindlemoor,Westerhaven,Oakhampton,Stonebridge Vale,Ravensmoor,Fernley,Coldharbour Green,Marlinford,Thornbury Heath,Ashwick,Dunrobin Bay,Eastmere,Fairhaven Point,Glenhollow,Harrowfield,Ironwood,Kellingbury,Larchmont,Mapleton Falls,Northcombe,Overlea,Pinehurst,Quillstone,Redwater Creek,Silverdale Bay,Tarnbrook,Upwell Cross,Valeport,Wexcombe,Yewdale';

    /** Postcode patterns: `A` letter, `9` digit. Difficulty rises with the number of letters and the length of the outward part. */
    private const POSTCODES = [
        ['A9 9AA', ['en-GB'], 2], ['A99 9AA', ['en-GB'], 2], ['AA9 9AA', ['en-GB'], 3], ['AA99 9AA', ['en-GB'], 3], ['A9A 9AA', ['en-GB'], 4], ['AA9A 9AA', ['en-GB'], 4],
        ['9999', ['en-AU'], 1], ['99999', ['en-US'], 1], ['99999-9999', ['en-US'], 3],
    ];

    /** Phone formats: `#` is a random digit; AU mobile numbers are single reserved numbers. */
    private const PHONES = [
        ['07700 900###', ['en-GB'], 1], ['020 7946 0###', ['en-GB'], 2], ['0161 496 0###', ['en-GB'], 2], ['0113 496 0###', ['en-GB'], 3], ['0131 496 0###', ['en-GB'], 3],
        ['029 2018 0###', ['en-GB'], 4], ['01632 960###', ['en-GB'], 4],
        ['02 5550 ####', ['en-AU'], 1], ['03 5550 ####', ['en-AU'], 2], ['07 5550 ####', ['en-AU'], 3], ['08 5550 ####', ['en-AU'], 3],
        ['0491 570 006', ['en-AU'], 2], ['0491 570 156', ['en-AU'], 2], ['0491 570 157', ['en-AU'], 3], ['0491 570 313', ['en-AU'], 4], ['0491 570 737', ['en-AU'], 5],
        ['212 555 01##', ['en-US'], 1], ['415 555 01##', ['en-US'], 2], ['310 555 01##', ['en-US'], 3], ['617 555 01##', ['en-US'], 4], ['206 555 01##', ['en-US'], 5],
    ];

    /** Hosts for emails and web addresses: only domains reserved for examples (RFC 2606). */
    private const HOSTS = [['example.com', 1], ['example.org', 1], ['example.net', 2], ['mail.example.com', 3], ['www.example.org', 3], ['learn.example.net', 4], ['shop.example.com', 4]];

    public function run(): void
    {
        foreach (self::HOSTS as [$host, $difficulty]) {
            $this->add(SpellCategory::EMAIL_DOMAIN, $host, self::ALL, $difficulty);
        }
        foreach (explode(' ', self::FIRST) as $n) {
            $this->add(SpellCategory::NAME, $n, [...self::ALL, 'first']);
        }
        foreach (explode(' ', self::SURNAME) as $n) {
            $this->add(SpellCategory::NAME, $n, [...self::ALL, 'surname']);
        }
        foreach (explode(',', self::STREET) as $s) {
            $suffix = substr($s, strrpos($s, ' ') + 1);
            $tags = match ($suffix) {
                'Close', 'Crescent' => ['en-GB', 'en-AU'],
                'Boulevard' => ['en-AU', 'en-US'],
                default => self::ALL,
            };
            $this->add(SpellCategory::STREET, $s, $tags);
        }
        foreach (explode(',', self::TOWN) as $t) {
            $this->add(SpellCategory::TOWN, $t, self::ALL);
        }
        foreach (self::POSTCODES as [$value, $tags, $difficulty]) {
            $this->add(SpellCategory::POSTCODE_PATTERN, $value, $tags, $difficulty);
        }
        foreach (self::PHONES as [$value, $tags, $difficulty]) {
            $this->add(SpellCategory::PHONE_FORMAT, $value, $tags, $difficulty);
        }
    }

    private function add(SpellCategory $category, string $raw, array $tags, ?int $difficulty = null): void
    {
        [$value, $explicit] = str_contains($raw, ':') ? explode(':', $raw) : [$raw, null];
        $letters = strlen(preg_replace('/[^A-Za-z]/', '', $value));
        $difficulty ??= $explicit !== null ? (int) $explicit : match (true) {
            $letters <= 6 && ! preg_match('/(.)\1/i', $value) => 1,
            $letters <= 9 || preg_match('/(.)\1/i', $value) => 2,
            default => 3,
        };

        SpellPoolEntry::query()->firstOrCreate(['category' => $category->value, 'value' => $value], [
            'locale_tags' => $tags, 'difficulty' => $difficulty, 'enabled' => true, 'source' => self::SOURCE, 'licence' => self::LICENCE,
        ]);
    }
}
