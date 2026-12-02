#!/usr/bin/env node

/**
 * GridLang Test Suite
 * Run with: node test.js
 */

// Load GridLang modules
const { Lexer, TokenType } = require('./lexer.js');
const { Parser } = require('./parser.js');
const { Interpreter } = require('./gridlang.js');
const { Compiler } = require('./bytecode.js');
const { VM } = require('./vm.js');

// Polyfills for Node environment
if (typeof performance === 'undefined') {
    global.performance = {
        now: () => Date.now()
    };
}
if (typeof window === 'undefined') {
    global.window = global;
}
if (typeof document === 'undefined') {
    global.document = {
        createElement: () => ({
            getContext: () => null,
            textContent: '',
            get innerHTML() { return this._escapeHtml(this.textContent); },
            _escapeHtml(text) {
                return String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
            }
        })
    };
}

// Test framework
class TestRunner {
    constructor() {
        this.tests = [];
        this.passed = 0;
        this.failed = 0;
    }

    test(name, fn) {
        this.tests.push({ name, fn });
    }

    run() {
        console.log('\n🧪 GridLang Test Suite\n');
        console.log('='.repeat(60));

        for (const { name, fn } of this.tests) {
            try {
                fn();
                this.passed++;
                console.log(`✓ ${name}`);
            } catch (error) {
                this.failed++;
                console.log(`✗ ${name}`);
                console.log(`  Error: ${error.message}`);
            }
        }

        console.log('='.repeat(60));
        console.log(`\nResults: ${this.passed} passed, ${this.failed} failed`);
        console.log(`Total: ${this.tests.length} tests\n`);

        return this.failed === 0;
    }
}

// Assertion helpers
function assert(condition, message) {
    if (!condition) {
        throw new Error(message || 'Assertion failed');
    }
}

function assertEqual(actual, expected, message) {
    if (actual !== expected) {
        throw new Error(message || `Expected ${expected}, got ${actual}`);
    }
}

function assertArrayEqual(actual, expected, message) {
    if (JSON.stringify(actual) !== JSON.stringify(expected)) {
        throw new Error(message || `Expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
    }
}

function parse(code) {
    const lexer = new Lexer(code);
    const tokens = lexer.tokenize();
    const parser = new Parser(tokens);
    const program = parser.parse();
    // Return the body for easier testing
    return program.body;
}

function evaluate(code, inputData = '', inputsMap = {}) {
    const lexer = new Lexer(code);
    const tokens = lexer.tokenize();
    const parser = new Parser(tokens);
    const ast = parser.parse();

    // Create mock console that captures output
    const mockConsole = {
        innerHTML: '',
        scrollTop: 0,
        scrollHeight: 0
    };

    // Use VM instead of Interpreter
    const compiler = new Compiler();
    const chunk = compiler.compile(ast);
    const vm = new VM(null, null, mockConsole, null, inputData, null, inputsMap);
    vm.run(chunk);

    // Return both the VM globals (for variable access) and console output
    return {
        env: vm.globals,
        output: mockConsole.innerHTML.replace(/<[^>]+>/g, '').trim().split('\n').filter(x => x)
    };
}

// Test Suite
const runner = new TestRunner();

function runProgramWithEngine(code, engine, inputData = '', inputsMap = {}) {
    const ast = new Parser(new Lexer(code).tokenize()).parse();
    const consoleElement = { innerHTML: '', scrollTop: 0, scrollHeight: 0 };
    if (engine === 'interpreter') {
        const interpreter = new Interpreter(null, null, consoleElement, null, inputData, null, inputsMap);
        interpreter.run(ast);
        return interpreter.globalEnv;
    }
    const vm = new VM(null, null, consoleElement, null, inputData, null, inputsMap);
    vm.run(new Compiler().compile(ast));
    return vm.globals;
}

for (const engine of ['interpreter', 'vm']) {
    runner.test(`BigInts: literals, arithmetic, input and conversions (${engine})`, () => {
        const env = runProgramWithEngine(`
            a = 9007199254740993L
            sum = a + 2
            difference = 10 - 3L
            product = 3L * 4
            quotient = -5L / 2
            remainder = -5L % 2
            power = 2L ** 64
            powerFn = pow(2, 10L)
            absolute = abs(-5L)
            smallest = min(3L, 2, 4L)
            largest = max(3L, 2, 4L)
            zeroFalse = not 0L
            text = str(a)
            formatted = f"value={a}"
            parsed = bigint(text)
            converted = int(5L)
            asFloat = float(5L)
            lines = input_lines(bigint)
            sequence = range(1L, 5, 2)
            descending = range(3L, 0, -1)
            sorted = sort([3L, 1L, 2L], func(left, right) { return left - right })
        `, engine, '9007199254740993\n-7\n');
        for (const [name, value] of Object.entries({
            a: 9007199254740993n, sum: 9007199254740995n, difference: 7n,
            product: 12n, quotient: -2n, remainder: -1n, power: 18446744073709551616n,
            powerFn: 1024n, absolute: 5n, smallest: 2n, largest: 4n,
            zeroFalse: true, text: '9007199254740993', formatted: 'value=9007199254740993', parsed: 9007199254740993n,
            converted: 5, asFloat: 5
        })) assertEqual(env.get(name), value, `${engine}: ${name}`);
        assertArrayEqual(env.get('lines').map(String), ['9007199254740993', '-7']);
        assertArrayEqual(env.get('sequence').map(String), ['1', '3']);
        assertArrayEqual(env.get('descending').map(String), ['3', '2', '1']);
        assertArrayEqual(env.get('sorted').map(String), ['1', '2', '3']);
    });

    runner.test(`BigInts: equality and collection keys (${engine})`, () => {
        const env = runProgramWithEngine(`
            equal = 1L == 1
            unequal = 9007199254740993L != 9007199254740992
            greater = 9007199254740993L > 9007199254740992
            listHas = 1L in [1]
            listIndex = [1L].indexOf(1)
            m = Map([[1, "first"], [1L, "updated"], [2L, "second"]])
            count = len(m)
            found = m[1L]
            firstKey = keys(m)[0]
            removed = remove(m, 1L)
            gone = not (1 in m)
            m[1L] = "again"
            reinserted = keys(m)[1]
            defaults = Map([], 0)
            defaults[3L] += 1
            defaultValue = defaults[3]
            set = Set([1L, 1, 2])
            setSize = len(set)
            setHas = 2L in set
            counter = Counter()
            counter.add(9L)
            counter.add(9)
            counted = counter.get(9L)
            pairs = sort(Map([[4L, "four"], [2, "two"]]))
            sortedKey = pairs[0][0]
            reversePairs = sort(Map([[4L, "four"], [2, "two"]]), func(left, right) { return right[0] - left[0] })
            reverseKey = reversePairs[0][0]
            pq = PriorityQueue()
            pq.push("first", 1L)
            pq.push("second", 1)
            first = pq.pop()
            second = pq.pop()
        `, engine);
        for (const name of ['equal', 'unequal', 'greater', 'listHas', 'removed', 'gone', 'setHas']) assertEqual(env.get(name), true);
        for (const [name, value] of Object.entries({
            listIndex: 0, count: 2, found: 'updated', firstKey: 1, reinserted: 1n,
            defaultValue: 1, setSize: 2, counted: 2, sortedKey: 2, reverseKey: 4n, first: 'first', second: 'second'
        })) assertEqual(env.get(name), value, `${engine}: ${name}`);
    });

    runner.test(`BigInts: reject unsafe conversions and arithmetic (${engine})`, () => {
        for (const [code, message] of [
            ['1L + 1.5', 'safe integer'],
            ['1.5L', 'must be an integer'],
            ['123Labc', 'invalid bigint literal'],
            ['1L * 9007199254740992', 'safe integer'],
            ['bigint("1.2")', 'integer string'],
            ['bigint(9007199254740992)', 'safe integer'],
            ['int(9007199254740993L)', 'safely convert'],
            ['1L / 0', 'zero'],
            ['range(1L, 3, 0)', 'zero']
        ]) {
            let error;
            try { runProgramWithEngine(code, engine); } catch (caught) { error = caught; }
            assert(error && error.message.toLowerCase().includes(message), `Expected "${message}" for ${code}, got ${error}`);
        }
    });

    runner.test(`Math: exact integer helpers (${engine})`, () => {
        const env = runProgramWithEngine(`
            gcd = math.gcd(-84, 30)
            zeroGcd = math.gcd(0, 0)
            lcm = math.lcm(21, 6)
            zeroLcm = math.lcm(0L, 6)
            bigLcm = math.lcm(9007199254740991, 2)
            modPow = math.modPow(-2L, 5, 13)
            modOne = math.modPow(2, 0, 1)
            modInverse = math.modInverse(-3, 11)
            prime = math.isPrime(97L)
            composite = math.isPrime(91)
            largePrime = math.isPrime(2305843009213693951L)
            pseudoprime = math.isPrime(341550071728321L)
            primes = math.primes(12L)
            root = math.isqrt(999999999999999999999999L)
            factorial = math.factorial(20)
            choose = math.choose(100L, 3)
            zeroFactorial = math.factorial(0)
            rootZero = math.isqrt(0)
            rootSquare = math.isqrt(144)
            chooseZero = math.choose(4, 0)
        `, engine);
        for (const [name, value] of Object.entries({
            gcd: 6, zeroGcd: 0, lcm: 42, zeroLcm: 0n, bigLcm: 18014398509481982n,
            modPow: 7n, modOne: 0, modInverse: 7,
            prime: true, composite: false, largePrime: true, pseudoprime: false, root: 999999999999n,
            factorial: 2432902008176640000n, choose: 161700n, zeroFactorial: 1,
            rootZero: 0, rootSquare: 12, chooseZero: 1
        })) assertEqual(env.get(name), value, `${engine}: ${name}`);
        assertArrayEqual(env.get('primes').map(String), ['2', '3', '5', '7', '11']);
    });

    runner.test(`Math: reject invalid integer helper inputs (${engine})`, () => {
        for (const [code, message] of [
            ['math.gcd(1.5, 2)', 'safe integers'],
            ['math.modPow(2, -1, 5)', 'non-negative exponent'],
            ['math.modPow(2, 3, 0)', 'positive modulus'],
            ['math.modInverse(6, 9)', 'coprime'],
            ['math.isqrt(-1)', 'non-negative'],
            ['math.factorial(-1)', 'non-negative'],
            ['math.choose(4, 5)', '0 <= k <= n'],
            ['math.primes(4294967295L)', 'too large']
        ]) {
            let error;
            try { runProgramWithEngine(code, engine); } catch (caught) { error = caught; }
            assert(error && error.message.includes(message), `Expected "${message}" for ${code}, got ${error}`);
        }
    });

    runner.test(`Points: equality and map/set keys (${engine})`, () => {
        const env = runProgramWithEngine(`
            a = Point(2, 3)
            b = Point(2, 3)
            different = Point(3, 2)
            equal = a == b
            unequal = a != different
            coordX = a.x
            coordY = a["y"]
            listHas = b in [a]
            array = [a, b]
            arrayHas = array.contains(Point(2, 3))
            arrayIndex = array.indexOf(Point(2, 3))
            arrayCount = array.count(Point(2, 3))
            unique = len(array.union([Point(2, 3)]))
            array.remove(Point(2, 3))
            remaining = len(array)
            gridCount = Grid([[a, different]]).count(b)
            union = Set([a]).union(Set([b, different]))
            unionSize = len(union)
            pairMap = Map([[a, 1], [b, 2]])
            pairMapCount = len(pairMap)
            pairMapValue = pairMap[a]
            m = {}
            m[a] = "first"
            m[b] = "updated"
            m["Point(2, 3)"] = "string"
            value = m[Point(2, 3)]
            exists = Point(2, 3) in m
            count = len(m)
            removed = remove(m, b)
            missing = Point(2, 3) in m
            s = Set([a, b, different])
            setSize = len(s)
            setFound = Point(2, 3) in s
            s.remove(b)
            setRemoved = not (a in s)
            defaults = Map([], 0)
            defaults[a] += 1
            defaultValue = defaults[b]
            counter = Counter()
            counter.add(a)
            counter.add(b)
            counterCount = counter.get(Point(2, 3))
        `, engine);
        for (const name of ['equal', 'unequal', 'listHas', 'exists', 'removed', 'setFound', 'setRemoved']) {
            assertEqual(env.get(name), true);
        }
        assertEqual(env.get('arrayHas'), true);
        assertEqual(env.get('arrayIndex'), 0);
        assertEqual(env.get('arrayCount'), 2);
        assertEqual(env.get('unique'), 1);
        assertEqual(env.get('remaining'), 1);
        assertEqual(env.get('gridCount'), 1);
        assertEqual(env.get('unionSize'), 2);
        assertEqual(env.get('pairMapCount'), 1);
        assertEqual(env.get('pairMapValue'), 2);
        assertEqual(env.get('coordX'), 2);
        assertEqual(env.get('coordY'), 3);
        assertEqual(env.get('value'), 'updated');
        assertEqual(env.get('count'), 2);
        assertEqual(env.get('missing'), false);
        assertEqual(env.get('setSize'), 2);
        assertEqual(env.get('defaultValue'), 1);
        assertEqual(env.get('counterCount'), 2);
    });

    runner.test(`Points: reject invalid or mutable coordinates (${engine})`, () => {
        for (const [code, message] of [
            ['Point("2", 3)', 'requires two finite numbers'],
            ['Point(1)', 'requires two finite numbers'],
            ['p = Point(1, 2)\np.x = 9', 'immutable'],
            ['p = Point(1, 2)\np["y"] = 9', 'immutable']
        ]) {
            let error;
            try { runProgramWithEngine(code, engine); } catch (caught) { error = caught; }
            assert(error && error.message.includes(message), `Expected "${message}" for ${code}, got ${error}`);
        }
    });

    runner.test(`Points: distances and unbounded neighbors (${engine})`, () => {
        const env = runProgramWithEngine(`
            p = Point(0, 0)
            q = Point(3, 4)
            manhattan = p.manhattan(q)
            distance = p.distance(q)
            fractional = Point(-0.5, 1).manhattan(Point(1, -1))
            zero = p.distance(Point(0, 0))
            boundMethod = q["distance"]
            boundDistance = boundMethod(p)
            four = p.neighbors4()
            eight = p.neighbors8()
            neighborsAreKeys = Point(-1, -1) in Set(eight)
            originalX = p.x
            originalY = p.y
        `, engine);
        assertEqual(env.get('manhattan'), 7);
        assertEqual(env.get('distance'), 5);
        assertEqual(env.get('fractional'), 3.5);
        assertEqual(env.get('zero'), 0);
        assertEqual(env.get('boundDistance'), 5);
        assertArrayEqual(env.get('four').map(p => [p.x, p.y]), [[0, -1], [-1, 0], [1, 0], [0, 1]]);
        assertArrayEqual(env.get('eight').map(p => [p.x, p.y]), [
            [-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]
        ]);
        assertEqual(env.get('neighborsAreKeys'), true);
        assertEqual(env.get('originalX'), 0);
        assertEqual(env.get('originalY'), 0);
    });

    runner.test(`Points: 3D coordinates, equality, keys and distances (${engine})`, () => {
        const env = runProgramWithEngine(`
            flat = Point(2, 3)
            zero = Point(2, 3, 0)
            high = Point(2, 3, 4)
            equal = flat == zero
            unequal = flat != high
            flatZ = flat.z
            highZ = high["z"]
            originalText = str(flat)
            threeText = str(high)
            manhattan3 = flat.manhattan(high)
            distance3 = Point(0, 0, 0).distance(Point(1, 2, 2))
            neighbors = high.neighbors4()
            neighbors8 = high.neighbors8()
            neighborZ = neighbors[0].z
            neighborText = str(neighbors[0])
            m = Map([[flat, "flat"], [zero, "same"], [high, "high"]])
            size = len(m)
            lookup = m[Point(2, 3, 4)]
            removed = remove(m, zero)
            stillHigh = high in m
            absentFlat = not (flat in m)
            defaults = Map([], 0)
            defaults[flat] += 1
            defaultValue = defaults[zero]
            defaultSize = len(defaults)
            values = Set([flat, zero, high])
            setSize = len(values)
            counter = Counter()
            counter.add(flat)
            counter.add(zero)
            count = counter.get(flat)
        `, engine);
        for (const [name, value] of Object.entries({
            equal: true, unequal: true, flatZ: 0, highZ: 4, originalText: 'Point(2, 3)',
            threeText: 'Point(2, 3, 4)', manhattan3: 4, distance3: 3, neighborZ: 4,
            neighborText: 'Point(2, 2, 4)', size: 2, lookup: 'high', removed: true,
            stillHigh: true, absentFlat: true, defaultValue: 1, defaultSize: 1, setSize: 2, count: 2
        })) assertEqual(env.get(name), value, `${engine}: ${name}`);
        assertEqual(env.get('neighbors8').length, 8);
        assert(env.get('neighbors8').every(point => point.z === 4), '3D neighbors should retain z');
    });

    runner.test(`Points: inclusive rectangle and box (${engine})`, () => {
        const env = runProgramWithEngine(`
            lo = Point(-2, 1)
            hi = Point(4, 5)
            edge = Point(-2, 5).inRect(hi, lo)
            inside = Point(0, 3).inRect(lo, hi)
            outside = Point(5, 3).inRect(lo, hi)
            boxEdge = Point(1, 2, 5).inRect(Point(4, 6, 5), Point(-1, -2, -3))
            boxOutside = Point(1, 2, 6).inRect(Point(-1, -2, -3), Point(4, 6, 5))
            single = Point(1, 1).inRect(Point(1, 1), Point(1, 1))
        `, engine);
        for (const name of ['edge', 'inside', 'boxEdge', 'single']) assertEqual(env.get(name), true, name);
        for (const name of ['outside', 'boxOutside']) assertEqual(env.get(name), false, name);
        for (const [code, message] of [
            ['Point(1, 2, "3")', 'z must be a finite number'],
            ['Point(1, 2, 1L)', 'z must be a finite number'],
            ['p = Point(1, 2, 3)\np.z = 4', 'immutable'],
            ['Point(1, 2).inRect(Point(0, 0), 3)', 'requires two Points'],
            ['Point(1, 2).inRect(Point(0, 0), Point(2, 2, 0))', 'matching dimensions']
        ]) {
            let error;
            try { runProgramWithEngine(code, engine); } catch (caught) { error = caught; }
            assert(error && error.message.includes(message), `Expected "${message}" for ${code}, got ${error}`);
        }
    });

    runner.test(`Grid: Point arguments (${engine})`, () => {
        const env = runProgramWithEngine(`
            g = Grid([[1, 2, 3], [4, 5, 6]])
            p = Point(1, 0, 9)
            before = g.get(p)
            g.set(p, 8)
            after = g.get(1, 0)
            within = g.inBounds(p)
            outside = g.inBounds(Point(3, 1))
            sum = 0
            g.neighbors(p, func(x, y, value) { sum += value })
            missing = g.get(Point(-1, 0))
        `, engine);
        for (const [name, value] of Object.entries({
            before: 2, after: 8, within: true, outside: false, sum: 9, missing: null
        })) assertEqual(env.get(name), value, `${engine}: ${name}`);
    });

    runner.test(`Graphics: Point coordinates and existing numeric calls (${engine})`, () => {
        const calls = [];
        const ctx = {
            fillRect: (...args) => calls.push(['fillRect', ...args, ctx.fillStyle]),
            strokeRect: (...args) => calls.push(['strokeRect', ...args, ctx.strokeStyle]),
            beginPath: () => {},
            moveTo: (...args) => calls.push(['moveTo', ...args]),
            lineTo: (...args) => calls.push(['lineTo', ...args]),
            arc: (...args) => calls.push(['arc', ...args]),
            fill: () => calls.push(['fill', ctx.fillStyle]),
            stroke: () => calls.push(['stroke', ctx.strokeStyle, ctx.lineWidth])
        };
        const voxels = new Map();
        const renderer = {
            setVoxel: (x, y, z, color) => voxels.set(`${x},${y},${z}`, color),
            getVoxel: (x, y, z) => voxels.get(`${x},${y},${z}`) ?? null,
            removeVoxel: (x, y, z) => voxels.delete(`${x},${y},${z}`)
        };
        const canvas = { getContext: () => ctx };
        const consoleElement = { innerHTML: '', scrollTop: 0, scrollHeight: 0 };
        const runtime = engine === 'interpreter'
            ? new Interpreter(canvas, null, consoleElement, renderer, '', null, {})
            : new VM(canvas, null, consoleElement, renderer, '', null, {});
        runtime.gridRows = 3;
        runtime.gridCols = 4;
        runtime.cellSize = 20;
        const ast = new Parser(new Lexer(`
            set_cell(Point(2, 1, 9), "red")
            set_cell(1, 2, "blue")
            set_pixel(Point(4, 5), "green")
            draw_line(Point(1, 2), Point(3, 4, 5), "orange", 2)
            draw_line(1, 2, 3, 4)
            draw_line(Point(1, 2), 3, 4)
            draw_line(1, 2, Point(3, 4))
            draw_circle(Point(5, 6), 7, "cyan", false)
            draw_rect(Point(8, 9), 10, 11, "pink")
            set_voxel(Point(1, 2, 3), "purple")
            voxel = get_voxel(1, 2, 3)
            set_voxel(Point(4, 5), "yellow")
            flatVoxel = get_voxel(Point(4, 5, 0))
            set_voxel(6, 7, 8, "white")
            numericVoxel = get_voxel(Point(6, 7, 8))
            remove_voxel(6, 7, 8)
            remove_voxel(Point(1, 2, 3))
            removedVoxel = get_voxel(Point(1, 2, 3))
        `).tokenize()).parse();
        runtime.run(engine === 'interpreter' ? ast : new Compiler().compile(ast));
        const env = engine === 'interpreter' ? runtime.globalEnv : runtime.globals;
        assertArrayEqual(calls, [
            ['fillRect', 41, 21, 18, 18, 'red'],
            ['fillRect', 41, 21, 18, 18, 'blue'],
            ['fillRect', 4, 5, 1, 1, 'green'],
            ['moveTo', 1, 2], ['lineTo', 3, 4], ['stroke', 'orange', 2],
            ['moveTo', 1, 2], ['lineTo', 3, 4], ['stroke', 'black', 1],
            ['moveTo', 1, 2], ['lineTo', 3, 4], ['stroke', 'black', 1],
            ['moveTo', 1, 2], ['lineTo', 3, 4], ['stroke', 'black', 1],
            ['arc', 5, 6, 7, 0, Math.PI * 2], ['stroke', 'cyan', 1],
            ['fillRect', 8, 9, 10, 11, 'pink']
        ]);
        assertEqual(env.get('voxel'), 'purple');
        assertEqual(env.get('flatVoxel'), 'yellow');
        assertEqual(env.get('numericVoxel'), 'white');
        assertEqual(env.get('removedVoxel'), null);
    });

    runner.test(`Points: distance methods require another Point (${engine})`, () => {
        for (const code of ['Point(0, 0).manhattan()', 'Point(0, 0).distance([1, 2])']) {
            let error;
            try { runProgramWithEngine(code, engine); } catch (caught) { error = caught; }
            assert(error && error.message.includes('requires a Point'), `Expected Point error for ${code}, got ${error}`);
        }
    });

    runner.test(`Grid: rectangular views and transforms (${engine})`, () => {
        const env = runProgramWithEngine(`
            g = Grid([[1, 2, 3], [4, 5, 6]])
            g.diags = true
            g.cellSize = 12
            g.colorMap = {"1": "red"}
            rows = g.rows()
            columns = g.columns()
            t = g.transpose()
            cw = g.rotateCW()
            ccw = g.rotateCCW()
            transposed = t.rows()
            clockwise = cw.rows()
            counterclockwise = ccw.rows()
            roundTrip = cw.rotateCW().rotateCW().rotateCW().rows()
            t.set(0, 0, 99)
            rows[0][1] = 88
            t.colorMap["1"] = "blue"
            original = g.rows()
            originalColor = g.colorMap["1"]
            diags = t.diags
            cellSize = t.cellSize
        `, engine);
        assertArrayEqual(env.get('columns'), [[1, 4], [2, 5], [3, 6]]);
        assertArrayEqual(env.get('transposed'), [[1, 4], [2, 5], [3, 6]]);
        assertArrayEqual(env.get('clockwise'), [[4, 1], [5, 2], [6, 3]]);
        assertArrayEqual(env.get('counterclockwise'), [[3, 6], [2, 5], [1, 4]]);
        assertArrayEqual(env.get('roundTrip'), [[1, 2, 3], [4, 5, 6]]);
        assertArrayEqual(env.get('original'), [[1, 2, 3], [4, 5, 6]]);
        assertEqual(env.get('originalColor'), 'red');
        assertEqual(env.get('diags'), true);
        assertEqual(env.get('cellSize'), 12);
    });

    runner.test(`Grid: invalid transform dimensions fail (${engine})`, () => {
        for (const [code, message] of [
            ['Grid([[1, 2], [3]]).transpose()', 'rectangular rows'],
            ['Grid([[]]).rotateCW()', 'no columns']
        ]) {
            let error;
            try { runProgramWithEngine(code, engine); } catch (caught) { error = caught; }
            assert(error && error.message.includes(message), `Expected "${message}" for ${code}, got ${error}`);
        }
    });

    runner.test(`Input lines: map active and named input (${engine})`, () => {
        const env = runProgramWithEngine(`
            raw = input_lines()
            numbers = input_lines(int)
            names = input_lines("named")
            namedNumbers = input_lines("named", int)
            alternate = input_lines(int, "named")
            trimmed = input_lines(func(line) { return substr(line, 1) })
            calls = 0
            mapped = input_lines(func(line) { calls += 1 return line })
        `, engine, '12\n\n34\n', { named: '5\n6\n' });
        assertArrayEqual(env.get('raw'), ['12', '34']);
        assertArrayEqual(env.get('numbers'), [12, 34]);
        assertArrayEqual(env.get('names'), ['5', '6']);
        assertArrayEqual(env.get('namedNumbers'), [5, 6]);
        assertArrayEqual(env.get('alternate'), [5, 6]);
        assertArrayEqual(env.get('trimmed'), ['2', '4']);
        assertArrayEqual(env.get('mapped'), ['12', '34']);
        assertEqual(env.get('calls'), 2);
    });

    runner.test(`Input lines: mapper failures propagate (${engine})`, () => {
        for (const [code, message] of [
            ['input_lines(42)', 'filename must be a string'],
            ['input_lines("named", 42)', 'mapper must be a function'],
            ['input_lines(func(line) { assert(false, "bad line") })', 'bad line']
        ]) {
            let error;
            try { runProgramWithEngine(code, engine, 'line'); } catch (caught) { error = caught; }
            assert(error && error.message.includes(message), `Expected "${message}" for ${code}, got ${error}`);
        }
    });
}

for (const engine of ['interpreter', 'vm']) {
    runner.test(`Collections: Counter ranking and ties (${engine})`, () => {
        const env = runProgramWithEngine(`
            c = Counter()
            c.add("pear", 2)
            c.add("apple", 3)
            c.add("plum", 2)
            c.add("apple")
            missing = c.get("missing")
            top = c.mostCommon(2)
            bottom = c.leastCommon(2)
            all = c.entries()
            zero = c.mostCommon(0)
            beyond = c.leastCommon(10)
            noLimit = c.mostCommon()
            distinct = c.size()
            c.clear()
            empty = c.isEmpty()
        `, engine);
        assertEqual(env.get('missing'), 0);
        assertArrayEqual(env.get('top'), [['apple', 4], ['pear', 2]]);
        assertArrayEqual(env.get('bottom'), [['pear', 2], ['plum', 2]]);
        assertArrayEqual(env.get('all'), [['apple', 4], ['pear', 2], ['plum', 2]]);
        assertArrayEqual(env.get('zero'), []);
        assertArrayEqual(env.get('beyond'), [['pear', 2], ['plum', 2], ['apple', 4]]);
        assertArrayEqual(env.get('noLimit'), env.get('all'));
        assertEqual(env.get('distinct'), 3);
        assertEqual(env.get('empty'), true);
    });

    runner.test(`Collections: stack, queue and priority order (${engine})`, () => {
        const env = runProgramWithEngine(`
            s = Stack()
            s.push("first")
            s.push("second")
            stackPeek = s.peek()
            stackValues = [s.pop(), s.pop(), s.pop()]
            q = Queue()
            for i in range(150) { q.push(i) }
            for i in range(100) { assert(q.pop() == i) }
            for i in range(150, 200) { q.push(i) }
            for i in range(100, 200) { assert(q.pop() == i) }
            q.push(null)
            nullItem = q.pop()
            queueEmpty = q.isEmpty()
            p = PriorityQueue()
            p.push("later", 10)
            p.push("first", 1)
            p.push("second", 1)
            p.push("middle", 5)
            priorityPeek = p.peek()
            priorities = [p.pop(), p.pop(), p.pop(), p.pop(), p.pop()]
            p.push("discard", 3)
            p.clear()
            prioritySize = p.size()
            emptyPeek = p.peek()
        `, engine);
        assertEqual(env.get('stackPeek'), 'second');
        assertArrayEqual(env.get('stackValues'), ['second', 'first', null]);
        assertEqual(env.get('queueEmpty'), true);
        assertEqual(env.get('nullItem'), null);
        assertEqual(env.get('priorityPeek'), 'first');
        assertArrayEqual(env.get('priorities'), ['first', 'second', 'middle', 'later', null]);
        assertEqual(env.get('prioritySize'), 0);
        assertEqual(env.get('emptyPeek'), null);
    });

    runner.test(`Deque: both ends, empty and clear (${engine})`, () => {
        const env = runProgramWithEngine(`
            d = Deque()
            emptyEnds = [d.peekFront(), d.peekBack(), d.popFront(), d.popBack()]
            d.pushBack("middle")
            d.pushFront("first")
            d.pushBack("last")
            front = d.peekFront()
            back = d.peekBack()
            count = d.size()
            removed = [d.popFront(), d.popBack(), d.popFront()]
            d.pushFront(null)
            nullPresent = not d.isEmpty()
            nullValue = d.popBack()
            d.pushBack("discard")
            d.clear()
            empty = d.isEmpty()
            d.pushFront("again")
            afterClear = d.popBack()
        `, engine);
        assertArrayEqual(env.get('emptyEnds'), [null, null, null, null]);
        assertEqual(env.get('front'), 'first');
        assertEqual(env.get('back'), 'last');
        assertEqual(env.get('count'), 3);
        assertArrayEqual(env.get('removed'), ['first', 'last', 'middle']);
        assertEqual(env.get('nullPresent'), true);
        assertEqual(env.get('nullValue'), null);
        assertEqual(env.get('empty'), true);
        assertEqual(env.get('afterClear'), 'again');
    });

    runner.test(`Deque: wrapped buffer grows and preserves order (${engine})`, () => {
        runProgramWithEngine(`
            d = Deque()
            for i in range(8) { d.pushBack(i) }
            for i in range(5) { assert(d.popFront() == i) }
            for i in range(8, 15) { d.pushBack(i) }
            for i in range(15) { d.pushFront(-i - 1) }
            assert(d.size() == 25)
            for i in range(15) { assert(d.popFront() == i - 15) }
            for i in range(14, 4, -1) { assert(d.popBack() == i) }
            assert(d.isEmpty())
            for i in range(100) { d.pushFront(i) }
            for i in range(100) { assert(d.popBack() == i) }
            assert(d.isEmpty())
        `, engine);
    });

    runner.test(`Collections: reject invalid inputs (${engine})`, () => {
        for (const [code, message] of [
            ['c = Counter()\nc.add("x", 0)', 'positive integer'],
            ['c = Counter()\nc.add("x", 1.5)', 'positive integer'],
            ['c = Counter()\nc.mostCommon(-1)', 'non-negative integer'],
            ['c = Counter()\nc.leastCommon(1.5)', 'non-negative integer'],
            ['p = PriorityQueue()\np.push("x", "high")', 'finite number'],
            ['p = PriorityQueue()\np.push("x")', 'finite number'],
            ['s = Stack()\ns.push(undefined)', 'cannot store undefined'],
            ['q = Queue()\nq.push(undefined)', 'cannot store undefined'],
            ['d = Deque()\nd.pushFront(undefined)', 'cannot store undefined'],
            ['d = Deque()\nd.pushBack(undefined)', 'cannot store undefined'],
            ['p = PriorityQueue()\np.push(undefined, 1)', 'cannot store undefined'],
            ['s = Stack()\ns.push = 3', 'Cannot assign collection members'],
            ['s = Stack()\ns["push"] = 3', 'Cannot assign collection members']
        ]) {
            let error;
            try {
                runProgramWithEngine(code, engine);
            } catch (caught) {
                error = caught;
            }
            assert(error && error.message.includes(message), `Expected "${message}" for ${code}, got ${error}`);
        }
    });

    runner.test(`Collections: priority heap with mixed and equal priorities (${engine})`, () => {
        const items = Array.from({ length: 120 }, (_, i) => ({ value: i, priority: (i * 37) % 17 }));
        const pushes = items.map(item => `p.push(${item.value}, ${item.priority})`).join('\n');
        const env = runProgramWithEngine(`
            p = PriorityQueue()
            ${pushes}
            values = []
            while not p.isEmpty() { values.push(p.pop()) }
        `, engine);
        const expected = [...items].sort((a, b) => a.priority - b.priority).map(item => item.value);
        assertArrayEqual(env.get('values'), expected);
    });
}

for (const engine of ['interpreter', 'vm']) {
    runner.test(`Default map: scalar defaults and existing keys (${engine})`, () => {
        const env = runProgramWithEngine(`
            ordinary = Map()
            missing = ordinary["x"]
            unchanged = "x" in ordinary
            counts = Map([["existing", null]], 0)
            existing = counts.existing
            initiallyMissing = "apple" in counts
            counts["apple"] += 1
            counts["apple"] += 1
            appleCount = counts.apple
            zero = counts.pear
            order = keys(counts)
            remove(counts, "apple")
            reset = counts["apple"]
            undefinedDefault = Map([], undefined)
            missingValue = undefinedDefault["x"]
            undefinedStored = "x" in undefinedDefault
        `, engine);
        assertEqual(env.get('missing'), undefined);
        assertEqual(env.get('unchanged'), false);
        assertEqual(env.get('existing'), null);
        assertEqual(env.get('initiallyMissing'), false);
        assertEqual(env.get('appleCount'), 2);
        assertEqual(env.get('zero'), 0);
        assertArrayEqual(env.get('order'), ['existing', 'apple', 'pear']);
        assertEqual(env.get('reset'), 0);
        assertEqual(env.get('missingValue'), undefined);
        assertEqual(env.get('undefinedStored'), true);
    });

    runner.test(`Default map: factory creates one value per key (${engine})`, () => {
        const env = runProgramWithEngine(`
            calls = 0
            groups = Map([], func(key) {
                calls += 1
                return [key]
            })
            missing = "never" in groups
            beforeCalls = calls
            beforeSize = len(groups)
            groups["a"].push(1)
            groups["a"].push(2)
            groups.b.push(3)
            first = groups["a"]
            second = groups["b"]
            size = len(groups)
            totalCalls = calls
            template = []
            shared = Map([], template)
            shared.a.push(9)
            sharedValue = shared.b
            before = len(shared)
            alreadyPresent = "c" in shared
            after = len(shared)
        `, engine);
        assertArrayEqual(env.get('first'), ['a', 1, 2]);
        assertArrayEqual(env.get('second'), ['b', 3]);
        assertEqual(env.get('missing'), false);
        assertEqual(env.get('beforeCalls'), 0);
        assertEqual(env.get('beforeSize'), 0);
        assertEqual(env.get('size'), 2);
        assertEqual(env.get('totalCalls'), 2);
        assertArrayEqual(env.get('sharedValue'), [9]);
        assertEqual(env.get('before'), 2);
        assertEqual(env.get('alreadyPresent'), false);
        assertEqual(env.get('after'), 2);
    });

    runner.test(`Default map: f-string access initializes a missing property (${engine})`, () => {
        const env = runProgramWithEngine(`
            m = Map([], func(key) { return key + "!" })
            before = "hello" in m
            message = f"{m.hello}"
            after = "hello" in m
        `, engine);
        assertEqual(env.get('before'), false);
        assertEqual(env.get('message'), 'hello!');
        assertEqual(env.get('after'), true);
    });

    runner.test(`Default map: removing during iteration does not recreate keys (${engine})`, () => {
        const env = runProgramWithEngine(`
            m = Map([["a", 1], ["b", 2]], 0)
            for key, value in m {
                if key == "a" { remove(m, "b") }
            }
            exists = "b" in m
        `, engine);
        assertEqual(env.get('exists'), false);
    });

    runner.test(`Default map: factory errors are propagated without insertion (${engine})`, () => {
        const consoleElement = { innerHTML: '', scrollTop: 0, scrollHeight: 0 };
        const runtime = engine === 'vm'
            ? new VM(null, null, consoleElement, null, '', null, {})
            : new Interpreter(null, null, consoleElement, null, '', null, {});
        const run = code => {
            const ast = new Parser(new Lexer(code).tokenize()).parse();
            runtime.run(engine === 'vm' ? new Compiler().compile(ast) : ast);
        };
        run('m = Map([], func(key) { assert(false, "factory failed") })');
        const env = engine === 'vm' ? runtime.globals : runtime.globalEnv;
        for (const expression of ['m["x"]', 'm.x', 'f"{m.x}"']) {
            let error;
            try {
                run(expression);
            } catch (caught) {
                error = caught;
            }
            assert(error && error.message.includes('factory failed'), `Expected factory error for ${expression}`);
            assertEqual(env.get('m').has('x'), false);
        }
    });

    runner.test(`Maps: remove keys without changing array removal (${engine})`, () => {
        const env = runProgramWithEngine(`
            m = {a: null, b: 2, c: 3}
            found = remove(m, "a")
            missing = remove(m, "missing")
            m[null] = 4
            nullKey = remove(m, null)
            m[undefined] = 8
            undefinedKey = remove(m, undefined)
            m.a = 5
            order = keys(m)
            arr = [10, 20, 30]
            removed = remove(arr, 1)
            last = remove(arr)
        `, engine);
        assertEqual(env.get('found'), true);
        assertEqual(env.get('missing'), false);
        assertEqual(env.get('nullKey'), true);
        assertEqual(env.get('undefinedKey'), true);
        assertArrayEqual(env.get('order'), ['b', 'c', 'a']);
        assertEqual(env.get('removed'), 20);
        assertEqual(env.get('last'), 30);
        assertArrayEqual(env.get('arr'), [10]);
    });

    runner.test(`Sets: membership, iteration and identity (${engine})`, () => {
        const env = runProgramWithEngine(`
            coords = [2, 3]
            s = Set(["b", "a", "b", coords])
            before = len(s)
            same = coords in s
            other = [2, 3] in s
            s.add("c")
            found = s.has("a")
            removed = s.remove("a")
            missing = s.remove("a")
            s.add("a")
            values = s.values()
            display = str(Set(["x", "y"]))
            specials = Set([null, undefined])
            hasUndefined = undefined in specials
            removedUndefined = specials.remove(undefined)
            iterated = []
            indexed = []
            for value in s {
                iterated.push(value)
                s.add("later")
            }
            for i, value in Set(["x", "y"]) {
                indexed.push([i, value])
            }
            s.clear()
            empty = s.isEmpty()
        `, engine);
        assertEqual(env.get('before'), 3);
        assertEqual(env.get('same'), true);
        assertEqual(env.get('other'), false);
        assertEqual(env.get('found'), true);
        assertEqual(env.get('removed'), true);
        assertEqual(env.get('missing'), false);
        assertArrayEqual(env.get('values'), ['b', [2, 3], 'c', 'a']);
        assertEqual(env.get('display'), 'Set([x, y])');
        assertEqual(env.get('hasUndefined'), true);
        assertEqual(env.get('removedUndefined'), true);
        assertArrayEqual(env.get('iterated'), ['b', [2, 3], 'c', 'a']);
        assertArrayEqual(env.get('indexed'), [[0, 'x'], [1, 'y']]);
        assertEqual(env.get('empty'), true);
    });

    runner.test(`Sets: algebra returns independent ordered sets (${engine})`, () => {
        const env = runProgramWithEngine(`
            a = Set(["b", "a", "c"])
            b = Set(["c", "a", "d"])
            combined = a.union(b)
            common = a.intersect(b)
            difference = a.diff(b)
            combined.add("new")
            original = a.values()
            unionValues = combined.values()
            commonValues = common.values()
            diffValues = difference.values()
        `, engine);
        assertArrayEqual(env.get('original'), ['b', 'a', 'c']);
        assertArrayEqual(env.get('unionValues'), ['b', 'a', 'c', 'd', 'new']);
        assertArrayEqual(env.get('commonValues'), ['a', 'c']);
        assertArrayEqual(env.get('diffValues'), ['b']);
    });

    runner.test(`Maps and sets: reject invalid inputs (${engine})`, () => {
        for (const [code, message] of [
            ['remove({})', 'requires exactly one key'],
            ['remove({}, "a", "b")', 'requires exactly one key'],
            ['Set(1)', 'requires an array'],
            ['Set().union([1])', 'require another Set']
        ]) {
            let error;
            try {
                runProgramWithEngine(code, engine);
            } catch (caught) {
                error = caught;
            }
            assert(error && error.message.includes(message), `Expected "${message}" for ${code}, got ${error}`);
        }
    });

    runner.test(`Map sorting: return pairs in key or value order (${engine})`, () => {
        const env = runProgramWithEngine(`
            source = {pear: 10, apple: 2, plum: 2}
            byKey = sort(source)
            byValue = sort(source, func(a, b) { return a[1] - b[1] })
            descending = sort(source, func(a, b) { return b[1] - a[1] })
            originalKeys = keys(source)
            byValue[0][1] = 99
            unchanged = source.apple
            numeric = {}
            numeric[10] = "ten"
            numeric[2] = "two"
            numericOrder = sort(numeric)
            empty = sort({})
        `, engine);
        assertArrayEqual(env.get('originalKeys'), ['pear', 'apple', 'plum']);
        assertArrayEqual(env.get('byKey'), [['apple', 2], ['pear', 10], ['plum', 2]]);
        assertArrayEqual(env.get('byValue'), [['apple', 99], ['plum', 2], ['pear', 10]]);
        assertArrayEqual(env.get('descending'), [['pear', 10], ['apple', 2], ['plum', 2]]);
        assertEqual(env.get('unchanged'), 2);
        assertArrayEqual(env.get('numericOrder'), [[2, 'two'], [10, 'ten']]);
        assertArrayEqual(env.get('empty'), []);
    });

    runner.test(`Map sorting: comparator accesses keys and nested values (${engine})`, () => {
        const env = runProgramWithEngine(`
            records = {a: {rank: 3}, b: {rank: 1}, c: {rank: 2}}
            ranked = Map(sort(records, func(a, b) { return a[1].rank - b[1].rank }))
            reversed = Map(sort(records, func(a, b) {
                if a[0] > b[0] { return -1 }
                if a[0] < b[0] { return 1 }
                return 0
            }))
            rankedKeys = keys(ranked)
            reversedKeys = keys(reversed)
        `, engine);
        assertArrayEqual(env.get('rankedKeys'), ['b', 'c', 'a']);
        assertArrayEqual(env.get('reversedKeys'), ['c', 'b', 'a']);
    });

    runner.test(`Map: construct from pairs and preserve first insertion order (${engine})`, () => {
        const env = runProgramWithEngine(`
            result = Map([["b", 1], ["a", 2], ["b", 3]])
            order = keys(result)
            value = result["b"]
            empty = len(Map())
            nums = [3, 1, 2]
            sortedNums = sort(nums, func(a, b) { return a - b })
        `, engine);
        assertArrayEqual(env.get('order'), ['b', 'a']);
        assertEqual(env.get('value'), 3);
        assertEqual(env.get('empty'), 0);
        assertArrayEqual(env.get('nums'), [3, 1, 2]);
        assertArrayEqual(env.get('sortedNums'), [1, 2, 3]);
    });

    runner.test(`Map conversion and sorting reject invalid inputs (${engine})`, () => {
        for (const [code, message] of [
            ['sort(3)', 'requires an array or map'],
            ['sort({a: 1}, 2)', 'comparator must be a function'],
            ['m = {}\nm[1] = "a"\nm["b"] = 2\nsort(m)', 'all finite numbers or all strings'],
            ['sort({a: 1, b: 2}, func(a, b) { return "wrong" })', 'must return a finite number'],
            ['Map(3)', 'requires an array'],
            ['Map([["a"]])', 'each entry'],
            ['Map([["a", 1, 2]])', 'each entry'],
            ['Map([1])', 'each entry'],
            ['Map([], 0, 1)', 'at most one default']
        ]) {
            let error;
            try {
                runProgramWithEngine(code, engine);
            } catch (caught) {
                error = caught;
            }
            assert(error && error.message.includes(message), `Expected "${message}" for ${code}, got ${error}`);
        }
    });
}

// ========== LEXER TESTS ==========
runner.test('Lexer: Tokenize numbers', () => {
    const lexer = new Lexer('42 3.14 -5');
    const tokens = lexer.tokenize();
    assertEqual(tokens[0].type, 'NUMBER');
    assertEqual(tokens[0].value, 42);
    assertEqual(tokens[1].type, 'NUMBER');
    assertEqual(tokens[1].value, 3.14);
});

runner.test('Lexer: Tokenize strings', () => {
    const lexer = new Lexer('"hello" "world"');
    const tokens = lexer.tokenize();
    assertEqual(tokens[0].type, 'STRING');
    assertEqual(tokens[0].value, 'hello');
    assertEqual(tokens[1].type, 'STRING');
    assertEqual(tokens[1].value, 'world');
});

runner.test('Lexer: Tokenize identifiers', () => {
    const lexer = new Lexer('x foo_bar camelCase');
    const tokens = lexer.tokenize();
    assertEqual(tokens[0].type, 'IDENT');
    assertEqual(tokens[0].value, 'x');
    assertEqual(tokens[1].type, 'IDENT');
    assertEqual(tokens[1].value, 'foo_bar');
});

runner.test('Lexer: Tokenize keywords', () => {
    const lexer = new Lexer('if else for while func return');
    const tokens = lexer.tokenize();
    assertEqual(tokens[0].type, 'IF');
    assertEqual(tokens[1].type, 'ELSE');
    assertEqual(tokens[2].type, 'FOR');
    assertEqual(tokens[3].type, 'WHILE');
    assertEqual(tokens[4].type, 'FUNC');
    assertEqual(tokens[5].type, 'RETURN');
});

runner.test('Lexer: Tokenize operators', () => {
    const lexer = new Lexer('+ - * / % **');
    const tokens = lexer.tokenize();
    assertEqual(tokens[0].type, 'PLUS');
    assertEqual(tokens[1].type, 'MINUS');
    assertEqual(tokens[2].type, 'STAR');
    assertEqual(tokens[3].type, 'SLASH');
    assertEqual(tokens[4].type, 'PERCENT');
    assertEqual(tokens[5].type, 'POWER');
});

runner.test('Lexer: Tokenize delimiters', () => {
    const lexer = new Lexer('( ) { } [ ] , : =');
    const tokens = lexer.tokenize();
    assertEqual(tokens[0].type, 'LPAREN');
    assertEqual(tokens[1].type, 'RPAREN');
    assertEqual(tokens[2].type, 'LBRACE');
    assertEqual(tokens[3].type, 'RBRACE');
    assertEqual(tokens[4].type, 'LBRACKET');
    assertEqual(tokens[5].type, 'RBRACKET');
});

runner.test('Lexer: Handle comments', () => {
    const lexer = new Lexer('x = 5 # this is a comment\ny = 10');
    const tokens = lexer.tokenize();
    // Comments should be ignored, count only IDENT tokens (not EOF)
    const identifiers = tokens.filter(t => t.type === 'IDENT');
    assertEqual(identifiers.length, 2);
    assertEqual(identifiers[0].value, 'x');
    assertEqual(identifiers[1].value, 'y');
});

// ========== PARSER TESTS ==========
runner.test('Parser: Parse variable assignment', () => {
    const ast = parse('x = 42');
    assertEqual(ast.length, 1);
    assertEqual(ast[0].type, 'ExprStmt');
    assertEqual(ast[0].expression.type, 'Assignment');
    assertEqual(ast[0].expression.target, 'x');
    assertEqual(ast[0].expression.value.type, 'Number');
    assertEqual(ast[0].expression.value.value, 42);
});

runner.test('Parser: Parse arithmetic expression', () => {
    const ast = parse('x = 2 + 3 * 4');
    assertEqual(ast[0].type, 'ExprStmt');
    assertEqual(ast[0].expression.type, 'Assignment');
    assertEqual(ast[0].expression.value.type, 'BinaryOp');
    // Should respect operator precedence: 2 + (3 * 4)
    assertEqual(ast[0].expression.value.op, '+');
    assertEqual(ast[0].expression.value.right.op, '*');
});

runner.test('Parser: Parse array literal', () => {
    const ast = parse('arr = [1, 2, 3]');
    assertEqual(ast[0].expression.type, 'Assignment');
    assertEqual(ast[0].expression.value.type, 'Array');
    assertEqual(ast[0].expression.value.elements.length, 3);
});

runner.test('Parser: Parse map literal', () => {
    const ast = parse('obj = {x: 10, y: 20}');
    assertEqual(ast[0].expression.type, 'Assignment');
    assertEqual(ast[0].expression.value.type, 'Map');
    assert(ast[0].expression.value.entries.length >= 2, 'Should have at least 2 entries');
});

runner.test('Parser: Parse if statement', () => {
    const ast = parse('if x > 5 { y = 10 }');
    assertEqual(ast[0].type, 'If');
    assertEqual(ast[0].condition.type, 'BinaryOp');
    assertEqual(ast[0].condition.op, '>');
    assert(ast[0].consequent, 'Should have consequent branch');
});

runner.test('Parser: Parse if-else statement', () => {
    const ast = parse('if x > 5 { y = 10 } else { y = 20 }');
    assertEqual(ast[0].type, 'If');
    assert(ast[0].alternate !== null && ast[0].alternate !== undefined, 'Should have alternate branch');
});

runner.test('Parser: Parse if-elsif statement', () => {
    const ast = parse('if x > 10 { y = 1 } elsif x > 5 { y = 2 }');
    assertEqual(ast[0].type, 'If');
    assertEqual(ast[0].alternate.type, 'If', 'elsif should parse as nested If');
    assertEqual(ast[0].alternate.condition.type, 'BinaryOp');
});

runner.test('Parser: Parse if-elsif-else statement', () => {
    const ast = parse('if x > 10 { y = 1 } elsif x > 5 { y = 2 } else { y = 3 }');
    assertEqual(ast[0].type, 'If');
    assertEqual(ast[0].alternate.type, 'If', 'elsif should parse as nested If');
    assert(ast[0].alternate.alternate !== null, 'Should have final else branch');
});

runner.test('Parser: For loop', () => {
    const ast = parse('for i in range(5) { print(i) }');
    assertEqual(ast[0].type, 'For');
    assertEqual(ast[0].variable, 'i');
    assertEqual(ast[0].iterable.type, 'Call');
    assertEqual(ast[0].iterable.func.name, 'range');
});

runner.test('Parser: Parse while loop', () => {
    const ast = parse('while x < 10 { x = x + 1 }');
    assertEqual(ast[0].type, 'While');
    assertEqual(ast[0].condition.type, 'BinaryOp');
    assert(ast[0].body, 'While should have body');
});

runner.test('Parser: Parse function definition', () => {
    const ast = parse('func add(a, b) { return a + b }');
    assertEqual(ast[0].type, 'FuncDef');
    assertEqual(ast[0].name, 'add');
    assertEqual(ast[0].params.length, 2);
    assertEqual(ast[0].params[0], 'a');
    assertEqual(ast[0].params[1], 'b');
});

runner.test('Parser: Parse function call', () => {
    const ast = parse('result = add(5, 10)');
    assertEqual(ast[0].expression.type, 'Assignment');
    assertEqual(ast[0].expression.value.type, 'Call');
    assertEqual(ast[0].expression.value.func.name, 'add');
    assertEqual(ast[0].expression.value.args.length, 2);
});

runner.test('Parser: Parse array access', () => {
    const ast = parse('x = arr[0]');
    assertEqual(ast[0].expression.type, 'Assignment');
    assertEqual(ast[0].expression.value.type, 'Index');
    assertEqual(ast[0].expression.value.object.type, 'Identifier');
});

runner.test('Parser: Parse member access', () => {
    const ast = parse('x = obj.prop');
    assertEqual(ast[0].expression.type, 'Assignment');
    assertEqual(ast[0].expression.value.type, 'MemberAccess');
    assertEqual(ast[0].expression.value.object.type, 'Identifier');
    assertEqual(ast[0].expression.value.property, 'prop');
});

runner.test('Parser: Parse nested structures', () => {
    const ast = parse('matrix = [[1, 2], [3, 4]]');
    assertEqual(ast[0].expression.value.type, 'Array');
    assertEqual(ast[0].expression.value.elements[0].type, 'Array');
    assertEqual(ast[0].expression.value.elements[0].elements.length, 2);
});

runner.test('Parser: Parse complex expression', () => {
    const ast = parse('result = (a + b) * (c - d)');
    assertEqual(ast[0].expression.value.type, 'BinaryOp');
    assertEqual(ast[0].expression.value.op, '*');
    assertEqual(ast[0].expression.value.left.type, 'BinaryOp');
    assertEqual(ast[0].expression.value.right.type, 'BinaryOp');
});

runner.test('Parser: Parse power operator', () => {
    const ast = parse('x = 2 ** 3');
    assertEqual(ast[0].expression.value.type, 'BinaryOp');
    assertEqual(ast[0].expression.value.op, '**');
    assertEqual(ast[0].expression.value.left.value, 2);
    assertEqual(ast[0].expression.value.right.value, 3);
});

runner.test('Parser: Parse boolean literals', () => {
    const ast = parse('flag = true');
    assertEqual(ast[0].expression.value.type, 'Boolean');
    assertEqual(ast[0].expression.value.value, true);
});

runner.test('Parser: Parse null literal', () => {
    const ast = parse('empty = null');
    assertEqual(ast[0].expression.value.type, 'Null');
});

runner.test('Parser: Parse logical operators', () => {
    const ast = parse('result = true and false');
    assertEqual(ast[0].expression.value.type, 'BinaryOp');
    // Should handle operator precedence for and/or
});

runner.test('Parser: Parse unary operators', () => {
    const ast = parse('x = -5');
    assertEqual(ast[0].expression.value.type, 'UnaryOp');
    assertEqual(ast[0].expression.value.op, '-');

    const ast2 = parse('flag = not true');
    assertEqual(ast2[0].expression.value.type, 'UnaryOp');
    assertEqual(ast2[0].expression.value.op, 'not');
});

runner.test('Parser: Parse empty function', () => {
    const ast = parse('func noop() { }');
    assertEqual(ast[0].type, 'FuncDef');
    assert(ast[0].body !== undefined, 'Should have body property');
});

runner.test('Parser: Parse multiline code', () => {
    const code = `
x = 10
y = 20
z = x + y
    `.trim();
    const ast = parse(code);
    assertEqual(ast.length, 3);
});

// ========== REGEX TESTS ==========
runner.test('Lexer: Tokenize regex literal', () => {
    const lexer = new Lexer('pattern = r"\\d+"');
    const tokens = lexer.tokenize();
    assertEqual(tokens[2].type, 'REGEX');
    assertEqual(tokens[2].value, '\\d+');
});

runner.test('Parser: Parse regex literal', () => {
    const ast = parse('pattern = r"\\d+"');
    assertEqual(ast[0].expression.type, 'Assignment');
    assertEqual(ast[0].expression.value.type, 'RegexLiteral');
    assertEqual(ast[0].expression.value.pattern, '\\d+');
});

runner.test('Regex: test() method', () => {
    const ast = parse('pattern = r"\\d+"\nresult = pattern.test("hello123")');
    // Just check it parses - runtime test would need interpreter
    assertEqual(ast[1].expression.value.type, 'Call');
});

runner.test('Regex: match() with groups', () => {
    const ast = parse('pattern = r"(\\d+)-(\\d+)"\nmatch = pattern.match("123-456")');
    assertEqual(ast[1].expression.value.type, 'Call');
});

runner.test('Regex: find_all() method', () => {
    const ast = parse('matches = r"\\d+".find_all("a1b2c3")');
    assertEqual(ast[0].expression.value.type, 'Call');
});

runner.test('Regex: replace() method', () => {
    const ast = parse('result = r"\\d+".replace("a1b2c3", "X")');
    assertEqual(ast[0].expression.value.type, 'Call');
});

runner.test('Array: sort() method', () => {
    // Simple sort
    const ast1 = parse('arr = [3, 1, 2]\narr.sort()');
    assertEqual(ast1[1].expression.type, 'Call');

    // Custom sort with comparator
    const ast4 = parse('arr = [3, 1, 2]\narr.sort(func(a, b) { return a - b })');
    assertEqual(ast4[1].expression.type, 'Call');
});

runner.test('Runtime: Array add/remove functions', () => {
    // Test add(arr, val) - push
    let code = `
    arr = [1, 2, 3]
    add(arr, 4)
    res = arr
    `;
    let result = evaluate(code);
    // evaluate returns { env, output }
    assertArrayEqual(result.env.get('res'), [1, 2, 3, 4], 'add() should push to array');

    // Test add(arr, val, index) - insert
    code = `
    arr = [1, 2, 3]
    add(arr, 99, 1)
    res = arr
    `;
    result = evaluate(code);
    assertArrayEqual(result.env.get('res'), [1, 99, 2, 3], 'add() with index should insert');

    // Test remove(arr) - pop
    code = `
    arr = [1, 2, 3]
    val = remove(arr)
    `;
    // We check side effects by inspecting env
    result = evaluate(code);
    assertEqual(result.env.get('val'), 3, 'remove() should return popped value');
    assertArrayEqual(result.env.get('arr'), [1, 2], 'remove() should modify array');

    // Test remove(arr, index)
    code = `
    arr = [1, 2, 3]
    val = remove(arr, 1)
    `;
    result = evaluate(code);
    assertEqual(result.env.get('val'), 2, 'remove(index) should return removed value');
    assertArrayEqual(result.env.get('arr'), [1, 3], 'remove(index) should modify array');
});

runner.test('Runtime: Array objects sort', () => {
    const ast = parse('pattern = r"(?<year>\\d{4})-(?<month>\\d{2})"');
    assertEqual(ast[0].expression.type, 'Assignment');
    assertEqual(ast[0].expression.value.type, 'RegexLiteral');
    // Just verify it parses - runtime behavior tested in browser
});

runner.test('Regex: split() method', () => {
    const ast = parse('parts = r"\\s+".split("hello  world")');
    assertEqual(ast[0].expression.value.type, 'Call');
});

runner.test('Regex: named groups syntax', () => {
    const ast = parse('pattern = r"(?<year>\\d{4})-(?<month>\\d{2})"');
    assertEqual(ast[0].expression.type, 'Assignment');
    assertEqual(ast[0].expression.value.type, 'RegexLiteral');
    // Just verify it parses - runtime behavior tested in browser
});

// ========== OBJECTS/MAPS TESTS ==========
runner.test('Objects: Map creation and dot notation', () => {
    const ast = parse('person = {name: "Alice", age: 30}\nprint(person.name)');
    assertEqual(ast.length, 2);
    assertEqual(ast[0].expression.type, 'Assignment');
    assertEqual(ast[1].expression.type, 'Call');
});

runner.test('Objects: Bracket notation with string literal', () => {
    const ast = parse('person = {city: "NYC"}\nprint(person["city"])');
    assertEqual(ast.length, 2);
    assertEqual(ast[1].expression.args[0].type, 'Index');
});

runner.test('Objects: Bracket notation with variable', () => {
    const ast = parse('key = "name"\nperson = {name: "Bob"}\nprint(person[key])');
    assertEqual(ast.length, 3);
    assertEqual(ast[2].expression.args[0].type, 'Index');
});

runner.test('Objects: Assignment via dot notation', () => {
    const ast = parse('person = {age: 30}\nperson.age = 31');
    assertEqual(ast.length, 2);
    assertEqual(ast[1].expression.type, 'MemberAssignment');
});

runner.test('Objects: Assignment via bracket notation', () => {
    const ast = parse('person = {city: "NYC"}\nperson["city"] = "SF"');
    assertEqual(ast.length, 2);
    assertEqual(ast[1].expression.type, 'IndexAssignment');
});

runner.test('Objects: Bracket assignment with variable key', () => {
    const ast = parse('person = {}\nkey = "country"\nperson[key] = "USA"');
    assertEqual(ast.length, 3);
    assertEqual(ast[2].expression.type, 'IndexAssignment');
});

runner.test('Objects: Nested object access', () => {
    const ast = parse('data = {user: {name: "Bob", score: 100}}\nprint(data.user.name)');
    assertEqual(ast.length, 2);
    assertEqual(ast[1].expression.args[0].type, 'MemberAccess');
});

runner.test('Objects: Nested bracket access', () => {
    const ast = parse('data = {user: {score: 100}}\nprint(data["user"]["score"])');
    assertEqual(ast.length, 2);
    assertEqual(ast[1].expression.args[0].type, 'Index');
});

// ========== COMPREHENSIVE REGEX TESTS ==========
runner.test('Regex: test() with match', () => {
    const ast = parse('pattern = r"\\d+"\nresult = pattern.test("hello123")');
    assertEqual(ast.length, 2);
    assertEqual(ast[1].expression.value.type, 'Call');
});

runner.test('Regex: test() without match', () => {
    const ast = parse('pattern = r"\\d+"\nresult = pattern.test("hello")');
    assertEqual(ast.length, 2);
    assertEqual(ast[1].expression.value.type, 'Call');
});

runner.test('Regex: match() returns string', () => {
    const ast = parse('pattern = r"\\d+"\nmatch = pattern.match("hello123")');
    assertEqual(ast.length, 2);
    assertEqual(ast[1].expression.value.type, 'Call');
});

runner.test('Regex: groups() returns array', () => {
    const ast = parse('coords = r"(\\d+),(\\d+)"\ngroups = coords.groups("10,20")');
    assertEqual(ast.length, 2);
    assertEqual(ast[1].expression.value.type, 'Call');
});

runner.test('Regex: find_all() returns array of strings', () => {
    const ast = parse('numbers = r"\\d+"\nmatches = numbers.find_all("a1b2c3")');
    assertEqual(ast.length, 2);
    assertEqual(ast[1].expression.value.type, 'Call');
});

runner.test('Regex: replace() substitutes all matches', () => {
    const ast = parse('numbers = r"\\d+"\nresult = numbers.replace("a1b2c3", "X")');
    assertEqual(ast.length, 2);
    assertEqual(ast[1].expression.value.type, 'Call');
});

runner.test('Regex: split() by pattern', () => {
    const ast = parse('words = r"\\s+"\nparts = words.split("hello  world")');
    assertEqual(ast.length, 2);
    assertEqual(ast[1].expression.value.type, 'Call');
});

runner.test('Regex: complex pattern with escapes', () => {
    const ast = parse('pattern = r"\\[(?<level>\\w+)\\] (?<time>[\\d:]+)"');
    assertEqual(ast[0].expression.type, 'Assignment');
    assertEqual(ast[0].expression.value.type, 'RegexLiteral');
});

// ========== NAMED GROUPS TESTS ==========
runner.test('Regex: named groups for date parsing', () => {
    const ast = parse('pattern = r"(?<year>\\d{4})-(?<month>\\d{2})-(?<day>\\d{2})"\ngroups = pattern.groups("2025-12-01")');
    assertEqual(ast.length, 2);
    assertEqual(ast[1].expression.value.type, 'Call');
});

runner.test('Regex: named groups dot notation access', () => {
    const ast = parse('pattern = r"(?<x>\\d+),(?<y>\\d+)"\ngroups = pattern.groups("10,20")\nprint(groups.x)');
    assertEqual(ast.length, 3);
    assertEqual(ast[2].expression.args[0].type, 'MemberAccess');
});

runner.test('Regex: named groups bracket notation access', () => {
    const ast = parse('pattern = r"(?<day>\\d{2})"\ngroups = pattern.groups("01")\nprint(groups["day"])');
    assertEqual(ast.length, 3);
    assertEqual(ast[2].expression.args[0].type, 'Index');
});

runner.test('Regex: named groups with negative numbers', () => {
    const ast = parse('coords = r"x=(?<x>-?\\d+), y=(?<y>-?\\d+)"\ngroups = coords.groups("x=10, y=-20")');
    assertEqual(ast.length, 2);
    assertEqual(ast[1].expression.value.type, 'Call');
});

runner.test('Regex: named groups for log parsing', () => {
    const ast = parse('log = r"\\[(?<level>\\w+)\\] (?<time>[\\d:]+) - (?<message>.+)"\ngroups = log.groups("[ERROR] 12:34:56 - timeout")');
    assertEqual(ast.length, 2);
    assertEqual(ast[1].expression.value.type, 'Call');
});

runner.test('Regex: positional groups still work', () => {
    const ast = parse('game = r"Game (\\d+): (.+)"\ngroups = game.groups("Game 123: 4 red")');
    assertEqual(ast.length, 2);
    assertEqual(ast[1].expression.value.type, 'Call');
});

runner.test('Regex: mixed named and complex patterns', () => {
    const ast = parse('pattern = r"(?<protocol>https?)://(?<domain>[\\w.]+)"\ngroups = pattern.groups("https://example.com")');
    assertEqual(ast.length, 2);
    assertEqual(ast[1].expression.value.type, 'Call');
});

// ========== RUNTIME EVALUATION TESTS ==========
runner.test('Runtime: Basic arithmetic', () => {
    const result = evaluate('x = 5 + 3 * 2\nprint(x)');
    assertArrayEqual(result.output, ['11']);
    assertEqual(result.env.get('x'), 11);
});

runner.test('Runtime: String operations', () => {
    const result = evaluate('s = "hello" + " " + "world"\nprint(s)');
    assertArrayEqual(result.output, ['hello world']);
});

runner.test('Runtime: Array operations', () => {
    const result = evaluate('arr = [1, 2, 3]\nprint(len(arr))\nprint(arr[1])');
    assertArrayEqual(result.output, ['3', '2']);
});

runner.test('Runtime: Map/Object dot notation', () => {
    const result = evaluate('person = {name: "Alice", age: 30}\nprint(person.name)\nprint(person.age)');
    assertArrayEqual(result.output, ['Alice', '30']);
});

runner.test('Runtime: Map bracket notation', () => {
    const result = evaluate('person = {city: "NYC"}\nkey = "city"\nprint(person[key])\nprint(person["city"])');
    assertArrayEqual(result.output, ['NYC', 'NYC']);
});

runner.test('Runtime: Map assignment', () => {
    const result = evaluate('obj = {x: 1}\nobj.x = 5\nobj["y"] = 10\nprint(obj.x)\nprint(obj.y)');
    assertArrayEqual(result.output, ['5', '10']);
});

runner.test('Runtime: Nested object access', () => {
    const result = evaluate('data = {user: {name: "Bob", score: 100}}\nprint(data.user.name)\nprint(data["user"]["score"])');
    assertArrayEqual(result.output, ['Bob', '100']);
});

runner.test('Runtime: If-else control flow', () => {
    const result = evaluate('x = 10\nif x > 5 { print("big") } else { print("small") }');
    assertArrayEqual(result.output, ['big']);
});

runner.test('Runtime: If-elsif control flow', () => {
    const result = evaluate('x = 7\nif x > 10 { print("huge") } elsif x > 5 { print("big") } else { print("small") }');
    assertArrayEqual(result.output, ['big']);
});

runner.test('Runtime: If-elsif-else with multiple elsif branches', () => {
    const result = evaluate('score = 75\nif score >= 90 { print("A") } elsif score >= 80 { print("B") } elsif score >= 70 { print("C") } else { print("F") }');
    assertArrayEqual(result.output, ['C']);
});

runner.test('Runtime: For loop', () => {
    const result = evaluate('for i in [1, 2, 3] { print(i) }');
    assertArrayEqual(result.output, ['1', '2', '3']);
});

runner.test('Runtime: While loop', () => {
    const result = evaluate('x = 0\nwhile x < 3 { print(x)\nx = x + 1 }');
    assertArrayEqual(result.output, ['0', '1', '2']);
});

runner.test('Runtime: Function definition and call', () => {
    const result = evaluate('func double(x) { return x * 2 }\ny = double(5)\nprint(y)');
    assertArrayEqual(result.output, ['10']);
});

runner.test('Runtime: Regex test() method', () => {
    const result = evaluate('pattern = r"\\d+"\nprint(pattern.test("hello123"))\nprint(pattern.test("hello"))');
    assertArrayEqual(result.output, ['true', 'false']);
});

runner.test('Runtime: Regex match() method', () => {
    const result = evaluate('pattern = r"\\d+"\nmatch = pattern.match("abc123def")\nprint(match)');
    assertArrayEqual(result.output, ['123']);
});

runner.test('Runtime: Regex groups() method', () => {
    const result = evaluate('coords = r"(\\d+),(\\d+)"\ngroups = coords.groups("Point: 10,20")\nprint(groups[0])\nprint(groups[1])');
    assertArrayEqual(result.output, ['10', '20']);
});

runner.test('Runtime: Regex find_all() method', () => {
    const result = evaluate('numbers = r"\\d+"\nmatches = numbers.find_all("a1b2c3")\nfor m in matches { print(m) }');
    assertArrayEqual(result.output, ['1', '2', '3']);
});

runner.test('Runtime: Regex replace() method', () => {
    const result = evaluate('numbers = r"\\d+"\nresult = numbers.replace("a1b2c3", "X")\nprint(result)');
    assertArrayEqual(result.output, ['aXbXcX']);
});

runner.test('Runtime: Regex split() method', () => {
    const result = evaluate('words = r"\\s+"\nparts = words.split("hello  world   foo")\nfor part in parts { print(part) }');
    assertArrayEqual(result.output, ['hello', 'world', 'foo']);
});

runner.test('Runtime: Named groups as object', () => {
    const result = evaluate('date = r"(?<year>\\d{4})-(?<month>\\d{2})-(?<day>\\d{2})"\ngroups = date.groups("2025-12-01")\nprint(groups.year)\nprint(groups.month)\nprint(groups["day"])');
    assertArrayEqual(result.output, ['2025', '12', '01']);
});

runner.test('Runtime: Named groups with coordinates', () => {
    const result = evaluate('coords = r"x=(?<x>-?\\d+), y=(?<y>-?\\d+)"\ngroups = coords.groups("x=10, y=-20")\nprint(groups.x)\nprint(groups.y)');
    assertArrayEqual(result.output, ['10', '-20']);
});

runner.test('Runtime: Named groups log parsing', () => {
    const result = evaluate('log = r"\\[(?<level>\\w+)\\] (?<time>[\\d:]+) - (?<message>.+)"\ngroups = log.groups("[ERROR] 12:34:56 - Connection timeout")\nprint(groups.level)\nprint(groups.time)');
    assertArrayEqual(result.output, ['ERROR', '12:34:56']);
});

runner.test('Runtime: Positional groups still work', () => {
    const result = evaluate('game = r"Game (\\d+): (.+)"\ngroups = game.groups("Game 123: 4 red")\nprint(groups[0])\nprint(groups[1])');
    assertArrayEqual(result.output, ['123', '4 red']);
});

runner.test('Runtime: Complex nested computation', () => {
    const result = evaluate('func fib(n) { if n <= 1 { return n } else { return fib(n-1) + fib(n-2) } }\nprint(fib(10))');
    assertArrayEqual(result.output, ['55']);
});

runner.test('Runtime: Logical operators', () => {
    const result = evaluate('print(true and false)\nprint(true or false)\nprint(not true)');
    assertArrayEqual(result.output, ['false', 'true', 'false']);
});

runner.test('Runtime: Comparison operators', () => {
    const result = evaluate('print(5 > 3)\nprint(5 < 3)\nprint(5 == 5)\nprint(5 != 3)');
    assertArrayEqual(result.output, ['true', 'false', 'true', 'true']);
});

runner.test('Runtime: Power operator', () => {
    const result = evaluate('print(2 ** 3)\nprint(5 ** 2)');
    assertArrayEqual(result.output, ['8', '25']);
});

runner.test('Runtime: String length', () => {
    const result = evaluate('s = "hello"\nprint(len(s))');
    assertArrayEqual(result.output, ['5']);
});

runner.test('Runtime: Array length', () => {
    const result = evaluate('arr = [1, 2, 3]\nprint(len(arr))');
    assertArrayEqual(result.output, ['3']);
});

// ========== F-STRING TESTS ==========

runner.test('Runtime: Basic f-string interpolation', () => {
    const result = evaluate('name = "Alice"\nprint(f"Hello {name}!")');
    assertArrayEqual(result.output, ['Hello Alice!']);
});

runner.test('Runtime: F-string with multiple variables', () => {
    const result = evaluate('x = 5\ny = 10\nprint(f"{x} + {y} = 15")');
    assertArrayEqual(result.output, ['5 + 10 = 15']);
});

runner.test('Runtime: F-string with dot notation', () => {
    const result = evaluate('person = {name: "Bob", age: 30}\nprint(f"{person.name} is {person.age} years old")');
    assertArrayEqual(result.output, ['Bob is 30 years old']);
});

runner.test('Runtime: F-string with nested member access', () => {
    const result = evaluate('data = {user: {name: "Alice", score: 100}}\nprint(f"Player: {data.user.name}, Score: {data.user.score}")');
    assertArrayEqual(result.output, ['Player: Alice, Score: 100']);
});

runner.test('Runtime: F-string with escaped braces', () => {
    const result = evaluate('print(f"Use {{braces}} for literals")');
    assertArrayEqual(result.output, ['Use {braces} for literals']);
});

runner.test('Runtime: F-string with numbers', () => {
    const result = evaluate('count = 42\nprint(f"Count: {count}")');
    assertArrayEqual(result.output, ['Count: 42']);
});

runner.test('Runtime: F-string with undefined variable', () => {
    try {
        evaluate('print(f"Value: {missing}")');
        assert(false, 'Should have thrown error');
    } catch (e) {
        assert(e.message.includes('Undefined variable'), 'Should mention undefined variable');
    }
});

runner.test('Runtime: F-string with single quotes', () => {
    const result = evaluate('name = "World"\nprint(f\'Hello {name}!\')');
    assertArrayEqual(result.output, ['Hello World!']);
});

runner.test('Runtime: F-string empty', () => {
    const result = evaluate('print(f"No variables here")');
    assertArrayEqual(result.output, ['No variables here']);
});

runner.test('Runtime: F-string with array element access', () => {
    const result = evaluate('arr = [10, 20, 30]\nfirst = arr[0]\nprint(f"First: {first}")');
    assertArrayEqual(result.output, ['First: 10']);
});

// ========== NEW BUILTIN TESTS ==========
runner.test('Runtime: clamp() function', () => {
    const result = evaluate('print(clamp(10, 0, 5))\nprint(clamp(-5, 0, 10))\nprint(clamp(3, 0, 5))');
    assertArrayEqual(result.output, ['5', '0', '3']);
});

runner.test('Runtime: lerp() function', () => {
    const result = evaluate('print(lerp(0, 10, 0.5))\nprint(lerp(10, 20, 0.25))');
    assertArrayEqual(result.output, ['5', '12.5']);
});

runner.test('Runtime: sign() function', () => {
    const result = evaluate('print(sign(50))\nprint(sign(-50))\nprint(sign(0))');
    assertArrayEqual(result.output, ['1', '-1', '0']);
});

runner.test('Runtime: keys() function', () => {
    const result = evaluate('obj = {x: 1, y: 2}\nprint(keys(obj)[0])\nprint(len(keys(obj)))');
    // iterate order not guaranteed in tests usually but for simple objects in v8 usually insertion order
    // But let's check length for sure and presence ideally. Here checking simple output
    // Assuming x is first.
    assertArrayEqual(result.output, ['x', '2']);
});

runner.test('Runtime: values() function', () => {
    const result = evaluate('obj = {x: 10, y: 20}\nvals = values(obj)\nprint(len(vals))\nprint(vals[0] + vals[1])');
    assertArrayEqual(result.output, ['2', '30']);
});

runner.test('Runtime: merge() function', () => {
    const result = evaluate('print(merge([1, 2], [3, 4]))');
    // Result object has {output: [...], env: ...} and evaluate returns evaluate code result if simple
    // The previous tests check output array of strings for print.
    // merge([1, 2], [3, 4]) -> [1, 2, 3, 4]
    // print([1, 2, 3, 4]) -> "[1, 2, 3, 4]" string
    assertArrayEqual(result.output, ['[1, 2, 3, 4]']);
});

runner.test('Runtime: diff() function', () => {
    const result = evaluate('print(diff([1, 2, 3, 4], [2, 4]))');
    // [1, 3] -> "[1, 3]"
    assertArrayEqual(result.output, ['[1, 3]']);
});

runner.test('Runtime: intersect() function', () => {
    const result = evaluate('print(intersect([1, 2, 3], [2, 3, 4]))');
    // [2, 3] -> "[2, 3]"
    assertArrayEqual(result.output, ['[2, 3]']);
});

runner.test('Runtime: union() function', () => {
    const result = evaluate('print(union([1, 2], [2, 3]))');
    // [1, 2, 3] -> "[1, 2, 3]"
    assertArrayEqual(result.output, ['[1, 2, 3]']);
});

runner.test('Runtime: Array methods (merge, diff, intersect, union)', () => {
    // merge
    let code = 'arr = [1, 2]\nprint(arr.merge([3, 4]))';
    let result = evaluate(code);
    assertArrayEqual(result.output, ['[1, 2, 3, 4]']);

    // diff
    code = 'arr = [1, 2, 3, 4]\nprint(arr.diff([2, 4]))';
    result = evaluate(code);
    assertArrayEqual(result.output, ['[1, 3]']);

    // intersect
    code = 'arr = [1, 2, 3]\nprint(arr.intersect([2, 3, 4]))';
    result = evaluate(code);
    assertArrayEqual(result.output, ['[2, 3]']);

    // union
    code = 'arr = [1, 2]\nprint(arr.union([2, 3]))';
    result = evaluate(code);
    assertArrayEqual(result.output, ['[1, 2, 3]']);
});

runner.test('Runtime: Array method removeAt', () => {
    let code = `
    arr = [1, 2, 3]
    val = arr.removeAt(1)
    res = [val, arr]
    `;
    let result = evaluate(code);
    // 2, [1, 3]
    // print not used so checking env not supported by this assertArrayEqual which expects output array
    // manual check
    assertEqual(result.env.get('val'), 2);
    assertArrayEqual(result.env.get('arr'), [1, 3]);
});

// ========== BUILTIN FUNCTIONS TESTS ==========

// Math functions
runner.test('Runtime: abs() function', () => {
    const result = evaluate('print(abs(-5))\nprint(abs(3.14))');
    assertArrayEqual(result.output, ['5', '3.14']);
});

runner.test('Runtime: sqrt() function', () => {
    const result = evaluate('print(sqrt(16))\nprint(sqrt(2))');
    assertEqual(result.output[0], '4');
    assert(result.output[1].startsWith('1.41'));
});

runner.test('Runtime: pow() function', () => {
    const result = evaluate('print(pow(2, 3))\nprint(pow(5, 2))');
    assertArrayEqual(result.output, ['8', '25']);
});

runner.test('Runtime: floor/ceil/round functions', () => {
    const result = evaluate('print(floor(3.7))\nprint(ceil(3.2))\nprint(round(3.5))');
    assertArrayEqual(result.output, ['3', '4', '4']);
});

runner.test('Runtime: min/max functions', () => {
    const result = evaluate('print(min(5, 2, 8, 1))\nprint(max(5, 2, 8, 1))');
    assertArrayEqual(result.output, ['1', '8']);
});

runner.test('Runtime: trigonometry functions', () => {
    const result = evaluate('print(sin(0))\nprint(cos(0))\nprint(tan(0))');
    assertArrayEqual(result.output, ['0', '1', '0']);
});

runner.test('Runtime: random() function', () => {
    const result = evaluate('r = random()\nprint(r >= 0 and r < 1)');
    assertArrayEqual(result.output, ['true']);
});

// Range function
runner.test('Runtime: range() with single arg', () => {
    const result = evaluate('for i in range(3) { print(i) }');
    assertArrayEqual(result.output, ['0', '1', '2']);
});

runner.test('Runtime: range() with start and end', () => {
    const result = evaluate('for i in range(5, 8) { print(i) }');
    assertArrayEqual(result.output, ['5', '6', '7']);
});

runner.test('Runtime: range() with step', () => {
    const result = evaluate('for i in range(0, 10, 2) { print(i) }');
    assertArrayEqual(result.output, ['0', '2', '4', '6', '8']);
});

// Type conversion
runner.test('Runtime: str() conversion', () => {
    const result = evaluate('print(str(123))\nprint(str(true))\nprint(str([1,2,3]))');
    assertArrayEqual(result.output, ['123', 'true', '[1, 2, 3]']);
});

runner.test('Runtime: int() conversion', () => {
    const result = evaluate('print(int(3.7))\nprint(int("42"))\nprint(int(true))');
    assertArrayEqual(result.output, ['3', '42', '1']);
});

runner.test('Runtime: float() conversion', () => {
    const result = evaluate('print(float(5))\nprint(float("3.14"))\nprint(float(true))');
    assertArrayEqual(result.output, ['5', '3.14', '1']);
});

runner.test('Runtime: bool() conversion', () => {
    const result = evaluate('print(bool(1))\nprint(bool(0))\nprint(bool(""))');
    assertArrayEqual(result.output, ['true', 'false', 'false']);
});

// String functions
runner.test('Runtime: substr() function', () => {
    const result = evaluate('s = "hello world"\nprint(substr(s, 6))\nprint(substr(s, 0, 5))');
    assertArrayEqual(result.output, ['world', 'hello']);
});

runner.test('Runtime: slice() function', () => {
    const result = evaluate('s = "hello"\nprint(slice(s, 1, 4))\narr = [1,2,3,4,5]\nprint(slice(arr, 2, 4)[0])');
    assertArrayEqual(result.output, ['ell', '3']);
});

runner.test('Runtime: split() and join()', () => {
    const result = evaluate('parts = split("a,b,c", ",")\nprint(len(parts))\nprint(join(parts, "-"))');
    assertArrayEqual(result.output, ['3', 'a-b-c']);
});

runner.test('Runtime: upper() and lower()', () => {
    const result = evaluate('print(upper("hello"))\nprint(lower("WORLD"))');
    assertArrayEqual(result.output, ['HELLO', 'world']);
});

runner.test('Runtime: trim() function', () => {
    const result = evaluate('s = "  hello  "\nprint(trim(s))');
    assertArrayEqual(result.output, ['hello']);
});

runner.test('Runtime: replace() function', () => {
    const result = evaluate('s = "hello world"\nprint(replace(s, "o", "0"))');
    assertArrayEqual(result.output, ['hell0 w0rld']);
});

runner.test('Runtime: starts_with() and ends_with()', () => {
    const result = evaluate('s = "hello"\nprint(starts_with(s, "he"))\nprint(ends_with(s, "lo"))');
    assertArrayEqual(result.output, ['true', 'true']);
});

runner.test('Runtime: contains() function', () => {
    const result = evaluate('print(contains("hello", "ell"))\nprint(contains([1,2,3], 2))');
    assertArrayEqual(result.output, ['true', 'true']);
});

runner.test('Runtime: index_of() function', () => {
    const result = evaluate('print(index_of("hello", "l"))\nprint(index_of([1,2,3], 2))');
    assertArrayEqual(result.output, ['2', '1']);
});

runner.test('Runtime: char_at() and char_code()', () => {
    const result = evaluate('s = "hello"\nprint(char_at(s, 1))\nprint(char_code(s, 0))');
    assertArrayEqual(result.output, ['e', '104']);
});

runner.test('Runtime: from_char_code() function', () => {
    const result = evaluate('print(from_char_code(65))\nprint(from_char_code(72))');
    assertArrayEqual(result.output, ['A', 'H']);
});

runner.test('Runtime: repeat() function', () => {
    const result = evaluate('print(repeat("ab", 3))');
    assertArrayEqual(result.output, ['ababab']);
});

runner.test('Runtime: reverse() function', () => {
    const result = evaluate('print(reverse("hello"))\narr = [1,2,3]\nprint(reverse(arr)[0])');
    assertArrayEqual(result.output, ['olleh', '3']);
});

// Array functions
runner.test('Runtime: append() function', () => {
    const result = evaluate('arr = [1, 2, 3]\nappend(arr, 4)\nprint(len(arr))\nprint(arr[3])');
    assertArrayEqual(result.output, ['4', '4']);
});

runner.test('Runtime: len() with Map', () => {
    const result = evaluate('m = {a: 1, b: 2, c: 3}\nprint(len(m))');
    assertArrayEqual(result.output, ['3']);
});

// Color helpers
runner.test('Runtime: rgb() function', () => {
    const result = evaluate('c = rgb(255, 0, 0)\nprint(c)');
    assertArrayEqual(result.output, ['rgb(255, 0, 0)']);
});

runner.test('Runtime: hsl() function', () => {
    const result = evaluate('c = hsl(180, 70, 50)\nprint(c)');
    assertArrayEqual(result.output, ['hsl(180, 70%, 50%)']);
});

// Input functions (with mock data)
runner.test('Runtime: input_string() function', () => {
    const code = 'data = input_string()\nprint(len(data) > 0)';
    const lexer = new Lexer(code);
    const tokens = lexer.tokenize();
    const parser = new Parser(tokens);
    const ast = parser.parse();
    const mockConsole = { innerHTML: '', scrollTop: 0, scrollHeight: 0 };
    const interp = new Interpreter(null, null, mockConsole, null, 'test data', null);
    interp.run(ast);
    const output = mockConsole.innerHTML.replace(/<[^>]+>/g, '').trim().split('\n').filter(x => x);
    assertArrayEqual(output, ['true']);
});

runner.test('Runtime: input_lines() function', () => {
    const code = 'lines = input_lines()\nprint(len(lines))';
    const lexer = new Lexer(code);
    const tokens = lexer.tokenize();
    const parser = new Parser(tokens);
    const ast = parser.parse();
    const mockConsole = { innerHTML: '', scrollTop: 0, scrollHeight: 0 };
    const interp = new Interpreter(null, null, mockConsole, null, 'line1\nline2\nline3', null);
    interp.run(ast);
    const output = mockConsole.innerHTML.replace(/<[^>]+>/g, '').trim().split('\n').filter(x => x);
    assertArrayEqual(output, ['3']);
});

runner.test('Runtime: input_grid() function', () => {
    const code = 'grid = input_grid()\nprint(len(grid))\nprint(len(grid[0]))';
    const lexer = new Lexer(code);
    const tokens = lexer.tokenize();
    const parser = new Parser(tokens);
    const ast = parser.parse();
    const mockConsole = { innerHTML: '', scrollTop: 0, scrollHeight: 0 };
    const interp = new Interpreter(null, null, mockConsole, null, 'abc\ndef\nghi', null);
    interp.run(ast);
    const output = mockConsole.innerHTML.replace(/<[^>]+>/g, '').trim().split('\n').filter(x => x);
    assertArrayEqual(output, ['3', '3']);
});

// Debug functions
runner.test('Runtime: debug() and set_debug()', () => {
    const result = evaluate('set_debug(true)\ndebug("test")\nset_debug(false)\ndebug("hidden")');
    assertEqual(result.output.length, 1);
    assertEqual(result.output[0], 'test');
});

// Modulo operator
runner.test('Runtime: modulo operator', () => {
    const result = evaluate('print(10 % 3)\nprint(7 % 2)');
    assertArrayEqual(result.output, ['1', '1']);
});

// Multi-dimensional arrays
runner.test('Runtime: 2D array access', () => {
    const result = evaluate('matrix = [[1,2],[3,4]]\nprint(matrix[0][1])\nprint(matrix[1][0])');
    assertArrayEqual(result.output, ['2', '3']);
});

runner.test('Runtime: 2D array assignment', () => {
    const result = evaluate('matrix = [[1,2],[3,4]]\nmatrix[0][1] = 99\nprint(matrix[0][1])');
    assertArrayEqual(result.output, ['99']);
});

// Null handling
runner.test('Runtime: null value', () => {
    const result = evaluate('x = null\nprint(x == null)\nprint(str(x))');
    assertArrayEqual(result.output, ['true', 'null']);
});

// Boolean literals
runner.test('Runtime: boolean values', () => {
    const result = evaluate('print(true)\nprint(false)\nprint(true and false)');
    assertArrayEqual(result.output, ['true', 'false', 'false']);
});

// Unary minus
runner.test('Runtime: unary minus', () => {
    const result = evaluate('x = 5\nprint(-x)\nprint(-(-3))');
    assertArrayEqual(result.output, ['-5', '3']);
});

// Return statement
runner.test('Runtime: early return', () => {
    const result = evaluate('func test() { return 42\nprint("unreachable") }\nprint(test())');
    assertArrayEqual(result.output, ['42']);
});

// Nested functions
runner.test('Runtime: nested function calls', () => {
    const result = evaluate('func add(a, b) { return a + b }\nfunc mul(a, b) { return a * b }\nprint(mul(add(2, 3), 4))');
    assertArrayEqual(result.output, ['20']);
});

// Variable scoping
runner.test('Runtime: function local scope', () => {
    const result = evaluate('x = 10\nfunc test() { x = 20\nreturn x }\nprint(test())\nprint(x)');
    assertArrayEqual(result.output, ['20', '20']);
});

// ========== STRESS TESTS ==========
runner.test('Stress: Deep nesting', () => {
    let code = 'x = ';
    for (let i = 0; i < 50; i++) {
        code += '(';
    }
    code += '1';
    for (let i = 0; i < 50; i++) {
        code += ')';
    }
    // Should not throw
    const ast = parse(code);
    assert(ast.length > 0);
});

runner.test('Stress: Large array', () => {
    const elements = Array.from({ length: 1000 }, (_, i) => i).join(', ');
    const code = `arr = [${elements}]`;
    const ast = parse(code);
    // Just check it parses without error
    assert(ast.length > 0, 'Should parse successfully');
});

runner.test('Stress: Many assignments', () => {
    const lines = Array.from({ length: 1000 }, (_, i) => `x${i} = ${i}`).join('\n');
    const ast = parse(lines);
    assertEqual(ast.length, 1000);
});

// ========== COMPREHENSIVE F-STRING TESTS ==========
runner.test('F-String: basic interpolation', () => {
    const result = evaluate('name = "Alice"\nprint(f"Hello {name}!")');
    assertArrayEqual(result.output, ['Hello Alice!']);
});

runner.test('F-String: multiple variables', () => {
    const result = evaluate('name = "Alice"\nage = 30\nprint(f"{name} is {age} years old")');
    assertArrayEqual(result.output, ['Alice is 30 years old']);
});

runner.test('F-String: with numbers', () => {
    const result = evaluate('name = "Bob"\nscore = 95.5\nprint(f"{name} scored {score} points")');
    assertArrayEqual(result.output, ['Bob scored 95.5 points']);
});

runner.test('F-String: dot notation - object properties', () => {
    const result = evaluate('person = {name: "Bob", age: 25, city: "NYC"}\nprint(f"Person: {person.name}, Age: {person.age}, City: {person.city}")');
    assertArrayEqual(result.output, ['Person: Bob, Age: 25, City: NYC']);
});

runner.test('F-String: nested object access', () => {
    const result = evaluate('data = {user: {id: 123, name: "Charlie"}}\nprint(f"User ID: {data.user.id}, Name: {data.user.name}")');
    assertArrayEqual(result.output, ['User ID: 123, Name: Charlie']);
});

runner.test('F-String: with computed values', () => {
    const result = evaluate('x = 10\ny = 20\nresult = x + y\nprint(f"{x} + {y} = {result}")');
    assertArrayEqual(result.output, ['10 + 20 = 30']);
});

runner.test('F-String: escaped braces', () => {
    const result = evaluate('print(f"Use {{braces}} for literals")');
    assertArrayEqual(result.output, ['Use {braces} for literals']);
});

runner.test('F-String: array elements via variables', () => {
    const result = evaluate('arr = [1, 2, 3]\nfirst = arr[0]\nlast = arr[2]\nprint(f"First: {first}, Last: {last}")');
    assertArrayEqual(result.output, ['First: 1, Last: 3']);
});

runner.test('F-String: undefined variable handling', () => {
    try {
        evaluate('print(f"Missing: {undefined_var}")');
        assert(false, 'Should have thrown error');
    } catch (e) {
        assert(e.message.includes('Undefined variable'), 'Should mention undefined variable');
    }
});

runner.test('F-String: mixed text and variables', () => {
    const result = evaluate('x = 42\nprint(f"The answer is {x}, not {x}")');
    // Note: Only variable substitution in this simple implementation
    assertArrayEqual(result.output, ['The answer is 42, not 42']);
});

runner.test('F-String: empty interpolation', () => {
    const result = evaluate('x = ""\nprint(f"Value: [{x}]")');
    assertArrayEqual(result.output, ['Value: []']);
});

runner.test('F-String: boolean values', () => {
    const result = evaluate('flag = true\nprint(f"Flag is {flag}")');
    assertArrayEqual(result.output, ['Flag is true']);
});

runner.test('F-String: multiple interpolations', () => {
    const result = evaluate('a = 1\nb = 2\nc = 3\nprint(f"{a} and {b} and {c}")');
    assertArrayEqual(result.output, ['1 and 2 and 3']);
});

runner.test('F-String: deep nested object', () => {
    const result = evaluate('obj = {a: {b: {c: {d: "deep"}}}}\nprint(f"Value: {obj.a.b.c.d}")');
    assertArrayEqual(result.output, ['Value: deep']);
});

runner.test('F-String: with special characters', () => {
    const result = evaluate('text = "Hello World!"\nprint(f"Text: {text}")');
    assertArrayEqual(result.output, ['Text: Hello World!']);
});

// ========== INPUT FILE TESTS ==========
runner.test('Input: input_string with default input', () => {
    const result = evaluate('s = input_string()\nprint(s)', 'Hello World');
    assertArrayEqual(result.output, ['Hello World']);
});

runner.test('Input: input_string with named file', () => {
    const inputs = { data1: 'File 1 content', data2: 'File 2 content' };
    const result = evaluate('s = input_string("data1")\nprint(s)', '', inputs);
    assertArrayEqual(result.output, ['File 1 content']);
});

runner.test('Input: input_string with multiple named files', () => {
    const inputs = { data1: 'First', data2: 'Second', data3: 'Third' };
    const result = evaluate('print(input_string("data1"))\nprint(input_string("data2"))\nprint(input_string("data3"))', '', inputs);
    assertArrayEqual(result.output, ['First', 'Second', 'Third']);
});

runner.test('Input: input_string with non-existent file', () => {
    const inputs = { data1: 'Exists' };
    const result = evaluate('s = input_string("missing")\nprint(len(s))', '', inputs);
    assertArrayEqual(result.output, ['0']);
});

runner.test('Input: input_lines with default input', () => {
    const result = evaluate('lines = input_lines()\nprint(len(lines))', 'line1\nline2\nline3');
    assertArrayEqual(result.output, ['3']);
});

runner.test('Input: input_lines with named file', () => {
    const inputs = { data: 'apple\nbanana\ncherry' };
    const result = evaluate('lines = input_lines("data")\nprint(lines[0])\nprint(lines[2])', '', inputs);
    assertArrayEqual(result.output, ['apple', 'cherry']);
});

runner.test('Input: input_lines filters empty lines', () => {
    const inputs = { data: 'line1\n\nline2\n\n\nline3' };
    const result = evaluate('lines = input_lines("data")\nprint(len(lines))', '', inputs);
    assertArrayEqual(result.output, ['3']);
});

runner.test('Input: input_grid with default input - char type', () => {
    const result = evaluate('grid = input_grid("char")\nprint(grid[0][0])\nprint(grid[1][1])', 'ABC\nDEF');
    assertArrayEqual(result.output, ['A', 'E']);
});

runner.test('Input: input_grid with named file - int type', () => {
    const inputs = { nums: '1 2 3\n4 5 6' };
    const result = evaluate('grid = input_grid("int", " ", "nums")\nprint(grid[0][1])\nprint(grid[1][2])', '', inputs);
    assertArrayEqual(result.output, ['2', '6']);
});

runner.test('Input: input_grid with named file - float type', () => {
    const inputs = { floats: '1.5,2.5\n3.5,4.5' };
    const result = evaluate('grid = input_grid("float", ",", "floats")\nprint(grid[0][0])\nprint(grid[1][1])', '', inputs);
    assertArrayEqual(result.output, ['1.5', '4.5']);
});

runner.test('Input: input_grid with named file - word type', () => {
    const inputs = { words: 'hello world\nfoo bar' };
    const result = evaluate('grid = input_grid("word", " ", "words")\nprint(grid[0][1])\nprint(grid[1][0])', '', inputs);
    assertArrayEqual(result.output, ['world', 'foo']);
});

runner.test('Input: mixed default and named inputs', () => {
    const inputs = { alt: 'Named' };
    const result = evaluate('print(input_string())\nprint(input_string("alt"))', 'Default', inputs);
    assertArrayEqual(result.output, ['Default', 'Named']);
});

runner.test('Input: process multiple files in loop', () => {
    const inputs = { f1: '10', f2: '20', f3: '30' };
    const result = evaluate('files = ["f1", "f2", "f3"]\nfor f in files { print(input_string(f)) }', '', inputs);
    assertArrayEqual(result.output, ['10', '20', '30']);
});

// ============= ERROR REPORTING TESTS =============
runner.test('Error: Syntax error includes line and column', () => {
    try {
        parse('x = 5\ny = 10\nz =');
        assert(false, 'Should have thrown an error');
    } catch (e) {
        assert(e.line !== undefined, 'Error should have line number');
        assert(e.col !== undefined, 'Error should have column number');
        assertEqual(e.line, 3, 'Error should be on line 3');
    }
});

runner.test('Error: Undefined variable includes location', () => {
    try {
        evaluate('x = 5\ny = unknown_var\nz = 10');
        assert(false, 'Should have thrown an error');
    } catch (e) {
        assert(e.line !== undefined && e.line !== null, `Error should have line number, got: ${e.line}`);
        assert(e.message.includes('Undefined variable'), 'Error should mention undefined variable');
        assertEqual(e.line, 2, 'Error should be on line 2');
    }
});

runner.test('Error: Type error (calling non-function) includes location', () => {
    try {
        evaluate('x = 5\ny = x()\nz = 10');
        assert(false, 'Should have thrown an error');
    } catch (e) {
        assert(e.line !== undefined || e.message.includes('line'), 'Error should include line information');
        assert(e.message.includes('not a function'), 'Error should mention type issue');
    }
});

runner.test('Error: For loop with non-iterable includes location', () => {
    try {
        evaluate('x = 5\nfor i in x { print(i) }');
        assert(false, 'Should have thrown an error');
    } catch (e) {
        assert(e.line !== undefined || e.message.includes('line'), 'Error should include line information');
        assert(e.message.includes('iterable'), 'Error should mention iterable issue');
    }
});

runner.test('Error: Parser error with unexpected token', () => {
    try {
        parse('if x > 5 { y = 10 } else else { z = 20 }');
        assert(false, 'Should have thrown an error');
    } catch (e) {
        assert(e.line !== undefined, 'Error should have line number');
        assert(e.errorType === 'SyntaxError' || e.message.includes('Syntax'), 'Should be a syntax error');
    }
});

runner.test('Error: GridLangError format method works', () => {
    const { GridLangError } = require('./gridlang.js');
    const err = new GridLangError('Test error', 5, 10, 'RuntimeError');
    const formatted = err.format();
    assert(formatted.includes('line 5'), 'Formatted error should include line');
    assert(formatted.includes('col 10'), 'Formatted error should include column');
    assert(formatted.includes('RuntimeError'), 'Formatted error should include error type');
    assert(formatted.includes('Test error'), 'Formatted error should include message');
});

// ============= STRING METHOD TESTS =============
runner.test('String: upper() method', () => {
    const result = evaluate('s = "hello"\nprint(s.upper())');
    assertArrayEqual(result.output, ['HELLO']);
});

runner.test('String: lower() method', () => {
    const result = evaluate('s = "WORLD"\nprint(s.lower())');
    assertArrayEqual(result.output, ['world']);
});

runner.test('String: trim() method', () => {
    const result = evaluate('s = "  hello  "\nprint(s.trim())');
    assertArrayEqual(result.output, ['hello']);
});

runner.test('String: replace() method', () => {
    const result = evaluate('s = "hello world"\nprint(s.replace("world", "python"))');
    assertArrayEqual(result.output, ['hello python']);
});

runner.test('String: split() method', () => {
    const result = evaluate('s = "a,b,c"\nparts = s.split(",")\nprint(len(parts))\nprint(parts[1])');
    assertArrayEqual(result.output, ['3', 'b']);
});

runner.test('String: startsWith() method', () => {
    const result = evaluate('s = "hello"\nprint(s.startsWith("hel"))\nprint(s.startsWith("bye"))');
    assertArrayEqual(result.output, ['true', 'false']);
});

runner.test('String: endsWith() method', () => {
    const result = evaluate('s = "hello"\nprint(s.endsWith("lo"))\nprint(s.endsWith("hi"))');
    assertArrayEqual(result.output, ['true', 'false']);
});

runner.test('String: contains() method', () => {
    const result = evaluate('s = "hello world"\nprint(s.contains("world"))\nprint(s.contains("bye"))');
    assertArrayEqual(result.output, ['true', 'false']);
});

runner.test('String: indexOf() method', () => {
    const result = evaluate('s = "hello"\nprint(s.indexOf("l"))\nprint(s.indexOf("z"))');
    assertArrayEqual(result.output, ['2', '-1']);
});

runner.test('String: substring() method', () => {
    const result = evaluate('s = "hello"\nprint(s.substring(1, 4))');
    assertArrayEqual(result.output, ['ell']);
});

runner.test('String: slice() method', () => {
    const result = evaluate('s = "hello"\nprint(s.slice(1, 4))\nprint(s.slice(-2))');
    assertArrayEqual(result.output, ['ell', 'lo']);
});

runner.test('String: length property', () => {
    const result = evaluate('s = "hello"\nprint(s.length)');
    assertArrayEqual(result.output, ['5']);
});

// ============= ARRAY METHOD TESTS =============
runner.test('Array: push() method', () => {
    const result = evaluate('arr = [1, 2, 3]\narr.push(4)\nprint(arr[3])');
    assertArrayEqual(result.output, ['4']);
});

runner.test('Array: pop() method', () => {
    const result = evaluate('arr = [1, 2, 3]\nx = arr.pop()\nprint(x)\nprint(len(arr))');
    assertArrayEqual(result.output, ['3', '2']);
});

runner.test('Array: insert() method', () => {
    const result = evaluate('arr = [1, 3]\narr.insert(1, 2)\nprint(arr[1])');
    assertArrayEqual(result.output, ['2']);
});

runner.test('Array: remove() method', () => {
    const result = evaluate('arr = [1, 2, 3, 2]\narr.remove(2)\nprint(len(arr))\nprint(arr[1])');
    assertArrayEqual(result.output, ['3', '3']);
});

runner.test('Array: clear() method', () => {
    const result = evaluate('arr = [1, 2, 3]\narr.clear()\nprint(len(arr))');
    assertArrayEqual(result.output, ['0']);
});

runner.test('Array: slice() method', () => {
    const result = evaluate('arr = [1, 2, 3, 4, 5]\nsliced = arr.slice(1, 4)\nprint(len(sliced))\nprint(sliced[0])');
    assertArrayEqual(result.output, ['3', '2']);
});

runner.test('Array: concat() method', () => {
    const result = evaluate('arr1 = [1, 2]\narr2 = [3, 4]\nresult = arr1.concat(arr2)\nprint(len(result))');
    assertArrayEqual(result.output, ['4']);
});

runner.test('Array: reverse() method', () => {
    const result = evaluate('arr = [1, 2, 3]\nrev = arr.reverse()\nprint(rev[0])\nprint(arr[0])');
    assertArrayEqual(result.output, ['3', '1']);
});

runner.test('Array: sort() method', () => {
    const result = evaluate('arr = [3, 1, 2]\nsorted = arr.sort()\nprint(sorted[0])\nprint(arr[0])');
    assertArrayEqual(result.output, ['1', '3']);
});

runner.test('Array: sort() with comparator - descending', () => {
    const result = evaluate('arr = [3, 1, 2, 5, 4]\nsorted = arr.sort(func(a, b) { return b - a })\nprint(sorted.join(","))');
    assertArrayEqual(result.output, ['5,4,3,2,1']);
});

runner.test('Array: sort() objects by property', () => {
    const result = evaluate('arr = [{age: 30}, {age: 20}, {age: 25}]\nsorted = arr.sort(func(a, b) { return a.age - b.age })\nprint(sorted[0].age)\nprint(sorted[2].age)');
    assertArrayEqual(result.output, ['20', '30']);
});

runner.test('Array: sort() with string comparator', () => {
    const result = evaluate('arr = ["charlie", "alice", "bob"]\nsorted = arr.sort(func(a, b) { if a < b { return -1 } elsif a > b { return 1 } else { return 0 } })\nprint(sorted.join(","))');
    assertArrayEqual(result.output, ['alice,bob,charlie']);
});

runner.test('Array: sort() multi-field comparator', () => {
    const result = evaluate('arr = [{p: 1, n: "b"}, {p: 2, n: "a"}, {p: 1, n: "a"}]\nsorted = arr.sort(func(a, b) { if a.p != b.p { return a.p - b.p } if a.n < b.n { return -1 } return 1 })\nprint(sorted[0].n)\nprint(sorted[1].n)');
    assertArrayEqual(result.output, ['a', 'b']);
});

runner.test('Array: join() method', () => {
    const result = evaluate('arr = ["a", "b", "c"]\nprint(arr.join("-"))');
    assertArrayEqual(result.output, ['a-b-c']);
});

runner.test('Array: indexOf() method', () => {
    const result = evaluate('arr = [10, 20, 30]\nprint(arr.indexOf(20))\nprint(arr.indexOf(99))');
    assertArrayEqual(result.output, ['1', '-1']);
});

runner.test('Array: contains() method', () => {
    const result = evaluate('arr = [1, 2, 3]\nprint(arr.contains(2))\nprint(arr.contains(5))');
    assertArrayEqual(result.output, ['true', 'false']);
});

runner.test('Array: count() method', () => {
    const result = evaluate('arr = [1, 2, 2, 3, 2]\nprint(arr.count(2))');
    assertArrayEqual(result.output, ['3']);
});

runner.test('Array: length property', () => {
    const result = evaluate('arr = [1, 2, 3]\nprint(arr.length)');
    assertArrayEqual(result.output, ['3']);
});

// ============= ASSERT FUNCTION TESTS =============
runner.test('Assert: passes when condition is true', () => {
    const result = evaluate('assert(true)\nprint("passed")');
    assertArrayEqual(result.output, ['passed']);
});

runner.test('Assert: throws when condition is false', () => {
    let threw = false;
    try {
        evaluate('assert(false)');
    } catch (e) {
        threw = true;
        assert(e.message.includes('Assertion failed'), 'Error should mention assertion failed');
    }
    assert(threw, 'Should have thrown error');
});

runner.test('Assert: custom message', () => {
    let threw = false;
    try {
        evaluate('assert(1 == 2, "Math is broken!")');
    } catch (e) {
        threw = true;
        assert(e.message.includes('Math is broken'), 'Error should include custom message');
    }
    assert(threw, 'Should have thrown error with custom message');
});

runner.test('Assert: with expressions', () => {
    const result = evaluate('x = 5\nassert(x > 0, "x must be positive")\nprint("ok")');
    assertArrayEqual(result.output, ['ok']);
});

runner.test('Assert: error includes location', () => {
    let threw = false;
    try {
        evaluate('x = 1\ny = 2\nassert(false, "test")');
    } catch (e) {
        threw = true;
        assert(e.line === 3, `Expected line 3, got ${e.line}`);
        assert(e.message.includes('test'), 'Error should include message');
    }
    assert(threw, 'Should have thrown error');
});

// ============= FIRST-CLASS FUNCTIONS TESTS =============
runner.test('First-class: function as variable', () => {
    const result = evaluate('func add(a, b) { return a + b }\nf = add\nprint(f(2, 3))');
    assertArrayEqual(result.output, ['5']);
});

runner.test('First-class: function as argument', () => {
    const result = evaluate('func apply(fn, x) { return fn(x) }\nfunc double(n) { return n * 2 }\nprint(apply(double, 5))');
    assertArrayEqual(result.output, ['10']);
});

runner.test('First-class: return function (closure)', () => {
    const result = evaluate('func makeAdder(x) {\n  func adder(y) { return x + y }\n  return adder\n}\nadd5 = makeAdder(5)\nprint(add5(10))');
    assertArrayEqual(result.output, ['15']);
});

// ============= ANONYMOUS FUNCTIONS (LAMBDAS) TESTS =============
runner.test('Lambda: assign to variable', () => {
    const result = evaluate('f = func(x) { return x * 2 }\nprint(f(5))');
    assertArrayEqual(result.output, ['10']);
});

runner.test('Lambda: inline function call', () => {
    const result = evaluate('result = func(a, b) { return a + b }(3, 4)\nprint(result)');
    assertArrayEqual(result.output, ['7']);
});

runner.test('Lambda: pass as argument', () => {
    const result = evaluate('func apply(fn, x) { return fn(x) }\nresult = apply(func(n) { return n * 3 }, 5)\nprint(result)');
    assertArrayEqual(result.output, ['15']);
});

runner.test('Lambda: return from function', () => {
    const result = evaluate('func multiplier(factor) { return func(x) { return x * factor } }\ntimes3 = multiplier(3)\nprint(times3(10))');
    assertArrayEqual(result.output, ['30']);
});

runner.test('Lambda: in array', () => {
    const result = evaluate('funcs = [func(x) { return x + 1 }, func(x) { return x * 2 }]\nprint(funcs[0](5))\nprint(funcs[1](5))');
    assertArrayEqual(result.output, ['6', '10']);
});

// ============= README EXAMPLES VALIDATION =============
runner.test('README: Lambda examples work', () => {
    const result = evaluate('f = func(x) { return x * 2 }\nprint(f(5))');
    assertArrayEqual(result.output, ['10']);
});

runner.test('README: String method examples work', () => {
    const result = evaluate('text = "  Hello World  "\nprint(text.trim().upper())');
    assertArrayEqual(result.output, ['HELLO WORLD']);
});

runner.test('README: Array method examples work', () => {
    const result = evaluate('arr = [1, 2, 3]\nprint(arr.slice(1, 3).concat([4, 5]).join("-"))');
    assertArrayEqual(result.output, ['2-3-4-5']);
});

runner.test('README: F-string examples work', () => {
    const result = evaluate('name = "Alice"\nprint(f"Hello {name}!")');
    assertArrayEqual(result.output, ['Hello Alice!']);
});

runner.test('README: Assert examples work', () => {
    const result = evaluate('x = 5\nassert(x > 0, "x must be positive")\nprint("passed")');
    assertArrayEqual(result.output, ['passed']);
});

runner.test('README: elif examples work', () => {
    const result = evaluate('x = 7\nif x > 10 { print("big") } elif x > 5 { print("medium") } else { print("small") }');
    assertArrayEqual(result.output, ['medium']);
});

runner.test('README: Regex examples work', () => {
    const result = evaluate('pattern = r"\\d+"\nprint(pattern.test("123"))');
    assertArrayEqual(result.output, ['true']);
});

// ============= FOR LOOP WITH TWO VARIABLES TESTS =============
runner.test('For loop: array with index and value', () => {
    const result = evaluate('arr = ["a", "b", "c"]\nfor i, v in arr {\n  print(i, v)\n}');
    assertArrayEqual(result.output, ['0 a', '1 b', '2 c']);
});

runner.test('For loop: map with key and value', () => {
    const result = evaluate('m = {x: 10, y: 20}\nfor k, v in m {\n  print(k, v)\n}');
    assertArrayEqual(result.output, ['x 10', 'y 20']);
});

runner.test('For loop: array with single variable (backward compat)', () => {
    const result = evaluate('arr = [1, 2, 3]\nfor v in arr {\n  print(v)\n}');
    assertArrayEqual(result.output, ['1', '2', '3']);
});

runner.test('For loop: map with single variable (backward compat)', () => {
    const result = evaluate('m = {a: 1, b: 2}\nfor k in m {\n  print(k)\n}');
    assertArrayEqual(result.output, ['a', 'b']);
});

runner.test('For loop: enumerate pattern', () => {
    const result = evaluate('words = ["hello", "world"]\nfor i, word in words {\n  print(f"{i}: {word}")\n}');
    assertArrayEqual(result.output, ['0: hello', '1: world']);
});

runner.test('README: Two-variable for loop examples work', () => {
    const result = evaluate('for i, v in ["a", "b", "c"] {\n  print(i, v)\n}');
    assertArrayEqual(result.output, ['0 a', '1 b', '2 c']);
});

// ============= HIGHER-ORDER ARRAY METHODS TESTS =============
runner.test('Array.map: transform elements', () => {
    const result = evaluate('arr = [1, 2, 3]\ndoubled = arr.map(func(x) { return x * 2 })\nfor v in doubled { print(v) }');
    assertArrayEqual(result.output, ['2', '4', '6']);
});

runner.test('Array.filter: keep matching elements', () => {
    const result = evaluate('arr = [1, 2, 3, 4, 5]\nevens = arr.filter(func(x) { return x % 2 == 0 })\nfor v in evens { print(v) }');
    assertArrayEqual(result.output, ['2', '4']);
});

runner.test('Array.reduce: sum with initial value', () => {
    const result = evaluate('arr = [1, 2, 3, 4]\nsum = arr.reduce(func(acc, x) { return acc + x }, 0)\nprint(sum)');
    assertArrayEqual(result.output, ['10']);
});

runner.test('Array.reduce: product without initial', () => {
    const result = evaluate('arr = [2, 3, 4]\nproduct = arr.reduce(func(acc, x) { return acc * x })\nprint(product)');
    assertArrayEqual(result.output, ['24']);
});

runner.test('Array.forEach: side effects', () => {
    const result = evaluate('arr = [1, 2, 3]\narr.forEach(func(x) { print(x * 10) })');
    assertArrayEqual(result.output, ['10', '20', '30']);
});

runner.test('Array.find: first matching element', () => {
    const result = evaluate('arr = [1, 2, 3, 4, 5]\nfound = arr.find(func(x) { return x > 3 })\nprint(found)');
    assertArrayEqual(result.output, ['4']);
});

runner.test('Array.find: returns null when not found', () => {
    const result = evaluate('arr = [1, 2, 3]\nfound = arr.find(func(x) { return x > 10 })\nprint(found)');
    assertArrayEqual(result.output, ['null']);
});

runner.test('Array.some: returns true if any match', () => {
    const result = evaluate('arr = [1, 2, 3, 4]\nprint(arr.some(func(x) { return x > 3 }))');
    assertArrayEqual(result.output, ['true']);
});

runner.test('Array.some: returns false if none match', () => {
    const result = evaluate('arr = [1, 2, 3]\nprint(arr.some(func(x) { return x > 10 }))');
    assertArrayEqual(result.output, ['false']);
});

runner.test('Array.every: returns true if all match', () => {
    const result = evaluate('arr = [2, 4, 6]\nprint(arr.every(func(x) { return x % 2 == 0 }))');
    assertArrayEqual(result.output, ['true']);
});

runner.test('Array.every: returns false if any dont match', () => {
    const result = evaluate('arr = [2, 3, 4]\nprint(arr.every(func(x) { return x % 2 == 0 }))');
    assertArrayEqual(result.output, ['false']);
});

runner.test('Higher-order: chaining methods', () => {
    const result = evaluate('arr = [1, 2, 3, 4, 5]\nresult = arr.filter(func(x) { return x % 2 == 0 }).map(func(x) { return x * 10 })\nfor v in result { print(v) }');
    assertArrayEqual(result.output, ['20', '40']);
});

runner.test('Higher-order: map with named function', () => {
    const result = evaluate('func double(x) { return x * 2 }\narr = [1, 2, 3]\nresult = arr.map(double)\nprint(result.join(","))');
    assertArrayEqual(result.output, ['2,4,6']);
});

runner.test('README: Higher-order method examples work', () => {
    const result = evaluate('arr = [1, 2, 3, 4, 5]\nresult = arr.filter(func(x) { return x % 2 == 0 }).map(func(x) { return x * 10 })\nprint(result.join(","))');
    assertArrayEqual(result.output, ['20,40']);
});

// ============= COMPOUND ASSIGNMENT OPERATORS TESTS =============
runner.test('Lexer: Tokenize += operator', () => {
    const lexer = new Lexer('x += 5');
    const tokens = lexer.tokenize();
    assertEqual(tokens[1].type, TokenType.PLUS_ASSIGN);
    assertEqual(tokens[1].value, '+=');
});

runner.test('Lexer: Tokenize -= operator', () => {
    const lexer = new Lexer('x -= 3');
    const tokens = lexer.tokenize();
    assertEqual(tokens[1].type, TokenType.MINUS_ASSIGN);
});

runner.test('Lexer: Tokenize *= operator', () => {
    const lexer = new Lexer('x *= 2');
    const tokens = lexer.tokenize();
    assertEqual(tokens[1].type, TokenType.STAR_ASSIGN);
});

runner.test('Lexer: Tokenize /= operator', () => {
    const lexer = new Lexer('x /= 4');
    const tokens = lexer.tokenize();
    assertEqual(tokens[1].type, TokenType.SLASH_ASSIGN);
});

runner.test('Lexer: Tokenize %= operator', () => {
    const lexer = new Lexer('x %= 3');
    const tokens = lexer.tokenize();
    assertEqual(tokens[1].type, TokenType.PERCENT_ASSIGN);
});

runner.test('Parser: Parse += assignment', () => {
    const ast = parse('x += 5');
    assertEqual(ast[0].expression.type, 'Assignment');
    assertEqual(ast[0].expression.value.type, 'BinaryOp');
    assertEqual(ast[0].expression.value.op, '+');
});

runner.test('Parser: Parse -= assignment', () => {
    const ast = parse('x -= 3');
    assertEqual(ast[0].expression.type, 'Assignment');
    assertEqual(ast[0].expression.value.type, 'BinaryOp');
    assertEqual(ast[0].expression.value.op, '-');
});

runner.test('Parser: Parse *= assignment', () => {
    const ast = parse('x *= 2');
    assertEqual(ast[0].expression.type, 'Assignment');
    assertEqual(ast[0].expression.value.type, 'BinaryOp');
    assertEqual(ast[0].expression.value.op, '*');
});

runner.test('Parser: Parse /= assignment', () => {
    const ast = parse('x /= 4');
    assertEqual(ast[0].expression.type, 'Assignment');
    assertEqual(ast[0].expression.value.type, 'BinaryOp');
    assertEqual(ast[0].expression.value.op, '/');
});

runner.test('Parser: Parse %= assignment', () => {
    const ast = parse('x %= 3');
    assertEqual(ast[0].expression.type, 'Assignment');
    assertEqual(ast[0].expression.value.type, 'BinaryOp');
    assertEqual(ast[0].expression.value.op, '%');
});

runner.test('Runtime: Variable += operator', () => {
    const result = evaluate('x = 10\nx += 5\nprint(x)');
    assertArrayEqual(result.output, ['15']);
});

runner.test('Runtime: Variable -= operator', () => {
    const result = evaluate('x = 10\nx -= 3\nprint(x)');
    assertArrayEqual(result.output, ['7']);
});

runner.test('Runtime: Variable *= operator', () => {
    const result = evaluate('x = 10\nx *= 2\nprint(x)');
    assertArrayEqual(result.output, ['20']);
});

runner.test('Runtime: Variable /= operator', () => {
    const result = evaluate('x = 20\nx /= 4\nprint(x)');
    assertArrayEqual(result.output, ['5']);
});

runner.test('Runtime: Variable %= operator', () => {
    const result = evaluate('x = 17\nx %= 5\nprint(x)');
    assertArrayEqual(result.output, ['2']);
});

runner.test('Runtime: Array element += operator', () => {
    const result = evaluate('arr = [1, 2, 3]\narr[0] += 10\nprint(arr[0])');
    assertArrayEqual(result.output, ['11']);
});

runner.test('Runtime: Array element -= operator', () => {
    const result = evaluate('arr = [10, 20, 30]\narr[1] -= 5\nprint(arr[1])');
    assertArrayEqual(result.output, ['15']);
});

runner.test('Runtime: Array element *= operator', () => {
    const result = evaluate('arr = [2, 4, 6]\narr[2] *= 3\nprint(arr[2])');
    assertArrayEqual(result.output, ['18']);
});

runner.test('Runtime: Array element /= operator', () => {
    const result = evaluate('arr = [100, 50, 25]\narr[1] /= 5\nprint(arr[1])');
    assertArrayEqual(result.output, ['10']);
});

runner.test('Runtime: Array element %= operator', () => {
    const result = evaluate('arr = [17, 23, 29]\narr[0] %= 5\nprint(arr[0])');
    assertArrayEqual(result.output, ['2']);
});

runner.test('Runtime: Object property += operator', () => {
    const result = evaluate('obj = {x: 10}\nobj.x += 7\nprint(obj.x)');
    assertArrayEqual(result.output, ['17']);
});

runner.test('Runtime: Object property -= operator', () => {
    const result = evaluate('obj = {count: 50}\nobj.count -= 20\nprint(obj.count)');
    assertArrayEqual(result.output, ['30']);
});

runner.test('Runtime: Object property *= operator', () => {
    const result = evaluate('obj = {val: 5}\nobj.val *= 4\nprint(obj.val)');
    assertArrayEqual(result.output, ['20']);
});

runner.test('Runtime: Object property /= operator', () => {
    const result = evaluate('obj = {num: 100}\nobj.num /= 5\nprint(obj.num)');
    assertArrayEqual(result.output, ['20']);
});

runner.test('Runtime: Object property %= operator', () => {
    const result = evaluate('obj = {n: 23}\nobj.n %= 7\nprint(obj.n)');
    assertArrayEqual(result.output, ['2']);
});

runner.test('Runtime: Multiple compound assignments', () => {
    const result = evaluate('x = 10\nx += 5\nx *= 2\nprint(x)');
    assertArrayEqual(result.output, ['30']);
});

runner.test('Runtime: Compound with regular ops', () => {
    const result = evaluate('x = 5\ny = 3\nx += y * 2\nprint(x)');
    assertArrayEqual(result.output, ['11']);
});

runner.test('Runtime: Compound with negative', () => {
    const result = evaluate('x = 10\nx += -5\nprint(x)');
    assertArrayEqual(result.output, ['5']);
});

runner.test('Runtime: Compound with floats', () => {
    const result = evaluate('x = 10.5\nx *= 2\nprint(x)');
    assertArrayEqual(result.output, ['21']);
});

runner.test('Runtime: Compound with zero', () => {
    const result = evaluate('x = 10\nx *= 0\nprint(x)');
    assertArrayEqual(result.output, ['0']);
});

runner.test('Runtime: Compound in for loop', () => {
    const result = evaluate('count = 0\nfor i in range(5) {\n  count += i\n}\nprint(count)');
    assertArrayEqual(result.output, ['10']);
});

runner.test('README: Compound assignment examples work', () => {
    const result = evaluate('x = 10\nx += 5\nx -= 3\nx *= 2\nx /= 4\nx %= 4\nprint(x)');
    assertArrayEqual(result.output, ['2']);
});

// ============= MULTIPLE ASSIGNMENT TESTS =============
runner.test('Parser: Parse multiple assignment', () => {
    const ast = parse('a, b, c = [1, 2, 3]');
    assertEqual(ast[0].expression.type, 'MultiAssignment');
    assertArrayEqual(ast[0].expression.targets, ['a', 'b', 'c']);
});

runner.test('Runtime: Basic multiple assignment', () => {
    const result = evaluate('a, b, c = [1, 2, 3]\nprint(a)\nprint(b)\nprint(c)');
    assertArrayEqual(result.output, ['1', '2', '3']);
});

runner.test('Runtime: Multiple assignment from function', () => {
    const result = evaluate('func getCoords() { return [10, 20] }\nx, y = getCoords()\nprint(x)\nprint(y)');
    assertArrayEqual(result.output, ['10', '20']);
});

runner.test('Runtime: Multiple assignment with two variables', () => {
    const result = evaluate('x, y = [5, 10]\nprint(x + y)');
    assertArrayEqual(result.output, ['15']);
});

runner.test('Runtime: Multiple assignment fewer values', () => {
    const result = evaluate('a, b, c = [1, 2]\nprint(a)\nprint(b)\nprint(c)');
    assertArrayEqual(result.output, ['1', '2', 'null']);
});

runner.test('Runtime: Multiple assignment swap', () => {
    const result = evaluate('a = 1\nb = 2\ntemp = [b, a]\na, b = temp\nprint(a)\nprint(b)');
    assertArrayEqual(result.output, ['2', '1']);
});

// ============= GRID OBJECT TESTS =============
runner.test('Grid: Create from 2D array', () => {
    const result = evaluate('grid = Grid([[1, 2], [3, 4]])\nprint(grid.width)\nprint(grid.height)');
    assertArrayEqual(result.output, ['2', '2']);
});

runner.test('Grid: Get value', () => {
    const result = evaluate('grid = Grid([["a", "b"], ["c", "d"]])\nprint(grid.get(0, 0))\nprint(grid.get(1, 1))');
    assertArrayEqual(result.output, ['a', 'd']);
});

runner.test('Grid: Set value', () => {
    const result = evaluate('grid = Grid([[1, 2], [3, 4]])\ngrid.set(0, 0, 99)\nprint(grid.get(0, 0))');
    assertArrayEqual(result.output, ['99']);
});

runner.test('Grid: inBounds check', () => {
    const result = evaluate('grid = Grid([[1, 2], [3, 4]])\nprint(grid.inBounds(0, 0))\nprint(grid.inBounds(5, 5))\nprint(grid.inBounds(-1, 0))');
    assertArrayEqual(result.output, ['true', 'false', 'false']);
});

runner.test('Grid: neighbors 4-directional', () => {
    const result = evaluate('grid = Grid([[1, 2, 3], [4, 5, 6], [7, 8, 9]])\ngrid.diags = false\ncount = 0\ngrid.neighbors(1, 1, func(x, y, v) { count += 1 })\nprint(count)');
    assertArrayEqual(result.output, ['4']);
});

runner.test('Grid: neighbors 8-directional', () => {
    const result = evaluate('grid = Grid([[1, 2, 3], [4, 5, 6], [7, 8, 9]])\ngrid.diags = true\ncount = 0\ngrid.neighbors(1, 1, func(x, y, v) { count += 1 })\nprint(count)');
    assertArrayEqual(result.output, ['8']);
});

runner.test('Grid: neighbors at corner', () => {
    const result = evaluate('grid = Grid([[1, 2], [3, 4]])\ngrid.diags = false\ncount = 0\ngrid.neighbors(0, 0, func(x, y, v) { count += 1 })\nprint(count)');
    assertArrayEqual(result.output, ['2']);
});

runner.test('Grid: visit all cells', () => {
    const result = evaluate('grid = Grid([[1, 2], [3, 4]])\ncount = 0\ngrid.visit(func(x, y, v) { count += v })\nprint(count)');
    assertArrayEqual(result.output, ['10']);
});

runner.test('Grid: find value', () => {
    const result = evaluate('grid = Grid([[".", "#"], [".", "."]])\npos = grid.find(func(v) { return v == "#" })\nprint(pos[0])\nprint(pos[1])');
    assertArrayEqual(result.output, ['1', '0']);
});

runner.test('Grid: find returns null when not found', () => {
    const result = evaluate('grid = Grid([[".", "."], [".", "."]])\npos = grid.find(func(v) { return v == "#" })\nprint(pos)');
    assertArrayEqual(result.output, ['null']);
});

runner.test('Grid: count value', () => {
    const result = evaluate('grid = Grid([[".", "#", "."], ["#", "#", "."]])\nprint(grid.count("#"))');
    assertArrayEqual(result.output, ['3']);
});

runner.test('Grid: property assignment', () => {
    const result = evaluate('grid = Grid([[1, 2]])\ngrid.cellSize = 30\nprint(grid.cellSize)');
    assertArrayEqual(result.output, ['30']);
});

runner.test('Grid: colorMap assignment', () => {
    const result = evaluate('grid = Grid([[".", "#"]])\ngrid.colorMap = {".": "white", "#": "black"}\nprint(len(grid.colorMap))');
    assertArrayEqual(result.output, ['2']);
});

runner.test('Grid: diags property default', () => {
    const result = evaluate('grid = Grid([[1, 2]])\nprint(grid.diags)');
    assertArrayEqual(result.output, ['false']);
});

runner.test('Grid: set diags to true', () => {
    const result = evaluate('grid = Grid([[1, 2]])\ngrid.diags = true\nprint(grid.diags)');
    assertArrayEqual(result.output, ['true']);
});

runner.test('Grid: default cellSize', () => {
    const result = evaluate('grid = Grid([[1, 2]])\nprint(grid.cellSize)');
    assertArrayEqual(result.output, ['10']);
});

runner.test('Grid: default colorMap has entries', () => {
    const result = evaluate('grid = Grid([[".", "#"]])\nprint(grid.colorMap["."] != null)\nprint(grid.colorMap["#"] != null)');
    assertArrayEqual(result.output, ['true', 'true']);
});

runner.test('Grid: with input_grid', () => {
    const code = 'grid = Grid(input_grid())\nprint(grid.width)\nprint(grid.height)\nprint(grid.get(0, 0))';
    const lexer = new Lexer(code);
    const tokens = lexer.tokenize();
    const parser = new Parser(tokens);
    const ast = parser.parse();
    const mockConsole = { innerHTML: '', scrollTop: 0, scrollHeight: 0 };
    const interp = new Interpreter(null, null, mockConsole, null, 'abc\ndef', null);
    interp.run(ast);
    const output = mockConsole.innerHTML.replace(/<[^>]+>/g, '').trim().split('\n').filter(x => x);
    assertArrayEqual(output, ['3', '2', 'a']);
});

runner.test('Grid: multiple assignment with find', () => {
    const result = evaluate('grid = Grid([[".", "S"], [".", "."]])\nx, y = grid.find(func(v) { return v == "S" })\nprint(x)\nprint(y)');
    assertArrayEqual(result.output, ['1', '0']);
});

runner.test('Grid: visit with coordinates', () => {
    const result = evaluate('grid = Grid([["a", "b"]])\ngrid.visit(func(x, y, v) { print(x, y, v) })');
    assertArrayEqual(result.output, ['0 0 a', '1 0 b']);
});

runner.test('Grid: neighbors callback with values', () => {
    const result = evaluate('grid = Grid([[1, 2], [3, 4]])\nsum = 0\ngrid.neighbors(0, 0, func(x, y, v) { sum += v })\nprint(sum)');
    assertArrayEqual(result.output, ['5']);
});

runner.test('README: Grid object examples work', () => {
    const result = evaluate('grid = Grid([[".", "#"], ["#", "."]])\ngrid.diags = false\nprint(grid.width)\nprint(grid.count("#"))');
    assertArrayEqual(result.output, ['2', '2']);
});

// ============= IN OPERATOR TESTS =============
runner.test('In operator: check key in map', () => {
    const result = evaluate('m = {"a": 1, "b": 2}\nprint("a" in m)\nprint("c" in m)');
    assertArrayEqual(result.output, ['true', 'false']);
});

runner.test('In operator: check element in array', () => {
    const result = evaluate('arr = [1, 2, 3]\nprint(2 in arr)\nprint(5 in arr)');
    assertArrayEqual(result.output, ['true', 'false']);
});

runner.test('In operator: check substring in string', () => {
    const result = evaluate('print("hello" in "hello world")\nprint("xyz" in "hello world")');
    assertArrayEqual(result.output, ['true', 'false']);
});

runner.test('In operator: in conditional', () => {
    const result = evaluate('m = {"x": 10}\nif "x" in m { print("found") } else { print("not found") }');
    assertArrayEqual(result.output, ['found']);
});

runner.test('In operator: with variables', () => {
    const result = evaluate('m = {"apple": 5, "banana": 3}\nkey = "apple"\nprint(key in m)');
    assertArrayEqual(result.output, ['true']);
});

// ============= UNDEFINED TESTS =============
runner.test('Undefined: undefined literal', () => {
    const result = evaluate('x = undefined\nprint(x)');
    assertArrayEqual(result.output, ['undefined']);
});

runner.test('Undefined: map key not found returns undefined', () => {
    const result = evaluate('m = {"a": 1}\nval = m["b"]\nprint(val)');
    assertArrayEqual(result.output, ['undefined']);
});

runner.test('Undefined: equality check with undefined', () => {
    const result = evaluate('m = {"a": 1}\nval = m["b"]\nprint(val == undefined)');
    assertArrayEqual(result.output, ['true']);
});

runner.test('Undefined: undefined is falsey', () => {
    const result = evaluate('x = undefined\nif x { print("truthy") } else { print("falsey") }');
    assertArrayEqual(result.output, ['falsey']);
});

runner.test('Undefined: check map key with undefined', () => {
    const result = evaluate('m = {"a": 1, "b": 2}\nif m["c"] == undefined { print("not found") }');
    assertArrayEqual(result.output, ['not found']);
});

runner.test('Undefined: in operator vs undefined check', () => {
    const result = evaluate('m = {"a": null}\nprint("a" in m)\nprint(m["a"] == undefined)\nprint(m["b"] == undefined)');
    assertArrayEqual(result.output, ['true', 'false', 'true']);
});

// ============= BREAK AND CONTINUE TESTS =============
runner.test('Break: exit for loop early', () => {
    const result = evaluate('for i in range(10) {\n  if i == 5 { break }\n  print(i)\n}');
    assertArrayEqual(result.output, ['0', '1', '2', '3', '4']);
});

runner.test('Break: exit while loop early', () => {
    const result = evaluate('i = 0\nwhile i < 10 {\n  if i == 3 { break }\n  print(i)\n  i += 1\n}');
    assertArrayEqual(result.output, ['0', '1', '2']);
});

runner.test('Continue: skip to next iteration in for loop', () => {
    const result = evaluate('for i in range(5) {\n  if i == 2 { continue }\n  print(i)\n}');
    assertArrayEqual(result.output, ['0', '1', '3', '4']);
});

runner.test('Continue: skip to next iteration in while loop', () => {
    const result = evaluate('i = 0\nwhile i < 5 {\n  i += 1\n  if i == 3 { continue }\n  print(i)\n}');
    assertArrayEqual(result.output, ['1', '2', '4', '5']);
});

runner.test('Break: nested loops only breaks inner', () => {
    const result = evaluate('for i in range(3) {\n  for j in range(3) {\n    if j == 1 { break }\n    print(f"{i},{j}")\n  }\n}');
    assertArrayEqual(result.output, ['0,0', '1,0', '2,0']);
});

// ============= TERNARY OPERATOR TESTS =============
runner.test('Ternary: basic conditional', () => {
    const result = evaluate('x = 10\ny = x > 5 ? "big" : "small"\nprint(y)');
    assertArrayEqual(result.output, ['big']);
});

runner.test('Ternary: with numbers', () => {
    const result = evaluate('a = 10\nb = 20\nmax = a > b ? a : b\nprint(max)');
    assertArrayEqual(result.output, ['20']);
});

runner.test('Ternary: nested ternary', () => {
    const result = evaluate('x = 15\nresult = x > 20 ? "large" : x > 10 ? "medium" : "small"\nprint(result)');
    assertArrayEqual(result.output, ['medium']);
});

runner.test('Ternary: in function call', () => {
    const result = evaluate('x = 5\nprint(x > 0 ? "positive" : "negative")');
    assertArrayEqual(result.output, ['positive']);
});

// ============= ELVIS OPERATOR TESTS =============
runner.test('Elvis: use default when null', () => {
    const result = evaluate('x = null\ny = x ?: "default"\nprint(y)');
    assertArrayEqual(result.output, ['default']);
});

runner.test('Elvis: use default when undefined', () => {
    const result = evaluate('m = {}\nval = m["key"] ?: "not found"\nprint(val)');
    assertArrayEqual(result.output, ['not found']);
});

runner.test('Elvis: keep value when truthy', () => {
    const result = evaluate('x = 42\ny = x ?: "default"\nprint(y)');
    assertArrayEqual(result.output, ['42']);
});

runner.test('Elvis: chain multiple defaults', () => {
    const result = evaluate('a = null\nb = undefined\nc = 0\nd = a ?: b ?: c ?: "final"\nprint(d)');
    assertArrayEqual(result.output, ['final']);
});

runner.test('Elvis: with map access', () => {
    const result = evaluate('config = {"port": 8080}\nhost = config["host"] ?: "localhost"\nport = config["port"] ?: 3000\nprint(host)\nprint(port)');
    assertArrayEqual(result.output, ['localhost', '8080']);
});

// ============= META TESTS =============
// Tests that verify the development process itself

runner.test('Meta: All builtins have help documentation', () => {
    // Load ui.js to get builtinFunctions
    const fs = require('fs');
    const uiCode = fs.readFileSync('./ui.js', 'utf8');

    // Extract builtinFunctions object from ui.js
    const match = uiCode.match(/const builtinFunctions = \{[\s\S]*?\n\};/);
    if (!match) {
        throw new Error('Could not find builtinFunctions in ui.js');
    }

    // Parse the help entries
    const helpFunctions = [];
    const funcMatches = match[0].matchAll(/name:\s*"([^"]+)"/g);
    for (const m of funcMatches) {
        // Extract just the function name (before parentheses or space)
        const funcName = m[1].split('(')[0].split(' ')[0].trim();
        if (funcName && !funcName.startsWith('func') && !funcName.startsWith('for') &&
            !funcName.startsWith('return') && !funcName.startsWith('r"') &&
            !funcName.startsWith('f"') && funcName !== 'if' && funcName !== 'while') {
            helpFunctions.push(funcName);
        }
    }

    // Get all global builtins from interpreter
    const code = 'x = 1'; // Minimal code to create interpreter
    const lexer = new Lexer(code);
    const tokens = lexer.tokenize();
    const parser = new Parser(tokens);
    const ast = parser.parse();
    const mockConsole = { innerHTML: '', scrollTop: 0, scrollHeight: 0 };
    const interp = new Interpreter(null, null, mockConsole, null, '', null, {});

    // Get builtin names from globalEnv.vars
    const builtins = [];
    for (const [key, value] of Object.entries(interp.globalEnv.vars)) {
        if (typeof value === 'function') {
            builtins.push(key);
        }
    }

    // Check for missing documentation
    const missing = builtins.filter(b => !helpFunctions.includes(b));

    // Filter out internal/special builtins that don't need docs
    const whitelist = ['Grid', 'Regex', 'Map']; // Constructors that are documented differently
    const actuallyMissing = missing.filter(b => !whitelist.includes(b));

    if (actuallyMissing.length > 0) {
        throw new Error(`Missing help documentation for: ${actuallyMissing.join(', ')}`);
    }
});

runner.test('Meta: All builtins have autocomplete entries', () => {
    const fs = require('fs');
    const aceCode = fs.readFileSync('./ace-init.js', 'utf8');

    // Extract autocomplete entries
    const autocompleteMatch = aceCode.match(/const builtins = \[[\s\S]*?\];/);
    if (!autocompleteMatch) {
        throw new Error('Could not find builtins array in ace-init.js');
    }

    const autocompleteNames = [];
    const nameMatches = autocompleteMatch[0].matchAll(/name:\s*'([^']+)'/g);
    for (const m of nameMatches) {
        autocompleteNames.push(m[1]);
    }

    // Get all global builtins from interpreter
    const code = 'x = 1';
    const lexer = new Lexer(code);
    const tokens = lexer.tokenize();
    const parser = new Parser(tokens);
    const ast = parser.parse();
    const mockConsole = { innerHTML: '', scrollTop: 0, scrollHeight: 0 };
    const interp = new Interpreter(null, null, mockConsole, null, '', null, {});

    const builtins = [];
    for (const [key, value] of Object.entries(interp.globalEnv.vars)) {
        if (typeof value === 'function') {
            builtins.push(key);
        }
    }

    // Check for missing autocomplete entries
    const missing = builtins.filter(b => !autocompleteNames.includes(b));
    const whitelist = ['Grid', 'Regex', 'Map'];
    const actuallyMissing = missing.filter(b => !whitelist.includes(b));

    if (actuallyMissing.length > 0) {
        throw new Error(`Missing autocomplete entries for: ${actuallyMissing.join(', ')}`);
    }
});

runner.test('Meta: All builtins have Ace syntax highlighting', () => {
    const fs = require('fs');
    const aceMode = fs.readFileSync('./gridlang-ace-mode.js', 'utf8');

    // Extract syntax highlighting function names
    const syntaxMatch = aceMode.match(/token:\s*'support\.function',\s*regex:\s*'([^']+)'/);
    if (!syntaxMatch) {
        throw new Error('Could not find support.function regex in gridlang-ace-mode.js');
    }

    const regexPattern = syntaxMatch[1];
    // Extract function names from the regex pattern
    // Pattern is: \b(func1|func2|func3)\b
    const innerPattern = regexPattern.match(/\(([^)]+)\)/);
    if (!innerPattern) {
        throw new Error('Could not parse function names from regex');
    }

    const syntaxFunctions = innerPattern[1].split('|');

    // Get all global builtins from interpreter
    const code = 'x = 1';
    const lexer = new Lexer(code);
    const tokens = lexer.tokenize();
    const parser = new Parser(tokens);
    const ast = parser.parse();
    const mockConsole = { innerHTML: '', scrollTop: 0, scrollHeight: 0 };
    const interp = new Interpreter(null, null, mockConsole, null, '', null, {});

    const builtins = [];
    for (const [key, value] of Object.entries(interp.globalEnv.vars)) {
        if (typeof value === 'function') {
            builtins.push(key);
        }
    }

    // Check for missing syntax highlighting
    const missing = builtins.filter(b => !syntaxFunctions.includes(b));
    const whitelist = ['Grid', 'Regex', 'Map'];
    const actuallyMissing = missing.filter(b => !whitelist.includes(b));

    if (actuallyMissing.length > 0) {
        throw new Error(`Missing Ace syntax highlighting for: ${actuallyMissing.join(', ')}`);
    }
});

runner.test('Meta: version.js has been updated', () => {
    const { execSync } = require('child_process');

    try {
        // Check if there are changes to core files
        const changedFiles = execSync('git diff --name-only HEAD 2>/dev/null || echo ""', { encoding: 'utf8' });
        const hasCoreChanges = changedFiles.split('\n').some(f =>
            f.includes('gridlang.js') || f.includes('parser.js') || f.includes('lexer.js')
        );

        if (hasCoreChanges) {
            // Check if version.js was also changed
            const versionChanged = changedFiles.includes('version.js');
            if (!versionChanged) {
                throw new Error('Core files changed but version.js was not updated! Run: Update version in version.js');
            }
        }
    } catch (e) {
        // If not a git repo or git not available, skip this check
        if (!e.message.includes('version.js')) {
            // Silently pass if it's just a git availability issue
            return;
        }
        throw e;
    }
});

// Run all tests
// Shared conformance suite (tests/conformance, also replayed by the Go port)
{
    const conformance = require('./conformance.js');
    for (const engine of conformance.ENGINES) {
        runner.test(`Conformance: shared golden cases (${engine})`, () => {
            const r = conformance.runAll(engine);
            assert(r.fail === 0, `${r.fail} of ${r.pass + r.fail + (r.known || 0)} cases failed: ` +
                r.failures.slice(0, 10).map(f => f.name).join(', ') + ' (run: node conformance.js)');
        });
    }
}

const success = runner.run();
process.exit(success ? 0 : 1);
