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
	BinOp struct {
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
			return &MultiAssign{l, targets, p.assignment()}
		}
	}

	compound := map[Tok]string{tPLUS_ASSIGN: "+", tMINUS_ASSIGN: "-", tSTAR_ASSIGN: "*", tSLASH_ASSIGN: "/", tPERCENT_ASSIGN: "%", tFLOORDIV_ASSIGN: "//"}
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
	for p.is(tELVIS) {
		l := p.loc()
		p.adv()
		left = &Elvis{l, left, p.logicalOr()}
	}
	return left
}

func (p *Parser) binLevel(next func() Node, ops ...Tok) Node {
	left := next()
	for p.is(ops...) {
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
	left := p.additive()
	for {
		l := p.loc()
		switch {
		case p.is(tEQ, tNE, tLT, tLE, tGT, tGE, tIN):
			op := p.cur().Str
			p.adv()
			left = &BinOp{l, op, left, p.additive()}
		case p.is(tNOT) && p.t[p.pos+1].Type == tIN: // `a not in b`
			p.adv()
			p.adv()
			left = &UnOp{l, "not", &BinOp{l, "in", left, p.additive()}}
		default:
			return left
		}
	}
}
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
	if p.is(tMINUS, tNOT) {
		l := p.loc()
		op := p.cur().Str
		p.adv()
		return &UnOp{l, op, p.unary()}
	}
	return p.postfix()
}

func (p *Parser) postfix() Node {
	e := p.primary()
	for {
		switch {
		case p.is(tLPAREN):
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
		case p.is(tLBRACKET):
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
