extends RefCounted

var trailer_yaw = 0.0
var roll = 0.0
var pitch = 0.0
var roll_speed = 0.0
var pitch_speed = 0.0
var rpm = 650.0
var liters = 0.0
var seconds = 0.0
var rear_tonnes = 0.0
var kingpin_tonnes = 0.0
var wheel_angle = 0.0
var rolling = 0.0
var wet = 0.0
const RATIOS = [10.6,7.4,5.2,3.66,2.6,1.84,1.32,.95]
var contacts = preload("res://contacts.gd").new()
var engine_scale = 1.0
var fuel_left = 65.0
var wear = 0.0
var clutch = 0.0

func initialize(game):
	trailer_yaw = game.heading
	var cargo_center = 4.6+0.16*(game.route%5)
	rear_tonnes = (game.job[8]*cargo_center+6.0*5.5)/9.0
	kingpin_tonnes = game.job[8]+6-rear_tonnes
	contacts.solve(game,self,1.0/60)

func advance(game,delta,turn,gas,stop,park):
	seconds += delta
	wet = smoothstep(-.6,.52,cos(seconds*.022)) if game.showers else 0.0
	var mass = 8+kingpin_tonnes+rear_tonnes
	var previous = game.speed
	var braking = stop or park
	contacts.solve(game,self,delta)
	gas = gas and fuel_left>0
	game.brake = move_toward(game.brake,float(braking),delta*(4.2 if braking else 6.0))
	game.throttle = move_toward(game.throttle,float(gas and not braking),delta*(2.8 if gas else 6.0))
	game.shift_timer = maxf(0,game.shift_timer-delta)
	var shaft = absf(game.speed)*60.0/(TAU*.49)*3.45
	if not game.reverse_gear and game.shift_timer==0:
		if shaft*RATIOS[game.gear-1]>1750 and game.gear<8:
			game.gear += 1
			game.shift_timer = 0.32
		elif game.gear>1 and shaft*RATIOS[game.gear-1]<970:
			game.gear = 1 if game.speed<2 else game.gear-1
			game.shift_timer = 0.16
	var ratio = 9.1 if game.reverse_gear else RATIOS[game.gear-1]
	clutch = move_toward(clutch,0 if game.shift_timer>0 else 1,delta*7)
	var demand = clampf(shaft*ratio,650+game.throttle*440,2200)
	rpm = move_toward(rpm,0 if fuel_left<=0 else lerpf(850,demand,clutch),2800*delta)
	var force = 0.0
	if gas and not braking and game.shift_timer==0:
		var torque = 1.98*engine_scale*(1.0-0.24*pow((rpm-1300)/880.0,2))*(1.0-wear*.003)
		var wheel_force = torque*ratio*3.45*.92/.49
		force = game.throttle*clutch*minf(wheel_force,47 if game.reverse_gear else 67*engine_scale)
		force = minf(force,contacts.drive_grip)*(-1 if game.reverse_gear else 1)
	var burn = minf(fuel_left,delta*(1.8+absf(force*game.speed)*.205+game.throttle*4)/3600)
	liters += burn
	fuel_left -= burn
	var drag = 0.104+game.speed*game.speed*0.00025
	if not gas: drag += 0.18
	if absf(game.lane-game.road.branch_lane(game.distance,game.lane))>5.6: drag += absf(game.speed)*0.24
	var stopping = game.brake*minf(contacts.brake_grip,(212 if park else 164)*(1-.2*wet))/mass
	game.speed = move_toward(game.speed+force/mass*delta,0,(drag+stopping)*delta)
	game.speed = clampf(game.speed,-4.0,27.8)
	rolling = fposmod(rolling-game.speed*delta/.49,TAU)
	game.steer = move_toward(game.steer,float(turn),delta*(1.55 if turn else 2.5))
	wheel_angle = game.steer*0.57/(1+game.speed*game.speed*0.035)
	var yaw_rate = game.speed*tan(wheel_angle)/4.05
	game.heading = clampf(game.heading+yaw_rate*delta,-0.75,0.75)
	trailer_yaw += game.speed*sin(game.heading-trailer_yaw)/9.0*delta
	trailer_yaw = clampf(trailer_yaw,game.heading-1.03,game.heading+1.03)
	var acceleration = (game.speed-previous)/delta
	var load = (kingpin_tonnes+8)/20
	roll_speed += (game.speed*yaw_rate*1.1*load-85*roll-13*roll_speed)*delta
	pitch_speed += (acceleration*0.65*load-100*pitch-14*pitch_speed)*delta
	roll += roll_speed*delta
	pitch += pitch_speed*delta
