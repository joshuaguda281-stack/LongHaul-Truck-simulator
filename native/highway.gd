extends Node3D

var road
var side
var game
var signals = []
var chunks = {}
var last_chunk = -100
var materials = {}
var tree_meshes = []
var rng = RandomNumberGenerator.new()
var mobile = OS.has_feature("mobile")
var dry = false
var crossings = []

func paint(tint,texture=null):
	var key = str(tint)+str(texture)
	if not materials.has(key):
		var surface = StandardMaterial3D.new()
		surface.albedo_color = Color(tint)
		surface.albedo_texture = texture
		surface.roughness = 0.91
		surface.cull_mode = BaseMaterial3D.CULL_DISABLED
		materials[key] = surface
	return materials[key]

func block(parent,point,dimensions,tint):
	var item = MeshInstance3D.new()
	item.mesh = BoxMesh.new()
	item.mesh.size = dimensions
	item.material_override = paint(tint)
	parent.add_child(item)
	item.position = point
	return item

func batch(parent,geometry,transforms):
	if transforms.is_empty(): return
	var group = MultiMeshInstance3D.new()
	group.multimesh = MultiMesh.new()
	group.multimesh.transform_format = MultiMesh.TRANSFORM_3D
	group.multimesh.mesh = geometry
	group.multimesh.instance_count = transforms.size()
	for index in transforms.size(): group.multimesh.set_instance_transform(index,transforms[index])
	parent.add_child(group)

func build(owner_game):
	game = owner_game
	mobile = game.economy.low
	road = game.road
	side = game.side
	dry = game.route in [1,3,5,7]
	build_services()
	for index in 4:
		var model = load("res://models/acacia%d.glb" % index).instantiate()
		tree_meshes.append(model.find_children("*","MeshInstance3D")[0].mesh)
		model.free()
	for cross in road.junctions:
		var site = Node3D.new()
		add_child(site)
		site.position = road.position(cross)
		site.rotation.y = -atan(road.slope(cross))
		block(site,Vector3(0,-0.035,0),Vector3(168,.10,9),"505560")
		for sign_dir in [-1,1]:
			var vehicle = load("res://models/matatu.glb" if sign_dir==1 else "res://models/saloon.glb").instantiate()
			site.add_child(vehicle)
			vehicle.rotation.y = -sign_dir*PI*.5
			crossings.append([cross,sign_dir,vehicle])
			for plot in range(2):
				var shop = load("res://models/shops%d.glb" % ((plot+int(cross/10))%3)).instantiate()
				site.add_child(shop)
				shop.position = Vector3(20*sign_dir,-.1,(-16-plot*15)*sign_dir)
				shop.rotation.y = -sign_dir*PI*.5
				var fascia = Label3D.new()
				shop.add_child(fascia)
				fascia.text = ["KARIBU   •   CAFE","SAFARI   MOTORS"][plot] if game.route>=3 else ["ROADHOUSE","AUTO SERVICE"][plot]
				fascia.font = game.font
				fascia.pixel_size = .009
				fascia.font_size = 62
				fascia.outline_size = 0
				fascia.position = Vector3(0,3.15,3.02)
			var post = Node3D.new()
			site.add_child(post)
			post.rotation.y = 0 if sign_dir==1 else PI
			block(post,Vector3(side*2.5,.028,6),Vector3(4.85,.016,.37),"f7edda")
			block(post,Vector3(side*6.2,2.85,5),Vector3(.18,5.7,.18),"4b5860")
			block(post,Vector3(side*4.1,5.6,5),Vector3(4.4,.18,.18),"4b5860")
			block(post,Vector3(side*2.5,5.5,5),Vector3(.77,2.01,.36),"151a20")
			var lights = []
			for bulb in 3:
				var lamp = block(post,Vector3(side*2.5,4.91+bulb*.59,5.21),Vector3(.45,.45,.08),"252839")
				var light = paint(["41ff85","ffac11","ff2112"][bulb])
				light.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
				lights.append([lamp,light])
			signals.append([cross,lights])
	var marker = Node3D.new()
	add_child(marker)
	marker.position = road.position(road.finish+24,side*2.5)
	marker.rotation.y = -atan(road.slope(road.finish+24))
	for edge in [-1,1]:
		block(marker,Vector3(edge*2,.033,0),Vector3(.22,.025,48),"41ef96")
		block(marker,Vector3(0,.033,edge*24),Vector3(4,.025,.28),"41ef96")

func lettering(parent,value,local,size):
	var sign_text = Label3D.new()
	parent.add_child(sign_text)
	sign_text.font = game.font
	sign_text.font_size = 64
	sign_text.pixel_size = size/64
	sign_text.outline_size = 2
	sign_text.text = value
	sign_text.position = local

func build_services():
	var stop = Node3D.new()
	add_child(stop)
	stop.position = road.position(road.station,side*10.65)
	stop.rotation.y = -atan(road.slope(road.station))
	game.world.model("station",stop)
	block(stop,Vector3(side*1.25,-.11,0),Vector3(15,.22,52),"616674")
	block(stop,Vector3(-side*4,.03,0),Vector3(2.9,.03,25),"387a60")
	lettering(stop,"DIESEL     /     $1.38 L",Vector3(0,5.92,8.09),.52)
	block(stop,Vector3(side*4,3.5,13),Vector3(.3,7,.3),"373b42")
	block(stop,Vector3(side*4,6.3,13),Vector3(4.4,2.2,.29),"187969")
	lettering(stop,"FUEL\nOPEN  24H",Vector3(side*4,6.3,13.17),.68)
	if not road.kenya: return
	var center = Vector3(road.baseline(road.circle),0,-road.circle)
	for radius in [25,10.5,9.5]:
		var disk = MeshInstance3D.new()
		add_child(disk)
		disk.mesh = CylinderMesh.new()
		disk.mesh.top_radius = radius
		disk.mesh.bottom_radius = radius
		disk.mesh.height = .12 if radius==25 else .37 if radius>10 else .44
		disk.position = center-Vector3.UP*.035
		disk.material_override = paint("474950" if radius==25 else "efdcac" if radius>10 else "62814a")
	game.world.model("acacia2",self).position = center
	for index in 32:
		var angle = index*TAU/32
		var curb = block(self,center+Vector3(sin(angle)*10.4,.21,cos(angle)*10.4),Vector3(1.93,.19,.24),"fcebdf" if index%2 else "282d30")
		curb.rotation.y = angle
	for edge in [-1,1]:
		for index in 3:
			var shop = game.world.model("shops%d"%index,self)
			shop.position = road.position(road.fork-14+index*14,-42+edge*12)
			shop.rotation.y = -edge*PI*.5
			lettering(shop,["MATUNDA","SOKO","CHAI  HOUSE"][index],Vector3(0,3.17,3.03),.52)
	var board = Node3D.new()
	add_child(board)
	board.position = road.position(road.fork-262,-9.5)
	block(board,Vector3(0,2,0),Vector3(.19,4,.19),"646e76")
	block(board,Vector3(0,4,0),Vector3(6.5,2,.24),"145c49")
	lettering(board,"LEFT    /    SOKO\nMAIN    /    "+game.job[1].to_upper(),Vector3(0,4,.15),.59)

func point(at,offset,height):
	var rise = maxf(0,absf(offset)-22)
	return road.position(at,offset,height+rise*(.13+.13*sin(at*.014+offset)+.055*cos(at*.037)))

func ribbon(chunk,first,left,right,height,material,period=8.0,spur=0):
	var builder = SurfaceTool.new()
	builder.begin(Mesh.PRIMITIVE_TRIANGLES)
	var steps = 40
	for index in range(steps+1):
		var at = first+index*5.0
		var shift = road.branch(at) if spur==1 else road.island(at)*2 if spur==2 else 0.0
		for offset in [maxf(left,right),minf(left,right)]:
			builder.set_uv(Vector2(offset/period,at/period))
			builder.add_vertex(road.position(at,offset+shift,height) if spur else point(at,offset,height))
		if index>0:
			for vertex in [0,1,2,2,1,3]: builder.add_index((index-1)*2+vertex)
	builder.generate_normals()
	var surface = MeshInstance3D.new()
	surface.mesh = builder.commit()
	surface.material_override = material
	surface.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	chunk.add_child(surface)

func chunk_at(number):
	var chunk = Node3D.new()
	add_child(chunk)
	chunks[number] = chunk
	rng.seed = 12891+game.route*811+number
	var first = number*200
	if road.kenya:
		for spur in [1,2]:
			var span = 255 if spur==1 else 65
			var middle = road.fork if spur==1 else road.circle
			if first>middle+span or first+200<middle-span: continue
			ribbon(chunk,first,-5.8,5.8,-.006,paint("848486",preload("res://assets/road.webp")),10,spur)
			for edge in [-1,1]:
				ribbon(chunk,first,edge*5-.08,edge*5+.08,.009,paint("f7bc39"),8,spur)
		if first<420 or first>road.finish-560:
			for index in (5 if mobile else 10):
				var at = first+index*19+12
				if near_crossing(at): continue
				var edge = 1 if index%2==0 else -1
				var building = game.world.model("city%d"%rng.randi_range(0,2),chunk)
				building.position = road.position(at,edge*rng.randf_range(27,46),-.3)
				building.scale.y = rng.randf_range(.42,1.26) if game.route in [3,4] else rng.randf_range(.22,.64)
				building.rotation.y = -atan(road.slope(at))
	ribbon(chunk,first,-5.92,5.92,0.0,paint("81858b",preload("res://assets/road.webp")),10)
	ribbon(chunk,first,-8,8,-.02,paint("bc8052" if dry else "947456"))
	var grass = paint("c8ab77" if dry else "94af70",preload("res://assets/grass.webp"))
	var clumps = [[],[],[],[]]
	var posts = []
	var reflectors = []
	var marks = []
	var tufts = []
	for edge in [-1,1]:
		for band in [[7,22],[22,65],[65,132],[132,260],[260,480]]:
			ribbon(chunk,first,band[0]*edge,band[1]*edge,-.06,grass if band[1]<=65 else paint("b79b59" if dry else "779152"),16)
		ribbon(chunk,first,edge*5-.085,edge*5+.085,.014,paint("f6c440" if side<0 else "efece1"))
		for index in 16:
			var at = first+index*12.5
			if near_crossing(at): continue
			posts.append(Transform3D(Basis.IDENTITY,road.position(at,edge*6.4,.57)))
			reflectors.append(Transform3D(Basis.IDENTITY,road.position(at,edge*6.4,.96)))
			if edge==1: marks.append(Transform3D(Basis(Vector3.UP,-atan(road.slope(at))),road.position(at,0,.015)))
		for index in (20 if mobile else 33):
			var at = first+rng.randf()*200
			if near_crossing(at): continue
			var offset = edge*rng.randf_range(12,87)
			var size = rng.randf_range(.65,1.64)
			clumps[index%4].append(Transform3D(Basis(Vector3.UP,rng.randf()*TAU).scaled(Vector3.ONE*size),point(at,offset,-.35)))
		for index in (110 if mobile else 270):
			var at = first+rng.randf()*200
			if near_crossing(at): continue
			var size = rng.randf_range(.17,.53)
			tufts.append(Transform3D(Basis(Vector3.UP,rng.randf()*TAU).scaled(Vector3.ONE*size),road.position(at,edge*rng.randf_range(8,18),.01)))
	var tuft = PrismMesh.new()
	tuft.size = Vector3(1,1.45,.6)
	tuft.material = paint("b4a044" if dry else "618637")
	batch(chunk,tuft,tufts)
	for index in 4: batch(chunk,tree_meshes[index],clumps[index])
	for spec in [[posts,Vector3(.16,1.23,.16),"fff6de"],[reflectors,Vector3(.17,.25,.17),"d43414"],[marks,Vector3(.145,.018,4.25),"fffbea" if side<0 else "f8bc39"]]:
		var geometry = BoxMesh.new()
		geometry.size = spec[1]
		geometry.material = paint(spec[2])
		batch(chunk,geometry,spec[0])
	if number%2==0 and not near_crossing(first+69):
		var sign_at = first+69
		var board = Node3D.new()
		chunk.add_child(board)
		board.position = road.position(sign_at,side*8.75,0)
		board.rotation.y = -atan(road.slope(sign_at))
		for edge in [-1,1]: block(board,Vector3(edge*1.6,1.8,0),Vector3(.105,3.6,.1),"b2b2af")
		block(board,Vector3(0,3.52,0),Vector3(4.8,1.77,.15),"f7f4ed")
		block(board,Vector3(0,3.52,.084),Vector3(4.68,1.65,.045),"10573c")
		var destination = Label3D.new()
		board.add_child(destination)
		destination.font = game.font
		destination.font_size = 62
		destination.pixel_size = .009
		destination.text = game.job[2]+"\n"+game.job[1].to_upper()
		destination.position = Vector3(0,3.54,.13)
		destination.outline_size = 0
	for index in 4:
		var at = first+26+50*index
		if near_crossing(at): continue
		var pole = road.position(at,-side*9.6)
		block(chunk,pole+Vector3.UP*4,Vector3(.19,8,.19),"76533a")
		block(chunk,pole+Vector3.UP*7.48,Vector3(2.6,.14,.14),"493e36")
		if near_crossing(at+50): continue
		var span = road.position(at+50,-side*9.6)-pole
		for strand in [-1,1]:
			var wire = block(chunk,pole+span*.5+Vector3(strand,7.55,0),Vector3(.031,.031,span.length()),"222324")
			wire.rotation.y = -atan(span.x/50)

func near_crossing(at):
	if absf(at-road.station)<32: return true
	if road.kenya and (absf(at-road.circle)<72 or absf(at-road.fork)<260): return true
	for cross in road.junctions:
		if absf(at-cross)<9: return true
	return false

func refresh():
	var current = floori(game.distance/200.0)
	if last_chunk!=current:
		last_chunk = current
		for number in chunks.keys():
			if number<current-1 or number>current+2:
				chunks[number].queue_free()
				chunks.erase(number)
		for number in range(current-1,current+3):
			if not chunks.has(number): chunk_at(number)
	for group in signals:
		var phase = road.phase(group[0],game.rig.seconds)
		for index in 3:
			var bulb = group[1][index]
			bulb[0].material_override = bulb[1] if index==phase else paint("252839")
	for crossing in crossings:
		var phase_time = fposmod(game.rig.seconds+crossing[0]*.013,36)
		var car = crossing[2]
		car.visible = phase_time>=26 and absf(game.distance-crossing[0])<300
		if car.visible: car.position = Vector3((phase_time-31)*14*crossing[1],.025,side*crossing[1]*2.2)
