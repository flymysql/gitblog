load('rack.py')
load('chair.py')
def objects():
    spot('tools')
    material('case','#28504e',.31,.30)
    x,z=2.246,-.981
    box(x,.791,z,.454,.021,.266,'rubber',.008)
    box(x,.864,z,.477,.136,.283,'case',.012)
    box(x,.936,z,.475,.009,.282,'black',.003)
    box(x,.965,z,.479,.056,.284,'case',.011)
    for dx in [-.154,.154]:
        box(x+dx,.928,z+.145,.046,.056,.012,'aluminum',.005)
        rod((x+dx-.026,.941,z+.154),(x+dx+.026,.941,z+.154),.006,'steel')
        box(x+dx,.913,z+.153,.028,.029,.007,'brass',.002)
    for dx in [-.086,.086]:
        box(x+dx,1.012,z,.019,.058,.023,'steel',.004)
        box(x+dx,.998,z,.045,.013,.038,'aluminum',.004)
    rod((x-.094,1.041,z),(x+.094,1.041,z),.015,'leather')
    box(x,.868,z+.146,.138,.037,.006,'aluminum',.002)
    for i in range(5):box(x-.049+i*.022,.868,z+.15,.009,.019,.003,'black')
    # Paper envelope, thread and seal beneath the reading light.
    spot('letters')
    x,z=-.126,-.981
    for i in range(4):
        box(x,.787+i*.005,z,.321,.0048,.188,'paper' if i%2 else '#d6c6a5',.001,(0,(i-3)*.054,0))
    for k in [-1,1]:rod((x+.16*k,.805,z-.078),(x,.805,z+.023),.0011,'#98815b')
    cyl(x,.807,z+.015,.027,.006,'#962910',36)
    cyl(x,.810,z+.015,.021,.003,'#af3f22',36)
    # Relief of the blog's paper plane on the sealing wax.
    pts=[(-.014,.002),(.012,-.013),(.005,.014),(-.003,.006),(-.007,.011),(-.006,.004),(-.014,.002)]
    for a,b in list(zip(pts,pts[1:]))+[(pts[1],pts[3]),(pts[1],pts[5])]:
        rod((x+a[0],.8116,z+.015+a[1]),(x+b[0],.8116,z+.015+b[1]),.00065,'#e5ab65',8)
    spot('notes')
    # Oak writing console with a leather-bound guest ledger and a brass pen.
    # Leave a full walking aisle along the three library bays.
    x,z=-1.394,.94
    for k in [-1,1]:
        for j in [-1,1]:
            rod((x+.683*k,.008,z+.307*j),(x+.612*k,.641,z+.258*j),.029,'walnut',20,.047)
            cyl(x+.683*k,.032,z+.307*j,.031,.051,'brass')
        box(x,.572,z+.255*k,1.275,.112,.032,'walnut',.006)
    box(x,.671,z,1.565,.073,.744,'walnut',.018)
    box(x,.711,z,1.41,.009,.632,'leather',.004)
    for i in range(3):
        box(x-.445,.745+i*.059,z-.055,.358,.059,.283,['board','walnut','graphite'][i],.005)
        box(x-.445,.745+i*.059,z-.05,.352,.046,.279,'cream')
    flat('calendar',x-.411,.999,z-.028,.30,.21)
    box(x-.411,.999,z-.04,.315,.218,.02,'walnut',.005)
    xx=x+.161
    for j in [-1,1]:
        a=xx+j*.161
        box(a,.729,z,.319,.029,.438,'#34251c',.01)
        box(a,.757,z,.309,.042,.422,'#d5c4a2',.006)
        box(a,.784,z,.307,.012,.417,'paper',.005,(0,0,j*-.033))
        for i in range(11):box(a,.791,z-.099+i*.023,.218,.0006,.001,'#aa997b',0,(0,0,j*-.033))
        box(a,.792,z-.143,.092,.0008,.004,'#91704d',0,(0,0,j*-.033))
    box(xx,.79,z,.012,.012,.432,'#9e3322')
    box(xx,.689,z+.381,.252,.067,.009,'brass',.003)
    flat('mailplate',xx,.69,z+.387,.238,.0595)
    rod((xx+.382,.73,z-.162),(xx+.415,.73,z+.073),.011,'black',20)
    rod((xx+.415,.73,z+.073),(xx+.422,.73,z+.117),.01,'brass',16,.001)
objects()
