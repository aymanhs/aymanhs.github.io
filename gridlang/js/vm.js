// GridLang Virtual Machine
// Stack-based VM for executing bytecode

// Wrap in IIFE for browser to avoid global scope pollution
(function() {

// Import dependencies based on environment
var IterObject, toIter, enumerateIter, windowsIter, chunksIter, permGen, combGen, prodGen, iterSource, iterLen, OpCode, GridLangError, GridObject, PointObject, PointMap, equalValues, compareValues, bitop, bitNot, expandPoint, indexOfValue, containsValue, valueSet, arithmetic, bigintRange, numericBuiltins, createMathObject, createHashObject, createSearchObject, CollectionObject, CounterObject, SetObject, collectionBuiltins, sortCollection, removeMapKey, inputLines;
if (typeof module !== 'undefined' && module.exports) {
    // Node.js environment
    const bytecode = require('./bytecode.js');
    OpCode = bytecode.OpCode;
    try {
        const gridlang = require('./runtime.js');
        GridLangError = gridlang.GridLangError;
        GridObject = gridlang.GridObject;
        PointObject = gridlang.PointObject;
        PointMap = gridlang.PointMap;
        equalValues = gridlang.equalValues;
        compareValues = gridlang.compareValues;
        bitop = gridlang.bitop;
        bitNot = gridlang.bitNot;
        expandPoint = gridlang.expandPoint;
        indexOfValue = gridlang.indexOfValue;
        containsValue = gridlang.containsValue;
        valueSet = gridlang.valueSet;
        arithmetic = gridlang.arithmetic;
        bigintRange = gridlang.bigintRange;
        numericBuiltins = gridlang.numericBuiltins;
        createMathObject = gridlang.createMathObject;
        createHashObject = gridlang.createHashObject;
        createSearchObject = gridlang.createSearchObject;
        CollectionObject = gridlang.CollectionObject;
        CounterObject = gridlang.CounterObject;
        IterObject = gridlang.IterObject; toIter = gridlang.toIter; enumerateIter = gridlang.enumerateIter; windowsIter = gridlang.windowsIter; chunksIter = gridlang.chunksIter; permGen = gridlang.permGen; combGen = gridlang.combGen; prodGen = gridlang.prodGen; iterSource = gridlang.iterSource; iterLen = gridlang.iterLen;
        SetObject = gridlang.SetObject;
        collectionBuiltins = gridlang.collectionBuiltins;
        sortCollection = gridlang.sortCollection;
        removeMapKey = gridlang.removeMapKey;
        inputLines = gridlang.inputLines;
    } catch (e) {
        // GridLangError not available, define it
        class GridLangErrorLocal extends Error {
            constructor(message, line, col, type = 'Error') {
                super(message);
                this.name = 'GridLangError';
                this.line = line;
                this.col = col;
                this.errorType = type;
            }
        }
        GridLangError = GridLangErrorLocal;
    }
} else {
    // Browser environment - use globals
    OpCode = window.OpCode;
    GridLangError = window.GridLangError;
    GridObject = window.GridObject;
    PointObject = window.PointObject;
    PointMap = window.PointMap;
    equalValues = window.equalValues;
    compareValues = window.compareValues;
    bitop = window.bitop;
    bitNot = window.bitNot;
    expandPoint = window.expandPoint;
    indexOfValue = window.indexOfValue;
    containsValue = window.containsValue;
    valueSet = window.valueSet;
    arithmetic = window.arithmetic;
    bigintRange = window.bigintRange;
    numericBuiltins = window.numericBuiltins;
    createMathObject = window.createMathObject;
    createHashObject = window.createHashObject;
    createSearchObject = window.createSearchObject;
    CollectionObject = window.CollectionObject;
    CounterObject = window.CounterObject;
    IterObject = window.IterObject; toIter = window.toIter; enumerateIter = window.enumerateIter; windowsIter = window.windowsIter; chunksIter = window.chunksIter; permGen = window.permGen; combGen = window.combGen; prodGen = window.prodGen; iterSource = window.iterSource; iterLen = window.iterLen;
    SetObject = window.SetObject;
    collectionBuiltins = window.collectionBuiltins;
    sortCollection = window.sortCollection;
    removeMapKey = window.removeMapKey;
    inputLines = window.inputLines;
}

// ChainedMap - a Map with a parent for fallback lookup (lexical scoping)
class ChainedMap extends Map {
    constructor(parent = null) {
        super();
        this.parent = parent;
    }
    
    get(key) {
        if (super.has(key)) {
            return super.get(key);
        }
        if (this.parent) {
            return this.parent.get(key);
        }
        return undefined;
    }
    
    has(key) {
        return super.has(key) || (this.parent && this.parent.has(key));
    }
    
    // Always bind in this scope (function parameters shadow outer names)
    define(key, value) {
        super.set(key, value);
        return this;
    }

    set(key, value) {
        // If the key exists in parent scope, update it there (for closures)
        // Otherwise create a new local binding
        if (!super.has(key) && this.parent && this.parent.has(key)) {
            this.parent.set(key, value);
        } else {
            super.set(key, value);
        }
        return this;
    }
}

// ============= VM =============
// Receiver-first builtins: callable only as x.name(...), never as globals.
const METHOD_NAMES = `len keys values count merge diff intersect union substr substring slice split join
    upper lower trim replace startsWith endsWith contains indexOf charAt charCode repeat reversed sorted sum any all
    get set padStart padEnd permutations combinations product windows chunks enumerate cycle words ints abs pow sqrt floor ceil round sin cos tan sign clamp lerp toBase divmod mod gcd lcm digits`.split(/\s+/);

class VM {
    constructor(canvas, canvas3d, consoleElement, renderer3d, inputData, canvasContainer, inputsMap = null) {
        // Same interface as old Interpreter
        this.canvas = canvas;
        this.canvas3d = canvas3d;
        this.ctx = canvas ? canvas.getContext('2d') : null;
        this.consoleElement = consoleElement;
        this.renderer3d = renderer3d;
        this.inputData = inputData || '';
        this.canvasContainer = canvasContainer;
        this.inputsMap = inputsMap || {};
        
        // VM state
        this.stack = [];
        this.frames = [];  // Call frames
        this.globals = new Map();
        this.ip = 0;  // Instruction pointer
        this.chunk = null;
        
        // Runtime state (same as old interpreter)
        this.gridSize = 0;
        this.cellSize = 0;
        this.gridRows = 0;
        this.gridCols = 0;
        this.renderingMode = 'console';
        this.debugEnabled = false;
        
        // Print buffer
        this.printBuffer = [];
        this.printBufferSize = 100;
        this.lastFlushTime = 0;
        this.flushInterval = 50;
        this.cachedConsoleHTML = '';
        
        // Animation recording
        this.recordingFrames = [];
        this.isRecording = false;
        
        this.setupBuiltins();
    }
    
    setupBuiltins() {
        this.methods = new Map();
        for (const [name, constructor] of Object.entries(collectionBuiltins)) {
            this.globals.set(name, constructor);
        }

        // Print function with buffering
        this.globals.set('print', (...args) => {
            const msg = args.map(a => this.toString(a)).join(' ');
            this.logBuffered(msg, 'output');
        });

        // Debug function - only outputs when debug is enabled
        this.globals.set('debug', (...args) => {
            if (this.debugEnabled) {
                const msg = args.map(a => this.toString(a)).join(' ');
                this.logBuffered(msg, 'debug');
            }
        });

        // Enable/disable debug output
        this.globals.set('set_debug', (enabled) => {
            this.debugEnabled = !!enabled;
        });

        // Assert function
        this.globals.set('assert', (condition, message = 'Assertion failed') => {
            if (!condition) {
                throw new Error(message);
            }
        });

        // Range function
        this.globals.set('range', (start, end, step = 1) => {
            if ([start, end, step].some(value => typeof value === 'bigint')) return bigintRange(start, end, step);
            if (end === undefined) {
                end = start;
                start = 0;
            }

            if (step === 0) throw new Error('range() step cannot be zero');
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
        for (const [name, fn] of Object.entries(numericBuiltins)) this.globals.set(name, fn);
        this.globals.set('math', createMathObject());
        this.globals.set('search', createSearchObject());
        this.globals.set('hash', createHashObject());
        // builtin objects scripts may not assign to
        this.protectedGlobals = new Set(['math', 'search', 'hash']);
        this.globals.set('sqrt', Math.sqrt);
        this.globals.set('floor', Math.floor);
        this.globals.set('ceil', Math.ceil);
        this.globals.set('round', Math.round);
        this.globals.set('sin', Math.sin);
        this.globals.set('cos', Math.cos);
        this.globals.set('tan', Math.tan);
        this.globals.set('random', () => Math.random());

        // Abstract Data Type functions
        this.globals.set('keys', (obj) => {
            if (obj instanceof Map) {
                return Array.from(obj.keys());
            } else if (typeof obj === 'object' && obj !== null && !Array.isArray(obj)) {
                // For JS objects used as maps internally (less common in gridlang env but possible)
                return Object.keys(obj);
            }
            return [];
        });

        this.globals.set('values', (obj) => {
            if (obj instanceof Map) {
                return Array.from(obj.values());
            } else if (typeof obj === 'object' && obj !== null && !Array.isArray(obj)) {
                return Object.values(obj);
            }
            return [];
        });

        // Array functions
        this.globals.set('len', (arr) => {
            if (Array.isArray(arr) || typeof arr === 'string') {
                return arr.length;
            } else if (arr instanceof CollectionObject) {
                return arr.size();
            } else if (arr instanceof Map) {
                return arr.size;
            }
            return 0;
        });

        this.globals.set('count', (arr, val) => {
            if (typeof arr === 'string') { // count(str, sub): non-overlapping occurrences
                const sub = String(val);
                return sub === '' ? 0 : arr.split(sub).length - 1;
            }
            if (Array.isArray(arr)) {
                return arr.filter(x => equalValues(x, val)).length;
            }
            return 0;
        });

        // Set Operations
        this.globals.set('merge', (arr1, arr2) => {
            if (!Array.isArray(arr1) || !Array.isArray(arr2)) return [];
            return arr1.concat(arr2);
        });

        this.globals.set('diff', (arr1, arr2) => {
            if (!Array.isArray(arr1) || !Array.isArray(arr2)) return [];
            const set2 = valueSet(arr2);
            return arr1.filter(x => !set2.has(x));
        });

        this.globals.set('intersect', (arr1, arr2) => {
            if (!Array.isArray(arr1) || !Array.isArray(arr2)) return [];
            const set2 = valueSet(arr2);
            // Unique intersection
            const set1 = valueSet(arr1);
            return [...set1.keys()].filter(x => set2.has(x));
        });

        this.globals.set('union', (arr1, arr2) => {
            if (!Array.isArray(arr1) || !Array.isArray(arr2)) return [];
            return [...valueSet([...arr1, ...arr2]).keys()];
        });

        // Type conversion functions
        this.globals.set('str', (val) => {
            if (val === null) return 'null';
            if (val === undefined) return 'undefined';
            if (val instanceof SetObject) return this.toString(val);
            if (typeof val === 'string') return val;
            if (typeof val === 'number') return val.toString();
            if (typeof val === 'boolean') return val.toString();
            if (Array.isArray(val)) return '[' + val.map(v => this.toString(v)).join(', ') + ']';
            if (val instanceof IterObject) return 'Iterator';
            if (val instanceof GridObject) return this.toString(val.data);
            return String(val);
        });

        this.globals.set('int', (val, base) => {
            if (typeof val === 'bigint') {
                if (val > BigInt(Number.MAX_SAFE_INTEGER) || val < BigInt(Number.MIN_SAFE_INTEGER)) {
                    throw new Error('int() cannot safely convert this BigInt');
                }
                return Number(val);
            }
            if (typeof val === 'number') return Math.floor(val);
            if (typeof val === 'string') {
                const parsed = parseInt(val, base === undefined ? 10 : base);
                return isNaN(parsed) ? 0 : parsed;
            }
            if (typeof val === 'boolean') return val ? 1 : 0;
            return 0;
        });

        this.globals.set('float', (val) => {
            if (typeof val === 'bigint') return Number(val);
            if (typeof val === 'number') return val;
            if (typeof val === 'string') {
                const parsed = parseFloat(val);
                return isNaN(parsed) ? 0.0 : parsed;
            }
            if (typeof val === 'boolean') return val ? 1.0 : 0.0;
            return 0.0;
        });

        this.globals.set('bool', (val) => {
            return this.isTruthy(val);
        });

        // String manipulation functions
        this.globals.set('substr', (str, start, length = null) => {
            if (typeof str !== 'string') return '';
            if (length === null) {
                return str.substring(start);
            }
            return str.substring(start, start + length);
        });
        
        this.globals.set('substring', (str, start, end = null) => {
            if (typeof str !== 'string') return '';
            if (end === null) {
                return str.substring(start);
            }
            return str.substring(start, end);
        });

        this.globals.set('slice', (strOrArr, start, end = null) => {
            if (typeof strOrArr === 'string' || Array.isArray(strOrArr)) {
                if (end === null) {
                    return strOrArr.slice(start);
                }
                return strOrArr.slice(start, end);
            }
            return null;
        });

        this.globals.set('split', (str, separator = ' ') => {
            if (typeof str !== 'string') return [];
            if (separator === '') {
                return str.split('');
            }
            return str.split(separator);
        });

        this.globals.set('join', (arr, separator = '') => {
            if (!Array.isArray(arr)) return '';
            return arr.join(separator);
        });

        this.globals.set('upper', (str) => {
            if (typeof str !== 'string') return '';
            return str.toUpperCase();
        });

        this.globals.set('lower', (str) => {
            if (typeof str !== 'string') return '';
            return str.toLowerCase();
        });

        this.globals.set('trim', (str) => {
            if (typeof str !== 'string') return '';
            return str.trim();
        });

        this.globals.set('replace', (str, search, replacement) => {
            if (typeof str !== 'string') return '';
            return str.replace(new RegExp(search, 'g'), replacement);
        });

        this.globals.set('startsWith', (str, prefix) => {
            if (typeof str !== 'string') return false;
            return str.startsWith(prefix);
        });
        this.globals.set('endsWith', (str, suffix) => {
            if (typeof str !== 'string') return false;
            return str.endsWith(suffix);
        });
        this.globals.set('contains', (strOrArr, item) => {
            if (typeof strOrArr === 'string') {
                return strOrArr.includes(item);
            } else if (Array.isArray(strOrArr)) {
                return containsValue(strOrArr, item);
            }
            return false;
        });

        this.globals.set('indexOf', (strOrArr, item) => {
            if (Array.isArray(strOrArr)) return indexOfValue(strOrArr, item);
            if (typeof strOrArr === 'string') {
                return strOrArr.indexOf(item);
            }
            return -1;
        });
        this.globals.set('charAt', (str, index) => {
            if (typeof str !== 'string') return '';
            return str.charAt(index);
        });

        this.globals.set('charCode', (str, index = 0) => {
            if (typeof str !== 'string') return 0;
            return str.charCodeAt(index);
        });

        this.globals.set('fromCharCode', (code) => {
            return String.fromCharCode(code);
        });

        // m.get(k, default): value or default (null when omitted); also arr.get(i, default)
        this.globals.set('get', (obj, key, def = null) => {
            if (obj instanceof Map) { const v = obj.get(key); return v === undefined ? def : v; }
            if (Array.isArray(obj)) {
                const i = Number.isInteger(key) && key < 0 ? key + obj.length : key;
                const v = obj[i];
                return v === undefined ? def : v;
            }
            throw new Error('get() requires a map or array');
        });
        // m.set(k, default): returns the value for k, first storing default if k is absent (setdefault)
        this.globals.set('set', (obj, key, def = null) => {
            if (!(obj instanceof Map)) throw new Error('set() requires a map');
            const v = obj.get(key);
            if (v !== undefined) return v;
            obj.set(key, def);
            return def;
        });
        const pad = (atStart) => (str, n, ch = ' ') => {
            if (typeof str !== 'string') throw new Error('padStart/padEnd require a string');
            ch = String(ch);
            const missing = Math.floor(n) - [...str].length;
            if (!(missing > 0) || ch === '') return str;
            if (missing > 67108864) throw new Error('Invalid string length');
            const fill = [...ch.repeat(Math.ceil(missing / [...ch].length))].slice(0, missing).join('');
            return atStart ? fill + str : str + fill;
        };
        this.globals.set('padStart', pad(true));
        this.globals.set('padEnd', pad(false));

        this.globals.set('repeat', (str, count) => {
            if (typeof str !== 'string') return '';
            return str.repeat(Math.max(0, count));
        });

        this.globals.set('reversed', (strOrArr) => {
            if (typeof strOrArr === 'string') {
                return strOrArr.split('').reverse().join('');
            } else if (Array.isArray(strOrArr)) {
                return [...strOrArr].reverse();
            }
            return strOrArr;
        });

        this.globals.set('sorted', sortCollection);

        // Grid drawing functions
        this.globals.set('init_2d', (gridSize, cellSize = 20) => {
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

        this.globals.set('set_cell', (...args) => {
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

        this.globals.set('clear_canvas', () => {
            this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
        });

        this.globals.set('set_pixel', (...args) => {
            const [x, y, color = 'black'] = expandPoint(args, 0);
            this.ctx.fillStyle = color;
            this.ctx.fillRect(x, y, 1, 1);
        });

        this.globals.set('draw_line', (...args) => {
            const [x1, y1, x2, y2, color = 'black', width = 1] = expandPoint(expandPoint(args, 0), 2);
            this.ctx.strokeStyle = color;
            this.ctx.lineWidth = width;
            this.ctx.beginPath();
            this.ctx.moveTo(x1, y1);
            this.ctx.lineTo(x2, y2);
            this.ctx.stroke();
        });

        this.globals.set('draw_circle', (...args) => {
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

        this.globals.set('draw_rect', (...args) => {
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
        this.globals.set('rgb', (r, g, b) => {
            return `rgb(${r}, ${g}, ${b})`;
        });

        this.globals.set('hsl', (h, s, l) => {
            return `hsl(${h}, ${s}%, ${l}%)`;
        });

        // 3D Voxel functions
        this.globals.set('init_3d', (voxelSize = 8, spacing = 10) => {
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

        this.globals.set('set_voxel', (...args) => {
            const [x, y, z, color = '#4ec9b0'] = expandPoint(args, 0, 3);
            if (this.renderer3d) {
                this.renderer3d.setVoxel(x, y, z, color);
            }
        });

        this.globals.set('remove_voxel', (...args) => {
            const [x, y, z] = expandPoint(args, 0, 3);
            if (this.renderer3d) {
                this.renderer3d.removeVoxel(x, y, z);
            }
        });

        this.globals.set('get_voxel', (...args) => {
            const [x, y, z] = expandPoint(args, 0, 3);
            if (this.renderer3d) {
                return this.renderer3d.getVoxel(x, y, z);
            }
            return null;
        });

        this.globals.set('clear_3d', () => {
            if (this.renderer3d) {
                this.renderer3d.clear(false); // Don't reset camera on manual clear
            }
        });

        this.globals.set('begin_3d_batch', () => {
            if (this.renderer3d) {
                this.renderer3d.beginBatch();
            }
        });

        this.globals.set('end_3d_batch', () => {
            if (this.renderer3d) {
                this.renderer3d.endBatch();
            }
        });

        // Input data functions
        this.globals.set('input_string', (filename = null) => {
            const data = filename ? (this.inputsMap[filename] || '') : this.inputData;
            return data;
        });

        this.globals.set('input_lines', (first = null, second = null) =>
            inputLines(this.inputData, this.inputsMap, first, second));

        this.globals.set('input_grid', (type = 'char', separator = null, filename = null) => {
            const data = filename ? (this.inputsMap[filename] || '') : this.inputData;
            const lines = data.split('\n').filter(line => line.trim().length > 0);

            // Smart separator detection if not provided
            if (separator === null) {
                if (type === 'char' || type === 'digit') {
                    separator = ''; // Each character
                } else {
                    // Auto-detect: check first line for comma or space
                    const firstLine = lines[0] || '';
                    if (firstLine.includes(',')) {
                        separator = ',';
                    } else if ((type === 'int' || type === 'float') && [...firstLine].length > 1 && !firstLine.includes(' ')) {
                        throw new Error(`input_grid("${type}"): rows have no separator; use input_grid("digit") for one digit per cell, or pass a separator`);
                    } else {
                        separator = ' ';
                    }
                }
            }

            const rows = lines.map(line => {
                let elements;
                if (separator === '') {
                    // Split into characters
                    elements = line.split('');
                } else {
                    elements = line.split(separator).filter(e => e.trim().length > 0);
                }

                // Convert based on type
                if (type === 'int' || type === 'digit') {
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
            return rows.length ? new GridObject(rows, this) : rows;
        });

        // Timing functions
        this.globals.set('time', () => {
            return Date.now() / 1000; // Return time in seconds
        });

        this.globals.set('clock', () => {
            return performance.now() / 1000; // High-resolution time in seconds
        });

        this.globals.set('benchmark', (func, iterations = 1) => {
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
        this.globals.set('animate', (callback, options = null) => {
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
        this.globals.set('stop_animation', () => {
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
        this.globals.set('record_animation', () => {
            this.recordingFrames = [];
            this.isRecording = true;
            this.log('Recording animation frames...', 'output');
        });

        // Save animation as animated GIF
        this.globals.set('save_animation_gif', (filename = 'animation.gif', delay = 33) => {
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
                if (typeof document !== 'undefined') {
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = filename;
                    a.click();
                    URL.revokeObjectURL(url);
                }
                this.log(`GIF saved: ${filename} (${totalFrames} frames)`, 'output');
            });
        });

        // Stop recording
        this.globals.set('stop_recording', () => {
            if (this.isRecording) {
                this.isRecording = false;
                this.log(`Recording stopped: ${this.recordingFrames.length} frames captured`, 'output');
            }
        });

        // Clear recorded frames
        this.globals.set('clear_recording', () => {
            this.recordingFrames = [];
            this.isRecording = false;
            this.log('Recording cleared', 'output');
        });

        // Get recorded frames info
        this.globals.set('get_animation_frames', () => {
            return JSON.stringify({
                frameCount: this.recordingFrames.length,
                isRecording: this.isRecording,
                renderingMode: this.renderingMode,
                timestamp: new Date().toISOString()
            });
        });

        // Lazy permutations / combinations (single-use iterators)
        this.globals.set('permutations', (v, r) => {
            const pool = iterSource(v, 'permutations');
            return new IterObject(permGen(pool, iterLen(r, pool.length)));
        });
        this.globals.set('windows', (v, n) => windowsIter(toIter(v, 'windows'), n));
        this.globals.set('chunks', (v, n) => chunksIter(toIter(v, 'chunks'), n));
        this.globals.set('enumerate', (v) => enumerateIter(toIter(v, 'enumerate')));
        this.globals.set('cycle', (v) => {
            const pool = iterSource(v, 'cycle');
            return new IterObject((function* () { if (pool.length === 0) return; for (let i = 0; ; i++) yield pool[i % pool.length]; })());
        });
        // iterate(seed, fn): seed, fn(seed), fn(fn(seed)), ... (infinite; use take/takeWhile/first/find)
        this.globals.set('iterate', (seed, fn) => new IterObject((function* () { let cur = seed; for (;;) { yield cur; cur = fn(cur); } })()));
        // a.product(b, c, ...) = cartesian product; a.product(n) = a x a x ... (n times)
        this.globals.set('product', (v, ...rest) => {
            const first = iterSource(v, 'product');
            if (rest.length === 1 && typeof rest[0] === 'number') {
                if (rest[0] < 0) throw new Error('product(n) requires n >= 0');
                return new IterObject(prodGen(Array.from({ length: Math.trunc(rest[0]) }, () => first)));
            }
            return new IterObject(prodGen([first, ...rest.map(o => iterSource(o, 'product'))]));
        });
        this.globals.set('combinations', (v, k) => {
            const pool = iterSource(v, 'combinations');
            if (k === undefined || k === null) throw new Error('combinations(k) requires k');
            return new IterObject(combGen(pool, iterLen(k, 0)));
        });

        // Grid constructor
        this.globals.set('Grid', (data) => {
            if (data instanceof GridObject) return data.copy(); // Grid(grid) copies
            return new GridObject(data, this);
        });

        // Receiver-first builtins are methods only (x.name(...)), not globals.
        for (const name of METHOD_NAMES) {
            this.methods.set(name, this.globals.get(name));
            if (name !== 'abs') this.globals.delete(name); // abs stays global too: abs(x) and x.abs()
        }
    }

    // x.name -> bound method from the method table, or undefined.
    boundMethod(obj, name) {
        let f = this.methods.get(name);
        if (f === undefined) f = this.globals.get(name); // user functions work as x.f(...) too
        return typeof f === 'function' ? (...args) => f(obj, ...args) : undefined;
    }
    run(chunk) {
        this.chunk = chunk;
        this.ip = 0;
        this.stack = [];
        this.frames = [];
        
        try {
            const result = this.execute();
            this.flushPrintBuffer(); // Flush any remaining output
            return result;
        } catch (e) {
            this.flushPrintBuffer(); // Flush before throwing
            if (e.name === 'GridLangError') {
                throw e;
            }
            // Convert JS errors to GridLang errors
            const line = this.chunk.lines[this.ip] || 0;
            throw new GridLangError(e.message, line, null, 'RuntimeError');
        }
    }
    
    execute() {
        // Cache frequently accessed properties for better performance
        const code = this.chunk.code;
        const codeLength = code.length;
        const constants = this.chunk.constants;
        const stack = this.stack;
        
        while (this.ip < codeLength) {
            const opcode = code[this.ip++];
            
            if (this.debugEnabled && this.debugBytecodeMod > 0 && this.ip % this.debugBytecodeMod === 0) {
                console.log(`IP: ${this.ip}, Stack: [${stack.slice(-5).join(', ')}]`);
            }
            
            switch (opcode) {
                case OpCode.LOAD_CONST: {
                    const idx = code[this.ip++];
                    let value = constants[idx];
                    
                    // Wrap GridLang functions so they're callable from JS
                    if (value && value.type === 'function' && value.chunk) {
                        const vm = this;
                        const funcObj = value;
                        // Capture reference to current globals (not a copy)
                        // This allows closures to work AND mutations to propagate
                        const capturedGlobals = this.globals;
                        
                        value = function(...args) {
                            // Save VM state
                            const savedChunk = vm.chunk;
                            const savedIp = vm.ip;
                            const savedGlobals = vm.globals;
                            
                            // Create a new scope with the captured globals as parent
                            // This allows recursive calls to have separate parameter bindings
                            // while still accessing the outer scope
                            vm.globals = new ChainedMap(capturedGlobals);
                            
                            // Bind parameters
                            for (let i = 0; i < funcObj.paramCount; i++) {
                                const paramName = funcObj.chunk.names[i];
                                vm.globals.define(paramName, args[i] !== undefined ? args[i] : null);
                            }
                            
                            vm.chunk = funcObj.chunk;
                            vm.ip = 0;
                            const baseHeight = vm.stack.length;
                            
                            try {
                                vm.execute();
                                // the result is on top; a return from inside a for-in loop leaves the
                                // loop's iterator state below it, so drop back to the height at entry
                                const result = vm.stack.length > baseHeight ? vm.pop() : null;
                                vm.stack.length = baseHeight;
                                
                                // Restore state
                                vm.chunk = savedChunk;
                                vm.ip = savedIp;
                                vm.globals = savedGlobals;
                                
                                return result;
                            } catch (e) {
                                // Restore state on error
                                vm.chunk = savedChunk;
                                vm.ip = savedIp;
                                vm.globals = savedGlobals;
                                
                                throw e;
                            }
                        };
                        // Store original metadata on the wrapper
                        value._gridlangFunction = funcObj;
                        value._closure = capturedGlobals;
                    }
                    
                    stack.push(value);
                    break;
                }
                
                case OpCode.LOAD_NULL:
                    stack.push(null);
                    break;
                    
                case OpCode.LOAD_TRUE:
                    stack.push(true);
                    break;
                    
                case OpCode.LOAD_FALSE:
                    stack.push(false);
                    break;
                    
                case OpCode.LOAD_UNDEFINED:
                    stack.push(undefined);
                    break;
                    
                case OpCode.UNDEF_TO_NULL:
                    if (stack[stack.length - 1] === undefined) stack[stack.length - 1] = null;
                    break;

                case OpCode.LOAD_VAR: {
                    const idx = code[this.ip++];
                    const name = this.chunk.names[idx];
                    if (!this.globals.has(name)) {
                        throw new Error(`Undefined variable: ${name}`);
                    }
                    stack.push(this.globals.get(name));
                    break;
                }
                
                case OpCode.STORE_VAR: {
                    const idx = code[this.ip++];
                    const name = this.chunk.names[idx];
                    const value = stack.pop();
                    if (this.protectedGlobals.has(name)) {
                        // only an assignment that lands in the root scope would overwrite the builtin;
                        // a parameter or local of the same name shadows it legitimately
                        let scope = this.globals;
                        while (scope && !Map.prototype.has.call(scope, name)) scope = scope.parent;
                        if (scope && !scope.parent) throw new Error(`Cannot overwrite builtin '${name}'`);
                    }
                    this.globals.set(name, value);
                    break;
                }
                
                case OpCode.POP:
                    stack.pop();
                    break;
                    
                case OpCode.DUP:
                    stack.push(stack[stack.length - 1]);
                    break;
                    
                case OpCode.ADD: {
                    const b = stack.pop();
                    const a = stack.pop();
                    stack.push(arithmetic('+', a, b));
                    break;
                }
                
                case OpCode.SUB: {
                    const b = stack.pop();
                    const a = stack.pop();
                    stack.push(arithmetic('-', a, b));
                    break;
                }
                
                case OpCode.MUL: {
                    const b = stack.pop();
                    const a = stack.pop();
                    stack.push(arithmetic('*', a, b));
                    break;
                }
                
                case OpCode.DIV: {
                    const b = stack.pop();
                    const a = stack.pop();
                    stack.push(arithmetic('/', a, b));
                    break;
                }
                
                case OpCode.FDIV: {
                    const b = stack.pop();
                    const a = stack.pop();
                    stack.push(arithmetic('//', a, b));
                    break;
                }

                case OpCode.BAND: case OpCode.BOR: case OpCode.BXOR: case OpCode.SHL: case OpCode.SHR: {
                    const b = stack.pop();
                    const a = stack.pop();
                    const sym = { [OpCode.BAND]: '&', [OpCode.BOR]: '|', [OpCode.BXOR]: '^', [OpCode.SHL]: '<<', [OpCode.SHR]: ">>" }[opcode];
                    stack.push(bitop(sym, a, b));
                    break;
                }

                case OpCode.BNOT: {
                    stack.push(bitNot(stack.pop()));
                    break;
                }

                case OpCode.MOD: {
                    const b = stack.pop();
                    const a = stack.pop();
                    stack.push(arithmetic('%', a, b));
                    break;
                }
                
                case OpCode.POW: {
                    const b = stack.pop();
                    const a = stack.pop();
                    stack.push(arithmetic('**', a, b));
                    break;
                }
                
                case OpCode.NEG: {
                    stack.push(-stack.pop());
                    break;
                }
                
                case OpCode.EQ: {
                    const b = stack.pop();
                    stack.push(equalValues(stack.pop(), b));
                    break;
                }
                
                case OpCode.NEQ: {
                    const b = stack.pop();
                    stack.push(!equalValues(stack.pop(), b));
                    break;
                }
                
                case OpCode.LT: {
                    const b = stack.pop();
                    stack.push(compareValues('<', stack.pop(), b));
                    break;
                }
                
                case OpCode.LTE: {
                    const b = stack.pop();
                    stack.push(compareValues('<=', stack.pop(), b));
                    break;
                }
                
                case OpCode.GT: {
                    const b = stack.pop();
                    stack.push(compareValues('>', stack.pop(), b));
                    break;
                }
                
                case OpCode.GTE: {
                    const b = stack.pop();
                    stack.push(compareValues('>=', stack.pop(), b));
                    break;
                }
                
                case OpCode.IN: {
                    const container = stack.pop();
                    const item = stack.pop();
                    if (container instanceof Map) {
                        stack.push(container.has(item));
                    } else if (container instanceof SetObject) {
                        stack.push(container.has(item));
                    } else if (Array.isArray(container)) {
                        stack.push(containsValue(container, item));
                    } else if (typeof container === 'string') {
                        stack.push(container.includes(String(item)));
                    } else {
                        stack.push(false);
                    }
                    break;
                }
                
                case OpCode.NOT: {
                    const a = stack.pop();
                    stack.push(!this.isTruthy(a));
                    break;
                }
                
                case OpCode.JUMP: {
                    const high = code[this.ip++];
                    const low = code[this.ip++];
                    const target = (high << 8) | low;
                    this.ip = target > 0x7FFF ? target - 0x10000 : target;
                    break;
                }
                
                case OpCode.JUMP_IF_FALSE: {
                    const high = code[this.ip++];
                    const low = code[this.ip++];
                    const target = (high << 8) | low;
                    const condition = stack.pop();
                    if (!this.isTruthy(condition)) {
                        this.ip = target > 0x7FFF ? target - 0x10000 : target;
                    }
                    break;
                }
                
                case OpCode.JUMP_IF_NOT_NULL: {
                    const high = code[this.ip++];
                    const low = code[this.ip++];
                    const target = (high << 8) | low;
                    const v = stack[stack.length - 1];
                    if (v !== null && v !== undefined) {
                        this.ip = target > 0x7FFF ? target - 0x10000 : target;
                    } else {
                        stack.pop();
                    }
                    break;
                }

                case OpCode.JUMP_IF_TRUE: {
                    const high = code[this.ip++];
                    const low = code[this.ip++];
                    const target = (high << 8) | low;
                    const condition = stack.pop();
                    if (this.isTruthy(condition)) {
                        this.ip = target > 0x7FFF ? target - 0x10000 : target;
                    }
                    break;
                }
                
                case OpCode.BUILD_ARRAY: {
                    const count = code[this.ip++];
                    const arr = new Array(count);
                    for (let i = count - 1; i >= 0; i--) {
                        arr[i] = stack.pop();
                    }
                    stack.push(arr);
                    break;
                }
                
                case OpCode.BUILD_MAP: {
                    const count = code[this.ip++];
                    // Pop all key-value pairs into array to preserve order
                    const pairs = new Array(count);
                    for (let i = 0; i < count; i++) {
                        const value = stack.pop();
                        const key = stack.pop();
                        pairs[i] = [key, value];
                    }
                    // Build map in reverse order (since we popped in reverse)
                    const map = new PointMap();
                    for (let i = count - 1; i >= 0; i--) {
                        map.set(pairs[i][0], pairs[i][1]);
                    }
                    stack.push(map);
                    break;
                }
                
                case OpCode.INDEX: {
                    const index = stack.pop();
                    const obj = stack.pop();
                    if (obj instanceof PointObject && typeof obj.member(index) === 'function') {
                        stack.push(obj.member(index));
                    } else if (obj instanceof CounterObject) {
                        stack.push(obj.get(index)); // c[k] is the count (0 when absent)
                    } else if (obj instanceof GridObject && index instanceof PointObject) {
                        stack.push(obj.get(index)); // g[p] reads a cell (null when out of bounds)
                    } else if (obj instanceof GridObject && typeof index === 'number') {
                        stack.push(obj.data[Number.isInteger(index) && index < 0 ? index + obj.data.length : index]); // g[y] is row y
                    } else if (obj instanceof CollectionObject) {
                        stack.push(obj.member(index));
                    } else if (Array.isArray(obj)) {
                        stack.push(obj[Number.isInteger(index) && index < 0 ? index + obj.length : index]);
                    } else if (obj instanceof Map) {
                        { const v = obj.get(index); stack.push(v === undefined ? null : v); } // missing key reads as null
                    } else if (typeof obj === 'string') {
                        stack.push(obj[Number.isInteger(index) && index < 0 ? index + obj.length : index]);
                    } else if (typeof obj === 'object' && obj !== null) {
                        stack.push(obj[index]);
                    } else {
                        throw new Error(`Cannot index ${typeof obj}`);
                    }
                    break;
                }
                
                case OpCode.STORE_INDEX: {
                    const value = stack.pop();
                    const index = stack.pop();
                    const obj = stack.pop();
                    if (obj instanceof PointObject) {
                        throw new Error('Point coordinates are immutable');
                    } else if (obj instanceof CollectionObject) {
                        throw new Error('Cannot assign collection members');
                    } else if (obj instanceof GridObject) {
                        if (!(index instanceof PointObject)) throw new GridLangError('Grid index must be a Point', null, null, 'TypeError');
                        obj.set(index, value);
                    } else if (Array.isArray(obj)) {
                        obj[Number.isInteger(index) && index < 0 && index >= -obj.length ? index + obj.length : index] = value;
                    } else if (obj instanceof Map) {
                        obj.set(index, value);
                    } else if (typeof obj === 'object' && obj !== null) {
                        obj[index] = value;
                    } else {
                        throw new Error(`Cannot index assign ${typeof obj}`);
                    }
                    stack.push(value);
                    break;
                }
                
                case OpCode.GET_MEMBER: {
                    const idx = code[this.ip++];
                    const member = this.chunk.names[idx];
                    const obj = stack.pop();
                    
                    if ((obj === null || obj === undefined) && member === 'len') {
                        stack.push(() => 0); // null.len() is 0
                    } else if (obj instanceof PointObject) {
                        stack.push(obj.member(member));
                    } else if (obj instanceof IterObject) {
                        const m = obj.member(member, this);
                        if (m === undefined) throw new Error(`Cannot access member '${member}' of iterator`);
                        stack.push(m);
                    } else if (obj instanceof CollectionObject) {
                        const own = obj.member(member);
                        stack.push(own !== null ? own : (this.boundMethod(obj, member) ?? null));
                    } else if (obj instanceof Map) {
                        if (member === 'remove' && !obj.has(member)) { // m.remove(k); a real key named "remove" wins
                            stack.push((...args) => removeMapKey(obj, args));
                        } else if (this.methods.has(member) && !obj.has(member)) { // m.keys(), m.len(); a real key wins
                            stack.push(this.boundMethod(obj, member));
                        } else { const v = obj.get(member); stack.push(v === undefined ? null : v); }
                    } else if (Array.isArray(obj)) {
                        // Array methods/properties. Mutators return null; sorted()/reversed() copy.
                        const arrayOwn = {
                            push: (v) => { obj.push(v); return null; },
                            pop: () => obj.pop(),
                            popFront: () => obj.shift(),
                            insert: (i, v) => { obj.splice(typeof i === 'number' ? Math.floor(i) : 0, 0, v); return null; },
                            remove: (v) => { const i = indexOfValue(obj, v); if (i !== -1) obj.splice(i, 1); return i !== -1; },
                            removeAt: (i) => {
                                let k = typeof i === 'number' ? Math.floor(i) : 0;
                                if (k < 0) k = Math.max(k + obj.length, 0);
                                return k < obj.length ? obj.splice(k, 1)[0] : null;
                            },
                            clear: () => { obj.length = 0; return null; },
                            reverse: () => { obj.reverse(); return null; },
                            sort: (cmp) => {
                                const r = sortCollection(obj, cmp === undefined ? null : cmp);
                                for (let i = 0; i < r.length; i++) obj[i] = r[i];
                                return null;
                            },
                        };
                        if (Object.hasOwn(arrayOwn, member)) {
                            stack.push(arrayOwn[member]);
                        } else if (this.boundMethod(obj, member)) {
                            stack.push(this.boundMethod(obj, member));
                        } else if (obj[member] !== undefined) {
                            // Fall back to native array property/method (length, etc.)
                            const value = obj[member];
                            if (typeof value === 'function') {
                                // Callbacks get only the element (acc, element for reduce), like the Go port, so
                                // builtins work as callbacks: ["9", "7"].map(int) must not see the index as a base.
                                const elementOnly = ['map', 'filter', 'forEach', 'find', 'findIndex', 'findLast', 'findLastIndex', 'some', 'every', 'flatMap'];
                                const accumulating = ['reduce', 'reduceRight'];
                                if (elementOnly.includes(member)) {
                                    stack.push((fn, ...rest) => value.call(obj, typeof fn === 'function' ? (x) => fn(x) : fn, ...rest));
                                } else if (accumulating.includes(member)) {
                                    stack.push((fn, ...rest) => value.call(obj, typeof fn === 'function' ? (acc, x) => fn(acc, x) : fn, ...rest));
                                } else {
                                    stack.push(value.bind(obj));
                                }
                            } else {
                                stack.push(value);
                            }
                        } else {
                            throw new Error(`Cannot access member '${member}' of array`);
                        }
                    } else if (typeof obj === 'string') {
                        // String properties and methods
                        if (member === 'length') {
                            stack.push(obj.length);
                        } else if (this.boundMethod(obj, member)) {
                            stack.push(this.boundMethod(obj, member));
                        } else {
                            throw new Error(`Cannot access member '${member}' of string`);
                        }
                    } else if (typeof obj === 'object' && obj !== null) {
                        const value = obj[member];
                        // Bind methods to preserve 'this' context
                        if (typeof value === 'function') {
                            stack.push(value.bind(obj));
                        } else {
                            stack.push(value);
                        }
                    } else if ((typeof obj === 'number' || typeof obj === 'bigint') && this.boundMethod(obj, member)) {
                        stack.push(this.boundMethod(obj, member));
                    } else {
                        throw new Error(`Cannot access member '${member}' of ${typeof obj}`);
                    }
                    break;
                }
                
                case OpCode.STORE_MEMBER: {
                    const idx = code[this.ip++];
                    const member = this.chunk.names[idx];
                    const obj = stack.pop();
                    const value = stack.pop();
                    
                    if (obj instanceof PointObject) {
                        throw new Error('Point coordinates are immutable');
                    } else if (obj instanceof CollectionObject) {
                        throw new Error('Cannot assign collection members');
                    } else if (obj instanceof Map) {
                        obj.set(member, value);
                    } else if (typeof obj === 'object' && obj !== null) {
                        obj[member] = value;
                    } else {
                        throw new Error(`Cannot set member '${member}' of ${typeof obj}`);
                    }
                    // Note: value was already popped, MemberAssignment has DUP before this
                    break;
                }
                
                case OpCode.GET_ITER: {
                    const obj = stack.pop();
                    const iterLine = this.chunk.lines[this.ip - 1]; // Line of GET_ITER opcode
                    // Create iterator object
                    if (obj instanceof CollectionObject) {
                        const it = obj.iterable();
                        stack.push(it instanceof Map
                            ? { type: 'map', obj: it, keys: Array.from(it.keys()), index: 0 }
                            : { type: 'array', obj: it, index: 0 });
                    } else if (Array.isArray(obj)) {
                        stack.push({ type: 'array', obj, index: 0 });
                    } else if (obj instanceof IterObject) {
                        stack.push({ type: 'iter', obj, index: 0 });
                    } else if (obj instanceof GridObject) {
                        stack.push({ type: 'array', obj: obj.data, index: 0 }); // iterates rows
                    } else if (obj instanceof Map) {
                        stack.push({ type: 'map', obj, keys: Array.from(obj.keys()), index: 0 });
                    } else if (typeof obj === 'string') {
                        stack.push({ type: 'string', obj, index: 0 });
                    } else if (typeof obj === 'object' && obj !== null) {
                        stack.push({ type: 'object', obj, keys: Object.keys(obj), index: 0 });
                    } else {
                        throw new GridLangError(`${typeof obj} is not iterable`, iterLine, null, 'TypeError');
                    }
                    break;
                }
                
                case OpCode.FOR_ITER: {
                    const high = code[this.ip++];
                    const low = code[this.ip++];
                    const target = (high << 8) | low;
                    const targetIp = target > 0x7FFF ? target - 0x10000 : target;
                    const isTwoVar = code[this.ip++]; // 0 = single-var, 1 = two-var
                    const iter = stack[stack.length - 1];  // peek without function call
                    
                    let hasNext = false;
                    let first, second;
                    
                    if (iter.type === 'array') {
                        if (iter.index < iter.obj.length) {
                            first = iter.index;
                            second = iter.obj[iter.index];
                            iter.index++;
                            hasNext = true;
                        }
                    } else if (iter.type === 'iter') {
                        const r = iter.obj.next();
                        if (!r.done) {
                            first = iter.index++;
                            second = r.value;
                            hasNext = true;
                        }
                    } else if (iter.type === 'map') {
                        if (iter.index < iter.keys.length) {
                            first = iter.keys[iter.index];
                            second = iter.obj.has(first) ? iter.obj.get(first) : undefined;
                            iter.index++;
                            hasNext = true;
                        }
                    } else if (iter.type === 'string') {
                        if (iter.index < iter.obj.length) {
                            first = iter.index;
                            second = iter.obj[iter.index];
                            iter.index++;
                            hasNext = true;
                        }
                    } else if (iter.type === 'object') {
                        if (iter.index < iter.keys.length) {
                            first = iter.keys[iter.index];
                            second = iter.obj[iter.keys[iter.index]];
                            iter.index++;
                            hasNext = true;
                        }
                    }
                    
                    if (hasNext) {
                        if (isTwoVar) {
                            // Two-variable: push both (first then second)
                            stack.push(first);
                            stack.push(second);
                        } else {
                            // Single-variable: push what makes sense
                            // Arrays/strings: push value (second)
                            // Maps/objects: push key (first)
                            if (iter.type === 'array' || iter.type === 'string' || iter.type === 'iter') {
                                stack.push(second); // value
                            } else {
                                stack.push(first); // key
                            }
                        }
                    } else {
                        this.ip = targetIp;
                    }
                    break;
                }
                
                case OpCode.MAKE_FUNCTION: {
                    const paramCount = code[this.ip++];
                    const funcChunk = stack.pop();
                    // Store function as callable
                    const func = {
                        type: 'function',
                        chunk: funcChunk,
                        paramCount,
                        closure: new Map(this.globals)  // Capture current globals
                    };
                    stack.push(func);
                    break;
                }
                
                case OpCode.CALL: {
                    const argCount = code[this.ip++];
                    const args = new Array(argCount);
                    for (let i = argCount - 1; i >= 0; i--) {
                        args[i] = stack.pop();
                    }
                    const func = stack.pop();
                    
                    if (typeof func === 'function') {
                        // Native JS function - wrap errors with line info
                        try {
                            const result = func.apply(this, args);
                            stack.push(result !== undefined ? result : null);
                        } catch (e) {
                            const callLine = this.chunk.lines[this.ip - 2]; // Line of CALL opcode
                            if (e instanceof GridLangError) {
                                throw e;
                            }
                            throw new GridLangError(e.message, callLine, null, 'RuntimeError');
                        }
                    } else if (func && func.type === 'function') {
                        // GridLang function - save state and execute
                        const savedChunk = this.chunk;
                        const savedIp = this.ip;
                        const savedGlobals = this.globals;
                        
                        this.globals = new ChainedMap(func.closure);
                        // Bind parameters
                        for (let i = 0; i < func.paramCount; i++) {
                            this.globals.define(func.chunk.names[i], args[i] !== undefined ? args[i] : null);
                        }
                        
                        this.chunk = func.chunk;
                        this.ip = 0;
                        const baseHeight = stack.length;
                        
                        try {
                            this.execute();
                            // Function should RETURN, result is on top of the stack; a return from inside a
                            // for-in loop leaves the loop's iterator state below it, so drop back to baseHeight
                            const result = stack.length > baseHeight ? stack.pop() : null;
                            stack.length = baseHeight;
                            
                            // Restore state
                            this.chunk = savedChunk;
                            this.ip = savedIp;
                            this.globals = savedGlobals;
                            
                            stack.push(result);
                        } catch (e) {
                            // Restore state on error
                            this.chunk = savedChunk;
                            this.ip = savedIp;
                            this.globals = savedGlobals;
                            throw e;
                        }
                    } else {
                        const callLine = this.chunk.lines[this.ip - 2];
                        throw new GridLangError('not a function', callLine, null, 'TypeError');
                    }
                    break;
                }
                
                case OpCode.RETURN: {
                    // Return value is already on stack
                    return;
                }
                
                case OpCode.BREAK:
                    // TODO: Implement proper break with jump patching
                    throw new Error('BREAK not yet fully implemented in VM');
                    
                case OpCode.CONTINUE:
                    // TODO: Implement proper continue with jump patching  
                    throw new Error('CONTINUE not yet fully implemented in VM');
                
                case OpCode.HALT:
                    return stack.length > 0 ? stack.pop() : null;
                    
                case OpCode.SWAP: {
                    const a = stack.pop();
                    const b = stack.pop();
                    stack.push(a);
                    stack.push(b);
                    break;
                }
                    
                default:
                    throw new Error(`Unknown opcode: ${opcode} at ${this.ip - 1}`);
            }
        }
        
        return null;
    }
    
    readByte() {
        return this.chunk.code[this.ip++];
    }
    
    readShort() {
        const high = this.chunk.code[this.ip++];
        const low = this.chunk.code[this.ip++];
        const value = (high << 8) | low;
        // Convert from unsigned to signed 16-bit
        return value > 0x7FFF ? value - 0x10000 : value;
    }
    
    push(value) {
        this.stack.push(value);
    }
    
    pop() {
        if (this.stack.length === 0) {
            throw new Error('Stack underflow');
        }
        return this.stack.pop();
    }
    
    peek(distance = 0) {
        return this.stack[this.stack.length - 1 - distance];
    }
    
    isTruthy(value) {
        return value !== null && value !== false && value !== undefined && value !== 0 && value !== 0n && value !== '';
    }
    
    toString(value) {
        if (value === null) return 'null';
        if (value === undefined) return 'undefined';
        if (typeof value === 'string') return value;
        if (value instanceof SetObject) {
            return 'Set([' + value.values().map(v => this.toString(v)).join(', ') + '])';
        }
        if (Array.isArray(value)) {
            return '[' + value.map(v => this.toString(v)).join(', ') + ']';
        }
        if (value instanceof GridObject) return this.toString(value.data);
        if (value instanceof Map) {
            const entries = Array.from(value.entries())
                .map(([k, v]) => `${k}: ${this.toString(v)}`)
                .join(', ');
            return `{${entries}}`;
        }
        if (typeof value === 'function') return '<function>';
        return String(value);
    }
    
    logBuffered(msg, type = 'output') {
        // Same buffering logic as old interpreter
        this.printBuffer.push({ msg, type });
        
        const now = Date.now();
        if (this.printBuffer.length >= this.printBufferSize || 
            (now - this.lastFlushTime) >= this.flushInterval) {
            this.flushPrintBuffer();
        }
    }
    
    flushPrintBuffer() {
        if (this.printBuffer.length === 0) return;
        
        let html = this.cachedConsoleHTML;
        for (const { msg, type } of this.printBuffer) {
            const color = type === 'error' ? '#f48771' : 
                         type === 'debug' ? '#9cdcfe' : '#4fc1ff';
            html += `<span style="color: ${color}">${this.escapeHtml(msg)}</span>\n`;
        }
        
        this.cachedConsoleHTML = html;
        if (this.consoleElement) {
            this.consoleElement.innerHTML = html;
            this.consoleElement.scrollTop = this.consoleElement.scrollHeight;
        }
        
        this.printBuffer = [];
        this.lastFlushTime = Date.now();
    }
    
    escapeHtml(text) {
        if (typeof document === 'undefined') {
            return String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
        }
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    }
}

// Export
if (typeof module !== 'undefined' && module.exports) {
    module.exports = { VM };
} else if (typeof window !== 'undefined') {
    // Browser: expose globally
    window.VM = VM;
}

})();
