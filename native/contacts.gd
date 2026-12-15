extends RefCounted

const AXLES = [-3.59,-.43,.82,7.76,8.99,10.22]
var ground = PackedFloat32Array()
var travel = PackedFloat32Array()
var velocity = PackedFloat32Array()
var normal_force = PackedFloat32Array()
var body_height = 0.0
var drive_grip = 0.0
var brake_grip = 0.0
var bank = 0.0

func _init():
	for buffer in [ground,travel,velocity,normal_force]: buffer.resize(12)

func solve(game,rig,delta):
	drive_grip = 0.0
	brake_grip = 0.0
	body_height = 0.0
	bank = 0.0
	var steps = ceili(delta*120)
	var step = delta/steps
	for index in 12:
		var transverse = 1 if index%2 else -1
		var axle = AXLES[index/2]
		var yaw = game.heading if index<6 else rig.trailer_yaw
		var at = game.distance-axle*cos(yaw)-transverse*1.07*sin(yaw)
		var offset = game.lane+game.curve(game.distance)-game.curve(at)+transverse*1.07*cos(yaw)-axle*sin(yaw)
		var surface = game.road.wheel_surface(at,offset)
		var tonnes = 2.45 if index<2 else ((3.1+rig.kingpin_tonnes)/4 if index<6 else rig.rear_tonnes/6)
		var weight = tonnes*9.81
		var transfer = 1.0-transverse*rig.roll*2.8
		if index<6: transfer += rig.pitch*(-4.0 if index<2 else 2.0)
		var load_force = weight*clampf(transfer,.25,1.75)
		ground[index] = surface
		for iteration in steps:
			var support = maxf(0,weight+tonnes*(160*(surface-travel[index])-18*velocity[index]))
			velocity[index] += step*(support-load_force)/tonnes
			travel[index] = clampf(travel[index]+step*velocity[index],-.14,.14)
			normal_force[index] = support
		var grip = normal_force[index]*(.76-.31*rig.wet)
		if absf(offset-game.road.branch_lane(at,offset))>5.9: grip *= .48
		if index>=2 and index<6: drive_grip += grip
		brake_grip += grip
		if index<6:
			body_height += travel[index]/6
			bank += transverse*travel[index]/6.42
