baked=[]
parts=[]
for (zone,bake),(vs,fs,mi,smooth,uv,names) in geo.items():
    name=zone+('_GI' if bake else '_detail')
    mesh=bpy.data.meshes.new(name)
    mesh.from_pydata(vs,[],fs);mesh.update()
    for m in names:mesh.materials.append(mats[m])
    mesh.polygons.foreach_set('material_index',np.asarray(mi,dtype=np.int32))
    mesh.polygons.foreach_set('use_smooth',np.asarray(smooth,dtype=bool))
    layer=mesh.uv_layers.new(name='Grain')
    layer.data.foreach_set('uv',np.asarray(uv,dtype=np.float32).reshape(-1))
    if bake:mesh.uv_layers.new(name='Irradiance')
    obj=bpy.data.objects.new(name,mesh);scene.collection.objects.link(obj)
    obj['spot']=zone;obj['baked']=bake
    parts.append(obj)
    if bake:baked.append(obj)
print('Parts:',len(parts),'Baked:',len(baked),'Triangles:',sum(len(x.data.loop_triangles) for x in parts),flush=True)
def select(objects):
    for ob in list(bpy.context.selected_objects):ob.select_set(False)
    bpy.context.view_layer.objects.active=objects[0]
    for ob in objects:ob.select_set(True)
bpy.context.view_layer.update()
if '--person' in args:
    select(parts)
    bpy.ops.export_scene.gltf(filepath=str(OUT/'person.glb'),export_format='GLB',use_selection=True,
            export_extras=True,export_texcoords=True,export_normals=True,export_yup=True,export_materials='EXPORT')
    bpy.context.preferences.filepaths.save_version=0
    bpy.ops.wm.save_as_mainfile(filepath=str(OUT/'person.blend'),compress=True)
    sys.exit(0)
select(baked)
for ob in baked:ob.data.uv_layers.active_index=1
bpy.ops.object.mode_set(mode='EDIT')
bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.uv.smart_project(angle_limit=.82,island_margin=.0025,margin_method='FRACTION',correct_aspect=False,scale_to_bounds=False)
bpy.ops.object.mode_set(mode='OBJECT')
for ob in baked:
    ob.data.uv_layers['Grain'].active_render=True
    ob.data.uv_layers.active_index=0
print('Lightmap UV created',flush=True)
# Keep web PBR textures separate so the same image is shared by all matching surfaces.
select(parts)
bpy.ops.export_scene.gltf(filepath=str(OUT/'studio.glb'),export_format='GLB',use_selection=True,
        export_extras=True,export_texcoords=True,export_normals=True,export_yup=True,export_materials='EXPORT')
if '--model-only' in args:sys.exit(0)
for name in ('oak','wood','floor','walnut'):
    m=mats[name];tree=m.node_tree
    bs=tree.nodes['Principled BSDF']
    def tex(kind,space):
        n=tree.nodes.new('ShaderNodeTexImage')
        n.image=bpy.data.images.load(str(TEX/(('floor' if name=='floor' else 'oak')+'-'+kind+'.webp')),check_existing=True)
        n.image.colorspace_settings.name=space
        coord=tree.nodes.new('ShaderNodeUVMap');coord.uv_map='Grain'
        tree.links.new(coord.outputs[0],n.inputs[0]);return n
    diff=tex('color','sRGB');rough=tex('rough','Non-Color');nor=tex('normal','Non-Color')
    bump=tree.nodes.new('ShaderNodeNormalMap');bump.uv_map='Grain';bump.inputs[0].default_value=.72
    tree.links.new(nor.outputs[0],bump.inputs[1]);tree.links.new(bump.outputs[0],bs.inputs['Normal'])
    tree.links.new(rough.outputs[0],bs.inputs['Roughness'])
    tone=tree.nodes.new('ShaderNodeMixRGB')
    tone.blend_type='MULTIPLY';tone.inputs[0].default_value=1.
    tone.inputs[2].default_value=(.44,.35,.28,1) if name=='walnut' else (1.,.95,.91,1.)
    tree.links.new(diff.outputs[0],tone.inputs[1]);tree.links.new(tone.outputs[0],bs.inputs['Base Color'])
# Bake geometry, soft shadows, indirect colour and interior bounce to the second UV set.
select(baked)
size=1024 if draft else 3072
atlas=bpy.data.images.new('Room radiance',width=size,height=size,alpha=False,float_buffer=True,is_data=True)
for ob in baked:
    ob.data.uv_layers.active_index=1
    ob.data.uv_layers['Irradiance'].active_render=True
for m in mats.values():
    nodes=m.node_tree.nodes
    for n in nodes:n.select=False
    dest=nodes.new('ShaderNodeTexImage');dest.image=atlas;dest.select=True;nodes.active=dest
scene.cycles.samples=5 if draft else 96
print('Bake starting',time.ctime(),flush=True)
bpy.ops.object.bake(type='DIFFUSE',pass_filter={'DIRECT','INDIRECT'},margin_type='EXTEND',margin=5 if draft else 8,use_clear=True,target='IMAGE_TEXTURES',uv_layer='Irradiance')
buf=np.empty(size*size*4,dtype=np.float32)
atlas.pixels.foreach_get(buf);pixels=buf.reshape(size,size,4)
colors=pixels[:,:,:3]
print('Irradiance percentiles:',np.percentile(colors,[20,40,60,80,95,99,100]),flush=True)
# The web runtime reverses this limited-range transfer with SRGBColorSpace and a 3x light multiplier.
c=np.clip(colors/3.,0,1)
pixels[:,:,:3]=np.where(c<.0031308,c*12.92,1.055*c**(1/2.4)-.055)
pixels[:,:,3]=1.
packed=bpy.data.images.new('Packed lightmap',width=size,height=size,alpha=False,is_data=True)
packed.pixels.foreach_set(buf);packed.filepath_raw=str(OUT/'irradiance.png');packed.file_format='PNG';packed.save()
for ob in baked:
    ob.data.uv_layers.active_index=0
    ob.data.uv_layers['Grain'].active_render=True
for mat in mats.values():
    for node in list(mat.node_tree.nodes):
        if node.type=='TEX_IMAGE' and node.image==atlas:mat.node_tree.nodes.remove(node)
bpy.data.images.remove(atlas)
load('artwork.py')
bpy.ops.file.pack_all()
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(OUT/'studio.blend'),compress=True)
print('Scene complete',time.ctime(),flush=True)
