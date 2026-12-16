import * as THREE from 'three'
import { cloneModel } from './models.js'

const _pivot = new THREE.Vector3()

export function createCockpit(scene, sideOfRoad, isSoftwareGl, paintColor = '#b52e20') {
  const group = new THREE.Group()
  group.visible = false
  scene.add(group)

  const trimMat = new THREE.MeshStandardMaterial({ color: 0x161b23, roughness: 0.72, metalness: 0.14 })
  const fabricMat = new THREE.MeshStandardMaterial({ color: 0x202733, roughness: 0.88, metalness: 0.04 })
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xc8d0d8, roughness: 0.25, metalness: 0.82 })
  const cabPaintMat = new THREE.MeshStandardMaterial({ color: paintColor || '#b52e20', roughness: 0.34, metalness: 0.3 })

  // Dashboard + base cluster from dash.glb
  const dash = cloneModel('dash')
  if (dash) {
    dash.position.x = sideOfRoad * 0.51
    group.add(dash)
  }

  // Full ETS2 Wrap-Around Cab Enclosure (Roof Headliner, Back Sleeper Wall, Side Doors, A-Pillars & Grab Handles)
  const cabShell = new THREE.Group()
  cabShell.position.x = sideOfRoad * 0.51

  // Roof headliner + upper shelf
  const headliner = new THREE.Mesh(new THREE.BoxGeometry(2.38, 0.08, 2.2), fabricMat)
  headliner.position.set(0, 0.68, -0.35)
  cabShell.add(headliner)

  // Overhead Euro console (Tachograph + CB radio housing + marker switch bar)
  const overhead = new THREE.Mesh(new THREE.BoxGeometry(2.26, 0.18, 0.38), trimMat)
  overhead.position.set(0, 0.56, -1.04)
  overhead.rotation.x = 0.18
  cabShell.add(overhead)

  const cbFace = new THREE.Mesh(
    new THREE.PlaneGeometry(0.32, 0.09),
    new THREE.MeshBasicMaterial({ color: 0x13283b })
  )
  cbFace.position.set(0, 0.55, -0.845)
  cbFace.rotation.x = 0.18
  cabShell.add(cbFace)

  // Tinted upper sun-visor strip across top of windshield
  const sunVisor = new THREE.Mesh(
    new THREE.PlaneGeometry(2.28, 0.19),
    new THREE.MeshBasicMaterial({ color: 0x09131c, transparent: true, opacity: 0.58, depthWrite: false, side: THREE.DoubleSide })
  )
  sunVisor.position.set(0, 0.42, -1.24)
  sunVisor.rotation.x = -0.08
  cabShell.add(sunVisor)

  // Subtle exterior painted cab brow visible just below the windshield
  const hoodBrow = new THREE.Mesh(new THREE.BoxGeometry(2.32, 0.12, 0.34), cabPaintMat)
  hoodBrow.position.set(0, -0.58, -1.34)
  cabShell.add(hoodBrow)

  // Left & Right A-pillars, Grab Handles & Side Door Armrests
  for (const s of [-1, 1]) {
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.11, 1.18, 0.14), trimMat)
    pillar.position.set(s * 1.14, 0.06, -1.18)
    pillar.rotation.x = -0.09
    cabShell.add(pillar)

    const grab = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.48, 8), chromeMat)
    grab.position.set(s * 1.07, 0.04, -1.11)
    grab.rotation.x = -0.09
    cabShell.add(grab)

    const doorPanel = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.62, 1.75), trimMat)
    doorPanel.position.set(s * 1.18, -0.52, -0.35)
    cabShell.add(doorPanel)

    const doorWindowBar = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.06, 1.6), fabricMat)
    doorWindowBar.position.set(s * 1.16, -0.22, -0.38)
    cabShell.add(doorWindowBar)
  }

  // Sleeper rear bulkhead behind driver
  const rearWall = new THREE.Mesh(new THREE.BoxGeometry(2.36, 1.48, 0.12), fabricMat)
  rearWall.position.set(0, -0.05, 0.68)
  cabShell.add(rearWall)

  group.add(cabShell)

  // Steering Column + Indicator & Retarder Stalks + 3-Spoke Steering Wheel
  const colShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.055, 0.38, 12), trimMat)
  colShaft.position.set(0, -0.43, -0.56)
  colShaft.rotation.x = 1.25
  group.add(colShaft)

  for (const [sx, len, rot] of [
    [-0.14, 0.17, 0.28],
    [0.14, 0.17, -0.28]
  ]) {
    const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.01, len, 8), trimMat)
    stalk.position.set(sx, -0.365, -0.49)
    stalk.rotation.z = rot + Math.PI / 2
    group.add(stalk)
  }

  const wheelPivot = new THREE.Group()
  wheelPivot.position.set(0, -0.346, -0.42)
  wheelPivot.rotation.x = -0.32
  const wheelMesh =
    cloneModel('helm') ||
    new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.02, 12, 32), new THREE.MeshStandardMaterial({ color: 0x202329, roughness: 0.5 }))
  // Horn center badge ring on Euro wheel
  const hornCap = new THREE.Mesh(
    new THREE.CylinderGeometry(0.046, 0.046, 0.018, 16),
    new THREE.MeshStandardMaterial({ color: 0x161b22, roughness: 0.35, metalness: 0.65 })
  )
  hornCap.rotation.x = Math.PI / 2
  hornCap.position.z = 0.012
  wheelMesh.add(hornCap)
  const hornRing = new THREE.Mesh(new THREE.TorusGeometry(0.032, 0.004, 8, 20), chromeMat)
  hornRing.position.z = 0.022
  wheelMesh.add(hornRing)
  wheelPivot.add(wheelMesh)
  group.add(wheelPivot)

  // Instrument Cluster Backing + Bezels (from cluster.glb)
  const clusterBacking = new THREE.Mesh(
    new THREE.BoxGeometry(0.452, 0.132, 0.055),
    new THREE.MeshStandardMaterial({ color: 0x091421, roughness: 0.7 })
  )
  clusterBacking.position.set(0, -0.248, -0.762)
  group.add(clusterBacking)

  const cluster = cloneModel('cluster')
  if (cluster) {
    cluster.position.set(0, -0.248, -0.73)
    group.add(cluster)
  }

  // Animated Glowing Speed & RPM Needles
  const needles = []
  const needleMat = new THREE.MeshBasicMaterial({ color: 0xff7421 })
  const needleGeo = new THREE.BoxGeometry(0.044, 0.0035, 0.002)
  for (const edge of [-1, 1]) {
    const pivot = new THREE.Group()
    pivot.position.set(edge * 0.159, -0.248, -0.72)
    const needle = new THREE.Mesh(needleGeo, needleMat)
    needle.position.set(0.018, 0, 0)
    pivot.add(needle)
    group.add(pivot)
    needles.push(pivot)
  }

  // Digital Onboard Trip Computer Display (CanvasTexture between the two dials)
  const lcdCanvas = document.createElement('canvas')
  lcdCanvas.width = 384
  lcdCanvas.height = 176
  const lcdCtx = lcdCanvas.getContext('2d')
  const lcdTex = new THREE.CanvasTexture(lcdCanvas)
  lcdTex.colorSpace = THREE.SRGBColorSpace
  const lcdMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.188, 0.086), new THREE.MeshBasicMaterial({ map: lcdTex }))
  lcdMesh.position.set(0, -0.244, -0.728)
  group.add(lcdMesh)

  // Windshield Wiper Blades + Dynamic Windshield Raindrop Layer
  const wipers = []
  const wiperMat = new THREE.MeshStandardMaterial({ color: 0x15181e, roughness: 0.55, metalness: 0.3 })
  for (const edge of [-0.45, 0.25]) {
    const pivot = new THREE.Group()
    pivot.position.set(sideOfRoad * 0.51 + edge, -0.26, -1.16)
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.58, 0.016), wiperMat)
    arm.position.set(0, 0.29, 0)
    pivot.add(arm)
    pivot.rotation.z = -1.25
    group.add(pivot)
    wipers.push(pivot)
  }

  const rainCanvas = document.createElement('canvas')
  rainCanvas.width = 256
  rainCanvas.height = 128
  const rainCtx = rainCanvas.getContext('2d')
  const rainTex = new THREE.CanvasTexture(rainCanvas)
  rainTex.colorSpace = THREE.SRGBColorSpace
  const rainGlass = new THREE.Mesh(
    new THREE.PlaneGeometry(2.24, 0.94),
    new THREE.MeshBasicMaterial({ map: rainTex, transparent: true, opacity: 0.72, depthWrite: false })
  )
  rainGlass.position.set(0, 0.04, -1.21)
  rainGlass.rotation.x = -0.075
  rainGlass.renderOrder = 2
  rainGlass.visible = false
  cabShell.add(rainGlass)
  const drops = Array.from({ length: 48 }, () => ({
    x: Math.random() * 256,
    y: Math.random() * 128,
    r: 1.2 + Math.random() * 2.1,
    vy: 14 + Math.random() * 24
  }))

  // Dual 3D Exterior Wing Mirrors (Driver Side + Passenger Side) with Live RenderTargets
  const mirrorW = isSoftwareGl ? 176 : 288
  const mirrorH = isSoftwareGl ? 120 : 200
  const leftMirrorTarget = new THREE.WebGLRenderTarget(mirrorW, mirrorH, {
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter
  })
  const rightMirrorTarget = new THREE.WebGLRenderTarget(mirrorW, mirrorH, {
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter
  })
  const leftMirrorCam = new THREE.PerspectiveCamera(42, mirrorW / mirrorH, 0.4, 720)
  const rightMirrorCam = new THREE.PerspectiveCamera(42, mirrorW / mirrorH, 0.4, 720)

  function makeWingMirror(posX, rotY, target) {
    const holder = new THREE.Group()
    holder.position.set(posX, 0.02, -0.88)
    holder.rotation.y = rotY

    const housing = new THREE.Mesh(
      new THREE.BoxGeometry(0.22, 0.4, 0.055),
      new THREE.MeshStandardMaterial({ color: 0x151a22, roughness: 0.42, metalness: 0.35 })
    )
    holder.add(housing)

    const glassGeo = new THREE.PlaneGeometry(0.19, 0.36)
    const uv = glassGeo.attributes.uv
    for (let i = 0; i < uv.count; i++) uv.setX(i, 1 - uv.getX(i))
    const glass = new THREE.Mesh(glassGeo, new THREE.MeshBasicMaterial({ map: target.texture }))
    glass.position.z = 0.03
    holder.add(glass)

    // Wide-angle lower spotter bezel accent
    const seam = new THREE.Mesh(new THREE.BoxGeometry(0.195, 0.012, 0.01), trimMat)
    seam.position.set(0, -0.075, 0.031)
    holder.add(seam)

    // Mirror mounting arm back to A-pillar
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.035, 0.035), trimMat)
    arm.position.set(posX < 0 ? 0.14 : -0.14, 0.12, -0.02)
    holder.add(arm)

    group.add(holder)
    return holder
  }

  // Place left & right wing mirrors relative to cab centerline (cabCenterX = sideOfRoad * 0.51)
  const cabOffset = sideOfRoad * 0.51
  makeWingMirror(cabOffset - 1.32, 0.28, leftMirrorTarget)
  makeWingMirror(cabOffset + 1.32, -0.36, rightMirrorTarget)

  // 3D Built-in Truck Navigation Screen (Upper Center Dash) + Radio Head Unit Below
  const satCanvas = document.createElement('canvas')
  satCanvas.width = 256
  satCanvas.height = 144
  const satCtx = satCanvas.getContext('2d')
  const satTex = new THREE.CanvasTexture(satCanvas)
  satTex.colorSpace = THREE.SRGBColorSpace

  const satGroup = new THREE.Group()
  satGroup.position.set(sideOfRoad * 0.43, -0.195, -0.605)
  satGroup.rotation.set(-0.08, -sideOfRoad * 0.34, 0, 'YXZ')
  satGroup.add(new THREE.Mesh(new THREE.BoxGeometry(0.245, 0.142, 0.028), trimMat))
  const satScreen = new THREE.Mesh(new THREE.PlaneGeometry(0.222, 0.122), new THREE.MeshBasicMaterial({ map: satTex }))
  satScreen.position.z = 0.015
  satGroup.add(satScreen)
  group.add(satGroup)

  // 3D Center-Console Infotainment & FM Radio Head Unit
  const radioGroup = new THREE.Group()
  radioGroup.position.set(sideOfRoad * 0.43, -0.368, -0.565)
  radioGroup.rotation.set(-0.14, -sideOfRoad * 0.34, 0, 'YXZ')

  const radioChassis = new THREE.Mesh(
    new THREE.BoxGeometry(0.285, 0.145, 0.036),
    new THREE.MeshStandardMaterial({ color: 0x151a22, roughness: 0.42, metalness: 0.38 })
  )
  radioGroup.add(radioChassis)

  const radioCanvas = document.createElement('canvas')
  radioCanvas.width = 320
  radioCanvas.height = 148
  const radioCtx = radioCanvas.getContext('2d')
  const radioTex = new THREE.CanvasTexture(radioCanvas)
  radioTex.colorSpace = THREE.SRGBColorSpace

  const radioScreen = new THREE.Mesh(new THREE.PlaneGeometry(0.258, 0.098), new THREE.MeshBasicMaterial({ map: radioTex }))
  radioScreen.position.set(0, 0.015, 0.019)
  radioScreen.userData.radioAction = 'next'
  radioGroup.add(radioScreen)

  const radioInteractive = [radioScreen]
  const radioBtnSpecs = [
    [-0.088, 'prev', 0x2a3542],
    [0, 'toggle', 0xd98a18],
    [0.088, 'next', 0x2a3542]
  ]
  const radioPowerMat = new THREE.MeshBasicMaterial({ color: 0x455362 })
  for (const [bx, act, hex] of radioBtnSpecs) {
    const isPwr = act === 'toggle'
    const btnMat = isPwr ? radioPowerMat : new THREE.MeshStandardMaterial({ color: hex, roughness: 0.35, metalness: 0.25 })
    const btnMesh = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.022, 0.012), btnMat)
    btnMesh.position.set(bx, -0.052, 0.019)
    btnMesh.userData.radioAction = act
    radioGroup.add(btnMesh)
    radioInteractive.push(btnMesh)
  }
  group.add(radioGroup)

  // Warm Cabin Night Light
  const cabLight = new THREE.PointLight(0xffb45a, 0, 2.8, 1.4)
  cabLight.position.set(sideOfRoad * 0.2, 0.36, -0.35)
  group.add(cabLight)

  group.traverse(obj => {
    if (obj.isMesh) {
      obj.castShadow = false
      obj.receiveShadow = false
    }
  })

  let lastLcdDraw = -1
  let lastRadioDraw = -1
  let lastSatDraw = -1
  let lastRainDraw = -1
  let wiperPhase = 0
  let mirrorFrame = 0

  function drawRainGlass(raining, wipersOn, speed, delta, time) {
    rainGlass.visible = raining
    if (!raining || time - lastRainDraw < 0.065) return
    lastRainDraw = time

    rainCtx.clearRect(0, 0, 256, 128)
    const sweep = wipersOn ? 0.5 - 0.5 * Math.cos(wiperPhase) : 0
    const windDrift = Math.min(2.2, Math.abs(speed) * 0.06)

    for (let i = 0; i < drops.length; i++) {
      const d = drops[i]
      d.y += d.vy * 0.065 * (0.6 + windDrift)
      if (d.y > 128) {
        d.y = -4
        d.x = Math.random() * 256
      }
      // Clear droplet when inside active wiper sweep arc
      if (wipersOn) {
        const arcX = 48 + sweep * 155
        if (Math.abs(d.x - arcX) < 28 && d.y > 18) {
          d.y = -8
          continue
        }
      }
      rainCtx.fillStyle = 'rgba(205, 228, 248, 0.45)'
      rainCtx.beginPath()
      rainCtx.ellipse(d.x, d.y, d.r * 0.75, d.r * (1.4 + windDrift * 0.6), 0, 0, Math.PI * 2)
      rainCtx.fill()
    }
    rainTex.needsUpdate = true
  }

  function drawSatNav({ destination, remainingLabel, speedDisplay, speedLimit, unit, lane, time }) {
    if (time - lastSatDraw < 0.14) return
    lastSatDraw = time

    const w = satCanvas.width
    const h = satCanvas.height
    satCtx.fillStyle = '#0c1926'
    satCtx.fillRect(0, 0, w, h)

    // Stylized ETS2 SatNav road ribbon
    satCtx.fillStyle = '#152b3d'
    satCtx.fillRect(8, 8, w - 16, h - 16)
    satCtx.fillStyle = '#2d465c'
    satCtx.beginPath()
    satCtx.moveTo(w * 0.42, 16)
    satCtx.lineTo(w * 0.58, 16)
    satCtx.lineTo(w * 0.74, h - 16)
    satCtx.lineTo(w * 0.26, h - 16)
    satCtx.closePath()
    satCtx.fill()

    // Route highlight line
    satCtx.strokeStyle = '#ff981a'
    satCtx.lineWidth = 8
    satCtx.beginPath()
    satCtx.moveTo(w * 0.5, h - 22)
    satCtx.lineTo(w * 0.5, 22)
    satCtx.stroke()

    // Truck marker offset by lane
    const tx = Math.max(46, Math.min(w - 46, w * 0.5 + lane * 4.5))
    satCtx.fillStyle = '#2dc2ff'
    satCtx.beginPath()
    satCtx.moveTo(tx, h - 42)
    satCtx.lineTo(tx + 11, h - 20)
    satCtx.lineTo(tx - 11, h - 20)
    satCtx.closePath()
    satCtx.fill()

    // Speed limit sign top-left
    const over = speedDisplay > speedLimit + 4
    satCtx.fillStyle = '#ffffff'
    satCtx.beginPath()
    satCtx.arc(36, 36, 20, 0, Math.PI * 2)
    satCtx.fill()
    satCtx.strokeStyle = over ? '#ff2a1a' : '#d6231a'
    satCtx.lineWidth = 4.5
    satCtx.stroke()
    satCtx.fillStyle = '#11161d'
    satCtx.font = 'bold 17px Barlow, Arial, sans-serif'
    satCtx.textAlign = 'center'
    satCtx.fillText(String(speedLimit), 36, 42)

    // Destination & distance bottom bar
    satCtx.fillStyle = 'rgba(7,14,22,0.88)'
    satCtx.fillRect(8, h - 34, w - 16, 26)
    satCtx.textAlign = 'left'
    satCtx.fillStyle = '#ffc13b'
    satCtx.font = 'bold 14px Barlow, Arial, sans-serif'
    satCtx.fillText(`→ ${destination || 'Highway'}`, 14, h - 16, 132)
    satCtx.textAlign = 'right'
    satCtx.fillStyle = '#dceeff'
    satCtx.fillText(remainingLabel || '', w - 14, h - 16)
    satCtx.textAlign = 'left'

    satTex.needsUpdate = true
  }

  function drawRadio(radioState, spectrum, time) {
    if (time - lastRadioDraw < 0.08) return
    lastRadioDraw = time

    const w = radioCanvas.width
    const h = radioCanvas.height
    const on = Boolean(radioState?.on)
    const st = radioState?.station
    const accent = on && st ? st.color : '#68798d'

    radioPowerMat.color.set(on ? accent : '#374352')

    radioCtx.fillStyle = '#08111b'
    radioCtx.fillRect(0, 0, w, h)
    radioCtx.strokeStyle = on ? accent : '#223548'
    radioCtx.lineWidth = 3
    radioCtx.strokeRect(3, 3, w - 6, h - 6)

    if (!on || !st) {
      radioCtx.fillStyle = '#4e6378'
      radioCtx.font = 'bold 24px Barlow, Arial, sans-serif'
      radioCtx.fillText('CAB STEREO OFF', 54, 68)
      radioCtx.font = 'bold 16px Barlow, Arial, sans-serif'
      radioCtx.fillStyle = '#36495c'
      radioCtx.fillText('PRESS N OR PWR TO TUNE FM', 40, 102)
      radioTex.needsUpdate = true
      return
    }

    radioCtx.fillStyle = accent
    radioCtx.font = 'bold 34px Barlow, Arial, sans-serif'
    radioCtx.fillText(st.freq, 16, 42)

    radioCtx.fillStyle = 'rgba(255,255,255,0.12)'
    radioCtx.fillRect(184, 16, 120, 28)
    radioCtx.fillStyle = '#edf6ff'
    radioCtx.font = 'bold 16px Barlow, Arial, sans-serif'
    radioCtx.fillText(st.genre.toUpperCase(), 194, 36, 102)

    radioCtx.fillStyle = '#ffffff'
    radioCtx.font = 'bold 22px Barlow, Arial, sans-serif'
    radioCtx.fillText(st.name, 16, 74, 210)
    radioCtx.fillStyle = '#9cb5c9'
    radioCtx.font = 'bold 16px Barlow, Arial, sans-serif'
    radioCtx.fillText(`♪ ${st.track}`, 16, 100, 210)

    for (let i = 0; i < 8; i++) {
      const level = spectrum ? spectrum[i] : 0
      const bh = Math.max(4, Math.round(level * 56))
      const bx = 228 + i * 10
      radioCtx.fillStyle = '#182b3b'
      radioCtx.fillRect(bx, 60, 7, 56)
      radioCtx.fillStyle = accent
      radioCtx.fillRect(bx, 116 - bh, 7, bh)
    }

    radioCtx.fillStyle = '#607d94'
    radioCtx.font = 'bold 13px Barlow, Arial, sans-serif'
    radioCtx.fillText('◀ PREV     •   PWR   •     NEXT ▶', 24, 134)
    radioTex.needsUpdate = true
  }

  function drawLcd({ speed, unit, gearLabel, rpm, fuel, health, cruise, lightsOn, retarder = 0, beaconsOn = false, blinkLeft, blinkRight, time }) {
    if (time - lastLcdDraw < 0.09) return
    lastLcdDraw = time

    const w = lcdCanvas.width
    const h = lcdCanvas.height
    lcdCtx.fillStyle = '#091520'
    lcdCtx.fillRect(0, 0, w, h)

    lcdCtx.strokeStyle = '#254156'
    lcdCtx.lineWidth = 3
    lcdCtx.strokeRect(4, 4, w - 8, h - 8)

    const blinkOn = Math.floor(time * 2.5) % 2 === 0
    lcdCtx.font = 'bold 28px Arial, sans-serif'
    lcdCtx.fillStyle = blinkLeft && blinkOn ? '#38ff90' : '#183042'
    lcdCtx.fillText('◀', 16, 36)
    lcdCtx.fillStyle = blinkRight && blinkOn ? '#38ff90' : '#183042'
    lcdCtx.fillText('▶', w - 42, 36)

    lcdCtx.font = 'bold 16px Barlow, Arial, sans-serif'
    lcdCtx.fillStyle = lightsOn ? '#5ad4ff' : '#1f3649'
    lcdCtx.fillText('LGT', 52, 31)
    lcdCtx.fillStyle = beaconsOn ? '#ff9d24' : '#1f3649'
    lcdCtx.fillText('BCN', 102, 31)
    lcdCtx.fillStyle = retarder > 0 ? '#ff6944' : '#1f3649'
    lcdCtx.fillText(retarder > 0 ? `RET${retarder}` : 'RET', 156, 31)
    lcdCtx.fillStyle = cruise ? '#ffb516' : '#1f3649'
    lcdCtx.fillText('CRU', w - 102, 31)

    lcdCtx.fillStyle = '#e8fbff'
    lcdCtx.font = 'bold 54px Barlow, Arial, sans-serif'
    lcdCtx.fillText(String(speed).padStart(3, '0'), 22, 102)
    lcdCtx.font = 'bold 20px Barlow, Arial, sans-serif'
    lcdCtx.fillStyle = '#7bb4d0'
    lcdCtx.fillText(unit, 124, 100)

    lcdCtx.fillStyle = '#ffb516'
    lcdCtx.font = 'bold 42px Barlow, Arial, sans-serif'
    lcdCtx.fillText(gearLabel, 245, 98)

    lcdCtx.fillStyle = '#182b3b'
    lcdCtx.fillRect(20, 126, 155, 14)
    lcdCtx.fillStyle = fuel < 20 ? '#ff4a3d' : '#ffb516'
    lcdCtx.fillRect(20, 126, Math.round(1.55 * Math.max(0, Math.min(100, fuel))), 14)

    lcdCtx.fillStyle = '#8cc9e8'
    lcdCtx.font = 'bold 18px Barlow, Arial, sans-serif'
    lcdCtx.fillText(`FUEL ${Math.round(fuel)}%`, 20, 162)
    lcdCtx.fillStyle = health < 70 ? '#ff9d3b' : '#7ef3b8'
    lcdCtx.fillText(`CARGO ${Math.round(health)}%`, 205, 162)
    lcdCtx.fillStyle = '#6e9ab3'
    lcdCtx.fillText(`${Math.round(rpm)} RPM`, 205, 138)

    lcdTex.needsUpdate = true
  }

  function update({
    active,
    renderer,
    scene: worldScene,
    cabPosition,
    rideOffset = 0,
    heading,
    roadPitch = 0,
    pitch,
    roll,
    steer,
    velocity,
    speedDisplay,
    speedLimit = 80,
    unit,
    gearLabel,
    rpm,
    fuel,
    health,
    cruise,
    lightsOn,
    wipersOn,
    retarder = 0,
    beaconsOn = false,
    blinkLeft,
    blinkRight,
    destination,
    remainingLabel,
    lane = 0,
    night,
    raining = false,
    delta,
    time,
    distance,
    radioState,
    radioSpectrum
  }) {
    group.visible = active
    if (!active) return

    const fwdX = Math.sin(heading)
    const fwdZ = -Math.cos(heading)
    const rightX = Math.cos(heading)
    const rightZ = Math.sin(heading)

    const seatLocalX = -sideOfRoad * 0.51
    const seatLocalY = 2.74
    const seatLocalZ = -3.85
    const bounce = 0.014 * Math.sin(distance * 1.15) * Math.min(1, Math.abs(velocity) / 9)

    _pivot.set(
      cabPosition.x + rightX * seatLocalX - fwdX * seatLocalZ,
      cabPosition.y + rideOffset + seatLocalY + bounce,
      cabPosition.z + rightZ * seatLocalX - fwdZ * seatLocalZ
    )
    group.position.copy(_pivot)
    group.rotation.set(roadPitch + pitch * 1.15, -heading, roll * 0.85, 'YXZ')

    wheelMesh.rotation.z = -steer * 3.75
    const speedNorm = Math.min(1, (Math.abs(velocity) * 3.6) / 120)
    const rpmNorm = Math.min(1, rpm / 2400)
    needles[0].rotation.z = Math.PI * (1.25 - 1.5 * speedNorm)
    needles[1].rotation.z = Math.PI * (1.25 - 1.5 * rpmNorm)

    cabLight.intensity = night * 0.65

    if (wipersOn) {
      wiperPhase = (wiperPhase + delta * 3.2) % (Math.PI * 2)
      const sweep = -1.25 + (0.5 - 0.5 * Math.cos(wiperPhase)) * 1.45
      for (const w of wipers) w.rotation.z = sweep
    } else {
      for (const w of wipers) w.rotation.z += (-1.25 - w.rotation.z) * Math.min(1, delta * 8)
    }

    drawRainGlass(raining, wipersOn, velocity, delta, time)
    drawLcd({ speed: speedDisplay, unit, gearLabel, rpm, fuel, health, cruise, lightsOn, retarder, beaconsOn, blinkLeft, blinkRight, time })
    drawSatNav({ destination, remainingLabel, speedDisplay, speedLimit, unit, lane, time })
    drawRadio(radioState, radioSpectrum, time)

    // Alternate left & right live wing mirrors (low overhead, crisp rear visibility on both sides!)
    mirrorFrame++
    const skip = isSoftwareGl ? 4 : 2
    if (mirrorFrame % skip === 0) {
      const renderSide = (mirrorFrame / skip) % 2 === 0 ? -1 : 1
      const cam = renderSide < 0 ? leftMirrorCam : rightMirrorCam
      const target = renderSide < 0 ? leftMirrorTarget : rightMirrorTarget
      const mLocalX = renderSide * 1.56
      const mLocalY = 2.86
      const mLocalZ = -4.2

      cam.position.set(
        cabPosition.x + rightX * mLocalX - fwdX * mLocalZ,
        cabPosition.y + mLocalY,
        cabPosition.z + rightZ * mLocalX - fwdZ * mLocalZ
      )
      cam.lookAt(
        cam.position.x - fwdX * 24 - rightX * (renderSide * 0.65),
        cam.position.y - 1.45,
        cam.position.z - fwdZ * 24 - rightZ * (renderSide * 0.65)
      )
      const prevTarget = renderer.getRenderTarget()
      const prevVis = group.visible
      group.visible = false
      renderer.setRenderTarget(target)
      renderer.render(worldScene, cam)
      renderer.setRenderTarget(prevTarget)
      group.visible = prevVis
    }
  }

  function hitRadio(raycaster) {
    if (!group.visible) return null
    const hits = raycaster.intersectObjects(radioInteractive, false)
    return hits[0]?.object?.userData?.radioAction || null
  }

  function dispose() {
    leftMirrorTarget.dispose()
    rightMirrorTarget.dispose()
    lcdTex.dispose()
    satTex.dispose()
    radioTex.dispose()
    rainTex.dispose()
    group.traverse(obj => {
      if (obj.isMesh) {
        obj.geometry?.dispose()
        if (Array.isArray(obj.material)) obj.material.forEach(m => m.dispose())
        else obj.material?.dispose()
      }
    })
  }

  return { group, update, hitRadio, dispose }
}
