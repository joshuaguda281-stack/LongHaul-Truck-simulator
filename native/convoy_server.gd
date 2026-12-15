extends RefCounted

class Run:
	var route = 0
	var job
	var side = -1
	var road
	var distance = 0.0
	var lane = 0.0
	var heading = 0.0
	var speed = 0.0
	var steer = 0.0
	var throttle = 0.0
	var brake = 0.0
	var gear = 1
	var reverse_gear = false
	var shift_timer = 0.0
	var showers = false
	var rig = preload("res://dynamics.gd").new()
	var traffic = preload("res://traffic.gd").new()
	var damage = 0
	var prompt = ""
	var prompt_time = 0.0
	var paid = -1
	var controls = [0,false,true,false,false]
	var paused = false

	func curve(at): return road.center(at)

	func initialize(controller,slot):
		route = controller.route
		job = controller.job
		side = controller.side
		road = controller.road
		distance = slot*23.0
		lane = side*2.5
		heading = atan(road.slope(distance))
		rig.initialize(self)
		traffic.initialize(route)

	func tick(delta):
		if paid>=0 or paused: return
		if speed==0 and not controls[1]: reverse_gear = controls[4]
		rig.advance(self,delta,controls[0],controls[1],controls[2],controls[3])
		var previous = distance
		road.move(self,delta)
		traffic.advance(self,delta,previous)
		if distance>=job[4] and (absf(speed)<.3 or distance>=job[4]+50):
			paid = maxi(0,job[5]-damage-traffic.fines-(250 if speed>1 else 0))

	func snapshot():
		return [distance,lane,heading,speed,steer,gear,reverse_gear,brake,throttle,damage,traffic.fines,rig.trailer_yaw,rig.rpm,rig.liters,rig.seconds,rig.roll,rig.pitch,rig.rolling,rig.wheel_angle,paid,traffic.vehicles]

var listener = TCPServer.new()
var connections = {}
var sequence = 0
var tick_count = 0

func start():
	var result = listener.listen(26782,"127.0.0.1")
	if result==OK: print("Long Haul dedicated server ready on loopback port 26782")
	return result

func receive(controller,session,packet):
	if not packet is Array: return false
	if session.run==null:
		if packet.size()!=2 or not packet[0] is String or not packet[1] is float: return false
		if packet[0].length()!=64 or not packet[0].is_valid_hex_number(): return false
		var key = packet[0].sha256_text()
		var route = int(packet[1])
		if route<0 or route>=controller.JOBS.size(): return false
		var slot = 0
		for other in connections.values():
			if other.key==key: return false
			if other.run!=null and other.run.route==route: slot += 1
		if slot>=6: return false
		controller.road = preload("res://corridor.gd").new()
		controller.select_route(route)
		session.run = Run.new()
		session.run.initialize(controller,slot)
		session.key = key
		session.path = "user://driver-"+key+".cfg"
		session.profile.load(session.path)
		return true
	if packet.size()!=6 or not packet[0] is float or absf(packet[0])>1: return false
	for index in range(1,6):
		if not packet[index] is bool: return false
	session.run.controls = packet
	session.run.paused = packet[5]
	return true

func step(controller,delta):
	tick_count += 1
	if listener.is_connection_available():
		var stream = listener.take_connection()
		if connections.size()<24:
			var socket = WebSocketPeer.new()
			socket.inbound_buffer_size = 4096
			socket.max_queued_packets = 24
			if socket.accept_stream(stream)==OK:
				sequence += 1
				connections[sequence] = {"socket":socket,"run":null,"last":tick_count,"profile":ConfigFile.new(),"key":"","saved":false}
	for identity in connections.keys():
		var session = connections[identity]
		var socket = session.socket
		socket.poll()
		if socket.get_ready_state()==WebSocketPeer.STATE_CLOSED or tick_count-session.last>600:
			connections.erase(identity)
			continue
		if socket.get_ready_state()!=WebSocketPeer.STATE_OPEN: continue
		while socket.get_available_packet_count()>0:
			var raw = socket.get_packet()
			if raw.size()>160 or not receive(controller,session,JSON.parse_string(raw.get_string_from_utf8())):
				socket.close(1008,"Invalid request or session already active")
				break
			session.last = tick_count
		var run = session.run
		if run==null: continue
		if tick_count-session.last>24: run.controls = [0,false,true,false,false]
		run.tick(delta)
		var cash = session.profile.get_value("driver","cash",0)
		var jobs = session.profile.get_value("driver","jobs",0)
		if run.paid>=0 and not session.saved:
			cash += run.paid
			jobs += 1
			session.profile.set_value("driver","cash",cash)
			session.profile.set_value("driver","jobs",jobs)
			session.saved = true
			if session.profile.save(session.path)!=OK: push_error("Account save failed")
		if tick_count%3 or socket.get_current_outbound_buffered_amount()>8192: continue
		var others = {}
		for other_id in connections:
			var other = connections[other_id].run
			if identity==other_id or other==null or run.route!=other.route or other.paid>=0: continue
			others[str(other_id)] = [other.route,other.distance,other.lane,0,other.heading,other.rig.trailer_yaw]
		socket.send_text(JSON.stringify([run.snapshot(),others,cash,jobs]))
