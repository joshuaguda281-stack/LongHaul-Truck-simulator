extends RefCounted

var vehicles = []
var fines = 0
var incident = -10.0
var rng = RandomNumberGenerator.new()

func initialize(route):
	rng.seed = 175+route
	for index in 18:
		var direction = 1 if index%3==1 else -1
		var speed = 12.0+index%7
		vehicles.append([55+index*97,speed*direction,direction,speed,0.0])

func advance(game,delta,previous):
	var road = game.road
	var elapsed = game.rig.seconds
	for cross in road.junctions:
		var crossing_time = fposmod(elapsed+cross*.013,36)
		if absf(cross-game.distance)<15 and absf(crossing_time-31)<1 and elapsed>incident+2:
			for direction in [-1,1]:
				var across = (crossing_time-31)*14*direction
				var along = cross-game.side*direction*2.2-game.distance
				var center = game.lane+sin(game.heading if along>0 else game.rig.trailer_yaw)*along
				if along>-12.5 and along<6 and absf(across-center)<3.4:
					game.speed *= .25
					game.damage += 180
					incident = elapsed
					break
		if previous+5<cross-6 and game.distance+5>=cross-6 and road.phase(cross,elapsed)==2:
			fines += 100
			game.prompt = "RED LIGHT  /  $100 FINE"
			game.prompt_time = 3
	for vehicle in vehicles:
		var sign_dir = vehicle[2]
		var gap = 1000.0
		var lead = 0.0
		for cross in road.junctions:
			var ahead = (cross-vehicle[0])*sign_dir-8.5
			var color = road.phase(cross,elapsed)
			if ahead>=-0.2 and ahead<gap and (color==2 or (color==1 and vehicle[1]*vehicle[1]<8*ahead)):
				gap = ahead
		for other in vehicles:
			var ahead = (other[0]-vehicle[0])*sign_dir
			if sign_dir==other[2] and ahead>0 and ahead-7<gap:
				gap = ahead-7
				lead = absf(other[1])
		var separation = (game.distance-vehicle[0])*sign_dir
		var target_lane = road.traffic_lane(vehicle[0],sign_dir,game.side)
		var in_lane = absf(game.lane-target_lane)<2.1
		if in_lane and separation>0 and separation-16<gap:
			gap = separation-16
			lead = maxf(0,game.speed*sign_dir)
		var target = minf(vehicle[3],sqrt(maxf(0,lead*lead+5.6*gap)))
		if road.kenya and absf(vehicle[0]-road.circle)<84: target = minf(target,8.5)
		var velocity = move_toward(absf(vehicle[1]),target,delta*(5 if target<absf(vehicle[1]) else 1.6))
		if lead==0: velocity = minf(velocity,maxf(0,gap/delta))
		vehicle[1] = velocity*sign_dir
		vehicle[0] += vehicle[1]*delta
		if vehicle[0]<game.distance-115 or vehicle[0]>game.distance+2000:
			vehicle[0] = game.distance+(rng.randf_range(500,1700) if sign_dir<0 else -90.0)
		var rear = game.distance-11.5*cos(game.rig.trailer_yaw)
		var along = clampf(vehicle[0]-game.distance,rear-game.distance,0)
		var trailer_lane = game.lane+game.curve(game.distance)-game.curve(game.distance+along)+along*tan(game.rig.trailer_yaw)
		var beside = vehicle[0]<game.distance and vehicle[0]>rear-2.3 and absf(trailer_lane-target_lane)<2.1
		if beside or (in_lane and vehicle[0]>=game.distance and vehicle[0]<game.distance+7.4):
			game.speed *= 0.23
			game.damage += 180
			vehicle[0] += 800
