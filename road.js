import * as THREE from 'three'
import { routes, lengthLabel } from './routes.mjs'
import { canvasRoad } from './canvas-road.js'
import {
  buildGlbTruck,
  buildGlbTrailer,
  cloneModel,
  extractGeometry,
  createSignTexture
} from './models.js'
import { createAtmosphere } from './atmosphere.js'
import { createCockpit } from './cockpit.js'
import { createTraffic } from './traffic.js'
import { resolveTruckSpec, createSuspensionState, stepSuspensionAndLoads } from './physics.js'

const { sin, cos, atan, abs, min, max, random, PI } = Math
const clamp = (value, low, high) => max(low, min(value, high))

// Pre-allocated math helpers for zero GC in step loop
const _camTargetPos = new THREE.Vector3()
const _camTargetLook = new THREE.Vector3()
const _camCurrentPos = new THREE.Vector3()
const _camCurrentLook = new THREE.Vector3()
const _dummy = new THREE.Object3D()
const _color = new THREE.Color()
const _raycaster = new THREE.Raycaster()
const _pointer = new THREE.Vector2()

const CAMERA_NAMES = ['Chase Cam', 'Cab Interior', 'Roof Cam', 'Wheel Cam', 'Rear View']
const TIME_CYCLE = ['day', 'sunset', 'night', 'dawn', 'auto']

export function drive(route, free, state, keys, find, convoy, quick = false, handlers = {}) {
  const [, region, journey, cargoName, finish, , highway, sky, bends, relief, tons, originCompany, destCompany] = routes[route]
  const destination = journey.split(' → ')[1]
  const origin = journey.split(' → ')[0]
  const africa = route >= 3
  const sideOfRoad = africa ? -1 : 1
  const loop = 6400
  const assignedPickupBay = ((route * 2) % 3) + 1
  const assignedDropoffBay = ((route + 1) % 3) + 1

  const uphill = distance => relief * (sin((distance * PI) / 400) + 0.38 * sin((distance * PI) / 200))
  const grade = distance => (uphill(distance + 2) - uphill(distance - 2)) / 4
  const curve = distance => 48 * sin((distance * PI) / 640) + bends * sin((distance * PI) / 160)
  const slope = distance => (curve(distance + 1) - curve(distance - 1)) * 0.5

  const cockpitEl = find('#cockpit')
  const roster = find('#roster')
  roster.hidden = !convoy
  roster.textContent = ''
  if (cockpitEl) cockpitEl.hidden = true

  const game = find('#game')
  const job = find('#job')
  const speedometer = find('#speed')
  const hint = find('#hint')
  const condition = find('#condition')
  const telemetry = find('#telemetry')

  // Detect Software WebGL without stripping scene objects
  let renderer, compatibility
  let isSoftwareGl = false

  if (!state.compatibility) {
    try {
      const canvas = document.createElement('canvas')
      const probe = canvas.getContext('webgl2', { antialias: true, powerPreference: 'high-performance' })
      if (probe) {
        const ext = probe.getExtension('WEBGL_debug_renderer_info')
        const gpu = String(probe.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER))
        isSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu)
        renderer = new THREE.WebGLRenderer({
          canvas,
          context: probe,
          antialias: !isSoftwareGl,
          powerPreference: 'high-performance'
        })
        renderer.outputColorSpace = THREE.SRGBColorSpace
        renderer.toneMapping = THREE.ACESFilmicToneMapping
        renderer.toneMappingExposure = 1.08
        renderer.shadowMap.enabled = !isSoftwareGl
        renderer.shadowMap.type = THREE.PCFSoftShadowMap
        game.prepend(canvas)
      }
    } catch (error) {
      console.warn('Using compatibility graphics', error)
    }
  }

  const lightweight = !renderer || !state.quality || isSoftwareGl
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(58, 1, 0.12, 720)

  let atmosphere = null
  if (renderer) {
    atmosphere = createAtmosphere(scene, renderer, sky, isSoftwareGl)
  }

  function resize() {
    if (compatibility) return compatibility.resize()
    if (!renderer) return
    renderer.shadowMap.enabled = state.quality && !isSoftwareGl
    const pr = isSoftwareGl
      ? 1
      : state.quality
        ? min(devicePixelRatio, 1.75)
        : 0.85
    renderer.setPixelRatio(pr)
    renderer.setSize(innerWidth, innerHeight)
    camera.aspect = innerWidth / innerHeight
    camera.updateProjectionMatrix()
  }
  resize()

  const textures = []
  function image(path) {
    const map = new THREE.TextureLoader().load('/' + path)
    map.colorSpace = THREE.SRGBColorSpace
    if (renderer) map.anisotropy = min(8, renderer.capabilities.getMaxAnisotropy())
    textures.push(map)
    return map
  }

  const pavement = image('road.webp')
  pavement.wrapS = pavement.wrapT = THREE.RepeatWrapping
  const grass = image('grass.webp')
  grass.wrapS = grass.wrapT = THREE.RepeatWrapping
  grass.repeat.set(0.45, 0.45)

  // Procedural asphalt micro-noise texture for realistic shoulder & road sheen
  const noise = new Uint8Array(256 * 256 * 4)
  for (let i = 0; i < noise.length; i += 4) {
    noise[i] = noise[i + 1] = noise[i + 2] = 165 + random() * 80
    noise[i + 3] = 255
  }
  const noiseTex = new THREE.DataTexture(noise, 256, 256)
  noiseTex.wrapS = noiseTex.wrapT = THREE.RepeatWrapping
  noiseTex.magFilter = THREE.LinearFilter
  noiseTex.minFilter = THREE.LinearMipMapLinearFilter
  noiseTex.generateMipmaps = true
  noiseTex.needsUpdate = true

  // Player Tractor & Trailer (GLB models sharing kingpin origin at 0,0,0)
  const truckVariant = state.truckModel || 'tractor'
  const tireBonus = state.tires || 0
  const spec = resolveTruckSpec(state, tons, free)
  const grip = spec.dryMu
  const playerRig = buildGlbTruck({
    variant: truckVariant,
    paintColor: state.paintColor || null,
    decalPattern: state.decalPattern || 'none',
    decalColor: state.decalColor || '#ffaf26',
    tireLevel: tireBonus,
    tireCompound: state.tireCompound || 'allseason',
    suspensionType: state.suspensionType || 'standard',
    wheelStations: spec.chassis.wheelStations,
    withWheels: Boolean(renderer)
  })
  const cab = playerRig.group
  scene.add(cab)

  const trailerColors = [0x204458, 0x1e5c4e, 0x8b3a22, 0x3b4856]
  const playerTrailer = free ? null : buildGlbTrailer(trailerColors[route % trailerColors.length], Boolean(renderer))
  const load = playerTrailer?.group || null
  if (load) scene.add(load)

  // Soft ground contact shadows beneath tractor and trailer
  function addContactShadow(model, width, length, offsetZ) {
    const shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(width, length),
      new THREE.MeshBasicMaterial({ color: 0x05070d, transparent: true, opacity: 0.52, depthWrite: false })
    )
    shadow.rotation.x = -PI / 2
    shadow.position.set(0, 0.045, offsetZ)
    model.add(shadow)
  }
  addContactShadow(cab, 2.75, 7.6, -1.6)
  if (load) addContactShadow(load, 2.8, 13.0, 5.15)

  // Emissive Headlight Lenses, Brake Lamps, Reverse Lamps & Turn Signals
  const headLensMat = new THREE.MeshBasicMaterial({ color: 0x6f7378 })
  const brakeLampMat = new THREE.MeshBasicMaterial({ color: 0x7a0c05 })
  const reverseLampMat = new THREE.MeshBasicMaterial({ color: 0x555b62 })
  const leftBlinkMat = new THREE.MeshBasicMaterial({ color: 0x664408 })
  const rightBlinkMat = new THREE.MeshBasicMaterial({ color: 0x664408 })

  for (const side of [-1, 1]) {
    // Cab front headlights
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.22, 0.05), headLensMat)
    hl.position.set(side * 1.02, 0.96, -5.19)
    cab.add(hl)

    // Cab front amber turn signals
    const fSig = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.075, 0.05), side < 0 ? leftBlinkMat : rightBlinkMat)
    fSig.position.set(side * 1.03, 1.18, -5.19)
    cab.add(fSig)

    // Cab rear brake + signal + reverse lamps (functional when bobtail and hauling)
    const cabBrake = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.15, 0.06), brakeLampMat)
    cabBrake.position.set(side * 0.88, 0.81, 1.82)
    cab.add(cabBrake)
    const cabSig = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.14, 0.06), side < 0 ? leftBlinkMat : rightBlinkMat)
    cabSig.position.set(side * 1.12, 0.81, 1.82)
    cab.add(cabSig)
    const cabRev = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.12, 0.06), reverseLampMat)
    cabRev.position.set(side * 0.58, 0.81, 1.82)
    cab.add(cabRev)

    // Trailer rear lamps (on trailer tail)
    if (load) {
      const trBrake = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.16, 0.06), brakeLampMat)
      trBrake.position.set(side * 0.91, 0.81, 11.51)
      load.add(trBrake)

      const trSig = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.14, 0.06), side < 0 ? leftBlinkMat : rightBlinkMat)
      trSig.position.set(side * 1.18, 0.81, 11.51)
      load.add(trSig)

      const trRev = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.12, 0.06), reverseLampMat)
      trRev.position.set(side * 0.56, 0.81, 11.51)
      load.add(trRev)
    }
  }

  // Semi-trailer landing gear (support legs down when waiting in pickup bay)
  const landingGear = new THREE.Group()
  if (load) {
    const legMat = new THREE.MeshStandardMaterial({ color: 0x1f242b, roughness: 0.5, metalness: 0.8 })
    const padMat = new THREE.MeshStandardMaterial({ color: 0x48515c, roughness: 0.7 })
    for (const s of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 1.35, 12), legMat)
      leg.position.set(s * 0.92, -0.62, 0.45)
      landingGear.add(leg)
      const pad = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.08, 0.32), padMat)
      pad.position.set(s * 0.92, -1.28, 0.45)
      landingGear.add(pad)
      const brace = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 1.1), legMat)
      brace.position.set(s * 0.92, -0.75, 1.0)
      brace.rotation.x = 0.45
      landingGear.add(brace)
    }
    const crank = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.42), legMat)
    crank.rotation.z = PI / 2
    crank.position.set(sideOfRoad * 1.1, -0.4, 0.45)
    landingGear.add(crank)
    load.add(landingGear)
  }

  // 3D ETS2 Cockpit Interior
  const cockpit3D = renderer ? createCockpit(scene, sideOfRoad, isSoftwareGl, state.paintColor || '#b52e20') : null

  // Terrain & Highway Strips
  const strips = []
  const roadMaterials = []
  function strip(left, right, height, color, terrain = false) {
    if (!renderer) return
    const coordinates = []
    const uv = []
    const indices = []
    const slices = terrain ? (lightweight ? 7 : 16) : 1
    for (let d = -600; d <= loop + 600; d += 4) {
      for (let s = 0; s <= slices; s++) {
        const offset = left + ((right - left) * s) / slices
        const hill = terrain
          ? max(0, abs(offset) - 12) * (0.27 + 0.15 * sin(d * 0.036 + offset * 0.04) + 0.13 * cos(offset * 0.16 + d * 0.05)) * (sky === 'savanna' ? 0.18 : 1)
          : 0
        coordinates.push(curve(d) + offset, height + hill + uphill(d), -d)
        uv.push(offset / 6, d / 6)
        const end = coordinates.length / 3 - 1
        const startIdx = end - slices - 1
        if (s && d > -600) indices.push(startIdx - 1, startIdx, end, end, end - 1, startIdx - 1)
      }
    }
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(coordinates, 3))
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
    geometry.setIndex(indices)
    geometry.computeVertexNormals()
    strips.push({ geometry, slices })

    const isVerge = height === -0.08
    const isRoad = height === 0
    const material = isRoad
      ? new THREE.MeshStandardMaterial({
          color: 0xffffff,
          map: pavement,
          roughness: 0.72,
          metalness: 0.06,
          envMapIntensity: 0.75
        })
      : new THREE.MeshStandardMaterial({
          color: isVerge ? new THREE.Color(color).lerp(new THREE.Color(0xffffff), 0.42) : color,
          map: isVerge ? grass : noiseTex,
          roughness: 0.92,
          metalness: 0.02,
          flatShading: terrain
        })
    if (isRoad) roadMaterials.push(material)
    const mesh = new THREE.Mesh(geometry, material)
    mesh.receiveShadow = true
    scene.add(mesh)
  }

  const soil = [0x899044, 0xd9965a, 0x799643, 0xc79649, 0x7d953c, 0xc47240, 0x80943e, 0xb8a451, 0x6a9939][route]
  strip(-11, 11, -0.08, soil)
  strip(11, 240, -0.08, soil, true)
  if (route === 2) strip(-500, -11, -2, 0x3b8ea8)
  else strip(-240, -11, -0.08, soil, true)
  strip(-8.1, 8.1, -0.04, 0x9b8b78)
  strip(-7.0, 7.0, 0, 0xffffff)
  for (const side of [-1, 1]) strip(side * 5.15 - 0.09, side * 5.15 + 0.09, 0.018, africa ? 0xffbd17 : 0xffffff)
  if (!africa) strip(-0.18, -0.05, 0.022, 0xffc21a)

  // Roadside Signs, Overhead Highway Gantries, 24H Fuel Station & City Skylines
  const signMaps = []
  const streetLampBulbs = []
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xbec5c9, roughness: 0.35, metalness: 0.75 })
  const darkSteelMat = new THREE.MeshStandardMaterial({ color: 0x38414a, roughness: 0.6, metalness: 0.45 })
  const lampBulbMat = new THREE.MeshBasicMaterial({ color: 0xfff0c4 })
  const catEyeMat = new THREE.MeshBasicMaterial({ color: 0x998042 })

  function addSign(at, title, subtitle, isGantry = false) {
    const map = createSignTexture(title, subtitle)
    if (renderer) map.anisotropy = min(8, renderer.capabilities.getMaxAnisotropy())
    signMaps.push(map)
    const cx = curve(at)
    const gy = uphill(at)
    const yaw = -atan(slope(at))

    if (isGantry) {
      const gantry = new THREE.Group()
      gantry.position.set(cx, gy, -at)
      gantry.rotation.y = yaw
      const span = 15.6
      const postGeo = new THREE.BoxGeometry(0.26, 7.6, 0.26)
      for (const s of [-1, 1]) {
        const post = new THREE.Mesh(postGeo, darkSteelMat)
        post.position.set(s * (span / 2), 3.8, 0)
        post.castShadow = true
        gantry.add(post)
      }
      const beam = new THREE.Mesh(new THREE.BoxGeometry(span + 0.5, 0.34, 0.32), darkSteelMat)
      beam.position.set(0, 7.45, 0)
      gantry.add(beam)

      const board = new THREE.Mesh(
        new THREE.PlaneGeometry(5.6, 2.2),
        new THREE.MeshBasicMaterial({ map })
      )
      board.position.set(sideOfRoad * 2.5, 7.3, 0.22)
      gantry.add(board)
      scene.add(gantry)
    } else {
      const group = new THREE.Group()
      group.position.set(cx + sideOfRoad * 8.6, gy, -at)
      group.rotation.y = yaw
      const board = new THREE.Mesh(
        new THREE.PlaneGeometry(5.12, 2),
        new THREE.MeshBasicMaterial({ map })
      )
      board.position.set(0, 3.85, 0.08)
      group.add(board)
      const postGeo = new THREE.BoxGeometry(0.11, 3.6, 0.11)
      for (const sx of [-1.6, 1.6]) {
        const p = new THREE.Mesh(postGeo, chromeMat)
        p.position.set(sx, 1.8, 0)
        p.castShadow = true
        group.add(p)
      }
      scene.add(group)
    }
  }

  const speedLimit = africa ? 80 : 60
  const speedUnit = africa ? 'KM/H' : 'MPH'
  if (renderer) {
    for (let at = 85; at < (free ? loop : finish); at += 650) {
      const isGantry = at > 200 && at % 1300 < 650
      addSign(at, `↑ ${destination}`, `${highway}   •   ${free ? region : lengthLabel(route, finish - at)}`, isGantry)
    }
    for (let at = 320; at < (free ? loop - 200 : finish - 250); at += 900) {
      addSign(at, `LIMIT ${speedLimit}`, `${speedUnit}   •   HEAVY TRUCKS`, false)
    }
    if (!free) {
      addSign(-32, originCompany.toUpperCase(), `FREIGHT TERMINAL   •   BAY ${assignedPickupBay} ACTIVE`, false)
      addSign(finish - 95, destCompany.toUpperCase(), `DEPOT EXIT 95 m   •   BAY ${assignedDropoffBay}`, true)
    }
  }

  // Highway Overpass Bridges & Toll / Weigh Station Gantry
  const tollAt = free ? 1500 : Math.round(finish * 0.26)
  if (renderer) {
    const concreteMat = new THREE.MeshStandardMaterial({ color: 0x7c848c, roughness: 0.85, metalness: 0.05 })
    const bridgeDeckMat = new THREE.MeshStandardMaterial({ color: 0x454d56, roughness: 0.82 })
    for (let at = 820; at < (free ? loop - 300 : finish - 350); at += 1350) {
      if (abs(at - tollAt) < 160) continue
      const bridge = new THREE.Group()
      bridge.position.set(curve(at), uphill(at), -at)
      bridge.rotation.y = -atan(slope(at))

      const deck = new THREE.Mesh(new THREE.BoxGeometry(46, 0.9, 9.2), concreteMat)
      deck.position.set(0, 7.6, 0)
      deck.castShadow = !isSoftwareGl
      bridge.add(deck)

      const roadTop = new THREE.Mesh(new THREE.BoxGeometry(46, 0.14, 7.8), bridgeDeckMat)
      roadTop.position.set(0, 8.1, 0)
      bridge.add(roadTop)

      for (const rz of [-4.2, 4.2]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(46, 0.85, 0.24), darkSteelMat)
        rail.position.set(0, 8.5, rz)
        bridge.add(rail)
      }
      for (const px of [-9.4, 9.4, -19.5, 19.5]) {
        const pier = new THREE.Mesh(new THREE.BoxGeometry(1.15, 7.8, 1.45), concreteMat)
        pier.position.set(px, 3.8, 0)
        pier.castShadow = !isSoftwareGl
        bridge.add(pier)
      }
      scene.add(bridge)
    }

    // Highway Toll & Weigh Station Arch with Animated Boom Barriers
    const tollGroup = new THREE.Group()
    tollGroup.position.set(curve(tollAt), uphill(tollAt), -tollAt)
    tollGroup.rotation.y = -atan(slope(tollAt))
    const canopy = new THREE.Mesh(new THREE.BoxGeometry(18.5, 1.1, 6.2), darkSteelMat)
    canopy.position.set(0, 6.4, 0)
    tollGroup.add(canopy)
    for (const bx of [-7.6, 0, 7.6]) {
      const booth = new THREE.Mesh(new THREE.BoxGeometry(1.1, 6.2, 3.6), concreteMat)
      booth.position.set(bx, 3.1, 0)
      tollGroup.add(booth)
    }
    const tollTex = createSignTexture('TRUCK PASS', 'WEIGH IN MOTION • OPEN', '#0a4c78', '#38ff90')
    signMaps.push(tollTex)
    const tollBoard = new THREE.Mesh(new THREE.PlaneGeometry(6.4, 2.2), new THREE.MeshBasicMaterial({ map: tollTex }))
    tollBoard.position.set(sideOfRoad * 3.2, 6.3, 3.15)
    tollGroup.add(tollBoard)

    var tollArms = []
    const armMat = new THREE.MeshStandardMaterial({ color: 0xffb81c, roughness: 0.35 })
    const stripeMat = new THREE.MeshStandardMaterial({ color: 0xd9261c, roughness: 0.35 })
    for (const side of [-1, 1]) {
      const armPivot = new THREE.Group()
      armPivot.position.set(side * 7.0, 1.35, 1.75)
      const dirSign = side < 0 ? 1 : -1
      const armBar = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.14, 0.12), armMat)
      armBar.position.x = dirSign * 2.3
      armPivot.add(armBar)
      for (let k = 0; k < 3; k++) {
        const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.15, 0.13), stripeMat)
        stripe.position.x = dirSign * (1.0 + k * 1.4)
        armPivot.add(stripe)
      }
      tollGroup.add(armPivot)
      tollArms.push({ pivot: armPivot, dir: dirSign })
    }
    scene.add(tollGroup)
  }

  // Highway Speed Radar Gantries & Roadworks Cone Zone
  const speedTraps = (free ? [1020, 3920] : [Math.round(finish * 0.35), Math.round(finish * 0.72)])
    .filter(at => abs(at - tollAt) > 220 && abs(at - (free ? 2400 : Math.round(finish * 0.48))) > 220 && at < (free ? loop - 250 : finish - 280))
    .map(at => ({ at, triggered: false }))

  const rwStart = free ? 3120 : Math.round(finish * 0.6)
  const roadwork =
    abs(rwStart - tollAt) > 260 && rwStart + 210 < (free ? loop - 200 : finish - 260)
      ? { start: rwStart, end: rwStart + 180 }
      : null

  var radarFlashLight = renderer ? new THREE.PointLight(0xffffff, 0, 34, 1.4) : null
  if (radarFlashLight) scene.add(radarFlashLight)
  var radarFlashIntensity = 0
  var rwBeaconMat = null

  if (renderer) {
    const camBoxMat = new THREE.MeshStandardMaterial({ color: 0x3b444f, roughness: 0.45, metalness: 0.6 })
    const lensGlowMat = new THREE.MeshBasicMaterial({ color: 0xff3024 })
    for (const trap of speedTraps) {
      addSign(trap.at - 170, 'SPEED RADAR', `${speedLimit} ${speedUnit}   •   CAMERA AHEAD`, false)
      const poleGroup = new THREE.Group()
      poleGroup.position.set(curve(trap.at) + sideOfRoad * 7.8, uphill(trap.at), -trap.at)
      poleGroup.rotation.y = -atan(slope(trap.at))
      const mast = new THREE.Mesh(new THREE.BoxGeometry(0.24, 5.6, 0.24), darkSteelMat)
      mast.position.set(0, 2.8, 0)
      const arm = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.2, 0.2), darkSteelMat)
      arm.position.set(-sideOfRoad * 2.0, 5.5, 0)
      const camBox = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.48, 0.7), camBoxMat)
      camBox.position.set(-sideOfRoad * 3.5, 5.3, 0.15)
      const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.08, 12), lensGlowMat)
      lens.rotation.x = PI / 2
      lens.position.set(-sideOfRoad * 3.5, 5.25, 0.52)
      poleGroup.add(mast, arm, camBox, lens)
      scene.add(poleGroup)
    }

    if (roadwork) {
      addSign(roadwork.start - 160, 'ROADWORKS', 'SHOULDER CLOSED   •   USE CAUTION', false)
      const coneGeo = new THREE.CylinderGeometry(0.09, 0.26, 0.82, 10)
      const collarGeo = new THREE.CylinderGeometry(0.145, 0.19, 0.16, 10)
      const coneMat = new THREE.MeshStandardMaterial({ color: 0xff5e14, roughness: 0.45 })
      const collarMat = new THREE.MeshBasicMaterial({ color: 0xf4f7fa })
      const conePositions = []
      for (let d = roadwork.start; d <= roadwork.end; d += 12) {
        const taper = d < roadwork.start + 36 ? (d - roadwork.start) / 36 : d > roadwork.end - 36 ? (roadwork.end - d) / 36 : 1
        const offset = sideOfRoad * (5.9 - taper * 1.95)
        conePositions.push({ x: curve(d) + offset, y: uphill(d), z: -d })
      }
      const conesMesh = new THREE.InstancedMesh(coneGeo, coneMat, conePositions.length)
      const collarsMesh = new THREE.InstancedMesh(collarGeo, collarMat, conePositions.length)
      conePositions.forEach((p, idx) => {
        _dummy.position.set(p.x, p.y + 0.41, p.z)
        _dummy.scale.set(1, 1, 1)
        _dummy.rotation.set(0, 0, 0)
        _dummy.updateMatrix()
        conesMesh.setMatrixAt(idx, _dummy.matrix)
        _dummy.position.y = p.y + 0.52
        _dummy.updateMatrix()
        collarsMesh.setMatrixAt(idx, _dummy.matrix)
      })
      conesMesh.computeBoundingSphere()
      collarsMesh.computeBoundingSphere()
      scene.add(conesMesh, collarsMesh)

      // Work-zone flashing arrow board
      rwBeaconMat = new THREE.MeshBasicMaterial({ color: 0xff9d12 })
      const boardGrp = new THREE.Group()
      boardGrp.position.set(curve(roadwork.start + 6) + sideOfRoad * 5.2, uphill(roadwork.start + 6), -(roadwork.start + 6))
      boardGrp.rotation.y = -atan(slope(roadwork.start + 6))
      const frame = new THREE.Mesh(new THREE.BoxGeometry(2.3, 1.5, 0.18), darkSteelMat)
      frame.position.y = 2.0
      const lampBar = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.36, 0.22), rwBeaconMat)
      lampBar.position.y = 2.1
      boardGrp.add(frame, lampBar)
      scene.add(boardGrp)
    }
  }

  // 24H Fuel & Service Station at ~48% of route
  const stationAt = free ? 2400 : Math.round(finish * 0.48)
  const stationSide = sideOfRoad
  if (renderer) {
    const stationGroup = new THREE.Group()
    stationGroup.position.set(curve(stationAt) + stationSide * 11.2, uphill(stationAt), -stationAt)
    stationGroup.rotation.y = -atan(slope(stationAt))

    const stationGlb = cloneModel('station')
    if (stationGlb) stationGroup.add(stationGlb)

    // Paved service bay apron
    const apron = new THREE.Mesh(
      new THREE.BoxGeometry(16, 0.12, 56),
      new THREE.MeshStandardMaterial({ color: 0x555b66, roughness: 0.85 })
    )
    apron.position.set(-stationSide * 0.8, 0.01, 0)
    apron.receiveShadow = true
    stationGroup.add(apron)

    // Green refueling bay stripe
    const fuelBay = new THREE.Mesh(
      new THREE.BoxGeometry(3.2, 0.04, 24),
      new THREE.MeshBasicMaterial({ color: 0x35d48a })
    )
    fuelBay.position.set(-stationSide * 4.1, 0.08, 0)
    stationGroup.add(fuelBay)

    // Illuminated 24H Fuel Totem Sign
    const fuelTex = createSignTexture('DIESEL 24H', 'PULL IN TO REFUEL', '#0e5b4e', '#ffcb36')
    signMaps.push(fuelTex)
    const totem = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 1.9), new THREE.MeshBasicMaterial({ map: fuelTex }))
    totem.position.set(-stationSide * 2.5, 5.9, 13.5)
    stationGroup.add(totem)

    scene.add(stationGroup)
    addSign(stationAt - 180, 'Service 24H', 'DIESEL   •   180 m', false)
  }

  // Departure & Destination City Skylines + Roadside Shops
  if (renderer) {
    const citySpots = []
    for (let d = 40; d <= 300; d += 52) citySpots.push(d)
    if (!free) {
      for (let d = finish - 240; d <= finish + 120; d += 50) citySpots.push(d)
    }
    for (let i = 0; i < citySpots.length; i++) {
      const at = citySpots[i]
      for (const s of [-1, 1]) {
        if (route === 2 && s < 0) continue
        const tower = cloneModel(`city${(i + (s > 0 ? 1 : 0)) % 3}`)
        if (tower) {
          const offset = s * (26 + ((i * 13) % 18))
          tower.position.set(curve(at) + offset, uphill(at) - 0.3, -at)
          tower.rotation.y = -atan(slope(at))
          tower.scale.y = 0.55 + ((i * 7) % 5) * 0.18
          scene.add(tower)
        }
      }
    }

    // Roadside Shops & Cafes at scenic intervals
    for (let at = 1100; at < (free ? loop - 400 : finish - 400); at += 1500) {
      if (abs(at - stationAt) < 220) continue
      for (const s of [-1, 1]) {
        if (route === 2 && s < 0) continue
        const shop = cloneModel(`shops${(at / 100 + (s > 0 ? 1 : 0)) % 3 | 0}`)
        if (shop) {
          shop.position.set(curve(at) + s * 16.5, uphill(at) - 0.1, -at)
          shop.rotation.y = -atan(slope(at)) - (s * PI) / 2
          scene.add(shop)
        }
      }
    }
  }

  // Chunked Scenery Sectors (Instanced Trees, Guardrails, Reflectors, Streetlamps)
  const sectors = []
  const boxGeo = new THREE.BoxGeometry()
  const pineGeo = new THREE.ConeGeometry(0.5, 1, 8)
  const rockGeo = new THREE.DodecahedronGeometry(0.5)
  const acaciaGeos = [0, 1, 2, 3].map(i => extractGeometry(`acacia${i}`)).filter(Boolean)

  const sectorMat = new THREE.MeshStandardMaterial({ roughness: 0.78, metalness: 0.08 })
  const acaciaMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0.02 })

  for (let start = -480; renderer && start < loop + 480; start += 140) {
    const sectorGroup = new THREE.Group()
    const boxItems = []
    const pineItems = []
    const rockItems = []
    const acaciaBuckets = acaciaGeos.map(() => [])
    const lampItems = []

    const catEyeItems = []

    const pushItem = (list, colorHex, x, y, z, sx, sy, sz, rx = 0, ry = 0, rz = 0) => {
      _dummy.position.set(x, y, z)
      _dummy.scale.set(sx, sy, sz)
      _dummy.rotation.set(rx, ry, rz)
      _dummy.updateMatrix()
      list.push([_dummy.matrix.clone(), new THREE.Color(colorHex)])
    }

    for (let d = start; d < start + 140; d += 4) {
      const center = curve(d)
      const angle = -atan(slope(d))
      const segLen = Math.hypot(4, curve(d + 4) - center)
      const gy = uphill(d)

      // Dashed centerline & reflective cat-eye road studs every 20m
      if (d % 12 === 0) {
        pushItem(boxItems, africa ? 0xffffff : 0xffbc00, curve(d + 2) + (africa ? 0 : 0.15), uphill(d + 2) + 0.032, -d - 2, 0.14, 0.02, segLen, atan(grade(d + 2)), angle)
      }
      if (d % 20 === 0) {
        pushItem(catEyeItems, 0xffffff, center + (africa ? 0 : 0.05), gy + 0.038, -d, 0.16, 0.035, 0.22, 0, angle)
      }

      for (const side of [-1, 1]) {
        // Highway Guardrails outside paved shoulder
        if (africa ? cos(d / 76) < -0.78 : side < 0 || cos(d / 76) > 0.34) {
          pushItem(boxItems, 0x9aa3aa, curve(d + 2) + side * 7.35, uphill(d + 2) + 0.78, -d - 2, 0.14, 0.38, segLen + 0.07, 0, -atan(slope(d + 2)))
          pushItem(boxItems, 0x5c6268, center + side * 7.35, gy + 0.42, -d, 0.14, 1, 0.14)
        }

        // Reflective Mileposts every 20m
        if (d % 20 === 0) {
          pushItem(boxItems, 0xffffff, center + side * 7.22, gy + 0.65, -d, 0.13, 1.35, 0.15)
          pushItem(boxItems, 0xffa412, center + side * 7.22, gy + 1.2, -d, 0.15, 0.15, 0.18)
        }

        // Highway Streetlamps near city start/finish, toll & fuel station
        const nearLitZone = d < 340 || (!free && d > finish - 280) || abs(d - stationAt) < 160 || abs(d - tollAt) < 120
        if (nearLitZone && d % 40 === 0 && !(route === 2 && side < 0)) {
          pushItem(boxItems, 0x454e58, center + side * 8.0, gy + 3.6, -d, 0.18, 7.2, 0.18)
          pushItem(boxItems, 0x454e58, center + side * 6.8, gy + 7.1, -d, 2.5, 0.14, 0.14)
          lampItems.push({ x: center + side * 5.8, y: gy + 6.95, z: -d })
        }

        if (route === 2 && side < 0) continue

        // Power poles on one side
        if (side === -sideOfRoad && d % 48 === 0) {
          pushItem(boxItems, 0x624434, center + side * 9.5, gy + 4, -d, 0.2, 8, 0.2)
          pushItem(boxItems, 0x493e36, center + side * 9.5, gy + 7.6, -d, 2.2, 0.14, 0.13)
        }

        // Skip vegetation right on station apron
        if (abs(d - stationAt) < 38) continue

        if (africa) {
          if (d % 8 === 0 || random() < 0.35) continue
          const span = 11 + random() * 34
          const left = center + side * span
          const hillOffset = max(0, span - 12) * (0.27 + 0.15 * sin(d * 0.036 + side * span * 0.04)) * (sky === 'savanna' ? 0.18 : 1)
          const size = 0.72 + random() * 0.85
          if (acaciaBuckets.length) {
            const bucket = acaciaBuckets[Math.floor(random() * acaciaBuckets.length)]
            _dummy.position.set(left, gy + hillOffset - 0.15, -d)
            _dummy.scale.setScalar(size)
            _dummy.rotation.set(0, random() * PI * 2, 0)
            _dummy.updateMatrix()
            bucket.push(_dummy.matrix.clone())
          }
          continue
        }

        // North American pines / red-rock mesas / desert cacti
        const countLimit = lightweight ? 1 : 2
        for (let c = 0; c < countLimit; c++) {
          const offset = 10 + random() ** 1.45 * 68
          const left = center + side * offset
          const back = -d + random() * 4
          const hillOffset = max(0, offset - 12) * (0.27 + 0.15 * sin(d * 0.036 + side * offset * 0.04))
          const baseY = gy + hillOffset
          const size = 2 + random() * 6.5

          if (random() < 0.25) {
            pushItem(rockItems, route === 1 ? 0xb6693c : 0x81786c, left, baseY, back, size, size * 1.15, size, random(), random())
            continue
          }
          if (route === 1) {
            if (c || random() < 0.45) continue
            pushItem(boxItems, 0x50733a, left, baseY + size * 0.26, back, 0.37, size * 0.56, 0.35)
            pushItem(boxItems, 0x50733a, left + 0.45, baseY + size * 0.29, back, 1, 0.3, 0.34)
            pushItem(boxItems, 0x50733a, left + 0.79, baseY + size * 0.36, back, 0.32, size * 0.16, 0.32)
          } else {
            const tall = size * 2.2 + offset * 0.25
            pushItem(boxItems, 0x573a28, left, baseY + tall * 0.22, back, 0.45, tall * 0.48, 0.45)
            for (let layer = 0; layer < 3; layer++) {
              pushItem(pineItems, [0x204631, 0x285637, 0x376747][layer], left, baseY + tall * (0.41 + 0.2 * layer), back, tall * (0.38 - layer * 0.07), tall * 0.48, tall * (0.38 - layer * 0.07))
            }
          }
        }
      }
    }

    const addInstanced = (geo, mat, items, cast = true) => {
      if (!items.length) return
      const mesh = new THREE.InstancedMesh(geo, mat, items.length)
      items.forEach(([matrix, col], idx) => {
        mesh.setMatrixAt(idx, matrix)
        mesh.setColorAt(idx, col)
      })
      mesh.castShadow = cast && !isSoftwareGl
      mesh.receiveShadow = true
      mesh.computeBoundingSphere()
      sectorGroup.add(mesh)
    }

    addInstanced(boxGeo, sectorMat, boxItems)
    addInstanced(pineGeo, sectorMat, pineItems)
    addInstanced(rockGeo, sectorMat, rockItems)

    acaciaBuckets.forEach((matrices, idx) => {
      if (!matrices.length) return
      const mesh = new THREE.InstancedMesh(acaciaGeos[idx], acaciaMat, matrices.length)
      matrices.forEach((m, i) => mesh.setMatrixAt(i, m))
      mesh.castShadow = !isSoftwareGl
      mesh.receiveShadow = true
      mesh.computeBoundingSphere()
      sectorGroup.add(mesh)
    })

    if (lampItems.length) {
      const bulbMesh = new THREE.InstancedMesh(boxGeo, lampBulbMat, lampItems.length)
      lampItems.forEach((l, idx) => {
        _dummy.position.set(l.x, l.y, l.z)
        _dummy.scale.set(0.45, 0.12, 0.26)
        _dummy.rotation.set(0, 0, 0)
        _dummy.updateMatrix()
        bulbMesh.setMatrixAt(idx, _dummy.matrix)
      })
      bulbMesh.computeBoundingSphere()
      sectorGroup.add(bulbMesh)
      streetLampBulbs.push(bulbMesh)
    }

    if (catEyeItems.length) {
      const catMesh = new THREE.InstancedMesh(boxGeo, catEyeMat, catEyeItems.length)
      catEyeItems.forEach(([matrix], idx) => catMesh.setMatrixAt(idx, matrix))
      catMesh.computeBoundingSphere()
      sectorGroup.add(catMesh)
    }

    scene.add(sectorGroup)
    sectors.push({ start, sector: sectorGroup })
  }

  // Rear-wheel Rain Spray Mist (InstancedMesh particles when driving in rain)
  const sprayCount = isSoftwareGl ? 24 : 56
  const sprayMat = new THREE.MeshBasicMaterial({ color: 0xd0ddea, transparent: true, opacity: 0.28, depthWrite: false })
  const sprayMesh = renderer ? new THREE.InstancedMesh(new THREE.SphereGeometry(0.18, 6, 5), sprayMat, sprayCount) : null
  const sprayDrops = Array.from({ length: sprayCount }, (_, idx) => ({
    x: (idx % 2 === 0 ? -1.08 : 1.08) + (random() - 0.5) * 0.28,
    y: 0.16 + random() * 0.85,
    z: (idx % 3 === 0 ? 1.2 : 10.6) + random() * 4.5,
    phase: random()
  }))
  if (sprayMesh) {
    sprayMesh.frustumCulled = false
    sprayMesh.visible = false
    scene.add(sprayMesh)
  }

  // Diesel Exhaust Plumes (from vertical stacks at +-1.025, 3.95, -2.5)
  const smokeCount = isSoftwareGl ? 16 : 32
  const smokeMat = new THREE.MeshBasicMaterial({ color: 0x2f363f, transparent: true, opacity: 0.26, depthWrite: false })
  const smokeMesh = renderer ? new THREE.InstancedMesh(new THREE.DodecahedronGeometry(0.16, 0), smokeMat, smokeCount) : null
  const smokePuffs = Array.from({ length: smokeCount }, (_, idx) => ({
    side: idx % 2 === 0 ? -1 : 1,
    phase: random()
  }))
  if (smokeMesh) {
    smokeMesh.frustumCulled = false
    smokeMesh.visible = false
    scene.add(smokeMesh)
  }

  // Overhead Amber Strobe Light for Hazard Beacons
  const beaconGlow = renderer ? new THREE.PointLight(0xff9b14, 0, 18, 1.8) : null
  if (beaconGlow) scene.add(beaconGlow)

  // Helper to place static scenery parked trailers with landing gear in other bays
  function addSceneryTrailer(at, laneOffset, tintHex = 0x224458) {
    if (!renderer) return
    const tr = buildGlbTrailer(tintHex, true)
    const grp = tr.group
    place(grp, at, laneOffset, atan(slope(at)))
    const lg = new THREE.Group()
    const legMat = new THREE.MeshStandardMaterial({ color: 0x1f242b, roughness: 0.5, metalness: 0.8 })
    for (const s of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 1.35, 12), legMat)
      leg.position.set(s * 0.92, -0.62, 0.45)
      lg.add(leg)
      const pad = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.08, 0.32), legMat)
      pad.position.set(s * 0.92, -1.28, 0.45)
      lg.add(pad)
    }
    grp.add(lg)
    scene.add(grp)
  }

  // 1. Interactive Destination City Logistics Depot (Assigned Drop-Off Loading Bay)
  let destDropMarker = null
  let destSensorMat = null
  const destDocks = [finish + 44, finish + 72, finish + 100]
  const dropoffDist = destDocks[assignedDropoffBay - 1]
  const dropoffLane = sideOfRoad * 14.8

  if (renderer && !free) {
    const destGroup = new THREE.Group()
    const destCenter = finish + 72
    const destYaw = -atan(slope(destCenter))

    // Sprawling asphalt terminal pad
    const destYardPad = new THREE.Mesh(
      new THREE.BoxGeometry(32, 0.16, 140),
      new THREE.MeshStandardMaterial({ color: 0x363d46, roughness: 0.86 })
    )
    destYardPad.position.set(curve(destCenter) + sideOfRoad * 15.5, uphill(destCenter) - 0.01, -destCenter)
    destYardPad.rotation.y = destYaw
    destYardPad.receiveShadow = true
    destGroup.add(destYardPad)

    // Distribution Warehouse along the outer yard edge
    const destWarehouse = cloneModel('shops2')
    if (destWarehouse) {
      destWarehouse.position.set(curve(destCenter) + sideOfRoad * 22.5, uphill(destCenter), -destCenter)
      destWarehouse.rotation.y = destYaw - (sideOfRoad * PI) / 2
      destWarehouse.scale.set(1.6, 1.5, 2.3)
      destGroup.add(destWarehouse)
    }

    // Security Gate & Dispatch building at entrance
    const destDispatch = cloneModel('shops0')
    if (destDispatch) {
      destDispatch.position.set(curve(finish + 16) + sideOfRoad * 7.2, uphill(finish + 16), -(finish + 16))
      destDispatch.rotation.y = destYaw - (sideOfRoad * PI) / 2
      destDispatch.scale.set(0.9, 0.9, 0.9)
      destGroup.add(destDispatch)
    }

    // High-mast yard floodlights
    const yardLightMat = new THREE.MeshBasicMaterial({ color: 0xfff2d4 })
    for (const d of [finish + 25, finish + 60, finish + 95, finish + 130]) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.12, 8.0, 8), darkSteelMat)
      pole.position.set(curve(d) + sideOfRoad * 20.5, uphill(d) + 4.0, -d)
      destGroup.add(pole)
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.22, 0.4), darkSteelMat)
      lamp.position.set(curve(d) + sideOfRoad * 19.8, uphill(d) + 7.9, -d)
      destGroup.add(lamp)
      const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.08, 0.3), yardLightMat)
      bulb.position.set(curve(d) + sideOfRoad * 19.8, uphill(d) + 7.78, -d)
      destGroup.add(bulb)
      streetLampBulbs.push({ bulb, lampMat: yardLightMat })
    }

    // Build the 3 Loading Docks (Bay 1, Bay 2, Bay 3)
    const doorMat = new THREE.MeshStandardMaterial({ color: 0x48515c, roughness: 0.6, metalness: 0.35 })
    const bumperMat = new THREE.MeshStandardMaterial({ color: 0x181a1d, roughness: 0.9 })
    const activeDockMat = new THREE.MeshBasicMaterial({ color: 0x35ff8d })
    const regularDockMat = new THREE.MeshBasicMaterial({ color: 0x757d87 })

    for (let b = 0; b < destDocks.length; b++) {
      const dockD = destDocks[b]
      const bayNum = b + 1
      const isAssigned = bayNum === assignedDropoffBay
      const yaw = -atan(slope(dockD))
      const pitchAng = atan(grade(dockD))

      // Overhead Bay sign
      const bayTex = createSignTexture(`BAY ${bayNum}`, isAssigned ? 'DISCHARGE DOCK' : 'RESERVED', '#111827', isAssigned ? '#35ff8d' : '#9e9e9e')
      signMaps.push(bayTex)
      const baySign = new THREE.Mesh(new THREE.PlaneGeometry(3.0, 1.1), new THREE.MeshBasicMaterial({ map: bayTex }))
      baySign.position.set(curve(dockD - 13.0) + sideOfRoad * 14.8, uphill(dockD - 13.0) + 5.1, -(dockD - 13.0))
      baySign.rotation.set(pitchAng, yaw, 0, 'YXZ')
      destGroup.add(baySign)

      // Roll-up industrial dock door
      const rollDoor = new THREE.Mesh(new THREE.BoxGeometry(4.2, 4.4, 0.2), doorMat)
      rollDoor.position.set(curve(dockD - 13.2) + sideOfRoad * 14.8, uphill(dockD - 13.2) + 2.2, -(dockD - 13.2))
      rollDoor.rotation.set(pitchAng, yaw, 0, 'YXZ')
      destGroup.add(rollDoor)

      // Dock rubber bumpers (left & right)
      for (const bs of [-1.9, 1.9]) {
        const bumper = new THREE.Mesh(new THREE.BoxGeometry(0.35, 1.3, 0.4), bumperMat)
        bumper.position.set(curve(dockD - 12.8) + sideOfRoad * 14.8 + bs, uphill(dockD - 12.8) + 0.8, -(dockD - 12.8))
        bumper.rotation.set(pitchAng, yaw, 0, 'YXZ')
        destGroup.add(bumper)
      }

      // Dock alignment sensor light (on dock wall)
      if (isAssigned) {
        destSensorMat = new THREE.MeshBasicMaterial({ color: 0xff3b30 })
        const sensor = new THREE.Mesh(new THREE.SphereGeometry(0.2, 16, 16), destSensorMat)
        sensor.position.set(curve(dockD - 12.7) + sideOfRoad * 14.8, uphill(dockD - 12.7) + 3.6, -(dockD - 12.7))
        destGroup.add(sensor)
      }

      // Ground bay guide lines
      const lineMat = isAssigned ? activeDockMat : regularDockMat
      for (let d = dockD - 12; d <= dockD + 10; d += 2) {
        const pyaw = -atan(slope(d))
        const ppitch = atan(grade(d))
        for (const edge of [-2.2, 2.2]) {
          const mark = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.06, 2.2), lineMat)
          mark.position.set(curve(d) + dropoffLane + edge, uphill(d) + 0.055, -d)
          mark.rotation.set(ppitch, pyaw, 0, 'YXZ')
          destGroup.add(mark)
        }
      }
      for (const d of [dockD - 12, dockD + 10]) {
        const pyaw = -atan(slope(d))
        const bar = new THREE.Mesh(new THREE.BoxGeometry(4.65, 0.08, 0.34), lineMat)
        bar.position.set(curve(d) + dropoffLane, uphill(d) + 0.07, -d)
        bar.rotation.y = pyaw
        destGroup.add(bar)
        for (const edge of [-2.2, 2.2]) {
          const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.18, 4.6, 0.18), lineMat)
          pylon.position.set(curve(d) + dropoffLane + edge, uphill(d) + 2.3, -d)
          destGroup.add(pylon)
        }
      }

      // Static scenery trailers in non-assigned bays
      if (!isAssigned) {
        addSceneryTrailer(dockD, sideOfRoad * 14.8, b === 0 ? 0x204458 : 0x8b3a22)
      }
    }

    // Animated Floating Hologram Drop-Off Chevron Marker
    destDropMarker = new THREE.Group()
    const dropMarkerMat = new THREE.MeshBasicMaterial({ color: 0x35ff8d })
    const chevronGeo = new THREE.OctahedronGeometry(1.2, 0)
    const dropDiamond = new THREE.Mesh(chevronGeo, dropMarkerMat)
    dropDiamond.scale.set(0.8, 1.4, 0.8)
    destDropMarker.add(dropDiamond)
    destDropMarker.position.set(curve(dropoffDist) + dropoffLane, uphill(dropoffDist) + 4.5, -dropoffDist)
    destGroup.add(destDropMarker)

    // City Backdrop Towers surrounding the Destination Depot
    for (let i = 0; i < 4; i++) {
      const tower = cloneModel(`city${i % 3}`)
      if (tower) {
        const at = finish + 30 + i * 36
        tower.position.set(curve(at) - sideOfRoad * 32, uphill(at) - 0.2, -at)
        tower.scale.y = 0.85 + (i % 3) * 0.25
        destGroup.add(tower)
      }
    }

    scene.add(destGroup)
  }

  // 2. Interactive Origin City Logistics Terminal (Cargo Pickup Loading Bay)
  let pickupMarker = null
  const originDocks = [-102, -75, -48]
  const pickupDist = originDocks[assignedPickupBay - 1]
  const pickupLane = sideOfRoad * 14.8

  if (renderer && !free) {
    const originYardGroup = new THREE.Group()
    const originCenter = -80
    const originYaw = -atan(slope(originCenter))

    // Asphalt yard pad
    const origYardPad = new THREE.Mesh(
      new THREE.BoxGeometry(32, 0.16, 140),
      new THREE.MeshStandardMaterial({ color: 0x363d46, roughness: 0.86 })
    )
    origYardPad.position.set(curve(originCenter) + sideOfRoad * 15.5, uphill(originCenter) - 0.01, -originCenter)
    origYardPad.rotation.y = originYaw
    origYardPad.receiveShadow = true
    originYardGroup.add(origYardPad)

    // Warehouse
    const origWarehouse = cloneModel('shops2')
    if (origWarehouse) {
      origWarehouse.position.set(curve(originCenter) + sideOfRoad * 22.5, uphill(originCenter), -originCenter)
      origWarehouse.rotation.y = originYaw - (sideOfRoad * PI) / 2
      origWarehouse.scale.set(1.6, 1.5, 2.3)
      originYardGroup.add(origWarehouse)
    }

    // Security Gate & Dispatch
    const dispatch = cloneModel('shops0')
    if (dispatch) {
      dispatch.position.set(curve(-28) + sideOfRoad * 7.2, uphill(-28), 28)
      dispatch.rotation.y = originYaw - (sideOfRoad * PI) / 2
      dispatch.scale.set(0.9, 0.9, 0.9)
      originYardGroup.add(dispatch)
    }

    // High-mast floodlights
    const yardLightMat = new THREE.MeshBasicMaterial({ color: 0xfff2d4 })
    for (const d of [-130, -95, -60, -25]) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.12, 8.0, 8), darkSteelMat)
      pole.position.set(curve(d) + sideOfRoad * 20.5, uphill(d) + 4.0, -d)
      originYardGroup.add(pole)
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.22, 0.4), darkSteelMat)
      lamp.position.set(curve(d) + sideOfRoad * 19.8, uphill(d) + 7.9, -d)
      originYardGroup.add(lamp)
      const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.08, 0.3), yardLightMat)
      bulb.position.set(curve(d) + sideOfRoad * 19.8, uphill(d) + 7.78, -d)
      originYardGroup.add(bulb)
      streetLampBulbs.push({ bulb, lampMat: yardLightMat })
    }

    // 3 Origin Loading Docks (Bay 1, Bay 2, Bay 3)
    const doorMat = new THREE.MeshStandardMaterial({ color: 0x48515c, roughness: 0.6, metalness: 0.35 })
    const bumperMat = new THREE.MeshStandardMaterial({ color: 0x181a1d, roughness: 0.9 })
    const pickupBayMat = new THREE.MeshBasicMaterial({ color: 0x00d2ff })
    const regularBayMat = new THREE.MeshBasicMaterial({ color: 0x757d87 })

    for (let b = 0; b < originDocks.length; b++) {
      const dockD = originDocks[b]
      const bayNum = b + 1
      const isAssigned = bayNum === assignedPickupBay
      const yaw = -atan(slope(dockD))
      const pitchAng = atan(grade(dockD))

      // Overhead Bay sign
      const bayTex = createSignTexture(`BAY ${bayNum}`, isAssigned ? 'CARGO LOADING' : 'RESERVED', '#111827', isAssigned ? '#00e5ff' : '#9e9e9e')
      signMaps.push(bayTex)
      const baySign = new THREE.Mesh(new THREE.PlaneGeometry(3.0, 1.1), new THREE.MeshBasicMaterial({ map: bayTex }))
      baySign.position.set(curve(dockD - 13.0) + sideOfRoad * 14.8, uphill(dockD - 13.0) + 5.1, -(dockD - 13.0))
      baySign.rotation.set(pitchAng, yaw, 0, 'YXZ')
      originYardGroup.add(baySign)

      // Roll door
      const rollDoor = new THREE.Mesh(new THREE.BoxGeometry(4.2, 4.4, 0.2), doorMat)
      rollDoor.position.set(curve(dockD - 13.2) + sideOfRoad * 14.8, uphill(dockD - 13.2) + 2.2, -(dockD - 13.2))
      rollDoor.rotation.set(pitchAng, yaw, 0, 'YXZ')
      originYardGroup.add(rollDoor)

      // Rubber bumpers
      for (const bs of [-1.9, 1.9]) {
        const bumper = new THREE.Mesh(new THREE.BoxGeometry(0.35, 1.3, 0.4), bumperMat)
        bumper.position.set(curve(dockD - 12.8) + sideOfRoad * 14.8 + bs, uphill(dockD - 12.8) + 0.8, -(dockD - 12.8))
        bumper.rotation.set(pitchAng, yaw, 0, 'YXZ')
        originYardGroup.add(bumper)
      }

      // Ground bay markings
      const lineMat = isAssigned ? pickupBayMat : regularBayMat
      for (let d = dockD - 12; d <= dockD + 10; d += 2) {
        const pyaw = -atan(slope(d))
        const ppitch = atan(grade(d))
        for (const edge of [-2.2, 2.2]) {
          const mark = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.06, 2.2), lineMat)
          mark.position.set(curve(d) + pickupLane + edge, uphill(d) + 0.055, -d)
          mark.rotation.set(ppitch, pyaw, 0, 'YXZ')
          originYardGroup.add(mark)
        }
      }
      for (const d of [dockD - 12, dockD + 10]) {
        const pyaw = -atan(slope(d))
        const bar = new THREE.Mesh(new THREE.BoxGeometry(4.65, 0.08, 0.34), lineMat)
        bar.position.set(curve(d) + pickupLane, uphill(d) + 0.07, -d)
        bar.rotation.y = pyaw
        originYardGroup.add(bar)
        for (const edge of [-2.2, 2.2]) {
          const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.18, 4.6, 0.18), lineMat)
          pylon.position.set(curve(d) + pickupLane + edge, uphill(d) + 2.3, -d)
          originYardGroup.add(pylon)
        }
      }

      // Static scenery trailers in non-assigned bays
      if (!isAssigned) {
        addSceneryTrailer(dockD, sideOfRoad * 14.8, b === 0 ? 0x1e5c4e : 0x5c6873)
      }
    }

    // Animated Floating Hologram Pickup Chevron Marker over assigned bay
    pickupMarker = new THREE.Group()
    const markerMat = new THREE.MeshBasicMaterial({ color: 0x00e5ff })
    const chevronGeo = new THREE.OctahedronGeometry(1.2, 0)
    const diamond = new THREE.Mesh(chevronGeo, markerMat)
    diamond.scale.set(0.8, 1.4, 0.8)
    pickupMarker.add(diamond)
    pickupMarker.position.set(curve(pickupDist) + pickupLane, uphill(pickupDist) + 4.5, -pickupDist)
    originYardGroup.add(pickupMarker)

    // City Backdrop Towers surrounding Departure Depot
    for (let i = 0; i < 4; i++) {
      const tower = cloneModel(`city${(i + 1) % 3}`)
      if (tower) {
        const at = -140 + i * 36
        tower.position.set(curve(at) - sideOfRoad * 32, uphill(at) - 0.2, -at)
        tower.scale.y = 0.85 + (i % 3) * 0.25
        originYardGroup.add(tower)
      }
    }

    scene.add(originYardGroup)
  }

  // Intelligent AI Highway Traffic (civilian sedans, taxis, minibuses, trucks & police cruisers)
  const trafficEngine = createTraffic({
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
    roadwork,
    density: state.trafficDensity || 'normal'
  })
  const traffic = trafficEngine.vehicles

  // Driving State & Physics
  const startDist = free ? 0 : -135
  const startLane = free ? 2.5 * sideOfRoad : sideOfRoad * 9.5
  let distance = startDist
  let cargoCoupled = free
  let lane = startLane
  let velocity = 0
  let steer = 0
  let health = 100
  let fuel = 100
  let mode = quick ? 1 : 0
  let cooldown = 0
  let time = 0
  let heading = atan(slope(distance))
  let trailerAngle = heading
  if (load && !cargoCoupled) place(load, pickupDist, pickupLane, atan(slope(pickupDist)))
  let gear = 0
  let shift = 0
  let reverseHold = 0
  let cruise = 0
  let lightsOn = false
  let wipersOn = false
  let beaconsOn = false
  let retarder = 0
  let blinkLeft = false
  let blinkRight = false
  let timePreset = state.timeOfDay || 'day'
  let raining = Boolean(state.rain)
  let refuelNotice = 0
  let tollPaid = false
  let tollsTotal = 0
  let finesTotal = 0

  // Smooth Camera Damping & Mouse Look State
  let lookYaw = 0
  let lookPitch = 0
  let dragging = false
  let lastPointerX = 0
  let lastPointerY = 0
  let downX = 0
  let downY = 0
  let camInitialized = false

  const onPointerDown = e => {
    if (e.target.closest('button, input, #miniMap, #radioDeck, #routeAdvisor, aside, dialog')) return
    dragging = true
    lastPointerX = downX = e.clientX
    lastPointerY = downY = e.clientY
  }
  const onPointerMove = e => {
    if (!dragging) return
    const dx = e.clientX - lastPointerX
    const dy = e.clientY - lastPointerY
    lastPointerX = e.clientX
    lastPointerY = e.clientY
    lookYaw = clamp(lookYaw - dx * 0.0045, -1.45, 1.45)
    lookPitch = clamp(lookPitch - dy * 0.0035, -0.45, 0.55)
  }
  const onPointerUp = e => {
    const moved = Math.hypot(e.clientX - downX, e.clientY - downY)
    if (dragging && moved < 6 && mode === 1 && !compatibility && cockpit3D) {
      _pointer.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1)
      _raycaster.setFromCamera(_pointer, camera)
      const hit = cockpit3D.hitRadio(_raycaster)
      if (hit) handlers.onRadioAction?.(hit)
    }
    dragging = false
  }
  const onDblClick = e => {
    if (e.target.closest('#radioDeck')) return
    lookYaw = 0
    lookPitch = 0
  }
  game.addEventListener('pointerdown', onPointerDown)
  window.addEventListener('pointermove', onPointerMove)
  window.addEventListener('pointerup', onPointerUp)
  game.addEventListener('dblclick', onDblClick)

  const peers = new Map()
  const mass = spec.totalTons
  const scenery = { sky, curve, slope, sideOfRoad, finish, free, traffic, peers, soil, highway, destination }
  const mirror2d = find('#mirror') ? canvasRoad({ ...scenery, game: find('#mirror'), mirror: true }) : null
  if (quick) {
    velocity = 11
    cruise = 11
    gear = 4
  }

  function useCanvas() {
    if (compatibility) return
    renderer?.domElement.remove()
    compatibility = canvasRoad({ ...scenery, game })
  }
  if (!renderer) useCanvas()
  else renderer.domElement.addEventListener('webglcontextlost', useCanvas, { once: true })

  const weight = clamp((mass - 7.5) / 28, 0, 1)
  const wheelbase = spec.chassis.wheelbase
  const serviceBrake = spec.brakeForceBase
  const brakeDelay = 0.11 + 0.1 * weight
  const sus = createSuspensionState()
  let yawRate = 0
  let pressure = 0
  let throttle = 0
  let roll = 0
  let pitch = 0
  let heave = 0
  let acceleration = 0
  let drafting = false
  // 12-Speed ETS2 Opticruise Gearbox Ratios (A1 - A12)
  const ratios = [44, 34, 26.5, 21, 16.5, 13, 10.2, 8.0, 6.3, 5.0, 3.95, 3.05]
  let lastSent = -1

  function place(model, at, offset, yaw) {
    model.position.set(curve(at) + offset, uphill(at), -at)
    model.rotation.set(atan(grade(at) * cos(yaw)), -yaw, 0, 'YXZ')
  }

  function haul(model, container, at, offset, yaw, trailing) {
    place(model, at, offset, yaw)
    if (!container || !cargoCoupled) return
    // Kingpin origin is shared at (0, 0, 0) in GLB models!
    container.position.copy(model.position)
    container.rotation.set(atan(grade(at - 4) * cos(trailing)), -trailing, 0, 'YXZ')
  }

  function network(delta) {
    const { socket, driver, players, roomCode } = convoy
    if (socket.readyState !== 1) {
      roster.textContent = 'Disconnected • Driving solo'
      for (const peer of peers.values()) peer.rig.visible = false
      return
    }
    if (time - lastSent >= 0.09) {
      socket.send(JSON.stringify({ distance, lane, speed: velocity, turn: heading - atan(slope(distance)) }))
      lastSent = time
    }
    const names = [`${roomCode}   •   ${players.length || 1}/8 online`]
    for (const peer of peers.values()) peer.rig.visible = false
    for (const player of players) {
      if (player.slot === driver.slot) continue
      const gap = Math.round(player.distance - distance)
      names.push(`${player.name}   ${gap > 0 ? '+' : ''}${gap} m`)
      if (!peers.has(player.slot)) {
        const rig = new THREE.Group()
        const variant = ['atlas', 'summit', 'tractor'][player.slot % 3]
        const pTruck = buildGlbTruck(variant, false)
        const pTrailer = buildGlbTrailer(trailerColors[player.slot % trailerColors.length], false)
        rig.add(pTruck.group, pTrailer.group)
        scene.add(rig)
        peers.set(player.slot, { body: pTruck.group, cargo: pTrailer.group, rig, at: player.distance, offset: player.lane })
      }
      const peer = peers.get(player.slot)
      const blend = min(1, delta * 10)
      peer.at += (player.distance - peer.at) * blend
      peer.offset += (player.lane - peer.offset) * blend
      peer.rig.visible = abs(gap) < 350 && abs(gap) > 5
      haul(peer.body, peer.cargo, peer.at, peer.offset, atan(slope(peer.at)) + player.turn, atan(slope(peer.at - 7)) + player.turn * 0.55)
    }
    roster.textContent = names.join('\n')
  }

  job.innerHTML = `<span class="route-title">${origin} → ${destination}</span> <small></small><progress max="${finish}"></progress>`
  const label = job.querySelector('small')
  const progress = job.querySelector('progress')
  progress.hidden = free

  function simulate(delta) {
    time += delta
    cooldown -= delta
    refuelNotice = max(0, refuelNotice - delta)
    const gas = keys.has('w')
    const braking = keys.has('s')
    const park = keys.has(' ')
    const brake = serviceBrake * (1 + state.brakes * 0.2 + tireBonus * 0.1)
    if (park || braking || (quick && gas) || velocity < 7) {
      cruise = 0
      quick = false
    }
    reverseHold = braking && velocity <= 0 ? reverseHold + delta : 0
    const rpm = max(650, abs(velocity) * (velocity < 0 ? 22 : ratios[gear]) * 16.5)
    shift -= delta
    if (shift <= 0) {
      if (rpm > 1820 && gear < ratios.length - 1) {
        gear++
        shift = 0.28
      } else if (rpm < 1040 && gear > 0) {
        gear--
        shift = 0.2
      }
    }
    const incline = grade(distance)
    const roadAngleNow = atan(slope(distance))
    const gravity = incline * 9.81 * cos(heading)
    const prior = velocity

    // Check highway slipstream drafting behind lead truck/car
    drafting = false
    for (let i = 0; i < traffic.length; i++) {
      const v = traffic[i]
      if (v.dir > 0 && v.position > distance + 8 && v.position < distance + 40 && abs(v.lane - lane) < 2.15) {
        drafting = true
        break
      }
    }

    const onShoulderNow = abs(lane) > 4.95 && abs(lane) < 5.95
    const roadBump = onShoulderNow ? 0.018 * sin(time * 88) : 0.004 * sin(distance * 0.85) * min(1, abs(velocity) / 14)

    const phys = stepSuspensionAndLoads(sus, spec, {
      delta,
      ax: acceleration,
      ay: velocity * yawRate,
      velocity,
      raining,
      onShoulder: onShoulderNow,
      draftingFactor: drafting ? 0.78 : 1.0,
      roadBump
    })

    const drag = phys.aeroAccel + phys.rollDecel * cos(incline)
    const torque = clamp(1 - ((rpm - 1350) / 1750) ** 2, 0.72, 1)
    const fuelFactor = fuel > 0 ? 1 : 0.35 // Limp-home mode if tank empty
    const rawPowerAccel = (spec.enginePowerKw * 1000) / (spec.massKg * max(abs(velocity), 3.6))
    const driveGripLimit = phys.mu * 9.81 * phys.driveLoadRatio * 1.15
    const peakAccel = min(rawPowerAccel * torque * fuelFactor, 2.75)
    const tractionLimited = peakAccel > driveGripLimit && gas && abs(velocity) > 0.8
    sus.tractionLimited = tractionLimited
    const force = min(peakAccel, driveGripLimit)

    const footBrake = (braking && velocity > 0) || (gas && velocity < 0)
    pressure += (Number(park || footBrake) - pressure) * delta / brakeDelay
    throttle += (Number(gas && !braking && !park) - throttle) * delta / (0.15 + 0.16 * weight)

    const effectiveBrake = min(serviceBrake, phys.mu * 9.81 * 0.94)
    const resistance = drag + gravity
    const retarderBrake = !gas && !cruise && velocity > 2 ? retarder * 0.7 : 0
    if (park || footBrake) {
      const stopping = (park ? min(6.2, phys.mu * 9.81) : effectiveBrake) * pressure + drag + Math.sign(velocity) * gravity
      velocity -= Math.sign(velocity) * min(abs(velocity), delta * stopping)
    } else if (reverseHold > 0.65) {
      velocity -= delta * clamp(1.9 - weight + gravity, 0.5, 2.3)
    } else if (cruise) {
      velocity += delta * (clamp((cruise - velocity) * 1.6 + resistance, -effectiveBrake, force) - resistance)
    } else if (gas) {
      velocity = max(0, velocity + delta * ((shift > 0 ? 0.08 : force * throttle) - resistance - pressure * effectiveBrake))
    } else if (velocity > 0) {
      velocity = max(0, velocity - delta * (resistance + 0.14 + pressure * effectiveBrake + retarderBrake))
    } else {
      velocity = min(0, velocity + delta * 0.6)
    }
    velocity = clamp(velocity, -4.5, spec.maxSpeedMs * (fuel > 0 ? 1 : 0.45))
    acceleration += ((velocity - prior) / delta - acceleration) * delta * 5

    // Fuel consumption
    if (velocity > 0.5 && (gas || cruise)) {
      fuel = max(0, fuel - delta * (0.042 + 0.002 * abs(velocity) * (1 + weight * 0.35) + (phys.aeroAccel * 0.06)))
    }

    // 24H Station Refueling
    if (abs(distance - stationAt) < 16 && lane * stationSide > 4.0 && abs(velocity) < 3.5) {
      if (fuel < 99.5) {
        fuel = min(100, fuel + delta * 32)
        health = min(100, health + delta * 6)
        refuelNotice = 1.8
      }
    }

    const input = Number(keys.has('d')) - Number(keys.has('a'))
    const rate = input === 0 ? 3.7 : 2.55 - 0.65 * weight
    steer += clamp(input - steer, -rate * delta, rate * delta)

    const before = distance
    const roadAngle = roadAngleNow
    const lock = atan((0.74 * (1 + tireBonus * 0.05)) / (1 + velocity ** 2 * (0.02 + 0.008 * weight)))
    const desiredRate = (velocity * Math.tan(steer * lock)) / wheelbase
    const ahead = velocity * cos(heading) * delta
    const bend = (atan(slope(distance + ahead)) - roadAngle) / delta
    const assist = state.laneAssist ? bend - clamp(abs(velocity) * 0.22, 0, 1.7) * (heading - roadAngle) : 0

    // Friction circle cornering limit (braking hard mid-turn reduces available lateral grip!)
    const longFrac = clamp(abs(acceleration) / max(0.5, phys.mu * 9.81), 0, 0.94)
    const latAvailAccel = phys.mu * 9.81 * Math.sqrt(max(0.2, 1 - longFrac * longFrac))
    const yawLimit = min(0.64, latAvailAccel / max(abs(velocity), 1.2))
    sus.understeerSlip = abs(desiredRate) > yawLimit ? clamp((abs(desiredRate) - yawLimit) / 0.25, 0, 1) : 0
    sus.gripUsedPct = Math.round(clamp(Math.hypot(abs(acceleration), abs(velocity * yawRate)) / max(0.5, phys.mu * 9.81) * 100, 0, 100))

    const target = clamp(desiredRate + assist, -yawLimit, yawLimit)
    yawRate += (target - yawRate) * delta / (0.085 + 0.1 * weight)
    if (abs(velocity) < 0.06) yawRate = 0
    const midpoint = heading + yawRate * delta * 0.5
    heading += yawRate * delta
    distance = max(startDist - 12, distance + velocity * cos(midpoint) * delta)
    if (!free && !cargoCoupled) {
      const dDist = abs(distance - pickupDist)
      const dLane = abs(lane - pickupLane)
      if (dDist < 5.6 && dLane < 2.6 && abs(velocity) < 6.0) {
        cargoCoupled = true
        if (landingGear) landingGear.visible = false
        trailerAngle = heading
        handlers.onEvent?.({
          type: 'pickup',
          text: `Trailer Coupled! ${cargoName} (${tons} t) attached from ${originCompany} • Merge onto ${highway} toward ${destCompany} in ${destination}`
        })
        if (state.sound) {
          truckAudio.airBrakeRelease?.()
          truckAudio.tollChime?.()
        }
        sus.heave = -0.035
        sus.pitch = -0.02
      }
    }
    lane += curve(before) - curve(distance) + velocity * sin(midpoint) * delta

    const joint = heading - trailerAngle
    trailerAngle += ((velocity * sin(joint) - 2.8 * yawRate * cos(joint)) / 8) * delta
    trailerAngle = heading + clamp(trailerAngle - heading, -0.85, 0.85)
    roll = sus.roll
    pitch = sus.pitch
    heave = sus.heave

    if (free && distance > loop) {
      distance -= loop
      tollPaid = false
      for (const trap of speedTraps) trap.triggered = false
      trafficEngine.shiftLoop(loop)
    }
    if (distance <= startDist - 12) velocity = max(0, velocity)
    if (!free && distance > finish + 160) {
      distance = finish + 160
      velocity = min(0, velocity)
    }

    function crash(penalty) {
      if (cooldown > 0) return
      cooldown = 1.6
      health = max(0, health - penalty)
      velocity *= 0.25
      cruise = 0
      handlers.onEvent?.({ type: 'crash', heavy: penalty >= 15, text: `Collision • -${penalty}% Cargo Condition` })
    }

    // Allow wider maneuvering apron at 24H Fuel Station, Origin Depot & Destination Logistics Depot
    const nearStation = abs(distance - stationAt) < 28 && lane * stationSide > 0
    const nearDepot = !free && distance > finish - 35 && lane * sideOfRoad > 0
    const nearOriginDepot = !free && distance < 25 && lane * sideOfRoad > 0
    const maxLane = nearDepot || nearOriginDepot ? 19.5 : nearStation ? 14.5 : 6.05
    if (abs(lane) > maxLane) {
      crash(5)
      lane = clamp(lane, -maxLane + 0.3, maxLane - 0.3)
      heading = roadAngle
      yawRate = 0
      steer = 0
    }

    return { rpm, crash }
  }

  let trafficState = { oncomingAlert: false, patrolAlert: false, nearbyCount: 0 }

  function step(delta) {
    const steps = max(1, Math.ceil(delta * 60))
    let simResult = { rpm: 650, crash: () => {} }
    for (let tick = 0; tick < steps; tick++) simResult = simulate(max(0.00001, delta / steps))
    const { rpm, crash } = simResult

    // Spin & steer player wheels
    const wheelRoll = (velocity * delta) / 0.49
    for (const w of playerRig.wheels) {
      if (w.steerable) w.pivot.rotation.y = -steer * 0.42
      w.wheel.rotation.x -= wheelRoll
    }
    if (playerTrailer) {
      for (const w of playerTrailer.wheels) w.wheel.rotation.x -= wheelRoll
    }

    // Update vehicle lights & turn blinkers
    const blinkOn = Math.floor(time * 2.5) % 2 === 0
    brakeLampMat.color.setHex(pressure > 0.12 ? 0xff2b14 : 0x5c0904)
    reverseLampMat.color.setHex(velocity < -0.1 ? 0xffffff : 0x454a50)
    headLensMat.color.setHex(lightsOn ? 0xfff8dc : 0x6f7378)
    leftBlinkMat.color.setHex(blinkLeft && blinkOn ? 0xffaa00 : 0x4a3308)
    rightBlinkMat.color.setHex(blinkRight && blinkOn ? 0xffaa00 : 0x4a3308)

    for (const { start, sector } of sectors) {
      sector.visible = start < distance + (lightweight ? 260 : 440) && start > distance - 180
    }

    const center = curve(distance) + lane
    const angle = atan(slope(distance))
    const height = uphill(distance)
    const incline = grade(distance)
    const roadPitch = atan(incline * cos(heading))

    haul(cab, load, distance, lane, heading, trailerAngle)
    cab.position.y += heave
    cab.rotation.z = roll
    cab.rotation.x += pitch
    if (load && cargoCoupled) {
      load.rotation.z = roll * 0.62
    } else if (load && !cargoCoupled) {
      place(load, pickupDist, pickupLane, atan(slope(pickupDist)))
    }
    if (pickupMarker) {
      pickupMarker.visible = !cargoCoupled
      if (pickupMarker.visible) {
        pickupMarker.rotation.y += delta * 1.8
        pickupMarker.position.y = uphill(pickupDist) + 4.5 + 0.22 * sin(time * 3.5)
      }
    }
    if (destDropMarker) {
      destDropMarker.visible = Boolean(cargoCoupled && distance < dropoffDist + 15)
      if (destDropMarker.visible) {
        destDropMarker.rotation.y += delta * 1.8
        destDropMarker.position.y = uphill(dropoffDist) + 4.5 + 0.25 * sin(time * 3.5)
      }
    }
    if (destSensorMat) {
      const dDistNow = abs(distance - dropoffDist)
      const dLaneNow = abs(lane - dropoffLane)
      const dockYaw = atan(slope(dropoffDist))
      const aMod = abs(trailerAngle - dockYaw) % PI
      const dAngleNow = min(aMod, PI - aMod)
      if (dDistNow <= 5.2 && dLaneNow <= 2.2 && dAngleNow <= 0.35) {
        destSensorMat.color.setHex(0x35ff8d)
      } else if (dDistNow < 28 && dLaneNow < 5.5) {
        destSensorMat.color.setHex(dAngleNow > 0.45 || dLaneNow > 3.0 ? 0xff3b30 : 0xffb703)
      } else {
        destSensorMat.color.setHex(0x551111)
      }
    }
    if (convoy) network(delta)

    // Update Sky, Sun, Fog, Headlights, Wet Asphalt & Rain
    let night = 0
    if (atmosphere) {
      const atm = atmosphere.update({
        delta,
        elapsed: time,
        timePreset,
        raining,
        lightsOn,
        centerX: center,
        groundY: height,
        distance,
        heading,
        cabX: cab.position.x,
        cabY: cab.position.y,
        cabZ: cab.position.z
      })
      night = atm.night
      lampBulbMat.color.setHex(night > 0.3 ? 0xffdfa0 : 0x8d959e)
      catEyeMat.color.setHex(night > 0.25 || raining ? 0xffc83b : 0x8d8268)
      // Wet asphalt specular reflections during rain
      const targetRough = raining ? 0.16 : 0.72
      const targetMetal = raining ? 0.3 : 0.06
      const targetEnv = raining ? 1.65 : 0.75
      for (const rm of roadMaterials) {
        rm.roughness += (targetRough - rm.roughness) * min(1, delta * 1.8)
        rm.metalness += (targetMetal - rm.metalness) * min(1, delta * 1.8)
        rm.envMapIntensity += (targetEnv - rm.envMapIntensity) * min(1, delta * 1.8)
      }
      // Gently reset look offset when not dragging
      if (!dragging) {
        lookYaw = THREE.MathUtils.damp(lookYaw, 0, 2.2, delta)
        lookPitch = THREE.MathUtils.damp(lookPitch, 0, 2.2, delta)
      }
    }

    // Roof amber beacons animation & overhead road glow
    playerRig.updateBeacons?.(beaconsOn, time)
    if (beaconGlow) {
      const pulse = beaconsOn ? 0.5 + 0.5 * abs(sin(time * 13)) : 0
      beaconGlow.intensity = pulse * (5.5 + night * 9.5)
      beaconGlow.position.set(
        cab.position.x - sin(heading) * 4.25,
        cab.position.y + 4.75,
        cab.position.z + cos(heading) * 4.25
      )
    }

    // Rear-wheel rain spray particles when moving in wet weather
    if (sprayMesh) {
      const showSpray = raining && abs(velocity) > 5.5
      sprayMesh.visible = showSpray
      if (showSpray) {
        const fwdX = sin(heading), fwdZ = -cos(heading)
        const rightX = cos(heading), rightZ = sin(heading)
        const speedNorm = min(1, abs(velocity) / 24)
        for (let i = 0; i < sprayCount; i++) {
          const p = sprayDrops[i]
          p.phase = (p.phase + delta * (1.8 + speedNorm * 1.6)) % 1
          const trailZ = (load ? p.z : min(p.z, 2.2)) + p.phase * (3.2 + speedNorm * 4.5)
          const px = cab.position.x + rightX * p.x - fwdX * trailZ
          const py = cab.position.y + p.y + p.phase * 0.75
          const pz = cab.position.z + rightZ * p.x - fwdZ * trailZ
          _dummy.position.set(px, py, pz)
          _dummy.scale.setScalar((0.6 + p.phase * 2.1) * speedNorm)
          _dummy.rotation.set(0, 0, 0)
          _dummy.updateMatrix()
          sprayMesh.setMatrixAt(i, _dummy.matrix)
        }
        sprayMesh.instanceMatrix.needsUpdate = true
      }
    }

    // Animate Toll Plaza Barrier Arms & Trigger E-Pass Toll
    if (typeof tollArms !== 'undefined' && tollArms.length) {
      const approachingToll = abs(distance - tollAt) < 62
      const targetAngle = approachingToll ? 1.32 : 0
      for (const arm of tollArms) {
        arm.pivot.rotation.z = THREE.MathUtils.damp(arm.pivot.rotation.z, arm.dir * targetAngle, 5.5, delta)
      }
    }
    if (!tollPaid && distance >= tollAt) {
      tollPaid = true
      tollsTotal += 35
      handlers.onEvent?.({ type: 'toll', amount: 35, text: 'E-Pass Toll Paid • -$35' })
    }

    // Roadworks Arrow Board & Speed Trap Cameras
    if (rwBeaconMat) {
      rwBeaconMat.color.setHex(Math.floor(time * 4.5) % 2 === 0 ? 0xffaa14 : 0x472804)
    }
    const speed = Math.round(abs(velocity) * (africa ? 3.6 : 2.237))
    const overSpeed = speed > speedLimit + 5
    for (const trap of speedTraps) {
      if (!trap.triggered && distance >= trap.at) {
        trap.triggered = true
        if (speed > speedLimit + 6) {
          finesTotal += 120
          radarFlashIntensity = 24
          if (radarFlashLight) {
            radarFlashLight.position.set(curve(trap.at) + sideOfRoad * 4.2, uphill(trap.at) + 5.1, -trap.at)
          }
          handlers.onEvent?.({ type: 'radar', amount: 120, text: `Speed Camera! ${speed} ${speedUnit} • -$120` })
        }
      }
    }
    if (radarFlashLight) {
      radarFlashIntensity = THREE.MathUtils.damp(radarFlashIntensity, 0, 9, delta)
      radarFlashLight.intensity = radarFlashIntensity
    }

    // Diesel Exhaust Smoke Plumes
    const inCab = mode === 1 && !compatibility
    if (smokeMesh) {
      const activeThrottle = (throttle > 0.45 || shift > 0) && !inCab
      smokeMesh.visible = activeThrottle
      if (activeThrottle) {
        const fwdX = sin(heading), fwdZ = -cos(heading)
        const rightX = cos(heading), rightZ = sin(heading)
        const push = clamp(throttle + (shift > 0 ? 0.5 : 0), 0.3, 1.3)
        for (let i = 0; i < smokeCount; i++) {
          const s = smokePuffs[i]
          s.phase = (s.phase + delta * (1.5 + push * 1.4)) % 1
          const sx = cab.position.x + rightX * (s.side * 1.025) + fwdX * (-2.5 - s.phase * (1.2 + abs(velocity) * 0.14))
          const sy = cab.position.y + 3.96 + s.phase * 1.45
          const sz = cab.position.z + rightZ * (s.side * 1.025) + fwdZ * (-2.5 - s.phase * (1.2 + abs(velocity) * 0.14))
          _dummy.position.set(sx, sy, sz)
          _dummy.scale.setScalar((0.55 + s.phase * 2.2) * push)
          _dummy.rotation.set(s.phase * 2, s.phase * 3, 0)
          _dummy.updateMatrix()
          smokeMesh.setMatrixAt(i, _dummy.matrix)
        }
        smokeMesh.instanceMatrix.needsUpdate = true
      }
    }

    // Step AI highway traffic (overtaking, following, police patrol, collisions)
    trafficState = trafficEngine.step({
      delta,
      playerDist: distance,
      playerLane: lane,
      playerVel: velocity,
      playerHeading: heading,
      trailerAngle,
      night,
      raining,
      overSpeed,
      time,
      onCrash: crash
    })

    // Exterior vs Interior visibility
    cab.visible = !inCab

    const unit = africa ? 'KM/H' : 'MPH'
    const gearLabel = velocity < 0 ? 'R1' : 'A' + (gear + 1)
    const remaining = finish - distance
    const distToPickup = max(0, Math.round(pickupDist - distance))
    const distToDock = Math.round(dropoffDist - distance)
    const lateralOffset = abs(lane - dropoffLane)
    const dockYaw = atan(slope(dropoffDist))
    const angleMod = abs(trailerAngle - dockYaw) % PI
    const angleErr = min(angleMod, PI - angleMod)
    const angleErrDeg = Math.round((angleErr * 180) / PI)
    const nearDestDepot = Boolean(!free && cargoCoupled && distance >= finish - 50)

    let navDestination = destination
    let remainingLabel = ''
    if (free) {
      remainingLabel = lengthLabel(route, distance)
    } else if (!cargoCoupled) {
      navDestination = `Pickup: Bay ${assignedPickupBay}`
      remainingLabel = `${distToPickup} m (Bay ${assignedPickupBay})`
    } else if (nearDestDepot) {
      navDestination = `Dock: Bay ${assignedDropoffBay}`
      remainingLabel = `${max(0, distToDock)} m (Bay ${assignedDropoffBay})`
    } else if (remaining > 160) {
      navDestination = `${destination} • ${destCompany}`
      remainingLabel = lengthLabel(route, remaining)
    } else {
      navDestination = `${destination} • ${destCompany}`
      remainingLabel = `${max(0, Math.round(remaining))} m`
    }

    if (cockpit3D) {
      cockpit3D.update({
        active: inCab,
        renderer,
        scene,
        cabPosition: cab.position,
        rideOffset: spec.rideOffset,
        heading,
        roadPitch,
        pitch,
        roll,
        steer,
        velocity,
        speedDisplay: speed,
        speedLimit,
        unit,
        gearLabel,
        rpm,
        fuel,
        health,
        cruise,
        lightsOn,
        wipersOn,
        retarder,
        beaconsOn,
        blinkLeft,
        blinkRight,
        destination: navDestination,
        remainingLabel,
        lane,
        night,
        raining,
        delta,
        time,
        distance,
        radioState: handlers.radio?.getState(),
        radioSpectrum: handlers.radio?.getSpectrum(delta)
      })
    }

    // Camera Rig (5 ETS2 Modes with Smooth Damping & Speed FOV)
    const targetFov = inCab ? 62 : 55 + clamp(abs(velocity) * 0.25, 0, 7)
    if (abs(camera.fov - targetFov) > 0.05) {
      camera.fov = THREE.MathUtils.damp(camera.fov, targetFov, 5, delta)
      camera.updateProjectionMatrix()
    }

    const fwdX = sin(heading)
    const fwdZ = -cos(heading)
    const rightX = cos(heading)
    const rightZ = sin(heading)

    if (mode === 1) {
      // Cab Interior Driver Eye (with road & shoulder rumble vibration)
      const seatX = -sideOfRoad * 0.51
      const onShoulderStrip = abs(lane) > 4.95 && abs(lane) < 5.95 && abs(velocity) > 3
      const rumble = onShoulderStrip ? 0.012 * sin(time * 95) : 0
      const bounce = 0.014 * sin(distance * 1.15) * min(1, abs(velocity) / 9) + rumble
      camera.position.set(
        cab.position.x + rightX * seatX + fwdX * 3.85,
        cab.position.y + spec.rideOffset + 2.74 + bounce,
        cab.position.z + rightZ * seatX + fwdZ * 3.85
      )
      const viewYaw = heading + lookYaw - yawRate * 0.18
      const viewPitch = roadPitch + pitch * 0.9 - 0.055 + lookPitch
      camera.lookAt(
        camera.position.x + sin(viewYaw) * 28,
        camera.position.y + 28 * viewPitch,
        camera.position.z - cos(viewYaw) * 28
      )
      camera.rotateZ(roll * 0.72 + rumble * 0.45)
    } else if (mode === 4) {
      // Rear / Reverse Cam
      camera.position.set(center + 14 * sin(angle), height + 6.2, -distance - 14 * cos(angle))
      camera.lookAt(center - 10 * sin(angle), height + 2.1, -distance + 10 * cos(angle))
    } else if (mode === 2) {
      // Roof / Over-Cab Panoramic Cam
      camera.position.set(cab.position.x + fwdX * 3.4, cab.position.y + 4.35, cab.position.z + fwdZ * 3.4)
      camera.lookAt(
        camera.position.x + sin(heading + lookYaw) * 32,
        camera.position.y - 2.6 + lookPitch * 14,
        camera.position.z - cos(heading + lookYaw) * 32
      )
    } else {
      // Mode 0: Chase Cam | Mode 3: Wheel / Cinematic Side Cam
      const retreat = (free ? 16.5 : 25.5) + max(0, 1 - camera.aspect) * 9
      const sideOffset = mode === 3 ? -5.8 : 0
      const follow = heading * 0.48 + trailerAngle * 0.25 + angle * 0.27 + lookYaw
      const camHeight = mode === 3 ? 3.8 : 8.2

      _camTargetPos.set(
        center - retreat * sin(follow) + sideOffset * cos(follow),
        uphill(distance - retreat * cos(follow)) + camHeight,
        -distance + retreat * cos(follow) + sideOffset * sin(follow)
      )
      _camTargetLook.set(
        center + fwdX * 8,
        uphill(distance + 8) + 1.85 + lookPitch * 8,
        -distance + fwdZ * 8
      )

      if (!camInitialized) {
        _camCurrentPos.copy(_camTargetPos)
        _camCurrentLook.copy(_camTargetLook)
        camInitialized = true
      } else {
        const lambda = 11
        _camCurrentPos.x = THREE.MathUtils.damp(_camCurrentPos.x, _camTargetPos.x, lambda, delta)
        _camCurrentPos.y = THREE.MathUtils.damp(_camCurrentPos.y, _camTargetPos.y, lambda, delta)
        _camCurrentPos.z = THREE.MathUtils.damp(_camCurrentPos.z, _camTargetPos.z, lambda, delta)
        _camCurrentLook.x = THREE.MathUtils.damp(_camCurrentLook.x, _camTargetLook.x, lambda, delta)
        _camCurrentLook.y = THREE.MathUtils.damp(_camCurrentLook.y, _camTargetLook.y, lambda, delta)
        _camCurrentLook.z = THREE.MathUtils.damp(_camCurrentLook.z, _camTargetLook.z, lambda, delta)
      }
      camera.position.copy(_camCurrentPos)
      camera.lookAt(_camCurrentLook)
    }

    if (!compatibility && renderer) {
      try {
        renderer.render(scene, camera)
      } catch (error) {
        console.warn('Switching to compatibility graphics', error)
        useCanvas()
      }
    }

    if (compatibility) {
      compatibility.render({ distance, lane, heading, mode: mode === 4 ? 3 : mode > 2 ? 0 : mode, roll, pitch, pressure })
    } else if (mirror2d && handlers.isMirrorsOpen?.()) {
      mirror2d.render({ distance, lane, heading, mode: 0, roll, pitch, pressure })
    }

    // HUD & Route Advisor Telemetry Updates
    const inBayBox = abs(distance - dropoffDist) <= 5.2 && lateralOffset <= 2.2
    const isStraight = angleErr <= 0.35
    const isStopped = abs(velocity) < 0.2
    const isDocked = Boolean(!free && cargoCoupled && inBayBox && isStraight && isStopped)

    const distErr = abs(distance - dropoffDist)
    const dockingPrecision = Math.max(50, Math.min(100, Math.round(100 - (distErr * 5.5 + lateralOffset * 16 + angleErrDeg * 1.8))))
    let dockingRank = 'Standard'
    let dockingBonus = 160
    if (dockingPrecision >= 90) {
      dockingRank = 'Master Precision'
      dockingBonus = 450
    } else if (dockingPrecision >= 80) {
      dockingRank = 'Professional'
      dockingBonus = 280
    } else if (dockingPrecision >= 68) {
      dockingRank = 'Standard'
      dockingBonus = 160
    } else {
      dockingRank = 'Basic'
      dockingBonus = 80
    }

    const sensorStatus = inBayBox && isStraight ? 'green' : (abs(distance - dropoffDist) < 28 && lateralOffset < 5.5) ? (angleErr > 0.45 || lateralOffset > 3.0 ? 'red' : 'amber') : 'idle'

    if (!free && !cargoCoupled) {
      label.textContent = `Hitch Cargo: ${cargoName} (${tons} t) at ${originCompany} (Bay ${assignedPickupBay})`
      progress.max = Math.abs(pickupDist - startDist)
      progress.value = clamp(distance - startDist, 0, Math.abs(pickupDist - startDist))
    } else if (nearDestDepot) {
      label.textContent = `Dock at ${destCompany} • Bay ${assignedDropoffBay}: ${max(0, distToDock)} m`
      progress.max = dropoffDist
      progress.value = clamp(distance, 0, dropoffDist)
    } else {
      label.textContent = remainingLabel
      progress.max = finish
      progress.value = clamp(distance, 0, finish)
    }

    const decel = serviceBrake * (1 + state.brakes * 0.2 + tireBonus * 0.1) + 9.81 * incline * cos(heading)
    const stopping = velocity ** 2 / (2 * decel) + max(0, velocity) * brakeDelay * (1 - pressure)
    const brakeNow = !free && velocity > 1 && remaining + 25 < stopping + velocity * 0.6 && remaining > 0
    const sharpBend = abs(atan(slope(distance + velocity * 2 + 6)) - atan(slope(distance + velocity * 2 - 6))) / 12
    const tooFast = velocity > 0 && sharpBend * velocity ** 2 > (4.55 - weight * 1.25) * grip
    const etaSec = free ? 0 : Math.round(max(0, nearDestDepot ? distToDock : remaining) / max(10, abs(velocity) > 3 ? abs(velocity) : 20))
    const onShoulder = abs(lane) > 4.95 && abs(lane) < 5.95
    const nearRoadwork = roadwork && distance > roadwork.start - 90 && distance < roadwork.end
    const direction = africa ? 'left' : 'right'
    hint.textContent =
      !free && !cargoCoupled
        ? `Cargo Pickup: Drive forward into BAY ${assignedPickupBay} at ${originCompany} (~${max(0, Math.round(pickupDist - distance))} m) to hitch cargo`
        : !free && distance < 0
          ? `Cargo Hitched! Drive out of ${originCompany} gate and merge onto ${highway}`
          : nearDestDepot
            ? !inBayBox
              ? `Destination: ${destCompany} Depot • Maneuver trailer into BAY ${assignedDropoffBay} (~${max(0, distToDock)} m)`
              : !isStraight
                ? `BAY ${assignedDropoffBay}: Straighten trailer angle (Err: ${angleErrDeg}°) • Watch dock sensor`
                : !isStopped
                  ? `BAY ${assignedDropoffBay}: Positioned in bay! Apply brakes (Spacebar) to complete delivery`
                  : 'Docking Complete! Securing cargo…'
            : refuelNotice > 0
              ? `Refueling diesel (${Math.round(fuel)}%)…`
              : cooldown > 0
                ? 'Collision! Watch cargo integrity'
                : trafficState.patrolAlert
                  ? 'Highway Patrol nearby! Reduce speed & stay in lane'
                  : trafficState.oncomingAlert
                    ? 'Oncoming traffic! Return to your lane'
                    : nearRoadwork && distance < roadwork.start + 15
                      ? 'Roadworks ahead • Merge away from cones'
                      : fuel <= 0.5
                        ? 'Low diesel! Limp-home speed — pull into 24H Station'
                        : brakeNow
                          ? `Brake now • ~${Math.ceil(stopping)} m to stop`
                          : distance < 30
                            ? `Keep ${direction} • W / ↑ or Gas`
                            : lane * sideOfRoad < 0 && abs(distance - stationAt) > 30
                              ? 'Oncoming lane'
                              : overSpeed
                                ? `Over speed limit (${speedLimit} ${speedUnit})`
                                : sus.understeerSlip > 0.3
                                  ? 'Front tire slip! Ease braking/speed in bend'
                                  : sus.tractionLimited && abs(velocity) < 12
                                    ? 'Drive wheelspin • Ease throttle'
                                    : tooFast
                                      ? 'Sharp bend • Reduce speed'
                                      : drafting && abs(velocity) > 15
                                        ? 'Slipstream drafting • -22% aero drag'
                                        : time < 10
                                          ? 'C Camera · F2 Mirrors · L Lights · O Beacons · X Retarder · N Radio'
                                          : ''

    return {
      rpm,
      speed,
      speedLimit,
      overSpeed,
      unit,
      gearLabel,
      throttle,
      braking: keys.has('s') || pressure > 0.15,
      parkBrake: keys.has(' '),
      onShoulder,
      raining,
      time,
      fuel,
      health,
      cruise,
      lightsOn,
      beaconsOn,
      retarder,
      blinkLeft,
      blinkRight,
      tollsTotal,
      finesTotal,
      patrolAlert: Boolean(trafficState.patrolAlert),
      physics: {
        configLabel: spec.chassis.label,
        axles: spec.chassis.axles,
        suspensionLabel: spec.suspension.label,
        compoundLabel: spec.compound.label,
        frontLoadPct: sus.frontLoadPct,
        rearLoadPct: sus.rearLoadPct,
        leftLoadPct: sus.leftLoadPct,
        rightLoadPct: sus.rightLoadPct,
        gripUsedPct: sus.gripUsedPct,
        surfaceMu: sus.surfaceMu,
        aeroKw: sus.aeroKw,
        drafting,
        tractionLimited: sus.tractionLimited,
        understeerSlip: sus.understeerSlip
      },
      remaining,
      remainingLabel,
      etaSec,
      origin,
      destination,
      cargoName: routes[route][3],
      tons,
      pay: routes[route][5],
      originCompany,
      destCompany,
      assignedPickupBay,
      assignedDropoffBay,
      nearDestDepot,
      distToDock,
      lateralOffset,
      angleErrDeg,
      inBayBox,
      isStraight,
      sensorStatus,
      dockingPrecision,
      dockingBonus,
      dockingRank,
      cargoCoupled: Boolean(cargoCoupled),
      cameraName: CAMERA_NAMES[mode],
      mode,
      progress: clamp(distance / (free ? loop : dropoffDist), 0, 1),
      done: isDocked
    }
  }

  function dispose() {
    game.removeEventListener('pointerdown', onPointerDown)
    window.removeEventListener('pointermove', onPointerMove)
    window.removeEventListener('pointerup', onPointerUp)
    game.removeEventListener('dblclick', onDblClick)

    convoy?.socket.close()
    signMaps.forEach(map => map.dispose())
    scene.traverse(object => {
      object.geometry?.dispose()
      if (Array.isArray(object.material)) object.material.forEach(m => m.dispose())
      else object.material?.dispose()
      if (object.isInstancedMesh) object.dispose()
    })
    textures.forEach(map => map.dispose())
    noiseTex.dispose()
    atmosphere?.dispose()
    cockpit3D?.dispose()
    compatibility?.dispose()
    mirror2d?.dispose()
    if (renderer) {
      renderer.domElement.removeEventListener('webglcontextlost', useCanvas)
      renderer.dispose()
      renderer.domElement.remove()
    }
  }

  return {
    step,
    resize,
    dispose,
    camera() {
      mode = (mode + 1) % CAMERA_NAMES.length
      lookYaw = 0
      lookPitch = 0
      camInitialized = false
      return CAMERA_NAMES[mode]
    },
    cruise() {
      quick = false
      cruise = cruise || velocity < 8.34 ? 0 : velocity
    },
    toggleLights() {
      lightsOn = !lightsOn
      return lightsOn
    },
    toggleWipers() {
      wipersOn = !wipersOn
      return wipersOn
    },
    toggleLeftSignal() {
      blinkLeft = !blinkLeft
      if (blinkLeft) blinkRight = false
      return blinkLeft
    },
    toggleRightSignal() {
      blinkRight = !blinkRight
      if (blinkRight) blinkLeft = false
      return blinkRight
    },
    cycleTime() {
      const idx = (TIME_CYCLE.indexOf(timePreset) + 1) % TIME_CYCLE.length
      timePreset = TIME_CYCLE[idx]
      state.timeOfDay = timePreset
      if (timePreset === 'night' || timePreset === 'dawn') lightsOn = true
      return timePreset
    },
    toggleRain() {
      raining = !raining
      state.rain = raining
      if (raining) wipersOn = true
      return raining
    },
    toggleBeacons() {
      beaconsOn = !beaconsOn
      return beaconsOn
    },
    cycleRetarder() {
      retarder = (retarder + 1) % 4
      return retarder
    }
  }
}
