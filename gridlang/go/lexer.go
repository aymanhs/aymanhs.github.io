package main

import (
	"fmt"
	"math/big"
	"strconv"
	"strings"
	"unicode"
)

// GridLangError is the interpreter's error type. Line==0 means "no location yet".
type GridLangError struct {
	Msg  string
	Line int
	Col  int
	Type string
}

func (e *GridLangError) Error() string { return e.Format() }

func (e *GridLangError) Format() string {
	if e.Line > 0 && e.Col > 0 {
		return fmt.Sprintf("%s at line %d, col %d: %s", e.Type, e.Line, e.Col, e.Msg)
	} else if e.Line > 0 {
		return fmt.Sprintf("%s at line %d: %s", e.Type, e.Line, e.Msg)
	}
	return fmt.Sprintf("%s: %s", e.Type, e.Msg)
}

func throwAt(line, col int, typ, format string, a ...any) {
	panic(&GridLangError{Msg: fmt.Sprintf(format, a...), Line: line, Col: col, Type: typ})
}

// throwf raises a plain runtime Error (location filled in at the top level).
func throwf(format string, a ...any) {
	panic(&GridLangError{Msg: fmt.Sprintf(format, a...), Type: "Error"})
}

type Tok int

const (
	tNUMBER Tok = iota
	tSTRING
	tREGEX
	tFSTRING
	tIDENT
	tPLUS
	tMINUS
	tSTAR
	tSLASH
	tPERCENT
	tPOWER
	tASSIGN
	tPLUS_ASSIGN
	tMINUS_ASSIGN
	tSTAR_ASSIGN
	tSLASH_ASSIGN
	tPERCENT_ASSIGN
	tFLOORDIV
	tFLOORDIV_ASSIGN
	tAMP
	tPIPE
	tCARET
	tTILDE
	tSHL
	tSHR
	tAMP_ASSIGN
	tPIPE_ASSIGN
	tCARET_ASSIGN
	tSHL_ASSIGN
	tSHR_ASSIGN
	tEQ
	tNE
	tLT
	tLE
	tGT
	tGE
	tAND
	tOR
	tNOT
	tLPAREN
	tRPAREN
	tLBRACKET
	tRBRACKET
	tLBRACE
	tRBRACE
	tCOMMA
	tCOLON
	tDOT
	tIF
	tELSIF
	tELIF
	tELSE
	tFOR
	tWHILE
	tFUNC
	tRETURN
	tBREAK
	tCONTINUE
	tIN
	tTRUE
	tFALSE
	tNULL
	tUNDEFINED
	tQUESTION
	tELVIS
	tCOALESCE
	tCOALESCE_ASSIGN
	tQDOT
	tNEWLINE
	tEOF
)

var tokNames = [...]string{"NUMBER", "STRING", "REGEX", "FSTRING", "IDENT", "PLUS", "MINUS", "STAR", "SLASH", "PERCENT", "POWER", "ASSIGN", "PLUS_ASSIGN", "MINUS_ASSIGN", "STAR_ASSIGN", "SLASH_ASSIGN", "PERCENT_ASSIGN", "FLOORDIV", "FLOORDIV_ASSIGN", "AMP", "PIPE", "CARET", "TILDE", "SHL", "SHR", "AMP_ASSIGN", "PIPE_ASSIGN", "CARET_ASSIGN", "SHL_ASSIGN", "SHR_ASSIGN", "EQ", "NE", "LT", "LE", "GT", "GE", "AND", "OR", "NOT", "LPAREN", "RPAREN", "LBRACKET", "RBRACKET", "LBRACE", "RBRACE", "COMMA", "COLON", "DOT", "IF", "ELSIF", "ELIF", "ELSE", "FOR", "WHILE", "FUNC", "RETURN", "BREAK", "CONTINUE", "IN", "TRUE", "FALSE", "NULL", "UNDEFINED", "QUESTION", "ELVIS", "COALESCE", "COALESCE_ASSIGN", "QDOT", "NEWLINE", "EOF"}

func (t Tok) String() string { return tokNames[t] }

var keywords = map[string]Tok{
	"if": tIF, "elsif": tELSIF, "elif": tELIF, "else": tELSE, "for": tFOR, "while": tWHILE,
	"func": tFUNC, "return": tRETURN, "break": tBREAK, "continue": tCONTINUE, "in": tIN,
	"true": tTRUE, "false": tFALSE, "null": tNULL, "undefined": tUNDEFINED,
	"and": tAND, "or": tOR, "not": tNOT,
}

// FPart is one piece of an f-string.
type FPart struct {
	Str   string   // literal text when Path == nil
	Path  []string // variable path for {a.b.c}
	IsVar bool
}

type Token struct {
	Type  Tok
	Str   string  // identifier / string / regex / operator text
	Num   Value   // float64 or *big.Int for NUMBER
	Parts []FPart // FSTRING
	Line  int
	Col   int
	NL    bool // a newline or ';' came right before this token at statement level (see Tokenize)
}

type Lexer struct {
	in        []rune
	pos       int
	line, col int
}

func NewLexer(src string) *Lexer { return &Lexer{in: []rune(src), line: 1, col: 1} }

func (l *Lexer) cur() rune {
	if l.pos < len(l.in) {
		return l.in[l.pos]
	}
	return 0
}

func (l *Lexer) peek(o int) rune {
	if l.pos+o < len(l.in) {
		return l.in[l.pos+o]
	}
	return 0
}

func (l *Lexer) adv() {
	if l.cur() == '\n' {
		l.line++
		l.col = 1
	} else {
		l.col++
	}
	l.pos++
}

func isDigit(c rune) bool  { return c >= '0' && c <= '9' }
func isIdent0(c rune) bool { return (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || c == '_' }
func isIdent(c rune) bool  { return isIdent0(c) || isDigit(c) }

func (l *Lexer) readNumber() Value {
	if l.cur() == '0' && (l.peek(1) == 'x' || l.peek(1) == 'X' || l.peek(1) == 'b' || l.peek(1) == 'B') {
		base, valid := 16, func(c rune) bool { return isDigit(c) || (c >= 'a' && c <= 'f') || (c >= 'A' && c <= 'F') }
		if l.peek(1) == 'b' || l.peek(1) == 'B' {
			base, valid = 2, func(c rune) bool { return c == '0' || c == '1' }
		}
		if l.pos+2 < len(l.in) && valid(l.in[l.pos+2]) {
			l.adv()
			l.adv()
			s := l.pos
			for l.pos < len(l.in) && valid(l.cur()) {
				l.adv()
			}
			b, _ := new(big.Int).SetString(string(l.in[s:l.pos]), base)
			if l.cur() == 'L' {
				l.adv()
				return b
			}
			if b.IsInt64() && b.Int64() <= 9007199254740991 {
				return float64(b.Int64())
			}
			return b
		}
	}
	start := l.pos
	hasDot := false
	for l.pos < len(l.in) {
		c := l.cur()
		if isDigit(c) {
			l.adv()
		} else if c == '.' {
			if hasDot || l.pos+1 >= len(l.in) || !isDigit(l.in[l.pos+1]) {
				break
			}
			hasDot = true
			l.adv()
		} else {
			break
		}
	}
	text := string(l.in[start:l.pos])
	if l.cur() == 'L' {
		if hasDot {
			throwAt(l.line, l.col, "SyntaxError", "BigInt literal must be an integer at line %d, col %d", l.line, l.col)
		}
		l.adv()
		if l.pos < len(l.in) && isIdent(l.cur()) {
			throwAt(l.line, l.col, "SyntaxError", "Invalid BigInt literal at line %d, col %d", l.line, l.col)
		}
		b, _ := new(big.Int).SetString(text, 10)
		return b
	}
	f, err := strconv.ParseFloat(text, 64)
	if err != nil && f == 0 {
		// "1." style or similar
		f, _ = strconv.ParseFloat(text+"0", 64)
	}
	return f
}

func escape(c, quote rune) string {
	switch c {
	case 'n':
		return "\n"
	case 't':
		return "\t"
	case 'r':
		return "\r"
	}
	return string(c)
}

func (l *Lexer) readString(q rune) string {
	var out []rune
	l.adv()
	for l.pos < len(l.in) && l.cur() != q {
		if l.cur() == '\\' {
			l.adv()
			if l.pos >= len(l.in) {
				break
			}
			out = append(out, []rune(escape(l.cur(), q))...)
			l.adv()
		} else {
			out = append(out, l.cur())
			l.adv()
		}
	}
	if l.cur() == q && l.pos < len(l.in) {
		l.adv()
	}
	return string(out)
}

func (l *Lexer) readRaw(q rune) string {
	var out []rune
	l.adv()
	for l.pos < len(l.in) && l.cur() != q {
		if l.cur() == '\\' && l.peek(1) == q {
			l.adv()
			out = append(out, q)
			l.adv()
		} else {
			out = append(out, l.cur())
			l.adv()
		}
	}
	if l.pos < len(l.in) && l.cur() == q {
		l.adv()
	}
	return string(out)
}

// parseFPath validates an f-string `{...}` body and splits it into segments: the variable name, then
// ".field" / ".0", "[i]" / "[-1]" / "[name]" and "()" (zero-argument call). ok=false if it is anything else.
func firstLine(s string) string {
	if i := strings.IndexAny(s, "\n\"'"); i >= 0 {
		s = s[:i]
	}
	return s
}

func parseFPath(s string) (segs []string, ok bool) {
	rs := []rune(s)
	isStart := func(r rune) bool { return r == '_' || unicode.IsLetter(r) }
	isPart := func(r rune) bool { return isStart(r) || unicode.IsDigit(r) }
	i := 0
	ident := func() string {
		j := i
		for j < len(rs) && isPart(rs[j]) {
			j++
		}
		w := string(rs[i:j])
		i = j
		return w
	}
	if len(rs) == 0 || !isStart(rs[0]) {
		return nil, false
	}
	segs = append(segs, ident())
	for i < len(rs) {
		switch rs[i] {
		case '.':
			i++
			w := ident()
			if w == "" {
				return nil, false
			}
			segs = append(segs, "."+w)
		case '[':
			i++
			j := i
			if j < len(rs) && rs[j] == '-' {
				j++
			}
			k := j
			if k < len(rs) && isStart(rs[k]) && j == i { // [name]
				for k < len(rs) && isPart(rs[k]) {
					k++
				}
			} else {
				for k < len(rs) && unicode.IsDigit(rs[k]) {
					k++
				}
				if k == j {
					return nil, false
				}
			}
			if k >= len(rs) || rs[k] != ']' {
				return nil, false
			}
			segs = append(segs, "["+string(rs[i:k])+"]")
			i = k + 1
		case '(':
			if i+1 >= len(rs) || rs[i+1] != ')' {
				return nil, false
			}
			segs = append(segs, "()")
			i += 2
		default:
			return nil, false
		}
	}
	return segs, true
}

func splitDots(s string) []string {
	var parts []string
	cur := []rune{}
	for _, r := range s {
		if r == '.' {
			parts = append(parts, string(cur))
			cur = cur[:0]
		} else {
			cur = append(cur, r)
		}
	}
	return append(parts, string(cur))
}

func trimSpace(s string) string {
	b := []rune(s)
	i, j := 0, len(b)
	for i < j && isSpaceRune(b[i]) {
		i++
	}
	for j > i && isSpaceRune(b[j-1]) {
		j--
	}
	return string(b[i:j])
}

func isSpaceRune(r rune) bool {
	switch r {
	case ' ', '\t', '\n', '\r', '\v', '\f', 0xA0, 0xFEFF, 0x2028, 0x2029:
		return true
	}
	return r >= 0x2000 && r <= 0x200A || r == 0x1680 || r == 0x202F || r == 0x205F || r == 0x3000
}

func (l *Lexer) readFString(q rune) []FPart {
	l.adv()
	var parts []FPart
	var cur []rune
	flush := func() {
		if len(cur) > 0 {
			parts = append(parts, FPart{Str: string(cur)})
			cur = cur[:0]
		}
	}
	for l.pos < len(l.in) && l.cur() != q {
		switch l.cur() {
		case '{':
			flush()
			bl, bc := l.line, l.col
			l.adv()
			if l.cur() == '{' && l.pos < len(l.in) {
				cur = append(cur, '{')
				l.adv()
				continue
			}
			var vp []rune
			for l.pos < len(l.in) && l.cur() != '}' {
				vp = append(vp, l.cur())
				l.adv()
			}
			if l.cur() == '}' && l.pos < len(l.in) {
				l.adv()
			} else {
				throwAt(bl, bc, "SyntaxError", "f-string: missing '}' after '{%s'", firstLine(string(vp)))
			}
			path := trimSpace(string(vp))
			if path != "" {
				segs, ok := parseFPath(path)
				if !ok {
					throwAt(bl, bc, "SyntaxError", "f-string {%s}: only a name followed by .field, .0, [i], [name] or () is allowed (no operators or arguments); compute it first and use the variable", path)
				}
				parts = append(parts, FPart{IsVar: true, Path: segs})
			}
		case '}':
			l.adv()
			if l.cur() == '}' && l.pos < len(l.in) {
				cur = append(cur, '}')
				l.adv()
			} else {
				cur = append(cur, '}')
			}
		case '\\':
			l.adv()
			if l.pos < len(l.in) {
				cur = append(cur, []rune(escape(l.cur(), q))...)
				l.adv()
			}
		default:
			cur = append(cur, l.cur())
			l.adv()
		}
	}
	flush()
	if l.pos < len(l.in) && l.cur() == q {
		l.adv()
	}
	return parts
}

func (l *Lexer) next() Token {
	for l.pos < len(l.in) {
		for c := l.cur(); l.pos < len(l.in) && (c == ' ' || c == '\t' || c == '\r'); c = l.cur() {
			l.adv()
		}
		if l.pos >= len(l.in) {
			break
		}
		if l.cur() == '#' {
			for l.pos < len(l.in) && l.cur() != '\n' {
				l.adv()
			}
			continue
		}
		line, col := l.line, l.col
		c := l.cur()
		tok := func(t Tok, s string) Token { return Token{Type: t, Str: s, Line: line, Col: col} }
		if c == '\n' {
			l.adv()
			return tok(tNEWLINE, "\n")
		}
		if isDigit(c) {
			return Token{Type: tNUMBER, Num: l.readNumber(), Line: line, Col: col}
		}
		if c == 'r' && (l.peek(1) == '"' || l.peek(1) == '\'') {
			l.adv()
			return tok(tREGEX, l.readRaw(l.cur()))
		}
		if c == 'f' && (l.peek(1) == '"' || l.peek(1) == '\'') {
			l.adv()
			q := l.cur()
			return Token{Type: tFSTRING, Parts: l.readFString(q), Line: line, Col: col}
		}
		if c == '"' || c == '\'' {
			return tok(tSTRING, l.readString(c))
		}
		if isIdent0(c) {
			start := l.pos
			for l.pos < len(l.in) && isIdent(l.cur()) {
				l.adv()
			}
			id := string(l.in[start:l.pos])
			if t, ok := keywords[id]; ok {
				return tok(t, id)
			}
			return tok(tIDENT, id)
		}
		if c == '/' && l.peek(1) == '/' {
			if l.peek(2) == '=' {
				l.adv()
				l.adv()
				l.adv()
				return tok(tFLOORDIV_ASSIGN, "//=")
			}
			l.adv()
			l.adv()
			return tok(tFLOORDIV, "//")
		}
		if (c == '<' || c == '>') && l.peek(1) == c && l.peek(2) == '=' {
			l.adv()
			l.adv()
			l.adv()
			if c == '<' {
				return tok(tSHL_ASSIGN, "<<=")
			}
			return tok(tSHR_ASSIGN, ">>=")
		}
		if c == '?' && l.peek(1) == '?' {
			l.adv()
			l.adv()
			if l.cur() == '=' {
				l.adv()
				return tok(tCOALESCE_ASSIGN, "??=")
			}
			return tok(tCOALESCE, "??")
		}
		if c == '?' && l.peek(1) == '.' && !(l.peek(2) >= '0' && l.peek(2) <= '9') { // optional chaining (not `c ?.5 : x`)
			l.adv()
			l.adv()
			return tok(tQDOT, "?.")
		}
		if c == ';' { // statement separator: same as a newline
			l.adv()
			return tok(tNEWLINE, ";")
		}
		two := string([]rune{c, l.peek(1)})
		twoOps := map[string]Tok{"<<": tSHL, ">>": tSHR, "&=": tAMP_ASSIGN, "|=": tPIPE_ASSIGN, "^=": tCARET_ASSIGN, "==": tEQ, "!=": tNE, "<=": tLE, ">=": tGE, "**": tPOWER, "+=": tPLUS_ASSIGN,
			"-=": tMINUS_ASSIGN, "*=": tSTAR_ASSIGN, "/=": tSLASH_ASSIGN, "%=": tPERCENT_ASSIGN, "?:": tELVIS}
		if t, ok := twoOps[two]; ok {
			l.adv()
			l.adv()
			return tok(t, two)
		}
		l.adv()
		one := map[rune]Tok{'+': tPLUS, '-': tMINUS, '*': tSTAR, '/': tSLASH, '%': tPERCENT, '=': tASSIGN, '<': tLT,
			'>': tGT, '(': tLPAREN, ')': tRPAREN, '[': tLBRACKET, ']': tRBRACKET, '{': tLBRACE, '}': tRBRACE,
			'&': tAMP, '|': tPIPE, '^': tCARET, '~': tTILDE,
			',': tCOMMA, ':': tCOLON, '.': tDOT, '?': tQUESTION}
		if t, ok := one[c]; ok {
			return tok(t, string(c))
		}
		throwAt(line, col, "Error", "Unknown character '%c' at line %d, col %d", c, line, col)
	}
	return Token{Type: tEOF, Line: l.line, Col: l.col}
}

// Tokenize returns all tokens (newlines dropped) ending with EOF.
func (l *Lexer) Tokenize() []Token {
	var toks []Token
	var stack []Tok // open ( [ { so we know whether we are at statement level
	nl := false
	for {
		t := l.next()
		if t.Type == tEOF {
			return append(toks, t)
		}
		if t.Type == tNEWLINE {
			nl = true
			continue
		}
		// A newline before '(' '[' or binary '-' ends the statement at statement level (outside any
		// bracket, or directly inside a { } block) instead of continuing the previous expression.
		t.NL = nl && (len(stack) == 0 || stack[len(stack)-1] == tLBRACE)
		nl = false
		switch t.Type {
		case tLPAREN, tLBRACKET, tLBRACE:
			stack = append(stack, t.Type)
		case tRPAREN, tRBRACKET, tRBRACE:
			if len(stack) > 0 {
				stack = stack[:len(stack)-1]
			}
		}
		toks = append(toks, t)
	}
}
