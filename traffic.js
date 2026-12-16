import * as THREE from 'three'
import { attachWheels, buildGlbTrailer, buildGlbTrafficCar, buildGlbTruck } from './models.js'

const { abs, atan, cos, max, min, PI, random, sin, sqrt } = Math
const clamp = (v, lo, hi) => max(lo, min(v, hi))

const SEDAN_PAINTS = [0xcad2d8, 0x223c5c, 0x8f221b, 0x274e3b, 0x3b424c, 0xc7b28a]
const TRAILER_PAINTS = [0x204458, 0x1e5c4e, 0x8b3a22, 0x3b4856, 0x5c6873]

function addContactShadow(model, width, length, offsetZ) {
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(width, length),
    new THREE.MeshBasicMaterial({ color: 0x05070d, transparent: true, opacity: 0.48, depthWrite: false })
  )
  shadow.rotation.x = -PI / 2
  shadow.position.set(0, 0.045, offsetZ)
  model.add(shadow)
}

function attachVehicleLights(model, heavy, isTruck) {
  const headMat = new THREE.MeshBasicMaterial({ color: 0x9aa4ad })
  const tailMat = new THREE.MeshBasicMaterial({ color: 0x620c08 })
  const leftSigMat = new THREE.MeshBasicMaterial({ color: 0x4a3308 })
  const rightSigMat = new THREE.MeshBasicMaterial({ color: 0x4a3308 })

  const headZ = isTruck ? -5.19 : -2.31
  const headY = isTruck ? 0.96 : 0.81
  const headX = isTruck ? 1.02 : 0.64
  const tailZ = heavy ? 11.52 : 2.31
  const tailY = heavy ? 0.81 : 0.80
  const tailX = heavy ? 0.91 : 0.64

  const hlGeo = new THREE.BoxGeometry(isTruck ? 0.34 : 0.36, isTruck ? 0.2 : 0.14, 0.05)
  const tlGeo = new THREE.BoxGeometry(heavy ? 0.52 : 0.34, heavy ? 0.16 : 0.16, 0.06)
  const sigGeo = new THREE.BoxGeometry(heavy ? 0.2 : 0.14, 0.13, 0.06)

  for (const s of [-1, 1]) {
    const hl = new THREE.Mesh(hlGeo, headMat)
    hl.position.set(s * headX, headY, headZ)
    model.add(hl)

    const tl = new THREE.Mesh(tlGeo, tailMat)
    tl.position.set(s * tailX, tailY, tailZ)
    model.add(tl)

    const sig = new THREE.Mesh(sigGeo, s < 0 ? leftSigMat : rightSigMat)
    sig.position.set(s * (tailX + (heavy ? 0.28 : 0.2)), tailY, tailZ)
    model.add(sig)
  }

  return { headMat, tailMat, leftSigMat, rightSigMat }
}

function attachPoliceBar(model) {
  const barGroup = new THREE.Group()
  barGroup.position.set(0, 1.56, -0.15)
  const base = new THREE.Mesh(
    new THREE.BoxGeometry(1.12, 0.08, 0.24),
    new THREE.MeshStandardMaterial({ color: 0x161c26, roughness: 0.4, metalness: 0.55 })
  )
  const leftMat = new THREE.MeshBasicMaterial({ color: 0x16386e })
  const rightMat = new THREE.MeshBasicMaterial({ color: 0x6e1414 })
  const leftLens = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.1, 0.2), leftMat)
  leftLens.position.set(-0.34, 0.04, 0)
  const rightLens = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.1, 0.2), rightMat)
  rightLens.position.set(0.34, 0.04, 0)
  const badge = new THREE.Mesh(
    new THREE.BoxGeometry(1.86, 0.34, 1.35),
    new THREE.MeshStandardMaterial({ color: 0xf4f6f9, roughness: 0.38, metalness: 0.15 })
  )
  badge.position.set(0, 0.84, -0.15)
  barGroup.add(base, leftLens, rightLens)
  model.add(barGroup, badge)
  return { leftMat, rightMat }
}

export function createTraffic({
  scene,
  renderer,
  convoy,
  africa,
  sideOfRoad,
  free,
  loop,
  curve,
  slope,
  uphill,
  grade,
  roadwork = null,
  density = 'normal'
}) {
  if (convoy) {
    return {
      vehicles: [],
      step: () => ({ oncomingAlert: false, nearbyCount: 0, patrolAlert: false }),
      shiftLoop: () => {}
    }
  }

  const count = density === 'heavy' ? 26 : density === 'light' ? 12 : 19
  const vehicles = []

  for (let i = 0; i < count; i++) {
    const dir = i % 9 < 4 ? 1 : -1 // ~44% same-direction, ~56% oncoming
    const heavy = i % 4 === 1
    const isPolice = !heavy && (i === 4 || i === 14)
    const kind = heavy ? 'truck' : isPolice ? 'police' : africa && i % 5 === 2 ? 'matatu' : i % 5 === 3 ? 'taxi' : 'saloon'

    const root = new THREE.Group()
    let cabGroup = root
    let trailerGroup = null
    let wheels = []
    let policeBar = null

    if (heavy) {
      const rig = buildGlbTruck(['tractor', 'atlas', 'summit'][i % 3], false)
      const tr = buildGlbTrailer(TRAILER_PAINTS[i % TRAILER_PAINTS.length], false)
      cabGroup = rig.group
      trailerGroup = tr.group
      root.add(cabGroup, trailerGroup)
      if (renderer) {
        wheels = [
          ...attachWheels(cabGroup, [-3.59, -0.43, 0.82], { detailed: false }),
          ...attachWheels(trailerGroup, [7.76, 8.99, 10.22], { detailed: false })
        ]
      }
      addContactShadow(cabGroup, 2.6, 7.2, -1.6)
      addContactShadow(trailerGroup, 2.7, 12.6, 5.15)
    } else {
      const paint = isPolice ? 0x16263d : SEDAN_PAINTS[i % SEDAN_PAINTS.length]
      const car = buildGlbTrafficCar(isPolice ? 'saloon' : kind, paint)
      root.add(car)
      if (isPolice) policeBar = attachPoliceBar(root)
      addContactShadow(root, 2.0, 4.7, 0)
    }

    const lights = attachVehicleLights(root, heavy, heavy)
    if (renderer) scene.add(root)

    const desiredSpeed = heavy
      ? 15.5 + (i % 4) * 1.1
      : kind === 'saloon'
        ? 22.5 + (i % 5) * 1.5
        : 18.5 + (i % 4) * 1.2

    const homeLane = (dir < 0 ? -2.5 : 2.5) * sideOfRoad
    const startPos = dir > 0 ? 75 + i * 78 : 140 + i * 74

    vehicles.push({
      model: root,
      cab: cabGroup,
      trailer: trailerGroup,
      wheels,
      lights,
      policeBar,
      isPolice,
      heavy,
      kind,
      dir,
      position: startPos,
      velocity: desiredSpeed * dir,
      speed: desiredSpeed,
      desiredSpeed,
      homeLane,
      lane: homeLane,
      laneVel: 0,
      passing: false,
      passTimer: 0,
      braking: false,
      flashing: false,
      signal: 0, // -1 left, +1 right
      length: heavy ? 17.0 : 4.7
    })
  }

  function respawn(v, playerDist) {
    if (v.dir < 0) {
      v.position = playerDist + 560 + random() * 440
    } else {
      // Spawn either ahead in flow or catching up behind player
      v.position = random() < 0.65 ? playerDist + 240 + random() * 460 : playerDist - 65 - random() * 55
    }
    v.lane = v.homeLane
    v.laneVel = 0
    v.passing = false
    v.passTimer = 0
    v.signal = 0
    v.speed = v.desiredSpeed * (0.85 + random() * 0.15)
    v.velocity = v.speed * v.dir
  }

  function step({ delta, playerDist, playerLane, playerVel, playerHeading, trailerAngle, night, raining, overSpeed = false, time, onCrash }) {
    let oncomingAlert = false
    let patrolAlert = false
    let nearbyCount = 0

    // Player trailer center for full rig collision & AI awareness
    const trailerDist = playerDist - 6.2 * cos(trailerAngle)
    const trailerLane = playerLane + curve(playerDist) - curve(trailerDist) - 6.2 * sin(trailerAngle)

    for (let i = 0; i < vehicles.length; i++) {
      const v = vehicles[i]
      const prevSpeed = v.speed

      // Recycle out-of-range vehicles smoothly
      if (v.position < playerDist - 135 || v.position > playerDist + 1080) {
        respawn(v, playerDist)
      }

      // 1. Scan ahead for lead vehicle in same lane
      let gap = 999
      let leadSpeed = v.desiredSpeed
      let blockedBySlow = false

      for (let j = 0; j < vehicles.length; j++) {
        if (i === j) continue
        const other = vehicles[j]
        if (other.dir !== v.dir) continue
        const ahead = (other.position - v.position) * v.dir
        if (ahead > 0 && abs(other.lane - v.lane) < 2.2) {
          const clearance = ahead - (v.heavy || other.heavy ? 14.5 : 8.2)
          if (clearance < gap) {
            gap = clearance
            leadSpeed = other.speed
            if (other.speed < v.desiredSpeed - 2.4 && clearance < 46) blockedBySlow = true
          }
        }
      }

      // Check player truck & trailer as obstacle in v's lane
      const playerAhead = (playerDist - v.position) * v.dir
      if (v.dir > 0 && playerAhead > -4 && abs(playerLane - v.lane) < 2.25) {
        const clearance = playerAhead - (v.heavy ? 15.5 : 10.5)
        if (clearance > -6 && clearance < gap) {
          gap = max(0.5, clearance)
          leadSpeed = max(0, playerVel)
          if (playerVel < v.desiredSpeed - 2.4 && clearance < 48) blockedBySlow = true
        }
      }
      if (v.dir > 0 && trailerDist - v.position > 0 && abs(trailerLane - v.lane) < 2.25) {
        const clearance = (trailerDist - v.position) - 9.5
        if (clearance > -4 && clearance < gap) {
          gap = max(0.5, clearance)
          leadSpeed = max(0, playerVel)
        }
      }

      // 2. Overtaking decision for faster civilian cars
      const passingLane = -2.5 * sideOfRoad
      v.passTimer = max(0, v.passTimer - delta)

      if (v.dir > 0 && !v.heavy) {
        if (!v.passing && blockedBySlow && abs(v.lane - v.homeLane) < 0.45 && v.passTimer <= 0) {
          let laneClear = true
          // Must have clean oncoming visibility + no nearby player/peer in passing lane
          if (abs(playerLane - passingLane) < 2.35 && abs(playerDist - v.position) < 42) laneClear = false
          for (let j = 0; j < vehicles.length && laneClear; j++) {
            if (i === j) continue
            const other = vehicles[j]
            if (other.dir < 0) {
              const rel = other.position - v.position
              if (rel > -28 && rel < 190) laneClear = false
            } else if (abs(other.lane - passingLane) < 2.2) {
              const rel = other.position - v.position
              if (rel > -28 && rel < 45) laneClear = false
            }
          }
          if (laneClear) {
            v.passing = true
            v.passTimer = 5.5
          }
        } else if (v.passing) {
          // Check if oncoming threat forces abort OR we have safely passed
          let threatAhead = false
          let stillBeside = false
          for (let j = 0; j < vehicles.length; j++) {
            if (i === j) continue
            const other = vehicles[j]
            if (other.dir < 0 && other.position - v.position > 0 && other.position - v.position < 115) {
              threatAhead = true
            }
            if (other.dir > 0 && abs(other.lane - v.homeLane) < 2.1) {
              const rel = other.position - v.position
              if (rel > -18 && rel < 16) stillBeside = true
            }
          }
          if (abs(playerLane - v.homeLane) < 2.2 && abs(playerDist - v.position) < 22) stillBeside = true

          if ((!stillBeside && v.passTimer < 3.6) || (threatAhead && !stillBeside)) {
            v.passing = false
            v.passTimer = 3.0
          }
        }
      }

      let targetLane = v.passing ? passingLane : v.homeLane
      // Yield slightly toward center line around highway roadworks cones
      if (roadwork && v.position > roadwork.start - 45 && v.position < roadwork.end + 35 && v.dir > 0) {
        targetLane = 1.35 * sideOfRoad
      }
      const laneDiff = targetLane - v.lane
      const maxLatSpeed = v.heavy ? 1.8 : 3.2
      const desiredLatVel = clamp(laneDiff * 2.1, -maxLatSpeed, maxLatSpeed)
      v.laneVel += (desiredLatVel - v.laneVel) * min(1, delta * 6)
      v.lane += v.laneVel * delta

      // Turn signal during lane change
      if (abs(laneDiff) > 0.35) {
        v.signal = laneDiff > 0 ? 1 : -1
      } else {
        v.signal = 0
      }

      // 3. Target speed (curve moderation + IDM safe following + oncoming reaction)
      const lookCurve = abs(atan(slope(v.position + 18 * v.dir)) - atan(slope(v.position)))
      const curveCap = clamp(29 - lookCurve * 42, 13, 30)
      const hillDrag = v.heavy ? clamp(-grade(v.position) * v.dir * 38, -3.5, 2.0) : 0
      let desired = min(v.desiredSpeed + (v.passing ? 4.2 : 0) + hillDrag, curveCap)

      // Oncoming AI defensive flash & slight slow when player drifts into oncoming lane
      v.flashing = false
      if (v.dir < 0) {
        const distToPlayer = v.position - playerDist
        if (distToPlayer > 0 && distToPlayer < 110 && playerLane * sideOfRoad < -0.35) {
          v.flashing = true
          oncomingAlert = true
          desired *= 0.78
        }
      }

      if (gap < 75) {
        const safeSpeed = gap <= 2 ? 0 : min(desired, sqrt(max(0, leadSpeed * leadSpeed + 5.2 * max(0, gap - 3))))
        desired = min(desired, safeSpeed)
      }

      const accelRate = desired < v.speed ? (v.heavy ? 5.2 : 7.5) : v.heavy ? 1.7 : 3.2
      v.speed += clamp(desired - v.speed, -accelRate * delta, accelRate * delta)
      v.velocity = v.speed * v.dir
      v.position += v.velocity * delta

      const accel = (v.speed - prevSpeed) / max(0.0001, delta)
      v.braking = accel < -0.85 || v.speed < 2.0

      // 4. Collision check against player tractor cab AND articulated trailer
      const halfLen = v.heavy ? 8.3 : 2.5
      const cabHit = abs(v.position - playerDist) < halfLen + 3.8 && abs(v.lane - playerLane) < 2.12
      const trailerHit = abs(v.position - trailerDist) < halfLen + 6.1 && abs(v.lane - trailerLane) < 2.15
      if (cabHit || trailerHit) {
        onCrash(v.heavy ? 18 : 13)
        respawn(v, playerDist)
      }

      // 5. Update 3D transform, steering yaw during lane changes, spinning wheels & lights
      const distFromPlayer = abs(v.position - playerDist)
      if (distFromPlayer < 220) nearbyCount++
      v.model.visible = distFromPlayer < 410
      if (!v.model.visible) continue

      const roadYaw = atan(slope(v.position))
      const laneSteerYaw = v.speed > 1 ? atan(v.laneVel / (v.speed * v.dir)) * 0.75 : 0
      const yaw = roadYaw + (v.dir < 0 ? PI : 0) + laneSteerYaw

      v.model.position.set(curve(v.position) + v.lane, uphill(v.position), -v.position)
      v.model.rotation.set(atan(grade(v.position) * cos(yaw)), -yaw, 0, 'YXZ')

      if (v.trailer) {
        const trailerRoadYaw = atan(slope(v.position - 7 * v.dir))
        v.trailer.rotation.y = -(trailerRoadYaw - roadYaw) * 0.65
      }

      const wheelRoll = (v.speed * delta) / 0.49
      for (const w of v.wheels) w.wheel.rotation.x -= wheelRoll

      // Lights update
      const blinkOn = Math.floor(time * 2.6) % 2 === 0
      const headOn = night > 0.25 || raining
      const flashPulse = v.flashing && Math.floor(time * 9) % 2 === 0
      v.lights.headMat.color.setHex(flashPulse ? 0xffffff : headOn ? 0xfff5d6 : 0x8b939c)
      v.lights.tailMat.color.setHex(v.braking ? 0xff2914 : headOn ? 0xa3140b : 0x540b06)
      v.lights.leftSigMat.color.setHex(v.signal < 0 && blinkOn ? 0xffaa00 : 0x452d06)
      v.lights.rightSigMat.color.setHex(v.signal > 0 && blinkOn ? 0xffaa00 : 0x452d06)

      if (v.policeBar) {
        const patrolNearby = distFromPlayer < 130
        const pursuing = patrolNearby && (overSpeed || oncomingAlert)
        if (pursuing) patrolAlert = true
        const strobeSpeed = pursuing ? 16 : 4
        const phaseA = Math.floor(time * strobeSpeed) % 2 === 0
        if (pursuing) {
          v.policeBar.leftMat.color.setHex(phaseA ? 0x2b8cff : 0x0b1f3d)
          v.policeBar.rightMat.color.setHex(!phaseA ? 0xff2c22 : 0x3b0b0b)
        } else {
          v.policeBar.leftMat.color.setHex(night > 0.25 ? 0x1b529e : 0x123261)
          v.policeBar.rightMat.color.setHex(night > 0.25 ? 0x99201a : 0x571411)
        }
      }
    }

    return { oncomingAlert, patrolAlert, nearbyCount }
  }

  function shiftLoop(offset) {
    for (const v of vehicles) v.position -= offset
  }

  return { vehicles, step, shiftLoop }
}
