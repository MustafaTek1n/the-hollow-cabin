"""Hollow Fell: IM Fell English (Igino Marini, SIL OFL 1.1) plus the Turkish letters it lacks.
The OFL reserves the original name, so the result is renamed and stays under the OFL.
Run from the project root: pip install fonttools brotli && python3 tools/fonts/make-fonts.py"""
from fontTools.ttLib import TTFont
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.recordingPen import DecomposingRecordingPen
from fontTools.pens.transformPen import TransformPen
from math import tan, radians

SRC = 'node_modules/@fontsource/im-fell-english{0}/files/im-fell-english{0}-latin-400-{1}.woff2'
for sc, style, out in (('', 'normal', 'HollowFell-Regular'), ('', 'italic', 'HollowFell-Italic'), ('-sc', 'normal', 'HollowFellSC-Regular')):
    f = TTFont(SRC.format(sc, style)); gs, cmap = f.getGlyphSet(), f.getBestCmap(); slant = tan(radians(-f['post'].italicAngle))
    def box(n):
        p = BoundsPen(gs); gs[n].draw(p); return p.bounds
    def put(name, width, code, parts, draw=None):
        pen = TTGlyphPen(None)
        for n, dx, dy in parts:
            rec = DecomposingRecordingPen(gs); gs[n].draw(rec); rec.replay(TransformPen(pen, (1, 0, 0, 1, dx, dy)))
        if draw: draw(pen)
        gl = pen.glyph(); gl.recalcBounds(f['glyf']); f['glyf'][name] = gl; f['hmtx'][name] = (width, gl.xMin)
        for t in f['cmap'].tables:
            if t.isUnicode(): t.cmap[code] = name
    def breve(cx, y, w, h):
        """A shallow bowl, heavier in the middle, like the pen would leave it."""
        def d(pen):
            s = lambda x, yy: (round(x + (yy - y) * slant), round(yy))
            pen.moveTo(s(cx - w, y + h)); pen.qCurveTo(s(cx - w * .8, y), s(cx, y)); pen.qCurveTo(s(cx + w * .8, y), s(cx + w, y + h))
            pen.lineTo(s(cx + w * .8, y + h)); pen.qCurveTo(s(cx + w * .55, y + h * .42), s(cx, y + h * .42)); pen.qCurveTo(s(cx - w * .55, y + h * .42), s(cx - w * .8, y + h)); pen.closePath()
        return d
    dot, ced = cmap[0x2E], cmap[0xB8]; db, cb = box(dot), box(ced); cx = lambda b: (b[0] + b[2]) / 2
    top = lambda n: box(n)[3]
    def dotted(base, code, name, gap):
        b = box(base); y = b[3] + gap; put(name, f['hmtx'][base][0], code, [(base, 0, 0), (dot, round(cx(b) - cx(db) + (y - b[1]) * slant * .5), round(y - db[1]))])
    def breved(base, code, name, gap):
        b = box(base); w = (b[2] - b[0]) * .3; y = b[3] + gap; put(name, f['hmtx'][base][0], code, [(base, 0, 0)], breve(cx(b) + (y - b[1]) * slant * .4, y, w, w * .85))
    def cedilla(base, code, name):
        b = box(base); put(name, f['hmtx'][base][0], code, [(base, 0, 0), (ced, round(cx(b) - cx(cb) - (b[3] - b[1]) * slant * .4), 0)])
    G, g, I, i, S, s = (cmap[ord(c)] for c in 'GgIiSs')
    breved(G, 0x11E, 'Gbreve', 90); breved(g, 0x11F, 'gbreve', 80); dotted(I, 0x130, 'Idotaccent', 90); cedilla(S, 0x15E, 'Scedilla'); cedilla(s, 0x15F, 'scedilla')
    if sc: # small capitals: i needs its dot back, because in Turkish ı is a different letter
        b = box(i); put('dotlessi.tr', f['hmtx'][i][0], 0x131, [(i, 0, 0)]) if top(i) < top(I) else None
        dotted(i, 0x69, 'i.tr', 70)
    for t in ('GSUB',):
        if t in f: del f[t] # ligatures such as "fi" swallow the dot that Turkish needs
    f.setGlyphOrder(list(dict.fromkeys([*f.getGlyphOrder(), *f['glyf'].keys()])))
    family = 'Hollow Fell SC' if sc else 'Hollow Fell'
    for n in f['name'].names:
        if n.nameID in (1, 16): n.string = family
        elif n.nameID == 3: n.string = out + ';2026'
        elif n.nameID in (4,): n.string = family + (' Italic' if style == 'italic' else '')
        elif n.nameID == 6: n.string = out
    f['maxp'].numGlyphs = len(f.getGlyphOrder()); f.flavor = 'woff2'; f.save(f'client/src/fonts/{out}.woff2'); print(out, len(f.getGlyphOrder()))
