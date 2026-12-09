package main

// ---- AST ----

type Node interface{}

type P struct{ Line, Col int }

type (
	Program struct{ Body []Node }
	Block   struct {
		P
		Body []Node
	}
	If struct {
		P
		Cond, Then, Else Node
	}
	For struct {
		P
		Var, ValVar string
		Iter, Body  Node
	}
	While struct {
		P
		Cond, Body Node
	}
	FuncDef struct {
		P
		Name   string
		Params []string
		Body   Node
	}
	FuncExpr struct {
		P
		Params []string
		Body   Node
	}
	Return struct {
		P
		Value Node
	}
	Break    struct{ P }
	Continue struct{ P }
	ExprStmt struct {
		P
		X Node
	}
	Assign struct {
		P
		Target string
		Value  Node
	}
	MultiAssign struct {
		P
		Targets []string
		Value   Node
	}
	IndexAssign struct {
		P
		Obj, Index, Value Node
	}
	MemberAssign struct {
		P
		Obj   Node
		Prop  string
		Value Node
	}
	Ternary struct {
		P
		Cond, Then, Else Node
	}
	Elvis struct {
		P
		L, R Node
	}
	Coalesce struct { // a ?? b
		P
		L, R Node
	}
	OptChain struct { // a?.b...: Tail is the rest of the chain applied to a ChainHole
		P
		Obj, Tail Node
	}
	ChainHole struct{ P } // placeholder for the already-evaluated value on the stack
	BinOp     struct {
		P
		Op   string
		L, R Node
	}
	UnOp struct {
		P
		Op string
		X  Node
	}
	Call struct {
		P
		Fn   Node
		Args []Node
	}
	Index struct {
		P
		Obj, Idx Node
	}
	Member struct {
		P
		Obj  Node
		Prop string
	}
	Ident struct {
		P
		Name string
	}
	Lit struct { // number, string, bool, null, undefined
		P
		V Value
	}
	FStr struct {
		P
		Parts []FPart
	}
	RegexLit struct {
		P
		Pattern string
	}
	ArrayLit struct {
		P
		Elems []Node
	}
	MapEntry struct {
		Key string
		Val Node
	}
	MapLit struct {
		P
		Entries []MapEntry
	}
)

// ---- Parser ----

type Parser struct {
	t   []Token
	pos int
}

func Parse(src string) (prog *Program, err error) {
	defer func() {
		if r := recover(); r != nil {
			if ge, ok := r.(*GridLangError); ok {
				err = ge
				return
			}
			panic(r)
		}
	}()
	p := &Parser{t: NewLexer(src).Tokenize()}
	return p.parse(), nil
}

func (p *Parser) cur() Token { return p.t[p.pos] }
func (p *Parser) adv() {
	if p.pos < len(p.t)-1 {
		p.pos++
	}
}
func (p *Parser) loc() P { t := p.cur(); return P{t.Line, t.Col} }
func (p *Parser) is(ts ...Tok) bool {
	c := p.t[p.pos].Type
	for _, t := range ts {
		if c == t {
			return true
		}
	}
	return false
}
func (p *Parser) expect(t Tok) Token {
	c := p.cur()
	if c.Type != t {
		throwAt(c.Line, c.Col, "SyntaxError", "Expected %s but got %s", t, c.Type)
	}
	p.adv()
	return c
}

func (p *Parser) parse() *Program {
	prog := &Program{}
	for !p.is(tEOF) {
		prog.Body = append(prog.Body, p.statement())
	}
	return prog
}

func (p *Parser) statement() Node {
	switch p.cur().Type {
	case tIF:
		p.adv()
		return p.ifChain()
	case tFOR:
		return p.forStmt()
	case tWHILE:
		l := p.loc()
		p.adv()
		cond := p.expression()
		return &While{l, cond, p.statement()}
	case tFUNC:
		return p.funcStmt()
	case tRETURN:
		l := p.loc()
		p.adv()
		var v Node
		if !p.is(tRBRACE, tEOF) {
			v = p.expression()
		}
		return &Return{l, v}
	case tBREAK:
		l := p.loc()
		p.adv()
		return &Break{l}
	case tCONTINUE:
		l := p.loc()
		p.adv()
		return &Continue{l}
	case tLBRACE:
		return p.block()
	}
	l := p.loc()
	return &ExprStmt{l, p.expression()}
}

func (p *Parser) block() Node {
	p.expect(tLBRACE)
	b := &Block{}
	for !p.is(tRBRACE, tEOF) {
		b.Body = append(b.Body, p.statement())
	}
	p.expect(tRBRACE)
	b.P = p.loc()
	return b
}

func (p *Parser) ifChain() Node {
	l := p.loc()
	cond := p.expression()
	then := p.statement()
	var els Node
	if p.is(tELSIF, tELIF) {
		p.adv()
		els = p.ifChain()
	} else if p.is(tELSE) {
		p.adv()
		els = p.statement()
	}
	return &If{l, cond, then, els}
}

func (p *Parser) forStmt() Node {
	l := p.loc()
	p.expect(tFOR)
	v := p.expect(tIDENT).Str
	val := ""
	if p.is(tCOMMA) {
		p.adv()
		val = p.expect(tIDENT).Str
	}
	p.expect(tIN)
	iter := p.expression()
	return &For{l, v, val, iter, p.statement()}
}

func (p *Parser) params() []string {
	p.expect(tLPAREN)
	var ps []string
	for !p.is(tRPAREN) {
		ps = append(ps, p.expect(tIDENT).Str)
		if p.is(tCOMMA) {
			p.adv()
		}
	}
	p.expect(tRPAREN)
	return ps
}

func (p *Parser) funcStmt() Node {
	l := p.loc()
	p.expect(tFUNC)
	name := p.expect(tIDENT).Str
	ps := p.params()
	return &FuncDef{l, name, ps, p.statement()}
}

func (p *Parser) funcExpr() Node {
	l := p.loc()
	p.expect(tFUNC)
	ps := p.params()
	return &FuncExpr{l, ps, p.statement()}
}

func (p *Parser) expression() Node { return p.assignment() }

// rhsList parses the right side of a multi-assignment: `x` or `x, y, z` (the latter is an array literal).
func (p *Parser) rhsList() Node {
	l := p.loc()
	v := p.assignment()
	if !p.is(tCOMMA) {
		return v
	}
	a := &ArrayLit{P: l, Elems: []Node{v}}
	for p.is(tCOMMA) {
		p.adv()
		a.Elems = append(a.Elems, p.assignment())
	}
	return a
}

func (p *Parser) assignment() Node {
	expr := p.ternary()

	if id, ok := expr.(*Ident); ok && p.is(tCOMMA) {
		save := p.pos
		multi := false
		for p.is(tCOMMA) {
			p.adv()
			if !p.is(tIDENT) {
				break
			}
			p.adv()
		}
		if p.is(tASSIGN) {
			multi = true
		}
		p.pos = save
		if multi {
			targets := []string{id.Name}
			l := p.loc()
			for p.is(tCOMMA) {
				p.adv()
				if !p.is(tIDENT) {
					throwAt(l.Line, l.Col, "SyntaxError", "Expected identifier in multiple assignment")
				}
				targets = append(targets, p.cur().Str)
				p.adv()
			}
			p.adv() // =
			return &MultiAssign{l, targets, p.rhsList()}
		}
	}

	// [a, b] = value
	if al, ok := expr.(*ArrayLit); ok && p.is(tASSIGN) && len(al.Elems) > 0 {
		var targets []string
		for _, e := range al.Elems {
			id, ok := e.(*Ident)
			if !ok {
				targets = nil
				break
			}
			targets = append(targets, id.Name)
		}
		if targets != nil {
			l := p.loc()
			p.adv()
			return &MultiAssign{l, targets, p.rhsList()}
		}
	}

	if p.is(tCOALESCE_ASSIGN) {
		l := p.loc()
		p.adv()
		return p.makeAssign(expr, &Coalesce{l, expr, p.assignment()}, l)
	}
	compound := map[Tok]string{tPLUS_ASSIGN: "+", tMINUS_ASSIGN: "-", tSTAR_ASSIGN: "*", tSLASH_ASSIGN: "/", tPERCENT_ASSIGN: "%", tFLOORDIV_ASSIGN: "//", tAMP_ASSIGN: "&", tPIPE_ASSIGN: "|", tCARET_ASSIGN: "^", tSHL_ASSIGN: "<<", tSHR_ASSIGN: ">>"}
	if op, ok := compound[p.cur().Type]; ok {
		l := p.loc()
		p.adv()
		rv := p.assignment()
		return p.makeAssign(expr, &BinOp{l, op, expr, rv}, l)
	}
	if p.is(tASSIGN) {
		l := p.loc()
		p.adv()
		return p.makeAssign(expr, p.assignment(), l)
	}
	return expr
}

func (p *Parser) makeAssign(target, value Node, l P) Node {
	switch t := target.(type) {
	case *Ident:
		return &Assign{l, t.Name, value}
	case *Index:
		return &IndexAssign{l, t.Obj, t.Idx, value}
	case *Member:
		return &MemberAssign{l, t.Obj, t.Prop, value}
	}
	throwAt(l.Line, l.Col, "SyntaxError", "Invalid assignment target")
	return nil
}

func (p *Parser) ternary() Node {
	e := p.elvis()
	if p.is(tQUESTION) {
		l := p.loc()
		p.adv()
		c := p.expression()
		p.expect(tCOLON)
		return &Ternary{l, e, c, p.ternary()}
	}
	return e
}

func (p *Parser) elvis() Node {
	left := p.logicalOr()
	for p.is(tELVIS, tCOALESCE) {
		l := p.loc()
		isC := p.is(tCOALESCE)
		p.adv()
		if isC {
			left = &Coalesce{l, left, p.logicalOr()}
		} else {
			left = &Elvis{l, left, p.logicalOr()}
		}
	}
	return left
}

func (p *Parser) binLevel(next func() Node, ops ...Tok) Node {
	left := next()
	for p.is(ops...) && !(p.t[p.pos].Type == tMINUS && p.t[p.pos].NL) { // '-' at line start begins a new statement
		l := p.loc()
		t := p.cur()
		op := t.Str
		p.adv()
		left = &BinOp{l, op, left, next()}
	}
	return left
}

func (p *Parser) logicalOr() Node  { return p.binLevel(p.logicalAnd, tOR) }
func (p *Parser) logicalAnd() Node { return p.binLevel(p.comparison, tAND) }
func (p *Parser) comparison() Node {
	left := p.bitOr()
	for {
		l := p.loc()
		switch {
		case p.is(tEQ, tNE, tLT, tLE, tGT, tGE, tIN):
			op := p.cur().Str
			p.adv()
			left = &BinOp{l, op, left, p.bitOr()}
		case p.is(tNOT) && p.t[p.pos+1].Type == tIN: // `a not in b`
			p.adv()
			p.adv()
			left = &UnOp{l, "not", &BinOp{l, "in", left, p.bitOr()}}
		default:
			return left
		}
	}
}
func (p *Parser) bitOr() Node    { return p.binLevel(p.bitXor, tPIPE) }
func (p *Parser) bitXor() Node   { return p.binLevel(p.bitAnd, tCARET) }
func (p *Parser) bitAnd() Node   { return p.binLevel(p.shift, tAMP) }
func (p *Parser) shift() Node    { return p.binLevel(p.additive, tSHL, tSHR) }
func (p *Parser) additive() Node { return p.binLevel(p.multiplicative, tPLUS, tMINUS) }
func (p *Parser) multiplicative() Node {
	return p.binLevel(p.power, tSTAR, tSLASH, tFLOORDIV, tPERCENT)
}

func (p *Parser) power() Node {
	left := p.unary()
	if p.is(tPOWER) {
		l := p.loc()
		p.adv()
		return &BinOp{l, "**", left, p.power()}
	}
	return left
}

func (p *Parser) unary() Node {
	if p.is(tMINUS, tNOT, tTILDE) {
		l := p.loc()
		op := p.cur().Str
		p.adv()
		return &UnOp{l, op, p.unary()}
	}
	return p.postfix()
}

func (p *Parser) postfix() Node {
	e := p.primary()
	var bases []Node // pending `?.` chain bases (innermost last)
	for {
		if p.is(tQDOT) {
			l := p.loc()
			p.adv()
			bases = append(bases, e)
			hole := &ChainHole{l}
			switch {
			case p.is(tIDENT):
				e = &Member{l, hole, p.cur().Str}
				p.adv()
			case p.is(tLPAREN), p.is(tLBRACKET):
				e = hole // the `(`/`[` is handled by the loop below
			default:
				throwAt(l.Line, l.Col, "SyntaxError", "Expected property name, '(' or '[' after '?.'")
			}
			continue
		}
		switch {
		case p.is(tLPAREN) && (!p.t[p.pos].NL || len(bases) > 0 && p.t[p.pos-1].Type == tQDOT):
			l := p.loc()
			p.adv()
			var args []Node
			for !p.is(tRPAREN) {
				args = append(args, p.expression())
				if p.is(tCOMMA) {
					p.adv()
				}
			}
			p.expect(tRPAREN)
			e = &Call{l, e, args}
		case p.is(tLBRACKET) && (!p.t[p.pos].NL || len(bases) > 0 && p.t[p.pos-1].Type == tQDOT):
			l := p.loc()
			p.adv()
			var idx Node
			if !p.is(tCOLON) {
				idx = p.expression()
			}
			if p.is(tCOLON) { // slice sugar: a[x:y] -> a.slice(x, y)
				p.adv()
				args := []Node{&Lit{l, 0.0}}
				if idx != nil {
					args[0] = idx
				}
				if !p.is(tRBRACKET) {
					args = append(args, p.expression())
				}
				p.expect(tRBRACKET)
				e = &Call{l, &Member{l, e, "slice"}, args}
				continue
			}
			p.expect(tRBRACKET)
			e = &Index{l, e, idx}
		case p.is(tDOT):
			l := p.loc()
			p.adv()
			if !p.is(tIDENT) {
				throwAt(l.Line, l.Col, "SyntaxError", "Expected property name after '.'")
			}
			prop := p.cur().Str
			p.adv()
			e = &Member{l, e, prop}
		default:
			for i := len(bases) - 1; i >= 0; i-- {
				e = &OptChain{P{}, bases[i], e}
			}
			return e
		}
	}
}

func (p *Parser) primary() Node {
	t := p.cur()
	l := P{t.Line, t.Col}
	switch t.Type {
	case tNUMBER:
		p.adv()
		return &Lit{l, t.Num}
	case tSTRING:
		p.adv()
		return &Lit{l, t.Str}
	case tFSTRING:
		p.adv()
		return &FStr{l, t.Parts}
	case tREGEX:
		p.adv()
		return &RegexLit{l, t.Str}
	case tTRUE:
		p.adv()
		return &Lit{l, true}
	case tFALSE:
		p.adv()
		return &Lit{l, false}
	case tNULL:
		p.adv()
		return &Lit{l, nil}
	case tUNDEFINED:
		p.adv()
		return &Lit{l, Undef}
	case tIDENT:
		p.adv()
		return &Ident{l, t.Str}
	case tLBRACKET:
		p.adv()
		a := &ArrayLit{P: l}
		for !p.is(tRBRACKET) {
			a.Elems = append(a.Elems, p.expression())
			if p.is(tCOMMA) {
				p.adv()
			}
		}
		p.expect(tRBRACKET)
		return a
	case tLBRACE:
		p.adv()
		m := &MapLit{P: l}
		for !p.is(tRBRACE) {
			kt := p.cur()
			if kt.Type != tSTRING && kt.Type != tIDENT {
				throwAt(kt.Line, kt.Col, "SyntaxError", "Expected string or identifier for map key")
			}
			p.adv()
			p.expect(tCOLON)
			m.Entries = append(m.Entries, MapEntry{kt.Str, p.expression()})
			if p.is(tCOMMA) {
				p.adv()
			}
		}
		p.expect(tRBRACE)
		return m
	case tLPAREN:
		p.adv()
		e := p.expression()
		p.expect(tRPAREN)
		return e
	case tFUNC:
		return p.funcExpr()
	}
	throwAt(l.Line, l.Col, "SyntaxError", "Unexpected token %s", t.Type)
	return nil
}
