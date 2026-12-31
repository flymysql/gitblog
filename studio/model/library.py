"""West-wall library. Keep the fifteen book bays empty for the live catalogue."""

def make_library():
    spot('library')
    bays=(.60,2.12,3.64)
    decks=(.56,1.,1.44,1.88,2.32,2.76)
    bronze=material('antique bronze','#795634',.38,.64)
    gold=material('polished brass','#d4a362',.25,.77)
    dark=material('cabinet reveal','#37271e',.64)

    # The flush back is fixed on battens against the wall panelling.
    for y in (.25,1.46,2.69):
        box(-4.676,y,2.12,.118,.09,4.57,'walnut')
    box(-4.62,1.42,2.12,.03,2.68,4.62,'walnut',.002)
    box(-4.4475,.044,2.12,.375,.088,4.556,dark,.004)
    box(-4.4025,.093,2.12,.405,.04,4.62,'walnut',.004)
    box(-4.202,.096,2.12,.012,.006,4.606,bronze)
    for z in (-.16,1.36,2.88,4.40):
        box(-4.4025,1.4365,z,.405,2.647,.06,'walnut',.004)
        # Fine maple-like edging and a narrow brass string in the stile.
        for dz in (-.021,.021):
            box(-4.199,1.429,z+dz,.003,2.602,.005,'wood')
        box(-4.199,1.429,z,.003,2.602,.0025,bronze)
        for y in (.144,2.69):
            box(-4.194,y,z,.014,.055,.058,'walnut',.003)
            rod((-4.187,y,z),(-4.184,y,z),.008,'brass',12)
    for i,z in enumerate(bays):
        for y in decks:
            box(-4.4025,y-.020,z,.405,.04,1.46,'walnut',.003)
            box(-4.199,y-.021,z,.003,.008,1.448,'wood')
            box(-4.198,y-.014,z,.004,.002,1.448,bronze)
        # Recessed warm diffusers wash each back panel. The fixtures are
        # confined to the rear 24 mm below the upper board in each bay.
        for y in decks[1:]:
            box(-4.593,y-.044,z,.024,.008,1.421,bronze)
            box(-4.594,y-.049,z,.016,.003,1.399,'glow')
        box(-4.424,.3165,z,.362,.407,1.46,dark)

        # Six fielded doors, grooved surrounds and cast drop pulls.
        for s in (-1,1):
            dz=z+s*.365
            box(-4.229,.316,dz,.026,.396,.720,'walnut',.003)
            box(-4.213,.316,dz,.008,.277,.589,'wood',.003)
            for k in (-1,1):
                box(-4.207,.316,dz+k*.33,.018,.392,.058,'walnut',.003)
                box(-4.207,.316+k*.17,dz,.018,.052,.602,'walnut',.003)
                box(-4.206,.316,dz+k*.297,.007,.287,.009,'oak')
                box(-4.206,.316+k*.141,dz,.007,.006,.591,'oak')
            handle=z+s*.054
            for y in (.295,.39):
                rod((-4.199,y,handle),(-4.19,y,handle),.017,bronze,16)
                rod((-4.19,y,handle),(-4.165,y,handle),.008,'brass',12,.006)
            cyl(-4.165,.3425,handle,.0075,.119,gold,12)
            for y in (.283,.402):
                cyl(-4.165,y,handle,.01,.008,bronze,12)

        # Hinged picture light, with ribbed end caps on a brass barrel.
        for s in (-1,1):
            a=z+s*.266
            rod((-4.189,2.808,a),(-4.174,2.808,a),.033,bronze,20)
            rod((-4.174,2.808,a),(-4.158,2.808,a),.023,gold,16,.015)
            rod((-4.158,2.808,a),(-4.06,2.866,a),.009,'brass',12)
            rod((-4.06,2.866,a),(-3.931,2.785,a),.009,'brass',12)
            for x,y in ((-4.06,2.866),(-3.931,2.785)):
                rod((x,y,a-.016),(x,y,a+.016),.016,bronze,16)
                rod((x,y,a-.019),(x,y,a+.019),.009,gold,12)
            rod((-3.931,2.785,a),(-3.923,2.74,a),.01,'brass')
        rod((-3.923,2.738,z-.402),(-3.923,2.738,z+.402),.044,'brass',24)
        for s in (-1,1):
            for t,r,m in ((.371,.045,gold),(.394,.047,bronze),(.402,.045,gold),(.41,.032,bronze)):
                rod((-3.923,2.738,z+s*(t-.004)),(-3.923,2.738,z+s*(t+.004)),r,m,20)
        box(-3.940,2.699,z,.044,.009,.731,'light',.002,(0,0,-.42))
        lamp=place_lamp('Library picture light '+str(i+1),(-3.957,2.678,z),
                        (-4.36,1.58,z),7.2,.74,'#ffce89')
        lamp.data.shape='RECTANGLE'
        lamp.data.size_y=.055

    # Continuous stepped crown, projecting just past the end pilasters.
    for x,y,w,h,d,m in (
        (-4.401,2.772,.462,.024,4.665,'wood'),
        (-4.410,2.818,.446,.068,4.638,'walnut'),
        (-4.403,2.860,.462,.016,4.669,bronze),
        (-4.395,2.883,.483,.030,4.692,'walnut'),
        (-4.386,2.906,.506,.016,4.718,'wood'),
        (-4.379,2.931,.524,.034,4.74,'walnut')):
        box(x,y,2.12,w,h,d,m,.004)

make_library()
