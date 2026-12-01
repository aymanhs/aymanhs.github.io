package main

import (
	"regexp"
	"strings"
)

type Regex struct {
	Pattern string
	re      *regexp.Regexp
}

func (in *Interp) newRegex(pattern string) *Regex {
	re, err := regexp.Compile(pattern)
	if err != nil {
		throwAt(in.lastLine, in.lastCol, "RuntimeError", "Invalid regex pattern: %s", pattern)
	}
	return &Regex{Pattern: pattern, re: re}
}

func (r *Regex) String() string { return `r"` + r.Pattern + `"` }

// expandJS expands a JS-style replacement ($1, $&, $$, $<name>).
func (r *Regex) expandJS(repl string, s string, m []int) string {
	var sb strings.Builder
	for i := 0; i < len(repl); i++ {
		c := repl[i]
		if c != '$' || i+1 >= len(repl) {
			sb.WriteByte(c)
			continue
		}
		n := repl[i+1]
		switch {
		case n == '$':
			sb.WriteByte('$')
			i++
		case n == '&':
			sb.WriteString(s[m[0]:m[1]])
			i++
		case n >= '0' && n <= '9':
			j := i + 2
			if j < len(repl) && repl[j] >= '0' && repl[j] <= '9' && int(n-'0')*10+int(repl[j]-'0') < len(m)/2 {
				idx := int(n-'0')*10 + int(repl[j]-'0')
				if m[2*idx] >= 0 {
					sb.WriteString(s[m[2*idx]:m[2*idx+1]])
				}
				i = j
			} else if idx := int(n - '0'); idx > 0 && idx < len(m)/2 {
				if m[2*idx] >= 0 {
					sb.WriteString(s[m[2*idx]:m[2*idx+1]])
				}
				i++
			} else {
				sb.WriteByte('$')
			}
		case n == '<':
			end := strings.IndexByte(repl[i:], '>')
			if end > 0 {
				name := repl[i+2 : i+end]
				if idx := r.re.SubexpIndex(name); idx >= 0 && m[2*idx] >= 0 {
					sb.WriteString(s[m[2*idx]:m[2*idx+1]])
				}
				i += end
			} else {
				sb.WriteByte('$')
			}
		default:
			sb.WriteByte('$')
		}
	}
	return sb.String()
}

func (r *Regex) replaceAll(s, repl string) string {
	var sb strings.Builder
	last := 0
	for _, m := range r.re.FindAllStringSubmatchIndex(s, -1) {
		sb.WriteString(s[last:m[0]])
		sb.WriteString(r.expandJS(repl, s, m))
		last = m[1]
	}
	sb.WriteString(s[last:])
	return sb.String()
}

func (r *Regex) member(name string) Value {
	str := func(a []Value) string { return jsString(arg(a, 0)) }
	m := func(fn func(a []Value) Value) Value {
		return method(name, func(in *Interp, a []Value) Value { return fn(a) })
	}
	switch name {
	case "test":
		return m(func(a []Value) Value { return r.re.MatchString(str(a)) })
	case "match":
		return m(func(a []Value) Value {
			s := str(a)
			loc := r.re.FindStringIndex(s)
			if loc == nil {
				return nil
			}
			return s[loc[0]:loc[1]]
		})
	case "groups":
		return m(func(a []Value) Value {
			s := str(a)
			sm := r.re.FindStringSubmatch(s)
			if sm == nil {
				return nil
			}
			named := false
			for _, n := range r.re.SubexpNames() {
				if n != "" {
					named = true
				}
			}
			if named {
				res := NewMap()
				for i, n := range r.re.SubexpNames() {
					if n != "" {
						res.Set(n, nilIfUnmatched(s, r.re, i, sm))
					}
				}
				return res
			}
			out := make([]Value, 0, len(sm)-1)
			for i := 1; i < len(sm); i++ {
				out = append(out, nilIfUnmatched(s, r.re, i, sm))
			}
			return newArr(out)
		})
	case "find_all":
		return m(func(a []Value) Value {
			ms := r.re.FindAllString(str(a), -1)
			out := make([]Value, len(ms))
			for i, x := range ms {
				out[i] = x
			}
			return newArr(out)
		})
	case "replace":
		return m(func(a []Value) Value { return r.replaceAll(str(a), jsString(arg(a, 1))) })
	case "split":
		return m(func(a []Value) Value {
			parts := r.re.Split(str(a), -1)
			out := make([]Value, len(parts))
			for i, p := range parts {
				out[i] = p
			}
			return newArr(out)
		})
	case "toString":
		return m(func(a []Value) Value { return r.String() })
	}
	return nil
}

func nilIfUnmatched(s string, re *regexp.Regexp, i int, sm []string) Value {
	// Go can't distinguish empty vs unmatched via FindStringSubmatch; use index form.
	idx := re.FindStringSubmatchIndex(s)
	if idx != nil && idx[2*i] < 0 {
		return Undef
	}
	return sm[i]
}
