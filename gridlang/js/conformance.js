#!/usr/bin/env node
// Shared conformance runner. Replays ../tests/conformance/N.grid against the JS
// VM and compares with N.out (the same cases the Go port replays).
// Optional files per case: N.in (input), N.<name>.txt (named inputs).
// Usage: node conformance.js [filter]

const fs = require('fs');
const path = require('path');
const { Lexer } = require('./lexer.js');
const { Parser } = require('./parser.js');
const { Compiler } = require('./bytecode.js');
const { VM } = require('./vm.js');

const dir = path.join(__dirname, '..', 'tests', 'conformance');

function runCase(base) {
    const code = fs.readFileSync(base + '.grid', 'utf8');
    const read = f => fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : '';
    const named = {};
    const prefix = path.basename(base) + '.';
    for (const f of fs.readdirSync(dir)) {
        if (f.startsWith(prefix) && f.endsWith('.txt')) {
            named[f.slice(prefix.length, -4)] = read(path.join(dir, f));
        }
    }
    const lines = [];
    let errored = false;
    try {
        const ast = new Parser(new Lexer(code).tokenize()).parse();
        const con = { innerHTML: '', scrollTop: 0, scrollHeight: 0 };
        const vm = new VM(null, null, con, null, read(base + '.in'), null, named);
        vm.globals.set('print', (...a) => { lines.push(a.map(x => vm.toString(x)).join(' ')); });
        vm.run(new Compiler().compile(ast));
    } catch (e) {
        errored = true;
    }
    let got = lines.join('\n').replace(/\s+$/, '');
    if (errored) got += (got ? '\n' : '') + 'ERROR';
    return got;
}

// Returns { pass, fail, failures: [{name, want, got}] }.
function runAll(filter) {
    const bases = fs.readdirSync(dir).filter(f => f.endsWith('.grid')).map(f => path.join(dir, f.slice(0, -5)))
        .filter(b => !filter || path.basename(b) === filter)
        .sort((a, b) => parseInt(path.basename(a)) - parseInt(path.basename(b)));
    const res = { pass: 0, fail: 0, failures: [] };
    for (const b of bases) {
        const want = fs.readFileSync(b + '.out', 'utf8').replace(/\s+$/, '');
        const got = runCase(b);
        if (got === want) res.pass++;
        else { res.fail++; res.failures.push({ name: path.basename(b), want, got }); }
    }
    return res;
}

module.exports = { runAll };

if (require.main === module) {
    const r = runAll(process.argv[2]);
    for (const f of r.failures) console.log(`FAIL ${f.name}\n--- want\n${f.want}\n--- got\n${f.got}`);
    console.log(`Conformance: ${r.pass} passed, ${r.fail} failed`);
    process.exit(r.fail ? 1 : 0);
}
