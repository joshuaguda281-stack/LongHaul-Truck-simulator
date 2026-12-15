extends RefCounted

const MODELS = ["tractor","atlas","summit"]
const NAMES = ["Rift 420","Atlas 480","Summit 560"]
const POWER = [1.0,1.14,1.32]
const PRICE = [7400,10300,13800]
const DRIVERS = ["Amina","Kamau","Njeri","Otieno"]
const SAVE = "user://haul3.cfg"
var cash = 0
var debt = 0
var owned = []
var active = 0
var selected = 0
var slots = 1
var jobs = 0
var hires = 0
var low = OS.has_feature("mobile")
var last = "Choose your truck or open a service."
var record = []
var fleet_net = 0
var installment = 0

func truck(kind):
	return {"kind":kind,"fuel":50.0,"wear":0.0,"km":0.0,"driver":"","earned":0}

func load_profile():
	var data = ConfigFile.new()
	if data.load(SAVE)!=OK and data.load(SAVE+".backup")!=OK:
		owned = [truck(0)]
		cash = FileAccess.get_file_as_string("user://balance").to_int() if FileAccess.file_exists("user://balance") else 0
		return
	for key in data.get_section_keys("company"):
		if key in fields(): set(key,data.get_value("company",key))

func fields():
	return ["cash","debt","owned","active","slots","jobs","hires","low","record"]

func save():
	var data = ConfigFile.new()
	for key in fields(): data.set_value("company",key,get(key))
	if data.save(SAVE+".tmp")!=OK:
		last = "Save failed: check device storage"
		return
	if FileAccess.file_exists(SAVE): DirAccess.rename_absolute(SAVE,SAVE+".backup")
	if DirAccess.rename_absolute(SAVE+".tmp",SAVE)!=OK: last = "Could not commit save"

func asset(): return MODELS[owned[active].kind]

func prepare(rig):
	var unit = owned[active]
	rig.fuel_left = unit.fuel
	rig.wear = unit.wear
	rig.engine_scale = POWER[unit.kind]

func account(amount,reason):
	cash += amount
	last = reason+"   "+("+" if amount>=0 else "-")+"$"+str(abs(amount))
	record.push_front(last)
	if record.size()>8: record.pop_back()

func cost(unit,repair):
	return ceili(unit.wear*8.0) if repair else ceili(maxf(0,65-unit.fuel)*1.38)

func service(repair):
	var unit = owned[active]
	var bill = cost(unit,repair)
	if bill<=0: return "Already serviced"
	if cash<bill: return "Insufficient cash / use bank or emergency diesel"
	if repair: unit.wear = 0.0
	else: unit.fuel = 65.0
	account(-bill,"Workshop" if repair else "Diesel")
	save()
	return last

func settle(payout):
	jobs += 1
	account(payout,"Delivery")
	fleet_net = 0
	for unit in owned:
		if unit.driver.is_empty() or unit.wear>=90: continue
		var receipts = 920+unit.kind*150+jobs%4*52
		var net = receipts-310-90-ceili(unit.wear*1.5)
		unit.wear = minf(100,unit.wear+4)
		unit.km += 160
		unit.earned += net
		fleet_net += net
		account(net,unit.driver+" / net freight")
	installment = mini(cash,mini(debt,650))
	if installment>0:
		debt -= installment
		account(-installment,"Loan payment")
	save()

func action(command):
	var unit = owned[active]
	match command:
		"Model": selected = (selected+1)%3
		"Buy":
			if owned.size()>=slots: return "Add a garage bay first"
			if cash<PRICE[selected]: return "Insufficient funds"
			owned.append(truck(selected))
			account(-PRICE[selected],"Purchased "+NAMES[selected])
		"Bay":
			if slots>=5: return "Garage at capacity"
			if cash<1800: return "Insufficient funds"
			slots += 1
			account(-1800,"Garage expansion")
		"Credit":
			if debt>0: return "Repay the current loan first"
			debt = 16500
			account(15000,"Business loan")
		"Pay":
			var amount = mini(debt,mini(cash,1000))
			if amount<=0: return "No payment available"
			debt -= amount
			account(-amount,"Extra repayment")
		"Hire":
			if cash<550: return "Recruitment costs $550"
			for spare in owned:
				if not is_same(spare,unit) and spare.driver.is_empty():
					spare.driver = DRIVERS[hires]
					hires += 1
					account(-550,"Hired "+spare.driver)
					save()
					return last
			return "Purchase a spare truck first"
		"Fuel": return service(false)
		"Repair": return service(true)
		"Select":
			if owned.size()==1: return "You own one vehicle"
			var next = (active+1)%owned.size()
			unit.driver = owned[next].driver
			owned[next].driver = ""
			active = next
			last = "Driving "+NAMES[owned[active].kind]+" / staff reassigned"
		"Graphics": low = not low
		"Rescue":
			if unit.fuel>=5: return "Emergency credit available below 5 L"
			unit.fuel += 15
			debt += 35
			last = "15 L delivered / $35 added to debt"
	save()
	return last

func panel(game):
	var unit = owned[active]
	game.draw_texture_rect(game.images[7],game.SCREEN,false)
	game.draw_rect(game.SCREEN,Color("07151df2"))
	game.text("LONG HAUL    /    TRANSPORT COMPANY",45,51,25,game.GOLD)
	game.text("$%d    CASH      /      $%d   DUE      /      %d   JOBS" % [cash,debt,jobs],502,51,25,game.MINT)
	game.button("Jobs",1075,20,165,52,true)
	game.text("Fleet   %d / %d bays" % [owned.size(),slots],45,119,38)
	game.text("Dealership",473,119,38)
	game.text("Business bank",891,119,38)
	for index in owned.size():
		var vehicle = owned[index]
		var driver = "YOU" if index==active else (vehicle.driver if vehicle.driver else "Spare")
		game.text("%s   /   %s   /   %d%%   /   %d km" % [NAMES[vehicle.kind],driver,100-vehicle.wear,vehicle.km],45,159+index*29,21,game.MINT if index==active else game.PAPER)
	game.text("%s     $%d" % [NAMES[selected],PRICE[selected]],473,163,31,game.GOLD)
	game.text("%d hp    /    65 L tank   /   automatic" % [int(NAMES[selected].get_slice(" ",1))],473,198,21)
	game.button("Model",473,226,163,58,false,"Browse")
	game.button("Buy",651,226,178,58,true,"Buy truck")
	game.text("Borrow $15,000   /   repay $16,500",891,159,22)
	game.text("Up to $650 per completed haul",891,191,22)
	game.button("Credit",891,226,158,58,false,"Borrow")
	game.button("Pay",1063,226,173,58,false,"Pay $1k max")
	game.button("Select",45,315,173,58,false,"Swap truck")
	game.button("Bay",231,315,190,58,false,"Bay   $1,800")
	game.text("Depot   /   %.1f L   /   %.1f%% condition" % [unit.fuel,100-unit.wear],45,428,25)
	game.button("Fuel",45,454,177,58,false,"Fill   $%d"%cost(unit,false))
	game.button("Repair",234,454,187,58,false,"Repair   $%d"%cost(unit,true))
	game.button("Rescue",45,529,376,53,false,"Low fuel credit   /   15 L")
	game.button("Hire",473,315,356,58,false,"Recruit driver   $550")
	game.text("Staff run one job per delivery.",473,417,23)
	game.text("Wages $310   /   fuel $90   +   wear",473,449,23)
	game.text("Below 11% condition: swap and repair.",473,481,22)
	game.button("Graphics",473,529,356,53,false,"Graphics   /   "+("Eco" if low else "High"))
	game.text("Transactions",891,353,32)
	for index in record.size(): game.text(record[index],891,392+index*29,22,game.MINT if "+" in record[index] else game.PAPER)
	game.text(last,45,669,27,game.GOLD)
