extends RefCounted

const STEP = 10.0
var offsets = PackedFloat32Array()
var finish = 0.0
var junctions = []
var kenya = false
var station = 0.0
var fork = 0.0
var circle = 540.0

func configure(path, lengths, meters):
	finish = meters
	station = roundf(meters*.45/10)*10
	fork = roundf(meters*.61/10)*10
	junctions = [roundf(meters*0.34/10)*10,roundf(meters*0.76/10)*10]
	var projected = PackedFloat32Array()
	var right = (path[-1]-path[0]).normalized().orthogonal()
	for index in range(int(meters/STEP)+2):
		var goal = lengths[-1]*minf(1,index*STEP/meters)
		var sample = clampi(lengths.bsearch(goal),1,path.size()-1)
		var weight = (goal-lengths[sample-1])/maxf(0.000001,lengths[sample]-lengths[sample-1])
		var point = path[sample-1].lerp(path[sample],weight)
		projected.append((path[0]-point).dot(right)*meters/lengths[-1]*0.68)
	offsets.clear()
	var tangent = 0.0
	var lateral = 0.0
	for index in projected.size():
		offsets.append(lateral)
		var first = maxi(0,index-5)
		var last = mini(index+5,projected.size()-1)
		var target = (projected[last]-projected[first])/((last-first)*STEP)
		tangent = move_toward(tangent,clampf(target,-0.32,0.32),0.026)
		lateral += tangent*STEP

func center(at):
	return baseline(at)-island(at)

func island(at):
	if not kenya: return 0.0
	return 15.5*(1.0-smoothstep(0,64,absf(at-circle)))

func branch(at):
	if not kenya: return 0.0
	return -42.0*(1.0-smoothstep(30,255,absf(at-fork)))

func branch_lane(at,lane):
	var extra = branch(at)
	return extra if absf(lane-extra)<absf(lane) else 0.0

func traffic_lane(at,direction,side):
	return direction*side*2.5+(2*island(at) if direction<0 else 0.0)

func station_stop(at,lane,side):
	return absf(at-station)<13 and lane*side>=4.2 and lane*side<=8.5

func constrain(game):
	var nearest = branch_lane(game.distance,game.lane)
	var limit = 8.5 if absf(game.distance-station)<30 else 7.2
	if absf(game.lane-nearest)>limit:
		game.lane = nearest+signf(game.lane-nearest)*limit
		if absf(game.speed)>3.5:
			game.speed = signf(game.speed)*2
			game.damage += 30
	if kenya and absf(game.distance-circle)<12:
		var clearance = sqrt(144-pow(game.distance-circle,2))
		var outside = baseline(circle)-center(game.distance)-clearance
		if game.lane>outside:
			game.lane = outside
			if game.speed>3:
				game.speed = 2
				game.damage += 45

func move(game,delta):
	var next = clampf(game.distance+game.speed*cos(game.heading)*delta,-40,finish+50)
	if next<=-40 and game.speed<0: game.speed = 0
	game.lane += game.speed*sin(game.heading)*delta+center(game.distance)-center(next)
	game.distance = next
	constrain(game)

func wheel_surface(at,offset):
	var lateral = absf(offset-branch_lane(at,offset))
	if lateral>5.92:
		return -.02+.024*sin(at*2.6+offset*4.0)
	return .006*sin(at*.43+offset*.45)+.002*cos(at*1.92)

func baseline(at):
	if at<=0: return 0.0
	if at>=STEP*(offsets.size()-1): return offsets[-1]+(at/STEP-offsets.size()+1)*(offsets[-1]-offsets[-2])
	var index = int(at/STEP)
	var weight = at/STEP-index
	return cubic_interpolate(offsets[index],offsets[index+1],offsets[maxi(0,index-1)],offsets[mini(index+2,offsets.size()-1)],weight)

func slope(at):
	return (center(at+0.5)-center(at-0.5))

func position(at,lane=0.0,height=0.0):
	return Vector3(center(at)+lane,height,-at)

func phase(at,seconds):
	var cycle = fposmod(seconds+at*0.013,36)
	return 0 if cycle<23 else 1 if cycle<26 else 2
