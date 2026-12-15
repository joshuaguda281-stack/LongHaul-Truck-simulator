extends Node3D

var game
var highway = preload("res://highway.gd").new()
var tractor
var trailer
var interior = Node3D.new()
var wheel
var instruments = Label3D.new()
var fleet = []
var convoy = {}
var sky = ProceduralSkyMaterial.new()
var environment = Environment.new()
var lamps = []
var time_of_day = 15.0
var last_hour = -1
var mobile = OS.has_feature("mobile")
var mirror_frame = 0
var axles = []
var brakes = []
var rain = CPUParticles3D.new()
var road_noise = AudioStreamPlayer.new()
var needles = []

func running_gear(cab,load_box,local):
	for station in [-3.59,-.43,.82,7.76,8.99,10.22]:
		var parent = cab if station<2 else load_box
		if local:
			for edge in [-1,1]:
				var tyre = model("tyre",parent)
				tyre.position = Vector3(edge*1.07,.49,station)
				axles.append(tyre)
		else:
			var axle = model("axle",parent)
			axle.position = Vector3(0,.49,station)

func atmosphere():
	var sound = AudioStreamWAV.new()
	var noise = PackedByteArray()
	var sample = 0.0
	for index in 22050:
		sample = lerpf(sample,randf_range(-124,124),.42)
		noise.append(int(sample)&255)
	sound.format = AudioStreamWAV.FORMAT_8_BITS
	sound.mix_rate = 22050
	sound.data = noise
	sound.loop_end = noise.size()
	sound.loop_mode = AudioStreamWAV.LOOP_FORWARD
	add_child(road_noise)
	road_noise.stream = sound
	road_noise.volume_db = -60
	road_noise.play()
	add_child(rain)
	rain.emitting = false
	rain.amount = 450 if mobile else 1200
	rain.lifetime = .58
	rain.emission_shape = CPUParticles3D.EMISSION_SHAPE_BOX
	rain.emission_box_extents = Vector3(12,.2,17)
	rain.direction = Vector3(.08,-1,.03)
	rain.spread = 3
	rain.initial_velocity_min = 21
	rain.initial_velocity_max = 25
	rain.mesh = BoxMesh.new()
	rain.mesh.size = Vector3(.012,.27,.012)
	var drop = StandardMaterial3D.new()
	drop.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	drop.albedo_color = Color(.76,.84,.93,.43)
	rain.mesh.material = drop
	rain.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF

func freeze(paused):
	road_noise.stream_paused = paused
	rain.speed_scale = 0 if paused else 1

func _exit_tree():
	road_noise.stop()

func model(asset,parent):
	var scene = load("res://models/"+asset+".glb").instantiate()
	parent.add_child(scene)
	if asset in ["tractor","atlas","summit","freight","dash","helm"]:
		var surface = StandardMaterial3D.new()
		surface.vertex_color_use_as_albedo = true
		surface.vertex_color_is_srgb = true
		surface.roughness = .73 if parent==interior else .32
		surface.metallic = .05 if parent==interior else .32
		for part in scene.find_children("*","MeshInstance3D"): part.material_override = surface
	return scene

func setup(controller):
	game = controller
	mobile = game.economy.low
	add_child(highway)
	highway.build(game)
	tractor = model(game.economy.asset() if game.online==null else "tractor",self)
	trailer = model("freight",self)
	running_gear(tractor,trailer,true)
	atmosphere()
	for sign_dir in [-1,1]:
		var stop = highway.block(trailer,Vector3(sign_dir*.91,.81,11.518),Vector3(.52,.15,.03),"ff2412")
		stop.material_override.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
		brakes.append(stop)
	add_child(interior)
	var dash = model("dash",interior)
	dash.position.x = game.side*.51
	wheel = model("helm",interior)
	wheel.position = Vector3(0,-.346,-.42)
	interior.add_child(instruments)
	instruments.font = game.font
	instruments.font_size = 42
	instruments.outline_size = 1
	instruments.pixel_size = .00059
	instruments.position = Vector3(0,-.228,-.725)
	instruments.modulate = Color("9fffea")
	highway.block(interior,Vector3(0,-.248,-.762),Vector3(.452,.129,.055),"091421")
	var cluster = model("cluster",interior)
	cluster.position = Vector3(0,-.248,-.73)
	for edge in [-1,1]:
		var pivot = Node3D.new()
		cluster.add_child(pivot)
		pivot.position = Vector3(edge*.159,0,.009)
		var needle = highway.block(pivot,Vector3(.019,0,0),Vector3(.046,.003,.002),"ff7421")
		needle.material_override.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
		needles.append(pivot)
	for child in interior.find_children("*","GeometryInstance3D",true,false):
		child.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		child.layers = 2
	$Mirror/Rear.cull_mask = 1
	for index in game.traffic.vehicles.size():
		fleet.append(model(["saloon","matatu","taxi"][index%3],self))
	for edge in [-1,1]:
		var light = SpotLight3D.new()
		add_child(light)
		light.spot_range = 94
		light.spot_angle = 22
		light.spot_attenuation = 1.1
		light.light_color = Color("fff2d5")
		light.shadow_enabled = false
		lamps.append(light)
	environment.background_mode = Environment.BG_SKY
	environment.sky = Sky.new()
	environment.sky.sky_material = sky
	environment.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	environment.ambient_light_color = Color("d5e2fc")
	environment.fog_enabled = true
	environment.fog_density = .003
	environment.fog_sky_affect = .12
	environment.tonemap_mode = Environment.TONE_MAPPER_FILMIC
	$Landscape.environment = environment
	$Sun.shadow_enabled = not mobile
	$Sun.shadow_bias = .06
	refresh()

func daylight():
	time_of_day = fposmod(game.start_hour+game.rig.seconds/75.0,24)
	var minute = int(time_of_day*60)
	if minute==last_hour: return
	last_hour = minute
	var altitude = sin((time_of_day-6)*PI/12)
	var brightness = smoothstep(-.14,.35,altitude)
	var wet = game.rig.wet
	var warm = 1.0-smoothstep(0,.65,absf(altitude))
	$Sun.rotation = Vector3(-maxf(.045,altitude*1.19),1.05 if time_of_day>=12 else -1.05,0)
	$Sun.light_color = Color("fff0d2").lerp(Color("ff965c"),warm)
	$Sun.light_energy = 1.21*brightness*(1-.8*wet)
	$Sun.shadow_enabled = not mobile and brightness>.12
	environment.ambient_light_energy = .21+.49*brightness
	var haze = Color("14233c").lerp(Color("e1d6bf").lerp(Color("ff9968"),warm).lerp(Color("959da5"),wet),brightness)
	sky.sky_top_color = Color("071228").lerp(Color("1365ac").lerp(Color("4a6173"),wet),brightness)
	sky.sky_horizon_color = haze
	sky.ground_horizon_color = haze
	sky.ground_bottom_color = Color("6c5d49")
	sky.sky_curve = .094
	environment.fog_light_color = haze
	environment.fog_density = .0028+.005*wet
	for light in lamps: light.light_energy = 12*(1-brightness)+wet*2.5

func refresh():
	daylight()
	highway.refresh()
	var rig = game.rig
	road_noise.volume_db = linear_to_db(maxf(.0001,.12*rig.wet+absf(game.speed)*.0034))
	rain.emitting = rig.wet>.08
	if rain.emitting: rain.speed_scale = .78+rig.wet*.3
	for index in axles.size():
		var axle = axles[index]
		axle.position.y = .49+rig.contacts.ground[index]-rig.contacts.body_height
		axle.basis = Basis(Vector3.UP,-rig.wheel_angle if index<2 else 0.0)*Basis(Vector3.RIGHT,rig.rolling)*Basis(Vector3.UP,PI if index%2==0 else 0.0)
	for lamp in brakes: lamp.visible = game.brake>.05
	var pivot = game.road.position(game.distance,game.lane,rig.contacts.body_height)
	var basis_truck = Basis(Vector3.UP,-game.heading)
	tractor.transform = Transform3D(basis_truck,pivot)
	trailer.position = pivot
	trailer.rotation.y = -rig.trailer_yaw
	tractor.visible = game.camera==1
	interior.visible = game.camera==0
	var forward = -basis_truck.z
	if game.camera==1:
		var tail = pivot+trailer.basis.z*11.5
		$Driver.position = tail+trailer.basis.z*10+Vector3.UP*7.45+trailer.basis.x*4.35
		$Driver.look_at(pivot+forward*3+Vector3.UP*1.55)
	else:
		var eye = pivot+basis_truck*Vector3(-game.side*.51,2.78,-3.85)
		var body = basis_truck*Basis(Vector3.RIGHT,rig.pitch)*Basis(Vector3.BACK,rig.roll+rig.contacts.bank)
		interior.transform = Transform3D(body,eye)
		$Driver.transform = Transform3D(body*Basis(Vector3.RIGHT,-.118),eye)
		wheel.rotation = Vector3(-.32,0,-game.steer*3.75)
		needles[0].rotation.z = PI*(1.25-1.5*absf(game.speed)*3.6/120)
		needles[1].rotation.z = PI*(1.25-1.5*rig.rpm/2400)
		instruments.text = "%03d KM/H    %s    %04d RPM\n%.1f L     /     %.0f%% HEALTH" % [roundi(absf(game.speed)*3.6),"R" if game.reverse_gear else "A%d" % game.gear,roundi(rig.rpm),rig.fuel_left,100-rig.wear]
	rain.position = $Driver.position+Vector3(0,8,-12)
	for index in lamps.size():
		var lamp = lamps[index]
		lamp.position = pivot+basis_truck*Vector3((index*2-1)*.93,1.23,-5.3)
		lamp.rotation = Vector3(-.089,-game.heading,0)
	if game.camera==0:
		mirror_frame += 1
		if mirror_frame% (5 if mobile else 3)==1:
			var rear = $Mirror/Rear
			rear.position = pivot+basis_truck*Vector3(-game.side*1.64,2.92,-4.38)
			rear.look_at(rear.position+basis_truck*Vector3(-game.side*3.9,-2.7,15))
			$Mirror.render_target_update_mode = SubViewport.UPDATE_ONCE
	for index in fleet.size():
		var vehicle = game.traffic.vehicles[index]
		var entity = fleet[index]
		entity.visible = absf(vehicle[0]-game.distance)<390
		if not entity.visible: continue
		entity.position = game.road.position(vehicle[0],game.road.traffic_lane(vehicle[0],vehicle[2],game.side))
		var lateral = game.road.traffic_lane(vehicle[0]+1,vehicle[2],game.side)-game.road.traffic_lane(vehicle[0],vehicle[2],game.side)
		entity.rotation.y = -atan(game.slope(vehicle[0])+lateral)+(PI if vehicle[2]<0 else 0.0)
	for peer in convoy.keys():
		if not game.peers.has(peer):
			convoy[peer].queue_free()
			convoy.erase(peer)
	for peer in game.peers:
		var data = game.peers[peer]
		if not convoy.has(peer):
			var unit = Node3D.new()
			add_child(unit)
			var cab = model("tractor",unit)
			var load_box = model("freight",unit)
			running_gear(cab,load_box,false)
			convoy[peer] = unit
		var unit = convoy[peer]
		unit.visible = data[0]==game.route and Time.get_ticks_msec()-data[3]<2000
		if unit.visible:
			unit.position = game.road.position(data[1],data[2])
			unit.rotation.y = -data[4]
			unit.get_child(1).rotation.y = data[4]-data[5]
