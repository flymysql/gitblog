"""Shelf objects, in metres. Fronts face +X and the shelves run along Z."""


def build_collections():
    from math import cos, sin, pi

    spot('library')
    card = material('kraft', '#b88854', rough=.92)
    flax = material('archive_linen', '#c4ae87', rough=.94)
    slate = material('archive_slate', '#42575a', rough=.79)
    patina = material('old_brass', '#b48c51', rough=.34, metal=.68)
    ink = material('ebonite', '#242322', rough=.39)
    glass = material('coated_lens', '#193443', rough=.14, metal=.38)
    base, crown = .56, 2.32

    def disc(x,y,z,r,d,m,n=16):
        rod((x-d/2,y,z),(x+d/2,y,z),r,m,n)

    def plate(x, y, z, width=.096):
        box(x+.002,y,z,.004,.044,width,patina)
        box(x+.0045,y,z,.0015,.031,width-.016,'paper')
        for i in range(2):
            box(x+.0055,y+.005-i*.01,z-.004-i*.006,.0007,.002,width-.042-i*.014,'#716453')

    # Clamshell document cases with overhanging lids, brass frames and index slips.
    def archive(z,w,y,h,m,x=-4.415):
        box(x,y+h*.47,z,.32,h*.94,w,m,.004)
        box(x,y+h-.023,z,.324,.006,w+.004,'leather')
        box(x,y+h-.011,z,.33,.022,w+.012,m,.002)
        plate(x+.16,y+(h-.024)/2,z)
    for j,m in enumerate((card,flax,card)):
        archive(.144,.391,base+.107*j,.107,m,-4.414-.004*j)
    for j,m in enumerate((slate,slate)):
        archive(.622,.493,base+j*.141,.141,m)
    archive(1.107,.405,base,.168,flax)
    archive(1.091,.352,base+.168,.103,card,-4.431)

    # Shallow specimen drawers. A raised pull casts a separate shadow below
    # the rectangular label holder on each drawer.
    def drawers(z,w,count):
        box(-4.416,.729,z,.324,.338,w,'walnut',.005)
        box(-4.415,.903,z,.342,.016,w+.016,'oak',.003)
        box(-4.252,.726,z,.008,.301,w-.035,ink)
        pitch=(w-.037)/count
        for col in range(count):
            for row in range(2):
                zz=z+(col-(count-1)*.5)*pitch
                yy=.652+.149*row
                box(-4.24,yy,zz,.021,.143,pitch-.006,'wood',.003)
                plate(-4.229,yy+.021,zz,.091)
                for s in (-1,1):
                    box(-4.222,yy-.032,zz+.037*s,.016,.01,.01,patina)
                box(-4.212,yy-.032,zz,.008,.012,.084,patina,.002)
    drawers(1.871,.902,4)
    archive(2.593,.429,base,.166,slate)
    archive(2.616,.385,base+.166,.138,flax)

    # Open pine crates of vinyl sleeves. The front LP sits half out of its
    # inner sleeve, with a pressed ring and a paper centre label.
    for i,z in enumerate((3.14,3.57,4.0)):
        box(-4.414,.572,z,.35,.024,.385,'walnut')
        for s in (-1,1):
            box(-4.414,.678,z+s*.181,.341,.212,.021,'oak')
        box(-4.575,.695,z,.024,.239,.347,'wood')
        for yy in (.611,.682):
            box(-4.246,yy,z,.019,.062,.386,'wood',.002)
            for s in (-1,1):
                disc(-4.236,yy,z+s*.181,.004,.003,'steel',8)
        covers = ('#a47e4f','#e1d4bb','#425b62','#bb5c3c','#35383e','#cab38a')
        for j in range(13):
            height=.302+.014*sin(5*j+i)
            box(-4.549+j*.02,.584+height/2,z,.016,height,.315,covers[(j+i)%6])
        disc(-4.286,.735,z,.15,.005,ink,40)
        disc(-4.283,.735,z,.135,.002,'#343338',40)
        disc(-4.281,.735,z,.132,.002,ink,40)
        disc(-4.279,.735,z,.054,.002,('#cf562f','#d4ae5d','#518286')[i],24)
        disc(-4.277,.735,z,.007,.002,'cream',12)
        plate(-4.236,.65,z)

    # Raised twin-lens camera with knurled collars and a separate lens hood.
    def camera(z):
        x=-4.445
        box(x,crown+.119,z,.135,.238,.152,ink,.008)
        box(x,crown+.239,z,.14,.018,.153,'aluminum',.003)
        box(x,crown+.259,z,.104,.023,.121,'black',.004)
        box(x,crown+.012,z,.145,.018,.157,'steel',.003)
        box(x+.067,crown+.121,z,.014,.199,.125,'graphite',.004)
        for i in range(2):
            y=crown+.075+i*.098
            for off,r,d,m in ((.081,.047,.019,'aluminum'),(.099,.044,.021,'black'),
                              (.115,.042,.011,'steel'),(.125,.043,.011,'rubber'),
                              (.132,.033,.006,'aluminum'),(.136,.03,.004,'black'),
                              (.139,.024,.003,glass)):
                disc(x+off,y,z,r,d,m,22)
            disc(x+.141,y+.009,z+.008,.004,.001,'#719694',10)
        for s in (-1,1):
            rod((x,crown+.126,z+s*.068),(x,crown+.126,z+s*.096),.032,'steel',18)
        box(x+.075,crown+.224,z,.005,.015,.088,'cream')
        box(x+.078,crown+.224,z,.002,.006,.052,ink)
    camera(.258)
    for z,hgt in ((.514,.146),(.665,.103)):
        cyl(-4.364,crown+hgt*.5,z,.055,hgt,'graphite',24)
        for j in range(3):
            cyl(-4.364,crown+hgt-.025*j-.005,z,.057,.009,
                ('rubber','aluminum','black')[j],24)
        cyl(-4.364,crown+hgt+.001,z,.045,.003,glass,20)

    # A framed, cut-paper sunset on the coast. Positive X is toward the viewer.
    z=1.046
    box(-4.483,crown+.148,z,.042,.296,.403,'walnut',.006)
    box(-4.461,crown+.148,z,.004,.265,.373,'cream')
    box(-4.458,crown+.148,z,.003,.219,.326,'#deb589')
    disc(-4.455,crown+.196,z+.057,.042,.002,'#c86d45',30)
    for i,(m,ridge) in enumerate((('#536e73',[.141,.192,.131,.158,.113,.129]),
                                  ('#28434c',[.16,.126,.105,.131,.105,.152]))):
        x=-4.453+.001*i
        vs=[(x,crown+y,z-.163+.0652*k) for k,h in enumerate(ridge) for y in (.039,h)]
        push(m,vs,[(2*j,2*j+1,2*j+3,2*j+2) for j in range(5)])
    box(-4.45,crown+.073,z,.002,.069,.326,'#587d84')
    for j in range(3):
        box(-4.448,crown+.096-.014*j,z+.064+.007*j,.001,.003,.081-.016*j,'#efbc8b')

    # Antique armillary sphere. Inclined nested hoops use rectangular wire
    # sections, with each continuous ring modelled as a single closed strip.
    x,y,z=-4.399,crown+.219,1.864
    cyl(x,crown+.011,z,.119,.022,'walnut',32,.108)
    cyl(x,crown+.029,z,.097,.014,patina,28,.062)
    cyl(x,crown+.059,z,.038,.056,'brass',20,.018)
    for radius,tilt,az,m in ((.152,pi/2,0,patina),(.134,pi/2-.51,.69,'brass'),
                            (.118,.32,0,'brass'),(.089,-.45,1.57,'aluminum')):
        vs,fs=[],[]
        for i in range(36):
            t=i*pi/18
            for dr,h in ((-.003,-.006),(.003,-.006),(.003,.006),(-.003,.006)):
                r0=radius+dr
                u=r0*sin(t)*cos(tilt)-h*sin(tilt)
                v=r0*cos(t)
                vs.append((x+cos(az)*u+sin(az)*v,y+r0*sin(t)*sin(tilt)+h*cos(tilt),
                           z-sin(az)*u+cos(az)*v))
            a=i*4
            b=(i+1)%36*4
            for k in range(4):
                l=(k+1)%4
                fs.append((a+k,b+k,b+l,a+l))
        push(m,vs,fs)
    rod((x,y-.144,z-.056),(x,y+.144,z+.056),.004,patina)
    ell(x,y,z,.041,.041,.041,patina)

    # A glazed planter and small jade plant with ridged, tapering leaves.
    x,z=-4.404,2.541
    cyl(x,crown+.065,z,.076,.13,'ceramic',30,.107)
    cyl(x,crown+.132,z,.111,.016,'ceramic',30)
    cyl(x,crown+.141,z,.1,.006,'#382d20',24)
    for i in range(19):
        a=i*2.4
        length=.15-.004*i
        high=.077+.008*i
        vs,fs=[],[]
        for j in range(6):
            t=j/5
            reach=.014+length*t
            yy=crown+.144+high*t+.041*sin(pi*t)
            for s in (-1,0,1):
                side=s*(.0006+.035*sin(pi*t)**.8)
                vs.append((x+reach*cos(a)-side*sin(a),yy+abs(side)*.43,z+reach*sin(a)+side*cos(a)))
            if j:
                q=3*j
                fs.extend([(q-3,q-2,q+1,q),(q-2,q-1,q+2,q+1)])
        push(('#416944','#486949','#57834b','#759458')[i%4],vs,fs,True)
        push('#68854c',[(px,py-.001,pz) for px,py,pz in vs],[f[::-1] for f in fs],True)

    # Walnut mantel clock. Recessed dial, minute track and brass hands.
    x,y,z=-4.448,crown+.191,3.316
    box(x,crown+.022,z,.164,.044,.376,'walnut',.006)
    box(x,crown+.049,z,.147,.016,.33,'oak',.004)
    disc(x,y,z,.154,.117,'walnut',36)
    disc(x+.062,y,z,.146,.013,patina,36)
    disc(x+.069,y,z,.131,.005,'cream',36)
    for i in range(60):
        a=i*pi/30
        major=i%5==0
        box(x+.073,y+.116*cos(a),z+.116*sin(a),.002,.017 if major else .006,
            .005 if major else .0015,'graphite',(0),(a,0,0))
    for a,l,r in ((-1.0,.067,.005),(.99,.101,.003)):
        rod((x+.076,y,z),(x+.076,y+l*cos(a),z+l*sin(a)),r,ink,8)
    disc(x+.08,y,z,.009,.007,patina)

    # Leather field case with a sprung handle and paired brass hasps.
    x,z=-4.397,3.985
    box(x,crown+.092,z,.195,.184,.351,'leather',.009)
    box(x,crown+.19,z,.201,.058,.361,'walnut',.009)
    for s in (-1,1):
        box(x+.102,crown+.163,z+.113*s,.009,.064,.032,patina,.002)
        box(x+.108,crown+.157,z+.113*s,.009,.023,.017,'steel')
        box(x,crown+.228,z+.067*s,.029,.023,.029,patina,.003)
    rod((x,crown+.238,z-.067),(x,crown+.238,z+.067),.014,'leather',16)


build_collections()
