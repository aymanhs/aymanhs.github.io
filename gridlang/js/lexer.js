// GridLang Lexer - Tokenization

class Token {
    constructor(type, value, line, col) {
        this.type = type;
        this.value = value;
        this.line = line;
        this.col = col;
        this.nl = false; // a newline or ';' came right before this token at statement level (see tokenize)
    }
}

const TokenType = {
    NUMBER: 'NUMBER',
    STRING: 'STRING',
    REGEX: 'REGEX',
    FSTRING: 'FSTRING',
    IDENT: 'IDENT',
    PLUS: 'PLUS',
    MINUS: 'MINUS',
    STAR: 'STAR',
    SLASH: 'SLASH',
    PERCENT: 'PERCENT',
    POWER: 'POWER',
    ASSIGN: 'ASSIGN',
    PLUS_ASSIGN: 'PLUS_ASSIGN',
    MINUS_ASSIGN: 'MINUS_ASSIGN',
    STAR_ASSIGN: 'STAR_ASSIGN',
    SLASH_ASSIGN: 'SLASH_ASSIGN',
    PERCENT_ASSIGN: 'PERCENT_ASSIGN',
    FLOORDIV: 'FLOORDIV',
    FLOORDIV_ASSIGN: 'FLOORDIV_ASSIGN',
    AMP: 'AMP', PIPE: 'PIPE', CARET: 'CARET', TILDE: 'TILDE', SHL: 'SHL', SHR: 'SHR',
    AMP_ASSIGN: 'AMP_ASSIGN', PIPE_ASSIGN: 'PIPE_ASSIGN', CARET_ASSIGN: 'CARET_ASSIGN', SHL_ASSIGN: 'SHL_ASSIGN', SHR_ASSIGN: 'SHR_ASSIGN',
    EQ: 'EQ',
    NE: 'NE',
    LT: 'LT',
    LE: 'LE',
    GT: 'GT',
    GE: 'GE',
    AND: 'AND',
    OR: 'OR',
    NOT: 'NOT',
    LPAREN: 'LPAREN',
    RPAREN: 'RPAREN',
    LBRACKET: 'LBRACKET',
    RBRACKET: 'RBRACKET',
    LBRACE: 'LBRACE',
    RBRACE: 'RBRACE',
    COMMA: 'COMMA',
    COLON: 'COLON',
    DOT: 'DOT',
    IF: 'IF',
    ELSIF: 'ELSIF',
    ELIF: 'ELIF',
    ELSE: 'ELSE',
    FOR: 'FOR',
    WHILE: 'WHILE',
    FUNC: 'FUNC',
    RETURN: 'RETURN',
    BREAK: 'BREAK',
    CONTINUE: 'CONTINUE',
    IN: 'IN',
    TRUE: 'TRUE',
    FALSE: 'FALSE',
    NULL: 'NULL',
    UNDEFINED: 'UNDEFINED',
    QUESTION: 'QUESTION',
    ELVIS: 'ELVIS',
    COALESCE: 'COALESCE',
    COALESCE_ASSIGN: 'COALESCE_ASSIGN',
    QDOT: 'QDOT',
    NEWLINE: 'NEWLINE',
    EOF: 'EOF'
};

const KEYWORDS = {
    'if': TokenType.IF,
    'elsif': TokenType.ELSIF,
    'elif': TokenType.ELIF,
    'else': TokenType.ELSE,
    'for': TokenType.FOR,
    'while': TokenType.WHILE,
    'func': TokenType.FUNC,
    'return': TokenType.RETURN,
    'break': TokenType.BREAK,
    'continue': TokenType.CONTINUE,
    'in': TokenType.IN,
    'true': TokenType.TRUE,
    'false': TokenType.FALSE,
    'null': TokenType.NULL,
    'undefined': TokenType.UNDEFINED,
    'and': TokenType.AND,
    'or': TokenType.OR,
    'not': TokenType.NOT
};

class Lexer {
    constructor(input) {
        this.input = input;
        this.length = input.length;
        this.pos = 0;
        this.line = 1;
        this.col = 1;
    }

    current() {
        return this.pos < this.length ? this.input[this.pos] : null;
    }

    peek(offset = 1) {
        const p = this.pos + offset;
        return p < this.length ? this.input[p] : null;
    }

    advance() {
        if (this.current() === '\n') {
            this.line++;
            this.col = 1;
        } else {
            this.col++;
        }
        this.pos++;
    }

    skipWhitespace() {
        let c;
        while ((c = this.current())) {
            // Space: 32, Tab: 9, CR: 13
            if (c === ' ' || c === '\t' || c === '\r') {
                this.advance();
            } else {
                break;
            }
        }
    }

    skipComment() {
        if (this.current() === '#') {
            while (this.current() && this.current() !== '\n') {
                this.advance();
            }
        }
    }

    readNumber() {
        const nx = (this.input[this.pos + 1] || '').toLowerCase();
        if (this.current() === '0' && (nx === 'x' || nx === 'b')) {
            const re = nx === 'x' ? /[0-9a-fA-F]/ : /[01]/;
            if (re.test(this.input[this.pos + 2] || '')) {
                this.advance(); this.advance();
                let digits = '';
                while (this.current() && re.test(this.current())) { digits += this.current(); this.advance(); }
                const big = BigInt((nx === 'x' ? '0x' : '0b') + digits);
                if (this.current() === 'L') { this.advance(); return big; }
                return big <= 9007199254740991n ? Number(big) : big;
            }
        }
        let num = '';
        let hasDot = false;
        let c;
        
        while ((c = this.current())) {
            if (c >= '0' && c <= '9') {
                num += c;
                this.advance();
            } else if (c === '.') {
                const nx = this.input[this.pos + 1];
                if (hasDot || nx === undefined || nx < '0' || nx > '9') break;
                hasDot = true;
                num += c;
                this.advance();
            } else {
                break;
            }
        }
        
        if (this.current() === 'L') {
            if (hasDot) throw new Error(`BigInt literal must be an integer at line ${this.line}, col ${this.col}`);
            this.advance();
            if (this.current() && /[a-zA-Z0-9_]/.test(this.current())) {
                throw new Error(`Invalid BigInt literal at line ${this.line}, col ${this.col}`);
            }
            return BigInt(num);
        }
        return parseFloat(num);
    }

    readString(quote) {
        let str = '';
        this.advance(); // skip opening quote
        
        while (this.current() && this.current() !== quote) {
            if (this.current() === '\\') {
                this.advance();
                const escaped = this.current();
                if (escaped === 'n') str += '\n';
                else if (escaped === 't') str += '\t';
                else if (escaped === 'r') str += '\r';
                else if (escaped === '\\') str += '\\';
                else if (escaped === quote) str += quote;
                else str += escaped;
                this.advance();
            } else {
                str += this.current();
                this.advance();
            }
        }
        
        if (this.current() === quote) {
            this.advance(); // skip closing quote
        }
        
        return str;
    }

    readRawString(quote) {
        let str = '';
        this.advance(); // skip opening quote
        
        while (this.current() && this.current() !== quote) {
            // Only handle escaped quotes in raw strings
            if (this.current() === '\\' && this.peek() === quote) {
                this.advance();
                str += quote;
                this.advance();
            } else {
                str += this.current();
                this.advance();
            }
        }
        
        if (this.current() === quote) {
            this.advance(); // skip closing quote
        }
        
        return str;
    }

    // Validates an f-string `{...}` body and splits it into segments: the variable name, then ".field" / ".0",
    // "[i]" / "[-1]" / "[name]" and "()" (zero-argument call). Returns null if it is anything else.
    static parseFPath(s) {
        const chars = Array.from(s);
        const isStart = (c) => c === '_' || /\p{L}/u.test(c);
        const isPart = (c) => isStart(c) || /\p{Nd}/u.test(c);
        let i = 0;
        const ident = () => { const j = i; while (i < chars.length && isPart(chars[i])) i++; return chars.slice(j, i).join(''); };
        if (!chars.length || !isStart(chars[0])) return null;
        const segs = [ident()];
        while (i < chars.length) {
            if (chars[i] === '.') {
                i++;
                const w = ident();
                if (!w) return null;
                segs.push('.' + w);
            } else if (chars[i] === '[') {
                i++;
                const start = i;
                let j = i;
                if (chars[j] === '-') j++;
                let k = j;
                if (k < chars.length && isStart(chars[k]) && j === start) {
                    while (k < chars.length && isPart(chars[k])) k++;
                } else {
                    while (k < chars.length && /[0-9]/.test(chars[k])) k++;
                    if (k === j) return null;
                }
                if (chars[k] !== ']') return null;
                segs.push('[' + chars.slice(start, k).join('') + ']');
                i = k + 1;
            } else if (chars[i] === '(') {
                if (chars[i + 1] !== ')') return null;
                segs.push('()');
                i += 2;
            } else {
                return null;
            }
        }
        return segs;
    }

    readFString(quote) {
        this.advance(); // skip opening quote
        const parts = [];
        let currentString = '';
        
        while (this.current() && this.current() !== quote) {
            if (this.current() === '{') {
                // Save current string part if any
                if (currentString) {
                    parts.push({ type: 'string', value: currentString });
                    currentString = '';
                }
                
                const braceLine = this.line, braceCol = this.col;
                this.advance(); // skip {
                
                // Check for escaped brace {{
                if (this.current() === '{') {
                    currentString += '{';
                    this.advance();
                    continue;
                }
                
                // Read variable path until }
                let varPath = '';
                while (this.current() && this.current() !== '}') {
                    varPath += this.current();
                    this.advance();
                }
                
                if (this.current() === '}') {
                    this.advance(); // skip }
                } else {
                    throw new Error(`SyntaxError at line ${braceLine}, col ${braceCol}: f-string: missing '}' after '{${varPath.split(/[\n"']/)[0]}'`);
                }
                
                // Parse the variable path (e.g., "person.name" -> ["person", ".name"])
                varPath = varPath.trim();
                if (varPath) {
                    const path = Lexer.parseFPath(varPath);
                    if (!path) {
                        throw new Error(`SyntaxError at line ${braceLine}, col ${braceCol}: f-string {${varPath}}: only a name followed by .field, .0, [i], [name] or () is allowed (no operators or arguments); compute it first and use the variable`);
                    }
                    parts.push({ type: 'var', path });
                }
            } else if (this.current() === '}') {
                // Check for escaped brace }}
                this.advance();
                if (this.current() === '}') {
                    currentString += '}';
                    this.advance();
                } else {
                    // Single } without matching { - treat as literal
                    currentString += '}';
                }
            } else if (this.current() === '\\') {
                // Handle escape sequences
                this.advance();
                if (this.current()) {
                    const escaped = this.current();
                    if (escaped === 'n') currentString += '\n';
                    else if (escaped === 't') currentString += '\t';
                    else if (escaped === 'r') currentString += '\r';
                    else if (escaped === '\\') currentString += '\\';
                    else if (escaped === quote) currentString += quote;
                    else currentString += escaped;
                    this.advance();
                }
            } else {
                currentString += this.current();
                this.advance();
            }
        }
        
        // Add final string part if any
        if (currentString) {
            parts.push({ type: 'string', value: currentString });
        }
        
        if (this.current() === quote) {
            this.advance(); // skip closing quote
        }
        
        return parts;
    }

    readIdentifier() {
        let ident = '';
        let c;
        
        while ((c = this.current())) {
            if ((c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || 
                (c >= '0' && c <= '9') || c === '_') {
                ident += c;
                this.advance();
            } else {
                break;
            }
        }
        
        return ident;
    }

    nextToken() {
        while (this.current()) {
            this.skipWhitespace();
            
            if (!this.current()) break;
            
            if (this.current() === '#') {
                this.skipComment();
                continue;
            }

            const line = this.line;
            const col = this.col;

            // Newline
            if (this.current() === '\n' || this.current() === ';') { // ';' separates statements like a newline
                const sep = this.current();
                this.advance();
                return new Token(TokenType.NEWLINE, sep, line, col);
            }

            const c = this.current();
            
            // Numbers
            if (c >= '0' && c <= '9') {
                const num = this.readNumber();
                return new Token(TokenType.NUMBER, num, line, col);
            }

            // Regex literals (r"..." or r'...')
            if (c === 'r' && (this.peek() === '"' || this.peek() === "'")) {
                this.advance(); // skip 'r'
                const quote = this.current();
                const pattern = this.readRawString(quote);
                return new Token(TokenType.REGEX, pattern, line, col);
            }

            // F-strings (f"..." or f'...')
            if (c === 'f' && (this.peek() === '"' || this.peek() === "'")) {
                this.advance(); // skip 'f'
                const quote = this.current();
                const parts = this.readFString(quote);
                return new Token(TokenType.FSTRING, parts, line, col);
            }

            // Strings
            if (c === '"' || c === "'") {
                const str = this.readString(c);
                return new Token(TokenType.STRING, str, line, col);
            }

            // Identifiers and keywords
            if ((c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || c === '_') {
                const ident = this.readIdentifier();
                const type = KEYWORDS[ident] || TokenType.IDENT;
                const value = type === TokenType.TRUE ? true : 
                             type === TokenType.FALSE ? false :
                             type === TokenType.NULL ? null : ident;
                return new Token(type, value, line, col);
            }

            // Bitwise operators (Python precedence; see parser) and the ';' statement separator
            if ((this.current() === '<' || this.current() === '>') && this.peek() === this.current()) {
                const c = this.current();
                this.advance(); this.advance();
                if (this.current() === '=') {
                    this.advance();
                    return new Token(c === '<' ? TokenType.SHL_ASSIGN : TokenType.SHR_ASSIGN, c + c + '=', line, col);
                }
                return new Token(c === '<' ? TokenType.SHL : TokenType.SHR, c + c, line, col);
            }
            if ('&|^'.includes(this.current()) && this.peek() === '=') {
                const c = this.current();
                this.advance(); this.advance();
                return new Token({ '&': TokenType.AMP_ASSIGN, '|': TokenType.PIPE_ASSIGN, '^': TokenType.CARET_ASSIGN }[c], c + '=', line, col);
            }

            // Two-character operators
            if (this.current() === '=' && this.peek() === '=') {
                this.advance();
                this.advance();
                return new Token(TokenType.EQ, '==', line, col);
            }
            if (this.current() === '!' && this.peek() === '=') {
                this.advance();
                this.advance();
                return new Token(TokenType.NE, '!=', line, col);
            }
            if (this.current() === '<' && this.peek() === '=') {
                this.advance();
                this.advance();
                return new Token(TokenType.LE, '<=', line, col);
            }
            if (this.current() === '>' && this.peek() === '=') {
                this.advance();
                this.advance();
                return new Token(TokenType.GE, '>=', line, col);
            }
            if (this.current() === '*' && this.peek() === '*') {
                this.advance();
                this.advance();
                return new Token(TokenType.POWER, '**', line, col);
            }
            // Compound assignment operators
            if (this.current() === '+' && this.peek() === '=') {
                this.advance();
                this.advance();
                return new Token(TokenType.PLUS_ASSIGN, '+=', line, col);
            }
            if (this.current() === '-' && this.peek() === '=') {
                this.advance();
                this.advance();
                return new Token(TokenType.MINUS_ASSIGN, '-=', line, col);
            }
            if (this.current() === '*' && this.peek() === '=') {
                this.advance();
                this.advance();
                return new Token(TokenType.STAR_ASSIGN, '*=', line, col);
            }
            if (this.current() === '/' && this.peek() === '/') {
                this.advance();
                this.advance();
                if (this.current() === '=') {
                    this.advance();
                    return new Token(TokenType.FLOORDIV_ASSIGN, '//=', line, col);
                }
                return new Token(TokenType.FLOORDIV, '//', line, col);
            }
            if (this.current() === '/' && this.peek() === '=') {
                this.advance();
                this.advance();
                return new Token(TokenType.SLASH_ASSIGN, '/=', line, col);
            }
            if (this.current() === '%' && this.peek() === '=') {
                this.advance();
                this.advance();
                return new Token(TokenType.PERCENT_ASSIGN, '%=', line, col);
            }
            // Null-coalescing ?? / ??= and optional chaining ?.
            if (this.current() === '?' && this.peek() === '?') {
                this.advance();
                this.advance();
                if (this.current() === '=') {
                    this.advance();
                    return new Token(TokenType.COALESCE_ASSIGN, '??=', line, col);
                }
                return new Token(TokenType.COALESCE, '??', line, col);
            }
            if (this.current() === '?' && this.peek() === '.' && !/[0-9]/.test(this.peek(2) || '')) {
                this.advance();
                this.advance();
                return new Token(TokenType.QDOT, '?.', line, col);
            }
            // Elvis operator ?: (default value)
            if (this.current() === '?' && this.peek() === ':') {
                this.advance();
                this.advance();
                return new Token(TokenType.ELVIS, '?:', line, col);
            }

            // Single-character operators
            const char = this.current();
            this.advance();
            
            switch (char) {
                case '+': return new Token(TokenType.PLUS, '+', line, col);
                case '-': return new Token(TokenType.MINUS, '-', line, col);
                case '*': return new Token(TokenType.STAR, '*', line, col);
                case '/': return new Token(TokenType.SLASH, '/', line, col);
                case '%': return new Token(TokenType.PERCENT, '%', line, col);
                case '=': return new Token(TokenType.ASSIGN, '=', line, col);
                case '&': return new Token(TokenType.AMP, '&', line, col);
                case '|': return new Token(TokenType.PIPE, '|', line, col);
                case '^': return new Token(TokenType.CARET, '^', line, col);
                case '~': return new Token(TokenType.TILDE, '~', line, col);
                case '<': return new Token(TokenType.LT, '<', line, col);
                case '>': return new Token(TokenType.GT, '>', line, col);
                case '(': return new Token(TokenType.LPAREN, '(', line, col);
                case ')': return new Token(TokenType.RPAREN, ')', line, col);
                case '[': return new Token(TokenType.LBRACKET, '[', line, col);
                case ']': return new Token(TokenType.RBRACKET, ']', line, col);
                case '{': return new Token(TokenType.LBRACE, '{', line, col);
                case '}': return new Token(TokenType.RBRACE, '}', line, col);
                case ',': return new Token(TokenType.COMMA, ',', line, col);
                case ':': return new Token(TokenType.COLON, ':', line, col);
                case '.': return new Token(TokenType.DOT, '.', line, col);
                case '?': return new Token(TokenType.QUESTION, '?', line, col);
                default:
                    throw new Error(`Unknown character '${char}' at line ${line}, col ${col}`);
            }
        }

        return new Token(TokenType.EOF, null, this.line, this.col);
    }

    tokenize() {
        const tokens = [];
        const stack = []; // open ( [ { so we know whether we are at statement level
        let nl = false;
        let token;
        
        while ((token = this.nextToken()).type !== TokenType.EOF) {
            if (token.type === TokenType.NEWLINE) {
                nl = true;
                continue;
            }
            // A newline before '(' '[' or binary '-' ends the statement at statement level (outside any
            // bracket, or directly inside a { } block) instead of continuing the previous expression.
            token.nl = nl && (stack.length === 0 || stack[stack.length - 1] === TokenType.LBRACE);
            nl = false;
            if (token.type === TokenType.LPAREN || token.type === TokenType.LBRACKET || token.type === TokenType.LBRACE) {
                stack.push(token.type);
            } else if (token.type === TokenType.RPAREN || token.type === TokenType.RBRACKET || token.type === TokenType.RBRACE) {
                stack.pop();
            }
            tokens.push(token);
        }
        
        tokens.push(token); // EOF
        return tokens;
    }
}

// Export for Node.js testing
if (typeof module !== 'undefined' && module.exports) {
    module.exports = { Token, TokenType, Lexer };
}
