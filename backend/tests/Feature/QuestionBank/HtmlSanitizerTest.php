<?php

namespace Tests\Feature\QuestionBank;

use App\Enums\QuestionType;
use App\Models\Passage;
use App\Models\QuestionGroup;
use App\Support\HtmlSanitizer;
use PHPUnit\Framework\Attributes\DataProvider;

/** Rich (Word-like) formatting survives; every XSS vector is neutralised. */
class HtmlSanitizerTest extends QuestionBankTestCase
{
    /** @return array<string, array{string}> */
    public static function xssPayloads(): array
    {
        return [
            'script' => ['<p>a</p><script>alert(1)</script>'],
            'onerror img' => ['<img src=x onerror=alert(1)><p onclick="alert(1)">a</p>'],
            'style url' => ['<p style="background-image:url(javascript:alert(1));text-align:center">a</p>'],
            'style expression' => ['<p style="width:expression(alert(1));font-weight:bold">a</p>'],
            'style import' => ['<p style="@import \'x.css\'; color:#fff">a</p>'],
            'style var and escapes' => ['<p style="color:var(--x);margin-left:\\31 0px;text-align:\\63enter">a</p>'],
            'style entity encoded url' => ['<p style="background:&#117;rl(javascript:alert(1));color:red">a</p>'],
            'style comment trick' => ['<p style="color:r/**/ed;text-align:center/**/">a</p>'],
            'javascript link' => ['<a href="javascript:alert(1)">x</a><a href="&#106;avascript:alert(1)">y</a>'],
            'data uri' => ['<a href="data:text/html;base64,PHNjcmlwdD4=">x</a><object data="data:text/html,x"></object>'],
            'nested svg' => ['<svg><g><script>alert(1)</script><foreignObject><p onload=x>a</p></foreignObject></g></svg><p>ok</p>'],
            'malformed tags' => ['<scr<script>ipt>alert(1)</scr</script>ipt><p/onclick=alert(1)>a<b <i>c'],
            'iframe and style tag' => ['<iframe src="//evil"></iframe><style>p{background:url(x)}</style><p>a</p>'],
            'quote breakout in style' => ['<p style="text-align:center&quot; onmouseover=&quot;alert(1)">a</p>'],
        ];
    }

    #[DataProvider('xssPayloads')]
    public function test_xss_payloads_are_neutralised(string $input): void
    {
        $out = (string) HtmlSanitizer::rich($input);

        foreach (['<script', '<img', '<svg', '<iframe', '<style', '<object', '<a ', 'javascript', 'onerror', 'onclick', 'onload', 'onmouse', 'expression', 'url(', '@import', 'var(', 'data:', '/*', '\\'] as $needle) {
            $this->assertStringNotContainsStringIgnoringCase($needle, $out, "$needle survived in: $out");
        }
        preg_match_all('/<\/?([a-z][a-z0-9]*)([^>]*)>/i', $out, $tags, PREG_SET_ORDER);
        foreach ($tags as [, $name, $rest]) {
            $this->assertContains(strtolower($name), HtmlSanitizer::RICH_TAGS);
            // The only attribute that may ever appear is a fully validated style.
            $this->assertMatchesRegularExpression('/^( style="[a-z\-]+: [#a-z0-9.,() \-]+;( [a-z\-]+: [#a-z0-9.,() \-]+;)*")?$/', $rest, "attribute left in: $out");
        }
        $this->assertSame($out, HtmlSanitizer::rich($out), 'sanitising is a fixed point');
    }

    public function test_allowed_style_parts_survive_while_hostile_parts_are_dropped(): void
    {
        $this->assertSame('<p style="text-align: center;">a</p>', HtmlSanitizer::rich('<p style="background-image:url(javascript:alert(1));text-align:center">a</p>'));
        $this->assertSame('<p style="font-weight: bold;">a</p>', HtmlSanitizer::rich('<p style="width:expression(alert(1));font-weight:bold">a</p>'));
        $this->assertSame('<p style="color: #fff;">a</p>', HtmlSanitizer::rich('<p style="@import \'x.css\'; color:#fff">a</p>'));
        $this->assertSame('<p>a</p>', HtmlSanitizer::rich('<p style="color:var(--x);margin-left:-5px;text-indent:9999px;text-align:start">a</p>'));
    }

    public function test_word_like_formatting_round_trips_unchanged(): void
    {
        $html = '<h1 style="text-align: center;">Title</h1><h2>Sub</h2><h5>x</h5><h6>y</h6>'
            .'<p style="text-align: justify; text-indent: 36pt; margin-left: 1.5em; padding-left: 10px;">'
            .'<strong>b</strong><em>i</em><u>u</u><s>s</s><strike>k</strike><sup>2</sup><sub>2</sub><mark>m</mark>'
            .'<span style="font-weight: bold; font-style: italic; text-decoration: underline line-through; color: #ff0000; background-color: rgb(255, 255, 0);">t</span><br>z</p>'
            .'<hr><blockquote>q</blockquote><ol><li>1</li></ol><ul><li>2</li></ul>'
            .'<table><caption>c</caption><colgroup><col width="120"><col span="2"></colgroup><thead><tr><th colspan="2">h</th></tr></thead>'
            .'<tbody><tr><td rowspan="2" width="80">a</td><td>[[1]]</td></tr><tr><td>[[2]]</td></tr></tbody><tfoot><tr><td>f</td></tr></tfoot></table>';

        $this->assertSame($html, HtmlSanitizer::rich($html));
    }

    public function test_passage_body_and_explanation_keep_formatting_through_the_api(): void
    {
        $html = '<p style="text-align: center; text-indent: 12pt;"><strong>Bold</strong> <span style="font-style: italic;">it</span></p><h1>Head</h1><table><tbody><tr><td colspan="2">x</td></tr></tbody></table>';
        $res = $this->postJson(self::BASE.'/passages', [
            'skill' => 'READING', 'module' => 'BOTH', 'title' => 'T', 'status' => 'DRAFT',
            'body' => $html.'<script>x</script>', 'explanation_html' => '<p style="margin-left: 2em;">E</p><img src=x onerror=1>',
        ])->assertCreated();

        $this->assertSame($html, $res->json('data.body'));
        $this->assertSame('<p style="margin-left: 2em;">E</p>', $res->json('data.explanation_html'));
        $passage = Passage::where('public_id', $res->json('data.id'))->firstOrFail();
        $this->assertSame($html, $passage->body);
    }

    public function test_fill_blank_template_keeps_formatting_and_gap_markers_are_still_validated(): void
    {
        $html = '<p style="text-align: justify;">The <strong>[[1]]</strong> and <span style="color: #333;">[[2]]</span></p>'
            .'<table><colgroup><col width="50"></colgroup><tbody><tr><td style="text-align: right;" colspan="2">[[1b]]</td></tr></tbody></table>';
        $body = $this->groupBody(QuestionType::SUMMARY_COMPLETION);
        $body['payload']['template'] = $html.'<script>x</script>';

        $res = $this->postJson(self::BASE.'/question-groups', $body)->assertCreated();
        $this->assertSame($html, $res->json('data.payload.template'));
        $this->assertSame($html, QuestionGroup::where('public_id', $res->json('data.id'))->firstOrFail()->payload['template']);

        $body['payload']['template'] = '<p style="text-align: center;">Only <b>[[1]]</b> and [[2]]</p>';
        $this->postJson(self::BASE.'/question-groups', $body)->assertCreated();
        $body['payload']['template'] = '<p style="text-align: center;"><b>[[1]]</b> and [[1]] [[2]]</p>';
        $this->postJson(self::BASE.'/question-groups', $body)->assertUnprocessable();
    }
}
