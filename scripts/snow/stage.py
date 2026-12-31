# 雪だるまの日かげ取りの広場の台と、動かせる建物を作る：形・色 → 建物ごとの影の判定表 → 空の光の焼き込み → GLB。
# Blender 4.5・画面なしで実行する（動かし方は README.md）。影の表と、軽くする前の GLB は out/ に、光の画像は public/snow/ に出る
#   色は頂点に、空の光（青い影の側）は1枚の画像に持たせる。太陽だけはブラウザで動かす
import bpy,bmesh,math,random,json,os,sys,time
from mathutils import Vector
from mathutils.bvhtree import BVHTree
HERE=os.path.dirname(os.path.abspath(__file__)); OUT=os.path.join(HERE,'out'); PUB=os.path.join(HERE,'..','..','public','snow'); os.makedirs(OUT,exist_ok=True); random.seed(11)
SPP=int(sys.argv[sys.argv.index('--')+1]) if '--' in sys.argv else 32
bpy.ops.wm.read_factory_settings(use_empty=True); sc=bpy.context.scene
LAYOUT=dict(tower=(-2,2),houseA=(-2,0),houseB=(2,2),houseC=(-2,-2),shop=(1,0),treeL=(2,-1),treeM=(3,0),treeS=(0,-3))
lin=lambda c:tuple(pow(int(c[i:i+2],16)/255,2.2) for i in (0,2,4))
SNOW,SNOW2='F6F9FF','E9F1FC'; THIN=[] # 影の判定に入れない細い飾り
CUR='base'
def put(o,c,var=0.,bev=0,seg=2,glow=False):
    o['grp']=CUR
    o['c']=lin(c); o['v']=var; o['glow']=glow
    if bev: b=o.modifiers.new('b','BEVEL'); b.width=bev; b.segments=seg; b.limit_method='ANGLE'
    return o
def box(p,s,c,b=.02,rz=0.,var=0.,glow=False,rx=0.,ry=0.):
    bpy.ops.mesh.primitive_cube_add(size=1,location=p); o=bpy.context.object; o.scale=s; bpy.ops.object.transform_apply(location=False,rotation=False,scale=True); o.rotation_euler=(rx,ry,rz); return put(o,c,var,b,2,glow)
def cone(p,r,r2,h,c,v=28,b=0.,rot=(0,0,0),glow=False,var=0.):
    bpy.ops.mesh.primitive_cone_add(vertices=v,radius1=r,radius2=r2,depth=h,location=p,rotation=rot); return put(bpy.context.object,c,var,b,2,glow)
def cyl(p,r,h,c,v=28,b=0.,rot=(0,0,0),glow=False): return cone(p,r,r,h,c,v,b,rot,glow)
def ball(p,r,c,s=(1,1,1),seg=20,glow=False,lump=0.):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=seg,ring_count=seg//2+2,radius=r,location=p); o=bpy.context.object
    if lump:
        for v in o.data.vertices: v.co*=1+lump*(math.sin(v.co.x*17/r*.2+p[0]*9)+math.sin(v.co.y*13/r*.2+p[1]*7)+math.sin(v.co.z*11/r*.2))/3
    o.scale=s; return put(o,c,0,0,2,glow)
def mesh(vs,fs,c,b=0.,p=(0,0,0),rz=0.):
    m=bpy.data.meshes.new('m'); m.from_pydata(vs,[],fs); bm=bmesh.new(); bm.from_mesh(m); bmesh.ops.recalc_face_normals(bm,faces=bm.faces); bm.to_mesh(m); bm.free(); o=bpy.data.objects.new('m',m); sc.collection.objects.link(o); o.location=p; o.rotation_euler=(0,0,rz); return put(o,c,0,b)
def gable(p,w,d,h,c,over=.07,th=.05,rz=0.,b=.012): # 切妻屋根
    W,D=w/2+over,d/2+over; k=h/(w/2); z0=-over*k
    prof=[(-W,z0),(0,h),(W,z0),(W,z0+th),(0,h+th*1.25),(-W,z0+th)]
    vs=[(x,y,z) for y in (-D,D) for x,z in prof]; n=6
    return mesh(vs,[tuple(range(n-1,-1,-1)),tuple(range(n,2*n))]+[(i,(i+1)%n,(i+1)%n+n,i+n) for i in range(n)],c,b,p,rz)
def house(xy,w,d,h,roofh,wall,roof,trim,rz,floors,chim=True):
    x,y=xy; R=lambda a,b:(x+a*math.cos(rz)-b*math.sin(rz),y+a*math.sin(rz)+b*math.cos(rz))
    box((x,y,h/2),(w,d,h),wall,.015,rz)
    mesh([(-w/2,s*d/2,0) for s in (-1,1)]+[(w/2,s*d/2,0) for s in (-1,1)]+[(0,s*d/2,roofh) for s in (-1,1)],[(0,2,4),(3,1,5),(0,4,5,1),(2,3,5,4),(0,1,3,2)],wall,0,(x,y,h),rz)
    gable((x,y,h+.0),w,d,roofh,roof,rz=rz); gable((x,y,h+.055),w*.93,d*1.0,roofh*.965,SNOW,.05,.075,rz,.03)
    for z in [h]: box((x,y,z-.02),(w+.05,d+.05,.05),trim,.01,rz)
    box((x,y,.05),(w+.06,d+.06,.12),'8F8A93',.015,rz)
    for s in (-1,1):           # 正面と裏（切妻の面）
        fx=lambda a,z,sy=0:(*R(a,s*(d/2+.012+sy)),z)
        if s<0: box(fx(0,.27),(.2,.04,.44),trim,.015,rz); ball(fx(.06,.27,.025),.016,'E9C268',seg=8); box(fx(0,.02,.07),(.28,.14,.05),SNOW,.02,rz)
        for f in range(floors):
            z=.62+f*.52 if s<0 else .4+f*.52
            if z>h-.12: break
            for a in ((-.18,.18) if w>.7 else (0,)):
                box(fx(a,z),(.17,.03,.24),trim,.008,rz); box(fx(a,z,.012),(.12,.03,.19),'FFD58A',0,rz,glow=True); box(fx(a,z,.02),(.014,.03,.19),trim,0,rz); box(fx(a,z,.02),(.12,.03,.014),trim,0,rz); box(fx(a,z-.14,.03),(.2,.06,.035),SNOW,.012,rz)
        cyl(fx(0,h+roofh*.42),.07,.03,trim,16,0,(math.radians(90),0,rz)); cyl(fx(0,h+roofh*.42,.008),.05,.03,'FFD58A',16,0,(math.radians(90),0,rz),True)
    if chim: cx,cy=R(w*.24,d*.18); box((cx,cy,h+roofh*.95),(.13,.13,.36),'A5563F',.01,rz); box((cx,cy,h+roofh*.95+.2),(.17,.17,.07),SNOW,.03,rz)
def tree(xy,h,r):
    x,y=xy; cyl((x,y,.12),.07,.26,'7A5236',12); n=4
    for i in range(n):
        z=.2+(h-.2)*i/n*.86; rr=r*(1-.2*i); hh=(h-.2)*.46*(1-.08*i); a=i*.4+x
        cone((x,y,z+hh/2),rr,.02,hh,['2F6B57','37785F','3F8567','499070'][i],14,.0,(0,0,a)); cone((x,y,z+hh*.66),rr*.60,.012,hh*.80,SNOW,11,.0,(0,0,a+.2))
    ball((x,y,h*.98),.045,'FFD66E',seg=8,glow=True)
# --- 台：木の丸い台と、日時計の輪（24の目盛り） ---
cyl((0,0,-.62),4.72,.5,'8A5A3A',96,.06); cyl((0,0,-.33),4.86,.12,'6E4429',96,.03); cyl((0,0,-.25),4.62,.1,'A97248',96,.02)
bpy.ops.mesh.primitive_torus_add(major_radius=4.62,minor_radius=.055,major_segments=96,minor_segments=8,location=(0,0,-.17)); put(bpy.context.object,'E2B45C')
for i in range(24):
    a=math.radians(i*15); L=.2 if i%6==0 else .11; box((4.62*math.cos(a),4.62*math.sin(a),-.13),(L,.05 if i%6==0 else .03,.05),'FFF1C9' if i%6==0 else 'F0D08A',.008,a)
cyl((0,0,-.12),4.3,.24,SNOW,96,.1)
for i in range(46):                                  # ふちの雪だまり
    a=i/46*math.tau+random.uniform(-.05,.05); q=random.uniform(3.98,4.14); r=random.uniform(.16,.34); ball((q*math.cos(a),q*math.sin(a),.0),r,random.choice((SNOW,SNOW2)),(1.2,1,random.uniform(.5,.85)),14)
CELLS=[(x,y) for x in range(-3,4) for y in range(-3,4) if x*x+y*y<=11]   # 建物も立てる、全部のマス
for x,y in CELLS: box((x,y,.0185),(.84,.84,.037),('D9C7B4','CDB9A8')[(x+y)%2],.022,random.uniform(-.03,.03),.05)
LAMP=(20,75,130,200,255,325)
for a in LAMP:                    # 街灯
    r=math.radians(a); x,y=3.9*math.cos(r),3.9*math.sin(r); cyl((x,y,.42),.022,.84,'3B4458',10); cyl((x,y,.03),.06,.08,'3B4458',12); ball((x,y,.9),.075,'FFDFA0',seg=12,glow=True); cone((x,y,.99),.095,.02,.06,'3B4458',12); ball((x,y,1.015),.06,SNOW,(1,1,.45),10)
def flags(a,b,n,sag):
    A,B=Vector(a),Vector(b); cols=('E2574C','F2B632','35A97C','3E8EDE','FFF4E4'); pt=lambda t:A.lerp(B,t)-Vector((0,0,sag*4*t*(1-t))); rz=math.atan2(B.y-A.y,B.x-A.x)
    for i in range(n):
        t=(i+.5)/n; p=pt(t); mesh([(-.075,0,0),(.075,0,0),(0,0,-.17),(-.075,.012,0),(.075,.012,0),(0,.012,-.17)],[(0,2,1),(3,4,5),(0,1,4,3),(1,2,5,4),(2,0,3,5)],cols[i%5],0,p,rz)
        q0,q1=pt(i/n),pt((i+1)/n); d=q1-q0; box((q0+q1)/2,(d.length,.012,.012),'5A4632',0,rz,ry=-math.asin(d.z/d.length))
for i,a in enumerate(LAMP):       # 街灯から街灯へ、旗を渡す
    b=LAMP[(i+1)%6]; P=lambda g:(3.9*math.cos(math.radians(g)),3.9*math.sin(math.radians(g)),.86); flags(P(a),P(b),9,.17)
for a,c,z in ((285,'E2574C',.2),(292,'3E8EDE',.15),(279,'F2B632',.13)): # 贈り物
    r=math.radians(a); x,y=3.85*math.cos(r),3.85*math.sin(r); box((x,y,z/2+.03),(z,z,z),c,.01,r+.4); box((x,y,z/2+.035),(z*1.02,z*.22,z*1.02),'FFF4E4',0,r+.4)
# --- 建物：それぞれ原点に作る（ブラウザで好きなマスに置く） ---
O=(0,0)
CUR='houseA'; house(O,.8,.78,2.35,.62,'E0715A','4B5C8A','FFF0DC',math.radians(90),4)
CUR='houseB'; house(O,.78,.8,1.95,.6,'F0B24A','8E4A62','FFF4E0',0,3)
CUR='houseC'; house(O,.8,.78,2.15,.62,'5FA7A0','B5563F','FFF0DC',math.radians(90),3)
CUR='shop'; house(O,.8,.8,1.4,.5,'F3DFC0','3F7F86','A5563F',0,1)
for i in range(6): box((-.31+i*.125,-.52,.56),(.125,.26,.03),('E2574C','FFF4E4')[i%2],.004,0,rx=math.radians(24))
CUR='tower'; box((0,0,1.55),(.72,.72,3.1),'B9604A',.02); box((0,0,.1),(.84,.84,.22),'8F8A93',.02)
for z in (1.0,2.05,3.1): box((0,0,z),(.8,.8,.08),'FFF0DC',.015)
box((0,0,3.42),(.76,.76,.58),'FFF0DC',.02); box((0,0,3.74),(.88,.88,.08),'8E4A62',.015); cone((0,0,4.18),.6,.02,.86,'4B5C8A',4,.01,(0,0,math.radians(45))); cone((0,0,4.3),.42,.012,.7,SNOW,4,.03,(0,0,math.radians(45))); ball((0,0,4.66),.06,'FFD66E',seg=10,glow=True)
for k in range(4):
    a=k*math.pi/2; dx,dy=math.cos(a),math.sin(a); rot=(0,math.radians(90),a)
    cyl((dx*.385,dy*.385,3.42),.25,.04,'E2B45C',28,.0,rot); cyl((dx*.40,dy*.40,3.42),.21,.04,'FFF9EC',28,.0,rot)
    for j in range(12):
        t=j*math.pi/6; u=.17*math.sin(t); box((dx*.423-dy*u,dy*.423+dx*u,3.42+.17*math.cos(t)),(.012,.018,.03 if j%3 else .045),'4A3340',0,a)
    for z in (.72,1.5,2.5):
        box((dx*.365,dy*.365,z),(.04,.2,.38),'FFF0DC',.01,a); box((dx*.38,dy*.38,z),(.03,.14,.32),'FFD58A',0,a,glow=True)
CUR='treeL'; tree(O,2.3,.44)
CUR='treeM'; tree(O,2.0,.42)
CUR='treeS'; tree(O,1.8,.4)
CUR='big'; tree(O,4.5,.62)        # 能力で伸びた、巨大なもみの木
TYPES=['tower','houseA','houseB','houseC','shop','treeL','treeM','treeS','big']
# --- 形を確定して、色を頂点に持たせる ---
bpy.ops.object.select_all(action='DESELECT'); ALL=[o for o in sc.objects if o.type=='MESH']
for o in ALL: o.select_set(True)
bpy.context.view_layer.objects.active=ALL[0]; bpy.ops.object.convert(target='MESH')
for o in ALL:
    at=o.data.color_attributes.new('Col','BYTE_COLOR','CORNER'); c,v=o['c'],o['v']; f=1+random.uniform(-v,v); col=[min(1,q*f) for q in c]+[1]
    for d in at.data: d.color=col
def join(L,name):
    bpy.ops.object.select_all(action='DESELECT')
    for o in L: o.select_set(True)
    bpy.context.view_layer.objects.active=L[0]; bpy.ops.object.join(); o=L[0]; o.name=name; o.data.name=name
    bpy.ops.object.transform_apply(location=True,rotation=True,scale=True); bpy.ops.object.shade_smooth_by_angle(angle=math.radians(38)); return o
info=[(o,o['grp'],bool(o['glow'])) for o in ALL]; S={}; G={}
for g in ['base']+TYPES:
    S[g]=join([o for o,k,l in info if k==g and not l],g); L=[o for o,k,l in info if k==g and l]
    if L: G[g]=join(L,'lamp_'+g)
# --- 影の判定表：建物ごとに、(マス−建物) のずれ × 太陽24方向 × 大きさ4つ。体の6点のうち、どこが影かをビットで持つ ---
EL=27; K=(.56,.78,1.,1.24); PTS=[(0,.14),(0,.34),(0,.56),(0,.78),(-.17,.3),(.17,.3)]; R=6; W=2*R+1; out=bytearray(); ce,se=math.cos(math.radians(EL)),math.sin(math.radians(EL)); t=time.time()
for g in TYPES:
    bm=bmesh.new(); bm.from_mesh(S[g].data); tr=BVHTree.FromBMesh(bm); bm.free(); hit=0
    for dx in range(-R,R+1):
        for dy in range(-R,R+1):
            for d in range(24):
                a=math.radians(d*15); ux,uy=math.cos(a),math.sin(a); near=-(dx*ux+dy*uy)>0 and abs(dx*uy-dy*ux)<1.15; u=Vector((ux*ce,uy*ce,se))
                for k in K:
                    m=0
                    if near and (dx or dy):
                        for i,(sd,z) in enumerate(PTS):
                            if tr.ray_cast(Vector((dx-uy*sd*k,dy+ux*sd*k,.05+z*k)),u,30)[0]: m|=1<<i
                    out.append(m); hit+=m>0
    print('SHADE',g,hit)
open(OUT+'/shade.bin','wb').write(out); json.dump(dict(el=EL,scale=K,points=PTS,cells=CELLS,types=TYPES,reach=R,layout=LAYOUT),open(OUT+'/shade.json','w'),separators=(',',':')); print('TABLE %dKB %.0fs'%(len(out)//1024,time.time()-t))
# --- 1枚の画像に全部の面を並べてから、建物ごとに分け直す ---
def vmat(n):
    m=bpy.data.materials.new(n); m.use_nodes=True; nt=m.node_tree; b=nt.nodes['Principled BSDF']; c=nt.nodes.new('ShaderNodeVertexColor'); c.layer_name='Col'; nt.links.new(c.outputs[0],b.inputs['Base Color']); b.inputs['Roughness'].default_value=1; return m
for g,o in S.items(): o.data.materials.clear(); o.data.materials.append(vmat(g))
one=S['base']; bpy.ops.object.select_all(action='DESELECT')
for o in S.values(): o.select_set(True)
bpy.context.view_layer.objects.active=one; bpy.ops.object.join()
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.smart_project(angle_limit=math.radians(66),island_margin=.0035); bpy.ops.mesh.separate(type='MATERIAL'); bpy.ops.object.mode_set(mode='OBJECT')
S={o.data.materials[0].name:o for o in sc.objects if o.type=='MESH' and not o.name.startswith('lamp_')}
for g,o in S.items(): o.name=g; o.data.name=g
assert set(S)==set(['base']+TYPES),S.keys()
# --- 空の光を焼き込む。建物は、白い雪の上に1棟ずつ離して置く（どこへ動かしてもおかしくないように） ---
N=1024; img=bpy.data.images.new('lm',N,N,float_buffer=True)
for m in [o.data.materials[0] for o in S.values()]: ti=m.node_tree.nodes.new('ShaderNodeTexImage'); ti.image=img; m.node_tree.nodes.active=ti
w=bpy.data.worlds.new('w'); sc.world=w; w.use_nodes=True; wn=w.node_tree; bg=wn.nodes['Background']; co=wn.nodes.new('ShaderNodeTexCoord'); se2=wn.nodes.new('ShaderNodeSeparateXYZ'); rp=wn.nodes.new('ShaderNodeValToRGB'); wn.links.new(co.outputs['Generated'],se2.inputs[0]); wn.links.new(se2.outputs[2],rp.inputs[0]); wn.links.new(rp.outputs[0],bg.inputs[0])
e=rp.color_ramp.elements; e[0].position=.0; e[0].color=(.80,.52,.55,1); e[1].position=.6; e[1].color=(.40,.60,1,1); bg.inputs[1].default_value=1.0
white=bpy.data.materials.new('white'); white.use_nodes=True; white.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value=(.85,.88,.95,1); floors=[]
for i,g in enumerate(TYPES):
    S[g].location=(20+i*14,0,0); bpy.ops.mesh.primitive_circle_add(vertices=24,radius=4,fill_type='NGON',location=(20+i*14,0,-.001)); f=bpy.context.object; f.data.materials.append(white); floors.append(f)
for l in G.values(): l.hide_render=True
sc.render.engine='CYCLES'; sc.cycles.device='CPU'; sc.cycles.samples=SPP; sc.cycles.max_bounces=3; t=time.time()
for i,g in enumerate(['base']+TYPES):
    bpy.ops.object.select_all(action='DESELECT'); S[g].select_set(True); bpy.context.view_layer.objects.active=S[g]; bpy.ops.object.bake(type='DIFFUSE',pass_filter={'DIRECT','INDIRECT'},margin=12,use_clear=i==0)
print('BAKE %.0fs'%(time.time()-t))
# 焼き込みのざらつきを取ってから保存する
sc.view_settings.view_transform='Standard'; sc.render.image_settings.file_format='JPEG'; sc.render.image_settings.quality=88
sc.use_nodes=True; cn=sc.node_tree; cn.nodes.clear(); a=cn.nodes.new('CompositorNodeImage'); a.image=img; b=cn.nodes.new('CompositorNodeDenoise'); b.use_hdr=True; c=cn.nodes.new('CompositorNodeComposite'); cn.links.new(a.outputs[0],b.inputs[0]); cn.links.new(b.outputs[0],c.inputs[0])
sc.render.resolution_x=sc.render.resolution_y=N; sc.render.resolution_percentage=100; sc.cycles.samples=1; bpy.ops.object.camera_add(); sc.camera=bpy.context.object; sc.render.filepath=PUB+'/light.jpg'; bpy.ops.render.render(write_still=True); sc.use_nodes=False
bpy.ops.object.select_all(action='DESELECT')
for o in S.values():
    o.location=(0,0,0); nt=o.data.materials[0].node_tree; nt.nodes.remove(nt.nodes.active); o.select_set(True)
lm=vmat('lamp')
for l in G.values(): l.hide_render=False; l.data.materials.clear(); l.data.materials.append(lm); l.select_set(True)
bpy.ops.export_scene.gltf(filepath=OUT+'/stage.raw.glb',export_format='GLB',use_selection=True,export_vertex_color='ACTIVE',export_all_vertex_colors=False,export_yup=True)
print('OK 三角形',{g:sum(len(p.vertices)-2 for p in o.data.polygons) for g,o in S.items()})
