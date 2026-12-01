// Static completion + hover for GridLang. No LSP, no deps.
const vscode = require('vscode');

// [name, params, doc]
const FUNCS = [
  ['print', '...values', 'Print values'], ['debug', '...values', 'Print when debug is on'],
  ['set_debug', 'on', 'Enable/disable debug()'], ['assert', 'cond, message', 'Throw if cond is falsy'],
  ['len', 'x', 'Length of string/array/collection'], ['range', 'start, end, step', 'Array of numbers'],
  ['str', 'x', 'To string'], ['int', 'x', 'To integer'], ['float', 'x', 'To float'], ['bool', 'x', 'To bool'], ['bigint', 'x', 'To BigInt'],
  ['abs', 'x', ''], ['sign', 'x', ''], ['floor', 'x', ''], ['ceil', 'x', ''], ['round', 'x', ''], ['sqrt', 'x', ''], ['isqrt', 'n', 'Integer square root'],
  ['sin', 'x', ''], ['cos', 'x', ''], ['tan', 'x', ''], ['pow', 'base, exp', ''], ['min', '...values', ''], ['max', '...values', ''],
  ['clamp', 'x, lo, hi', ''], ['lerp', 'a, b, t', ''], ['gcd', 'a, b', ''], ['lcm', 'a, b', ''], ['factorial', 'n', ''], ['choose', 'n, k', 'Binomial coefficient'],
  ['primes', 'n', 'Primes up to n'], ['random', '', 'Random float in [0,1)'],
  ['append', 'arr, value', ''], ['remove', 'arr, value', ''], ['reverse', 'arr', ''], ['sort', 'arr', ''], ['slice', 'x, start, end', ''],
  ['join', 'arr, sep', ''], ['split', 'str, sep', ''], ['keys', 'map', ''], ['values', 'map', ''], ['add', 'set, value', ''],
  ['contains', 'x, value', ''], ['index_of', 'x, value', ''], ['starts_with', 'str, prefix', ''], ['ends_with', 'str, suffix', ''],
  ['replace', 'str, from, to', ''], ['repeat', 'str, n', ''], ['substr', 'str, start, len', ''], ['char_at', 'str, i', ''], ['char_code', 'str, i', ''], ['from_char_code', 'code', ''],
  ['input', 'prompt', 'Read input'], ['input_string', 'name', 'Whole input as string'], ['input_lines', 'name, sep', 'Input as array of lines'], ['input_grid', 'name, sep', 'Input as Grid'],
  ['read_file', 'path', ''], ['write_file', 'path, text', ''], ['file_exists', 'path', ''],
  ['time', '', 'Epoch time'], ['clock', '', 'Seconds since start'], ['benchmark', 'fn, runs', 'Time a function'],
  ['rgb', 'r, g, b', 'Colour string'], ['hsl', 'h, s, l', 'Colour string'],
  ['init_2d', 'cols, rows, cellSize', 'Start 2D grid canvas'], ['set_cell', 'row, col, color', ''], ['set_pixel', 'x, y, color', ''],
  ['draw_line', 'x1, y1, x2, y2, color, width', ''], ['draw_rect', 'x, y, w, h, color, fill', ''], ['draw_circle', 'x, y, r, color, fill', ''], ['clear_canvas', '', ''],
  ['init_3d', 'voxelSize, spacing', 'Start 3D voxel scene'], ['set_voxel', 'x, y, z, color', ''], ['get_voxel', 'x, y, z', ''], ['remove_voxel', 'x, y, z', ''],
  ['clear_3d', '', ''], ['begin_3d_batch', '', ''], ['end_3d_batch', '', ''],
  ['animate', 'fn, fps, {clear3d, batch3d}', 'Run fn(t) each frame; return false to stop'], ['stop_animation', '', ''],
  ['record_animation', '', ''], ['stop_recording', '', ''], ['clear_recording', '', ''], ['get_animation_frames', '', ''], ['save_animation_gif', 'path', ''],
];

// [name, params, doc, receivers]  s=string a=array S=set/counter/stack/queue g=grid p=point
const METHODS = [
  ['upper', '', '', 's'], ['lower', '', '', 's'], ['trim', '', '', 's'], ['replace', 'from, to', '', 's'], ['split', 'sep', '', 's'],
  ['startsWith', 'prefix', '', 's'], ['endsWith', 'suffix', '', 's'], ['substring', 'start, end', '', 's'],
  ['contains', 'value', '', 'sa'], ['indexOf', 'value', '', 'sa'], ['slice', 'start, end', '', 'sa'], ['length', '', '', 'sa'],
  ['push', 'value', '', 'aS'], ['pop', '', '', 'aS'], ['insert', 'index, value', '', 'a'], ['remove', 'value', '', 'aS'], ['removeAt', 'index', '', 'a'],
  ['clear', '', '', 'aS'], ['concat', 'other', '', 'a'], ['reverse', '', '', 'a'], ['sort', 'cmp', '', 'a'], ['join', 'sep', '', 'a'],
  ['merge', 'other', '', 'a'], ['diff', 'other', '', 'aS'], ['intersect', 'other', '', 'aS'], ['union', 'other', '', 'aS'], ['count', 'value', '', 'a'],
  ['map', 'fn', '', 'a'], ['filter', 'fn', '', 'a'], ['reduce', 'fn, init', '', 'a'], ['forEach', 'fn', '', 'a'], ['find', 'fn', '', 'a'], ['some', 'fn', '', 'a'], ['every', 'fn', '', 'a'],
  ['add', 'value', '', 'S'], ['has', 'value', '', 'S'], ['size', '', '', 'S'], ['isEmpty', '', '', 'S'], ['values', '', '', 'S'],
  ['get', 'x, y', '', 'gS'], ['set', 'x, y, value', '', 'g'], ['mostCommon', 'n', '', 'S'], ['leastCommon', 'n', '', 'S'], ['entries', '', '', 'S'],
  ['peek', '', '', 'S'], ['pushFront', 'value', '', 'S'], ['pushBack', 'value', '', 'S'], ['popFront', '', '', 'S'], ['popBack', '', '', 'S'],
  ['peekFront', '', '', 'S'], ['peekBack', '', '', 'S'],
  ['manhattan', 'other', '', 'p'], ['distance', 'other', '', 'p'], ['inRect', 'x, y, w, h', '', 'p'], ['neighbors4', '', '', 'p'], ['neighbors8', '', '', 'p'],
];

const KEYWORDS = ['if', 'elsif', 'elif', 'else', 'for', 'while', 'func', 'return', 'break', 'continue', 'in', 'and', 'or', 'not', 'true', 'false', 'null', 'undefined'];

const sig = (n, p) => `${n}(${p})`;
const md = (s, d) => new vscode.MarkdownString().appendCodeblock(s, 'gridlang').appendText(d || '');

function activate(ctx) {
  const sel = { language: 'gridlang' };
  const fnItems = FUNCS.map(([n, p, d]) => {
    const i = new vscode.CompletionItem(n, vscode.CompletionItemKind.Function);
    i.detail = sig(n, p);
    i.documentation = d;
    i.insertText = new vscode.SnippetString(p ? `${n}(\${1:${p.split(',')[0].trim()}})` : `${n}()`);
    return i;
  });
  const kwItems = KEYWORDS.map(k => new vscode.CompletionItem(k, vscode.CompletionItemKind.Keyword));
  const methodItems = METHODS.map(([n, p, d]) => {
    const i = new vscode.CompletionItem(n, vscode.CompletionItemKind.Method);
    i.detail = sig(n, p);
    i.documentation = d;
    i.insertText = new vscode.SnippetString(p ? `${n}(\${1:${p.split(',')[0].trim()}})` : `${n}()`);
    return i;
  });

  ctx.subscriptions.push(
    vscode.languages.registerCompletionItemProvider(sel, {
      provideCompletionItems(doc, pos) {
        const before = doc.lineAt(pos).text.slice(0, pos.character);
        if (/#/.test(before.replace(/(["'])(?:\\.|(?!\1).)*\1/g, ''))) return []; // in comment
        return /\.\w*$/.test(before) ? methodItems : fnItems.concat(kwItems);
      },
    }, '.'),
    vscode.languages.registerHoverProvider(sel, {
      provideHover(doc, pos) {
        const r = doc.getWordRangeAtPosition(pos);
        if (!r) return;
        const w = doc.getText(r);
        const after = doc.lineAt(pos).text.slice(r.end.character);
        const before = doc.lineAt(pos).text.slice(0, r.start.character);
        if (/^\s*\(/.test(after) || !/\.$/.test(before)) {
          const f = !/\.$/.test(before) && FUNCS.find(f => f[0] === w);
          if (f) return new vscode.Hover(md(sig(f[0], f[1]), f[2]));
        }
        const m = /\.$/.test(before) && METHODS.find(m => m[0] === w);
        if (m) return new vscode.Hover(md(sig(m[0], m[1]), m[2]));
      },
    }),
  );
}

module.exports = { activate };
