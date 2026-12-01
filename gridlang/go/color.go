package main

import (
	"image/color"
	"math"
	"strconv"
	"strings"
)

// DefaultColor is used when a color string cannot be parsed (canvas default).
var DefaultColor = color.RGBA{0, 0, 0, 255}

var namedColors = map[string]uint32{
	"black": 0x000000, "white": 0xffffff, "red": 0xff0000, "green": 0x008000,
	"blue": 0x0000ff, "yellow": 0xffff00, "cyan": 0x00ffff, "aqua": 0x00ffff,
	"magenta": 0xff00ff, "fuchsia": 0xff00ff, "lime": 0x00ff00, "navy": 0x000080,
	"teal": 0x008080, "olive": 0x808000, "maroon": 0x800000, "purple": 0x800080,
	"silver": 0xc0c0c0, "gray": 0x808080, "grey": 0x808080, "orange": 0xffa500,
	"pink": 0xffc0cb, "brown": 0xa52a2a, "gold": 0xffd700, "indigo": 0x4b0082,
	"violet": 0xee82ee, "crimson": 0xdc143c, "salmon": 0xfa8072, "coral": 0xff7f50,
	"khaki": 0xf0e68c, "tomato": 0xff6347, "skyblue": 0x87ceeb, "lightgray": 0xd3d3d3,
	"lightgrey": 0xd3d3d3, "darkgray": 0xa9a9a9, "darkgrey": 0xa9a9a9,
	"dimgray": 0x696969, "dimgrey": 0x696969, "lightblue": 0xadd8e6,
	"lightgreen": 0x90ee90, "darkgreen": 0x006400, "darkblue": 0x00008b,
	"darkred": 0x8b0000, "darkorange": 0xff8c00, "orangered": 0xff4500,
	"hotpink": 0xff69b4, "deeppink": 0xff1493, "turquoise": 0x40e0d0,
	"tan": 0xd2b48c, "beige": 0xf5f5dc, "ivory": 0xfffff0, "lavender": 0xe6e6fa,
	"plum": 0xdda0dd, "orchid": 0xda70d6, "chocolate": 0xd2691e, "sienna": 0xa0522d,
	"firebrick": 0xb22222, "forestgreen": 0x228b22, "seagreen": 0x2e8b57,
	"limegreen": 0x32cd32, "royalblue": 0x4169e1, "steelblue": 0x4682b4,
	"slategray": 0x708090, "slategrey": 0x708090, "midnightblue": 0x191970,
	"dodgerblue": 0x1e90ff, "deepskyblue": 0x00bfff, "cornflowerblue": 0x6495ed,
	"aquamarine": 0x7fffd4, "chartreuse": 0x7fff00, "springgreen": 0x00ff7f,
	"yellowgreen": 0x9acd32, "goldenrod": 0xdaa520, "peru": 0xcd853f,
	"wheat": 0xf5deb3, "linen": 0xfaf0e6, "snow": 0xfffafa, "mintcream": 0xf5fffa,
	"azure": 0xf0ffff, "whitesmoke": 0xf5f5f5, "gainsboro": 0xdcdcdc,
	"lightyellow": 0xffffe0, "lightpink": 0xffb6c1, "lightcoral": 0xf08080,
	"darkviolet": 0x9400d3, "darkcyan": 0x008b8b, "darkmagenta": 0x8b008b,
	"darkkhaki": 0xbdb76b, "rosybrown": 0xbc8f8f, "saddlebrown": 0x8b4513,
	"mediumpurple": 0x9370db, "slateblue": 0x6a5acd, "blueviolet": 0x8a2be2,
	"thistle": 0xd8bfd8, "moccasin": 0xffe4b5, "bisque": 0xffe4c4, "transparent": 0x000000,
}

func rgba8(r, g, b, a float64) color.RGBA {
	c := func(v float64) uint8 {
		if v < 0 {
			v = 0
		}
		if v > 255 {
			v = 255
		}
		return uint8(math.Round(v))
	}
	return color.RGBA{c(r), c(g), c(b), c(a)}
}

// ParseColor parses CSS-style color strings.
func ParseColor(s string) (color.RGBA, bool) {
	s = strings.ToLower(strings.TrimSpace(s))
	if s == "" {
		return DefaultColor, false
	}
	if s == "transparent" {
		return color.RGBA{}, true
	}
	if s[0] == '#' {
		h := s[1:]
		switch len(h) {
		case 3, 4:
			var e []byte
			for i := 0; i < len(h); i++ {
				e = append(e, h[i], h[i])
			}
			h = string(e)
		case 6, 8:
		default:
			return DefaultColor, false
		}
		v, err := strconv.ParseUint(h, 16, 32)
		if err != nil {
			return DefaultColor, false
		}
		if len(h) == 6 {
			return color.RGBA{uint8(v >> 16), uint8(v >> 8), uint8(v), 255}, true
		}
		return color.RGBA{uint8(v >> 24), uint8(v >> 16), uint8(v >> 8), uint8(v)}, true
	}
	if i := strings.IndexByte(s, '('); i > 0 && strings.HasSuffix(s, ")") {
		fn := strings.TrimSpace(s[:i])
		parts := strings.FieldsFunc(s[i+1:len(s)-1], func(r rune) bool { return r == ',' || r == ' ' || r == '/' })
		nums := make([]float64, 0, 4)
		for k, p := range parts {
			pct := strings.HasSuffix(p, "%")
			p = strings.TrimSuffix(strings.TrimSuffix(p, "%"), "deg")
			f, err := strconv.ParseFloat(p, 64)
			if err != nil {
				return DefaultColor, false
			}
			if pct && (fn == "rgb" || fn == "rgba") && k < 3 {
				f = f * 255 / 100
			}
			nums = append(nums, f)
		}
		switch fn {
		case "rgb", "rgba":
			if len(nums) < 3 {
				return DefaultColor, false
			}
			a := 1.0
			if len(nums) > 3 {
				a = nums[3]
			}
			return rgba8(nums[0], nums[1], nums[2], a*255), true
		case "hsl", "hsla":
			if len(nums) < 3 {
				return DefaultColor, false
			}
			a := 1.0
			if len(nums) > 3 {
				a = nums[3]
			}
			r, g, b := hslToRGB(nums[0], nums[1]/100, nums[2]/100)
			return rgba8(r*255, g*255, b*255, a*255), true
		}
		return DefaultColor, false
	}
	if v, ok := namedColors[s]; ok {
		return color.RGBA{uint8(v >> 16), uint8(v >> 8), uint8(v), 255}, true
	}
	return DefaultColor, false
}

func hslToRGB(h, s, l float64) (r, g, b float64) {
	h = math.Mod(h, 360)
	if h < 0 {
		h += 360
	}
	h /= 360
	s = math.Max(0, math.Min(1, s))
	l = math.Max(0, math.Min(1, l))
	if s == 0 {
		return l, l, l
	}
	q := l + s - l*s
	if l < 0.5 {
		q = l * (1 + s)
	}
	p := 2*l - q
	f := func(t float64) float64 {
		if t < 0 {
			t++
		}
		if t > 1 {
			t--
		}
		switch {
		case t < 1.0/6:
			return p + (q-p)*6*t
		case t < 0.5:
			return q
		case t < 2.0/3:
			return p + (q-p)*(2.0/3-t)*6
		}
		return p
	}
	return f(h + 1.0/3), f(h), f(h - 1.0/3)
}
