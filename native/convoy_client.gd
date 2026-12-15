extends RefCounted

var socket = WebSocketPeer.new()
var sent = false
var token = ""
var clock = 0
var ready = false
var jobs = 0
var balance = 0
var requested_reverse = false

func connect_to(endpoint):
	if not (endpoint.begins_with("wss://") or endpoint=="ws://127.0.0.1:26782"): return false
	var path = "user://identity-"+endpoint.sha256_text()
	if FileAccess.file_exists(path): token = FileAccess.get_file_as_string(path)
	else:
		token = Crypto.new().generate_random_bytes(32).hex_encode()
		var output = FileAccess.open(path,FileAccess.WRITE)
		if not output: return false
		output.store_string(token)
	return socket.connect_to_url(endpoint)==OK

func step(game):
	socket.poll()
	clock += 1
	if socket.get_ready_state()==WebSocketPeer.STATE_CLOSED or (not ready and clock>600): return false
	if socket.get_ready_state()!=WebSocketPeer.STATE_OPEN: return true
	if not sent:
		socket.send_text(JSON.stringify([token,game.route]))
		sent = true
	if ready and clock%3==0:
		var turn = int(game.held("Right",KEY_RIGHT,KEY_D))-int(game.held("Left",KEY_LEFT,KEY_A))
		socket.send_text(JSON.stringify([turn,game.held("Gas",KEY_UP,KEY_W),game.held("Brake",KEY_DOWN,KEY_S),Input.is_key_pressed(KEY_SPACE),requested_reverse,game.state!="drive"]))
	var latest
	while socket.get_available_packet_count()>0: latest = JSON.parse_string(socket.get_packet().get_string_from_utf8())
	if latest==null: return true
	if not latest is Array or latest.size()!=4 or not latest[0] is Array or latest[0].size()!=21 or not latest[1] is Dictionary: return false
	if not ready:
		ready = true
		game.status = "Connected"
		game.start()
	var snapshot = latest[0]
	game.peers = latest[1]
	for peer in game.peers.values(): peer[3] = Time.get_ticks_msec()
	balance = int(latest[2])
	jobs = int(latest[3])
	var fields = ["distance","lane","heading","speed","steer","gear","reverse_gear","brake","throttle","damage"]
	for index in fields.size(): game.set(fields[index],snapshot[index])
	game.traffic.fines = int(snapshot[10])
	var values = ["trailer_yaw","rpm","liters","seconds","roll","pitch","rolling","wheel_angle"]
	for index in values.size(): game.rig.set(values[index],snapshot[11+index])
	game.rig.fuel_left = 65-game.rig.liters
	game.traffic.vehicles = snapshot[20]
	if snapshot[19]>=0 and game.state!="done":
		game.payout = int(snapshot[19])
		game.wallet = balance
		game.expenses = game.job[5]-game.payout
		game.state = "done"
		game.engine.stop()
		game.world.freeze(true)
	if game.state=="drive":
		game.rig.contacts.solve(game,game.rig,.05)
		game.world.refresh()
		game.engine.pitch_scale = maxf(.1,game.rig.rpm/920.0)
	game.queue_redraw()
	return true
