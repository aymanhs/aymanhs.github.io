package main

import (
	"fmt"
	"math/big"
	"strconv"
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
	tNEWLINE
	tEOF
)

var tokNames = [...]string{"NUMBER", "STRING", "REGEX", "FSTRING", "IDENT", "PLUS", "MINUS", "STAR", "SLASH", "PERCENT", "POWER", "ASSIGN", "PLUS_ASSIGN", "MINUS_ASSIGN", "STAR_ASSIGN", "SLASH_ASSIGN", "PERCENT_ASSIGN", "FLOORDIV", "FLOORDIV_ASSIGN", "EQ", "NE", "LT", "LE", "GT", "GE", "AND", "OR", "NOT", "LPAREN", "RPAREN", "LBRACKET", "RBRACKET", "LBRACE", "RBRACE", "COMMA", "COLON", "DOT", "IF", "ELSIF", "ELIF", "ELSE", "FOR", "WHILE", "FUNC", "RETURN", "BREAK", "CONTINUE", "IN", "TRUE", "FALSE", "NULL", "UNDEFINED", "QUESTION", "ELVIS", "NEWLINE", "EOF"}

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
			}
			path := trimSpace(string(vp))
			if path != "" {
				parts = append(parts, FPart{IsVar: true, Path: splitDots(path)})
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
		two := string([]rune{c, l.peek(1)})
		twoOps := map[string]Tok{"==": tEQ, "!=": tNE, "<=": tLE, ">=": tGE, "**": tPOWER, "+=": tPLUS_ASSIGN,
			"-=": tMINUS_ASSIGN, "*=": tSTAR_ASSIGN, "/=": tSLASH_ASSIGN, "%=": tPERCENT_ASSIGN, "?:": tELVIS}
		if t, ok := twoOps[two]; ok {
			l.adv()
			l.adv()
			return tok(t, two)
		}
		l.adv()
		one := map[rune]Tok{'+': tPLUS, '-': tMINUS, '*': tSTAR, '/': tSLASH, '%': tPERCENT, '=': tASSIGN, '<': tLT,
			'>': tGT, '(': tLPAREN, ')': tRPAREN, '[': tLBRACKET, ']': tRBRACKET, '{': tLBRACE, '}': tRBRACE,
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
	for {
		t := l.next()
		if t.Type == tEOF {
			return append(toks, t)
		}
		if t.Type != tNEWLINE {
			toks = append(toks, t)
		}
	}
}
