import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { setOptions, importLibrary } from '@googlemaps/js-api-loader'
import geography from './geography.json'
import { routes, lengthLabel } from './routes.mjs'

let satellite = true
let showTraffic = false
let loaderConfigured = false
let libsPromise = null

const MAPS_API_KEY = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || ''
const osm = '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>'

function trace(index) {
  const { points, meters } = geography[index]
  const distances = [0]
  for (let step = 1; step < points.length; step++) {
    distances.push(distances[step - 1] + L.latLng(points[step - 1]).distanceTo(points[step]))
  }
  function locate(fraction) {
    const target = Math.max(0, Math.min(1, fraction)) * distances.at(-1)
    let low = 0
    let high = points.length - 1
    while (high - low > 1) {
      const middle = (low + high) >> 1
      if (distances[middle] < target) low = middle
      else high = middle
    }
    const blend = (target - distances[low]) / (distances[high] - distances[low] || 1)
    return points[low].map((value, axis) => value + (points[high][axis] - value) * blend)
  }
  return { points, meters, locate }
}

async function loadGoogleMapsLibraries() {
  if (!MAPS_API_KEY || !navigator.onLine || window.__gmpQuotaExceeded) {
    throw new Error('Google Maps unavailable')
  }
  if (!loaderConfigured) {
    setOptions({ key: MAPS_API_KEY, v: 'weekly' })
    loaderConfigured = true
  }
  if (!libsPromise) {
    libsPromise = Promise.all([importLibrary('maps'), importLibrary('marker')]).catch(err => {
      const msg = String(err?.message || err || '')
      if (/quota|billing|key|denied|limit/i.test(msg)) {
        window.__gmpQuotaExceeded = true
        window.dispatchEvent(new CustomEvent('gmp-quota-exceeded', { detail: { message: msg } }))
      }
      throw err
    })
  }
  const [mapsLib, markerLib] = await libsPromise
  return { mapsLib, markerLib }
}

function createLeafletNavigation(container, routeData, index, mini) {
  const { points, meters, locate } = routeData
  container.textContent = ''
  const host = document.createElement('div')
  host.style.width = '100%'
  host.style.height = '100%'
  container.appendChild(host)

  const map = L.map(host, {
    preferCanvas: true,
    zoomControl: !mini,
    dragging: !mini,
    scrollWheelZoom: !mini,
    touchZoom: !mini,
    doubleClickZoom: !mini,
    keyboard: false,
    boxZoom: false,
    zoomAnimation: false,
    zoomSnap: 0.25
  })
  map.attributionControl.setPrefix(false)
  const options = { maxZoom: 18, keepBuffer: 1, updateWhenIdle: true }
  const streets = L.tileLayer('https://basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}.png', {
    ...options,
    attribution: `${osm} © <a href="https://carto.com/attributions" target="_blank" rel="noopener">CARTO</a>`
  })
  const imagery = L.tileLayer(
    'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    {
      ...options,
      attribution: `<a href="https://www.arcgis.com/home/item.html?id=10df2279f9684e4a9f6a7f08febac2a9" target="_blank" rel="noopener">Esri, Maxar, Earthstar Geographics</a> · ${osm}`
    }
  )
  let active
  let errors = 0
  function changeLayer() {
    const target = satellite ? imagery : streets
    if (active === target) return
    active?.remove()
    active = target
    errors = 0
    host.classList.remove('offline')
    target.addTo(map)
  }
  for (const layer of [streets, imagery]) {
    layer.on('tileerror', () => {
      if (layer !== active) return
      if (layer === imagery && ++errors >= 3) {
        satellite = false
        document.dispatchEvent(new Event('basemapchange'))
      } else host.classList.add('offline')
    })
    layer.on('tileload', () => {
      errors = 0
      host.classList.remove('offline')
    })
  }
  document.addEventListener('basemapchange', changeLayer)
  changeLayer()

  const line = L.polyline(points, { weight: mini ? 6 : 8, color: '#24334a', interactive: false }).addTo(map)
  L.polyline(points, { weight: mini ? 3 : 4.5, color: '#ffab00', interactive: false }).addTo(map)
  if (mini) map.setView(points[0], 12)
  else map.fitBounds(line.getBounds(), { padding: [68, 46] })

  const endpoints = routes[index][2].split(' → ')
  for (const end of [0, 1]) {
    const stop = L.circleMarker(end ? points.at(-1) : points[0], {
      radius: 7,
      weight: 3,
      color: '#fff',
      fillColor: end ? '#06835a' : '#182136',
      fillOpacity: 1
    }).addTo(map)
    if (!mini) stop.bindTooltip(endpoints[end], { permanent: true, direction: end ? 'top' : 'bottom', offset: [0, end ? -10 : 10] })
  }

  let marker
  let previous = -1
  let lastAngle = 0
  function update(fraction) {
    if (Math.abs(previous - fraction) < 0.00025) return
    previous = fraction
    const point = locate(fraction)
    const next = locate(fraction + 0.001)
    const before = locate(fraction - 0.001)
    const angle = (Math.atan2((next[1] - before[1]) * Math.cos((point[0] * Math.PI) / 180), next[0] - before[0]) * 180) / Math.PI
    lastAngle = Number.isFinite(angle) ? angle : lastAngle
    if (!marker) {
      marker = L.marker(point, { interactive: false, icon: L.divIcon({ className: 'gps', iconSize: [26, 26], html: '<div></div>' }) }).addTo(map)
    }
    marker.setLatLng(point)
    marker.getElement().firstChild.style.transform = `rotate(${lastAngle}deg)`
    if (mini) map.panTo(point, { animate: false })
  }

  return {
    update,
    meters,
    remove() {
      document.removeEventListener('basemapchange', changeLayer)
      map.remove()
    }
  }
}

export function navigation(container, index, mini = false) {
  const routeData = trace(index)
  const { points, meters, locate } = routeData
  let disposed = false
  let fallback = null
  let latestFraction = 0

  let gMap = null
  let trafficLayer = null
  let truckMarker = null
  let truckArrow = null
  let previous = -1
  let lastAngle = 0

  const coords = points.map(([lat, lng]) => ({ lat, lng }))
  const endpoints = routes[index][2].split(' → ')

  function onLayerChange() {
    if (gMap) {
      gMap.setMapTypeId(satellite ? 'hybrid' : 'roadmap')
    }
    if (trafficLayer && !mini) {
      trafficLayer.setMap(showTraffic ? gMap : null)
    }
  }

  function switchToFallback() {
    if (disposed || fallback) return
    document.removeEventListener('basemapchange', onLayerChange)
    gMap = null
    trafficLayer = null
    truckMarker = null
    fallback = createLeafletNavigation(container, routeData, index, mini)
    fallback.update(latestFraction)
  }

  function onQuotaExceeded() {
    switchToFallback()
  }

  if (!MAPS_API_KEY || !navigator.onLine || window.__gmpQuotaExceeded) {
    fallback = createLeafletNavigation(container, routeData, index, mini)
    return fallback
  }

  document.addEventListener('basemapchange', onLayerChange)
  window.addEventListener('gmp-quota-exceeded', onQuotaExceeded, { once: true })

  loadGoogleMapsLibraries()
    .then(({ mapsLib, markerLib }) => {
      if (disposed || window.__gmpQuotaExceeded) {
        if (window.__gmpQuotaExceeded) switchToFallback()
        return
      }
      const { Map: GoogleMap, Polyline, LatLngBounds, TrafficLayer } = mapsLib
      const { AdvancedMarkerElement, PinElement } = markerLib

      container.textContent = ''
      const canvasEl = document.createElement('div')
      canvasEl.className = 'gmap-canvas'
      canvasEl.style.width = '100%'
      canvasEl.style.height = '100%'
      container.appendChild(canvasEl)

      const startPos = coords[0]
      gMap = new GoogleMap(canvasEl, {
        center: startPos,
        zoom: mini ? 13 : 8,
        mapId: 'DEMO_MAP_ID',
        mapTypeId: satellite ? 'hybrid' : 'roadmap',
        disableDefaultUI: true,
        zoomControl: !mini,
        gestureHandling: mini ? 'none' : 'greedy',
        clickableIcons: false,
        keyboardShortcuts: false,
        internalUsageAttributionIds: ['gmp_mcp_codeassist_v1_aistudio']
      })

      new Polyline({
        map: gMap,
        path: coords,
        strokeColor: '#24334a',
        strokeOpacity: 0.92,
        strokeWeight: mini ? 7 : 9,
        geodesic: true,
        zIndex: 1
      })
      new Polyline({
        map: gMap,
        path: coords,
        strokeColor: '#ffab00',
        strokeOpacity: 1,
        strokeWeight: mini ? 3.5 : 5,
        geodesic: true,
        zIndex: 2
      })

      if (!mini) {
        const bounds = new LatLngBounds()
        for (const pt of coords) bounds.extend(pt)
        gMap.fitBounds(bounds, { top: 44, bottom: 44, left: 52, right: 52 })
      }

      // Origin & Destination markers using PinElement
      for (const end of [0, 1]) {
        const pos = end ? coords[coords.length - 1] : coords[0]
        const pin = new PinElement({
          background: end ? '#06835a' : '#182136',
          borderColor: '#ffffff',
          glyph: end ? 'B' : 'A',
          glyphColor: '#ffffff',
          scale: mini ? 0.72 : 0.95
        })
        new AdvancedMarkerElement({
          map: gMap,
          position: pos,
          content: pin.element,
          title: endpoints[end] || (end ? 'Destination' : 'Origin')
        })
      }

      // Live Traffic layer (optional toggle in route planner)
      trafficLayer = new TrafficLayer()
      if (!mini && showTraffic) trafficLayer.setMap(gMap)

      // Custom truck GPS arrow marker
      const gpsWrap = document.createElement('div')
      gpsWrap.className = 'gps'
      gpsWrap.style.width = '26px'
      gpsWrap.style.height = '26px'
      truckArrow = document.createElement('div')
      gpsWrap.appendChild(truckArrow)

      truckMarker = new AdvancedMarkerElement({
        map: gMap,
        position: startPos,
        content: gpsWrap,
        title: 'Your Truck',
        zIndex: 10
      })

      previous = -1
      update(latestFraction)
    })
    .catch(() => {
      switchToFallback()
    })

  function update(fraction) {
    latestFraction = fraction
    if (fallback) {
      fallback.update(fraction)
      return
    }
    if (!gMap || !truckMarker) return
    if (Math.abs(previous - fraction) < 0.00025) return
    previous = fraction
    const point = locate(fraction)
    const next = locate(fraction + 0.001)
    const before = locate(fraction - 0.001)
    const angle = (Math.atan2((next[1] - before[1]) * Math.cos((point[0] * Math.PI) / 180), next[0] - before[0]) * 180) / Math.PI
    lastAngle = Number.isFinite(angle) ? angle : lastAngle
    const latLng = { lat: point[0], lng: point[1] }
    truckMarker.position = latLng
    if (truckArrow) truckArrow.style.transform = `rotate(${lastAngle}deg)`
    if (mini) gMap.panTo(latLng)
  }

  return {
    update,
    meters,
    remove() {
      disposed = true
      document.removeEventListener('basemapchange', onLayerChange)
      window.removeEventListener('gmp-quota-exceeded', onQuotaExceeded)
      fallback?.remove()
      trafficLayer?.setMap(null)
      if (truckMarker) truckMarker.map = null
      container.textContent = ''
    }
  }
}

export function planner(index, progress, show, freeDrive) {
  const active = progress !== undefined
  show(
    'planner',
    'Route map',
    `<select id="roadChoice" aria-label="Route" ${active ? 'disabled' : ''}>${routes
      .map((route, key) => `<option value="${key}">${route[2]} • ${route[6]}</option>`)
      .join('')}</select>
    <div class="map-frame"><div id="plannerMap"></div><div id="layers"><button id="satellite">Satellite</button><button id="streets">Roads</button>${
      MAPS_API_KEY ? '<button id="traffic">Traffic</button>' : ''
    }</div></div><div id="routeStats"></div><small>Google Maps navigation view • Scaled simulation routes</small>
    <button class="gold" id="dispatch"></button>`
  )
  const choice = document.querySelector('#roadChoice')
  const dispatch = document.querySelector('#dispatch')
  const layers = document.querySelector('#layers')
  function highlight() {
    const satBtn = layers.querySelector('#satellite')
    const strBtn = layers.querySelector('#streets')
    const trfBtn = layers.querySelector('#traffic')
    if (satBtn) satBtn.setAttribute('aria-pressed', String(satellite))
    if (strBtn) strBtn.setAttribute('aria-pressed', String(!satellite))
    if (trfBtn) trfBtn.setAttribute('aria-pressed', String(showTraffic))
  }
  layers.onclick = event => {
    const btn = event.target.closest('button')
    if (!btn) return
    if (btn.id === 'traffic') {
      showTraffic = !showTraffic
    } else {
      satellite = btn.id === 'satellite'
    }
    document.dispatchEvent(new Event('basemapchange'))
  }
  document.addEventListener('basemapchange', highlight)
  highlight()
  choice.value = index
  let view
  function draw() {
    const key = Number(choice.value)
    const route = routes[key]
    view?.remove()
    view = navigation(document.querySelector('#plannerMap'), key)
    if (active) view.update(progress)
    const trip =
      active && freeDrive
        ? `${lengthLabel(key, 6400)} free drive loop`
        : `${lengthLabel(key, route[4])} in game   •   ${route[3]} · ${route[10]} t`
    document.querySelector('#routeStats').textContent = `${Math.round(view.meters / 1000)} km by road   •   ${trip}`
    dispatch.dataset.action = active ? 'close' : `job${key}`
    dispatch.textContent = active ? 'Resume driving' : `Drive • $${route[5].toLocaleString('en-US')}`
  }
  choice.onchange = draw
  draw()
  return () => {
    document.removeEventListener('basemapchange', highlight)
    view.remove()
  }
}
