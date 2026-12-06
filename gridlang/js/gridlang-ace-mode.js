/**
 * GridLang mode for Ace Editor
 * Provides syntax highlighting for GridLang language
 */

ace.define('ace/mode/gridlang_highlight_rules', function (require, exports, module) {
    const oop = require('ace/lib/oop');
    const TextHighlightRules = require('ace/mode/text_highlight_rules').TextHighlightRules;

    const GridLangHighlightRules = function () {
        this.$rules = {
            start: [
                {
                    token: 'comment',
                    regex: /#.*$/
                },
                {
                    token: 'string',
                    regex: '"(?:\\\\.|[^"\\\\])*"'
                },
                {
                    token: 'string',
                    regex: "'(?:\\\\.|[^'\\\\])*'"
                },
                {
                    token: 'keyword',
                    regex: '\\b(if|elif|elsif|else|for|while|func|return|break|continue|true|false|null|undefined|in|and|or|not)\\b'
                },
                {
                    token: 'support.function',
                    regex: '\\b(Counter|Stack|Queue|Deque|PriorityQueue|Set|Point|Map|sort|print|debug|set_debug|assert|range|abs|sqrt|pow|floor|ceil|round|sin|cos|tan|min|max|sum|any|all|zip|divmod|to_base|ints|words|reach|search|clamp|lerp|sign|random|len|add|remove|insert|removeAt|clear|count|merge|diff|intersect|union|keys|values|append|str|int|bigint|float|bool|substr|substring|slice|split|join|upper|lower|trim|replace|starts_with|ends_with|startsWith|endsWith|contains|index_of|indexOf|char_at|char_code|from_char_code|repeat|reverse|init_2d|set_cell|clear_canvas|set_pixel|draw_line|draw_circle|draw_rect|rgb|hsl|init_3d|set_voxel|remove_voxel|get_voxel|clear_3d|begin_3d_batch|end_3d_batch|input_string|input_lines|input_grid|time|clock|benchmark|animate|stop_animation|record_animation|save_animation_gif|stop_recording|clear_recording|get_animation_frames|rotate_3d)\\b'
                },
                {
                    token: 'constant.numeric',
                    regex: '\\b\\d+(?:L|\\.\\d+)?\\b'
                },
                {
                    token: 'constant.language',
                    regex: '\\b(true|false|null)\\b'
                },
                {
                    token: 'operator',
                    regex: '[{}()\[\],.;=<>+\\-*/%&|!?]'
                },
                {
                    token: 'text',
                    regex: '\\s+'
                },
                {
                    token: 'variable',
                    regex: '[a-zA-Z_]\\w*'
                }
            ]
        };
    };

    oop.inherits(GridLangHighlightRules, TextHighlightRules);

    exports.GridLangHighlightRules = GridLangHighlightRules;
});

ace.define('ace/mode/gridlang', function (require, exports, module) {
    const oop = require('ace/lib/oop');
    const TextMode = require('ace/mode/text').Mode;
    const GridLangHighlightRules = require('ace/mode/gridlang_highlight_rules').GridLangHighlightRules;

    const Mode = function () {
        this.HighlightRules = GridLangHighlightRules;
        this.lineCommentStart = "#";
    };

    oop.inherits(Mode, TextMode);

    (function () {
        this.createWorker = function (session) {
            return null;
        };
    }).call(Mode.prototype);

    exports.Mode = Mode;
});
