"""Equipment rack and open oak shelves. Coordinates are in the studio's Y-up space."""

def make_equipment_rack():
    spot('rack')
    x0, z0 = -2.70, -2.42
    def block(x,y,z,w,h,d,m,b=0):
        box(x0+x,y,z0+z,w,h,d,m,b)
    blue = material('rack enamel','#233247',.38,.38)
    rim = material('rack anodized','#435367',.36,.52)
    void = material('rack vents','#0c121a',.75)
    face = material('rack faceplate','#192535',.44,.3)
    for x in [-.36,.36]:
        for z in [-.34,.34]:
            cyl(x0+x,.032,z0+z,.049,.064,'rubber',16)
            cyl(x0+x,.073,z0+z,.033,.032,'steel',12)
    block(0,1.058,-.018,.877,1.954,.846,blue,.004)
    block(0,2.04,0,.907,.080,.91,rim,.004)
    block(0,.125,0,.907,.09,.91,face,.004)
    block(0,1.085,.417,.748,1.832,.04,void)
    for s in (-1,1):
        block(s*.438,1.083,-.032,.024,1.819,.73,rim,.004)
        block(s*.452,1.083,-.032,.008,1.784,.695,blue)
        block(s*.416,1.085,.417,.072,1.836,.084,blue,.004)
        block(s*.371,1.085,.434,.023,1.832,.034,'steel')
        for y in (.24,1.753):
            for i in range(11):
                block(s*.457,y+i*.015,-.038,.003,.007,.50,void)
        for i in range(35):
            block(s*.371,.207+i*.051,.452,.012,.016,.004,void)
        for y in (.235,1.924):
            for z in (-.344,.279):
                rod((x0+s*.454,y,z0+z),(x0+s*.46,y,z0+z),.009,'steel',8)

    def center(i): return .255+i*.15
    for i in range(12):
        y = center(i)
        switch = i in (7,8)
        block(0,y,.449,.712,.14,.052,rim if switch else face,.004)
        for s in (-1,1):
            if i != 11:
                block(s*.330,y,.485,.03,.1,.02,rim)
                block(s*.330,y,.495,.016,.064,.01,void)
            for dy in (-.059,.059):
                rod((x0+s*.33,y+dy,z0+.475),(x0+s*.33,y+dy,z0+.48),.005,'steel',6)
        if i == 11:
            flat('rackBadge',x0,y,z0+.476,.66,.0825)
            continue
        for j in range(3):
            block(.282,y+.032-j*.02,.478,.014,.008,.007,
                  'amber' if j==1 and i%3==0 else 'led' if j!=2 else 'steel')
        if i<6:
            for j in range(7):
                x=-.265+j*.077
                block(x,y,.482,.068,.104,.014,blue)
                block(x,y-.012,.49,.052,.057,.006,void)
                block(x,y-.013,.494,.037,.042,.004,'graphite')
                block(x,y+.024,.495,.047,.009,.006,rim)
                block(x-.013,y+.042,.491,.013,.005,.005,'led' if (i+3*j)%4 else 'steel')
        elif switch:
            for j in range(12):
                x = -.271+j*.046
                block(x,y,.479,.04,.05,.009,'aluminum')
                block(x,y,.484,.033,.033,.005,void)
                block(x,y-.012,.487,.019,.004,.003,'brass')
                if (j+i)%3: block(x+.011,y+.033,.477,.009,.006,.006,'led')
        else:
            # Recessed, staggered slots and latches on the compute units.
            for row in range(4):
                for col in range(15):
                    block(-.283+col*.034+(row%2)*.012,y-.042+row*.028,.476,.023,.014,.003,void)
            block(.234,y,.479,.025,.093,.01,rim)
            block(.234,y-.022,.485,.012,.021,.004,'black')

    jackets = ['#deb14c','#4285c6','#52a7ad','#db7643','#4d97d4','#d59f47']
    for i,color in enumerate(jackets):
        x=-.271+i*.092
        u=x+.046
        hi,lo=center(8),center(7)
        d=.58+.027*(i%3)
        path=[(x,hi,.493),(x,hi,.55),(x-.018,hi-.084,d),
              (x-.003,lo-.088-.024*(i%2),d),(u+.022,lo-.079,.565),
              (u,lo,.54),(u,lo,.493)]
        wire([(x0+a,b,z0+c) for a,b,c in path],.007,color)
        for a,b in [(x,hi),(u,lo)]:
            block(a,b,.495,.027,.025,.028,'graphite')
            block(a,b,.515,.022,.021,.024,color)


def make_oak_case():
    spot('books')
    x0,z0=-4.,-2.99
    def block(x,y,z,w,h,d,m,b=0,rot=(0,0,0)):
        box(x0+x,y,z0+z,w,h,d,m,b,rot)
    boards=[.102,.556,1.01,1.464,1.918,2.395]
    def level(i): return boards[i]+.023
    block(0,.047,-.022,1.215,.094,.438,'wood',.004)
    for s in [-1,1]:
        block(s*.635,1.21,0,.05,2.42,.56,'oak',.004)
        for y in boards[1:5]:
            for z in [-.19,.185]:
                rod((x0+s*.593,y-.03,z0+z),(x0+s*.611,y-.03,z0+z),.007,'brass',8)
    for y in boards:
        block(0,y,0,1.222,.046,.55,'oak',.004)
        if y<2.3: block(0,y+.055,-.252,1.218,.065,.035,'wood',.004)

    palette=['#2f495a','#a2533d','#d6ae73','#b4c7b5','#f0e3c6','#5a8391',
             '#d2854f','#405f57','#824838','#3c4860']
    def volumes(shelf,start,count,seed):
        x=start
        for i in range(count):
            n=seed+i
            width=.033+(n*7%11)*.003
            height=.236+(n*13%17)*.0073
            front=.19+.007*(n*3%7)
            y=level(shelf)
            idx=(n*7+n//3)%10
            cover=palette[idx]
            cx=x+width/2
            block(cx,y+height/2,front-.112,width,height,.222,cover,.0015)
            block(cx,y+height,front-.115,width-.006,.001,.206,'paper')
            # A cloth binding curves around the page block. Inset the atlas
            # cells by two pixels so adjoining titles don't bleed into them.
            u=(n%16)/16
            v=[];faces=[];tex=[]
            for k in range(7):
                t=k/6
                left=x0+x+width*t
                z=z0+front+.0028*sin(pi*t)
                v.extend([(left,y,z),(left,y+height,z)])
                if k:
                    faces.append((2*k-2,2*k,2*k+1,2*k-1))
                    a,b=[u+(2+124*i/6)/2048 for i in (k-1,k)]
                    tex.append([(a,0),(b,0),(b,1),(a,1)])
            push('spineAtlas',v,faces,True,False,tex)
            x+=width+.003

    volumes(0,-.59,15,4)
    volumes(1,.064,10,20)
    volumes(2,-.585,9,30)
    volumes(3,-.585,5,6)
    volumes(4,.24,7,17)
    def stack(shelf,x,count):
        for i in range(count):
            width=.275+.019*(i*5%4)
            dx=x+.012*(i%3)
            y=level(shelf)+i*.048+.024
            z=.078+.012*(i%2)
            cover=palette[(i*3+shelf)%10]
            rotation=(0,.045*sin(i*7.42),0)
            block(dx,y,z,width-.01,.038,.207,'paper',rot=rotation)
            for s in [-1,1]:
                block(dx,y+s*.021,z,width,.006,.219,cover,rot=rotation)
            block(dx-width/2+.004,y,z+width*.5*sin(rotation[1]),.009,.043,.219,cover,rot=rotation)
    stack(0,.36,5)
    stack(1,-.32,4)
    stack(2,.096,2)

    # Solid dark timber frame, inset matting, and a photograph inside.
    x,y=.13,level(3)+.196
    block(x,y,-.04,.558,.392,.039,'walnut',.004)
    block(x,y,-.019,.524,.357,.005,'paper')
    flat('shelfPhoto',x0+x,y,z0-.015,.475,.315)
    for s in [-1,1]:
        block(x+s*.268,y,-.013,.022,.392,.021,'walnut',.004)
        block(x,y+s*.185,-.013,.52,.022,.021,'walnut',.004)

    # Profiles run from the underside, around the lip and back down the inside.
    def pottery(x,y,z,profile,glaze):
        steps=24
        pts=[(x0+x+r*cos(i*2*pi/steps),y+h,z0+z+r*sin(i*2*pi/steps))
             for h,r in profile for i in range(steps)]
        faces=[]
        for j in range(len(profile)-1):
            for i in range(steps):
                a=j*steps+i
                b=j*steps+(i+1)%steps
                faces.append((a,a+steps,b+steps,b))
        push(glaze,pts,faces,True)
    glaze=material('shelf celadon','#4d827d',.22)
    pottery(.436,level(2),.084,[(0,.061),(.009,.061),(.02,.079),(.065,.111),
            (.126,.113),(.172,.095),(.21,.051),(.23,.041),(.272,.04),
            (.28,.047),(.286,.047),(.288,.038),(.283,.034),(.23,.034),(.164,.081)],glaze)
    cyl(x0+.436,level(2)+.165,z0+.084,.08,.003,'#19332e',20)
    pottery(-.31,level(1)+.192,.099,[(0,.047),(.008,.047),(.016,.072),
             (.048,.095),(.072,.103),(.079,.104),(.08,.098),(.049,.088),
             (.022,.067),(.02,.001)],'ceramic')

    # A miniature wooden sloop, with two curved fabric sails and a brass cradle.
    x,y,z=x0-.205,level(4),z0+.074
    box(x,y+.014,z,.325,.028,.119,'walnut',.004)
    for s in [-1,1]: cyl(x+s*.102,y+.046,z,.009,.041,'brass',10)
    ell(x,y+.096,z,.259,.049,.077,glaze)
    box(x,y+.128,z,.388,.012,.09,'wood',.004)
    cyl(x-.032,y+.266,z,.005,.301,'walnut',10,.003)
    rod((x-.033,y+.151,z),(x+.194,y+.151,z),.004,'brass',8)
    for a,b,h,m in [(-.044,-.225,.397,'paper'),(-.017,.193,.369,'#c5774a')]:
        v=[(x+a,y+h,z)]
        for j in range(11):
            t=j/10
            v.append((x+a+(b-a)*t,y+.163,z+sin(pi*t)*.032))
        faces=[(0,j+1,j+2) if b>a else (0,j+2,j+1) for j in range(10)]
        push(m,v,faces,True)
        rod((x-.032,y+.411,z),(x+b,y+.127,z),.001,'linen',6)
    ell(x-.032,y+.418,z,.008,.008,.008,'brass')

make_equipment_rack()
make_oak_case()
