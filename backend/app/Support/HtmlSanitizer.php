<?php

namespace App\Support;

/**
 * DOM allow-list HTML sanitizer shared by Reading passage bodies, completion templates and explanations.
 *
 * The input is PARSED into a DOM and the output is REBUILT from it: allow-listed element names, text always escaped.
 * Attributes are never copied through. A caller names, per tag (or '*' for every allowed tag), the attributes that
 * may be kept, and each one is re-validated against a strict rule and re-written from the parsed value:
 *  - colspan, rowspan, span: whole number 1..99
 *  - width: whole number 1..9999 (no units)
 *  - style: only the properties listed in STYLE_RULES, each with a strict value pattern (see styleValue()).
 * Comments, unknown tags, event handlers, links, images and every other attribute are dropped.
 */
class HtmlSanitizer
{
    /** Elements dropped together with their content (everything else not allowed is unwrapped to its text). */
    private const DROPPED = ['script', 'style', 'iframe', 'object', 'embed', 'noscript', 'template', 'svg', 'math', 'textarea', 'title', 'head', 'frameset', 'applet', 'noembed', 'noframes', 'xmp', 'plaintext'];

    private const VOID = ['br', 'hr', 'col'];

    /** Rich formatting kept for Reading passages, completion templates and explanations (imported Word content). */
    public const RICH_TAGS = [
        'p', 'br', 'hr', 'span', 'strong', 'em', 'b', 'i', 'u', 's', 'strike', 'sup', 'sub', 'mark',
        'ul', 'ol', 'li', 'dl', 'dt', 'dd', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote',
        'table', 'caption', 'colgroup', 'col', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td',
    ];

    public const RICH_ATTRIBUTES = [
        '*' => ['style'],
        'th' => ['colspan', 'rowspan', 'width'],
        'td' => ['colspan', 'rowspan', 'width'],
        'col' => ['span', 'width'],
        'colgroup' => ['span'],
    ];

    /** @var array<string, string> property => full-match regex of the (lower-cased) value, see styleValue() for lengths */
    private const STYLE_RULES = [
        'text-align' => '/^(left|right|center|justify)$/',
        'font-weight' => '/^(normal|bold|bolder|lighter|[1-9]00)$/',
        'font-style' => '/^(normal|italic|oblique)$/',
        'text-decoration' => '/^(none|(underline|line-through)( (underline|line-through))?)$/',
        'color' => self::COLOR,
        'background-color' => self::COLOR,
    ];

    private const COLOR = '/^(#([0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})|rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*(,\s*(0|1|0?\.\d{1,3}|1\.0))?\s*\))$/';

    /** Lengths: property => [allow negative]; px/pt up to 600, em/rem up to 40. */
    private const LENGTH_PROPS = ['text-indent' => true, 'margin-left' => false, 'padding-left' => false];

    /**
     * @param  list<string>  $tags  allowed element names (lower case)
     * @param  array<string, list<string>>  $attributes  tag (or '*') => attribute names that may be kept (validated)
     * @return string|null null when nothing is left
     */
    public static function clean(mixed $html, array $tags, array $attributes = []): ?string
    {
        if (! is_string($html) || trim($html) === '') {
            return null;
        }
        $previous = libxml_use_internal_errors(true);
        try {
            $doc = new \DOMDocument;
            // NONET: never touch the network; the HTML parser does not expand external entities.
            $loaded = $doc->loadHTML(
                '<!DOCTYPE html><html><head><meta charset="utf-8"></head><body>'.$html.'</body></html>',
                LIBXML_NONET | LIBXML_NOERROR | LIBXML_NOWARNING,
            );
            $root = $loaded ? $doc->getElementsByTagName('body')->item(0) : null;
            $clean = $root === null ? '' : self::render($root, $tags, $attributes);
        } finally {
            libxml_clear_errors();
            libxml_use_internal_errors($previous);
        }

        $clean = trim($clean);

        return $clean === '' ? null : $clean;
    }

    /** Rich formatting allow-list (RICH_TAGS / RICH_ATTRIBUTES). */
    public static function rich(mixed $html): ?string
    {
        return self::clean($html, self::RICH_TAGS, self::RICH_ATTRIBUTES);
    }

    private static function render(\DOMNode $parent, array $tags, array $attributes): string
    {
        $out = '';
        foreach ($parent->childNodes as $node) {
            if ($node instanceof \DOMText) { // DOMCdataSection extends DOMText: its text is escaped like any other
                $out .= htmlspecialchars($node->data, ENT_NOQUOTES | ENT_SUBSTITUTE, 'UTF-8');
            } elseif ($node instanceof \DOMElement) {
                $name = strtolower($node->localName);
                if (in_array($name, self::DROPPED, true)) {
                    continue;
                }
                if (! in_array($name, $tags, true)) {
                    $out .= self::render($node, $tags, $attributes);

                    continue;
                }
                $attrs = '';
                foreach (array_unique([...($attributes['*'] ?? []), ...($attributes[$name] ?? [])]) as $attr) {
                    $value = self::attribute($attr, trim($node->getAttribute($attr)));
                    if ($value !== null) {
                        $attrs .= " $attr=\"".htmlspecialchars($value, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8').'"';
                    }
                }
                $out .= in_array($name, self::VOID, true)
                    ? "<$name$attrs>"
                    : "<$name$attrs>".self::render($node, $tags, $attributes)."</$name>";
            }
            // comments, processing instructions and everything else are dropped
        }

        return $out;
    }

    private static function attribute(string $name, string $value): ?string
    {
        return match ($name) {
            'colspan', 'rowspan', 'span' => preg_match('/^[1-9][0-9]?$/', $value) ? $value : null,
            'width' => preg_match('/^[1-9][0-9]{0,3}$/', $value) ? $value : null,
            'style' => self::style($value),
            default => null,
        };
    }

    /** Keeps only allow-listed declarations with strictly valid values; returns null when none is left. */
    private static function style(string $style): ?string
    {
        if ($style === '' || strlen($style) > 1000) {
            return null;
        }
        $kept = [];
        foreach (explode(';', $style) as $declaration) {
            $pair = explode(':', $declaration, 2);
            if (count($pair) !== 2) {
                continue;
            }
            $prop = strtolower(trim($pair[0]));
            $value = strtolower(trim((string) preg_replace('/\s+/', ' ', $pair[1])));
            // No escapes, comments, important flags, urls, functions other than rgb()/rgba(), quotes or markup, ever.
            if ($value === '' || preg_match('/[\\\\"\'<>{}@\/!]|url|expression|import|script|var\(|attr\(|calc\(/', $value)) {
                continue;
            }
            $ok = isset(self::STYLE_RULES[$prop])
                ? preg_match(self::STYLE_RULES[$prop], $value) === 1
                : (isset(self::LENGTH_PROPS[$prop]) && self::length($value, self::LENGTH_PROPS[$prop]));
            if ($ok) {
                $kept[$prop] = $value; // last declaration wins, like CSS
            }
        }
        if ($kept === []) {
            return null;
        }

        return implode('; ', array_map(fn ($p, $v) => "$p: $v", array_keys($kept), $kept)).';';
    }

    private static function length(string $value, bool $allowNegative): bool
    {
        if ($value === '0') {
            return true;
        }
        if (! preg_match('/^(-?)(\d{1,3}(?:\.\d{1,2})?)(px|pt|em|rem)$/', $value, $m)) {
            return false;
        }
        if ($m[1] === '-' && ! $allowNegative) {
            return false;
        }

        return (float) $m[2] <= (in_array($m[3], ['em', 'rem'], true) ? 40 : 600);
    }
}
