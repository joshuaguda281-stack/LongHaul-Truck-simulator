extends Node2D

const JOBS = [
	["Truckee", "Reno", "I-80", "Timber", 2414, 1250, "sky", "sierra", 18],
	["Kayenta", "Bluff", "US 163", "Steel pipe", 3862, 2050, "mesa", "desert", 24],
	["Newport", "Florence", "US 101", "Lumber", 5149, 2800, "ocean", "coast", 16],
	["Nairobi", "Voi", "A109", "Machinery", 4800, 3200, "savanna", "kenya", 21],
	["Nairobi", "Nakuru", "A104", "Tea", 5650, 3800, "rift", "highlands", 14],
	["Voi", "Mombasa", "A109", "Coffee", 4200, 2800, "savanna", "tsavo", 16],
	["Nakuru", "Eldoret", "A104", "Grain", 6050, 4100, "rift", "highlands", 23],
	["Namanga", "Arusha", "T2", "Farm supplies", 3750, 2500, "savanna", "kenya", 17],
	["Jinja", "Kampala", "A109", "Produce", 3400, 2300, "rift", "highlands", 12]
]
const GOLD = Color("ffbc36")
const DARK = Color("101b24f2")
const PAPER = Color("f8f7ed")
const MINT = Color("75ecc0")
const SCREEN = Rect2(0,0,1280,720)
var font = preload("res://assets/title.ttf")
var images = {}
var state = "menu"
var route = 3
var job = JOBS[3]
var side = -1
var distance = 0.0
var speed = 0.0
var heading = 0.0
var lane = 0.0
var steer = 0.0
var brake = 0.0
var reverse_gear = false
var throttle = 0.0
var gear = 1
var shift_timer = 0.0
var prompt = ""
var prompt_time = 0.0
var camera = 0
var hitboxes = {}
var fingers = {}
var damage = 0
var wallet = 0
var economy = preload("res://company.gd").new()
var saved_at = 0.0
var last_damage = 0
var stats = []
var report = ""
var benchmark = false
var frame_start = 0
var payout = 0
var road = preload("res://corridor.gd").new()
var traffic
var rig
var world
var start_hour = 15.0
var showers = false
var expenses = 0
var engine = AudioStreamPlayer.new()
var smoke = OS.get_cmdline_user_args().has("--smoke")
var network_test = OS.get_cmdline_user_args().has("--convoy-test")
var received_rigs = 0
var frames = 0
var address = LineEdit.new()
var server
var online
var status = ""
var peers = {}
var clock = 0.0
var geography = JSON.parse_string(FileAccess.get_file_as_string("res://assets/geography.json"))
var path = PackedVector2Array()
var lengths = PackedFloat32Array()
var tiles = {}
var requests = []
var http = HTTPRequest.new()
var current_tile = Vector2i.ZERO

func _ready():
	if OS.get_cmdline_user_args().has("--dedicated"):
		server = preload("res://convoy_server.gd").new()
		if server.start()!=OK: get_tree().quit(1)
		return
	if OS.has_feature("mobile"):
		get_viewport().msaa_3d = Viewport.MSAA_DISABLED
		get_viewport().scaling_3d_scale = .78
	texture_repeat = CanvasItem.TEXTURE_REPEAT_ENABLED
	select_route(3)
	economy.load_profile()
	wallet = economy.cash
	add_child(engine)
	var audio = AudioStreamWAV.new()
	var samples = PackedByteArray()
	for sample in 22050:
		var angle = TAU*sample/22050.0
		samples.append(int(40*sin(angle*46)+19*sin(angle*92)+10*sin(angle*138)+randf_range(-4,4)) & 255)
	audio.format = AudioStreamWAV.FORMAT_8_BITS
	audio.mix_rate = 22050
	audio.data = samples
	audio.loop_end = samples.size()
	audio.loop_mode = AudioStreamWAV.LOOP_FORWARD
	engine.stream = audio
	engine.volume_db = -18
	add_child(address)
	address.position = Vector2(50,547)
	address.size = Vector2(240,56)
	address.placeholder_text = "Host IPv4 address"
	address.add_theme_font_size_override("font_size",20)
	address.hide()
	multiplayer.peer_disconnected.connect(func(peer): peers.erase(peer))
	multiplayer.connected_to_server.connect(func(): status = "Connected  /  Select the same route")
	multiplayer.connection_failed.connect(func(): disconnect_lan(); status = "Host unavailable", CONNECT_DEFERRED)
	multiplayer.server_disconnected.connect(func(): disconnect_lan(); status = "Host disconnected", CONNECT_DEFERRED)
	add_child(http)
	http.timeout = 8
	http.request_completed.connect(tile_received)
	if network_test:
		address.text = "127.0.0.1"
		connect_lan(OS.get_cmdline_user_args().has("--host"))
	if smoke or network_test: start()

func select_route(index):
	route = wrapi(index,0,JOBS.size())
	job = JOBS[route]
	side = -1 if route >= 3 else 1
	images[7] = load("res://assets/"+job[7]+".jpg")
	path.clear()
	lengths.clear()
	var total = 0.0
	for point in geography[route].points:
		var projected = Vector2((point[1]+180)/360.0,(1-asinh(tan(deg_to_rad(point[0])))/PI)/2.0)*2048
		if path.size(): total += projected.distance_to(path[-1])
		path.append(projected)
		lengths.append(total)
	road.configure(path,lengths,job[4])
	road.kenya = route in [3,4,5,6]

func disconnect_lan():
	var former = multiplayer.multiplayer_peer
	multiplayer.multiplayer_peer = OfflineMultiplayerPeer.new()
	former.close()
	peers.clear()
	status = ""

func connect_lan(host):
	var peer = ENetMultiplayerPeer.new()
	if not host and not address.text.is_valid_ip_address():
		status = "Enter the host IP first"
		return
	var result = peer.create_server(26781,5) if host else peer.create_client(address.text,26781)
	if result != OK:
		status = "Network unavailable"
		return
	multiplayer.multiplayer_peer = peer
	status = "Connecting..."
	if host:
		status = "Hosting"
		for ip in IP.get_local_addresses():
			if ip.begins_with("192.168.") or ip.begins_with("10.") or ip.begins_with("172."): status += "   "+ip

@rpc("any_peer","unreliable_ordered")
func update_rig(index:int, meters:float, offset:float, yaw:float, tail:float):
	if is_finite(meters) and absf(meters)<7000 and absf(offset)<56 and absf(yaw)<1 and absf(tail)<2:
		peers[multiplayer.get_remote_sender_id()] = [index,meters,offset,Time.get_ticks_msec(),yaw,tail]
		received_rigs = maxi(received_rigs,peers.size())

func start():
	if state in ["drive","Pause","Map"]: economy.save()
	get_viewport().scaling_3d_scale = .72 if economy.low else 1.0
	get_viewport().msaa_3d = Viewport.MSAA_DISABLED if economy.low else Viewport.MSAA_2X
	saved_at = 0
	last_damage = 0
	benchmark = false
	state = "drive"
	address.hide()
	fingers.clear()
	distance = 0.0
	if multiplayer.get_peers().size():
		var roster = Array(multiplayer.get_peers())
		roster.append(multiplayer.get_unique_id())
		roster.sort()
		distance = 24.0*roster.find(multiplayer.get_unique_id())
	speed = 0.0
	lane = side*2.5
	heading = atan(slope(distance))
	steer = 0.0
	brake = 0.0
	damage = 0
	reverse_gear = false
	gear = 1
	shift_timer = 0.0
	throttle = 0.0
	prompt_time = 0.0
	camera = 0
	rig = preload("res://dynamics.gd").new()
	rig.initialize(self)
	if online==null: economy.prepare(rig)
	traffic = preload("res://traffic.gd").new()
	traffic.initialize(route)
	if is_instance_valid(world):
		world.free()
	world = preload("res://drive.tscn").instantiate()
	add_child(world)
	world.setup(self)
	queue_redraw()
	engine.stream_paused = false
	engine.play()

func curve(at):
	return road.center(at)

func slope(at):
	return road.slope(at)

func held(action, first, second):
	return fingers.values().has(action) or Input.is_key_pressed(first) or Input.is_key_pressed(second)

func _physics_process(delta):
	if server!=null:
		server.step(self,delta)
		return
	if online!=null:
		if not online.step(self):
			activate("Jobs")
			activate("Convoy")
			status = "Connection closed / check server, route or account"
		return
	if state=="lan": queue_redraw()
	if network_test:
		frames += 1
		if frames==210:
			engine.stop()
			world.road_noise.stop()
		if frames==240:
			print("Remote convoy rigs received: ",received_rigs)
			get_tree().quit(0 if received_rigs>0 else 1)
	if smoke:
		frames += 1
		if frames==60:
			if speed!=0 or distance!=0: get_tree().quit(1)
			fingers[0] = "Gas"
		if frames==185:
			engine.stop()
			world.road_noise.stop()
		if frames in [90,140,180]: activate("View")
		if frames == 230:
			print("Drive test: meters=",distance," speed=",speed," camera=",camera," route points=",path.size())
			get_tree().quit(0 if distance>4 and speed>3 and camera==0 and path.size()>1 else 1)
	if state != "drive": return
	var turn = int(held("Right",KEY_RIGHT,KEY_D))-int(held("Left",KEY_LEFT,KEY_A))
	var gas = held("Gas",KEY_UP,KEY_W)
	var stop = held("Brake",KEY_DOWN,KEY_S)
	var park = Input.is_key_pressed(KEY_SPACE)
	prompt_time = maxf(0,prompt_time-delta)
	rig.advance(self,delta,turn,gas,stop,park)
	var previous = distance
	road.move(self,delta)
	traffic.advance(self,delta,previous)
	world.refresh()
	engine.pitch_scale = maxf(.1,rig.rpm/920.0)
	engine.volume_db = -22+throttle*7 if rig.fuel_left>0 else -80
	var vehicle = economy.owned[economy.active]
	vehicle.fuel = rig.fuel_left
	vehicle.km += absf(speed)*delta/1000.0
	vehicle.wear = minf(100,vehicle.wear+absf(speed)*delta*.0006+(damage-last_damage)/45.0)
	last_damage = damage
	rig.wear = vehicle.wear
	if rig.seconds-saved_at>15:
		economy.save()
		saved_at = rig.seconds
	clock += delta
	if clock>0.08 and multiplayer.get_peers().size():
		clock = 0
		update_rig.rpc(route,distance,lane,heading,rig.trailer_yaw)
	if distance>=job[4] and (absf(speed)<0.3 or distance>=job[4]+50):
		state = "done"
		engine.stop()
		world.freeze(true)
		expenses = traffic.fines+damage+(250 if speed>1 else 0)
		payout = maxi(0,job[5]-expenses)
		economy.settle(payout)
		wallet = economy.cash
	queue_redraw()

func _process(_delta):
	if benchmark and state=="drive":
		var stamp = Time.get_ticks_usec()
		if frame_start==0:
			frame_start = stamp
			return
		stats.append((stamp-frame_start)/1000.0)
		frame_start = stamp
		if stats.size()>=300:
			stats.sort()
			report = "%s   /   %.1f FPS    P95 %.1f ms" % ["ECO" if economy.low else "HIGH",300000.0/stats.reduce(func(total,ms):return total+ms,0.0),stats[284]]
			var log_file = FileAccess.open("user://benchmark.txt",FileAccess.WRITE)
			if log_file: log_file.store_string(RenderingServer.get_video_adapter_name()+"\n"+report)
			benchmark = false

func activate(action):
	if online!=null and action not in ["View","Pause","Map","Gear","Resume","Jobs","Measure"]: return
	if state=="office" and action!="Jobs":
		economy.last = economy.action(action)
		wallet = economy.cash
		queue_redraw()
		return
	match action:
		"Online":
			if not multiplayer.multiplayer_peer is OfflineMultiplayerPeer: return
			address.release_focus()
			online = preload("res://convoy_client.gd").new()
			if online.connect_to(address.text.strip_edges()):
				address.hide()
				status = "Connecting to dedicated server..."
				start_hour = 15.0
				showers = false
			else:
				online = null
				status = "Enter a trusted wss:// server address"
		"Office": state = "office"
		"Measure":
			stats.clear()
			frame_start = 0
			benchmark = true
			activate("Resume")
		"Pit":
			if speed==0 and (road.station_stop(distance,lane,side) or rig.fuel_left<5):
				prompt = economy.action("Fuel" if can_fill() else "Rescue")
				wallet = economy.cash
				economy.prepare(rig)
				prompt_time = 3
		"Start haul", "Restart": start()
		"Next": select_route(route+1)
		"Prev": select_route(route-1)
		"View":
			camera = (camera+1)%3
			world.refresh()
		"Time": start_hour = {15.0:17.5,17.5:21.0,21.0:6.0,6.0:15.0}[start_hour]
		"Weather": showers = not showers
		"Gear":
			if online!=null:
				if speed==0 and not held("Gas",KEY_UP,KEY_W): online.requested_reverse = not reverse_gear
				return
			if speed!=0 or held("Gas",KEY_UP,KEY_W):
				prompt = "STOP AND RELEASE GAS TO SHIFT"
				prompt_time = 2.0
			else:
				reverse_gear = not reverse_gear
				gear = 1
				prompt_time = 0.0
		"Pause", "Map":
			frame_start = 0
			economy.save()
			state = action
			engine.stream_paused = true
			world.freeze(true)
			fingers.clear()
			if action=="Map": request_map()
		"Resume":
			http.cancel_request()
			state = "drive"
			engine.stream_paused = false
			world.freeze(false)
		"Jobs":
			if online!=null:
				online.socket.close()
				online = null
				peers.clear()
				wallet = economy.cash
			economy.save()
			if is_instance_valid(world): world.free()
			address.release_focus()
			state = "menu"
			engine.stop()
			address.visible = false
			if not multiplayer.multiplayer_peer is OfflineMultiplayerPeer: disconnect_lan()
		"Convoy":
			state = "lan"
			status = "LAN: IP address    /    Online: trusted wss:// endpoint"
			address.placeholder_text = "IP or wss:// server"
			address.show()
		"Host", "Join":
			address.release_focus()
			connect_lan(action=="Host")
		"Exit": get_tree().quit()
	queue_redraw()

func back():
	if state=="drive": activate("Pause")
	elif state in ["Pause","Map"]: activate("Resume")
	elif state!="menu": activate("Jobs")

func can_fill():
	return road.station_stop(distance,lane,side) and (rig.fuel_left>=5 or economy.cash>=economy.cost(economy.owned[economy.active],false))

func _notification(what):
	if what in [NOTIFICATION_WM_CLOSE_REQUEST,NOTIFICATION_APPLICATION_PAUSED] and server==null and not economy.owned.is_empty(): economy.save()
	if what==NOTIFICATION_WM_GO_BACK_REQUEST: back()
	if what==NOTIFICATION_APPLICATION_FOCUS_OUT and state=="drive" and not smoke: activate("Pause")

func _input(event):
	if event is InputEventKey and event.pressed and not event.echo:
		if event.keycode==KEY_ESCAPE: back()
		elif state=="drive":
			var keys = {KEY_C:"View",KEY_M:"Map",KEY_P:"Pause",KEY_R:"Gear",KEY_F:"Pit"}
			if keys.has(event.keycode): activate(keys[event.keycode])
		elif event.keycode==KEY_ENTER and state=="menu": start()
	if event is InputEventScreenTouch or event is InputEventMouseButton or event is InputEventScreenDrag:
		var finger = -1 if event is InputEventMouseButton else event.index
		fingers.erase(finger)
		var dragging = event is InputEventScreenDrag
		if dragging or event.pressed:
			for action in hitboxes:
				if hitboxes[action].has_point(event.position):
					if action in ["Left","Right","Brake","Gas"]: fingers[finger] = action
					elif not dragging: activate(action)
					break

func gps():
	var goal = lengths[-1]*clampf(distance/job[4],0,1)
	var index = clampi(lengths.bsearch(goal),1,path.size()-1)
	return path[index-1].lerp(path[index],(goal-lengths[index-1])/maxf(0.000001,lengths[index]-lengths[index-1]))

func request_map():
	http.cancel_request()
	requests.clear()
	tiles.clear()
	var center = Vector2i(gps().floor())
	for column in [0,-1,1,-2,2,-3,3]:
		for row in [0,-1,1,-2,2]: requests.append(center+Vector2i(column,row))
	next_tile()

func next_tile():
	if requests.is_empty() or state!="Map": return
	current_tile = requests.pop_front()
	http.request("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/11/%d/%d" % [current_tile.y,current_tile.x])

func tile_received(result,code,_headers,data):
	if result!=HTTPRequest.RESULT_SUCCESS or code!=200: return
	var image = Image.new()
	if image.load_jpg_from_buffer(data)==OK:
		tiles[current_tile] = ImageTexture.create_from_image(image)
		queue_redraw()
	next_tile()

func text(value,left,baseline,size,color=PAPER,width=-1):
	draw_string(font,Vector2(left,baseline),str(value),HORIZONTAL_ALIGNMENT_CENTER if width>0 else HORIZONTAL_ALIGNMENT_LEFT,width,size,color)

func button(action,left,top,width,height,primary=false,label=""):
	var box = Rect2(left,top,width,height)
	hitboxes[action] = box
	var active = primary or fingers.values().has(action)
	var style = StyleBoxFlat.new()
	style.bg_color = GOLD if active else DARK
	style.set_corner_radius_all(9)
	style.set_border_width_all(1)
	style.border_color = GOLD if active else Color("ffffff55")
	draw_style_box(style,box)
	text((label if label else action).to_upper(),left,top+height*0.5+9,26,DARK if active else PAPER,width)

func guidance():
	draw_rect(Rect2(412,20,257,90),DARK)
	var trace = PackedVector2Array()
	var origin = Vector2(477,95)
	var here = curve(distance)
	for ahead in range(0,181,6):
		var fork_offset = road.branch(distance+ahead) if road.branch_lane(distance,lane)!=0 else 0.0
		var deviation = curve(distance+ahead)+fork_offset-here-lane-ahead*tan(heading)
		trace.append(origin+Vector2(clampf(deviation*1.2,-55,48),-ahead*.36))
	draw_polyline(trace,Color("516171"),11,true)
	draw_polyline(trace,MINT,3,true)
	draw_colored_polygon(PackedVector2Array([origin+Vector2(0,-10),origin+Vector2(-6,4),origin+Vector2(6,4)]),GOLD)
	var minutes = int(world.time_of_day*60)
	text("%02d:%02d" % [minutes/60,minutes%60],545,56,26)
	text("KEEP LEFT" if side<0 else "KEEP RIGHT",545,87,20,GOLD)

func _draw():
	if server!=null: return
	hitboxes.clear()
	if state=="office":
		economy.panel(self)
		return
	if state in ["menu","lan"]:
		draw_texture_rect(images[7],SCREEN,false)
		for column in 100:
			draw_rect(Rect2(column*10,0,10,720),Color(0.02,0.055,0.09,clampf(1.16-column*0.013,0,0.94)))
		text("EAST AFRICA   /   NORTH AMERICA",50,63,23,GOLD)
		text("LONG HAUL",46,164,110)
		text("3.0   /   FLEET",1040,55,22,PAPER,220)
		text("DISPATCH     /     %02d  OF  09" % (route+1),50,225,22,MINT)
		text(job[0]+"  /  "+job[1],48,285,53)
		text("%s    •    %s   /   %d t    •    %.1f km" % [job[2],job[3],job[8],job[4]/1000.0],50,329,28)
		text("$%d   FEE       /       $%d   BALANCE" % [job[5],wallet],50,372,26,GOLD)
		button("Prev",50,409,105,68)
		button("Next",165,409,105,68)
		button("Start haul",280,409,229,68,true)
		if state=="menu":
			button("Convoy",50,495,220,60,false,"Convoy")
			button("Office",280,495,170,60,false,"Company")
			button("Exit",1120,614,116,60)
			button("Time",50,575,220,58,false,"Depart   /   %02d:%02d" % [int(start_hour),int(fmod(start_hour,1)*60)])
			button("Weather",280,575,170,58,false,"Showers" if showers else "Clear")
			text("WASD   DRIVE      C   CAMERA      M   MAP      ESC   PAUSE",50,672,21)
		else:
			text("LAN: start together    /    Online: enter selected job directly",50,522,22)
			if multiplayer.multiplayer_peer is OfflineMultiplayerPeer and online==null:
				button("Join",300,547,92,56)
				button("Host",402,547,102,56)
				button("Online",516,547,130,56,true)
			button("Jobs",656,547,115,56)
			text(status,50,651,24,GOLD)
		return
	if state=="Map":
		draw_rect(SCREEN,Color("182b32"))
		var origin = Vector2(640,360)-gps()*256
		for key in tiles: draw_texture_rect(tiles[key],Rect2(origin.floor()+Vector2(key)*256,Vector2(256,256)),false)
		draw_set_transform(origin,0,Vector2.ONE*256)
		draw_polyline(path,DARK,0.043,true)
		draw_polyline(path,GOLD,0.022,true)
		draw_set_transform(Vector2.ZERO)
		draw_circle(Vector2(640,360),14,PAPER)
		draw_circle(Vector2(640,360),10,Color("147dff"))
		draw_rect(Rect2(0,0,1280,88),DARK)
		text(job[0]+"   /   "+job[1]+"     •     "+job[2],32,57,36)
		text("ROUTE TRACE" if tiles.is_empty() else "SATELLITE",785,53,26,MINT)
		button("Resume",1060,12,195,64,true)
		draw_rect(Rect2(0,680,1280,40),DARK)
		text("Simulated position   /   Route: OSRM, © OpenStreetMap contributors   /   Imagery: Esri, Maxar, Earthstar Geographics, GIS User Community",20,707,18)
		return
	if state=="drive":
		guidance()
		draw_rect(Rect2(24,20,375,90),DARK)
		text(job[2]+"    /    "+job[1].to_upper(),43,57,30,GOLD)
		text("%.2f km   /   %s t   /   %.1f L left   /   -$%d" % [maxf(0,job[4]-distance)/1000,job[8],rig.fuel_left,damage+traffic.fines],43,90,21)
		if benchmark: text("FPS %d   /   %d of 300" % [Engine.get_frames_per_second(),stats.size()],42,289,24,GOLD)
		if camera==0:
			var edge = 1054 if side<0 else 26
			draw_rect(Rect2(edge-4,117,208,133),DARK)
			draw_texture_rect(world.get_node("Mirror").get_texture(),Rect2(edge,121,-200,125),false)
		for cross in road.junctions:
			var remaining = cross-11-distance
			if remaining>0 and remaining<155:
				var phase = road.phase(cross,rig.seconds)
				draw_rect(Rect2(476,110,328,45),DARK)
				text("%s   /   STOP LINE  %d m" % [["GREEN","AMBER","RED"][phase],int(remaining)],476,140,24,[MINT,GOLD,Color.SALMON][phase],328)
		draw_rect(Rect2(24,107,375*clampf(distance/job[4],0,1),4),MINT)
		button("Gear",682,20,177,60,reverse_gear,"To drive" if reverse_gear else "To reverse")
		button("View",870,20,116,60)
		button("Map",997,20,110,60)
		button("Pause",1118,20,138,60)
		if distance>job[4]-140: text("STOP IN THE GREEN ZONE",0,150,32,GOLD,1280)
		elif online!=null: text("ONLINE   /   %d RIGS   /   $%d   /   %d JOBS"%[1+peers.size(),online.balance,online.jobs],0,183,23,MINT,1280)
		elif multiplayer.get_peers().size(): text("CONVOY    /    %d ONLINE" % (1+multiplayer.get_peers().size()),0,183,28,MINT,1280)
		var hint = ""
		var at_pump = online==null and road.station_stop(distance,lane,side)
		if online==null and speed==0 and (at_pump or rig.fuel_left<5):
			button("Pit",466,454,348,64,true,"Fill  $%d"%economy.cost(economy.owned[economy.active],false) if can_fill() else "Emergency 15 L   /   $35 credit")
		if prompt_time>0: hint = prompt
		elif at_pump: hint = "STOP AND PRESS F TO REFUEL"
		elif rig.fuel_left<=0: hint = "OUT OF FUEL   /   STOP FOR ASSISTANCE"
		elif online==null and road.station-distance>0 and road.station-distance<135: hint = "DIESEL   %d m   /   PULL %s"%[road.station-distance,"LEFT" if side<0 else "RIGHT"]
		elif road.kenya and road.circle-distance>0 and road.circle-distance<135: hint = "ROUNDABOUT   /   KEEP LEFT   /   30 KM/H"
		elif road.kenya and road.fork-distance>186 and road.fork-distance<365: hint = "FORK    /    LEFT: MARKET    RIGHT: MAIN"
		elif reverse_gear: hint = "REVERSE LIMIT   /   R TO DRIVE" if distance<=-40 else "REVERSE   /   STOP BEFORE SHIFTING"
		elif speed==0: hint = "HOLD GAS OR W TO MOVE"
		elif absf(lane-road.branch_lane(distance,lane))>5.6: hint = "SHOULDER   /   STEER BACK TO ROAD"
		if hint:
			draw_rect(Rect2(400,531,480,53),DARK)
			text(hint,400,566,24,GOLD,480)
		button("Left",27,584,132,109,held("Left",KEY_LEFT,KEY_A))
		button("Right",169,584,132,109,held("Right",KEY_RIGHT,KEY_D))
		button("Brake",979,584,132,109,held("Brake",KEY_DOWN,KEY_S) or Input.is_key_pressed(KEY_SPACE))
		button("Gas",1121,584,132,109,held("Gas",KEY_UP,KEY_W))
		draw_rect(Rect2(27,564,274,7),DARK)
		draw_rect(Rect2(157+130*steer,561,14,13),GOLD)
		draw_rect(Rect2(979,564,274,7),DARK)
		draw_rect(Rect2(979,564,132*brake,7),Color.ORANGE_RED)
		draw_rect(Rect2(1121,564,132*throttle,7),MINT)
		draw_rect(Rect2(541,608,198,92),DARK)
		text("%03d" % roundi(absf(speed)*3.6),557,673,62)
		text("KM/H",665,676,23)
		text("R" if reverse_gear else "A%d" % gear,665,645,28,GOLD if reverse_gear else MINT)
	else:
		draw_rect(SCREEN,Color("071220bf"))
		text("DELIVERY COMPLETE" if state=="done" else "PAUSED",0,255,76,PAPER,1280)
		text("+$%d     /     BALANCE   $%d" % [payout,wallet] if state=="done" else "WASD / ARROWS   DRIVE      SPACE   BRAKE      R   DRIVE / REVERSE",0,316,28,GOLD,1280)
		if state=="done": text("Fuel %.2f L   /   Deductions $%d   /   Fleet +$%d   /   Bank -$%d" % [rig.liters,expenses,economy.fleet_net,economy.installment] if online==null else "ONLINE   /   %d JOBS"%online.jobs,0,355,23,PAPER,1280)
		if state=="Pause":
			button("Resume",350,388,180,72,true)
			button("Measure",460,492,360,60,false,"Benchmark   /   300 frames")
			text(report,0,605,25,MINT,1280)
		if online==null: button("Restart",550,388,180,72)
		button("Jobs",750,388,180,72,state=="done")

