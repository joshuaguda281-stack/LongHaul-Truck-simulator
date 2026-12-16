import './style.css'
import { routes, lengthLabel } from './routes.mjs'
import { navigation, planner } from './navigation.js'
import { preloadModels, PAINT_SWATCHES, DECAL_PATTERNS, DECAL_ACCENTS } from './models.js'
import { createGaragePreview } from './garage.js'
import { createRadio, RADIO_STATIONS } from './radio.js'
import { createTruckAudio } from './audio.js'
import { TRUCK_CONFIGS, SUSPENSION_SETUPS, TIRE_COMPOUNDS, resolveTruckSpec } from './physics.js'
import {
  createIcons,
  Users,
  Map as MapIcon,
  Settings,
  Maximize,
  Play,
  ChevronsRight,
  ChevronRight,
  ChevronLeft,
  Warehouse,
  BriefcaseBusiness,
  Keyboard,
  MapPin,
  Volume2,
  VolumeX,
  Wallet,
  Camera,
  Pause,
  X,
  Lightbulb,
  Sun,
  CloudRain,
  Radio,
  Power,
  Download,
  TriangleAlert,
  Columns2,
  Navigation,
  Package,
  Wrench
} from 'lucide'
import { registerSW } from 'virtual:pwa-register'

// Register Service Worker for standalone offline installation (Android, Linux, Windows)
registerSW({ immediate: true })

// Case A Quota Defense: trap Maps JS auth & quota console errors non-destructively
const triggerGmpQuotaFallback = () => {
  if (window.__gmpQuotaExceeded) return
  window.__gmpQuotaExceeded = true
  window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'))
}
window.gm_authFailure = triggerGmpQuotaFallback
const _origConsoleError = console.error.bind(console)
console.error = (...args) => {
  const text = args.map(a => String(a)).join(' ')
  if (/OverQuotaMapError|QuotaExceededError|Google Maps JavaScript API error/i.test(text)) {
    triggerGmpQuotaFallback()
  }
  _origConsoleError(...args)
}

const find = selector => document.querySelector(selector)
const modal = find('dialog')
const state = {
  cash: 5000,
  xp: 0,
  jobs: 0,
  miles: 0,
  engine: 0,
  tires: 0,
  brakes: 0,
  sound: true,
  quality: true,
  laneAssist: false,
  compatibility: false,
  truckModel: 'tractor',
  suspensionType: 'standard',
  tireCompound: 'allseason',
  paintColor: '#b52e20',
  decalPattern: 'none',
  decalColor: '#ffaf26',
  timeOfDay: 'day',
  rain: false,
  trafficDensity: 'normal',
  radioOn: true,
  radioStation: 0,
  radioVolume: 0.55
}
try {
  Object.assign(state, JSON.parse(localStorage.getItem('haul') || '{}'))
} catch {
  console.warn('Starting without saved progress')
}
let canSave = true
const money = amount => '$' + amount.toLocaleString('en-US')
const keys = new Set()
let route = 3
let run, page
let mini, removePlanner, removeGarage, garagePreview, progress, freeDrive
let radioPanelOpen = false
let inCockpitView = false
let virtualMirrorsOpen = false
let raTab = 'gps'
let raAlertTimer = 0
const truckAudio = createTruckAudio()
const radio = createRadio(() => (state.sound ? truckAudio.getContext() : null))

const TIME_LABELS = { day: 'Afternoon', sunset: 'Golden Hour', night: 'Night', dawn: 'Dawn', auto: 'Dynamic' }
const TRAFFIC_LABELS = { light: 'Light', normal: 'Normal', heavy: 'Heavy' }

function icons() {
  createIcons({
    icons: {
      Map: MapIcon,
      Users,
      Settings,
      Maximize,
      Play,
      ChevronsRight,
      ChevronRight,
      ChevronLeft,
      Warehouse,
      BriefcaseBusiness,
      Keyboard,
      MapPin,
      Volume2,
      VolumeX,
      Wallet,
      Camera,
      Pause,
      X,
      Lightbulb,
      Sun,
      CloudRain,
      Radio,
      Power,
      Download,
      TriangleAlert,
      Columns2,
      Navigation,
      Package,
      Wrench
    }
  })
}

let deferredInstallPrompt = null
const isStandaloneMode = () =>
  window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true

function updateStandaloneUi() {
  const btn = find('#installAppBtn')
  if (btn) btn.hidden = isStandaloneMode()
  const offlineEl = find('#offlineBadge')
  if (offlineEl) offlineEl.hidden = navigator.onLine
}

window.addEventListener('beforeinstallprompt', event => {
  event.preventDefault()
  deferredInstallPrompt = event
  updateStandaloneUi()
})
window.addEventListener('appinstalled', () => {
  deferredInstallPrompt = null
  updateStandaloneUi()
})
window.addEventListener('online', updateStandaloneUi)
window.addEventListener('offline', updateStandaloneUi)
window.addEventListener('gmp-quota-exceeded', () => {
  const banner = find('#gmpQuotaBanner')
  if (banner) {
    banner.hidden = false
    icons()
  }
})

function update() {
  if (canSave) {
    try {
      localStorage.setItem('haul', JSON.stringify(state))
    } catch {
      canSave = false
    }
  }
  const level = 1 + Math.floor(state.xp / 500)
  find('#rank').textContent = ['Rookie Driver', 'Road Runner', 'Freight Pro', 'Highway Ace', 'Haul Legend'][Math.min(level - 1, 4)]
  find('#level').textContent = `Level ${level}${canSave ? '' : ' • Guest'}`
  find('#xp').value = state.xp % 500
  find('#cash').innerHTML = `<i data-lucide="wallet"></i>${money(state.cash)}`
  find('[data-action=sound]').innerHTML = `<i data-lucide="volume-${state.sound ? '2' : 'x'}"></i>`
  find('#landscape').style.backgroundImage = `url(/${routes[route][0]}.jpg)`
  find('#location span').textContent = routes[route][1]
  icons()
}

function showAdvisorAlert(type, text) {
  const alertEl = find('#raAlert')
  if (!alertEl) return
  alertEl.textContent = text
  alertEl.className = type || ''
  alertEl.hidden = false
  clearTimeout(raAlertTimer)
  raAlertTimer = setTimeout(() => {
    alertEl.hidden = true
  }, 3600)
}

function sound() {
  if (!state.sound) return
  truckAudio.setEnabled(true)
  truckAudio.uiClick()
}

function horn() {
  if (!state.sound) return
  truckAudio.setEnabled(true)
  truckAudio.horn()
}

const button = (action, label, style = '') => `<button data-action="${action}" class="${style}">${label}</button>`
const row = (label, value) => `<div class="row">${label}<b>${value}</b></div>`

function show(name, title, content) {
  removePlanner?.()
  removePlanner = null
  removeGarage?.()
  removeGarage = null
  modal.classList.toggle('wide', name === 'planner' || name === 'garage')
  modal.classList.toggle('garage-modal', name === 'garage')
  page = name
  modal.innerHTML = `<button data-action="close" title="Close"><i data-lucide="x"></i></button><h2>${title}</h2>${content}`
  icons()
  modal.showModal()
}

function close() {
  if (run && page !== 'pause' && page !== 'planner') return actions.pause()
  removePlanner?.()
  removePlanner = null
  removeGarage?.()
  removeGarage = null
  modal.classList.remove('wide', 'garage-modal')
  modal.close()
  page = ''
  keys.clear()
  if (run) find('#game').focus({ preventScroll: true })
}

function menu() {
  mini?.remove()
  mini = null
  progress = undefined
  radio.stop()
  radioPanelOpen = false
  inCockpitView = false
  virtualMirrorsOpen = false
  find('#radioDeck').hidden = true
  const vm = find('#virtualMirror')
  if (vm) vm.hidden = true
  const alertEl = find('#raAlert')
  if (alertEl) alertEl.hidden = true
  find('[data-action=mirrors]')?.classList.remove('mirrors-active')
  truckAudio.update({ isEnabled: state.sound, isDriving: false, telemetry: null })
  run?.dispose()
  run = null
  close()
  find('#game').hidden = true
  find('#home').hidden = false
  update()
}

const actions = {
  close,
  menu,
  play() {
    start(route, false, null, true)
  },
  map() {
    keys.clear()
    removePlanner = planner(route, progress, show, freeDrive)
  },
  prev() {
    route = (route + routes.length - 1) % routes.length
    update()
  },
  next() {
    route = (route + 1) % routes.length
    update()
  },
  full() {
    if (document.fullscreenElement) document.exitFullscreen()
    else document.documentElement.requestFullscreen?.().catch(() => show('full', 'Fullscreen', 'Open the game in a separate browser tab to use fullscreen.'))
  },
  sound() {
    state.sound = !state.sound
    truckAudio.setEnabled(state.sound)
    update()
    if (page === 'settings') actions.settings()
  },
  quality() {
    state.quality = !state.quality
    run?.resize()
    update()
    actions.settings()
  },
  laneAssist() {
    state.laneAssist = !state.laneAssist
    update()
    actions.settings()
  },
  compatibility() {
    state.compatibility = !state.compatibility
    update()
    actions.settings()
  },
  cycleTimeSetting() {
    const keysOrder = Object.keys(TIME_LABELS)
    state.timeOfDay = keysOrder[(keysOrder.indexOf(state.timeOfDay) + 1) % keysOrder.length]
    update()
    actions.settings()
  },
  toggleRainSetting() {
    state.rain = !state.rain
    update()
    actions.settings()
  },
  cycleTrafficSetting() {
    const order = Object.keys(TRAFFIC_LABELS)
    state.trafficDensity = order[(order.indexOf(state.trafficDensity) + 1) % order.length]
    update()
    actions.settings()
  },
  settings() {
    show(
      'settings',
      'Settings',
      [
        ['sound', 'Game audio'],
        ['quality', 'High resolution'],
        ['laneAssist', 'Lane-keeping assist'],
        ['compatibility', 'Force compatibility mode']
      ]
        .map(([key, label]) => row(label, button(key, state[key] ? 'On' : 'Off')))
        .join('') +
        row('AI traffic density', button('cycleTrafficSetting', TRAFFIC_LABELS[state.trafficDensity] || 'Normal')) +
        row('Time of day', button('cycleTimeSetting', TIME_LABELS[state.timeOfDay] || 'Afternoon')) +
        row('Weather', button('toggleRainSetting', state.rain ? 'Rain' : 'Clear')) +
        '<p>Turn Lane-keeping assist On for gentler bends, or leave Off for authentic manual truck steering.</p>' +
        button('close', 'Done', 'gold')
    )
  },
  controls() {
    show(
      'controls',
      'Controls',
      row('Accelerate', 'W / ↑') +
        row('Brake • hold to reverse', 'S / ↓') +
        row('Steer', 'A D / ← →') +
        row('Parking brake', 'Space') +
        row('Cruise above 30 km/h', 'R') +
        row('Cab / Chase / Roof / Wheel / Rear', 'C') +
        row('Virtual Rear Mirror • Route Advisor', 'F2 • F5 / F6 / F7') +
        row('Headlights / Wipers', 'L / V') +
        row('Roof hazard beacons / Retarder', 'O / X') +
        row('Left / Right indicators', 'Q / E') +
        row('Radio On/Off • Prev / Next', 'N • [ / ]') +
        row('Time of day / Weather / Horn', 'T / B / H') +
        row('Look around (drag) • Reset', 'Mouse • Double-click') +
        row('Pause', 'Esc / P') +
        '<p>Keep left in East Africa and right in the US. In Cab Interior view, you can also click the dashboard stereo buttons directly.</p>'
    )
  },
  career() {
    show(
      'career',
      'Career',
      `<h3>${find('#rank').textContent} • ${find('#level').textContent}</h3>` +
        row('Experience', state.xp + ' XP') +
        row('Next level', 500 - (state.xp % 500) + ' XP to go') +
        row('Jobs completed', state.jobs) +
        row('Delivered distance', state.miles.toFixed(1) + ' mi') +
        row('Balance', money(state.cash)) +
        button('drive', 'Find a job', 'gold')
    )
  },
  garage() {
    show(
      'garage',
      'Garage',
      `<div class="garage-layout">
        <div class="garage-stage">
          <div id="garageViewport"></div>
          <small class="garage-hint">Drag to orbit · Scroll to zoom</small>
          <div id="garageStats" class="stat-bars"></div>
        </div>
        <div id="garageControls" class="garage-controls"></div>
      </div>`
    )
    const viewport = find('#garageViewport')
    garagePreview = createGaragePreview(viewport, state)
    removeGarage = () => {
      garagePreview?.dispose()
      garagePreview = null
    }
    refreshGaragePanels()
  },
  drive() {
    show(
      'drive',
      'Select delivery',
      '<p>Scaled routes • Keep left in East Africa, right in the US.</p>' +
        button('free', 'Free drive • ' + routes[route][1].split(',')[0]) +
        routes
          .map((_, offset) => {
            const index = (route + offset) % routes.length
            const [image, , name, load, distance, pay, road, , , , tons] = routes[index]
            return button(
              'job' + index,
              `<img src="/${image}.jpg" alt=""><span>${name}<small>${road} • ${lengthLabel(index, distance)}<br>${load} • ${tons} t</small></span><b>${money(pay)}</b>`,
              'route'
            )
          })
          .join('')
    )
  },
  convoy() {
    show(
      'convoy',
      'Online convoy',
      `<p>Drive with up to eight people on this server. Share the same route and code with friends, or use PUBLIC. Other drivers are non-colliding. No AI vehicles in convoy.</p>
      <label>Driver name<input id="driverName" maxlength="18" autocomplete="off"></label>
      <label>Route<select id="track">${routes.map((entry, index) => `<option value="${index}">${entry[2]} • ${entry[6]}</option>`).join('')}</select></label>
      <label>Room code<input id="code" maxlength="10" value="PUBLIC"></label><small id="notice"></small>${button('join', 'Create / join convoy', 'gold')}`
    )
    find('#driverName').value = state.driver || 'Driver ' + Math.floor(1000 + Math.random() * 9000)
    find('#track').value = route
  },
  join() {
    const name = find('#driverName').value.trim()
    const roomCode = find('#code').value.trim().toUpperCase()
    const index = Number(find('#track').value)
    if (!name || !/^[A-Z0-9]{3,10}$/.test(roomCode)) {
      find('#notice').textContent = 'Enter a name and 3–10 letters or digits for the code.'
      return
    }
    state.driver = name
    start(index, false, { name, roomCode, route: index })
  },
  pause() {
    keys.clear()
    show('pause', 'Paused', button('close', 'Resume', 'gold') + button('controls', 'Controls') + button('settings', 'Settings') + button('menu', 'End drive'))
  },
  camera() {
    run?.camera()
  },
  lights() {
    run?.toggleLights()
  },
  mirrors() {
    virtualMirrorsOpen = !virtualMirrorsOpen
    const vm = find('#virtualMirror')
    if (vm) vm.hidden = !virtualMirrorsOpen
    find('[data-action=mirrors]')?.classList.toggle('mirrors-active', virtualMirrorsOpen)
  },
  beacons() {
    const on = run?.toggleBeacons()
    find('[data-action=beacons]')?.classList.toggle('beacon-active', Boolean(on))
  },
  time() {
    run?.cycleTime()
    update()
  },
  weather() {
    run?.toggleRain()
    update()
  },
  horn() {
    horn()
  },
  dismissQuota() {
    const banner = find('#gmpQuotaBanner')
    if (banner) banner.hidden = true
  },
  async installApp() {
    if (deferredInstallPrompt) {
      deferredInstallPrompt.prompt()
      await deferredInstallPrompt.userChoice
      deferredInstallPrompt = null
      updateStandaloneUi()
      return
    }
    show(
      'install',
      'Standalone App',
      `<p>Run Long Haul full-screen & offline like a native app without browser bars:</p>
      <div class="install-grid">
        <div class="install-card"><strong>Android</strong><small>Chrome menu → <b>Install app</b> / Add to Home screen, or export <code>LongHaul.apk</code> via <code>native/</code>.</small></div>
        <div class="install-card"><strong>Linux</strong><small>Chromium / Edge → <b>Install Long Haul</b> desktop app, or export <code>LongHaul.x86_64</code> in Godot 4.4.</small></div>
        <div class="install-card"><strong>Windows</strong><small>Edge / Chrome address bar → <b>Install</b> icon, or export <code>LongHaul.exe</code> in Godot 4.4.</small></div>
      </div>
      <p>iOS Safari: tap <b>Share</b> → <b>Add to Home Screen</b>. All 3D models & textures cache automatically for offline driving.</p>` +
        button('close', 'Got it', 'gold')
    )
  },
  radio() {
    radioPanelOpen = !radioPanelOpen
    renderRadioDeck()
  },
  radioToggle() {
    handleRadioAction('toggle')
  },
  radioPrev() {
    handleRadioAction('prev')
  },
  radioNext() {
    handleRadioAction('next')
  }
}

function syncRadio(forceHear) {
  radio.configure({
    on: Boolean(state.radioOn),
    station: state.radioStation || 0,
    vol: state.radioVolume ?? 0.55,
    canHear: typeof forceHear === 'boolean' ? forceHear : Boolean(run && !page && state.sound)
  })
}

function handleRadioAction(cmd, index = null) {
  if (cmd === 'toggle') {
    state.radioOn = !state.radioOn
  } else if (cmd === 'prev') {
    state.radioOn = true
    state.radioStation = (state.radioStation + RADIO_STATIONS.length - 1) % RADIO_STATIONS.length
  } else if (cmd === 'next') {
    state.radioOn = true
    state.radioStation = (state.radioStation + 1) % RADIO_STATIONS.length
  } else if (cmd === 'select' && index !== null) {
    state.radioOn = true
    state.radioStation = index
  }
  syncRadio()
  update()
  renderRadioDeck()
}

function renderRadioDeck() {
  const deck = find('#radioDeck')
  if (!deck) return
  const visible = Boolean(run && (radioPanelOpen || inCockpitView))
  deck.hidden = !visible
  const radioBtn = find('[data-action=radio]')
  if (radioBtn) radioBtn.classList.toggle('radio-active', Boolean(state.radioOn))
  if (!visible) return

  const st = RADIO_STATIONS[state.radioStation] || RADIO_STATIONS[0]
  const on = Boolean(state.radioOn)
  const volPct = Math.round((state.radioVolume ?? 0.55) * 100)

  deck.innerHTML = `
    <div class="radio-head" style="--st-color:${on ? st.color : '#68798d'}">
      <div class="radio-band"><span class="radio-fm">FM</span><strong>${on ? st.freq : 'OFF'}</strong></div>
      <span class="radio-genre">${on ? st.genre : 'Standby'}</span>
      <button type="button" class="radio-pwr${on ? ' on' : ''}" data-action="radioToggle" title="Power (N)"><i data-lucide="power"></i></button>
    </div>
    <div class="radio-now">
      <div>
        <div class="radio-station">${on ? st.name : 'Cab Stereo Off'}</div>
        <small class="radio-track">${on ? '♪ ' + st.track : 'Press Power or N to tune'}</small>
      </div>
      <div class="radio-eq" aria-hidden="true">${'<i></i>'.repeat(8)}</div>
    </div>
    <div class="radio-tune">
      <button type="button" data-action="radioPrev" title="Previous station ([)"><i data-lucide="chevron-left"></i></button>
      <input id="radioVol" type="range" min="0" max="100" value="${volPct}" aria-label="Radio volume">
      <span class="radio-vol-num">${volPct}%</span>
      <button type="button" data-action="radioNext" title="Next station (])"><i data-lucide="chevron-right"></i></button>
    </div>
    <div class="radio-presets">
      ${RADIO_STATIONS.map(
        (item, idx) =>
          `<button type="button" data-action="rpreset_${idx}" class="${on && state.radioStation === idx ? 'active' : ''}" style="--st-color:${item.color}"><b>${item.freq.split(' ')[0]}</b><span>${item.genre}</span></button>`
      ).join('')}
    </div>
  `
  icons()
  const slider = find('#radioVol')
  if (slider) {
    slider.oninput = () => {
      state.radioVolume = Number(slider.value) / 100
      syncRadio()
      const num = deck.querySelector('.radio-vol-num')
      if (num) num.textContent = `${slider.value}%`
      if (canSave) {
        try {
          localStorage.setItem('haul', JSON.stringify(state))
        } catch {
          canSave = false
        }
      }
    }
  }
}

function connect(details) {
  return new Promise((resolve, reject) => {
    const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:'
    const socket = new WebSocket(`${protocol}//${location.host}/convoy`)
    const convoy = { socket, players: [], ...details }
    const timeout = setTimeout(() => {
      reject(new Error('Connection timed out'))
      socket.close()
    }, 8000)
    socket.onopen = () => socket.send(JSON.stringify(details))
    socket.onmessage = event => {
      const packet = JSON.parse(event.data)
      if (packet.driver) {
        clearTimeout(timeout)
        convoy.driver = packet.driver
        resolve(convoy)
      }
      if (packet.players) convoy.players = packet.players
    }
    socket.onclose = event => {
      clearTimeout(timeout)
      reject(new Error(event.reason || 'Convoy server unavailable'))
    }
  })
}

async function start(index, free, details, quick = false) {
  route = index
  update()
  show('loading', 'Starting engine…', 'Preparing 3D fleet & ' + routes[index][1])
  modal.querySelector('button').hidden = true
  let convoy
  if (details) {
    try {
      convoy = await connect(details)
    } catch (error) {
      actions.convoy()
      find('#notice').textContent = error.message
      return
    }
  }
  try {
    await preloadModels()
    const { drive } = await import('./road.js')
    run = drive(index, free, state, keys, find, convoy, quick, {
      radio,
      onRadioAction: act => handleRadioAction(act),
      isMirrorsOpen: () => virtualMirrorsOpen,
      onEvent: ev => {
        if (ev.text) showAdvisorAlert(ev.type, ev.text)
        if (!state.sound) return
        if (ev.type === 'toll') truckAudio.tollChime()
        else if (ev.type === 'radar') truckAudio.cameraShutter()
        else if (ev.type === 'crash') truckAudio.crashImpact(ev.heavy)
      }
    })
    setAdvisorTab('gps')
    find('#home').hidden = true
    find('#game').hidden = false
    page = 'pause'
    close()
    syncRadio(true)
    renderRadioDeck()
  } catch (error) {
    convoy?.socket.close()
    console.error(error)
    find('#game>canvas')?.remove()
    show('error', 'Unable to start', 'The game could not load. Refresh to get the latest files.' + button('reload', 'Reload game', 'gold'))
    return
  }
  progress = 0
  freeDrive = free
  find('#miniMap').hidden = false
  try {
    mini = navigation(find('#miniMap'), index, true)
    mini.update(0)
  } catch (error) {
    console.warn('Map unavailable', error)
    find('#miniMap').hidden = true
  }
}

const UPGRADE_SPECS = [
  ['engine', 'Engine', 1500, '+15% torque & +4 mph top speed'],
  ['tires', 'Tires', 1200, '+14% cornering grip, +10% braking & alloy rims'],
  ['brakes', 'Brakes', 1500, '+20% air-brake stopping power']
]

function refreshGaragePanels() {
  const statsEl = find('#garageStats')
  const controlsEl = find('#garageControls')
  if (!statsEl || !controlsEl) return

  const spec = resolveTruckSpec(state, 18, false)
  const topMph = Math.round(spec.maxSpeedMs * 2.237)
  const aeroRating = Math.round(Math.max(18, 100 - (spec.dragArea - 5.2) * 18))
  const gripPct = Math.round((spec.dryMu / 1.32) * 100)
  const rollPct = Math.round((spec.rollStiffness / 52) * 100)

  const statBar = (label, valueText, pct) =>
    `<div class="stat-row"><span>${label}</span><b>${valueText}</b><div class="stat-track"><i style="width:${Math.min(100, pct)}%"></i></div></div>`

  statsEl.innerHTML =
    statBar('Top Speed & Power', `${topMph} mph · ${Math.round(spec.enginePowerKw)} kW`, Math.round((topMph / 82) * 100)) +
    statBar('Aero Drag (CdA)', `${spec.dragArea.toFixed(2)} m²`, aeroRating) +
    statBar('Tire Friction (Dry/Wet)', `${spec.dryMu.toFixed(2)}μ / ${spec.wetMu.toFixed(2)}μ`, gripPct) +
    statBar('Suspension Roll Stiff', `${spec.rollStiffness.toFixed(0)} kN · ${spec.chassis.axles}`, rollPct)

  const activeChassis = state.truckModel || 'tractor'
  const activeSusp = state.suspensionType || 'standard'
  const activeComp = state.tireCompound || 'allseason'
  const activePaint = state.paintColor || '#b52e20'
  const activeDecal = state.decalPattern || 'none'
  const activeAccent = state.decalColor || '#ffaf26'

  controlsEl.innerHTML =
    `<div class="garage-cash"><span>Available Funds</span><strong>${money(state.cash)}</strong></div>` +
    `<div class="custom-group"><label>Truck Configuration (${spec.chassis.axles} · ${spec.chassis.tareTons}t tare)</label><div class="pattern-grid">${TRUCK_CONFIGS.map(
      c => `<button type="button" data-action="chassis_${c.id}" class="${activeChassis === c.id ? 'active-chip' : ''}" title="${c.desc}">${c.label}</button>`
    ).join('')}</div><small class="cfg-note">${spec.chassis.desc}</small></div>` +
    `<div class="custom-group"><label>Suspension Setup</label><div class="pattern-grid">${SUSPENSION_SETUPS.map(
      s => `<button type="button" data-action="susp_${s.id}" class="${activeSusp === s.id ? 'active-chip' : ''}" title="${s.desc}">${s.label}</button>`
    ).join('')}</div><small class="cfg-note">${spec.suspension.desc}</small></div>` +
    `<div class="custom-group"><label>Tire Compound</label><div class="pattern-grid">${TIRE_COMPOUNDS.map(
      t => `<button type="button" data-action="tcomp_${t.id}" class="${activeComp === t.id ? 'active-chip' : ''}" title="${t.desc}">${t.label}</button>`
    ).join('')}</div><small class="cfg-note">${spec.compound.desc}</small></div>` +
    `<div class="custom-group"><label>Cab Paint</label><div class="swatch-grid">${PAINT_SWATCHES.map(
      s => `<button type="button" class="swatch${activePaint === s.hex ? ' active' : ''}" data-action="paint_${s.hex}" title="${s.name}" style="background:${s.hex}"></button>`
    ).join('')}</div></div>` +
    `<div class="custom-group"><label>Decal Pattern</label><div class="pattern-grid">${DECAL_PATTERNS.map(
      p => `<button type="button" data-action="decal_${p.id}" class="${activeDecal === p.id ? 'active-chip' : ''}">${p.name}</button>`
    ).join('')}</div></div>` +
    (activeDecal !== 'none'
      ? `<div class="custom-group"><label>Decal Accent</label><div class="swatch-grid">${DECAL_ACCENTS.map(
          a => `<button type="button" class="swatch${activeAccent === a.hex ? ' active' : ''}" data-action="accent_${a.hex}" title="${a.name}" style="background:${a.hex}"></button>`
        ).join('')}</div></div>`
      : '') +
    `<div class="custom-group"><label>Performance Upgrades</label>${UPGRADE_SPECS.map(([key, title, baseCost, desc]) => {
      const lvl = state[key] || 0
      const cost = baseCost * (lvl + 1)
      const btn =
        lvl >= 3
          ? '<span class="upgrade-max">MAX</span>'
          : state.cash < cost
            ? `<button type="button" disabled>Need ${money(cost)}</button>`
            : `<button type="button" data-action="upg_${key}">Upgrade ${money(cost)}</button>`
      return `<div class="upgrade-card"><div><strong>${title} • ${lvl}/3</strong><small>${desc}</small></div>${btn}</div>`
    }).join('')}</div>` +
    button('drive', 'Select delivery & drive', 'gold')
}

document.addEventListener('click', event => {
  const action = event.target.closest('[data-action]')?.dataset.action
  if (!action || page === 'loading') return
  if (action === 'reload') return location.reload()
  if (action.startsWith('job') || action === 'free') start(action === 'free' ? route : Number(action[3]), action === 'free')
  else if (action.startsWith('chassis_')) {
    state.truckModel = action.slice(8)
    update()
    garagePreview?.setTruck(state)
    refreshGaragePanels()
  } else if (action.startsWith('susp_')) {
    state.suspensionType = action.slice(5)
    update()
    garagePreview?.setTruck(state)
    refreshGaragePanels()
  } else if (action.startsWith('tcomp_')) {
    state.tireCompound = action.slice(6)
    update()
    garagePreview?.setTruck(state)
    refreshGaragePanels()
  } else if (action.startsWith('paint_')) {
    state.paintColor = action.slice(6)
    update()
    garagePreview?.setTruck(state)
    refreshGaragePanels()
  } else if (action.startsWith('decal_')) {
    state.decalPattern = action.slice(6)
    update()
    garagePreview?.setTruck(state)
    refreshGaragePanels()
  } else if (action.startsWith('accent_')) {
    state.decalColor = action.slice(7)
    update()
    garagePreview?.setTruck(state)
    refreshGaragePanels()
  } else if (action.startsWith('upg_')) {
    const key = action.slice(4)
    const spec = UPGRADE_SPECS.find(item => item[0] === key)
    if (spec) {
      const lvl = state[key] || 0
      const cost = spec[2] * (lvl + 1)
      if (state.cash >= cost && lvl < 3) {
        state.cash -= cost
        state[key] = lvl + 1
        update()
        garagePreview?.setTruck(state)
        refreshGaragePanels()
      }
    }
  } else if (action.startsWith('rpreset_')) {
    handleRadioAction('select', Number(action.slice(8)))
  } else if (action.startsWith('raTab_')) {
    setAdvisorTab(action.slice(6))
  } else actions[action]()
  try {
    if (action !== 'horn') sound()
  } catch {
    state.sound = false
  }
})

function setAdvisorTab(tab) {
  raTab = tab
  const mapEl = find('#miniMap')
  const infoEl = find('#raInfoPane')
  if (mapEl) mapEl.hidden = tab !== 'gps'
  if (infoEl) infoEl.hidden = tab === 'gps'
  for (const btn of document.querySelectorAll('.ra-tabs button')) {
    btn.classList.toggle('active', btn.dataset.action === `raTab_${tab}`)
  }
}

let lastRaInfo = ''
function updateRouteAdvisor(result) {
  const gearEl = find('#raGear')
  if (!gearEl) return
  gearEl.textContent = result.gearLabel
  find('#raSpeed').textContent = String(result.speed)
  find('#raUnit').textContent = result.unit
  const limitEl = find('#raLimit')
  limitEl.textContent = String(result.speedLimit)
  limitEl.classList.toggle('over', Boolean(result.overSpeed))

  find('#raLight').classList.toggle('blue', Boolean(result.lightsOn))
  find('#raBeacon').classList.toggle('on', Boolean(result.beaconsOn))
  const retEl = find('#raRet')
  retEl.textContent = result.retarder ? `RET${result.retarder}` : 'RET'
  retEl.classList.toggle('red', result.retarder > 0)
  find('#raCruise').classList.toggle('on', Boolean(result.cruise))

  const fuelPct = Math.max(0, Math.min(100, result.fuel))
  find('#raFuelBar').style.width = `${fuelPct}%`
  find('#raFuelText').textContent = `${Math.round(fuelPct)}%`

  const etaEl = find('#raEta')
  if (freeDrive) {
    etaEl.textContent = result.cameraName
  } else {
    const mins = Math.floor(result.etaSec / 60)
    const secs = result.etaSec % 60
    etaEl.textContent = `ETA ${mins}m ${String(secs).padStart(2, '0')}s`
  }

  const infoEl = find('#raInfoPane')
  if (infoEl && !infoEl.hidden) {
    let html = ''
    if (raTab === 'job') {
      if (!freeDrive && !result.cargoCoupled) {
        html =
          `<div class="ra-row"><span>Job Status</span><b style="color:#00e5ff">CARGO PICKUP</b></div>` +
          `<div class="ra-row"><span>Terminal</span><b>${result.originCompany || result.origin}</b></div>` +
          `<div class="ra-row"><span>Assigned Bay</span><b style="color:#00e5ff">BAY ${result.assignedPickupBay || 1}</b></div>` +
          `<div class="ra-row"><span>Cargo</span><b>${result.cargoName} • ${result.tons} t</b></div>` +
          `<div class="ra-row"><span>Instruction</span><b>Hitch trailer in Bay ${result.assignedPickupBay || 1}</b></div>` +
          `<div class="ra-row"><span>Destination</span><b>${result.destCompany || result.destination}</b></div>` +
          `<div class="ra-row"><span>Freight Pay</span><b>${money(result.pay)}</b></div>`
      } else if (!freeDrive && result.nearDestDepot) {
        const sColor = result.sensorStatus === 'green' ? '#35ff8d' : result.sensorStatus === 'amber' ? '#ffb703' : '#ff3b30'
        html =
          `<div class="ra-row"><span>Job Status</span><b style="color:#35ff8d">TERMINAL DOCKING</b></div>` +
          `<div class="ra-row"><span>Terminal</span><b>${result.destCompany || result.destination}</b></div>` +
          `<div class="ra-row"><span>Assigned Bay</span><b style="color:#35ff8d">BAY ${result.assignedDropoffBay || 1}</b></div>` +
          `<div class="ra-row"><span>Dock Distance</span><b>${Math.max(0, result.distToDock || 0)} m</b></div>` +
          `<div class="ra-row"><span>Lateral Offset</span><b>${(result.lateralOffset || 0).toFixed(1)} m</b></div>` +
          `<div class="ra-row"><span>Alignment</span><b>${result.angleErrDeg || 0}° (${result.isStraight ? 'ALIGNED' : 'ADJUST'})</b></div>` +
          `<div class="ra-row"><span>Dock Sensor</span><b style="color:${sColor}">● ${(result.sensorStatus || 'red').toUpperCase()}</b></div>`
      } else {
        html =
          `<div class="ra-row"><span>Job Status</span><b style="color:#35ff8d">EN ROUTE</b></div>` +
          `<div class="ra-row"><span>Route</span><b>${result.originCompany || result.origin} → ${result.destCompany || result.destination}</b></div>` +
          `<div class="ra-row"><span>Assigned Dock</span><b>BAY ${result.assignedDropoffBay || 1}</b></div>` +
          `<div class="ra-row"><span>Cargo</span><b>${result.cargoName} • ${result.tons} t</b></div>` +
          `<div class="ra-row"><span>Remaining</span><b>${result.remainingLabel}</b></div>` +
          `<div class="ra-row"><span>Payout</span><b>${freeDrive ? 'Free Drive' : money(result.pay)}</b></div>`
      }
    } else if (raTab === 'truck') {
      const p = result.physics || {}
      html =
        `<div class="ra-row"><span>Setup</span><b>${p.axles || '4x2'} · ${p.suspensionLabel || 'Fleet'} · ${p.compoundLabel || 'All-Season'}</b></div>` +
        `<div class="ra-row"><span>Axle Load F/R</span><b>${p.frontLoadPct ?? 45}% / ${p.rearLoadPct ?? 55}%</b></div>` +
        `<div class="ra-row"><span>Tire Friction</span><b>${p.gripUsedPct ?? 0}% used (${(p.surfaceMu ?? 0.95).toFixed(2)}μ)</b></div>` +
        `<div class="ra-row"><span>Aero Drag</span><b>${p.aeroKw ?? 0} kW${p.drafting ? ' • Drafting' : ''}</b></div>`
    }
    if (html !== lastRaInfo) {
      lastRaInfo = html
      infoEl.innerHTML = html
    }
  } else {
    lastRaInfo = ''
  }
}

modal.oncancel = event => {
  event.preventDefault()
  if (page !== 'loading') close()
}

const keyName = event => ({ ArrowUp: 'w', ArrowDown: 's', ArrowLeft: 'a', ArrowRight: 'd' }[event.key] || event.key.toLowerCase())

window.onkeydown = event => {
  if (!run || event.repeat) return
  const key = keyName(event)
  if (page) {
    if ((key === 'p' && page === 'pause') || (key === 'm' && page === 'planner')) close()
    return
  }
  event.preventDefault()
  if (key === 'p' || key === 'escape') actions.pause()
  else if (key === 'c') actions.camera()
  else if (key === 'f2') actions.mirrors()
  else if (key === 'f5') setAdvisorTab('gps')
  else if (key === 'f6') setAdvisorTab('job')
  else if (key === 'f7') setAdvisorTab('truck')
  else if (key === 'm') actions.map()
  else if (key === 'r') run.cruise()
  else if (key === 'l') run.toggleLights()
  else if (key === 'o') actions.beacons()
  else if (key === 'x') run.cycleRetarder()
  else if (key === 'v') run.toggleWipers()
  else if (key === 'q') run.toggleLeftSignal()
  else if (key === 'e') run.toggleRightSignal()
  else if (key === 't') actions.time()
  else if (key === 'b') actions.weather()
  else if (key === 'h') horn()
  else if (key === 'n') handleRadioAction('toggle')
  else if (key === '[' || key === ',') handleRadioAction('prev')
  else if (key === ']' || key === '.') handleRadioAction('next')
  else keys.add(key)
}

window.onkeyup = event => keys.delete(keyName(event))
window.onblur = () => {
  if (run && !page) actions.pause()
}
window.onresize = () => run?.resize()

for (const control of document.querySelectorAll('[data-key]')) {
  control.onpointerdown = event => {
    event.preventDefault()
    control.setPointerCapture(event.pointerId)
    keys.add(control.dataset.key)
    control.classList.add('pressed')
  }
  control.oncontextmenu = event => event.preventDefault()
  control.onpointercancel = control.onpointerup = control.onlostpointercapture = () => {
    keys.delete(control.dataset.key)
    control.classList.remove('pressed')
  }
}

let previous = performance.now()
function frame(now) {
  requestAnimationFrame(frame)
  const elapsed = Math.min(0.1, (now - previous) / 1000)
  previous = now
  syncRadio()
  if (!run || page) {
    truckAudio.update({ isEnabled: state.sound, isDriving: false, telemetry: null })
    return
  }
  const result = run.step(elapsed)
  const nowInCab = result.mode === 1
  if (nowInCab !== inCockpitView) {
    inCockpitView = nowInCab
    renderRadioDeck()
  }
  const deck = find('#radioDeck')
  if (deck && !deck.hidden) {
    const bars = deck.querySelectorAll('.radio-eq i')
    const spec = radio.getSpectrum(0)
    for (let i = 0; i < bars.length; i++) {
      bars[i].style.height = state.radioOn ? `${Math.max(15, Math.round(spec[i] * 100))}%` : '12%'
    }
  }
  progress = result.progress
  mini?.update(progress)
  updateRouteAdvisor(result)
  truckAudio.update({ isEnabled: state.sound, isDriving: true, telemetry: result })
  if (result.done) {
    const basePay = Math.round(routes[route][5] * result.health / 100)
    const bonus = result.health >= 98 ? 250 : 0
    const dockingBonus = result.dockingBonus || 0
    const tolls = result.tollsTotal || 0
    const fines = result.finesTotal || 0
    const netPay = Math.max(150, basePay + bonus + dockingBonus - tolls - fines)
    const xp = Math.round((basePay + bonus + dockingBonus) / 8)
    state.cash += netPay
    state.xp += xp
    state.jobs++
    state.miles += routes[route][4] / 1609
    menu()
    show(
      'done',
      'Delivery complete',
      row('Logistics', `${result.originCompany || routes[route][11]} → ${result.destCompany || routes[route][12]}`) +
        row('Assigned Loading Bay', `BAY ${result.assignedDropoffBay || 1}`) +
        row('Docking Precision', `${result.dockingPrecision || 100}% • ${result.dockingRank || 'Standard'}`) +
        row('Delivered Cargo', `${result.cargoName || routes[route][3]} (${result.tons || routes[route][10]} t)`) +
        row('Cargo condition', Math.round(result.health) + '%') +
        row('Base freight pay', money(basePay)) +
        (bonus ? row('Clean haul bonus', '+' + money(bonus)) : '') +
        (dockingBonus ? row('Master Docking Bonus', '+' + money(dockingBonus)) : '') +
        (tolls ? row('E-Pass tolls', '-' + money(tolls)) : '') +
        (fines ? row('Speeding fines', '-' + money(fines)) : '') +
        row('Net payout', money(netPay)) +
        row('Experience', '+' + xp + ' XP') +
        button('drive', 'Next delivery', 'gold') +
        button('close', 'Main menu')
    )
  }
}

update()
updateStandaloneUi()
requestAnimationFrame(frame)
