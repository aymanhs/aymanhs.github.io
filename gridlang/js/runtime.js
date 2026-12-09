// GridLang - Interpreter and Runtime
// Lexer and Parser are loaded from separate files

// ============= ERROR CLASS =============
class GridLangError extends Error {
    constructor(message, line = null, col = null, type = 'Error') {
        super(message);
        this.name = 'GridLangError';
        this.line = line;
        this.col = col;
        this.errorType = type;
    }

    format() {
        if (this.line !== null && this.col !== null) {
            return `${this.errorType} at line ${this.line}, col ${this.col}: ${this.message}`;
        } else if (this.line !== null) {
            return `${this.errorType} at line ${this.line}: ${this.message}`;
        }
        return `${this.errorType}: ${this.message}`;
    }
}

// ============= COLLECTIONS =============
class PointObject {
    #hasZ;

    constructor(x, y, z) {
        if (typeof x !== 'number' || !Number.isFinite(x) ||
            typeof y !== 'number' || !Number.isFinite(y)) {
            throw new Error('Point() requires two finite numbers');
        }
        if (z !== undefined && (typeof z !== 'number' || !Number.isFinite(z))) {
            throw new Error('Point() z must be a finite number');
        }
        this.x = x;
        this.y = y;
        this.z = z === undefined ? 0 : z;
        this.#hasZ = z !== undefined;
        Object.freeze(this);
    }

    get hasZ() { return this.#hasZ; }

    toString() { return `Point(${this.x}, ${this.y}${this.#hasZ ? `, ${this.z}` : ''})`; }

    manhattan(other) {
        if (!(other instanceof PointObject)) throw new Error('Point.manhattan() requires a Point');
        return Math.abs(this.x - other.x) + Math.abs(this.y - other.y) + Math.abs(this.z - other.z);
    }

    distance(other) {
        if (!(other instanceof PointObject)) throw new Error('Point.distance() requires a Point');
        return Math.hypot(this.x - other.x, this.y - other.y, this.z - other.z);
    }

    inRect(a, b) {
        if (!(a instanceof PointObject) || !(b instanceof PointObject)) {
            throw new Error('Point.inRect() requires two Points');
        }
        if (this.#hasZ !== a.#hasZ || this.#hasZ !== b.#hasZ) {
            throw new Error('Point.inRect() requires Points with matching dimensions');
        }
        return this.x >= Math.min(a.x, b.x) && this.x <= Math.max(a.x, b.x) &&
            this.y >= Math.min(a.y, b.y) && this.y <= Math.max(a.y, b.y) &&
            this.z >= Math.min(a.z, b.z) && this.z <= Math.max(a.z, b.z);
    }

    #offsetXY(dx, dy) {
        return this.#hasZ
            ? new PointObject(this.x + dx, this.y + dy, this.z)
            : new PointObject(this.x + dx, this.y + dy);
    }

    neighbors4() {
        return [[0, -1], [-1, 0], [1, 0], [0, 1]]
            .map(([dx, dy]) => this.#offsetXY(dx, dy));
    }

    neighbors8() {
        return [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]]
            .map(([dx, dy]) => this.#offsetXY(dx, dy));
    }

    member(name) {
        switch (name) {
            case 'x': case 'y': case 'z': return this[name];
            case 'manhattan': case 'distance': case 'inRect': case 'neighbors4': case 'neighbors8':
                return this[name].bind(this);
            default: return null;
        }
    }
}

const MAX_CMP_DEPTH = 64;

function equalArrays(a, b, depth = 0) {
    if (a === b) return true;
    if (a.length !== b.length) return false;
    if (depth > MAX_CMP_DEPTH) throw new Error('Array comparison is nested too deeply (cyclic array?)');
    for (let i = 0; i < a.length; i++) {
        const x = a[i], y = b[i];
        if (Array.isArray(x) && Array.isArray(y)) {
            if (!equalArrays(x, y, depth + 1)) return false;
        } else if (!equalValues(x, y)) return false;
    }
    return true;
}

// Relational comparison (< <= > >=). Arrays compare lexicographically, element by
// element with the scalar rules; a proper prefix is smaller. Everything else keeps JS semantics.
function compareValues(op, a, b, depth = 0) {
    if (Array.isArray(a) && Array.isArray(b)) {
        if (depth > MAX_CMP_DEPTH) throw new Error('Array comparison is nested too deeply (cyclic array?)');
        let lt, gt, ok = true;
        const n = Math.min(a.length, b.length);
        let i = 0;
        for (; i < n; i++) if (!equalValues(a[i], b[i])) break;
        if (i < n) {
            const x = a[i], y = b[i];
            lt = compareValues('<', x, y, depth + 1);
            gt = compareValues('>', x, y, depth + 1);
            ok = lt || gt || !(x !== x || y !== y);
        } else {
            lt = a.length < b.length;
            gt = a.length > b.length;
        }
        switch (op) {
            case '<': return lt;
            case '>': return gt;
            case '<=': return ok && !gt;
            default: return ok && !lt;
        }
    }
    switch (op) {
        case '<': return a < b;
        case '>': return a > b;
        case '<=': return a <= b;
        default: return a >= b;
    }
}

function equalValues(a, b) {
    if (Array.isArray(a) && Array.isArray(b)) return equalArrays(a, b);
    if (a instanceof PointObject && b instanceof PointObject) {
        return a.x === b.x && a.y === b.y && a.z === b.z;
    }
    if ((typeof a === 'bigint' && typeof b === 'number') ||
        (typeof a === 'number' && typeof b === 'bigint')) {
        return a == b;
    }
    return a === b;
}

// Canonical string key of an array used as a Map/Set key: arrays with equal
// contents (recursively; numbers/BigInts/Points keyed like scalar keys) give the
// same string. Snapshotted at insertion. Objects keyed by identity (maps, sets,
// functions...) contribute a per-object id.
const keyObjectIds = new WeakMap();
let nextKeyObjectId = 1;
const MAX_KEY_DEPTH = 64;

function arrayKeyString(array, depth = 0) {
    if (depth > MAX_KEY_DEPTH) throw new Error('Array key is nested too deeply (cyclic array?)');
    let out = '[';
    for (const v of array) {
        if (Array.isArray(v)) out += arrayKeyString(v, depth + 1);
        else if (v === null) out += 'n;';
        else if (v === undefined) out += 'u;';
        else if (typeof v === 'bigint') out += 'i' + v + ';';
        else if (typeof v === 'number') {
            if (Number.isNaN(v)) out += 'N;';
            else if (Number.isFinite(v) && Number.isInteger(v)) out += 'i' + BigInt(v) + ';';
            else out += 'd' + v + ';';
        }
        else if (typeof v === 'string') out += 's' + v.length + ':' + v;
        else if (typeof v === 'boolean') out += v ? 'b1;' : 'b0;';
        else if (v instanceof PointObject) out += 'p' + (v.x + 0) + ',' + (v.y + 0) + ',' + (v.z + 0) + ';';
        else {
            let id = keyObjectIds.get(v);
            if (id === undefined) { id = nextKeyObjectId++; keyObjectIds.set(v, id); }
            out += 'o' + id + ';';
        }
    }
    return out + ']';
}

class PointMap extends Map {
    #points = new Map();
    #integers = new Map();
    #arrays = new Map();

    #integerKey(key) {
        if (typeof key === 'bigint') return key;
        if (typeof key === 'number' && Number.isFinite(key) && Number.isInteger(key)) return BigInt(key);
        return null;
    }

    has(key) {
        if (Array.isArray(key)) return this.#arrays.has(arrayKeyString(key));
        if (key instanceof PointObject) {
            return this.#points.get(key.x)?.get(key.y)?.has(key.z) ?? false;
        }
        const integer = this.#integerKey(key);
        if (integer !== null) return this.#integers.has(integer);
        return super.has(key);
    }

    get(key) {
        if (Array.isArray(key)) {
            const stored = this.#arrays.get(arrayKeyString(key));
            return stored === undefined ? undefined : super.get(stored);
        }
        if (key instanceof PointObject) {
            const point = this.#points.get(key.x)?.get(key.y)?.get(key.z);
            return point === undefined ? undefined : super.get(point);
        }
        const integer = this.#integerKey(key);
        if (integer !== null) return this.#integers.has(integer) ? super.get(this.#integers.get(integer)) : undefined;
        return super.get(key);
    }

    set(key, value) {
        if (Array.isArray(key)) {
            const str = arrayKeyString(key);
            if (this.#arrays.has(str)) key = this.#arrays.get(str);
            else this.#arrays.set(str, key);
        } else if (key instanceof PointObject) {
            let column = this.#points.get(key.x);
            if (!column) {
                column = new Map();
                this.#points.set(key.x, column);
            }
            let depth = column.get(key.y);
            if (!depth) {
                depth = new Map();
                column.set(key.y, depth);
            }
            if (depth.has(key.z)) {
                key = depth.get(key.z);
            } else {
                depth.set(key.z, key);
            }
        } else {
            const integer = this.#integerKey(key);
            if (integer !== null) {
                if (this.#integers.has(integer)) key = this.#integers.get(integer);
                else this.#integers.set(integer, key);
            }
        }
        return super.set(key, value);
    }

    delete(key) {
        if (Array.isArray(key)) {
            const str = arrayKeyString(key);
            if (!this.#arrays.has(str)) return false;
            const original = this.#arrays.get(str);
            this.#arrays.delete(str);
            return super.delete(original);
        }
        if (key instanceof PointObject) {
            const column = this.#points.get(key.x);
            const depth = column?.get(key.y);
            if (!depth || !depth.has(key.z)) return false;
            const point = depth.get(key.z);
            depth.delete(key.z);
            if (depth.size === 0) column.delete(key.y);
            if (column.size === 0) this.#points.delete(key.x);
            return super.delete(point);
        }
        const integer = this.#integerKey(key);
        if (integer !== null) {
            if (!this.#integers.has(integer)) return false;
            const original = this.#integers.get(integer);
            this.#integers.delete(integer);
            return super.delete(original);
        }
        return super.delete(key);
    }

    clear() {
        super.clear();
        this.#points.clear();
        this.#integers.clear();
        this.#arrays.clear();
    }
}

function expandPoint(args, index, dimensions = 2) {
    const point = args[index];
    if (!(point instanceof PointObject)) return args;
    const coordinates = dimensions === 3 ? [point.x, point.y, point.z] : [point.x, point.y];
    return [...args.slice(0, index), ...coordinates, ...args.slice(index + 1)];
}

function indexOfValue(array, value) {
    return value instanceof PointObject || Array.isArray(value) || typeof value === 'number' || typeof value === 'bigint'
        ? array.findIndex(item => equalValues(item, value))
        : array.indexOf(value);
}

function containsValue(array, value) {
    if (value instanceof PointObject || Array.isArray(value) || typeof value === 'bigint' ||
        (typeof value === 'number' && !Number.isNaN(value))) {
        return indexOfValue(array, value) !== -1;
    }
    return array.includes(value);
}

function valueSet(values) {
    const result = new PointMap();
    for (const value of values) result.set(value, true);
    return result;
}

function toBigInt(value) {
    if (typeof value === 'bigint') return value;
    if (typeof value === 'number' && Number.isSafeInteger(value)) return BigInt(value);
    if (typeof value === 'string' && /^[+-]?\d+$/.test(value.trim())) return BigInt(value.trim());
    throw new Error('bigint() requires an integer string or a safe integer');
}

function bigintOperands(a, b) {
    if ((typeof a !== 'bigint' && !(typeof a === 'number' && Number.isSafeInteger(a))) ||
        (typeof b !== 'bigint' && !(typeof b === 'number' && Number.isSafeInteger(b)))) {
        throw new Error('BigInt arithmetic requires BigInts or safe integer numbers');
    }
    return [BigInt(a), BigInt(b)];
}

function bigintRange(start, end, step) {
    if (end === undefined) [start, end] = [0, start];
    [start, end] = bigintOperands(start, end);
    step = bigintOperands(step, 0n)[0];
    if (step === 0n) throw new Error('range() step cannot be zero');
    const result = [];
    for (let i = start; step > 0n ? i < end : i > end; i += step) result.push(i);
    return result;
}

function arithmetic(op, a, b) {
    if ((typeof a === 'bigint' || typeof b === 'bigint') &&
        !(op === '+' && (typeof a === 'string' || typeof b === 'string'))) {
        [a, b] = bigintOperands(a, b);
    }
    switch (op) {
        case '+': return (Array.isArray(a) && Array.isArray(b)) ? a.concat(b) : a + b; // array + array concatenates
        case '-': return a - b;
        case '*': return a * b;
        case '/': return a / b;
        case '%': return a % b;
        case '//': {
            if (typeof a === 'bigint') {
                if (b === 0n) throw new Error('Division by zero');
                let q = a / b;
                if (a % b !== 0n && ((a < 0n) !== (b < 0n))) q -= 1n;
                return q;
            }
            return Math.floor(a / b);
        }
        case '**': return typeof a === 'bigint' ? a ** b : Math.pow(a, b);
        default: throw new Error(`Unknown arithmetic operator: ${op}`);
    }
}

// Bitwise operators: integers with arbitrary-precision two's-complement semantics (like Python).
// Numbers in -> number out while it stays a safe integer, else BigInt; a BigInt operand gives a BigInt.
const MAX_SHIFT = 1 << 20;
function bitInt(v, op) {
    if (typeof v === 'bigint') return v;
    if (typeof v === 'boolean') return v ? 1n : 0n;
    if (typeof v === 'number' && Number.isInteger(v)) return BigInt(v);
    throw new Error(`Bitwise '${op}' needs integers, got ${typeof v === 'number' ? v : String(v)}`);
}
function bitResult(r, wantBig) {
    if (!wantBig && r >= -9007199254740991n && r <= 9007199254740991n) return Number(r);
    return r;
}
function bitop(op, a, b) {
    const big = typeof a === 'bigint' || typeof b === 'bigint';
    const x = bitInt(a, op), y = bitInt(b, op);
    switch (op) {
        case '&': return bitResult(x & y, big);
        case '|': return bitResult(x | y, big);
        case '^': return bitResult(x ^ y, big);
        case '<<':
        case '>>':
            if (y < 0n) throw new Error('Negative shift count');
            if (y > BigInt(MAX_SHIFT)) {
                if (op === '>>') return bitResult(x < 0n ? -1n : 0n, big);
                throw new Error('Shift count too large');
            }
            return bitResult(op === '<<' ? x << y : x >> y, big);
        default: throw new Error(`Unknown bitwise operator: ${op}`);
    }
}
function bitNot(a) { return bitResult(~bitInt(a, '~'), typeof a === 'bigint'); }

function comparatorResult(value) {
    if (typeof value === 'bigint') return value < 0n ? -1 : value > 0n ? 1 : 0;
    return value;
}

function numericMinMax(values, minimum) {
    if (values.length === 1 && (Array.isArray(values[0]) || values[0] instanceof SetObject || values[0] instanceof IterObject)) {
        values = Array.isArray(values[0]) ? values[0] : values[0] instanceof IterObject ? values[0].drain() : values[0].values(); // min(array|set|iterator)
    }
    if (!values.some(value => typeof value === 'bigint')) {
        // Loop instead of Math.min/max(...values): argument spreading overflows the stack on big arrays.
        let result = minimum ? Infinity : -Infinity;
        for (const value of values) {
            const n = typeof value === 'number' ? value : Number(value);
            if (Number.isNaN(n)) return NaN;
            if (minimum ? n < result : n > result) result = n;
        }
        return result;
    }
    const integers = values.map(value => bigintOperands(value, 0n)[0]);
    return integers.reduce((result, value) => (minimum ? value < result : value > result) ? value : result);
}

function seqOf(name, coll) {
    if (Array.isArray(coll)) return coll;
    if (coll instanceof IterObject) return coll.drain();
    if (coll instanceof SetObject) return coll.values();
    throw new Error(`${name}() requires an array or set`);
}

function truthyValue(v) { return !(v === false || v === null || v === undefined || v === 0 || v === '' || Number.isNaN(v)); }

function requireNumbers(name, ...values) {
    for (const v of values) {
        if (typeof v !== 'number' && typeof v !== 'bigint') throw new Error(`${name}() requires numbers`);
    }
}

// md5(str) -> 32-char lowercase hex of the MD5 digest of the UTF-8 bytes (RFC 1321).
const MD5_S = [7,12,17,22,7,12,17,22,7,12,17,22,7,12,17,22,5,9,14,20,5,9,14,20,5,9,14,20,5,9,14,20,
    4,11,16,23,4,11,16,23,4,11,16,23,4,11,16,23,6,10,15,21,6,10,15,21,6,10,15,21,6,10,15,21];
const MD5_K = Array.from({ length: 64 }, (_, i) => Math.floor(Math.abs(Math.sin(i + 1)) * 4294967296) >>> 0);
function md5(str) {
    if (typeof str !== 'string') throw new Error('hash.md5() requires a string');
    const bytes = new TextEncoder().encode(str);
    const n = bytes.length;
    const padded = new Uint8Array(((n + 8) >> 6 << 6) + 64);
    padded.set(bytes);
    padded[n] = 0x80;
    const dv = new DataView(padded.buffer);
    dv.setUint32(padded.length - 8, (n * 8) >>> 0, true);
    dv.setUint32(padded.length - 4, Math.floor(n / 536870912), true);
    let a0 = 0x67452301, b0 = 0xefcdab89, c0 = 0x98badcfe, d0 = 0x10325476;
    for (let off = 0; off < padded.length; off += 64) {
        let A = a0, B = b0, C = c0, D = d0;
        for (let i = 0; i < 64; i++) {
            let F, g;
            if (i < 16) { F = (B & C) | (~B & D); g = i; }
            else if (i < 32) { F = (D & B) | (~D & C); g = (5 * i + 1) % 16; }
            else if (i < 48) { F = B ^ C ^ D; g = (3 * i + 5) % 16; }
            else { F = C ^ (B | ~D); g = (7 * i) % 16; }
            F = (F + A + MD5_K[i] + dv.getUint32(off + g * 4, true)) >>> 0;
            A = D; D = C; C = B;
            B = (B + ((F << MD5_S[i]) | (F >>> (32 - MD5_S[i])))) >>> 0;
        }
        a0 = (a0 + A) >>> 0; b0 = (b0 + B) >>> 0; c0 = (c0 + C) >>> 0; d0 = (d0 + D) >>> 0;
    }
    const out = new DataView(new ArrayBuffer(16));
    [a0, b0, c0, d0].forEach((v, i) => out.setUint32(i * 4, v, true));
    return Array.from(new Uint8Array(out.buffer), b => b.toString(16).padStart(2, '0')).join('');
}

const numericBuiltins = {
    bigint: toBigInt,
    abs: value => typeof value === 'bigint' ? (value < 0n ? -value : value) : Math.abs(value),
    pow: (a, b) => arithmetic('**', a, b),
    min: (...values) => numericMinMax(values, true),
    max: (...values) => numericMinMax(values, false),
    sum: (...values) => {
        if (values.length === 1 && (Array.isArray(values[0]) || values[0] instanceof SetObject)) {
            values = Array.isArray(values[0]) ? values[0] : values[0].values();
        }
        return values.reduce((total, value) => arithmetic('+', total, value), 0);
    },
    clamp: (v, lo, hi) => {
        requireNumbers('clamp', v, lo, hi);
        return numericMinMax([numericMinMax([v, lo], false), hi], true);
    },
    lerp: (start, end, t) => {
        requireNumbers('lerp', start, end, t);
        return Number(start) + (Number(end) - Number(start)) * Number(t);
    },
    sign: n => {
        requireNumbers('sign', n);
        return Math.sign(Number(n));
    },
    divmod: (a, b) => {
        if (typeof a === 'bigint' || typeof b === 'bigint') {
            const [x, y] = bigintOperands(a, b);
            let q = x / y, r = x % y;
            if (r !== 0n && (r < 0n) !== (y < 0n)) { q -= 1n; r += y; }
            return [q, r];
        }
        const q = Math.floor(a / b);
        return [q, a - q * b];
    },
    mod: (a, b) => numericBuiltins.divmod(a, b)[1],
    gcd: (a, b) => {
        const [x, y] = integerArgs('gcd', [a, b]);
        return integerResult(gcdBigInt(x, y), [a, b]);
    },
    lcm: (a, b) => {
        const [x, y] = integerArgs('lcm', [a, b]);
        const g = gcdBigInt(x, y);
        const r = g === 0n ? 0n : (x / g) * y;
        return integerResult(r < 0n ? -r : r, [a, b]);
    },
    digits: n => {
        const [x] = integerArgs('digits', [n]);
        return (x < 0n ? -x : x).toString().split('').map(Number);
    },
    toBase: (n, base) => {
        if (!(base >= 2 && base <= 36)) throw new Error('toBase() base must be between 2 and 36');
        return (typeof n === 'bigint' ? n : Math.trunc(n)).toString(base);
    },
    ints: s => (String(s).match(/-?\d+/g) || []).map(Number),
    words: s => String(s).split(/\s+/).filter(w => w !== ''),
    any: (coll, pred) => seqOf('any', coll).some(v => pred === undefined ? truthyValue(v) : truthyValue(pred(v))),
    all: (coll, pred) => seqOf('all', coll).every(v => pred === undefined ? truthyValue(v) : truthyValue(pred(v))),
    zip: (...colls) => {
        const cols = colls.map(c => seqOf('zip', c));
        const n = cols.length ? Math.min(...cols.map(c => c.length)) : 0;
        return Array.from({ length: n }, (_, i) => cols.map(c => c[i]));
    },
    // reach(starts, next[, maxDepth]) -> Map state -> steps, in BFS order (also search.reach)
    reach: (starts, next, maxDepth = Infinity) => searchReach(startStates(starts), stateNext(next, 'reach'), maxDepth)
};

// ---- generic search (search.* namespace and Grid helpers) ----
// States use map-key equality (numbers, strings, Points, arrays by contents).
// `reach` is also kept as a global.

function startStates(v) {
    if (Array.isArray(v)) return v;
    if (v instanceof SetObject) return v.values();
    return [v];
}

// goal: a predicate function, or a state compared with map-key equality.
function goalFn(goal) {
    if (typeof goal === 'function') return state => truthyValue(goal(state));
    const probe = new PointMap();
    probe.set(goal, true);
    return state => probe.has(state);
}

function searchReach(starts, next, maxDepth = Infinity) {
    const dist = new PointMap();
    let frontier = [];
    for (const s of starts) {
        if (!dist.has(s)) { dist.set(s, 0); frontier.push(s); }
    }
    for (let depth = 1; frontier.length > 0 && depth <= maxDepth; depth++) {
        const nxt = [];
        for (const v of frontier) {
            for (const n of next(v)) {
                if (!dist.has(n)) { dist.set(n, depth); nxt.push(n); }
            }
        }
        frontier = nxt;
    }
    return dist;
}

function searchPath(starts, next, goal) {
    const nodes = [];
    const seen = new PointMap();
    for (const s of starts) {
        if (!seen.has(s)) { seen.set(s, 0); nodes.push({ state: s, parent: -1 }); }
    }
    for (let i = 0; i < nodes.length; i++) {
        if (goal(nodes[i].state)) {
            const out = [];
            for (let j = i; j >= 0; j = nodes[j].parent) out.push(nodes[j].state);
            return out.reverse();
        }
        for (const n of next(nodes[i].state)) {
            if (!seen.has(n)) { seen.set(n, 0); nodes.push({ state: n, parent: i }); }
        }
    }
    return null;
}

// Generic FIFO (BFS-order) search: each state carries an accumulator derived by
// step(acc, from, to), which returns null/undefined to prune. stop(state, acc) ends the
// search after that state is settled. Result: states settled so far, in settle order.
function searchWalk(starts, next, init, step, stop) {
    const out = new PointMap();
    const seen = new PointMap();
    const queue = [];
    for (const s of starts) {
        if (!seen.has(s)) { seen.set(s, 0); queue.push({ state: s, acc: init(s) }); }
    }
    for (let i = 0; i < queue.length; i++) {
        const { state, acc } = queue[i];
        out.set(state, acc);
        if (stop && stop(state, acc)) break;
        for (const n of next(state)) {
            if (seen.has(n)) continue;
            const na = step(acc, state, n);
            if (na === null || na === undefined) continue;
            seen.set(n, 0);
            queue.push({ state: n, acc: na });
        }
    }
    return out;
}

// next(state) -> [{state, cost}, ...]; goal may be null.
// Min-heap by (cost, insertion order): deterministic ties.
class CostHeap {
    constructor() { this.items = []; this.seq = 0; }
    get length() { return this.items.length; }
    #less(a, b) { return a.cost < b.cost || (a.cost === b.cost && a.seq < b.seq); }
    push(cost, state) {
        const h = this.items;
        h.push({ cost, seq: this.seq++, state });
        let i = h.length - 1;
        while (i > 0) {
            const p = (i - 1) >> 1;
            if (!this.#less(h[i], h[p])) break;
            [h[i], h[p]] = [h[p], h[i]];
            i = p;
        }
    }
    pop() {
        const h = this.items;
        const top = h[0];
        const last = h.pop();
        if (h.length > 0) {
            h[0] = last;
            let i = 0;
            for (;;) {
                const l = 2 * i + 1, r = l + 1;
                let m = i;
                if (l < h.length && this.#less(h[l], h[m])) m = l;
                if (r < h.length && this.#less(h[r], h[m])) m = r;
                if (m === i) break;
                [h[i], h[m]] = [h[m], h[i]];
                i = m;
            }
        }
        return top;
    }
}

// Cheapest-first engine shared by dijkstra and best. next(state, cost) -> [[state, cost], ...]
// of candidate costs (already accumulated); stop(state, cost) ends after settling.
function bestFirst(starts, initCost, edges, stop) {
    const dist = new PointMap();
    const best = new PointMap();
    const heap = new CostHeap();
    for (const s of starts) {
        if (!best.has(s)) { const c = initCost(s); best.set(s, c); heap.push(c, s); }
    }
    while (heap.length > 0) {
        const it = heap.pop();
        if (dist.has(it.state)) continue;
        dist.set(it.state, it.cost);
        if (stop && stop(it.state, it.cost)) break;
        for (const [n, nc] of edges(it.state, it.cost)) {
            if (dist.has(n)) continue;
            if (!best.has(n) || nc < best.get(n)) { best.set(n, nc); heap.push(nc, n); }
        }
    }
    return dist;
}

// next(state) -> [{state, cost}, ...]; goal may be null.
function searchDijkstra(starts, next, goal) {
    return bestFirst(starts, () => 0,
        (state, cost) => next(state).map(e => [e.state, cost + e.cost]),
        goal);
}

// searchWalk ordered by a numeric accumulator (cheapest first, ties in discovery
// order); step must not decrease it, null/undefined prunes.
function searchBest(starts, next, init, step, stop) {
    const message = 'search.best() accumulators must be finite numbers that never decrease';
    return bestFirst(starts, s => checkCost(init(s), message),
        (state, acc) => {
            const out = [];
            for (const n of next(state)) {
                const r = step(acc, state, n);
                if (r === null || r === undefined) continue;
                const nc = checkCost(r, message);
                if (nc < acc) throw new Error(message);
                out.push([n, nc]);
            }
            return out;
        },
        stop);
}

function checkCost(w, message) {
    if (typeof w !== 'number' || !Number.isFinite(w) || w < 0) throw new Error(message);
    return w;
}

function stateNext(fn, who) {
    return s => {
        const ns = fn(s);
        if (!Array.isArray(ns)) throw new Error(`${who}() next function must return an array`);
        return ns;
    };
}

function createSearchObject() {
    const search = new PointMap();
    search.set('reach', numericBuiltins.reach);
    const walkArgs = (who, init, step, stop) => {
        if (typeof step !== 'function') throw new Error(`${who}() requires a step function`);
        if (stop !== undefined && typeof stop !== 'function') throw new Error(`${who}() stop must be a function`);
        return s => (typeof init === 'function' ? init(s) : init === undefined ? null : init);
    };
    search.set('walk', (starts, next, init, step, stop) => {
        const initFn = walkArgs('search.walk', init, step, stop);
        return searchWalk(startStates(starts), stateNext(next, 'search.walk'), initFn, step, stop);
    });
    search.set('best', (starts, next, init, step, stop) => {
        const initFn = walkArgs('search.best', init, step, stop);
        return searchBest(startStates(starts), stateNext(next, 'search.best'), initFn, step, stop);
    });
    search.set('path', (starts, next, goal) => {
        if (goal === undefined) throw new Error('search.path() requires a goal');
        return searchPath(startStates(starts), stateNext(next, 'search.path'), goalFn(goal));
    });
    search.set('dijkstra', (starts, next, goal) => {
        const message = 'dijkstra() next function must return an array of [state, cost] pairs';
        const edges = s => {
            const ps = next(s);
            if (!Array.isArray(ps)) throw new Error(message);
            return ps.map(p => {
                if (!Array.isArray(p) || p.length !== 2) throw new Error(message);
                return { state: p[0], cost: checkCost(p[1], 'dijkstra() costs must be finite non-negative numbers') };
            });
        };
        return searchDijkstra(startStates(starts), edges, goal === undefined ? null : goalFn(goal));
    });
    return search;
}

function integerArgs(name, values) {
    if (values.some(value => typeof value !== 'bigint' &&
        !(typeof value === 'number' && Number.isSafeInteger(value)))) {
        throw new Error(`math.${name}() requires safe integers or BigInts`);
    }
    return values.map(value => BigInt(value));
}

function integerResult(value, inputs) {
    return inputs.some(input => typeof input === 'bigint') ||
        value > BigInt(Number.MAX_SAFE_INTEGER) || value < BigInt(Number.MIN_SAFE_INTEGER)
        ? value : Number(value);
}

function gcdBigInt(a, b) {
    a = a < 0n ? -a : a;
    b = b < 0n ? -b : b;
    while (b !== 0n) [a, b] = [b, a % b];
    return a;
}

function modularPower(base, exponent, modulus) {
    base = ((base % modulus) + modulus) % modulus;
    let result = 1n % modulus;
    while (exponent > 0n) {
        if (exponent % 2n) result = (result * base) % modulus;
        base = (base * base) % modulus;
        exponent /= 2n;
    }
    return result;
}

function isPrimeBigInt(n) {
    if (n < 2n) return false;
    if (n % 2n === 0n) return n === 2n;
    if (n % 3n === 0n) return n === 3n;
    if (n < 18446744073709551616n) {
        let d = n - 1n;
        let powers = 0;
        while (d % 2n === 0n) { d /= 2n; powers++; }
        // This witness set is deterministic for all unsigned 64-bit integers.
        for (const witness of [2n, 325n, 9375n, 28178n, 450775n, 9780504n, 1795265022n]) {
            if (witness % n === 0n) continue;
            let x = modularPower(witness, d, n);
            if (x === 1n || x === n - 1n) continue;
            let passed = false;
            for (let r = 1; r < powers; r++) {
                x = (x * x) % n;
                if (x === n - 1n) { passed = true; break; }
            }
            if (!passed) return false;
        }
        return true;
    }
    for (let d = 5n; d <= n / d; d += 6n) {
        if (n % d === 0n || n % (d + 2n) === 0n) return false;
    }
    return true;
}

function createHashObject() {
    const hash = new PointMap();
    hash.set('md5', md5);
    return hash;
}

function createMathObject() {
    const math = new PointMap();
    const add = (name, fn) => math.set(name, fn);
    add('gcd', (a, b) => {
        const [x, y] = integerArgs('gcd', [a, b]);
        return integerResult(gcdBigInt(x, y), [a, b]);
    });
    add('lcm', (a, b) => {
        const [x, y] = integerArgs('lcm', [a, b]);
        const gcd = gcdBigInt(x, y);
        const result = gcd === 0n ? 0n : (x / gcd) * y;
        return integerResult(result < 0n ? -result : result, [a, b]);
    });
    add('modPow', (base, exponent, modulus) => {
        const [b, e, m] = integerArgs('modPow', [base, exponent, modulus]);
        if (e < 0n || m <= 0n) throw new Error('math.modPow() requires a non-negative exponent and positive modulus');
        return integerResult(modularPower(b, e, m), [base, exponent, modulus]);
    });
    add('modInverse', (value, modulus) => {
        let [a, m] = integerArgs('modInverse', [value, modulus]);
        if (m <= 1n) throw new Error('math.modInverse() requires a modulus greater than 1');
        a = ((a % m) + m) % m;
        let [oldR, r, oldT, t] = [m, a, 0n, 1n];
        while (r !== 0n) {
            const quotient = oldR / r;
            [oldR, r] = [r, oldR - quotient * r];
            [oldT, t] = [t, oldT - quotient * t];
        }
        if (oldR !== 1n) throw new Error('math.modInverse() requires coprime values');
        return integerResult(((oldT % m) + m) % m, [value, modulus]);
    });
    add('isPrime', value => {
        const [n] = integerArgs('isPrime', [value]);
        return isPrimeBigInt(n);
    });
    add('primes', limit => {
        const [n] = integerArgs('primes', [limit]);
        if (n > 4294967294n) throw new Error('math.primes() limit is too large to enumerate');
        if (n < 2n) return [];
        const max = Number(n);
        const composite = new Uint8Array(max + 1);
        for (let i = 2; i <= Math.floor(max / i); i++) {
            if (!composite[i]) for (let j = i * i; j <= max; j += i) composite[j] = 1;
        }
        const result = [];
        for (let i = 2; i <= max; i++) if (!composite[i]) result.push(typeof limit === 'bigint' ? BigInt(i) : i);
        return result;
    });
    add('isqrt', value => {
        const [n] = integerArgs('isqrt', [value]);
        if (n < 0n) throw new Error('math.isqrt() requires a non-negative integer');
        if (n < 2n) return integerResult(n, [value]);
        let x = 1n << BigInt(Math.ceil(n.toString(2).length / 2));
        let y = (x + n / x) / 2n;
        while (y < x) {
            x = y;
            y = (x + n / x) / 2n;
        }
        return integerResult(x, [value]);
    });
    add('factorial', value => {
        const [n] = integerArgs('factorial', [value]);
        if (n < 0n) throw new Error('math.factorial() requires a non-negative integer');
        let result = 1n;
        for (let i = 2n; i <= n; i++) result *= i;
        return integerResult(result, [value]);
    });
    add('choose', (nValue, kValue) => {
        let [n, k] = integerArgs('choose', [nValue, kValue]);
        if (n < 0n || k < 0n || k > n) throw new Error('math.choose() requires 0 <= k <= n');
        if (k > n - k) k = n - k;
        let result = 1n;
        for (let i = 1n; i <= k; i++) result = result * (n - k + i) / i;
        return integerResult(result, [nValue, kValue]);
    });
    return math;
}

class CollectionObject {
    member(name) {
        return this.constructor.members.includes(name) ? this[name].bind(this) : null;
    }

    // What `for` iterates: an array snapshot, or a Map (key[, value]) for Counter.
    iterable() { return this.snapshot(); }
}

class SetObject extends CollectionObject {
    static members = ['add', 'remove', 'has', 'size', 'isEmpty', 'clear', 'values', 'union', 'intersect', 'diff'];
    #values = new PointMap();

    constructor(values = []) {
        super();
        if (values instanceof IterObject) values = values.drain();
        if (!Array.isArray(values)) {
            throw new Error('Set() requires an array of values');
        }
        for (const value of values) this.#values.set(value, true);
    }

    add(value) {
        if (this.#values.has(value)) return false;
        this.#values.set(value, true);
        return true;
    }
    remove(value) { return this.#values.delete(value); }
    has(value) { return this.#values.has(value); }
    size() { return this.#values.size; }
    isEmpty() { return this.#values.size === 0; }
    clear() { this.#values.clear(); return null; }
    values() { return [...this.#values.keys()]; }
    snapshot() { return this.values(); }

    union(other) {
        this.#requireSet(other);
        return new SetObject([...this.values(), ...other.values()]);
    }

    intersect(other) {
        this.#requireSet(other);
        return new SetObject(this.values().filter(value => other.has(value)));
    }

    diff(other) {
        this.#requireSet(other);
        return new SetObject(this.values().filter(value => !other.has(value)));
    }

    #requireSet(other) {
        if (!(other instanceof SetObject)) {
            throw new Error('Set operations require another Set');
        }
    }
}

function requireCollectionValue(value) {
    if (value === undefined) {
        throw new Error('Collections cannot store undefined; use null instead');
    }
}

class CounterObject extends CollectionObject {
    static members = ['add', 'get', 'mostCommon', 'leastCommon', 'entries', 'size', 'isEmpty', 'clear'];
    #counts = new PointMap();

    add(key, amount = 1) {
        if (!Number.isSafeInteger(amount) || amount <= 0) {
            throw new Error('Counter.add() amount must be a positive integer');
        }
        const count = this.get(key) + amount;
        if (!Number.isSafeInteger(count)) {
            throw new Error('Counter count exceeds the safe integer range');
        }
        this.#counts.set(key, count);
        return count;
    }

    get(key) {
        return this.#counts.get(key) ?? 0;
    }

    entries() {
        return this.ranked(undefined, false);
    }

    iterable() { return new Map(this.#counts.entries()); }

    ranked(limit, ascending) {
        if (limit !== undefined && (!Number.isSafeInteger(limit) || limit < 0)) {
            throw new Error('Counter result limit must be a non-negative integer');
        }
        const entries = [...this.#counts.entries()].sort(
            (a, b) => ascending ? a[1] - b[1] : b[1] - a[1]
        );
        return limit === undefined ? entries : entries.slice(0, limit);
    }

    mostCommon(limit) { return this.ranked(limit, false); }
    leastCommon(limit) { return this.ranked(limit, true); }
    size() { return this.#counts.size; }
    isEmpty() { return this.#counts.size === 0; }
    clear() { this.#counts.clear(); return null; }
}

class StackObject extends CollectionObject {
    static members = ['push', 'pop', 'peek', 'size', 'isEmpty', 'clear'];
    #items = [];

    push(value) { requireCollectionValue(value); this.#items.push(value); return null; }
    pop() { return this.#items.length ? this.#items.pop() : null; }
    peek() { return this.#items.length ? this.#items[this.#items.length - 1] : null; }
    size() { return this.#items.length; }
    isEmpty() { return this.#items.length === 0; }
    snapshot() { return this.#items.slice().reverse(); }
    clear() { this.#items = []; return null; }
}

class QueueObject extends CollectionObject {
    static members = ['push', 'pop', 'peek', 'size', 'isEmpty', 'clear'];
    #items = [];
    #head = 0;

    push(value) { requireCollectionValue(value); this.#items.push(value); return null; }
    pop() {
        if (this.isEmpty()) return null;
        const value = this.#items[this.#head];
        this.#items[this.#head++] = undefined;
        if (this.#head >= 64 && this.#head * 2 >= this.#items.length) {
            this.#items = this.#items.slice(this.#head);
            this.#head = 0;
        }
        return value;
    }
    peek() { return this.isEmpty() ? null : this.#items[this.#head]; }
    size() { return this.#items.length - this.#head; }
    isEmpty() { return this.size() === 0; }
    snapshot() { return this.#items.slice(this.#head); }
    clear() { this.#items = []; this.#head = 0; return null; }
}

class DequeObject extends CollectionObject {
    static members = ['pushFront', 'pushBack', 'popFront', 'popBack', 'peekFront', 'peekBack', 'size', 'isEmpty', 'clear'];
    #items = new Array(8);
    #head = 0;
    #size = 0;

    #grow() {
        if (this.#size < this.#items.length) return;
        const items = new Array(this.#items.length * 2);
        for (let i = 0; i < this.#size; i++) {
            items[i] = this.#items[(this.#head + i) % this.#items.length];
        }
        this.#items = items;
        this.#head = 0;
    }

    pushFront(value) {
        requireCollectionValue(value);
        this.#grow();
        this.#head = (this.#head - 1 + this.#items.length) % this.#items.length;
        this.#items[this.#head] = value;
        this.#size++;
        return null;
    }

    pushBack(value) {
        requireCollectionValue(value);
        this.#grow();
        this.#items[(this.#head + this.#size) % this.#items.length] = value;
        this.#size++;
        return null;
    }

    popFront() {
        if (this.isEmpty()) return null;
        const value = this.#items[this.#head];
        this.#items[this.#head] = undefined;
        this.#head = (this.#head + 1) % this.#items.length;
        this.#size--;
        return value;
    }

    popBack() {
        if (this.isEmpty()) return null;
        const index = (this.#head + this.#size - 1) % this.#items.length;
        const value = this.#items[index];
        this.#items[index] = undefined;
        this.#size--;
        return value;
    }

    peekFront() { return this.isEmpty() ? null : this.#items[this.#head]; }
    peekBack() { return this.isEmpty() ? null : this.#items[(this.#head + this.#size - 1) % this.#items.length]; }
    size() { return this.#size; }
    isEmpty() { return this.#size === 0; }
    snapshot() {
        return Array.from({ length: this.#size }, (_, i) => this.#items[(this.#head + i) % this.#items.length]);
    }
    clear() { this.#items = new Array(8); this.#head = 0; this.#size = 0; return null; }
}

class PriorityQueueObject extends CollectionObject {
    static members = ['push', 'pop', 'peek', 'size', 'isEmpty', 'clear'];
    #heap = [];
    #sequence = 0;

    #before(a, b) {
        return a.priority < b.priority || (equalValues(a.priority, b.priority) && a.order < b.order);
    }

    push(value, priority) {
        requireCollectionValue(value);
        if (typeof priority !== 'bigint' && (typeof priority !== 'number' || !Number.isFinite(priority))) {
            throw new Error('PriorityQueue.push() priority must be a finite number');
        }
        const item = { value, priority, order: this.#sequence++ };
        let index = this.#heap.length;
        this.#heap.push(item);
        while (index > 0) {
            const parent = Math.floor((index - 1) / 2);
            if (!this.#before(item, this.#heap[parent])) break;
            this.#heap[index] = this.#heap[parent];
            index = parent;
        }
        this.#heap[index] = item;
        return null;
    }

    pop() {
        if (this.isEmpty()) return null;
        const first = this.#heap[0];
        const last = this.#heap.pop();
        if (this.#heap.length) {
            let index = 0;
            while (true) {
                const left = index * 2 + 1;
                if (left >= this.#heap.length) break;
                const right = left + 1;
                const child = right < this.#heap.length && this.#before(this.#heap[right], this.#heap[left])
                    ? right : left;
                if (!this.#before(this.#heap[child], last)) break;
                this.#heap[index] = this.#heap[child];
                index = child;
            }
            this.#heap[index] = last;
        }
        return first.value;
    }

    peek() { return this.isEmpty() ? null : this.#heap[0].value; }
    size() { return this.#heap.length; }
    isEmpty() { return this.#heap.length === 0; }
    snapshot() { return this.#heap.slice().sort((a, b) => this.#before(a, b) ? -1 : 1).map(item => item.value); }
    clear() { this.#heap = []; this.#sequence = 0; return null; }
}

const collectionBuiltins = {
    Counter: () => new CounterObject(),
    Stack: () => new StackObject(),
    Queue: () => new QueueObject(),
    Deque: () => new DequeObject(),
    PriorityQueue: () => new PriorityQueueObject(),
    Point: (x, y, z) => new PointObject(x, y, z),
    Set: (values = []) => new SetObject(values),
    Map: (...args) => mapFromPairs(...args)
};

function removeMapKey(map, args) {
    if (args.length !== 1) {
        throw new Error('remove(map, key) requires exactly one key');
    }
    return map.delete(args[0]);
}

function inputLines(inputData, inputsMap, first = null, second = null) {
    const mapper = typeof first === 'function' ? first : second;
    const filename = typeof first === 'function' ? second : first;
    if (filename !== null && typeof filename !== 'string') {
        throw new Error('input_lines() filename must be a string');
    }
    if (mapper !== null && typeof mapper !== 'function') {
        throw new Error('input_lines() mapper must be a function');
    }
    const data = filename ? (inputsMap[filename] || '') : inputData;
    const lines = data.split('\n').filter(line => line.length > 0);
    return mapper ? lines.map(line => mapper(line)) : lines;
}

class DefaultMap extends PointMap {
    #defaultValue;

    constructor(defaultValue) {
        super();
        this.#defaultValue = defaultValue;
    }

    get(key) {
        if (!this.has(key)) {
            const value = typeof this.#defaultValue === 'function'
                ? this.#defaultValue(key)
                : this.#defaultValue;
            this.set(key, value);
        }
        return super.get(key);
    }
}

function mapFromPairs(pairs = [], ...defaults) {
    if (!Array.isArray(pairs)) {
        throw new Error('Map() requires an array of [key, value] pairs');
    }
    if (defaults.length > 1) {
        throw new Error('Map() accepts at most one default value');
    }
    const result = defaults.length ? new DefaultMap(defaults[0]) : new PointMap();
    for (const pair of pairs) {
        if (!Array.isArray(pair) || pair.length !== 2) {
            throw new Error('Map() requires each entry to be a [key, value] pair');
        }
        result.set(pair[0], pair[1]);
    }
    return result;
}

// ---- Lazy iterators: permutations / combinations (single-use; for loops + lazy consumers) ----
class IterObject {
    constructor(gen) { this.gen = gen; }
    next() { const r = this.gen.next(); return r.done ? { done: true } : { done: false, value: r.value }; }
    toString() { return 'Iterator'; }
    *[Symbol.iterator]() { for (let r = this.next(); !r.done; r = this.next()) yield r.value; }
    drain() { return Array.from(this); }
    // vm is used to reach the eager array methods (sorted, join, ...) for names not handled lazily here
    member(name, vm) {
        const it = this;
        const mk = (g) => new IterObject(g);
        switch (name) {
            case 'toArray': return () => it.drain();
            case 'count': case 'len': return () => { let n = 0; for (const _ of it) n++; return n; };
            case 'first': return () => { const r = it.next(); return r.done ? null : r.value; };
            case 'last': return () => { let last = null; for (const v of it) last = v; return last; };
            case 'map': return (fn) => mk((function* () { for (const v of it) yield fn(v); })());
            case 'filter': return (fn) => mk((function* () { for (const v of it) if (isTruthyValue(fn(v))) yield v; })());
            case 'take': return (n) => mk((function* () { let left = Math.trunc(n); while (left-- > 0) { const r = it.next(); if (r.done) return; yield r.value; } })());
            case 'skip': return (n) => mk((function* () { let left = Math.trunc(n); while (left-- > 0) { if (it.next().done) return; } yield* it; })());
            case 'takeWhile': return (fn) => mk((function* () { for (const v of it) { if (!isTruthyValue(fn(v))) return; yield v; } })());
            case 'skipWhile': return (fn) => mk((function* () { let skipping = true; for (const v of it) { if (skipping && isTruthyValue(fn(v))) continue; skipping = false; yield v; } })());
            case 'enumerate': return () => enumerateIter(it);
            case 'windows': return (n) => windowsIter(it, n);
            case 'chunks': return (n) => chunksIter(it, n);
            case 'zip': return (...others) => {
                const srcs = [it, ...others.map(o => toIter(o, 'zip'))];
                return mk((function* () {
                    for (;;) {
                        const row = [];
                        for (const s of srcs) { const r = s.next(); if (r.done) return; row.push(r.value); }
                        yield row;
                    }
                })());
            };
            case 'chain': return (...others) => {
                const srcs = [it, ...others.map(o => toIter(o, 'chain'))];
                return mk((function* () { for (const s of srcs) yield* s; })());
            };
            case 'forEach': return (fn) => { for (const v of it) fn(v); return null; };
            case 'reduce': return (fn, init) => {
                let acc = init, have = init !== undefined;
                for (const v of it) { if (!have) { acc = v; have = true; } else acc = fn(acc, v); }
                return acc === undefined ? null : acc;
            };
            case 'find': return (fn) => { for (const v of it) if (isTruthyValue(fn(v))) return v; return null; };
            case 'contains': return (x) => { for (const v of it) if (equalValues(v, x)) return true; return false; };
            case 'any': case 'all': return (fn) => {
                const want = name === 'any';
                for (const v of it) {
                    const t = isTruthyValue(fn === undefined || fn === null ? v : fn(v));
                    if (t === want) return want;
                }
                return !want;
            };
            case 'sum': return () => { let t = 0; for (const v of it) t = arithmetic('+', t, v); return t; };
            case 'min': case 'max': return () => {
                let best = null, have = false;
                for (const v of it) {
                    const c = have ? defaultCompare(v, best) : 0;
                    if (!have || (name === 'min' ? c < 0 : c > 0)) { best = v; have = true; }
                }
                return best;
            };
        }
        if (vm && vm.methods.has(name)) return (...args) => vm.methods.get(name)(it.drain(), ...args);
        return undefined;
    }
}
function* arrayGen(arr) { for (let i = 0; i < arr.length; i++) yield arr[i]; }
// Any iterable (array, Set, string, Grid rows, Iter) as a lazy IterObject.
function toIter(v, what) {
    if (v instanceof IterObject) return v;
    if (Array.isArray(v)) return new IterObject(arrayGen(v));
    if (v instanceof SetObject) return new IterObject(arrayGen(Array.from(v.iterable())));
    if (v instanceof GridObject) return new IterObject(arrayGen(v.data));
    if (typeof v === 'string') return new IterObject(Array.from(v)[Symbol.iterator]());
    throw new Error(`${what} requires an array, Set, string or iterator`);
}
function enumerateIter(src) {
    return new IterObject((function* () { let i = 0; for (const v of src) yield [i++, v]; })());
}
function windowsIter(src, n) {
    n = Math.trunc(n);
    if (!(n >= 1)) throw new Error('windows(n) requires n >= 1');
    return new IterObject((function* () {
        const buf = [];
        for (const v of src) { buf.push(v); if (buf.length > n) buf.shift(); if (buf.length === n) yield buf.slice(); }
    })());
}
function chunksIter(src, n) {
    n = Math.trunc(n);
    if (!(n >= 1)) throw new Error('chunks(n) requires n >= 1');
    return new IterObject((function* () {
        let buf = [];
        for (const v of src) { buf.push(v); if (buf.length === n) { yield buf; buf = []; } }
        if (buf.length) yield buf;
    })());
}
function isTruthyValue(v) { return !(v === null || v === undefined || v === false || v === 0 || v === '' || (typeof v === 'bigint' && v === 0n) || Number.isNaN(v)); }
function iterSource(v, what) {
    if (v instanceof IterObject) return v.drain();
    if (Array.isArray(v)) return v.slice();
    if (v instanceof SetObject) return Array.from(v.iterable());
    throw new Error(`${what} requires an array or Set`);
}
function iterLen(r, def) { return r === undefined || r === null ? def : Math.trunc(Number(r)); }
function* permGen(pool, r) {
    const n = pool.length;
    if (r < 0 || r > n) return;
    const idx = Array.from({ length: n }, (_, i) => i);
    const cyc = Array.from({ length: r }, (_, i) => n - i);
    yield idx.slice(0, r).map(i => pool[i]);
    for (;;) {
        let i = r - 1;
        for (; i >= 0; i--) {
            cyc[i]--;
            if (cyc[i] === 0) {
                idx.push(idx.splice(i, 1)[0]);
                cyc[i] = n - i;
            } else {
                const j = n - cyc[i];
                [idx[i], idx[j]] = [idx[j], idx[i]];
                yield idx.slice(0, r).map(k => pool[k]);
                break;
            }
        }
        if (i < 0) return;
    }
}
function* prodGen(pools) {
    if (pools.some(p => p.length === 0)) return;
    const n = pools.length;
    const idx = new Array(n).fill(0);
    yield idx.map((k, i) => pools[i][k]);
    for (;;) {
        let i = n - 1;
        while (i >= 0) {
            idx[i]++;
            if (idx[i] < pools[i].length) break;
            idx[i] = 0;
            i--;
        }
        if (i < 0) return;
        yield idx.map((k, j) => pools[j][k]);
    }
}
function* combGen(pool, r) {
    const n = pool.length;
    if (r < 0 || r > n) return;
    const idx = Array.from({ length: r }, (_, i) => i);
    yield idx.map(i => pool[i]);
    for (;;) {
        let i = r - 1;
        while (i >= 0 && idx[i] === i + n - r) i--;
        if (i < 0) return;
        idx[i]++;
        for (let j = i + 1; j < r; j++) idx[j] = idx[j - 1] + 1;
        yield idx.map(k => pool[k]);
    }
}

// Default order for sort()/sorted() without a comparator: numbers (and BigInts) numerically, arrays
// element by element (recursively), Points by x, y, z; everything else by string value (code units).
// Mixed kinds fall back to string order. NaN sorts last.
function defaultCompare(a, b, depth = 0) {
    const na = typeof a === 'number' || typeof a === 'bigint';
    const nb = typeof b === 'number' || typeof b === 'bigint';
    if (na && nb) {
        if (a < b) return -1;
        if (a > b) return 1;
        const aNaN = a !== a, bNaN = b !== b;
        return aNaN === bNaN ? 0 : aNaN ? 1 : -1;
    }
    if (Array.isArray(a) && Array.isArray(b) && depth < MAX_CMP_DEPTH) {
        const n = Math.min(a.length, b.length);
        for (let i = 0; i < n; i++) {
            const c = defaultCompare(a[i], b[i], depth + 1);
            if (c !== 0) return c;
        }
        return a.length - b.length;
    }
    if (a instanceof PointObject && b instanceof PointObject) {
        return (a.x - b.x) || (a.y - b.y) || ((a.z || 0) - (b.z || 0));
    }
    const sa = String(a), sb = String(b);
    return sa < sb ? -1 : sa > sb ? 1 : 0;
}

function sortCollection(value, compareFn = null) {
    if (Array.isArray(value)) {
        const copy = [...value];
        if (compareFn && typeof compareFn === 'function') {
            return copy.sort((a, b) => comparatorResult(compareFn(a, b)));
        }
        return copy.sort((a, b) => defaultCompare(a, b));
    }
    if (!(value instanceof Map)) {
        throw new Error('sort() requires an array or map');
    }
    if (compareFn !== undefined && compareFn !== null && typeof compareFn !== 'function') {
        throw new Error('sort() comparator must be a function');
    }
    const entries = [...value.entries()];
    if (compareFn == null && entries.length) {
        const type = typeof entries[0][0];
        const numeric = type === 'number' || type === 'bigint';
        if ((!numeric && type !== 'string') ||
            entries.some(entry => numeric
                ? (typeof entry[0] !== 'bigint' && (typeof entry[0] !== 'number' || !Number.isFinite(entry[0])))
                : typeof entry[0] !== type)) {
            throw new Error('sort() requires map keys to be all finite numbers or all strings, or a comparator');
        }
    }
    entries.sort((a, b) => {
        if (compareFn != null) {
            const result = comparatorResult(compareFn(a, b));
            if (typeof result !== 'number' || !Number.isFinite(result)) {
                throw new Error('sort() map comparator must return a finite number');
            }
            return result;
        }
        return a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0;
    });
    return entries;
}

// ============= GRID OBJECT =============
class GridObject {
    constructor(data, interpreter) {
        if (!Array.isArray(data) || data.length === 0) {
            throw new GridLangError('Grid requires a 2D array', null, null, 'TypeError');
        }
        if (!Array.isArray(data[0])) {
            throw new GridLangError('Grid requires a 2D array', null, null, 'TypeError');
        }

        this.data = data;
        this.interpreter = interpreter;
        this.height = data.length;
        this.width = data[0].length;
        this.diags = false; // Default: 4-directional (no diagonals)
        this.cellSize = 10; // Default cell size in pixels
        this.colorMap = {
            '.': '#f0f0f0',
            '#': '#333333'
        }; // Default colorMap for common AoC patterns
    }

    get(x, y) {
        if (x instanceof PointObject) [x, y] = [x.x, x.y];
        if (!this.inBounds(x, y)) {
            return null;
        }
        return this.data[y][x];
    }

    set(x, y, value) {
        if (x instanceof PointObject) [x, y, value] = [x.x, x.y, y];
        if (!this.inBounds(x, y)) {
            throw new GridLangError(`Grid index out of bounds: (${x}, ${y})`, null, null, 'IndexError');
        }
        this.data[y][x] = value;
    }

    inBounds(x, y) {
        if (x instanceof PointObject) [x, y] = [x.x, x.y];
        return x >= 0 && x < this.width && y >= 0 && y < this.height;
    }

    #neighborPoints(x, y, dirs) {
        if (x instanceof PointObject) [x, y] = [x.x, x.y];
        return dirs.map(([dx, dy]) => [x + dx, y + dy])
            .filter(([nx, ny]) => this.inBounds(nx, ny)).map(([nx, ny]) => new PointObject(nx, ny));
    }

    n4(x, y) { return this.#neighborPoints(x, y, [[0, -1], [-1, 0], [1, 0], [0, 1]]); }

    n8(x, y) { return this.#neighborPoints(x, y, [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]]); }

    // points(value or predicate) -> every matching cell as a Point
    points(match) {
        const out = [];
        for (let y = 0; y < this.height; y++) {
            for (let x = 0; x < this.width; x++) {
                const c = this.data[y][x];
                if (typeof match === 'function' ? truthyValue(match(c)) : equalValues(c, match)) out.push(new PointObject(x, y));
            }
        }
        return out;
    }

    // ---- search helpers: reach / path / dijkstra (see search.go for the contract) ----
    #pointArg(p, who) {
        if (!(p instanceof PointObject) || p.hasZ || !this.inBounds(p.x, p.y) || !Number.isInteger(p.x) || !Number.isInteger(p.y)) {
            throw new GridLangError(`Grid.${who}() requires an in-bounds 2D Point`, null, null, 'TypeError');
        }
        return p;
    }

    #wallTest(v) {
        if (v === undefined || v === null) return () => true;
        if (typeof v === 'function') return c => truthyValue(v(c));
        return c => !equalValues(c, v);
    }

    #stepper(ok) {
        const dirs = this.diags
            ? [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]]
            : [[0, -1], [-1, 0], [1, 0], [0, 1]];
        return p => {
            const out = [];
            for (const [dx, dy] of dirs) {
                const nx = p.x + dx, ny = p.y + dy;
                if (this.inBounds(nx, ny) && ok(this.data[ny][nx])) out.push(new PointObject(nx, ny));
            }
            return out;
        };
    }

    #goal(to, who) {
        if (typeof to === 'function') return p => truthyValue(to(this.data[p.y][p.x]));
        return goalFn(this.#pointArg(to, who));
    }

    reach(start, passable, maxDepth = Infinity) {
        const from = this.#pointArg(start, 'reach');
        return searchReach([from], this.#stepper(this.#wallTest(passable)), typeof maxDepth === 'number' ? maxDepth : Infinity);
    }

    path(start, to, passable) {
        const from = this.#pointArg(start, 'path');
        if (to === undefined) throw new GridLangError('Grid.path() requires a goal', null, null, 'TypeError');
        return searchPath([from], this.#stepper(this.#wallTest(passable)), this.#goal(to, 'path'));
    }

    dijkstra(start, cost, to) {
        const from = this.#pointArg(start, 'dijkstra');
        if (typeof cost !== 'function') throw new GridLangError('Grid.dijkstra() requires a cost function', null, null, 'TypeError');
        const goal = to === undefined ? null : this.#goal(to, 'dijkstra');
        const dirs = this.#stepper(() => true);
        const next = p => {
            const out = [];
            for (const n of dirs(p)) {
                const c = cost(this.data[n.y][n.x]);
                if (c === null || c === undefined || c === false) continue;
                out.push({ state: n, cost: checkCost(c, 'Grid.dijkstra() cost must be a finite non-negative number, or null for a wall') });
            }
            return out;
        };
        return searchDijkstra([from], next, goal);
    }

    neighbors(x, y, callback) {
        if (x instanceof PointObject) [x, y, callback] = [x.x, x.y, y];
        const directions = this.diags
            ? [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]]
            : [[0, -1], [-1, 0], [1, 0], [0, 1]]; // 4-directional: up, left, right, down

        for (const [dx, dy] of directions) {
            const nx = x + dx;
            const ny = y + dy;
            if (this.inBounds(nx, ny)) {
                callback(nx, ny, this.data[ny][nx]);
            }
        }
    } visit(callback) {
        for (let y = 0; y < this.height; y++) {
            for (let x = 0; x < this.width; x++) {
                callback(x, y, this.data[y][x]);
            }
        }
    }

    find(predicate) {
        for (let y = 0; y < this.height; y++) {
            for (let x = 0; x < this.width; x++) {
                if (predicate(this.data[y][x])) {
                    return [x, y];
                }
            }
        }
        return null;
    }

    count(value) {
        let total = 0;
        for (let y = 0; y < this.height; y++) {
            for (let x = 0; x < this.width; x++) {
                if (equalValues(this.data[y][x], value)) {
                    total++;
                }
            }
        }
        return total;
    }

    #validateRows() {
        if (this.data.some(row => !Array.isArray(row) || row.length !== this.width)) {
            throw new GridLangError('Grid operation requires rectangular rows', null, null, 'TypeError');
        }
    }

    rows() {
        this.#validateRows();
        return this.data.map(row => [...row]);
    }

    columns() {
        this.#validateRows();
        return Array.from({ length: this.width }, (_, x) => this.data.map(row => row[x]));
    }

    #transformed(data) {
        if (data.length === 0) {
            throw new GridLangError('Cannot transform a grid with no columns', null, null, 'TypeError');
        }
        const grid = new GridObject(data, this.interpreter);
        grid.diags = this.diags;
        grid.cellSize = this.cellSize;
        grid.colorMap = this.colorMap instanceof Map
            ? mapFromPairs([...this.colorMap.entries()])
            : { ...this.colorMap };
        return grid;
    }

    len() { return this.height; }
    copy() { this.#validateRows(); return this.#transformed(this.data.map(row => row.slice())); }
    map(fn) {
        if (typeof fn !== 'function') throw new GridLangError('Grid.map() requires a function', null, null, 'TypeError');
        this.#validateRows();
        return this.#transformed(this.data.map((row, y) => row.map((cell, x) => fn(cell, new PointObject(x, y)))));
    }
    toString() { return this.data.toString(); }

    transpose() { return this.#transformed(this.columns()); }
    rotateCW() { return this.#transformed(this.columns().map(column => column.reverse())); }
    rotateCCW() { return this.#transformed(this.columns().reverse()); }

    draw() {
        if (!this.interpreter.canvas || !this.interpreter.ctx) {
            throw new GridLangError('Canvas not available', null, null, 'RuntimeError');
        }

        const ctx = this.interpreter.ctx;
        const canvas = this.interpreter.canvas;

        // Resize canvas if needed
        const requiredWidth = this.width * this.cellSize;
        const requiredHeight = this.height * this.cellSize;

        if (canvas.width !== requiredWidth || canvas.height !== requiredHeight) {
            canvas.width = requiredWidth;
            canvas.height = requiredHeight;
        }

        // Draw each cell
        for (let y = 0; y < this.height; y++) {
            for (let x = 0; x < this.width; x++) {
                const value = this.data[y][x];
                // Handle both Map and plain object colorMaps
                let color;
                if (this.colorMap instanceof Map) {
                    color = this.colorMap.get(value) || '#ffffff';
                } else {
                    color = this.colorMap[value] || '#ffffff';
                }

                ctx.fillStyle = color;
                ctx.fillRect(x * this.cellSize, y * this.cellSize, this.cellSize, this.cellSize);

                // Draw grid lines
                ctx.strokeStyle = '#cccccc';
                ctx.lineWidth = 1;
                ctx.strokeRect(x * this.cellSize, y * this.cellSize, this.cellSize, this.cellSize);
            }
        }
    }
}

class Regex {
    constructor(pattern) {
        this.pattern = pattern;
        try {
            this.compiled = new RegExp(pattern);
        } catch (e) {
            throw new GridLangError(`Invalid regex pattern: ${pattern}`, null, null, 'RuntimeError');
        }
    }

    test(str) {
        return this.compiled.test(String(str));
    }

    match(str) {
        const m = this.compiled.exec(String(str));
        return m ? m[0] : null;
    }

    groups(str) {
        const m = this.compiled.exec(String(str));
        if (!m) return null;

        // Check if there are named groups
        if (m.groups && Object.keys(m.groups).length > 0) {
            // Return Map object with named groups
            const groupMap = new PointMap();
            for (const [name, value] of Object.entries(m.groups)) {
                groupMap.set(name, value);
            }
            return groupMap;
        }

        // Return array for positional groups
        return Array.from(m).slice(1);
    }

    find_all(str) {
        const global = new RegExp(this.pattern, 'g');
        const matches = [];
        let m;
        while ((m = global.exec(String(str))) !== null) {
            matches.push(m[0]);
        }
        return matches;
    }

    replace(str, replacement) {
        const global = new RegExp(this.pattern, 'g');
        return String(str).replace(global, String(replacement));
    }

    split(str) {
        return String(str).split(this.compiled);
    }

    toString() {
        return `r"${this.pattern}"`;
    }
}

// Export for Node.js
if (typeof module !== 'undefined' && module.exports) {
    module.exports = { IterObject, toIter, enumerateIter, windowsIter, chunksIter, permGen, combGen, prodGen, iterSource, iterLen, GridLangError, Regex, GridObject, PointObject, PointMap, equalValues, compareValues, bitop, bitNot, expandPoint, indexOfValue, containsValue, valueSet, arithmetic, bigintRange, numericBuiltins, createMathObject, createHashObject, createSearchObject, CollectionObject, CounterObject, SetObject, collectionBuiltins, sortCollection, removeMapKey, inputLines };
} else if (typeof window !== 'undefined') {
    // Browser: expose globally
    window.GridLangError = GridLangError;
    window.Regex = Regex;
    window.GridObject = GridObject;
    window.PointObject = PointObject;
    window.PointMap = PointMap;
    window.equalValues = equalValues;
    window.compareValues = compareValues;
    window.bitop = bitop;
    window.bitNot = bitNot;
    window.expandPoint = expandPoint;
    window.indexOfValue = indexOfValue;
    window.containsValue = containsValue;
    window.valueSet = valueSet;
    window.arithmetic = arithmetic;
    window.bigintRange = bigintRange;
    window.numericBuiltins = numericBuiltins;
    window.createMathObject = createMathObject;
    window.createHashObject = createHashObject;
    window.createSearchObject = createSearchObject;
    window.CollectionObject = CollectionObject;
    window.CounterObject = CounterObject;
    window.IterObject = IterObject;
    window.permGen = permGen;
    window.combGen = combGen;
    window.prodGen = prodGen;
    window.toIter = toIter;
    window.enumerateIter = enumerateIter;
    window.windowsIter = windowsIter;
    window.chunksIter = chunksIter;
    window.iterSource = iterSource;
    window.iterLen = iterLen;
    window.SetObject = SetObject;
    window.collectionBuiltins = collectionBuiltins;
    window.sortCollection = sortCollection;
    window.removeMapKey = removeMapKey;
    window.inputLines = inputLines;
}

