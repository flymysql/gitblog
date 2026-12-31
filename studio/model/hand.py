"""Left hand around the open edge of a 60 mm book. The cover is at Z = 0."""


def build_hand():
    from math import cos, sin, pi, sqrt

    spot('hand')
    skin = material('hand_skin', '#f5d2bf', rough=.61)
    nail = material('hand_nail', '#f1b9ae', rough=.34)
    tip = material('hand_nail_edge', '#ffeed9', rough=.43)
    wool = material('pullover', '#205560', rough=.48, metal=.12)
    knit = material('rib_knit', '#102d43', rough=.5, metal=.1)
    seam = material('seam_thread', '#f1c578', rough=.29, metal=.4)
    lining = material('silk_lining', '#fff1d7', rough=.46)
    enamel = material('enamel', '#168a8a', rough=.2, metal=.25)

    # Control points in millimetres. U, V and the direction of each sweep
    # form a right-handed basis, including where the thumb joins the palm.
    def plus(a, b, t=1):
        return tuple(x+t*y for x,y in zip(a,b))

    def average(points):
        return tuple(sum(v)/len(v) for v in zip(*points))

    def unit(a):
        return tuple(x/sqrt(sum(y*y for y in a)) for x in a)

    def cross(a,b):
        return (a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0])

    def emit(m, pts, faces):
        push(m,[(x*.001,y*.001,z*.001) for x,y,z in pts],faces,True,False,None)

    def ring(c, u, v, a, b, n, start=0, power=1):
        def weight(t):
            return (1 if t>=0 else -1)*abs(t)**power
        return [plus(plus(c,u,a*weight(cos(start+2*pi*i/n))),v,b*weight(sin(start+2*pi*i/n))) for i in range(n)]

    def band(loops, closed=True):
        n=len(loops[0])
        fs=[]
        for k in range(len(loops)-1):
            for i in range(n):
                a=k*n+i
                b=k*n+(i+1)%n
                fs.append((a,b,b+n,a+n))
        if closed:
            fs.extend([tuple(reversed(range(n))),tuple(range((len(loops)-1)*n,len(loops)*n))])
        return [v for loop in loops for v in loop],fs

    def refine(points,faces):
        # Catmull-Clark subdivision keeps the web of the thumb continuous.
        centres=[average([points[i] for i in f]) for f in faces]
        links={}
        adjacent=[[] for p in points]
        midpoints=[[] for p in points]
        def edge(a,b):
            return (min(a,b),max(a,b))
        for k,f in enumerate(faces):
            for i,a in enumerate(f):
                b=f[i-1]
                links.setdefault(edge(a,b),[]).append(centres[k])
                adjacent[a].append(centres[k])
                midpoints[a].append(average((points[a],points[b])))
        out=[]
        for p,F,M in zip(points,adjacent,midpoints):
            n=len(F)
            if not n:
                out.append(p)
                continue
            out.append(tuple((f+2*m+(n-3)*x)/n for x,f,m in zip(p,average(F),average(M))))
        ids={}
        for (a,b),c in links.items():
            ids[a,b]=len(out)
            out.append(average([points[a],points[b],*c]))
        centre_start=len(out)
        out.extend(centres)
        quads=[]
        for k,f in enumerate(faces):
            for i,a in enumerate(f):
                quads.append((a,ids[edge(a,f[(i+1)%len(f)])],centre_start+k,ids[edge(a,f[i-1])]))
        return out,quads

    # Heel, hollow and knuckle line. The palm turns progressively away
    # from the camera so its inner face sits along the book's left edge.
    palm=[
        (-86,-119,91,27,34,.8),(-72,-96,74,23,32,.81),(-63,-82,63,22,31,.8),
        (-54,-66,51,23,33,.77),(-45,-50,36,25,37,.73),
        (-36,-35,22,25,40,.65),(-29,-22,8,23,42,.51),
        (-25,-12,-7,21,43,.38),(-22,-5,-22,19,43,.26),
        (-19,0,-36,17,43,.2),(-16,3,-47,15,42,.14),
        (-13,5,-55,12,38,.12),(-11,6,-59,8,31,.1)]
    loops=[]
    for i,(x,y,z,thick,width,slope) in enumerate(palm):
        v=(0,-cos(slope),-sin(slope))
        u=unit((1,-.36*sin(slope),.36*cos(slope)))
        pts=ring((x,y,z),u,v,thick,width,12,power=.76)
        loops.append([(min(px,-1.1) if -60<pz<0 else px,py,pz) for px,py,pz in pts])
    vs,fs=band(loops)
    fs=[f for f in fs if not (len(f)==4 and 3<=f[0]//12<6 and f[0]%12>=9)]
    # The four sides of this opening are the first 12 vertices of the thumb.
    boundary=[row*12+col%12 for row,col in
              ((3,9),(3,10),(3,11),(3,12),(4,12),(5,12),(6,12),(6,11),(6,10),(6,9),(5,9),(4,9))]
    thumb=[
        (-19,-19,30,20,18,.86,.28),(-9,-8,23,17,15,.84,.23),
        (-1,1,18,14.4,13.5,.79,.21),(6,8,14.2,12.6,12,.74,.14),
        (11,12,12.6,12.4,11.8,.69,.10),(14,14.4,12.2,11.8,11.3,.67,.085),
        (16.5,16.4,11.9,11.9,11.4,.66,.08),(20,19.1,11.4,11.1,10.8,.65,.075),
        (25,22.9,10.5,10.7,10.2,.64,.065),(30,26.5,9.9,10.5,9.65,.61,.06),
        (35,29.8,9.3,9.7,9,.58,.06),(39,32.4,9.1,7.8,7.6,.56,.05),
        (42,34.3,9,4.2,4,.54,.04),(43,35,9,1.9,1.7,.54,.04)]
    for x,y,z,a,b,angle,roll in thumb:
        u=(-sin(angle),cos(angle),0)
        v=unit((roll*cos(angle),roll*sin(angle),1))
        pts=ring((x,y,z),u,v,a,b,12,pi/4,.88)
        start=len(vs)
        vs.extend([(px,py,max(.15,pz)) for px,py,pz in pts])
        for i,a0 in enumerate(boundary):
            j=(i+1)%12
            fs.append((a0,boundary[j],start+j,start+i))
        boundary=list(range(start,start+12))
    fs.append(tuple(boundary))
    vs,fs=refine(*refine(vs,fs))
    # The first pad flattens against the cover after smoothing. The reduction
    # falls off before the dorsal side, preserving the outline of the nail.
    def pressed(x,y,z):
        if x>0 and 0<z<7:
            weight=min(1,x/12)*(1-z/7)**2
            z=max(.04,z-1.28*weight)
        return x,y,z
    vs=[pressed(*p) for p in vs]
    emit(skin,vs,fs)

    # Thumbnail on the curved dorsal surface. Interpolate the surface from
    # the smoothed triangles so the nail edge never lifts away from the skin.
    angle=.611
    ca,sa=cos(angle),sin(angle)
    def xy(s,t):
        return 30+s*ca-t*sa,26.5+s*sa+t*ca
    patch=[]
    for f in fs:
        if max(vs[i][0] for i in f)<13 or max(vs[i][2] for i in f)<8:
            continue
        for i,j,k in ((0,1,2),(0,2,3)):
            a,b,c=[vs[f[l]] for l in (i,j,k)]
            u,v=plus(b,a,-1),plus(c,a,-1)
            det=u[0]*v[1]-u[1]*v[0]
            if det>1e-7:
                patch.append((a,u,v,det))
    def dorsal(s,t):
        x,y=xy(s,t)
        z=0
        for a,u,v,det in patch:
            dx,dy=x-a[0],y-a[1]
            p,q=(dx*v[1]-dy*v[0])/det,(dy*u[0]-dx*u[1])/det
            if p>=-1e-6 and q>=-1e-6 and p+q<=1.000001:
                z=max(z,a[2]+p*u[2]+q*v[2])
        return x,y,z
    outline=[(-7.3,.9),(-7,2.7),(-5.7,5.3),(-3,6.3),(1,6.6),
             (4,6.4),(6.5,5.9),(7,5),(7.4,3.4),(7.6,.75)]
    strips=[]
    for i,(s,r) in enumerate(outline):
        row=[]
        for j in range(-7,8):
            t=j/7
            x,y,z=dorsal(s,r*t-.55)
            row.append((x,y,z+.14+.44*(1-t*t)*sin(pi*i/9)))
        strips.append(row)
    for i,m in enumerate((nail,tip)):
        grid=strips[:8] if i==0 else strips[7:]
        emit(m,[p for row in grid for p in row],
             [(k,k+15,k+16,k+1) for j in range(len(grid)-1) for k in range(15*j,15*j+14)])

    # Separate proximal knuckles behind the spine. Each finger has a
    # cylindrical proximal segment, bowed middle phalanx and a soft fingertip.
    for i,(height,length,rise,size) in enumerate(((34,64,10,1),(14,70,4,1.02),
                                                  (-6,65,-1,.96),(-25,52,-8,.86))):
        path=[(-21,height-2,-38,8.9),(-18,height,-48,10.2),(-13,height,-58,10.1),
              (-7,height,-67,9.3),(3,height,-71.5,9.5)]
        for f,r in ((.2,8.6),(.37,8.3),(.44,9.1),(.51,8.9),(.65,7.9),(.73,8.2),
                    (.84,7.65),(.92,7.25),(.98,5.3),(1.02,2.3)):
            path.append((f*length,height+rise*f,-60.45-r*size-3*(1-f)**2,r))
        loops=[]
        for j,(x,y,z,r) in enumerate(path):
            tangent=unit(plus(path[min(j+1,len(path)-1)][:3],path[max(0,j-1)][:3],-1))
            u=unit(cross((0,1,0),tangent))
            v=cross(tangent,u)
            loop=ring((x,y,z),u,v,r*size,r*size*1.04,16,power=.87)
            loops.append([(px,py,min(pz,-60.12) if px>=-.3 else pz) for px,py,pz in loop])
        emit(skin,*band(loops))

    # Brocade sleeve gathered into a structured, silk-lined cuff.
    wrist=(-65,-85,65)
    axis=unit((125,205,-155))
    u=unit(cross((0,1,0),axis))
    v=cross(axis,u)
    def cloth(s,a,b,n,phase=0,wrinkle=0,rib=0):
        c=plus(wrist,axis,s)
        points=[]
        for j in range(n):
            t=2*pi*j/n
            d=wrinkle*(sin(5*t+phase)+.47*cos(8*t-.33*phase))+rib*cos(32*t)
            p=plus(plus(c,u,(a+d)*cos(t)),v,(b+d)*sin(t))
            points.append(plus(p,axis,wrinkle*1.45*sin(3*t+phase)))
        return points
    sweater=[(-402,68,71,.4),(-319,65,67,1.2),(-261,61,65,1.5),(-199,60,64,1.7),
             (-168,58,62,2),(-145,54,58,2),(-126,57,61,3.7),(-110,59,64,5.1),
             (-101,55,60,4.8),(-91,49,53,2.9),(-82,48,52,3.5),(-74,51,55,3.9),
             (-66,49,53,3.3),(-58,38,43,1.3),(-54,32,37,.8)]
    # Seam at the underside of the arm. Pattern repeats around its girth
    # and along its length, so each fold has a continuous woven surface.
    n=48
    pts,faces=band([cloth(s,a,b,n,i*.52,r) for i,(s,a,b,r) in enumerate(sweater)],False)
    uv=[]
    for i,f in enumerate(faces):
        k,j=divmod(i,n)
        uv.append([((j+x)*8/n,sweater[k+y][0]/42) for x,y in ((0,0),(1,0),(1,1),(0,1))])
    push(wool,[(x*.001,y*.001,z*.001) for x,y,z in pts],faces,True,False,uv)
    shirt=[(-30,29,34),(-11,30,34),(-5,29,33),(-3,28,32),(-3,26,30),(-6,22,26)]
    emit(lining,*band([cloth(s,a,b,64,0,.31,.13) for s,a,b in shirt],False))

    def radius(s):
        return 31.5-(s+14)*.166
    cuff=[(-66,-4),(-58,-1),(-55,0),(-40,0),(-25,0),(-15,0),(-13,-.6),(-13,-2),(-15,-4)]
    emit(knit,*band([cloth(s,radius(s)+d,radius(s)+d+4,96) for s,d in cuff],False))
    def surface(s,t,h):
        a=radius(s)+h
        return plus(plus(plus(wrist,axis,s),u,a*cos(t)),v,(a+4)*sin(t))

    # Rounded gilt piping and two thin strands interlaced above the velvet.
    for s,width in ((-53,1.5),(-49,.53),(-20,.53),(-16,1.5)):
        emit(seam,*band([cloth(s+d*width,radius(s+d*width)+h,radius(s+d*width)+4+h,96)
                         for d,h in ((-1,.1),(-.62,1.05),(.62,1.05),(1,.1))],False))
    phase=2.35
    for side in (-1,1):
        rows=[]
        for offset in (-.74,.74):
            row=[]
            for j in range(192):
                t=j*pi/96
                wave=10*(t-phase)
                row.append(surface(-34.5+offset+side*9.5*cos(wave),t,.79+side*.28*sin(wave)))
            rows.append(row)
        emit(seam,*band(rows,False))

    def inset(t,m,profile,n=24):
        normal=unit(plus(tuple(cos(t)*x for x in u),v,sin(t)))
        tangent=cross(axis,normal)
        centre=surface(-34.5,t,0)
        loops=[ring(plus(centre,normal,h),tangent,axis,a,b,n) for h,a,b in profile]
        emit(m,*band(loops))

    for j in range(20):
        t=phase+pi*j/10
        if j:
            inset(t,seam,[(.15,1.35,3.45),(1.1,1.55,3.32),(1.6,.52,1.81)],8)
    # Raised bezel, enamel centre and a mother-of-pearl stud.
    inset(phase,seam,[(-1,9,11),(1,10,12),(2.7,10,12),(3.7,8,10)],40)
    inset(phase,enamel,[(3.6,7.9,9.8),(4.8,6.5,8.2),(5.3,4.1,5.6)],32)
    inset(phase,lining,[(5.2,3.1,3.2),(6.6,2.9,3),(7.7,1.5,1.6)],20)


build_hand()
