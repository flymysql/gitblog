"""One leg, mirrored and articulated at the hip by the web camera rig."""
spot('stride')
material('blue denim','#233546',.89)
material('denim side seam','#655b49',.78)
material('suede','#7f4831',.76)
material('oiled toe','#693e2c',.48)
material('waxed laces','#d4ae7d',.73)
# Trouser leg, modelled with an oval cross-section and small ankle folds.
ring=[(.107,.057,.062,.003),(.128,.061,.065,.004),(.145,.067,.074,-.007),
      (.157,.064,.068,.004),(.179,.068,.071,.007),(.204,.06,.066,0),
      (.237,.065,.073,.003),(.282,.064,.073,.008),(.367,.072,.081,.007),
      (.436,.074,.085,-.009),(.467,.072,.083,-.016),(.495,.078,.084,-.022),
      (.534,.077,.087,-.013),(.663,.088,.092,0),(.835,.098,.112,.002),(.914,.10,.11,0),
      (.935,.098,.108,0),(.948,.088,.09,.002)]
v=[];f=[];n=32
for i,(y,rx,rz,z) in enumerate(ring):
    for j in range(n):
        a=j*pi*2/n
        v.append((rx*cos(a),y+.006*sin(a*3+i*.8),z+rz*sin(a)))
        if i:
            a0=(i-1)*n+j;b0=(i-1)*n+(j+1)%n
            f.append((a0,a0+n,b0+n,b0))
f.append(list(reversed(range(len(v)-n,len(v)))))
push('blue denim',v,f,True)
wire([(rx+.0005,y,z) for y,rx,rz,z in ring],.0014,'denim side seam')
# Laced leather shoe with a shaped toe and stitched welt.
def shoe(y,rx,rz,h,m):
    path=[];quads=[]
    for i,(rise,scale) in enumerate([(0,.94),(.12,1),(.48,1),(.78,.9),(.93,.68),(1,.16)]):
        for j in range(36):
            a=j*pi/18
            x=cos(a)*rx*scale*(1-.12*sin(a))
            z=-.062+sin(a)*rz*scale
            path.append((x,y+h*rise*(1+.28*sin(a)),z))
            if i:
                k=(i-1)*36+j;l=(i-1)*36+(j+1)%36
                quads.append((k,k+36,l+36,l))
    quads.extend([list(range(36)),list(reversed(range(180,216)))])
    push(m,path,quads,True)
shoe(.006,.061,.153,.028,'rubber')
shoe(.021,.062,.153,.017,'leather')
shoe(.031,.06,.151,.077,'suede')
ell(0,.092,.012,.053,.051,.076,'oiled toe')
for i in range(5):
    z=-.126+i*.019
    y=.097+i*.004
    for s in (-1,1):
        cyl(.024*s,y,z,.004,.002,'brass',10)
        rod((.024*s,y+.001,z),(-.022*s,y+.005,z+.018),.00175,'waxed laces',8)

spot('torso')
def cloth_tube(rings,m,fold=0):
    points=[];faces=[];n=88
    for i,(height,rx,rz) in enumerate(rings):
        for j in range(n):
            t=j*2*pi/n
            ripple=fold*(.50*sin(t*12+height*11)+.5*sin(t*9-height*7))
            points.append(((rx+ripple)*cos(t),height+.005*sin(t*5),(rz+ripple)*sin(t)))
            if i:
                a=(i-1)*n+j;b=(i-1)*n+(j+1)%n
                faces.append((a,a+n,b+n,b))
    faces.append(list(reversed(range(len(points)-n,len(points)))))
    push(m,points,faces,True)
cloth_tube([(.78,.16,.086),(.84,.189,.118),(.87,.193,.125),(.92,.192,.128),(1.,.176,.112)],'blue denim')
cloth_tube([(.89,.194,.136),(.903,.199,.14),(.928,.2,.143),(.95,.199,.142)],'rib_knit',.003)
cloth_tube([(.942,.2,.145),(.951,.21,.151),(.97,.218,.16),(.998,.205,.15),
            (1.016,.203,.151),(1.04,.205,.16),(1.081,.20,.151),(1.17,.194,.142),
            (1.28,.21,.149),(1.34,.216,.15),(1.39,.224,.143),(1.43,.208,.119),(1.46,.15,.087)],'pullover',.008)
for y in (.903,.929):
    cloth_tube([(y,.202,.145),(y+.003,.202,.145)],'seam_thread',.003)
