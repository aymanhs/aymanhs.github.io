#!/usr/bin/env node
// Runs ../bench/*.grid on the VM. Each program prints a checksum compared with N.out.
// Reports compile and best-of-N execution time. Usage: node bench.js [-n runs] [filter]

const fs = require('fs');
const path = require('path');
const { Lexer } = require('./lexer.js');
const { Parser } = require('./parser.js');
const { Compiler } = require('./bytecode.js');
const { VM } = require('./vm.js');

const dir = path.join(__dirname, '..', 'bench');
const args = process.argv.slice(2);
const ni = args.indexOf('-n');
const runs = ni >= 0 ? parseInt(args.splice(ni, 2)[1]) : 3;
const filter = args[0];

function runOnce(chunk) {
    const lines = [];
    const vm = new VM(null, null, { innerHTML: '', scrollTop: 0, scrollHeight: 0 }, null, '', null, {});
    vm.globals.set('print', (...a) => { lines.push(a.map(x => vm.toString(x)).join(' ')); });
    const t = process.hrtime.bigint();
    vm.run(chunk);
    return { ms: Number(process.hrtime.bigint() - t) / 1e6, out: lines.join('\n') };
}

let bad = 0;
console.log(`${'benchmark'.padEnd(20)} ${'compile ms'.padStart(11)} ${'run ms'.padStart(10)}`);
for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.grid')).sort()) {
    const name = f.slice(0, -5);
    if (filter && name !== filter) continue;
    const src = fs.readFileSync(path.join(dir, f), 'utf8');
    const want = fs.readFileSync(path.join(dir, name + '.out'), 'utf8').trim();
    let t = process.hrtime.bigint();
    const chunk = new Compiler().compile(new Parser(new Lexer(src).tokenize()).parse());
    const compileMs = Number(process.hrtime.bigint() - t) / 1e6;
    let best = Infinity, ok = true;
    for (let i = 0; i < runs; i++) {
        const r = runOnce(chunk);
        best = Math.min(best, r.ms);
        if (r.out.trim() !== want) ok = false;
    }
    if (!ok) bad++;
    console.log(`${name.padEnd(20)} ${compileMs.toFixed(2).padStart(11)} ${best.toFixed(1).padStart(10)}${ok ? '' : '  WRONG OUTPUT'}`);
}
process.exit(bad ? 1 : 0);
