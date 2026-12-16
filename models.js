import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'

const loader = new GLTFLoader()
const cache = new Map()
const _color = new THREE.Color()

const MODEL_NAMES = [
  'tractor', 'atlas', 'summit', 'freight', 'tyre', 'axle',
  'dash', 'helm', 'cluster',
  'saloon', 'taxi', 'matatu',
  'station', 'shops0', 'shops1', 'shops2',
  'city0', 'city1', 'city2',
  'acacia0', 'acacia1', 'acacia2', 'acacia3'
]

function fixVertexColors(geometry) {
  const attr = geometry.getAttribute('color')
  if (!attr || geometry.userData.srgbFixed) return
  geometry.userData.srgbFixed = true
  const count = attr.count
  const floats = new Float32Array(count * 3)
  for (let i = 0; i < count; i++) {
    _color.fromBufferAttribute(attr, i).convertSRGBToLinear()
    floats[i * 3] = _color.r
    floats[i * 3 + 1] = _color.g
    floats[i * 3 + 2] = _color.b
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(floats, 3))
}

function tuneModel(root, { roughness = 0.34, metalness = 0.28, envMapIntensity = 1.0, castShadow = true, receiveShadow = true } = {}) {
  root.traverse(child => {
    if (!child.isMesh) return
    fixVertexColors(child.geometry)
    const hasColors = Boolean(child.geometry.getAttribute('color'))
    child.material = new THREE.MeshStandardMaterial({
      vertexColors: hasColors,
      roughness,
      metalness,
      envMapIntensity
    })
    child.castShadow = castShadow
    child.receiveShadow = receiveShadow
  })
  return root
}

async function loadOne(name) {
  if (cache.has(name)) return cache.get(name)
  try {
    const gltf = await loader.loadAsync(`/models/${name}.glb`)
    const scene = gltf.scene
    const isInterior = name === 'dash' || name === 'helm' || name === 'cluster'
    const isNature = name.startsWith('acacia') || name.startsWith('shops') || name.startsWith('city') || name === 'station'
    tuneModel(scene, {
      roughness: isInterior ? 0.68 : isNature ? 0.82 : 0.3,
      metalness: isInterior ? 0.08 : isNature ? 0.1 : 0.32,
      envMapIntensity: isInterior ? 0.45 : isNature ? 0.5 : 1.05,
      castShadow: !isInterior,
      receiveShadow: !isInterior
    })
    cache.set(name, scene)
    return scene
  } catch (err) {
    console.warn(`Could not load model ${name}.glb`, err)
    return null
  }
}

export async function preloadModels() {
  await Promise.all(MODEL_NAMES.map(loadOne))
}

export function cloneModel(name) {
  const base = cache.get(name)
  if (!base) return null
  return base.clone(true)
}

export function extractGeometry(name) {
  const base = cache.get(name)
  if (!base) return null
  let found = null
  base.traverse(child => {
    if (!found && child.isMesh) found = child.geometry
  })
  return found
}

export const PAINT_SWATCHES = [
  { id: 'crimson', name: 'Crimson', hex: '#b52e20' },
  { id: 'cobalt', name: 'Cobalt', hex: '#1e4f8a' },
  { id: 'atlas', name: 'Atlas Teal', hex: '#216580' },
  { id: 'emerald', name: 'Emerald', hex: '#1f6b4a' },
  { id: 'summit', name: 'Amber Gold', hex: '#d69b34' },
  { id: 'copper', name: 'Copper', hex: '#a84d27' },
  { id: 'obsidian', name: 'Obsidian', hex: '#232830' },
  { id: 'ivory', name: 'Pearl White', hex: '#dfe4e8' }
]

export const DECAL_PATTERNS = [
  { id: 'none', name: 'Clean' },
  { id: 'stripes', name: 'Twin Stripes' },
  { id: 'horizon', name: 'Horizon Band' },
  { id: 'chevron', name: 'Safety Chevron' },
  { id: 'crest', name: 'Fleet Crest' }
]

export const DECAL_ACCENTS = [
  { id: 'amber', name: 'Amber', hex: '#ffaf26' },
  { id: 'ivory', name: 'Ivory', hex: '#f4f6f8' },
  { id: 'crimson', name: 'Racing Red', hex: '#e83424' },
  { id: 'cyan', name: 'Ice Cyan', hex: '#3fd0f5' },
  { id: 'charcoal', name: 'Graphite', hex: '#191e26' }
]

export function attachWheels(parent, stations, { detailed = true, radius = 0.49, track = 1.07, tireLevel = 0 } = {}) {
  const wheels = []
  const protoName = detailed ? 'tyre' : 'axle'
  const proto = cache.get(protoName)
  if (!proto) return wheels

  const trimGeo = detailed && tireLevel >= 2 ? new THREE.TorusGeometry(radius * 0.48, 0.022, 8, 20) : null
  const trimMat = trimGeo
    ? new THREE.MeshStandardMaterial({
        color: tireLevel >= 3 ? 0xffb524 : 0xdbe3e8,
        roughness: 0.22,
        metalness: 0.85
      })
    : null

  for (let s = 0; s < stations.length; s++) {
    const z = stations[s]
    if (detailed) {
      for (const side of [-1, 1]) {
        const pivot = new THREE.Group()
        pivot.position.set(side * (track + tireLevel * 0.012), radius, z)
        const wheel = proto.clone(true)
        if (side < 0) wheel.rotation.y = Math.PI
        if (trimGeo && trimMat) {
          const ring = new THREE.Mesh(trimGeo, trimMat)
          ring.rotation.y = Math.PI / 2
          ring.position.x = 0.215
          wheel.add(ring)
        }
        pivot.add(wheel)
        parent.add(pivot)
        wheels.push({ pivot, wheel, steerable: s === 0 && z < 0, side })
      }
    } else {
      const axle = proto.clone(true)
      axle.position.set(0, radius, z)
      parent.add(axle)
      wheels.push({ pivot: axle, wheel: axle, steerable: false, side: 0 })
    }
  }
  return wheels
}

function createSideDecalTexture(pattern, accentHex) {
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 256
  const ctx = canvas.getContext('2d')
  ctx.clearRect(0, 0, 512, 256)
  ctx.fillStyle = accentHex
  ctx.strokeStyle = accentHex

  if (pattern === 'stripes') {
    ctx.fillRect(0, 88, 512, 22)
    ctx.fillRect(0, 124, 512, 10)
    ctx.fillStyle = 'rgba(255,255,255,0.28)'
    ctx.fillRect(0, 146, 460, 5)
  } else if (pattern === 'horizon') {
    ctx.beginPath()
    ctx.moveTo(0, 175)
    ctx.lineTo(512, 105)
    ctx.lineTo(512, 158)
    ctx.lineTo(0, 215)
    ctx.closePath()
    ctx.fill()
    ctx.fillRect(0, 72, 512, 12)
  } else if (pattern === 'chevron') {
    for (let x = -40; x < 540; x += 48) {
      ctx.beginPath()
      ctx.moveTo(x, 220)
      ctx.lineTo(x + 26, 220)
      ctx.lineTo(x + 68, 92)
      ctx.lineTo(x + 42, 92)
      ctx.closePath()
      ctx.fill()
    }
  } else if (pattern === 'crest') {
    ctx.fillRect(0, 145, 512, 14)
    ctx.save()
    ctx.translate(230, 118)
    ctx.beginPath()
    ctx.moveTo(0, -48)
    ctx.lineTo(52, 0)
    ctx.lineTo(0, 48)
    ctx.lineTo(-52, 0)
    ctx.closePath()
    ctx.fill()
    ctx.fillStyle = '#141a22'
    ctx.beginPath()
    ctx.moveTo(0, -24)
    ctx.lineTo(26, 0)
    ctx.lineTo(0, 24)
    ctx.lineTo(-26, 0)
    ctx.closePath()
    ctx.fill()
    ctx.restore()
  }

  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

function attachCabDecals(group, pattern, accentHex) {
  if (!pattern || pattern === 'none') return

  const sideTex = createSideDecalTexture(pattern, accentHex)
  const decalMat = new THREE.MeshStandardMaterial({
    map: sideTex,
    transparent: true,
    roughness: 0.28,
    metalness: 0.2,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2
  })

  // Side door / cab lower flank decals (left & right)
  const sideGeo = new THREE.PlaneGeometry(2.12, 0.82)
  for (const side of [-1, 1]) {
    const panel = new THREE.Mesh(sideGeo, decalMat)
    panel.position.set(side * 1.236, 1.88, -3.91)
    panel.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2
    group.add(panel)
  }

  // Roof & front brow / bumper accent strips
  const accentMat = new THREE.MeshStandardMaterial({
    color: accentHex,
    roughness: 0.28,
    metalness: 0.25,
    polygonOffset: true,
    polygonOffsetFactor: -2
  })

  if (pattern === 'stripes' || pattern === 'crest') {
    const offsets = pattern === 'stripes' ? [-0.22, 0.22] : [0]
    const w = pattern === 'stripes' ? 0.16 : 0.34
    for (const ox of offsets) {
      // Roof spoiler top stripes
      const roof = new THREE.Mesh(new THREE.PlaneGeometry(w, 1.65), accentMat)
      roof.position.set(ox, 4.228, -3.75)
      roof.rotation.x = -Math.PI / 2
      group.add(roof)

      // Upper front brow stripes
      const brow = new THREE.Mesh(new THREE.PlaneGeometry(w, 0.38), accentMat)
      brow.position.set(ox, 3.74, -5.115)
      brow.rotation.y = Math.PI
      group.add(brow)
    }
  } else if (pattern === 'horizon' || pattern === 'chevron') {
    const frontBand = new THREE.Mesh(new THREE.PlaneGeometry(2.15, 0.14), accentMat)
    frontBand.position.set(0, 3.68, -5.115)
    frontBand.rotation.y = Math.PI
    group.add(frontBand)

    const bumperBand = new THREE.Mesh(new THREE.PlaneGeometry(2.26, 0.11), accentMat)
    bumperBand.position.set(0, 0.56, -5.23)
    bumperBand.rotation.y = Math.PI
    group.add(bumperBand)
  }
}

export function buildGlbTruck(variantOrOpts = 'tractor', withWheelsArg = true) {
  const opts =
    typeof variantOrOpts === 'string'
      ? { variant: variantOrOpts, withWheels: withWheelsArg }
      : { variant: 'tractor', withWheels: true, ...variantOrOpts }

  const {
    variant = 'tractor',
    paintColor = null,
    decalPattern = 'none',
    decalColor = '#ffaf26',
    tireLevel = 0,
    tireCompound = 'allseason',
    suspensionType = 'standard',
    wheelStations = variant === 'tractor' ? [-3.59, 0.45] : [-3.59, -0.43, 0.82],
    withWheels = true
  } = opts

  const rideOffset = suspensionType === 'comfort' ? 0.045 : suspensionType === 'heavy' ? -0.04 : 0
  const group = new THREE.Group()
  // Always use tractor.glb as base when custom paintColor is provided so red vertices cleanly recolor
  const baseName = paintColor ? 'tractor' : variant
  const cab = cloneModel(baseName) || cloneModel('tractor')
  const chassisBody = new THREE.Group()
  chassisBody.position.y = rideOffset

  if (cab) {
    if (paintColor) {
      const tint = new THREE.Color(paintColor)
      const tmp = new THREE.Color()
      cab.traverse(child => {
        if (!child.isMesh) return
        const attr = child.geometry.getAttribute('color')
        if (!attr) return
        const clonedGeo = child.geometry.clone()
        const c = clonedGeo.getAttribute('color')
        for (let i = 0; i < c.count; i++) {
          tmp.fromBufferAttribute(c, i)
          // Isolate tractor.glb primary red paint (#b52e20 in linear space)
          if (tmp.r > 0.28 && tmp.g < 0.08 && tmp.b < 0.08) {
            c.setXYZ(i, tint.r, tint.g, tint.b)
          }
        }
        c.needsUpdate = true
        child.geometry = clonedGeo
      })
    }
    chassisBody.add(cab)
    attachCabDecals(chassisBody, decalPattern, decalColor)

    // Hardware & aerodynamic styling per truck configuration
    const bodyTintMat = new THREE.MeshStandardMaterial({
      color: paintColor || (variant === 'atlas' ? '#216580' : variant === 'summit' ? '#d69b34' : '#b52e20'),
      roughness: 0.34,
      metalness: 0.28
    })
    const chromeMat = new THREE.MeshStandardMaterial({ color: 0xd0d7de, roughness: 0.2, metalness: 0.88 })

    if (variant === 'atlas') {
      // Heavy-Haul Chrome Bull Bar & Twin Roof Air Horns
      const bar = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.08, 0.08), chromeMat)
      bar.position.set(0, 1.05, -5.29)
      const topBar = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.07, 0.07), chromeMat)
      topBar.position.set(0, 1.48, -5.29)
      chassisBody.add(bar, topBar)
      for (const sx of [-0.68, -0.34, 0.34, 0.68]) {
        const upright = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.82, 0.08), chromeMat)
        upright.position.set(sx, 1.05, -5.29)
        chassisBody.add(upright)
      }
      for (const hx of [-0.72, 0.72]) {
        const horn = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.025, 0.65, 10), chromeMat)
        horn.rotation.x = Math.PI / 2
        horn.position.set(hx, 4.28, -4.15)
        chassisBody.add(horn)
      }
    } else if (variant === 'summit') {
      // Aero Longnose Sculpted Side Skirts & Elevated Roof Wind Deflector
      for (const side of [-1, 1]) {
        const skirt = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.56, 3.6), bodyTintMat)
        skirt.position.set(side * 1.18, 0.68, -1.05)
        chassisBody.add(skirt)
      }
      const fairing = new THREE.Mesh(new THREE.BoxGeometry(2.26, 0.32, 1.45), bodyTintMat)
      fairing.position.set(0, 4.26, -3.55)
      fairing.rotation.x = -0.18
      chassisBody.add(fairing)
    }
  } else {
    const fallback = new THREE.Mesh(
      new THREE.BoxGeometry(2.4, 3.2, 6.2),
      new THREE.MeshStandardMaterial({ color: paintColor ?? 0xb52e20, roughness: 0.35, metalness: 0.25 })
    )
    fallback.position.set(0, 1.8, -1.8)
    fallback.castShadow = true
    chassisBody.add(fallback)
  }
  group.add(chassisBody)

  const compoundBonus = tireCompound === 'grip' ? Math.max(2, tireLevel) : tireLevel
  const wheels = withWheels ? attachWheels(group, wheelStations, { detailed: true, tireLevel: compoundBonus }) : []

  // Roof amber hazard beacon bar (ETS2-style heavy-haul strobes)
  const beaconHousing = new THREE.Mesh(
    new THREE.BoxGeometry(1.16, 0.06, 0.22),
    new THREE.MeshStandardMaterial({ color: 0x1a1e25, roughness: 0.45, metalness: 0.6 })
  )
  beaconHousing.position.set(0, 4.24 + rideOffset, -4.25)
  group.add(beaconHousing)

  const beaconMats = []
  for (const side of [-1, 1]) {
    const lensMat = new THREE.MeshBasicMaterial({ color: 0x5c3605 })
    const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.095, 0.14, 12), lensMat)
    lens.position.set(side * 0.44, 4.31 + rideOffset, -4.25)
    group.add(lens)
    beaconMats.push(lensMat)
  }

  function updateBeacons(on, time = 0) {
    if (!on) {
      beaconMats[0].color.setHex(0x5c3605)
      beaconMats[1].color.setHex(0x5c3605)
      return
    }
    const pulseA = 0.5 + 0.5 * Math.sin(time * 13)
    const pulseB = 0.5 + 0.5 * Math.sin(time * 13 + Math.PI)
    beaconMats[0].color.setHex(pulseA > 0.55 ? 0xffaa10 : 0x6b4008)
    beaconMats[1].color.setHex(pulseB > 0.55 ? 0xffaa10 : 0x6b4008)
  }

  return { group, chassisBody, wheels, updateBeacons }
}

export function buildGlbTrailer(tintHex = null, withWheels = true) {
  const group = new THREE.Group()
  const model = cloneModel('freight')
  if (model) {
    if (tintHex !== null) {
      const tint = new THREE.Color(tintHex)
      model.traverse(child => {
        if (!child.isMesh) return
        const attr = child.geometry.getAttribute('color')
        if (!attr) return
        // Clone geometry only when recoloring so cached prototype stays untouched
        const clonedGeo = child.geometry.clone()
        const c = clonedGeo.getAttribute('color')
        const tmp = new THREE.Color()
        for (let i = 0; i < c.count; i++) {
          tmp.fromBufferAttribute(c, i)
          // Recolor the signature container blue (#204458 / #306078)
          if (tmp.b > tmp.r * 1.35 && tmp.b > 0.04) {
            const lum = tmp.g * 0.7 + tmp.b * 0.3
            c.setXYZ(i, tint.r * (0.5 + lum * 1.4), tint.g * (0.5 + lum * 1.4), tint.b * (0.5 + lum * 1.4))
          }
        }
        c.needsUpdate = true
        child.geometry = clonedGeo
      })
    }
    group.add(model)
  } else {
    const fallback = new THREE.Mesh(
      new THREE.BoxGeometry(2.5, 2.86, 12.6),
      new THREE.MeshStandardMaterial({ color: tintHex ?? 0x204458, roughness: 0.45, metalness: 0.25 })
    )
    fallback.position.set(0, 2.66, 5.15)
    fallback.castShadow = true
    group.add(fallback)
  }
  const wheels = withWheels ? attachWheels(group, [7.76, 8.99, 10.22], { detailed: true }) : []
  return { group, wheels }
}

export function buildGlbTrafficCar(kind = 'saloon', tintHex = null) {
  const model = cloneModel(kind)
  if (model) {
    if (tintHex !== null && kind === 'saloon') {
      const tint = new THREE.Color(tintHex)
      const tmp = new THREE.Color()
      model.traverse(child => {
        if (!child.isMesh) return
        const attr = child.geometry.getAttribute('color')
        if (!attr) return
        const clonedGeo = child.geometry.clone()
        const c = clonedGeo.getAttribute('color')
        for (let i = 0; i < c.count; i++) {
          tmp.fromBufferAttribute(c, i)
          // Match light silver-blue saloon body (#b9d0d8 in linear space: high overall brightness, b >= r)
          if (tmp.r > 0.38 && tmp.g > 0.48 && tmp.b > 0.55) {
            c.setXYZ(i, tint.r, tint.g, tint.b)
          }
        }
        c.needsUpdate = true
        child.geometry = clonedGeo
      })
    }
    return model
  }
  const fallback = new THREE.Mesh(
    new THREE.BoxGeometry(1.85, 1.35, 4.5),
    new THREE.MeshStandardMaterial({ color: tintHex ?? (kind === 'taxi' ? 0xedd483 : 0xb9d0d8), roughness: 0.35, metalness: 0.3 })
  )
  fallback.position.y = 0.8
  fallback.castShadow = true
  return fallback
}

export function createSignTexture(title, subtitle, bg = '#095239', accent = '#ffcb36') {
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 200
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, 512, 200)
  ctx.strokeStyle = '#ffffff'
  ctx.lineWidth = 6
  ctx.strokeRect(8, 8, 496, 184)
  ctx.fillStyle = accent
  ctx.font = 'bold 38px Barlow, Arial, sans-serif'
  ctx.fillText(subtitle, 28, 66, 452)
  ctx.fillStyle = '#ffffff'
  ctx.font = 'bold 58px Barlow, Arial, sans-serif'
  ctx.fillText(title, 28, 150, 452)
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}
