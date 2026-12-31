# Artwork is packed into the .blend but generated at run time on the web.
# A camera-ray-only environment retains the illumination of the baked room.
def studio_artwork():
    printdir=OUT/'prints'
    if (printdir/'volumes.json').exists():
        # An editable snapshot of the live shelf. The browser uses the post
        # index and rebuilds only the volumes when the blog changes.
        import json
        material('volumes','#f4e7d8',.64)
        library=bpy.data.collections.new('Published articles')
        scene.collection.children.link(library)
        for book in json.loads((printdir/'volumes.json').read_text()):
            mesh=bpy.data.meshes.new(book['key'])
            points=np.asarray(book['coords']).reshape(-1,3)
            faces=np.asarray(book['tri'],dtype=np.int32).reshape(-1,3)
            mesh.from_pydata([xyz(p) for p in points],[],faces.tolist())
            mesh.update()
            mesh.materials.append(mats['volumes'])
            uv=np.asarray(book['uv'],dtype=np.float32).reshape(-1,2)
            mesh.uv_layers.new(name='Cloth').data.foreach_set('uv',uv[faces].reshape(-1))
            obj=bpy.data.objects.new(book['key']+' '+book['name'],mesh)
            library.objects.link(obj)
            obj['urlKey']=book['key']
        cam=bpy.data.objects.new('Library view',bpy.data.cameras.new('Library'))
        scene.collection.objects.link(cam);cam.location=xyz((-.23,1.57,2.12))
        cam.rotation_euler=(Vector(xyz((-4.2,1.48,2.12)))-cam.location).to_track_quat('-Z','Y').to_euler()
        cam.data.lens=27
    uploads=SRC.parent.parent/'assets'/'uploads'/'2026'
    stills={'photo0':uploads/'06/covers/海门回声-一个寂静的生日夜晚.thumb.webp',
            'photo1':uploads/'12/ultracache-architecture/figure-01.thumb.webp',
            'photo2':uploads/'09/dsh-desktop-cover.thumb.webp'}
    stills['shelfPhoto']=stills['photo0']
    for name,m in mats.items():
        path=stills.get(name,printdir/(name+'.png'))
        if not path.exists():continue
        tree=m.node_tree
        bs=tree.nodes['Principled BSDF']
        tex=tree.nodes.new('ShaderNodeTexImage')
        tex.image=bpy.data.images.load(str(path),check_existing=True)
        tex.location=(-620,340)
        if name=='keyAtlas':tree.links.new(tex.outputs['Alpha'],bs.inputs['Alpha'])
        lit=name in ['monitor','terminal']
        if lit:
            tree.links.new(tex.outputs[0],bs.inputs['Emission Color'])
            bs.inputs['Emission Strength'].default_value=1.45
            bs.inputs['Roughness'].default_value=.29
        else:
            tree.links.new(tex.outputs[0],bs.inputs['Base Color'])
            bs.inputs['Roughness'].default_value=.53
    tree=scene.world.node_tree
    def node(name,x,y):
        n=tree.nodes.new('ShaderNode'+name);n.location=(x,y);return n
    tex=node('TexEnvironment',-420,560)
    tex.image=bpy.data.images.load(str(TEX/'coast.webp'))
    coord=node('TexCoord',-885,550)
    transform=node('Mapping',-675,550)
    transform.inputs['Rotation'].default_value=(.0,-.072,-pi*.49)
    path=node('LightPath',-20,930)
    bg=node('Background',-40,520)
    bg.inputs[1].default_value=1.35
    mix=node('MixShader',232,400)
    output=tree.nodes['World Output']
    output.location=(503,400)
    for o,i in [(coord.outputs['Generated'],transform.inputs[0]),(transform.outputs[0],tex.inputs[0]),
                (tex.outputs[0],bg.inputs[0]),(path.outputs['Is Camera Ray'],mix.inputs[0]),
                (tree.nodes['Background'].outputs[0],mix.inputs[1]),(bg.outputs[0],mix.inputs[2]),
                (mix.outputs[0],output.inputs[0])]:
        tree.links.new(o,i)
    for screen in bpy.data.screens:
        for area in screen.areas:
            if area.type=='VIEW_3D':
                space=area.spaces.active
                space.region_3d.view_perspective='CAMERA'
                space.overlay.show_overlays=False
                space.shading.color_type='MATERIAL'
    scene.view_settings.exposure=.6
    scene.cycles.samples=48
studio_artwork()
