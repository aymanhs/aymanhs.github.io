#!/usr/bin/env node
// Shared conformance runner. Replays ../tests/conformance/N.grid against the JS
// interpreter and compares with N.out (the same cases the Go port replays).
// Optional files per case: N.in (input), N.<name>.txt (named inputs).
// Runs both JS engines (tree-walking interpreter and bytecode VM).
// Usage: node conformance.js [-v] [--engine=interpreter|vm] [filter]

const fs = require('fs');
const path = require('path');
const { Lexer } = require('./lexer.js');
const { Parser } = require('./parser.js');
const { Interpreter } = require('./gridlang.js');
const { Compiler } = require('./bytecode.js');
const { VM } = require('./vm.js');

const dir = path.join(__dirname, '..', 'tests', 'conformance');

function runCase(base, engine) {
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
        if (engine === 'vm') {
            const vm = new VM(null, null, con, null, read(base + '.in'), null, named);
            vm.globals.set('print', (...a) => { lines.push(a.map(x => vm.toString(x)).join(' ')); });
            vm.run(new Compiler().compile(ast));
        } else {
            const interp = new Interpreter(null, null, con, null, read(base + '.in'), null, named);
            interp.globalEnv.set('print', (...a) => { lines.push(a.map(x => interp.toString(x)).join(' ')); });
            interp.run(ast);
        }
    } catch (e) {
        errored = true;
    }
    let got = lines.join('\n').replace(/\s+$/, '');
    if (errored) got += (got ? '\n' : '') + 'ERROR';
    return got;
}

const ENGINES = ['interpreter', 'vm'];

// Returns { pass, fail, failures: [{name, want, got}] } for one engine.
function runAll(engine, filter) {
    const bases = fs.readdirSync(dir).filter(f => f.endsWith('.grid')).map(f => path.join(dir, f.slice(0, -5)))
        .filter(b => !filter || path.basename(b) === filter)
        .sort((a, b) => parseInt(path.basename(a)) - parseInt(path.basename(b)));
    const res = { pass: 0, fail: 0, failures: [] };
    for (const b of bases) {
        const want = fs.readFileSync(b + '.out', 'utf8').replace(/\s+$/, '');
        const got = runCase(b, engine);
        if (got === want) res.pass++;
        else { res.fail++; res.failures.push({ name: path.basename(b), want, got }); }
    }
    return res;
}

module.exports = { runAll, ENGINES };

if (require.main === module) {
    const args = process.argv.slice(2);
    const eng = args.find(a => a.startsWith('--engine='));
    const filter = args.find(a => !a.startsWith('-'));
    let bad = 0;
    for (const engine of eng ? [eng.slice(9)] : ENGINES) {
        const r = runAll(engine, filter);
        for (const f of r.failures) console.log(`FAIL [${engine}] ${f.name}\n--- want\n${f.want}\n--- got\n${f.got}`);
        console.log(`Conformance (${engine}): ${r.pass} passed, ${r.fail} failed`);
        bad += r.fail;
    }
    process.exit(bad ? 1 : 0);
}
