def build_shell():
    spot('shell')
    box(0,-.062,1.10,9.8,.124,9.35,'floor')
    box(0,3.762,1.1,9.8,.124,9.32,'plaster')
    box(-4.88,1.85,1,.16,3.7,9.5,'walnut')
    box(0,1.85,5.63,9.87,3.7,.16,'plaster')
    box(-2.553,1.85,-3.48,4.508,3.7,.16,'plaster')
    box(2.24,.46,-3.48,5.1,.92,.16,'plaster')
    box(2.24,3.50,-3.48,5.1,.41,.16,'plaster')
    box(4.88,.46,-.12,.16,.92,6.56,'plaster')
    box(4.88,3.50,-.12,.16,.41,6.6,'plaster')
    box(4.88,1.85,4.38,.16,3.7,2.67,'plaster')
    box(0,.063,-3.38,9.6,.126,.04,'walnut',.005)
    box(4.785,.063,1.0,.035,.126,9,'walnut')
    box(-4.746,.063,1,.082,.126,9,'walnut')
    for i in range(102):box(-4.77,1.91,-3.28+i*.087,.067,3.56,.055,'wood',.004)
    for i in range(6):
        box(0,3.62,-3.0+i*1.58,9.6,.16,.095,'trim',.006)
        box(0,3.54,-3.0+i*1.58,9.6,.02,.12,'graphite')
    for i in range(4):
        z=1.21+i*.48
        box(-2.34,3.657,z,3.94,.069,.036,'steel')
    spot('frame')
    def win(a,z,w,n,side=False):
        def bit(u,y,k,du,dy,dk,m,b=0):
            if side:box(a-k,y,z+u,dk,dy,du,m,b)
            else:box(a+u,y,z+k,du,dy,dk,m,b)
        bit(w/2,.91,.023,w+.11,.058,.39,'wood',.006)
        bit(w/2,.883,.027,w+.08,.053,.222,'walnut')
        for y in [.967,3.27]:bit(w/2,y,0,w,.064,.16,'trim',.003)
        for i in range(n+1):
            bit(w*i/n,2.121,0,.068,2.39,.125,'trim',.004)
            bit(w*i/n,2.121,.07,.032,2.39,.018,'black',.002)
            bit(w*i/n-.03,2.121,.045,.009,2.31,.04,'aluminum')
        bit(w/2,3.27,.12,w,.079,.13,'paint',.004)
        for i in range(10):
            bit(w/2,3.194-i*.04,.111,w,.009,.083,'cream')
        for i in range(n):
            for k in [.19,.81]:
                bit(w*(i+k)/n,3.028,.154,.004,.451,.005,'trim')
    win(-.30,-3.385,5.03,3);win(4.737,-3.385,6.48,4,True)
    box(4.75,1.84,-3.396,.16,3.68,.168,'steel')
    box(-.336,1.85,-3.322,.092,3.7,.173,'walnut')
    spot('shell')
    for i in range(2):
        x=-1.73+.91*i
        box(x,.4,-3,.88,.73,.62,'walnut',.006)
        for j in range(3):
            box(x,.175+j*.26,-2.672,.903,.252,.061,'oak',.004)
            box(x,.23+j*.26,-2.626,.24,.022,.031,'trim',.004)
    box(-1.278,.858,-3,1.87,.051,.788,'oak',.007)
    spot('about')
    box(-1.29,2.015,-3.34,1.79,1.56,.086,'wood',.012)
    box(-1.29,2.015,-3.286,1.74,1.51,.026,'board',.003)
    flat('pinboard',-1.29,2.015,-3.268,1.72,1.48)
    for j in range(3):
        x=-1.82+.516*j
        box(x,1.562,-3.25,.432,.401,.011,'paper')
        flat('photo'+str(j),x,1.594,-3.24,.391,.282)
        ell(x,1.74,-3.231,.013,.013,.011,'#b1472d')
    spot('shell')
    box(-2.03,3.392,-1.66,4.6,.043,.048,'black')
    for i in range(4):
        x=-4.1+i*1.19
        cyl(x,3.315,-1.66,.015,.141,'steel',12)
        rod((x,3.28,-1.606),(x,3.11,-1.772),.072,'black',24)
        rod((x,3.119,-1.764),(x,3.106,-1.778),.059,'light',24)
    for x in [-.03,2.063]:cyl(x,3.31,-.73,.005,.792,'steel',8)
    box(1.016,2.91,-.73,2.39,.058,.107,'black',.009)
    box(1.016,2.88,-.73,2.35,.008,.083,'light')
    # Working light and window highlights. Soft bounce from the seaward side.
    place_lamp('October sun',(5.56,5.65,-6.85),(-1.3,0,.13),5.3,.078,'#ffe1b6',True)
    place_lamp('Sea window',(2.3,2.36,-3.59),(-1.3,1,1),310,4.6,'#dfedff')
    place_lamp('East window',(5.1,2.21,-.41),(-1,.4,.72),250,4.6,'#ebf4ff')
    place_lamp('Linear pendant',(1.1,2.84,-.72),(1.1,0,-.7),31,1.3,'#fff3d7')
    place_lamp('Reading lamp',(.119,1.34,-1.24),(.21,.78,-1.01),7,.199,'#ffd285')
    place_lamp('Cabinet',(-2.61,2.98,-1.775),(-2.51,1.4,-2.56),13,.48,'#ffddb0')
    place_lamp('Shelf',(-3.99,2.98,-1.775),(-4,1.18,-2.97),19,.52,'#ffe3b8')
    place_lamp('Board',(-1.48,2.98,-1.78),(-1.3,1.72,-3.32),13,.54,'#ffefd8')
    scene.world=bpy.data.worlds.new('Atlantic daylight')
    scene.world.use_nodes=True
    bg=scene.world.node_tree.nodes['Background']
    bg.inputs[0].default_value=(.67,.81,.96,1)
    bg.inputs[1].default_value=1.53
    cam=bpy.data.objects.new('Standing at the entrance',bpy.data.cameras.new('Lens'))
    scene.collection.objects.link(cam);scene.camera=cam
    cam.location=xyz((-.48,1.72,4.78))
    cam.rotation_euler=(Vector(xyz((.01,1.34,-1.18)))-cam.location).to_track_quat('-Z','Y').to_euler()
    cam.data.lens=24.45
build_shell()
