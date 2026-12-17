<?php

namespace App\Enums;

/** Band group of a system deck on the IELTS vocabulary roadmap: 3.0-4.5, 5.0-6.0 and 6.5-8.0. Not the CEFR `level`. */
enum IeltsVocabLevel: string
{
    case BASIC = 'BASIC';
    case FUNDAMENTAL = 'FUNDAMENTAL';
    case ADVANCED = 'ADVANCED';

    /** Band range, also stored on the words of the level. @return array{0: float, 1: float} */
    public function band(): array
    {
        return match ($this) {
            self::BASIC => [3.0, 4.5],
            self::FUNDAMENTAL => [5.0, 6.0],
            self::ADVANCED => [6.5, 8.0],
        };
    }

    /** Name used in the vocabulary JSON: Basic, Fundamental, Advanced. */
    public function label(): string
    {
        return ucfirst(strtolower($this->value));
    }

    public static function fromLabel(string $label): self
    {
        return self::from(strtoupper($label));
    }

    /** @return list<string> */
    public static function labels(): array
    {
        return array_map(fn (self $l) => $l->label(), self::cases());
    }
}
