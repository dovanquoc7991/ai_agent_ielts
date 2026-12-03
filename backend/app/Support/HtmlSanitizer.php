<?php

namespace App\Support;

/**
 * DOM allow-list HTML sanitizer shared by Reading passage bodies and completion templates.
 *
 * The input is PARSED into a DOM and the output is REBUILT from it: allow-listed element names, text always escaped.
 * By default no element keeps any attribute; a caller may name a few NUMERIC attributes per tag (for example
 * colspan/rowspan on td/th), which are kept only when their value is a plain whole number. Nothing else of the
 * original markup (attribute values, comments, unknown tags) is ever copied through, so no script, handler, style or
 * link can be stored.
 */
class HtmlSanitizer
{
    /** Elements dropped together with their content (everything else not allowed is unwrapped to its text). */
    private const DROPPED = ['script', 'style', 'iframe', 'object', 'embed', 'noscript', 'template', 'svg', 'math', 'textarea', 'title', 'head', 'frameset', 'applet', 'noembed', 'noframes', 'xmp', 'plaintext'];

    /**
     * @param  list<string>  $tags  allowed element names (lower case)
     * @param  array<string, list<string>>  $numericAttributes  tag => attribute names that may carry a whole number 1..99
     * @return string|null null when nothing is left
     */
    public static function clean(mixed $html, array $tags, array $numericAttributes = []): ?string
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
            $clean = $root === null ? '' : self::render($root, $tags, $numericAttributes);
        } finally {
            libxml_clear_errors();
            libxml_use_internal_errors($previous);
        }

        $clean = trim($clean);

        return $clean === '' ? null : $clean;
    }

    private static function render(\DOMNode $parent, array $tags, array $numericAttributes): string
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
                    $out .= self::render($node, $tags, $numericAttributes);
                } elseif ($name === 'br') {
                    $out .= '<br>';
                } else {
                    $attrs = '';
                    foreach ($numericAttributes[$name] ?? [] as $attr) {
                        $value = trim($node->getAttribute($attr));
                        if (preg_match('/^[1-9][0-9]?$/', $value)) {
                            $attrs .= " $attr=\"$value\"";
                        }
                    }
                    $out .= "<$name$attrs>".self::render($node, $tags, $numericAttributes)."</$name>";
                }
            }
            // comments, processing instructions and everything else are dropped
        }

        return $out;
    }
}
