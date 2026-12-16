// Heavy-Truck Aerodynamics, Tire Friction Circle & 2nd-Order Suspension Weight Transfer Physics

export const TRUCK_CONFIGS = [
  {
    id: 'tractor',
    label: '4x2 Euro Tractor',
    axles: '4x2',
    tareTons: 7.6,
    wheelbase: 5.15,
    trackWidth: 2.14,
    cgHeight: 1.42,
    frontBias: 0.48,
    driveShare: 0.52,
    dragArea: 5.35, // Cd * A (m^2)
    rollStiffness: 26,
    rollDamping: 5.8,
    pitchStiffness: 32,
    pitchDamping: 6.4,
    powerScale: 1.0,
    topFactor: 1.0,
    wheelStations: [-3.59, 0.45],
    desc: 'Short 5.15 m wheelbase • Agile cornering, lighter tare mass'
  },
  {
    id: 'atlas',
    label: '6x4 Heavy Hauler',
    axles: '6x4',
    tareTons: 9.4,
    wheelbase: 5.95,
    trackWidth: 2.24,
    cgHeight: 1.48,
    frontBias: 0.42,
    driveShare: 0.68,
    dragArea: 6.25,
    rollStiffness: 34,
    rollDamping: 6.8,
    pitchStiffness: 40,
    pitchDamping: 7.2,
    powerScale: 1.15,
    topFactor: 0.96,
    wheelStations: [-3.59, -0.43, 0.82],
    desc: 'Twin-drive tandem • +15% pulling torque, high axle grip'
  },
  {
    id: 'summit',
    label: '6x2 Aero Longnose',
    axles: '6x2',
    tareTons: 8.4,
    wheelbase: 6.35,
    trackWidth: 2.18,
    cgHeight: 1.35,
    frontBias: 0.45,
    driveShare: 0.58,
    dragArea: 4.2,
    rollStiffness: 30,
    rollDamping: 6.4,
    pitchStiffness: 35,
    pitchDamping: 6.8,
    powerScale: 1.06,
    topFactor: 1.08,
    wheelStations: [-3.59, -0.43, 0.82],
    desc: 'Low-drag 4.20 m² aero skirts • Highest highway cruise speed'
  }
]

export const SUSPENSION_SETUPS = [
  {
    id: 'comfort',
    label: 'Comfort Air',
    stiffMul: 0.72,
    dampMul: 0.8,
    rideOffset: 0.045,
    desc: 'Plush air-spring travel • Noticeable body lean & pitch dive'
  },
  {
    id: 'standard',
    label: 'Balanced Fleet',
    stiffMul: 1.0,
    dampMul: 1.0,
    rideOffset: 0,
    desc: 'Factory European highway spring & damper balance'
  },
  {
    id: 'heavy',
    label: 'Stiff Anti-Roll',
    stiffMul: 1.44,
    dampMul: 1.25,
    rideOffset: -0.04,
    desc: 'Firm sway bars • Sharp load recovery, reduced cab roll'
  }
]

export const TIRE_COMPOUNDS = [
  {
    id: 'eco',
    label: 'Highway Eco',
    dryMu: 0.84,
    wetMu: 0.58,
    crr: 0.0052,
    loadSens: 0.14,
    desc: 'Ultra-low rolling drag • Needs earlier braking in rain'
  },
  {
    id: 'allseason',
    label: 'All-Season',
    dryMu: 0.95,
    wetMu: 0.72,
    crr: 0.0068,
    loadSens: 0.11,
    desc: 'Balanced dry & wet highway compound'
  },
  {
    id: 'grip',
    label: 'Grip Pro',
    dryMu: 1.09,
    wetMu: 0.85,
    crr: 0.0085,
    loadSens: 0.08,
    desc: 'Maximum dry/wet cornering & braking bite'
  }
]

const byId = (list, id) => list.find(item => item.id === id) || list[0]

export function resolveTruckSpec(state, cargoTons = 18, free = false) {
  const chassis = byId(TRUCK_CONFIGS, state.truckModel || 'tractor')
  const suspension = byId(SUSPENSION_SETUPS, state.suspensionType || 'standard')
  const compound = byId(TIRE_COMPOUNDS, state.tireCompound || 'allseason')

  const engineLvl = state.engine || 0
  const tireLvl = state.tires || 0
  const brakeLvl = state.brakes || 0

  const totalTons = chassis.tareTons + (free ? 0 : cargoTons)
  const massKg = totalTons * 1000

  // Trailer bluff area adds drag when hauling freight
  const dragArea = chassis.dragArea + (free ? 0 : 1.55)
  const dryMu = compound.dryMu * (1 + tireLvl * 0.06)
  const wetMu = compound.wetMu * (1 + tireLvl * 0.075)

  const enginePowerKw = (340 + engineLvl * 58) * chassis.powerScale
  const maxSpeedMs = (28.5 + engineLvl * 1.9) * chassis.topFactor * (free ? 1.05 : 1)
  const brakeForceBase = (free ? 6.4 : 5.45) * (1 + brakeLvl * 0.18 + tireLvl * 0.08)

  return {
    chassis,
    suspension,
    compound,
    totalTons,
    massKg,
    dragArea,
    dryMu,
    wetMu,
    crr: compound.crr,
    loadSens: compound.loadSens,
    enginePowerKw,
    maxSpeedMs,
    brakeForceBase,
    rollStiffness: chassis.rollStiffness * suspension.stiffMul,
    rollDamping: chassis.rollDamping * suspension.dampMul,
    pitchStiffness: chassis.pitchStiffness * suspension.stiffMul,
    pitchDamping: chassis.pitchDamping * suspension.dampMul,
    rideOffset: suspension.rideOffset
  }
}

export function createSuspensionState() {
  return {
    pitch: 0,
    pitchVel: 0,
    roll: 0,
    rollVel: 0,
    heave: 0,
    heaveVel: 0,
    frontLoadPct: 45,
    rearLoadPct: 55,
    leftLoadPct: 50,
    rightLoadPct: 50,
    gripUsedPct: 0,
    aeroKw: 0,
    surfaceMu: 0.95,
    tractionLimited: false,
    understeerSlip: 0
  }
}

const GRAVITY = 9.81
const AIR_DENSITY_DRY = 1.225
const AIR_DENSITY_RAIN = 1.245
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v))

export function stepSuspensionAndLoads(sus, spec, { delta, ax, ay, velocity, raining, onShoulder, draftingFactor = 1, roadBump = 0 }) {
  const { chassis, massKg, dragArea, dryMu, wetMu, crr, rollStiffness, rollDamping, pitchStiffness, pitchDamping } = spec

  // 1. Surface Friction Coefficient (dry tarmac vs rain vs shoulder gravel)
  let mu = raining ? wetMu : dryMu
  if (onShoulder) mu *= 0.72
  sus.surfaceMu = mu

  // 2. Aerodynamic Drag Force & Power (kW)
  const rho = raining ? AIR_DENSITY_RAIN : AIR_DENSITY_DRY
  const effCdA = dragArea * draftingFactor
  const aeroForceN = 0.5 * rho * effCdA * velocity * Math.abs(velocity)
  const aeroAccel = aeroForceN / massKg
  sus.aeroKw = Math.round((Math.abs(aeroForceN * velocity) / 1000) * 10) / 10

  // 3. Rolling Resistance Deceleration (m/s^2)
  const shoulderRollMul = onShoulder ? 2.15 : 1.0
  const wetRollMul = raining ? 1.18 : 1.0
  const rollDecel = crr * GRAVITY * shoulderRollMul * wetRollMul

  // 4. Longitudinal & Lateral Suspension Weight Transfer
  // Static axle weight: frontBias on steer axle, (1 - frontBias) on rear/drive
  const totalWeightN = massKg * GRAVITY
  // Braking (ax < 0) shifts load forward; acceleration (ax > 0) shifts load rearward
  const longTransferN = (massKg * ax * chassis.cgHeight) / chassis.wheelbase
  const frontLoadN = clamp(totalWeightN * chassis.frontBias - longTransferN, totalWeightN * 0.18, totalWeightN * 0.82)
  const rearLoadN = totalWeightN - frontLoadN
  const frontPct = Math.round((frontLoadN / totalWeightN) * 100)
  sus.frontLoadPct = frontPct
  sus.rearLoadPct = 100 - frontPct

  // Lateral load transfer during cornering
  const latTransferN = (massKg * ay * chassis.cgHeight) / chassis.trackWidth
  const leftLoadN = clamp(totalWeightN * 0.5 - latTransferN, totalWeightN * 0.16, totalWeightN * 0.84)
  sus.leftLoadPct = Math.round((leftLoadN / totalWeightN) * 100)
  sus.rightLoadPct = 100 - sus.leftLoadPct

  // Drive-axle normal fraction available for forward tractive grip
  const rearRatio = rearLoadN / totalWeightN
  const driveLoadRatio = clamp(chassis.driveShare * (rearRatio / (1 - chassis.frontBias)), 0.32, 0.88)

  // 5. 2nd-Order Spring-Damper Body Pitch, Roll & Heave ODE
  const targetPitchTorque = clamp(-ax * 0.0082, -0.055, 0.045) * pitchStiffness
  const pitchAcc = targetPitchTorque - pitchStiffness * sus.pitch - pitchDamping * sus.pitchVel
  sus.pitchVel += pitchAcc * delta
  sus.pitch = clamp(sus.pitch + sus.pitchVel * delta, -0.055, 0.045)

  const targetRollTorque = clamp(ay * 0.0115, -0.09, 0.09) * rollStiffness
  const rollAcc = targetRollTorque - rollStiffness * sus.roll - rollDamping * sus.rollVel
  sus.rollVel += rollAcc * delta
  sus.roll = clamp(sus.roll + sus.rollVel * delta, -0.09, 0.09)

  const heaveStiffness = pitchStiffness * 1.4
  const heaveDamping = pitchDamping * 1.35
  const heaveAcc = roadBump * heaveStiffness - heaveStiffness * sus.heave - heaveDamping * sus.heaveVel
  sus.heaveVel += heaveAcc * delta
  sus.heave = clamp(sus.heave + sus.heaveVel * delta, -0.06, 0.06)

  return {
    mu,
    aeroAccel,
    rollDecel,
    driveLoadRatio,
    frontLoadRatio: frontLoadN / totalWeightN
  }
}
