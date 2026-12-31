"""Two-monitor workstation. The helpers take Y-up world coordinates in metres."""
load('keys.py')


def build_desk():
    from math import cos, pi, sin, sqrt

    spot('desk')
    material('desk_lacquer', '#df5725', rough=.24, metal=.22)
    material('desk_chassis', '#404650', rough=.36, metal=.55)
    material('desk_felt', '#213f42', rough=.88)
    material('desk_keys', '#ede7d6', rough=.45)
    material('desk_modifiers', '#869796', rough=.46)
    material('desk_mug', '#d8e3da', rough=.24)
    material('desk_coffee', '#31170e', rough=.18)
    lacquer, chassis = 'desk_lacquer', 'desk_chassis'

    # Solid oak with a recessed lower edge. The front edge is at z = -.725.
    box(1, .751, -1.25, 3.15, .058, 1.05, 'oak', .009)
    box(1, .716, -1.25, 3.11, .013, 1.016, 'walnut', .004)
    box(.887, .67, -1.535, 2.55, .08, .07, 'steel', .004)
    box(.83, .695, -1.141, 2.43, .029, .061, chassis, .003)

    # T-shaped telescoping support and two adjustable foot pads.
    xl = -.347
    for z in (-1.611, -.889):
        cyl(xl, .012, z, .037, .024, 'black', 20)
        cyl(xl, .027, z, .027, .01, 'steel', 20)
    box(xl, .05, -1.25, .12, .043, .86, chassis, .012)
    box(xl, .265, -1.25, .13, .414, .143, chassis, .007)
    box(xl, .474, -1.25, .133, .016, .146, 'black', .003)
    box(xl, .576, -1.25, .109, .226, .122, 'aluminum', .004)
    box(xl, .688, -1.25, .19, .044, .8, chassis, .005)
    for x in (xl-.036, xl+.036):
        for z in (-1.584, -.916):
            cyl(x, .072, z, .0075, .004, 'steel', 8)

    # Low-sheen file pedestal. Thin dark reveals separate the oak drawer fronts.
    xp = 2.116
    box(xp, .036, -1.25, .538, .072, .688, 'graphite', .006)
    box(xp, .374, -1.255, .659, .62, .808, chassis, .011)
    box(xp, .693, -1.255, .602, .034, .754, 'graphite', .004)
    for bottom, height in ((.076, .269), (.354, .15), (.513, .159)):
        yy = bottom + height
        box(xp, bottom+height/2, -.844, .633, height, .029, 'oak', .005)
        for side in (-1, 1):
            box(xp+side*.101, yy-.045, -.82, .011, .015, .026, 'graphite', .002)
        box(xp, yy-.045, -.805, .214, .012, .013, chassis, .003)
    rod((2.373, .629, -.831), (2.373, .629, -.825), .013, 'aluminum', 20)
    box(2.373, .629, -.824, .0025, .012, .002, 'black')

    # Under-desk cable tray and loom. Return a short length of slack at each end.
    box(.745, .589, -1.594, 1.65, .018, .172, 'steel', .004)
    for x in (.016, 1.477):
        box(x, .646, -1.644, .057, .123, .023, 'steel', .003)
    box(.602, .624, -1.583, .47, .055, .08, 'graphite', .005)
    wire([(1.356, .712, -1.634), (1.296, .582, -1.519),
          (1.147, .598, -1.494), (.844, .629, -1.57)], .007, 'black')
    wire([(.396, .629, -1.575), (.034, .615, -1.559), (-.277, .664, -1.393),
          (-.39, .572, -1.359), (-.39, .132, -1.351),
          (-.491, .013, -1.47), (-.706, .009, -1.808)], .007, 'black')

    # Through-desk riser and articulated VESA arms. The display faces share
    # a common plane so the independent live screen textures align exactly.
    cyl(1.394, .785, -1.644, .086, .01, 'graphite')
    cyl(1.394, .8, -1.644, .08, .02, chassis, 32, .05)
    cyl(1.394, 1.101, -1.644, .025, .588, 'aluminum')
    cyl(1.394, 1.396, -1.644, .0255, .013, 'black')
    for x, y, w, screen, pivot in ((1, 1.32, 1.07, 'monitor', .888),
                                  (1.84, 1.34, .46, 'terminal', 1.047)):
        height = w * (9 / 16 if screen == 'monitor' else 16 / 9)
        sign = 1 if x > 1.4 else -1
        elbow = (1.394 + sign*.209, pivot+.112, -1.653)
        cyl(1.394, pivot, -1.644, .048, .07, chassis, 20)
        rod((1.394, pivot, -1.644), elbow, .025, chassis)
        rod(elbow, (x, y, -1.564), .029, chassis)
        rod((elbow[0], elbow[1]-.011, -1.625), (x, y-.018, -1.539), .009, 'aluminum')
        rod((elbow[0], elbow[1], -1.687), (elbow[0], elbow[1], -1.615), .039, 'steel', 20)
        box(x, y, -1.559, .138, .145, .052, chassis, .008)
        box(x, y, -1.515, w*.63, height*.71, .064, 'graphite', .027)
        box(x, y-.007, -1.474, w+.028, height+.042, .042, chassis, .007)
        box(x, y-.006, -1.454, w+.026, height+.038, .006, 'black', .002)
        flat(screen, x, y, -1.45, w, height)
        box(x, y-height/2-.013, -1.4508, .031, .003, .001, 'aluminum')
        box(x+w/2-.012, y-height/2-.013, -1.4508, .005, .0017, .001, 'light')
        wire([(x, y-.084, -1.54), (x+.056*sign, y-.183, -1.59),
              (elbow[0], elbow[1]-.053, -1.654), (1.415, .858, -1.672),
              (1.524, .79, -1.642)], .004, 'black')
    cyl(1.526, .781, -1.645, .041, .005, 'steel')
    cyl(1.526, .784, -1.645, .034, .003, 'black')

    # Felt-backed desk pad. The long edge parallel to the keyboard has a
    # thin warm leather reveal. Space at both ends is kept clear for props.
    box(1.05, .782, -1.034, 1.262, .004, .48, 'leather', .0017)
    box(1.05, .785, -1.034, 1.257, .003, .474, 'desk_felt', .0013)
    box(1.05, .787, -.803, 1.23, .0008, .0015, '#7f9487')

    # Compact mechanical keyboard. Each row sits a little higher towards
    # the screen. Units include their inter-key gap, including the space bar.
    kx, kz = .972, -.993
    box(kx, .799, kz, .405, .025, .157, 'aluminum', .005)
    box(kx, .812, kz, .397, .009, .148, 'graphite', .003)
    rows = (
        [1]*15,
        [1]*13 + [2, 1],
        [1.5] + [1]*12 + [1.5, 1],
        [1.75] + [1]*11 + [2.25, 1],
        [2.25] + [1]*10 + [1.75, 1, 1],
        [1.25]*3 + [6.25] + [1.5, 1.5, 1, 1, 1],
    )
    for row, widths in enumerate(rows):
        x = kx - .19
        z = kz + (row-2.5)*.0229 - (.004 if row == 0 else 0)
        yy = .823 + (5-row)*.0011
        for col, units in enumerate(widths):
            dx = units*.02375
            cap = 'desk_keys'
            if (units != 1 and units < 6) or (row == 0 and 4 < col < 9) or col == len(widths)-1:
                cap = 'desk_modifiers'
            if (row, col) in ((0, 0), (3, 12)):
                cap = lacquer
            if (row == 5 and col >= 6) or (row == 4 and col == 12):
                cap = 'desk_chassis'
            box(x+dx/2, yy, z, dx-.0018, .015, .0204, cap, .0021)
            key_legend(row,col,x+dx/2,yy+.00765,z,dx-.0018,.0204,cap)
            if row == 3 and col in (4, 7):
                box(x+dx/2, yy+.0078, z+.005, .008, .0009, .0012, '#a5a598')
            x += dx
    cyl(kx+.179, .825, kz-.061, .0108, .021, 'brass', 22)
    cyl(kx+.179, .836, kz-.061, .0088, .001, chassis, 22)
    wire([(kx-.129, .803, -1.069), (.799, .791, -1.152), (.621, .789, -1.241),
          (.583, .788, -1.377), (.674, .786, -1.632), (.828, .787, -1.786),
          (.872, .625, -1.796), (.882, .612, -1.647)], .003, 'black')

    # Sculpted mouse, pinstripe along the split shell, rubber scroll wheel.
    ell(1.422, .805, -.986, .046, .018, .071, chassis)
    ell(1.422, .808, -.986, .045, .028, .07, 'desk_mug')
    wire([(1.422, .819, -1.05), (1.422, .831, -1.027),
          (1.422, .836, -.999)], .001, 'graphite')
    rod((1.418, .827, -1.022), (1.426, .827, -1.022), .009, 'black', 20)
    rod((.299, .788, -1.106), (.353, .788, -.886), .007, 'brass')
    rod((.299, .788, -1.106), (.316, .788, -1.037), .008, chassis)
    rod((.353, .788, -.886), (.355, .788, -.878), .0024, 'graphite')

    # Ceramic mug. Several small, coaxial frusta give a rolled lip around
    # a dark coffee surface with a thin crema ring.
    mx, mz = 2.314, -1.434
    cyl(mx, .785, mz, .099, .01, 'walnut', 40)
    cyl(mx, .797, mz, .047, .014, 'desk_mug', 36, .055)
    cyl(mx, .857, mz, .055, .106, 'desk_mug', 44, .067)
    cyl(mx, .911, mz, .067, .004, 'desk_mug', 44, .066)
    cyl(mx, .9131, mz, .061, .0007, '#a26336', 44)
    cyl(mx+.0008, .9136, mz, .0592, .0006, 'desk_coffee', 44)
    wire([(mx+.058, .889, mz), (mx+.094, .893, mz),
          (mx+.11, .867, mz), (mx+.089, .833, mz),
          (mx+.052, .826, mz)], .009, 'desk_mug')

    # Spring-balanced task lamp. The two parallel side rails run on either
    # side of the pivot caps, leaving space for the electrical lead.
    spot('light')
    x0, z0 = -.294, -1.48
    cyl(x0, .786, z0, .145, .012, 'black', 48)
    cyl(x0, .803, z0, .149, .024, lacquer, 48, .144)
    cyl(x0, .824, z0, .144, .019, lacquer, 48, .088)
    cyl(x0, .846, z0, .039, .033, 'brass')
    cyl(x0+.076, .834, z0+.034, .016, .016, 'black', 20)
    cyl(x0+.076, .846, z0+.034, .013, .009, 'brass', 20)
    base, elbow, neck = (x0, .88, z0), (-.45, 1.314, -1.395), (.08, 1.641, -1.31)
    for x, y, z in (base, elbow, neck):
        rod((x, y, z-.044), (x, y, z+.044), .033, chassis, 24)
        rod((x, y, z+.044), (x, y, z+.05), .025, lacquer, 24)
        rod((x, y, z+.05), (x, y, z+.056), .013, 'brass', 16)
        rod((x, y, z+.056), (x, y, z+.059), .007, 'graphite', 6)
    for a, b in ((base, elbow), (elbow, neck)):
        dx, dy = b[0]-a[0], b[1]-a[1]
        length = sqrt(dx*dx+dy*dy)
        ox, oy = -.025*dy/length, .025*dx/length
        for side in (-.028, .028):
            rod((a[0], a[1], a[2]+side), (b[0], b[1], b[2]+side), .012, lacquer, 16)
            rod((a[0]+ox, a[1]+oy, a[2]+side), (b[0]+ox, b[1]+oy, b[2]+side), .006, 'brass')
    # Small suspension spring on the lower parallel arm.
    start, end = (-.26, .925, -1.424), (-.353, 1.168, -1.389)
    rod((-.29, .89, -1.445), start, .006, 'brass')
    rod(end, (-.403, 1.199, -1.383), .006, 'brass')
    rod(start, end, .009, chassis)
    coil = []
    for i in range(41):
        u = i/40
        angle = u*16*pi
        disp = .011*cos(angle)
        coil.append((start[0]-.093*u+.94*disp, start[1]+.243*u+.36*disp,
                     start[2]+.035*u+.011*sin(angle)))
    wire(coil, .002, 'aluminum')
    wire([(x0, .871, z0), (-.348, .989, -1.472), (-.48, 1.29, -1.42),
          (-.414, 1.37, -1.409), (-.14, 1.493, -1.382),
          (.071, 1.627, -1.318)], .0045, 'black')
    wire([(x0, .802, z0-.126), (-.343, .786, -1.683), (-.203, .782, -1.775),
          (-.169, .66, -1.798), (-.031, .604, -1.627)], .004, 'black')

    # Burnt-orange spinning, ribbed brass neck, rolled rim and diffuser.
    lx, lz = .08, -1.31
    cyl(lx, 1.588, lz, .032, .089, 'graphite')
    for y in (1.567, 1.583, 1.599):
        cyl(lx, y, lz, .035, .006, 'brass')
    ell(lx, 1.485, lz, .132, .077, .132, lacquer)
    cyl(lx, 1.445, lz, .165, .069, lacquer, 56, .132)
    cyl(lx, 1.41, lz, .167, .009, 'brass', 56)
    cyl(lx, 1.405, lz, .159, .004, 'cream', 56)
    cyl(lx, 1.4025, lz, .147, .003, 'light', 48)
    ell(lx, 1.4, lz, .044, .021, .044, 'light')


build_desk()
