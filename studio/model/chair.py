"""Articulated task chair, indoor ficus and potted aspidistra."""


def build_seating_and_plants():
    from math import sin, cos, pi, sqrt, copysign
    from random import Random

    def add(a, b, f=1):
        return tuple(x+f*y for x, y in zip(a, b))

    def sub(a, b):
        return add(a, b, -1)

    def across(a, b):
        return (a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0])

    def unit(a):
        length = sqrt(sum(x*x for x in a))
        return tuple(x/length for x in a)

    def lerp(a, b, f):
        return add(a, sub(b, a), f)

    # A loft passes the same ring ordering through every station.
    def loft(m, rings, caps=True):
        n = len(rings[0])
        vs = [p for ring in rings for p in ring]
        fs = []
        for j in range(0, len(vs)-n, n):
            for k in range(n):
                a, b = j+k, j+(k+1) % n
                fs.append((a, b, b+n, a+n))
        smooth = [True]*len(fs)
        if caps:
            fs.extend([tuple(range(n-1, -1, -1)), tuple(range(len(vs)-n, len(vs)))])
            smooth.extend([False, False])
        push(m, vs, fs, smooth, False, None)

    def tube(path, m, radius, n=8):
        rings = []
        for i, p in enumerate(path):
            t = unit(sub(path[min(i+1, len(path)-1)], path[max(0, i-1)]))
            u = unit(across(t, u if rings else ((0, 1, 0) if abs(t[1])<.95 else (1, 0, 0))))
            v = across(t, u)
            # Preserve the previous ring's roll even on steep turns.
            if rings:
                u, v = tuple(-x for x in v), u
            r = radius[i] if isinstance(radius, list) else radius
            rings.append([add(add(p, u, r*cos(k*2*pi/n)), v, r*sin(k*2*pi/n)) for k in range(n)])
        loft(m, rings)

    def signed(x, e):
        return copysign(abs(x)**e, x)

    # Local chair coordinates have +Z at the back. Seen from the entry this
    # exposes the lumbar mechanism and the far armrest in three-quarter view.
    spot('chair')
    yaw = pi/6
    def pt(x, y, z):
        return (1.98+x*cos(yaw)+z*sin(yaw), y, .08+z*cos(yaw)-x*sin(yaw))

    def block(x, y, z, w, h, d, m, bevel):
        box(*pt(x, y, z), w, h, d, m, bevel, (0, yaw, 0))

    def pin(a, b, r, m, n=14):
        rod(pt(*a), pt(*b), r, m, n)

    def piping(path, r, m, n=8):
        tube([pt(*p) for p in path], m, r, n)

    frame = material('task_frame', '#313536', rough=.35, metal=.33)
    leather = material('task_saddle', '#a55c37', rough=.53)
    thread = material('seat_welt', '#ce8a55', rough=.64)
    mesh = material('task_mesh', '#434948', rough=.84)
    weft = material('task_weft', '#565d5b', rough=.79)
    # Twin wheel casters with a staggered trail and a metal axle under each fork.
    for k in range(5):
        a = .28+2*pi*k/5
        radial, tangent = (sin(a), 0, cos(a)), (cos(a), 0, -sin(a))
        def spoke(d, y, width=0):
            return add(add((0,y,0), radial, d), tangent, width)
        rings = []
        for d, y, w, h in ((.029,.149,.035,.028),(.086,.144,.032,.024),(.23,.12,.023,.017),
                           (.315,.1,.019,.015),(.34,.098,.018,.015),(.352,.097,.008,.01)):
            rings.append([pt(*spoke(d,y+h*signed(sin(t*pi/4),.55),w*signed(cos(t*pi/4),.55))) for t in range(8)])
        loft(frame, rings)
        pin(spoke(.331,.059), spoke(.331,.097), .016, 'steel')
        pin(spoke(.331,.059), spoke(.331,.078), .021, frame)
        roll = a+(-.53,.04,.7,-.27,.21)[k]
        pivot = spoke(.331,.068)
        axle = add((pivot[0],.033,pivot[2]), (sin(roll),0,cos(roll)), .026)
        axis = (cos(roll),0,-sin(roll))
        pin(pivot, axle, .016, frame, 10)
        for side in (-1,1):
            def axle_point(d):
                return add(axle,axis,side*d)
            for start,end,r,m,n in ((.005,.019,.0325,'rubber',16),(.019,.021,.025,frame,16),
                                    (.021,.022,.011,'steel',12),(.022,.023,.005,'black',8)):
                pin(axle_point(start), axle_point(end), r, m, n)
    for y0,y1,r,m in ((.113,.175,.054,frame),(.172,.263,.039,'graphite'),(.259,.276,.042,'black'),
                      (.276,.366,.026,'aluminum'),(.342,.383,.048,frame)):
        pin((0,y0,0),(0,y1,0),r,m,28)
    block(0,.377,.007,.267,.062,.231,frame,.018)
    block(0,.413,-.011,.368,.025,.34,'graphite',.01)
    pin((-.147,.379,.004),(-.252,.37,.018),.008,'steel')
    block(-.257,.369,-.014,.043,.018,.097,'black',.007)
    pin((.12,.374,-.034),(.193,.374,-.034),.021,'black')
    pin((.185,.374,-.034),(.19,.374,-.034),.022,'aluminum')

    # Rounded saddle, with the centre of the cushion scooped below the edges.
    def seat_point(t, scale, y, rise):
        u, v = scale*signed(cos(t),.47), -scale*signed(sin(t),.47)
        return (.273*u*(1-.052*v), y+rise*u*u-.013*max(0,-v)**4, -.022+.252*v)
    def seat_ring(s, y, rise):
        return [pt(*seat_point(k*pi/20,s,y,rise)) for k in range(40)]
    loft('graphite',[seat_ring(*v) for v in ((.73,.401,.006),(.92,.414,.016),(.96,.435,.017))])
    loft(leather, [seat_ring(*v) for v in ((.94,.426,.017),(.995,.446,.017),(1,.463,.019),
         (.979,.48,.019),(.86,.494,.018),(.59,.496,.015),(.31,.489,.011),(.08,.485,0))])
    piping([seat_point(i*pi/24,1.001,.458,.019) for i in range(49)],.0019,thread,6)

    for side in (-1,1):
        path = [(.146*side,.402,.016),(.225*side,.389,.013),(.273*side,.406,.009),
                (.291*side,.428,0),(.298*side,.468,-.012),(.299*side,.566,-.023)]
        piping(path,[.024,.024,.023,.022,.021,.022],frame,12)
        pin(path[-1],(.299*side,.645,-.029),.016,'aluminum')
        block(.299*side,.642,-.053,.059,.031,.17,frame,.01)
        block(.299*side,.663,-.056,.073,.027,.242,'rubber',.012)
        block(.299*side,.667,-.056,.074,.028,.241,'black',.012)
        block(.299*side,.628,-.138,.029,.018,.026,'aluminum',.006)

    # Compound-curved membrane. Open slots between the weft strips transmit
    # real light. Reversed copies have their own vertices for correct normals.
    def voile(m, vs, fs, offset=(-.0002,0,-.00035)):
        push(m, vs, fs, True, False, None)
        push(m, [add(v,offset) for v in vs], [tuple(reversed(f)) for f in fs], True, False, None)

    def back(u,v):
        w = .201+.051*sin(v*pi*.82)+.008*v
        y = .518+.645*v-u**6*(.024*v-.021*(1-v))
        z = .262+.088*v-.06*sin(pi*v*1.33)-.052*u*u
        return pt(w*u,y,z)
    for i in range(55):
        vs = [back(-1+j/5, (i+s)/55) for s in (0,.83) for j in range(11)]
        voile(weft if i%5==0 else mesh, vs, [(j,j+1,j+12,j+11) for j in range(10)])
    for i in range(22):
        vs = [add(back(-.976+(i+s)*.092, j/10),(.00032,0,.00055)) for s in (0,.21) for j in range(11)]
        voile(mesh,vs,[(j,j+11,j+12,j+1) for j in range(10)])
    for side in (-1,1):
        tube([back(side,j/16) for j in range(17)],frame,.014,10)
    for v in (0,1):
        tube([back(-1+j/10,v) for j in range(21)],frame,.016,10)
    # Split wishbone and sliding lumbar pad. Metal discs are separate so
    # highlights break up the darker frame in views from the rear.
    piping([(0,.383,.085),(0,.383,.211),(0,.417,.27),(0,.49,.299),(0,.646,.303),
            (0,.785,.307),(0,.878,.333)], [.037,.037,.036,.032,.03,.026,.021], frame,14)
    block(0,.656,.258,.175,.093,.033,'rubber',.014)
    block(0,.654,.29,.069,.084,.061,'graphite',.013)
    for side in (-1,1):
        tube([pt(0,.779,.301),pt(.062*side,.824,.319),pt(.115*side,.912,.337),
              pt(.184*side,1.025,.35),back(side,.84)],frame,[.022,.021,.019,.016,.013],10)
        tube([pt(0,.636,.295),pt(.102*side,.629,.275),pt(.167*side,.574,.248),
              back(side,.061)],frame,[.021,.021,.019,.014],10)
    for y,z in ((.437,.305),(.65,.318),(.793,.332)):
        pin((0,y,z-.015),(0,y,z+.006),.017,'steel',18)
        pin((0,y,z+.006),(0,y,z+.008),.01,'aluminum',16)
    block(0,.864,.347,.042,.022,.008,'leather',.003)

    spot('green')
    rng = Random(7173)
    r = rng.uniform
    bark = material('ficus_bark','#715039',rough=.97)
    lime = material('leaf_vein','#879445',rough=.91)
    greens = [material('blade_%d'%i,c,rough=.59) for i,c in enumerate(
              ('#28543a','#385e32','#416f3b','#568048','#62853a','#79934a','#96a951'))]
    clay = material('sandstone_planter','#d4c7ad',rough=.82)
    earth = material('compost','#392c20',rough=1)

    def planter(x,y,z,s,m):
        # Hollow, rolled top lip and a lower soil line.
        rings = []
        for rad,high in ((.168,0),(.168,.016),(.18,.017),(.198,.038),(.236,.364),
                         (.237,.398),(.233,.407),(.222,.411),(.214,.403),(.211,.361)):
            rings.append([(x+rad*s*cos(k*pi/20),y+high*s,z-rad*s*sin(k*pi/20)) for k in range(40)])
        loft(m,rings,False)
        cyl(x,y+.358*s,z,.214*s,.014*s,earth,32)
        for i in range(9):
            t,d = r(0,2*pi),r(.043,.188)*s
            cyl(x+d*cos(t),y+.365*s,z+d*sin(t),r(.008,.018)*s,.006*s,'#594838',6)
        return (x,y+.361*s,z)

    def blade(base,angle,length,slope,shape,colour):
        # Six span stations and a cupped V section. Width, axial roll and
        # centreline bend vary along each leaf, with a small offset at the tip.
        dr=(cos(angle),0,sin(angle))
        normal=(-sin(angle),0,cos(angle))
        tilt=r(-.55,.55)
        arc=r(.16,.29) if shape=='fig' else r(.26,.46)
        skew=r(-.14,.14)
        width=length*r(.193,.264) if shape=='fig' else length*r(.067,.103)
        vs, fs, spine = [], [], []
        for j in range(7):
            t=j/6
            along = length*t*cos(slope)
            up = length*(sin(slope)*t+arc*sin(pi*t))
            center = add(add(add(base,dr,along),normal,skew*length*t*t),(0,up,0))
            spine.append(center)
            extent = width*(.019+sin(t*pi)**.79)
            if shape=='fig':
                extent*=1-.205*sin(2*pi*t)
            for s in (-1,0,1):
                edge = s*extent
                fold = abs(edge)*(.24+.09*sin(j*1.6))+edge*(tilt+.32*t)
                vs.append(add(add(center,normal,edge),(0,fold,0)))
            if j:
                k=(j-1)*3
                fs.extend([(k,k+1,k+4,k+3),(k+1,k+2,k+5,k+4)])
        voile(colour,vs,fs,(0,-.0005,0))
        if shape!='fig' or rng.random() < .23:
            tube(spine[:6],lime,[.0015,.00125,.0011,.0009,.00062,.00032],4)

    root = planter(3.78,0,-2.17,1,clay)
    trunk = [root,(3.748,.583,-2.18),(3.801,.831,-2.225),(3.798,1.058,-2.209),
             (3.833,1.317,-2.181),(3.773,1.596,-2.227),(3.775,1.853,-2.174),
             (3.821,2.069,-2.125)]
    tube(trunk,bark,[.038,.03,.025,.021,.017,.012,.008,.004],10)
    for idx in range(14):
        level=.825+idx*.087
        j=next(j for j in range(1,len(trunk)) if trunk[j][1]>level)
        base=lerp(trunk[j-1],trunk[j],(level-trunk[j-1][1])/(trunk[j][1]-trunk[j-1][1]))
        angle=idx*2.4+.33
        reach=r(.265,.43)*(1 if idx<10 else .65)
        end=add(base,(reach*cos(angle),min(2.12-level,r(.16,.38)),reach*sin(angle)))
        mid=add(lerp(base,end,.5),(.04*cos(angle+1.5),-.048,.04*sin(angle+1.5)))
        tube([base,mid,end],bark,[.012,.008,.0032],7)
        for k in range(8):
            attachment=lerp(base,mid,.45+.27*k) if k<3 else lerp(mid,end,(k-2)/5)
            az=angle+(-1 if k%2 else 1)*r(.19,1.55)
            petiole=add(attachment,(.034*cos(az),r(.012,.038),.034*sin(az)))
            rod(attachment,petiole,.0027,bark,5,.0019)
            slope=r(-.56,.38) if k<6 else r(.08,.54)
            blade(petiole,az,r(.149,.244),slope,'fig',greens[rng.randrange(1 if idx>6 else 0,6 if idx>7 else 5)])
    for i in range(5):
        blade(trunk[-1],i*2.4,.204,r(.35,.97),'fig',greens[3+i%4])

    small = planter(-.76,.884,-3.03,.339,'ceramic')
    for i in range(16):
        az=i*2.4
        point=add(small,(.026*cos(az),.002,.026*sin(az)))
        height=r(.059,.09) if i<10 else r(.081,.113)
        blade_origin=add(point,(.027*cos(az),height,.027*sin(az)))
        rod(point,blade_origin,.0027,greens[1],6,.0018)
        blade(blade_origin,az,r(.165,.217) if i<10 else r(.227,.263),
              r(-.2,.59) if i<10 else r(.84,1.39),'spear',greens[(i*3+2)%7])


build_seating_and_plants()
