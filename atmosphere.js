import * as THREE from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'

const _c1 = new THREE.Color()
const _c2 = new THREE.Color()
const _zenith = new THREE.Color()
const _horizon = new THREE.Color()
const _sunColor = new THREE.Color()
const _fogColor = new THREE.Color()
const _sunDir = new THREE.Vector3()

const SKY_PRESETS = {
  dawn: 6.4,
  day: 14.2,
  sunset: 17.85,
  night: 22.5
}

export function createAtmosphere(scene, renderer, routeSky, isSoftwareGl) {
  // Studio / outdoor IBL reflection map via RoomEnvironment (mandatory for PBR chrome & glass)
  const pmrem = new THREE.PMREMGenerator(renderer)
  const envTarget = pmrem.fromScene(new RoomEnvironment(), 0.04)
  scene.environment = envTarget.texture
  scene.environmentIntensity = 0.62
  pmrem.dispose()

  // Procedural Sky Dome with Sun Disc, Atmospheric Scattering & Stars
  const skyGeo = new THREE.SphereGeometry(560, 32, 20)
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uZenith: { value: new THREE.Color(0x1f64b5) },
      uHorizon: { value: new THREE.Color(0xdbe8f0) },
      uGround: { value: new THREE.Color(0x6d6150) },
      uSunDir: { value: new THREE.Vector3(0.4, 0.5, -0.7).normalize() },
      uSunColor: { value: new THREE.Color(0xfff0cc) },
      uNight: { value: 0.0 },
      uWet: { value: 0.0 },
      uTwilight: { value: 0.0 },
      uTime: { value: 0.0 }
    },
    vertexShader: `
      varying vec3 vWorldDir;
      void main() {
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uZenith;
      uniform vec3 uHorizon;
      uniform vec3 uGround;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform float uNight;
      uniform float uWet;
      uniform float uTwilight;
      uniform float uTime;
      varying vec3 vWorldDir;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
      }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
                   mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
      }

      void main() {
        vec3 dir = normalize(vWorldDir);
        float h = dir.y;
        vec3 sky = h >= 0.0
          ? mix(uHorizon, uZenith, pow(clamp(h, 0.0, 1.0), 0.48))
          : mix(uHorizon, uGround, pow(clamp(-h * 3.0, 0.0, 1.0), 0.6));

        // Subtle Leonida / golden-hour dusk band across lower sky
        if (uTwilight > 0.02 && h > -0.05) {
          float band = exp(-abs(h - 0.14) * 5.2);
          float sunSide = 0.55 + 0.45 * max(dot(normalize(vec3(dir.x, 0.0, dir.z)), normalize(vec3(uSunDir.x, 0.0, uSunDir.z))), 0.0);
          vec3 duskRose = vec3(0.92, 0.36, 0.54);
          sky = mix(sky, duskRose, uTwilight * band * sunSide * 0.36 * (1.0 - uWet * 0.7));
        }

        // Soft wispy clouds
        if (h > 0.02) {
          vec2 uv = dir.xz / (h + 0.18) * 1.4 + vec2(uTime * 0.008, uTime * 0.003);
          float c = noise(uv) * 0.6 + noise(uv * 2.3) * 0.4;
          float cloudMask = smoothstep(0.52 - uWet * 0.18, 0.85, c) * smoothstep(0.02, 0.25, h);
          vec3 cloudTint = mix(vec3(0.98, 0.97, 0.95), uSunColor * 0.95, 0.32) * mix(1.0, 0.35, uNight);
          cloudTint = mix(cloudTint, vec3(0.98, 0.54, 0.62), uTwilight * 0.28);
          cloudTint = mix(cloudTint, vec3(0.45, 0.49, 0.54), uWet * 0.68);
          sky = mix(sky, cloudTint, cloudMask * (0.45 + uWet * 0.35));
        }

        // Sun disc & glow
        float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
        float halo = pow(sunDot, 12.0) * 0.35 + pow(sunDot, 140.0) * 0.85;
        float disc = smoothstep(0.9986, 0.9994, sunDot) * (1.0 - uWet * 0.8);
        sky += uSunColor * (halo + disc * 1.65) * (1.0 - uNight * 0.85);

        // Stars at night
        if (uNight > 0.1 && h > 0.05) {
          vec2 starGrid = floor(dir.xz / (h + 0.2) * 130.0);
          float s = hash(starGrid);
          if (s > 0.994) {
            float twinkle = 0.65 + 0.35 * sin(uTime * 2.5 + s * 100.0);
            sky += vec3(0.85, 0.92, 1.0) * uNight * twinkle * smoothstep(0.05, 0.3, h) * (1.0 - uWet);
          }
        }

        gl_FragColor = vec4(sky, 1.0);
      }
    `
  })
  const skyDome = new THREE.Mesh(skyGeo, skyMat)
  skyDome.frustumCulled = false
  scene.add(skyDome)

  // Key Directional Sun Light
  const sun = new THREE.DirectionalLight(0xffe5bd, 2.3)
  sun.castShadow = !isSoftwareGl
  sun.shadow.mapSize.set(isSoftwareGl ? 512 : 2048, isSoftwareGl ? 512 : 2048)
  Object.assign(sun.shadow.camera, { left: -42, right: 42, top: 42, bottom: -42, near: 2, far: 185 })
  sun.shadow.bias = -0.0004
  sun.shadow.normalBias = 0.03
  scene.add(sun, sun.target)

  // Hemisphere Fill Light
  const hemi = new THREE.HemisphereLight(0xd9e8ff, 0x8d7254, 1.15)
  scene.add(hemi)

  scene.fog = new THREE.FogExp2(0xdde7ec, 0.0036)

  // Headlight SpotLights + soft volumetric beam cones for night/rain
  const headlights = []
  const beamMat = new THREE.MeshBasicMaterial({
    color: 0xfff3d4,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide
  })
  const beamGeo = new THREE.ConeGeometry(4.2, 46, 16, 1, true)
  beamGeo.translate(0, -23, 0)
  beamGeo.rotateX(Math.PI / 2)

  for (const side of [-1, 1]) {
    const spot = new THREE.SpotLight(0xfff1d0, 0, 120, Math.PI / 6.2, 0.55, 1.35)
    spot.castShadow = false
    scene.add(spot, spot.target)

    const beam = new THREE.Mesh(beamGeo, beamMat)
    beam.visible = false
    scene.add(beam)

    headlights.push({ side, spot, beam })
  }

  // 3D Rain streaks (InstancedMesh of thin vertical streaks around the player)
  const rainCount = isSoftwareGl ? 180 : 480
  const rainGeo = new THREE.BoxGeometry(0.018, 0.65, 0.018)
  const rainMat = new THREE.MeshBasicMaterial({
    color: 0xc8daf0,
    transparent: true,
    opacity: 0.42,
    depthWrite: false
  })
  const rainMesh = new THREE.InstancedMesh(rainGeo, rainMat, rainCount)
  rainMesh.frustumCulled = false
  rainMesh.visible = false
  scene.add(rainMesh)

  const rainDrops = Array.from({ length: rainCount }, () => ({
    x: (Math.random() - 0.5) * 34,
    y: Math.random() * 18,
    z: (Math.random() - 0.5) * 44 - 10,
    speed: 19 + Math.random() * 8
  }))
  const dummy = new THREE.Object3D()

  let clockTime = SKY_PRESETS.day

  function update({
    delta,
    elapsed,
    timePreset = 'day',
    raining = false,
    lightsOn = false,
    centerX,
    groundY,
    distance,
    heading,
    cabX,
    cabY,
    cabZ
  }) {
    if (timePreset === 'auto') {
      clockTime = (clockTime + delta * 0.14) % 24
    } else {
      clockTime = SKY_PRESETS[timePreset] ?? 14.2
    }

    const wet = raining ? 1 : 0
    const altitude = Math.sin(((clockTime - 6) * Math.PI) / 12)
    const brightness = THREE.MathUtils.smoothstep(altitude, -0.16, 0.35)
    const warm = 1 - THREE.MathUtils.smoothstep(Math.abs(altitude), 0, 0.62)
    const night = 1 - brightness
    const twilight = warm * THREE.MathUtils.smoothstep(altitude, -0.22, 0.12)

    const sunYaw = clockTime >= 12 ? 0.95 : -0.95
    const sunElev = Math.max(0.06, altitude * 1.1)
    _sunDir.set(Math.sin(sunYaw) * Math.cos(sunElev), Math.sin(sunElev), -Math.cos(sunYaw) * Math.cos(sunElev)).normalize()

    // Sky colors calibrated per route + time of day
    const zenithDay = routeSky === 'rift' ? 0x2f74b5 : routeSky === 'mesa' ? 0x2b6cb8 : 0x2063ad
    const horizonDay = routeSky === 'savanna' || routeSky === 'mesa' ? 0xf2dab9 : routeSky === 'rift' ? 0xd9e6e2 : 0xd3e6f2

    _zenith.setHex(0x071124).lerp(
      _c1.setHex(zenithDay).lerp(_c2.setHex(0x3a2654), twilight * 0.55).lerp(_c2.setHex(0x4c5d6b), wet * 0.72),
      brightness
    )
    _horizon.setHex(0x132036).lerp(
      _c1.setHex(horizonDay).lerp(_c2.setHex(0xff8e53), warm * 0.82).lerp(_c2.setHex(0x88939e), wet * 0.78),
      brightness
    )
    _sunColor.setHex(0xfff1d4).lerp(_c1.setHex(0xff7f44), warm)
    _fogColor.copy(_horizon)

    skyDome.position.set(centerX, groundY, -distance)
    skyMat.uniforms.uZenith.value.copy(_zenith)
    skyMat.uniforms.uHorizon.value.copy(_horizon)
    skyMat.uniforms.uSunDir.value.copy(_sunDir)
    skyMat.uniforms.uSunColor.value.copy(_sunColor)
    skyMat.uniforms.uNight.value = night
    skyMat.uniforms.uWet.value = wet
    skyMat.uniforms.uTwilight.value = twilight
    skyMat.uniforms.uTime.value = elapsed

    sun.position.set(centerX + _sunDir.x * 75, groundY + Math.max(12, _sunDir.y * 75), -distance + _sunDir.z * 75)
    sun.target.position.set(centerX, groundY, -distance)
    sun.color.copy(_sunColor)
    sun.intensity = (0.2 + 2.3 * brightness) * (1 - 0.55 * wet)
    sun.castShadow = !isSoftwareGl && brightness > 0.14

    hemi.color.setHex(0x3a4d73).lerp(_c1.setHex(0xddeeff).lerp(_c2.setHex(0xe8a8c4), twilight * 0.3), brightness)
    hemi.groundColor.setHex(0x1a1e29).lerp(_c1.setHex(0x8d7050), brightness)
    hemi.intensity = 0.48 + 0.92 * brightness

    scene.environmentIntensity = 0.28 + 0.44 * brightness + wet * 0.18
    scene.fog.color.copy(_fogColor)
    scene.fog.density = 0.0026 + wet * 0.0036 + night * 0.0014

    // Headlights
    const beamStrength = lightsOn ? (0.45 + night * 1.15 + wet * 0.35) : 0
    beamMat.opacity = lightsOn ? Math.min(0.16, 0.03 + night * 0.11 + wet * 0.04) : 0
    const fwdX = Math.sin(heading)
    const fwdZ = -Math.cos(heading)
    const rightX = Math.cos(heading)
    const rightZ = Math.sin(heading)

    for (const hl of headlights) {
      const lx = cabX + fwdX * 5.05 + rightX * (hl.side * 1.02)
      const ly = cabY + 0.98
      const lz = cabZ + fwdZ * 5.05 + rightZ * (hl.side * 1.02)
      hl.spot.position.set(lx, ly, lz)
      hl.spot.target.position.set(lx + fwdX * 48, ly - 3.6, lz + fwdZ * 48)
      hl.spot.intensity = beamStrength * 52

      hl.beam.visible = lightsOn && !isSoftwareGl
      if (hl.beam.visible) {
        hl.beam.position.set(lx, ly, lz)
        hl.beam.rotation.set(0, -heading, 0)
        hl.beam.rotateX(-0.07)
      }
    }

    // Rain update
    rainMesh.visible = raining
    if (raining) {
      for (let i = 0; i < rainCount; i++) {
        const drop = rainDrops[i]
        drop.y -= drop.speed * delta
        if (drop.y < -1) {
          drop.y = 16 + Math.random() * 3
          drop.x = (Math.random() - 0.5) * 34
          drop.z = (Math.random() - 0.5) * 44 - 10
        }
        dummy.position.set(
          centerX + drop.x * rightX - drop.z * fwdX,
          groundY + drop.y,
          -distance + drop.x * rightZ - drop.z * fwdZ
        )
        dummy.rotation.set(0, -heading, 0.08)
        dummy.updateMatrix()
        rainMesh.setMatrixAt(i, dummy.matrix)
      }
      rainMesh.instanceMatrix.needsUpdate = true
    }

    return { brightness, night, wet, clockTime, autoLights: brightness < 0.42 || raining }
  }

  function dispose() {
    skyGeo.dispose()
    skyMat.dispose()
    beamGeo.dispose()
    beamMat.dispose()
    rainGeo.dispose()
    rainMat.dispose()
    envTarget.dispose()
    rainMesh.dispose()
  }

  return { update, dispose, getClockTime: () => clockTime }
}
