import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { buildGlbTruck, preloadModels } from './models.js'
import { resolveTruckSpec } from './physics.js'

function disposeHierarchy(root) {
  if (!root) return
  const seenMats = new Set()
  const seenGeos = new Set()
  const seenTex = new Set()
  root.traverse(obj => {
    if (obj.geometry && !seenGeos.has(obj.geometry)) {
      seenGeos.add(obj.geometry)
      obj.geometry.dispose()
    }
    const mats = Array.isArray(obj.material) ? obj.material : obj.material ? [obj.material] : []
    for (const m of mats) {
      if (!seenMats.has(m)) {
        seenMats.add(m)
        if (m.map && !seenTex.has(m.map)) {
          seenTex.add(m.map)
          m.map.dispose()
        }
        m.dispose()
      }
    }
  })
}

export function createGaragePreview(container, initialState) {
  let disposed = false
  let rafId = 0
  let afterDrawTimer = 0
  let renderQueued = false
  let currentState = { ...initialState }
  let currentTruck = null
  let renderer = null
  let controls = null
  let envTarget = null
  let resizeObserver = null

  container.innerHTML = '<div class="garage-loading">Loading 3D Bay…</div>'

  const scene = new THREE.Scene()
  scene.background = new THREE.Color(0x0c1118)
  scene.fog = new THREE.Fog(0x0c1118, 16, 36)

  const camera = new THREE.PerspectiveCamera(40, 16 / 10, 0.1, 100)
  camera.position.set(-5.8, 3.05, -7.9)

  // Studio turntable plinth & trim ring
  const floorGroup = new THREE.Group()
  const plinthGeo = new THREE.CylinderGeometry(5.3, 5.55, 0.16, 56)
  const plinthMat = new THREE.MeshStandardMaterial({
    color: 0x161d26,
    roughness: 0.45,
    metalness: 0.35
  })
  const plinth = new THREE.Mesh(plinthGeo, plinthMat)
  plinth.position.set(0, -0.08, -1.6)
  plinth.receiveShadow = true
  floorGroup.add(plinth)

  const ringGeo = new THREE.RingGeometry(5.12, 5.26, 64)
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0xffb516,
    transparent: true,
    opacity: 0.45,
    side: THREE.DoubleSide
  })
  const ring = new THREE.Mesh(ringGeo, ringMat)
  ring.rotation.x = -Math.PI / 2
  ring.position.set(0, 0.005, -1.6)
  floorGroup.add(ring)
  scene.add(floorGroup)

  // Studio lighting (identical objects on GPU and software WebGL)
  const hemi = new THREE.HemisphereLight(0xd9e8ff, 0x181f29, 0.75)
  scene.add(hemi)

  const keyLight = new THREE.DirectionalLight(0xfff1dc, 2.15)
  keyLight.position.set(-7.5, 10.5, -8.5)
  keyLight.castShadow = true
  keyLight.shadow.mapSize.set(1024, 1024)
  keyLight.shadow.camera.near = 2
  keyLight.shadow.camera.far = 28
  keyLight.shadow.camera.left = -6.5
  keyLight.shadow.camera.right = 6.5
  keyLight.shadow.camera.top = 6.5
  keyLight.shadow.camera.bottom = -6.5
  keyLight.shadow.bias = -0.0005
  scene.add(keyLight)

  const rimLight = new THREE.DirectionalLight(0x7cb6ff, 0.85)
  rimLight.position.set(8, 5, 7)
  scene.add(rimLight)

  let isSoftwareGl = false

  function drawFrame() {
    if (disposed || !renderer) return
    controls?.update()
    renderer.render(scene, camera)
  }

  function requestRender() {
    if (disposed || !renderer) return
    if (!isSoftwareGl) return
    if (renderQueued) return
    renderQueued = true
    rafId = requestAnimationFrame(() => {
      renderQueued = false
      drawFrame()
      clearTimeout(afterDrawTimer)
      afterDrawTimer = setTimeout(() => {
        if (!disposed && renderer) drawFrame()
      }, 150)
    })
  }

  function animate() {
    if (disposed || !renderer || isSoftwareGl) return
    rafId = requestAnimationFrame(animate)
    drawFrame()
  }

  function mountTruck(st) {
    currentState = { ...st }
    if (currentTruck) {
      scene.remove(currentTruck)
      disposeHierarchy(currentTruck)
      currentTruck = null
    }

    const spec = resolveTruckSpec(st)
    const rig = buildGlbTruck({
      variant: st.truckModel || 'tractor',
      paintColor: st.paintColor || '#b52e20',
      decalPattern: st.decalPattern || 'none',
      decalColor: st.decalColor || '#ffaf26',
      tireLevel: st.tires || 0,
      tireCompound: st.tireCompound || 'allseason',
      suspensionType: st.suspensionType || 'standard',
      wheelStations: spec.chassis.wheelStations,
      withWheels: true
    })

    const truck = rig.group
    // Add crisp glowing front headlamps + amber markers + ground shadow
    const lensMat = new THREE.MeshBasicMaterial({ color: 0xfff5d6 })
    const blinkMat = new THREE.MeshBasicMaterial({ color: 0xffa818 })
    const rearMat = new THREE.MeshBasicMaterial({ color: 0x991308 })
    for (const side of [-1, 1]) {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.22, 0.05), lensMat)
      hl.position.set(side * 1.02, 0.96, -5.19)
      truck.add(hl)

      const sig = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.075, 0.05), blinkMat)
      sig.position.set(side * 1.03, 1.18, -5.19)
      truck.add(sig)

      const brake = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.14, 0.05), rearMat)
      brake.position.set(side * 0.88, 0.78, 1.82)
      truck.add(brake)
    }

    const contact = new THREE.Mesh(
      new THREE.PlaneGeometry(2.9, 7.8),
      new THREE.MeshBasicMaterial({ color: 0x04060a, transparent: true, opacity: 0.52, depthWrite: false })
    )
    contact.rotation.x = -Math.PI / 2
    contact.position.set(0, 0.02, -1.6)
    truck.add(contact)

    scene.add(truck)
    currentTruck = truck
    if (isSoftwareGl) requestRender()
  }

  function resize() {
    if (disposed || !renderer) return
    const width = Math.max(240, container.clientWidth)
    const height = Math.max(200, container.clientHeight)
    renderer.setSize(width, height)
    camera.aspect = width / height
    camera.updateProjectionMatrix()
    if (isSoftwareGl) requestRender()
  }

  preloadModels().then(() => {
    if (disposed) return
    try {
      const canvas = document.createElement('canvas')
      const probe = canvas.getContext('webgl2', { antialias: true, powerPreference: 'high-performance' })
      if (!probe) throw new Error('WebGL2 unavailable')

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
      renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 1.75))

      const pmrem = new THREE.PMREMGenerator(renderer)
      const roomEnv = new RoomEnvironment()
      envTarget = pmrem.fromScene(roomEnv, 0.04)
      scene.environment = envTarget.texture
      roomEnv.dispose()
      pmrem.dispose()

      controls = new OrbitControls(camera, canvas)
      controls.target.set(0, 1.75, -1.65)
      controls.enablePan = false
      controls.minDistance = 5.2
      controls.maxDistance = 12.2
      controls.minPolarAngle = 0.25
      controls.maxPolarAngle = Math.PI * 0.48
      if (isSoftwareGl) {
        controls.enableDamping = false
        controls.autoRotate = false
        controls.addEventListener('change', requestRender)
      } else {
        controls.enableDamping = true
        controls.dampingFactor = 0.06
        controls.autoRotate = true
        controls.autoRotateSpeed = 0.7
      }

      container.innerHTML = ''
      container.appendChild(canvas)

      mountTruck(currentState)
      resize()

      resizeObserver = new ResizeObserver(resize)
      resizeObserver.observe(container)

      if (isSoftwareGl) {
        drawFrame()
        requestRender()
      } else {
        animate()
      }
    } catch (err) {
      console.warn('Garage 3D preview unavailable', err)
      container.innerHTML = '<div class="garage-loading">3D Preview unavailable in software fallback</div>'
    }
  })

  return {
    setTruck(nextState) {
      currentState = { ...nextState }
      if (renderer) mountTruck(currentState)
    },
    dispose() {
      disposed = true
      cancelAnimationFrame(rafId)
      clearTimeout(afterDrawTimer)
      resizeObserver?.disconnect()
      if (controls) {
        controls.removeEventListener('change', requestRender)
        controls.dispose()
      }
      disposeHierarchy(currentTruck)
      disposeHierarchy(floorGroup)
      envTarget?.dispose()
      if (renderer) {
        renderer.dispose()
        renderer.domElement.remove()
      }
      renderer = null
      controls = null
    }
  }
}
