import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import geography from './geography.json'
import {routes,lengthLabel} from './routes.mjs'

let satellite=true
const osm='© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>'

function trace(index){
  const {points,meters}=geography[index]
  const distances=[0]
  for(let step=1;step<points.length;step++){
    distances.push(distances[step-1]+L.latLng(points[step-1]).distanceTo(points[step]))
  }
  function locate(fraction){
    const target=Math.max(0,Math.min(1,fraction))*distances.at(-1)
    let low=0,high=points.length-1
    while(high-low>1){
      const middle=(low+high)>>1
      if(distances[middle]<target)low=middle
      else high=middle
    }
    const blend=(target-distances[low])/(distances[high]-distances[low]||1)
    return points[low].map((value,axis)=>value+(points[high][axis]-value)*blend)
  }
  return {points,meters,locate}
}

export function navigation(container,index,mini=false){
  const {points,meters,locate}=trace(index)
  const map=L.map(container,{preferCanvas:true,zoomControl:!mini,dragging:!mini,scrollWheelZoom:!mini,touchZoom:!mini,doubleClickZoom:!mini,keyboard:false,boxZoom:false,zoomAnimation:false,zoomSnap:.25})
  map.attributionControl.setPrefix(false)
  const options={maxZoom:18,keepBuffer:1,updateWhenIdle:true}
  const streets=L.tileLayer('https://basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}.png',{
    ...options,attribution:`${osm} © <a href="https://carto.com/attributions" target="_blank" rel="noopener">CARTO</a>`
  })
  const imagery=L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',{
    ...options,attribution:`<a href="https://www.arcgis.com/home/item.html?id=10df2279f9684e4a9f6a7f08febac2a9" target="_blank" rel="noopener">Esri, Maxar, Earthstar Geographics</a> · ${osm}`
  })
  let active,errors=0
  function changeLayer(){
    const target=satellite?imagery:streets
    if(active===target)return
    active?.remove();active=target;errors=0
    container.classList.remove('offline')
    target.addTo(map)
  }
  for(const layer of [streets,imagery]){
    layer.on('tileerror',()=>{
      if(layer!==active)return
      if(layer===imagery&&++errors>=3){
        satellite=false;document.dispatchEvent(new Event('basemapchange'))
      }else container.classList.add('offline')
    })
    layer.on('tileload',()=>{errors=0;container.classList.remove('offline')})
  }
  document.addEventListener('basemapchange',changeLayer);changeLayer()
  const line=L.polyline(points,{weight:mini?6:8,color:'#24334a',interactive:false}).addTo(map)
  L.polyline(points,{weight:mini?3:4.5,color:'#ffab00',interactive:false}).addTo(map)
  if(mini)map.setView(points[0],12)
  else map.fitBounds(line.getBounds(),{padding:[68,46]})
  const endpoints=routes[index][2].split(' → ')
  for(const end of [0,1]){
    const stop=L.circleMarker(end?points.at(-1):points[0],{radius:7,weight:3,color:'#fff',fillColor:end?'#06835a':'#182136',fillOpacity:1}).addTo(map)
    if(!mini)stop.bindTooltip(endpoints[end],{permanent:true,direction:end?'top':'bottom',offset:[0,end?-10:10]})
  }
  let marker,previous=-1
  function update(fraction){
    if(Math.abs(previous-fraction)<.00025)return
    previous=fraction
    const point=locate(fraction),next=locate(fraction+.001),before=locate(fraction-.001)
    const angle=Math.atan2((next[1]-before[1])*Math.cos(point[0]*Math.PI/180),next[0]-before[0])*180/Math.PI
    if(!marker)marker=L.marker(point,{interactive:false,icon:L.divIcon({className:'gps',iconSize:[26,26],html:'<div></div>'})}).addTo(map)
    marker.setLatLng(point);marker.getElement().firstChild.style.transform=`rotate(${angle}deg)`
    if(mini)map.panTo(point,{animate:false})
  }
  return {update,meters,remove(){document.removeEventListener('basemapchange',changeLayer);map.remove()}}
}

export function planner(index,progress,show,freeDrive){
  const active=progress!==undefined
  show('planner','Route map',`<select id="roadChoice" aria-label="Route" ${active?'disabled':''}>${routes.map((route,key)=>`<option value="${key}">${route[2]} • ${route[6]}</option>`).join('')}</select>
    <div class="map-frame"><div id="plannerMap"></div><div id="layers"><button id="satellite">Satellite</button><button id="streets">Roads</button></div></div><div id="routeStats"></div><small>OSRM road trace • Scaled simulation, not turn-by-turn navigation</small>
    <button class="gold" id="dispatch"></button>`)
  const choice=document.querySelector('#roadChoice'),dispatch=document.querySelector('#dispatch')
  const layers=document.querySelector('#layers')
  function highlight(){
    layers.children[0].setAttribute('aria-pressed',String(satellite))
    layers.children[1].setAttribute('aria-pressed',String(!satellite))
  }
  layers.onclick=event=>{
    if(!event.target.closest('button'))return
    satellite=event.target.id==='satellite';document.dispatchEvent(new Event('basemapchange'))
  }
  document.addEventListener('basemapchange',highlight);highlight()
  choice.value=index
  let view
  function draw(){
    const key=Number(choice.value),route=routes[key]
    view?.remove()
    view=navigation(document.querySelector('#plannerMap'),key)
    if(active)view.update(progress)
    const trip=active&&freeDrive?`${lengthLabel(key,6400)} free drive loop`:`${lengthLabel(key,route[4])} in game   •   ${route[3]} · ${route[10]} t`
    document.querySelector('#routeStats').textContent=`${Math.round(view.meters/1000)} km by road   •   ${trip}`
    dispatch.dataset.action=active?'close':`job${key}`
    dispatch.textContent=active?'Resume driving':`Drive • $${route[5].toLocaleString('en-US')}`
  }
  choice.onchange=draw;draw()
  return ()=>{document.removeEventListener('basemapchange',highlight);view.remove()}
}
