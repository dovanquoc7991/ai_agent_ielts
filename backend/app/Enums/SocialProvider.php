<?php

namespace App\Enums;

/** OAuth sign-in providers (ADR-012). Values are the lowercase names stored in social_accounts.provider. */
enum SocialProvider: string
{
    case GOOGLE = 'google';
    case FACEBOOK = 'facebook';

    /** Enabled only when both the client id and the client secret are configured. */
    public function isConfigured(): bool
    {
        $config = config('services.'.$this->value);

        return is_array($config) && filled($config['client_id'] ?? null) && filled($config['client_secret'] ?? null);
    }

    /** @return list<string> configured provider names, in declaration order */
    public static function configured(): array
    {
        return array_values(array_map(
            fn (self $p) => $p->value,
            array_filter(self::cases(), fn (self $p) => $p->isConfigured()),
        ));
    }

    /** Route constraint for `{provider}`; anything else is a 404. */
    public static function routePattern(): string
    {
        return implode('|', array_map(fn (self $p) => $p->value, self::cases()));
    }
}
