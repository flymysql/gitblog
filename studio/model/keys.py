"""Decals for the six physical rows in desk.py. Atlas layout is in src/keycaps.js."""

material('keyAtlas', '#ffffff', rough=.55)


def key_legend(row, col, x, y, z, w, d, cap):
    # A square print area on 1u caps, a wider one on modifiers. Stop before
    # the bevel so even the edges of the transparent quad sit on the flat top.
    side = d - .0048
    half_w = min(w - .0048, side * (1.45 if w > .024 else 1)) / 2
    half_d = side / 2
    # Front left -> front right -> rear right gives a +Y normal. In Blender
    # the top of the canvas is V=1. The GLB exporter inverts V for glTF.
    vertices = [(x-half_w, y, z+half_d), (x+half_w, y, z+half_d),
                (x+half_w, y, z-half_d), (x-half_w, y, z-half_d)]
    left, right = col / 16, (col + 1) / 16
    top, bottom = 1 - row / 6, 1 - (row + 1) / 6
    uv = [(left, bottom), (right, bottom), (right, top), (left, top)]
    push('keyAtlas', vertices, [(0, 1, 2, 3)], False, False, [uv])
