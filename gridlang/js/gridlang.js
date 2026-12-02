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

function equalValues(a, b) {
    if (a instanceof PointObject && b instanceof PointObject) {
        return a.x === b.x && a.y === b.y && a.z === b.z;
    }
    if ((typeof a === 'bigint' && typeof b === 'number') ||
        (typeof a === 'number' && typeof b === 'bigint')) {
        return a == b;
    }
    return a === b;
}

class PointMap extends Map {
    #points = new Map();
    #integers = new Map();

    #integerKey(key) {
        if (typeof key === 'bigint') return key;
        if (typeof key === 'number' && Number.isFinite(key) && Number.isInteger(key)) return BigInt(key);
        return null;
    }

    has(key) {
        if (key instanceof PointObject) {
            return this.#points.get(key.x)?.get(key.y)?.has(key.z) ?? false;
        }
        const integer = this.#integerKey(key);
        if (integer !== null) return this.#integers.has(integer);
        return super.has(key);
    }

    get(key) {
        if (key instanceof PointObject) {
            const point = this.#points.get(key.x)?.get(key.y)?.get(key.z);
            return point === undefined ? undefined : super.get(point);
        }
        const integer = this.#integerKey(key);
        if (integer !== null) return this.#integers.has(integer) ? super.get(this.#integers.get(integer)) : undefined;
        return super.get(key);
    }

    set(key, value) {
        if (key instanceof PointObject) {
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
    }
}

function expandPoint(args, index, dimensions = 2) {
    const point = args[index];
    if (!(point instanceof PointObject)) return args;
    const coordinates = dimensions === 3 ? [point.x, point.y, point.z] : [point.x, point.y];
    return [...args.slice(0, index), ...coordinates, ...args.slice(index + 1)];
}

function indexOfValue(array, value) {
    return value instanceof PointObject || typeof value === 'number' || typeof value === 'bigint'
        ? array.findIndex(item => equalValues(item, value))
        : array.indexOf(value);
}

function containsValue(array, value) {
    if (value instanceof PointObject || typeof value === 'bigint' ||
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
        case '+': return a + b;
        case '-': return a - b;
        case '*': return a * b;
        case '/': return a / b;
        case '%': return a % b;
        case '**': return typeof a === 'bigint' ? a ** b : Math.pow(a, b);
        default: throw new Error(`Unknown arithmetic operator: ${op}`);
    }
}

function comparatorResult(value) {
    if (typeof value === 'bigint') return value < 0n ? -1 : value > 0n ? 1 : 0;
    return value;
}

function numericMinMax(values, minimum) {
    if (!values.some(value => typeof value === 'bigint')) {
        return (minimum ? Math.min : Math.max)(...values);
    }
    const integers = values.map(value => bigintOperands(value, 0n)[0]);
    return integers.reduce((result, value) => (minimum ? value < result : value > result) ? value : result);
}

const numericBuiltins = {
    bigint: toBigInt,
    abs: value => typeof value === 'bigint' ? (value < 0n ? -value : value) : Math.abs(value),
    pow: (a, b) => arithmetic('**', a, b),
    min: (...values) => numericMinMax(values, true),
    max: (...values) => numericMinMax(values, false)
};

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
}

class SetObject extends CollectionObject {
    static members = ['add', 'remove', 'has', 'size', 'isEmpty', 'clear', 'values', 'union', 'intersect', 'diff'];
    #values = new PointMap();

    constructor(values = []) {
        super();
        if (!Array.isArray(values)) {
            throw new Error('Set() requires an array of values');
        }
        for (const value of values) this.#values.set(value, true);
    }

    add(value) { this.#values.set(value, true); return null; }
    remove(value) { return this.#values.delete(value); }
    has(value) { return this.#values.has(value); }
    size() { return this.#values.size; }
    isEmpty() { return this.#values.size === 0; }
    clear() { this.#values.clear(); return null; }
    values() { return [...this.#values.keys()]; }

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

    pairs() { return [...this.#counts.entries()]; }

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

function sortCollection(value, compareFn = null) {
    if (Array.isArray(value)) {
        const copy = [...value];
        if (compareFn && typeof compareFn === 'function') {
            return copy.sort((a, b) => comparatorResult(compareFn(a, b)));
        }
        return copy.sort((a, b) => {
            const aStr = String(a);
            const bStr = String(b);
            return aStr < bStr ? -1 : aStr > bStr ? 1 : 0;
        });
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

// GridLang Interpreter - Runtime execution
// ============= INTERPRETER =============
class ReturnValue {
    constructor(value) {
        this.value = value;
    }
}

class BreakException {
    constructor() {
        this.isBreak = true;
    }
}

class ContinueException {
    constructor() {
        this.isContinue = true;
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

class Environment {
    constructor(parent = null) {
        this.vars = {};
        this.parent = parent;
    }

    get(name) {
        if (name in this.vars) {
            return this.vars[name];
        } else if (this.parent) {
            return this.parent.get(name);
        } else {
            // Helpful error for common f-string mistake
            if (name === 'f') {
                throw new GridLangError(`Undefined variable: ${name}. Did you mean to use an f-string? F-strings require no space between 'f' and the quote: f"..." not f "..."`, null, null, 'RuntimeError');
            }
            throw new GridLangError(`Undefined variable: ${name}`, null, null, 'RuntimeError');
        }
    }

    set(name, value) {
        this.vars[name] = value;
    }

    update(name, value) {
        if (name in this.vars) {
            this.vars[name] = value;
        } else if (this.parent) {
            this.parent.update(name, value);
        } else {
            throw new GridLangError(`Undefined variable: ${name}`, null, null, 'RuntimeError');
        }
    }
}

class Interpreter {
    constructor(canvas, canvas3d, consoleElement, renderer3d, inputData, canvasContainer, inputsMap = null) {
        this.canvas = canvas;
        this.canvas3d = canvas3d;
        this.ctx = canvas ? canvas.getContext('2d') : null;
        this.consoleElement = consoleElement;
        this.renderer3d = renderer3d;
        this.inputData = inputData || '';
        this.canvasContainer = canvasContainer;
        this.inputsMap = inputsMap || {};
        this.globalEnv = new Environment();
        this.gridSize = 0;
        this.cellSize = 0;
        this.gridRows = 0;
        this.gridCols = 0;
        this.renderingMode = 'console'; // 'console', '2d', or '3d'

        // Debug mode
        this.debugEnabled = false;

        // Print buffer for performance
        this.printBuffer = [];
        this.printBufferSize = 100; // Flush every 100 lines
        this.lastFlushTime = 0;
        this.flushInterval = 50; // Flush every 50ms minimum
        this.cachedConsoleHTML = ''; // Cache innerHTML to avoid DOM reads

        // Animation recording
        this.recordingFrames = [];
        this.isRecording = false;

        this.setupBuiltins();
    }

    setupBuiltins() {
        for (const [name, constructor] of Object.entries(collectionBuiltins)) {
            this.globalEnv.set(name, constructor);
        }
        this.globalEnv.set('sort', sortCollection);

        // Print function with buffering
        this.globalEnv.set('print', (...args) => {
            const msg = args.map(a => this.toString(a)).join(' ');
            this.logBuffered(msg, 'output');
        });

        // Debug function - only outputs when debug is enabled
        this.globalEnv.set('debug', (...args) => {
            if (this.debugEnabled) {
                const msg = args.map(a => this.toString(a)).join(' ');
                this.logBuffered(msg, 'debug');
            }
        });

        // Enable/disable debug output
        this.globalEnv.set('set_debug', (enabled) => {
            this.debugEnabled = !!enabled;
        });

        // Assert function
        this.globalEnv.set('assert', (condition, message = 'Assertion failed') => {
            if (!condition) {
                throw new Error(message);
            }
        });

        // Range function
        this.globalEnv.set('range', (start, end, step = 1) => {
            if ([start, end, step].some(value => typeof value === 'bigint')) return bigintRange(start, end, step);
            if (end === undefined) {
                end = start;
                start = 0;
            }

            const result = [];
            if (step > 0) {
                for (let i = start; i < end; i += step) {
                    result.push(i);
                }
            } else {
                for (let i = start; i > end; i += step) {
                    result.push(i);
                }
            }
            return result;
        });

        // Math functions
        for (const [name, fn] of Object.entries(numericBuiltins)) this.globalEnv.set(name, fn);
        this.globalEnv.set('math', createMathObject());
        this.globalEnv.set('sqrt', Math.sqrt);
        this.globalEnv.set('floor', Math.floor);
        this.globalEnv.set('ceil', Math.ceil);
        this.globalEnv.set('round', Math.round);
        this.globalEnv.set('sin', Math.sin);
        this.globalEnv.set('cos', Math.cos);
        this.globalEnv.set('tan', Math.tan);
        this.globalEnv.set('random', () => Math.random());

        this.globalEnv.set('clamp', (val, min, max) => {
            if (typeof val !== 'number' || typeof min !== 'number' || typeof max !== 'number') return 0;
            return Math.min(Math.max(val, min), max);
        });

        this.globalEnv.set('lerp', (start, end, t) => {
            if (typeof start !== 'number' || typeof end !== 'number' || typeof t !== 'number') return 0;
            return start + (end - start) * t;
        });

        this.globalEnv.set('sign', (num) => {
            if (typeof num !== 'number') return 0;
            return Math.sign(num);
        });

        // Abstract Data Type functions
        this.globalEnv.set('keys', (obj) => {
            if (obj instanceof Map) {
                return Array.from(obj.keys());
            } else if (typeof obj === 'object' && obj !== null && !Array.isArray(obj)) {
                // For JS objects used as maps internally (less common in gridlang env but possible)
                return Object.keys(obj);
            }
            return [];
        });

        this.globalEnv.set('values', (obj) => {
            if (obj instanceof Map) {
                return Array.from(obj.values());
            } else if (typeof obj === 'object' && obj !== null && !Array.isArray(obj)) {
                return Object.values(obj);
            }
            return [];
        });

        // Array functions
        this.globalEnv.set('len', (arr) => {
            if (Array.isArray(arr) || typeof arr === 'string') {
                return arr.length;
            } else if (arr instanceof CollectionObject) {
                return arr.size();
            } else if (arr instanceof Map) {
                return arr.size;
            }
            return 0;
        });

        this.globalEnv.set('append', (arr, val) => {
            if (Array.isArray(arr)) {
                arr.push(val);
            }
            return arr;
        });

        this.globalEnv.set('add', (arr, val, index = null) => {
            if (Array.isArray(arr)) {
                if (index === null) {
                    arr.push(val);
                } else {
                    // Ensure index is an integer
                    const idx = typeof index === 'number' ? Math.floor(index) : 0;
                    // Splice inserts at index
                    arr.splice(idx, 0, val);
                }
            }
            return arr;
        });

        this.globalEnv.set('remove', (arr, ...args) => {
            if (arr instanceof Map) {
                return removeMapKey(arr, args);
            }
            const index = args[0] === undefined ? null : args[0];
            if (Array.isArray(arr)) {
                if (index === null) {
                    // Pop from end if no index specified
                    return arr.pop();
                } else {
                    // Remove at index
                    const idx = typeof index === 'number' ? Math.floor(index) : 0;
                    const removed = arr.splice(idx, 1);
                    return removed.length > 0 ? removed[0] : null;
                }
            }
            return null;
        });

        // Set Operations
        this.globalEnv.set('merge', (arr1, arr2) => {
            if (!Array.isArray(arr1) || !Array.isArray(arr2)) return [];
            return arr1.concat(arr2);
        });

        this.globalEnv.set('diff', (arr1, arr2) => {
            if (!Array.isArray(arr1) || !Array.isArray(arr2)) return [];
            const set2 = valueSet(arr2);
            return arr1.filter(x => !set2.has(x));
        });

        this.globalEnv.set('intersect', (arr1, arr2) => {
            if (!Array.isArray(arr1) || !Array.isArray(arr2)) return [];
            const set2 = valueSet(arr2);
            // Unique intersection
            const set1 = valueSet(arr1);
            return [...set1.keys()].filter(x => set2.has(x));
        });

        this.globalEnv.set('union', (arr1, arr2) => {
            if (!Array.isArray(arr1) || !Array.isArray(arr2)) return [];
            return [...valueSet([...arr1, ...arr2]).keys()];
        });

        // Type conversion functions
        this.globalEnv.set('str', (val) => {
            if (val === null) return 'null';
            if (val === undefined) return 'undefined';
            if (val instanceof SetObject) return this.toString(val);
            if (typeof val === 'string') return val;
            if (typeof val === 'number') return val.toString();
            if (typeof val === 'boolean') return val.toString();
            if (Array.isArray(val)) return '[' + val.map(v => this.toString(v)).join(', ') + ']';
            return String(val);
        });

        this.globalEnv.set('int', (val) => {
            if (typeof val === 'bigint') {
                if (val > BigInt(Number.MAX_SAFE_INTEGER) || val < BigInt(Number.MIN_SAFE_INTEGER)) {
                    throw new Error('int() cannot safely convert this BigInt');
                }
                return Number(val);
            }
            if (typeof val === 'number') return Math.floor(val);
            if (typeof val === 'string') {
                const parsed = parseInt(val, 10);
                return isNaN(parsed) ? 0 : parsed;
            }
            if (typeof val === 'boolean') return val ? 1 : 0;
            return 0;
        });

        this.globalEnv.set('float', (val) => {
            if (typeof val === 'bigint') return Number(val);
            if (typeof val === 'number') return val;
            if (typeof val === 'string') {
                const parsed = parseFloat(val);
                return isNaN(parsed) ? 0.0 : parsed;
            }
            if (typeof val === 'boolean') return val ? 1.0 : 0.0;
            return 0.0;
        });

        this.globalEnv.set('bool', (val) => {
            return this.isTruthy(val);
        });

        // String manipulation functions
        this.globalEnv.set('substr', (str, start, length = null) => {
            if (typeof str !== 'string') return '';
            if (length === null) {
                return str.substring(start);
            }
            return str.substring(start, start + length);
        });

        this.globalEnv.set('slice', (strOrArr, start, end = null) => {
            if (typeof strOrArr === 'string' || Array.isArray(strOrArr)) {
                if (end === null) {
                    return strOrArr.slice(start);
                }
                return strOrArr.slice(start, end);
            }
            return null;
        });

        this.globalEnv.set('split', (str, separator = ' ') => {
            if (typeof str !== 'string') return [];
            if (separator === '') {
                return str.split('');
            }
            return str.split(separator);
        });

        this.globalEnv.set('join', (arr, separator = '') => {
            if (!Array.isArray(arr)) return '';
            return arr.join(separator);
        });

        this.globalEnv.set('upper', (str) => {
            if (typeof str !== 'string') return '';
            return str.toUpperCase();
        });

        this.globalEnv.set('lower', (str) => {
            if (typeof str !== 'string') return '';
            return str.toLowerCase();
        });

        this.globalEnv.set('trim', (str) => {
            if (typeof str !== 'string') return '';
            return str.trim();
        });

        this.globalEnv.set('replace', (str, search, replacement) => {
            if (typeof str !== 'string') return '';
            return str.replace(new RegExp(search, 'g'), replacement);
        });

        this.globalEnv.set('starts_with', (str, prefix) => {
            if (typeof str !== 'string') return false;
            return str.startsWith(prefix);
        });

        this.globalEnv.set('ends_with', (str, suffix) => {
            if (typeof str !== 'string') return false;
            return str.endsWith(suffix);
        });

        this.globalEnv.set('contains', (strOrArr, item) => {
            if (typeof strOrArr === 'string') {
                return strOrArr.includes(item);
            } else if (Array.isArray(strOrArr)) {
                return containsValue(strOrArr, item);
            }
            return false;
        });

        this.globalEnv.set('index_of', (strOrArr, item) => {
            if (Array.isArray(strOrArr)) return indexOfValue(strOrArr, item);
            if (typeof strOrArr === 'string') {
                return strOrArr.indexOf(item);
            }
            return -1;
        });

        this.globalEnv.set('char_at', (str, index) => {
            if (typeof str !== 'string') return '';
            return str.charAt(index);
        });

        this.globalEnv.set('char_code', (str, index = 0) => {
            if (typeof str !== 'string') return 0;
            return str.charCodeAt(index);
        });

        this.globalEnv.set('from_char_code', (code) => {
            return String.fromCharCode(code);
        });

        this.globalEnv.set('repeat', (str, count) => {
            if (typeof str !== 'string') return '';
            return str.repeat(Math.max(0, count));
        });

        this.globalEnv.set('reverse', (strOrArr) => {
            if (typeof strOrArr === 'string') {
                return strOrArr.split('').reverse().join('');
            } else if (Array.isArray(strOrArr)) {
                return [...strOrArr].reverse();
            }
            return strOrArr;
        });

        // Grid drawing functions
        this.globalEnv.set('init_2d', (gridSize, cellSize = 20) => {
            // Auto-switch to 2D mode
            this.renderingMode = '2d';
            if (this.canvasContainer) {
                this.canvasContainer.classList.remove('console-only');
            }
            this.canvas.style.display = 'block';
            this.canvas3d.style.display = 'none';

            // gridSize can be a number (for square grid) or [rows, cols]
            let rows, cols;
            if (Array.isArray(gridSize)) {
                [rows, cols] = gridSize;
            } else {
                rows = cols = gridSize;
            }

            this.gridRows = rows;
            this.gridCols = cols;
            this.cellSize = cellSize;

            this.canvas.width = cols * cellSize;
            this.canvas.height = rows * cellSize;

            this.ctx.fillStyle = 'white';
            this.ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);

            this.ctx.strokeStyle = '#ddd';
            this.ctx.lineWidth = 1;

            for (let i = 0; i <= rows; i++) {
                this.ctx.beginPath();
                this.ctx.moveTo(0, i * cellSize);
                this.ctx.lineTo(cols * cellSize, i * cellSize);
                this.ctx.stroke();
            }

            for (let j = 0; j <= cols; j++) {
                this.ctx.beginPath();
                this.ctx.moveTo(j * cellSize, 0);
                this.ctx.lineTo(j * cellSize, rows * cellSize);
                this.ctx.stroke();
            }
        });

        this.globalEnv.set('set_cell', (...args) => {
            const point = args[0] instanceof PointObject;
            let [row, col, color = 'black'] = expandPoint(args, 0);
            if (point) [row, col] = [col, row];
            if (row < 0 || row >= this.gridRows || col < 0 || col >= this.gridCols) {
                return;
            }

            this.ctx.fillStyle = color;
            this.ctx.fillRect(
                col * this.cellSize + 1,
                row * this.cellSize + 1,
                this.cellSize - 2,
                this.cellSize - 2
            );
        });

        this.globalEnv.set('clear_canvas', () => {
            this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
        });

        this.globalEnv.set('set_pixel', (...args) => {
            const [x, y, color = 'black'] = expandPoint(args, 0);
            this.ctx.fillStyle = color;
            this.ctx.fillRect(x, y, 1, 1);
        });

        this.globalEnv.set('draw_line', (...args) => {
            const [x1, y1, x2, y2, color = 'black', width = 1] = expandPoint(expandPoint(args, 0), 2);
            this.ctx.strokeStyle = color;
            this.ctx.lineWidth = width;
            this.ctx.beginPath();
            this.ctx.moveTo(x1, y1);
            this.ctx.lineTo(x2, y2);
            this.ctx.stroke();
        });

        this.globalEnv.set('draw_circle', (...args) => {
            const [x, y, radius, color = 'black', fill = true] = expandPoint(args, 0);
            this.ctx.beginPath();
            this.ctx.arc(x, y, radius, 0, Math.PI * 2);
            if (fill) {
                this.ctx.fillStyle = color;
                this.ctx.fill();
            } else {
                this.ctx.strokeStyle = color;
                this.ctx.stroke();
            }
        });

        this.globalEnv.set('draw_rect', (...args) => {
            const [x, y, width, height, color = 'black', fill = true] = expandPoint(args, 0);
            if (fill) {
                this.ctx.fillStyle = color;
                this.ctx.fillRect(x, y, width, height);
            } else {
                this.ctx.strokeStyle = color;
                this.ctx.strokeRect(x, y, width, height);
            }
        });

        // Color utilities
        this.globalEnv.set('rgb', (r, g, b) => {
            return `rgb(${r}, ${g}, ${b})`;
        });

        this.globalEnv.set('hsl', (h, s, l) => {
            return `hsl(${h}, ${s}%, ${l}%)`;
        });

        // 3D Voxel functions
        this.globalEnv.set('init_3d', (voxelSize = 8, spacing = 10) => {
            if (this.renderer3d) {
                // Auto-show 3D canvas
                this.renderingMode = '3d';
                if (this.canvasContainer) {
                    this.canvasContainer.classList.remove('console-only');
                }
                this.canvas.style.display = 'none';
                this.canvas3d.style.display = 'block';

                // Ensure canvas fills container
                const container = this.canvas3d.parentElement;
                const containerWidth = container.clientWidth - 40;
                const containerHeight = container.clientHeight - 40;
                this.canvas3d.width = containerWidth;
                this.canvas3d.height = containerHeight;

                this.renderer3d.init(voxelSize, spacing);
                this.renderer3d.resize();
            }
        });

        this.globalEnv.set('set_voxel', (...args) => {
            const [x, y, z, color = '#4ec9b0'] = expandPoint(args, 0, 3);
            if (this.renderer3d) {
                this.renderer3d.setVoxel(x, y, z, color);
            }
        });

        this.globalEnv.set('remove_voxel', (...args) => {
            const [x, y, z] = expandPoint(args, 0, 3);
            if (this.renderer3d) {
                this.renderer3d.removeVoxel(x, y, z);
            }
        });

        this.globalEnv.set('get_voxel', (...args) => {
            const [x, y, z] = expandPoint(args, 0, 3);
            if (this.renderer3d) {
                return this.renderer3d.getVoxel(x, y, z);
            }
            return null;
        });

        this.globalEnv.set('clear_3d', () => {
            if (this.renderer3d) {
                this.renderer3d.clear(false); // Don't reset camera on manual clear
            }
        });

        this.globalEnv.set('begin_3d_batch', () => {
            if (this.renderer3d) {
                this.renderer3d.beginBatch();
            }
        });

        this.globalEnv.set('end_3d_batch', () => {
            if (this.renderer3d) {
                this.renderer3d.endBatch();
            }
        });

        // Input data functions
        this.globalEnv.set('input_string', (filename = null) => {
            const data = filename ? (this.inputsMap[filename] || '') : this.inputData;
            return data;
        });

        this.globalEnv.set('input_lines', (first = null, second = null) =>
            inputLines(this.inputData, this.inputsMap, first, second));

        this.globalEnv.set('input_grid', (type = 'char', separator = null, filename = null) => {
            const data = filename ? (this.inputsMap[filename] || '') : this.inputData;
            const lines = data.split('\n').filter(line => line.trim().length > 0);

            // Smart separator detection if not provided
            if (separator === null) {
                if (type === 'char') {
                    separator = ''; // Each character
                } else {
                    // Auto-detect: check first line for comma or space
                    const firstLine = lines[0] || '';
                    if (firstLine.includes(',')) {
                        separator = ',';
                    } else {
                        separator = ' ';
                    }
                }
            }

            return lines.map(line => {
                let elements;
                if (separator === '') {
                    // Split into characters
                    elements = line.split('');
                } else {
                    elements = line.split(separator).filter(e => e.trim().length > 0);
                }

                // Convert based on type
                if (type === 'int') {
                    return elements.map(e => parseInt(e.trim())).filter(n => !isNaN(n));
                } else if (type === 'float') {
                    return elements.map(e => parseFloat(e.trim())).filter(n => !isNaN(n));
                } else if (type === 'word') {
                    return elements.map(e => e.trim());
                } else {
                    // 'char' or default
                    return elements;
                }
            });
        });

        // Timing functions
        this.globalEnv.set('time', () => {
            return Date.now() / 1000; // Return time in seconds
        });

        this.globalEnv.set('clock', () => {
            return performance.now() / 1000; // High-resolution time in seconds
        });

        this.globalEnv.set('benchmark', (func, iterations = 1) => {
            if (typeof func !== 'function') {
                throw new Error('benchmark() requires a function as first argument');
            }

            const start = performance.now();
            for (let i = 0; i < iterations; i++) {
                func();
            }
            const end = performance.now();
            const elapsed = (end - start) / 1000;

            this.log(`Benchmark: ${iterations} iteration(s) took ${elapsed.toFixed(6)}s (avg: ${(elapsed / iterations).toFixed(6)}s per call)`, 'output');

            return elapsed;
        });

        // Animation function - uses requestAnimationFrame for smooth 60fps animations
        this.globalEnv.set('animate', (callback, options = null) => {
            if (typeof callback !== 'function') {
                throw new Error('animate() requires a function as first argument');
            }

            // Handle options parameter
            let opts = { clear3d: false, batch3d: true };
            if (options instanceof Map) {
                options.forEach((value, key) => {
                    opts[key] = value;
                });
            } else if (options && typeof options === 'object') {
                opts = { ...opts, ...options };
            }

            // Stop any existing animation
            if (this.animationId) {
                cancelAnimationFrame(this.animationId);
            }

            this.animationRunning = true;
            this.animationStartTime = performance.now() / 1000;
            let frameCount = 0;

            const animate = () => {
                if (!this.animationRunning) return;

                frameCount++;
                const currentTime = performance.now() / 1000;
                const elapsed = currentTime - this.animationStartTime;

                try {
                    // Auto-batch 3D operations if enabled
                    if (opts.batch3d && this.renderer3d) {
                        this.renderer3d.beginBatch();
                    }

                    // Auto-clear 3D if enabled
                    if (opts.clear3d && this.renderer3d) {
                        this.renderer3d.clear(false); // Don't reset camera during animation
                    }

                    // Call callback and check if it returns false to stop
                    const result = callback(elapsed);

                    if (result === false) {
                        this.animationRunning = false;
                        // End batch if enabled
                        if (opts.batch3d && this.renderer3d) {
                            this.renderer3d.endBatch();
                        }
                        this.flushPrintBuffer();
                        const totalTime = elapsed.toFixed(3);
                        this.log(`Animation stopped: ${frameCount} frames in ${totalTime}s (avg: ${(frameCount / elapsed).toFixed(1)} fps)`, 'output');
                        // Call stop callback if provided
                        if (this.onAnimationStop) {
                            this.onAnimationStop();
                        }
                        return;
                    }

                    // End batch if enabled
                    if (opts.batch3d && this.renderer3d) {
                        this.renderer3d.endBatch();
                    }

                    // Capture frame if recording
                    if (this.isRecording) {
                        const frameData = {
                            elapsed: elapsed,
                            timestamp: performance.now()
                        };
                        if (this.canvas && this.renderingMode === '2d') {
                            frameData.imageData = this.canvas.toDataURL('image/png');
                        } else if (this.canvas3d && this.renderingMode === '3d') {
                            frameData.imageData = this.canvas3d.toDataURL('image/png');
                        }
                        this.recordingFrames.push(frameData);
                    }
                } catch (e) {
                    this.flushPrintBuffer();
                    this.log(`Animation error: ${e.message}`, 'error');
                    this.animationRunning = false;
                    const totalTime = (performance.now() / 1000 - this.animationStartTime).toFixed(3);
                    this.log(`Animation stopped: ${frameCount} frames in ${totalTime}s`, 'output');
                    // Call stop callback if provided
                    if (this.onAnimationStop) {
                        this.onAnimationStop();
                    }
                    return;
                }

                // Schedule next frame
                if (this.animationRunning) {
                    this.animationId = requestAnimationFrame(animate);
                }
            };

            this.animationId = requestAnimationFrame(animate);
        });

        // Stop animation
        this.globalEnv.set('stop_animation', () => {
            if (this.animationRunning) {
                this.animationRunning = false;
                if (this.animationId) {
                    cancelAnimationFrame(this.animationId);
                    clearInterval(this.animationInterval);
                    this.animationId = null;
                }
                this.log('Animation stopped by stop_animation()', 'output');
            }
        });

        // Start recording animation frames
        this.globalEnv.set('record_animation', () => {
            this.recordingFrames = [];
            this.isRecording = true;
            this.log('Recording animation frames...', 'output');
        });

        // Save animation as animated GIF
        this.globalEnv.set('save_animation_gif', (filename = 'animation.gif', delay = 33) => {
            if (!this.isRecording && this.recordingFrames.length === 0) {
                throw new Error('No animation frames recorded. Call record_animation() first and run an animation.');
            }

            this.isRecording = false;

            if (this.recordingFrames.length === 0) {
                this.log('No frames to save', 'error');
                return;
            }

            this.log(`Creating GIF from ${this.recordingFrames.length} frames...`, 'output');

            // Use GIF.js library
            if (typeof GIF === 'undefined') {
                throw new Error('GIF library not loaded');
            }

            const gif = new GIF({
                workers: 2,
                quality: 10,
                workerScript: 'gif.worker.js'
            });

            // Load all images and add frames to GIF
            let loadedCount = 0;
            const totalFrames = this.recordingFrames.length;

            this.recordingFrames.forEach((frameData, index) => {
                const img = new Image();
                img.onload = () => {
                    gif.addFrame(img, { delay: delay, copy: true });
                    loadedCount++;

                    // Start rendering when all frames are loaded
                    if (loadedCount === totalFrames) {
                        this.log('All frames loaded, rendering GIF...', 'output');
                        gif.render();
                    }
                };
                img.onerror = () => {
                    this.log(`Failed to load frame ${index}`, 'error');
                    loadedCount++;
                    if (loadedCount === totalFrames) {
                        gif.render();
                    }
                };
                img.src = frameData.imageData;
            });

            gif.on('finished', (blob) => {
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = filename;
                a.click();
                URL.revokeObjectURL(url);
                this.log(`GIF saved: ${filename} (${totalFrames} frames)`, 'output');
            });
        });

        // Stop recording
        this.globalEnv.set('stop_recording', () => {
            if (this.isRecording) {
                this.isRecording = false;
                this.log(`Recording stopped: ${this.recordingFrames.length} frames captured`, 'output');
            }
        });

        // Clear recorded frames
        this.globalEnv.set('clear_recording', () => {
            this.recordingFrames = [];
            this.isRecording = false;
            this.log('Recording cleared', 'output');
        });

        // Get recorded frames info
        this.globalEnv.set('get_animation_frames', () => {
            return JSON.stringify({
                frameCount: this.recordingFrames.length,
                isRecording: this.isRecording,
                renderingMode: this.renderingMode,
                timestamp: new Date().toISOString()
            });
        });

        // Grid constructor
        this.globalEnv.set('Grid', (data) => {
            return new GridObject(data, this);
        });
    }

    logBuffered(message, type = 'output') {
        // Store HTML with color spans for better performance
        let color;
        if (type === 'error') {
            color = '#f48771';
        } else if (type === 'debug') {
            color = '#888888'; // Grey for debug
        } else {
            color = '#4fc1ff'; // Blue for normal output
        }
        const escapedMsg = message.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
        this.printBuffer.push(`<span style="color:${color}">${escapedMsg}</span>`);

        // Flush if buffer is full or enough time has passed
        const now = performance.now();
        if (this.printBuffer.length >= this.printBufferSize ||
            (now - this.lastFlushTime) >= this.flushInterval) {
            this.flushPrintBuffer();
        }
    }

    flushPrintBuffer() {
        if (this.printBuffer.length === 0) return;

        // Build string in memory then write to DOM once
        this.cachedConsoleHTML += this.printBuffer.join('\n') + '\n';
        this.consoleElement.innerHTML = this.cachedConsoleHTML;
        this.consoleElement.scrollTop = this.consoleElement.scrollHeight;

        this.printBuffer = [];
        this.lastFlushTime = performance.now();
    }

    log(message, type = 'output') {
        // Direct logging for non-print messages (errors, benchmarks, etc.)
        const color = type === 'error' ? '#f48771' : '#10b981';
        const escapedMsg = message.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
        this.cachedConsoleHTML += `<span style="color:${color}">${escapedMsg}</span>\n`;
        this.consoleElement.innerHTML = this.cachedConsoleHTML;
        this.consoleElement.scrollTop = this.consoleElement.scrollHeight;
    }

    toString(value) {
        if (value === null) return 'null';
        if (value === undefined) return 'undefined';
        if (typeof value === 'boolean') return value.toString();
        if (typeof value === 'number') return value.toString();
        if (typeof value === 'string') return value;
        if (value instanceof SetObject) {
            return 'Set([' + value.values().map(v => this.toString(v)).join(', ') + '])';
        }
        if (value instanceof Regex) return value.toString();
        if (Array.isArray(value)) return '[' + value.map(v => this.toString(v)).join(', ') + ']';
        if (value instanceof Map) {
            const pairs = [];
            for (const [k, v] of value.entries()) {
                pairs.push(`${k}: ${this.toString(v)}`);
            }
            return '{' + pairs.join(', ') + '}';
        }
        if (typeof value === 'function') return '<function>';
        return String(value);
    }

    run(ast) {
        try {
            // Start in console-only mode
            this.renderingMode = 'console';
            if (this.canvasContainer) {
                this.canvasContainer.classList.add('console-only');
            }

            this.eval(ast, this.globalEnv);

            // Flush any remaining buffered prints
            this.flushPrintBuffer();
        } catch (e) {
            // Flush buffer even on error
            this.flushPrintBuffer();
            if (!(e instanceof ReturnValue)) {
                throw e;
            }
        }
    }

    eval(node, env) {
        switch (node.type) {
            case 'Program':
                let result = null;
                for (const stmt of node.body) {
                    result = this.eval(stmt, env);
                }
                return result;

            case 'ExprStmt':
                return this.eval(node.expression, env);

            case 'Block':
                let blockResult = null;
                for (const stmt of node.body) {
                    blockResult = this.eval(stmt, env);
                }
                return blockResult;

            case 'If':
                const condition = this.eval(node.condition, env);
                if (this.isTruthy(condition)) {
                    return this.eval(node.consequent, env);
                } else if (node.alternate) {
                    return this.eval(node.alternate, env);
                }
                return null;

            case 'While':
                while (this.isTruthy(this.eval(node.condition, env))) {
                    try {
                        this.eval(node.body, env);
                    } catch (e) {
                        if (e instanceof BreakException) {
                            break;
                        } else if (e instanceof ContinueException) {
                            continue;
                        }
                        throw e;
                    }
                }
                return null;

            case 'For': {
                let iterable = this.eval(node.iterable, env);
                if (iterable instanceof SetObject) {
                    iterable = iterable.values();
                } else if (iterable instanceof CounterObject) {
                    iterable = new Map(iterable.pairs());
                } else if (iterable instanceof CollectionObject && typeof iterable.snapshot === 'function') {
                    iterable = iterable.snapshot();
                }
                const loopEnv = new Environment(env);

                if (Array.isArray(iterable)) {
                    if (node.valueVariable) {
                        // for i, v in array - iterate with index and value
                        for (let i = 0; i < iterable.length; i++) {
                            loopEnv.set(node.variable, i);
                            loopEnv.set(node.valueVariable, iterable[i]);
                            try {
                                this.eval(node.body, loopEnv);
                            } catch (e) {
                                if (e instanceof BreakException) {
                                    break;
                                } else if (e instanceof ContinueException) {
                                    continue;
                                }
                                throw e;
                            }
                        }
                    } else {
                        // for v in array - iterate with values only
                        for (const item of iterable) {
                            loopEnv.set(node.variable, item);
                            try {
                                this.eval(node.body, loopEnv);
                            } catch (e) {
                                if (e instanceof BreakException) {
                                    break;
                                } else if (e instanceof ContinueException) {
                                    continue;
                                }
                                throw e;
                            }
                        }
                    }
                } else if (iterable instanceof Map) {
                    if (node.valueVariable) {
                        // for k, v in map - iterate with key and value
                        for (const [key, value] of iterable.entries()) {
                            loopEnv.set(node.variable, key);
                            loopEnv.set(node.valueVariable, value);
                            try {
                                this.eval(node.body, loopEnv);
                            } catch (e) {
                                if (e instanceof BreakException) {
                                    break;
                                } else if (e instanceof ContinueException) {
                                    continue;
                                }
                                throw e;
                            }
                        }
                    } else {
                        // for k in map - iterate with keys only
                        for (const key of iterable.keys()) {
                            loopEnv.set(node.variable, key);
                            try {
                                this.eval(node.body, loopEnv);
                            } catch (e) {
                                if (e instanceof BreakException) {
                                    break;
                                } else if (e instanceof ContinueException) {
                                    continue;
                                }
                                throw e;
                            }
                        }
                    }
                } else {
                    throw new GridLangError('For loop requires an iterable', node.line, node.col, 'RuntimeError');
                }
                return null;
            }

            case 'FuncDef': {
                const func = (...args) => {
                    const funcEnv = new Environment(env);

                    for (let i = 0; i < node.params.length; i++) {
                        funcEnv.set(node.params[i], args[i] !== undefined ? args[i] : null);
                    }

                    try {
                        this.eval(node.body, funcEnv);
                        return null;
                    } catch (e) {
                        if (e instanceof ReturnValue) {
                            return e.value;
                        }
                        throw e;
                    }
                };

                env.set(node.name, func);
                return null;
            }

            case 'FuncExpr': {
                // Anonymous function - return the function itself
                const func = (...args) => {
                    const funcEnv = new Environment(env);

                    for (let i = 0; i < node.params.length; i++) {
                        funcEnv.set(node.params[i], args[i] !== undefined ? args[i] : null);
                    }

                    try {
                        this.eval(node.body, funcEnv);
                        return null;
                    } catch (e) {
                        if (e instanceof ReturnValue) {
                            return e.value;
                        }
                        throw e;
                    }
                };

                return func;
            }

            case 'Return':
                const returnValue = node.value ? this.eval(node.value, env) : null;
                throw new ReturnValue(returnValue);

            case 'Break':
                throw new BreakException();

            case 'Continue':
                throw new ContinueException();

            case 'Ternary': {
                const condition = this.eval(node.condition, env);
                return this.isTruthy(condition) 
                    ? this.eval(node.consequent, env)
                    : this.eval(node.alternate, env);
            }

            case 'Elvis': {
                const left = this.eval(node.left, env);
                // Elvis operator returns left if truthy, right otherwise
                return this.isTruthy(left) ? left : this.eval(node.right, env);
            }

            case 'Assignment':
                const value = this.eval(node.value, env);
                try {
                    env.update(node.target, value);
                } catch (e) {
                    env.set(node.target, value);
                }
                return value;

            case 'MultiAssignment': {
                const values = this.eval(node.value, env);

                if (!Array.isArray(values)) {
                    throw new GridLangError('Multiple assignment requires an array or iterable on the right side', node.line, node.col, 'TypeError');
                }

                // Assign each value to corresponding target
                for (let i = 0; i < node.targets.length; i++) {
                    const target = node.targets[i];
                    const val = i < values.length ? values[i] : null;

                    try {
                        env.update(target, val);
                    } catch (e) {
                        env.set(target, val);
                    }
                }

                return values;
            }

            case 'IndexAssignment': {
                const obj = this.eval(node.object, env);
                const index = this.eval(node.index, env);
                const val = this.eval(node.value, env);

                if (obj instanceof PointObject) {
                    throw new GridLangError('Point coordinates are immutable', node.line, node.col, 'AttributeError');
                } else if (obj instanceof CollectionObject) {
                    throw new GridLangError('Cannot assign collection members', node.line, node.col, 'AttributeError');
                } else if (Array.isArray(obj)) {
                    obj[index] = val;
                } else if (obj instanceof Map) {
                    obj.set(index, val);
                }
                return val;
            }

            case 'MemberAssignment': {
                const obj = this.eval(node.object, env);
                const property = node.property;
                const val = this.eval(node.value, env);

                if (obj instanceof PointObject) {
                    throw new GridLangError('Point coordinates are immutable', node.line, node.col, 'AttributeError');
                } else if (obj instanceof CollectionObject) {
                    throw new GridLangError('Cannot assign collection members', node.line, node.col, 'AttributeError');
                } else if (obj instanceof Map) {
                    obj.set(property, val);
                } else if (obj instanceof GridObject) {
                    // Handle Grid property assignment
                    switch (property) {
                        case 'diags':
                            obj.diags = !!val;
                            break;
                        case 'cellSize':
                            obj.cellSize = val;
                            break;
                        case 'colorMap':
                            if (typeof val !== 'object') {
                                throw new GridLangError('Grid.colorMap must be an object', node.line, node.col, 'TypeError');
                            }
                            obj.colorMap = val;
                            break;
                        default:
                            throw new GridLangError(`Cannot assign to Grid.${property}`, node.line, node.col, 'AttributeError');
                    }
                }
                return val;
            }

            case 'BinaryOp':
                return this.evalBinaryOp(node, env);

            case 'UnaryOp':
                return this.evalUnaryOp(node, env);

            case 'Call': {
                const func = this.eval(node.func, env);
                const args = node.args.map(arg => this.eval(arg, env));

                if (typeof func !== 'function') {
                    throw new GridLangError(`${node.func.name} is not a function`, node.line, node.col, 'TypeError');
                }

                // Special handling for assert to include location in error
                if (node.func.type === 'Identifier' && node.func.name === 'assert') {
                    try {
                        return func(...args);
                    } catch (e) {
                        if (e instanceof GridLangError) {
                            throw e;
                        }
                        throw new GridLangError(e.message, node.line, node.col, 'AssertionError');
                    }
                }

                return func(...args);
            }

            case 'Index': {
                const obj = this.eval(node.object, env);
                const index = this.eval(node.index, env);

                if (obj instanceof PointObject && typeof obj.member(index) === 'function') {
                    return obj.member(index);
                } else if (obj instanceof CollectionObject) {
                    return obj.member(index);
                } else if (Array.isArray(obj)) {
                    return obj[index];
                } else if (obj instanceof Map) {
                    return obj.get(index);
                } else if (typeof obj === 'string') {
                    return obj[index];
                } else if (typeof obj === 'object' && obj !== null) {
                    // Handle plain objects (like colorMap)
                    return obj[index] !== undefined ? obj[index] : null;
                }
                return null;
            }

            case 'MemberAccess': {
                const obj = this.eval(node.object, env);
                const property = node.property;

                if (obj instanceof PointObject) {
                    return obj.member(property);
                }
                if (obj instanceof CollectionObject) {
                    return obj.member(property);
                }
                if (obj instanceof Map) {
                    return obj.get(property);
                }

                // Handle Regex methods
                if (obj instanceof Regex) {
                    const method = obj[property];
                    if (typeof method === 'function') {
                        return method.bind(obj);
                    }
                    return null;
                }

                // Handle String methods
                if (typeof obj === 'string') {
                    switch (property) {
                        case 'upper':
                            return () => obj.toUpperCase();
                        case 'lower':
                            return () => obj.toLowerCase();
                        case 'trim':
                            return () => obj.trim();
                        case 'replace':
                            return (oldStr, newStr) => obj.split(String(oldStr)).join(String(newStr));
                        case 'split':
                            return (sep) => obj.split(String(sep));
                        case 'startsWith':
                            return (prefix) => obj.startsWith(String(prefix));
                        case 'endsWith':
                            return (suffix) => obj.endsWith(String(suffix));
                        case 'contains':
                            return (substring) => obj.includes(String(substring));
                        case 'indexOf':
                            return (substring) => obj.indexOf(String(substring));
                        case 'substring':
                            return (start, end) => obj.substring(start, end);
                        case 'slice':
                            return (start, end) => obj.slice(start, end);
                        case 'length':
                            return obj.length;
                    }
                }

                // Handle Array methods
                if (Array.isArray(obj)) {
                    switch (property) {
                        case 'push':
                            return (item) => { obj.push(item); return obj.length; };
                        case 'pop':
                            return () => obj.pop();
                        case 'insert':
                            return (index, item) => { obj.splice(index, 0, item); return null; };
                        case 'remove':
                            return (item) => {
                                const idx = indexOfValue(obj, item);
                                if (idx !== -1) obj.splice(idx, 1);
                                return null;
                            };
                        case 'clear':
                            return () => { obj.length = 0; return null; };
                        case 'slice':
                            return (start, end) => obj.slice(start, end);
                        case 'concat':
                            return (other) => obj.concat(other);
                        case 'reverse':
                            return () => [...obj].reverse();
                        case 'sort':
                            return (compareFn) => {
                                if (compareFn === undefined) {
                                    // Default sort - numbers numerically, everything else lexically
                                    return [...obj].sort((a, b) => {
                                        if (typeof a === 'number' && typeof b === 'number') return a - b;
                                        return String(a).localeCompare(String(b));
                                    });
                                } else {
                                    // Custom comparator function
                                    if (typeof compareFn !== 'function') {
                                        throw new Error('sort() comparator must be a function');
                                    }
                                    return [...obj].sort((a, b) => comparatorResult(compareFn(a, b)));
                                }
                            };
                        case 'join':
                            return (sep) => obj.join(String(sep));
                        case 'indexOf':
                            return (item) => indexOfValue(obj, item);
                        case 'merge':
                            return (other) => {
                                if (!Array.isArray(other)) return [...obj];
                                return obj.concat(other);
                            };
                        case 'diff':
                            return (other) => {
                                if (!Array.isArray(other)) return [...obj];
                                const set2 = valueSet(other);
                                return obj.filter(x => !set2.has(x));
                            };
                        case 'intersect':
                            return (other) => {
                                if (!Array.isArray(other)) return [];
                                const set2 = valueSet(other);
                                const set1 = valueSet(obj);
                                return [...set1.keys()].filter(x => set2.has(x));
                            };
                        case 'union':
                            return (other) => {
                                if (!Array.isArray(other)) return [...obj];
                                return [...valueSet([...obj, ...other]).keys()];
                            };
                        case 'removeAt':
                            return (index) => {
                                const idx = typeof index === 'number' ? Math.floor(index) : 0;
                                const removed = obj.splice(idx, 1);
                                return removed.length > 0 ? removed[0] : null;
                            };
                        case 'contains':
                            return (item) => containsValue(obj, item);
                        case 'count':
                            return (item) => obj.filter(x => equalValues(x, item)).length;
                        case 'length':
                            return obj.length;
                        // Higher-order methods
                        case 'map':
                            return (fn) => {
                                if (typeof fn !== 'function') throw new Error('map() requires a function');
                                return obj.map(item => fn(item));
                            };
                        case 'filter':
                            return (fn) => {
                                if (typeof fn !== 'function') throw new Error('filter() requires a function');
                                return obj.filter(item => fn(item));
                            };
                        case 'reduce':
                            return (fn, initial) => {
                                if (typeof fn !== 'function') throw new Error('reduce() requires a function');
                                if (initial !== undefined) {
                                    return obj.reduce((acc, item) => fn(acc, item), initial);
                                }
                                return obj.reduce((acc, item) => fn(acc, item));
                            };
                        case 'forEach':
                            return (fn) => {
                                if (typeof fn !== 'function') throw new Error('forEach() requires a function');
                                obj.forEach(item => fn(item));
                                return null;
                            };
                        case 'find':
                            return (fn) => {
                                if (typeof fn !== 'function') throw new Error('find() requires a function');
                                const found = obj.find(item => fn(item));
                                return found !== undefined ? found : null;
                            };
                        case 'some':
                            return (fn) => {
                                if (typeof fn !== 'function') throw new Error('some() requires a function');
                                return obj.some(item => fn(item));
                            };
                        case 'every':
                            return (fn) => {
                                if (typeof fn !== 'function') throw new Error('every() requires a function');
                                return obj.every(item => fn(item));
                            };
                    }
                }

                // Handle Grid object properties and methods
                if (obj instanceof GridObject) {
                    switch (property) {
                        case 'width':
                            return obj.width;
                        case 'height':
                            return obj.height;
                        case 'diags':
                            return obj.diags;
                        case 'cellSize':
                            return obj.cellSize;
                        case 'colorMap':
                            return obj.colorMap;
                        case 'get':
                            return (x, y) => obj.get(x, y);
                        case 'set':
                            return (x, y, val) => obj.set(x, y, val);
                        case 'inBounds':
                            return (x, y) => obj.inBounds(x, y);
                        case 'neighbors':
                            return (x, y, callback) => obj.neighbors(x, y, callback);
                        case 'visit':
                            return (callback) => obj.visit(callback);
                        case 'find':
                            return (predicate) => obj.find(predicate);
                        case 'count':
                            return (value) => obj.count(value);
                        case 'rows':
                            return () => obj.rows();
                        case 'columns':
                            return () => obj.columns();
                        case 'transpose':
                            return () => obj.transpose();
                        case 'rotateCW':
                            return () => obj.rotateCW();
                        case 'rotateCCW':
                            return () => obj.rotateCCW();
                        case 'draw':
                            return () => obj.draw();
                    }
                }

                return null;
            }

            case 'Identifier':
                try {
                    return env.get(node.name);
                } catch (e) {
                    if (e instanceof GridLangError && !e.line) {
                        throw new GridLangError(e.message, node.line, node.col, e.errorType);
                    }
                    throw e;
                }

            case 'Number':
                return node.value;

            case 'String':
                return node.value;

            case 'FString': {
                let result = '';
                for (const part of node.parts) {
                    if (part.type === 'string') {
                        result += part.value;
                    } else if (part.type === 'var') {
                        // Resolve variable path (e.g., ["person", "name"])
                        let value;

                        try {
                            value = env.get(part.path[0]);
                        } catch (e) {
                            // Variable not found - use undefined
                            value = undefined;
                        }

                        // Follow the rest of the path (dot notation)
                        for (let i = 1; i < part.path.length; i++) {
                            const prop = part.path[i];
                            if (value instanceof Map) {
                                value = value.get(prop);
                            } else if (value && typeof value === 'object') {
                                value = value[prop];
                            } else {
                                value = undefined;
                                break;
                            }
                        }

                        result += this.toString(value);
                    }
                }
                return result;
            }

            case 'RegexLiteral':
                return new Regex(node.pattern);

            case 'Boolean':
                return node.value;

            case 'Null':
                return null;

            case 'Undefined':
                return undefined;

            case 'Array':
                return node.elements.map(el => this.eval(el, env));

            case 'Map': {
                const map = new PointMap();
                for (const entry of node.entries) {
                    const value = this.eval(entry.value, env);
                    map.set(entry.key, value);
                }
                return map;
            }

            default:
                throw new GridLangError(`Unknown node type: ${node.type}`, node.line, node.col, 'RuntimeError');
        }
    }

    evalBinaryOp(node, env) {
        if (node.op === 'and') {
            const left = this.eval(node.left, env);
            if (!this.isTruthy(left)) return left;
            return this.eval(node.right, env);
        }

        if (node.op === 'or') {
            const left = this.eval(node.left, env);
            if (this.isTruthy(left)) return left;
            return this.eval(node.right, env);
        }

        const left = this.eval(node.left, env);
        const right = this.eval(node.right, env);

        switch (node.op) {
            case '+': case '-': case '*': case '/': case '%': case '**':
                return arithmetic(node.op, left, right);
            case '==': return equalValues(left, right);
            case '!=': return !equalValues(left, right);
            case '<': return left < right;
            case '<=': return left <= right;
            case '>': return left > right;
            case '>=': return left >= right;
            case 'in':
                if (right instanceof Map) {
                    return right.has(left);
                } else if (right instanceof SetObject) {
                    return right.has(left);
                } else if (Array.isArray(right)) {
                    return containsValue(right, left);
                } else if (typeof right === 'string') {
                    return right.includes(String(left));
                }
                return false;
            default:
                throw new GridLangError(`Unknown operator: ${node.op}`, node.line, node.col, 'RuntimeError');
        }
    }

    evalUnaryOp(node, env) {
        const operand = this.eval(node.operand, env);

        switch (node.op) {
            case '-': return -operand;
            case 'not': return !this.isTruthy(operand);
            default:
                throw new GridLangError(`Unknown unary operator: ${node.op}`, node.line, node.col, 'RuntimeError');
        }
    }

    isTruthy(value) {
        if (value === null || value === false || value === undefined) return false;
        if (value === 0 || value === 0n || value === '') return false;
        return true;
    }
}

// Export for Node.js
if (typeof module !== 'undefined' && module.exports) {
    module.exports = { Interpreter, GridLangError, Regex, GridObject, PointObject, PointMap, equalValues, expandPoint, indexOfValue, containsValue, valueSet, arithmetic, bigintRange, numericBuiltins, createMathObject, CollectionObject, SetObject, collectionBuiltins, sortCollection, removeMapKey, inputLines };
} else if (typeof window !== 'undefined') {
    // Browser: expose globally
    window.Interpreter = Interpreter;
    window.GridLangError = GridLangError;
    window.Regex = Regex;
    window.GridObject = GridObject;
    window.PointObject = PointObject;
    window.PointMap = PointMap;
    window.equalValues = equalValues;
    window.expandPoint = expandPoint;
    window.indexOfValue = indexOfValue;
    window.containsValue = containsValue;
    window.valueSet = valueSet;
    window.arithmetic = arithmetic;
    window.bigintRange = bigintRange;
    window.numericBuiltins = numericBuiltins;
    window.createMathObject = createMathObject;
    window.CollectionObject = CollectionObject;
    window.SetObject = SetObject;
    window.collectionBuiltins = collectionBuiltins;
    window.sortCollection = sortCollection;
    window.removeMapKey = removeMapKey;
    window.inputLines = inputLines;
}

