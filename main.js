import './style.css'
import {routes,lengthLabel} from './routes.mjs'
import {Users,Map as MapIcon} from 'lucide'
import {navigation,planner} from './navigation.js'
import {createIcons,Settings,Maximize,Play,ChevronsRight,ChevronRight,ChevronLeft,Warehouse,BriefcaseBusiness,Keyboard,MapPin,Volume2,VolumeX,Wallet,Camera,Pause,X} from 'lucide'

const find = selector => document.querySelector(selector)
const modal = find('dialog')
const state = {cash:5000,xp:0,jobs:0,miles:0,engine:0,brakes:0,sound:true,quality:true,assist:true,compatibility:false}
try{Object.assign(state,JSON.parse(localStorage.getItem('haul')||'{}'))}catch{console.warn('Starting without saved progress')}
let canSave=true
const money = amount => '$'+amount.toLocaleString('en-US')
const keys = new Set()
let route = 3, run, page, audio, gain, engine
let mini,removePlanner,progress,freeDrive
function icons(){createIcons({icons:{Map:MapIcon,Users,Settings,Maximize,Play,ChevronsRight,ChevronRight,ChevronLeft,Warehouse,BriefcaseBusiness,Keyboard,MapPin,Volume2,VolumeX,Wallet,Camera,Pause,X}})}
function update(){
  if(canSave){try{localStorage.setItem('haul',JSON.stringify(state))}catch{canSave=false}}
  const level=1+Math.floor(state.xp/500)
  find('#rank').textContent=['Rookie Driver','Road Runner','Freight Pro','Highway Ace','Haul Legend'][Math.min(level-1,4)]
  find('#level').textContent=`Level ${level}${canSave?'':' • Guest'}`
  find('#xp').value=state.xp%500
  find('#cash').innerHTML=`<i data-lucide="wallet"></i>${money(state.cash)}`
  find('[data-action=sound]').innerHTML=`<i data-lucide="volume-${state.sound?'2':'x'}"></i>`
  find('#landscape').style.backgroundImage=`url(/${routes[route][0]}.jpg)`
  find('#location span').textContent=routes[route][1]
  icons()
}
function sound(){
  if(!state.sound || !window.AudioContext)return
  if(!audio){
    audio=new AudioContext()
    gain=audio.createGain();gain.gain.value=0;gain.connect(audio.destination)
    engine=audio.createOscillator();engine.type='triangle';engine.connect(gain);engine.start()
  }
  audio.resume()
  const tone=audio.createOscillator(), volume=audio.createGain()
  tone.connect(volume);volume.connect(audio.destination);tone.frequency.value=460
  volume.gain.value=.05;volume.gain.exponentialRampToValueAtTime(.0001,audio.currentTime+.09)
  tone.start();tone.stop(audio.currentTime+.1)
}
const button=(action,label,style='')=>`<button data-action="${action}" class="${style}">${label}</button>`
const row=(label,value)=>`<div class="row">${label}<b>${value}</b></div>`
function show(name,title,content){
  removePlanner?.();removePlanner=null
  modal.classList.toggle('wide',name==='planner')
  page=name
  modal.innerHTML=`<button data-action="close" title="Close"><i data-lucide="x"></i></button><h2>${title}</h2>${content}`
  icons();modal.showModal()
}
function close(){
  if(run && page!=='pause'&&page!=='planner')return actions.pause()
  removePlanner?.();removePlanner=null
  modal.close();page='';keys.clear()
  if(run)find('#game').focus({preventScroll:true})
}
function menu(){
  mini?.remove();mini=null;progress=undefined
  run?.dispose();run=null;close();find('#game').hidden=true;find('#home').hidden=false;update()
}
const actions={
  close,menu,
  play(){start(route,false,null,true)},
  map(){keys.clear();removePlanner=planner(route,progress,show,freeDrive)},
  prev(){route=(route+routes.length-1)%routes.length;update()},next(){route=(route+1)%routes.length;update()},
  full(){if(document.fullscreenElement)document.exitFullscreen();else document.documentElement.requestFullscreen?.().catch(()=>show('full','Fullscreen','Open the game in a separate browser tab to use fullscreen.'))},
  sound(){state.sound=!state.sound;update();if(page==='settings')actions.settings()},
  quality(){state.quality=!state.quality;run?.resize();update();actions.settings()},
  assist(){state.assist=!state.assist;update();actions.settings()},
  compatibility(){state.compatibility=!state.compatibility;update();actions.settings()},
  settings(){show('settings','Settings', [['sound','Game audio'],['quality','High resolution'],['assist','Steering assist'],['compatibility','Force compatibility mode']].map(([key,label])=>row(label,button(key,state[key]?'On':'Off'))).join('')+'<p>Steering assist follows highway bends. Compatibility mode uses lighter graphics on your next drive.</p>'+button('close','Done','gold'))},
  controls(){show('controls','Controls',row('Accelerate','W / ↑')+row('Brake • hold to reverse','S / ↓')+row('Steer','A D / ← →')+row('Parking brake','Space')+row('Cruise above 30 km/h','R')+row('Chase / cab / side / rear','C')+row('Pause','Esc / P')+'<p>Keep left in East Africa and right in the US. Slow before bends. Stop in the green delivery bay. Turn off steering assist in Settings to steer through every bend.</p>')},
  career(){show('career','Career',`<h3>${find('#rank').textContent} • ${find('#level').textContent}</h3>`+row('Experience',state.xp+' XP')+row('Next level',500-state.xp%500+' XP to go')+row('Jobs completed',state.jobs)+row('Delivered distance',state.miles.toFixed(1)+' mi')+row('Balance',money(state.cash))+button('drive','Find a job','gold'))},
  garage(){show('garage','Garage',`<h3>Summit 600 • ${money(state.cash)}</h3>`+['engine','brakes'].map((part,index)=>{
    const price=1500*(state[part]+1)
    return row(`${index?'Brakes':'Engine'} • ${state[part]}/3`,state[part]===3?'Max':state.cash<price?'Need '+money(price):button(part,'Upgrade '+money(price)))
  }).join('')+'<p>Each engine upgrade adds 15% acceleration and 4 mph top speed. Brake upgrades increase stopping power by 20% per stage.</p>'+button('drive','Drive','gold'))},
  drive(){show('drive','Select delivery','<p>Scaled routes • Keep left in East Africa, right in the US.</p>'+button('free','Free drive • '+routes[route][1].split(',')[0])+routes.map((_,offset)=>{
    const index=(route+offset)%routes.length,[image,,name,load,distance,pay,road,,,,tons]=routes[index]
    return button('job'+index,`<img src="/${image}.jpg" alt=""><span>${name}<small>${road} • ${lengthLabel(index,distance)}<br>${load} • ${tons} t</small></span><b>${money(pay)}</b>`,'route')
  }).join(''))},
  convoy(){
    show('convoy','Online convoy',`<p>Drive with up to eight people on this server. Share the same route and code with friends, or use PUBLIC. Other drivers are non-colliding. No AI vehicles in convoy.</p>
      <label>Driver name<input id="driverName" maxlength="18" autocomplete="off"></label>
      <label>Route<select id="track">${routes.map((entry,index)=>`<option value="${index}">${entry[2]} • ${entry[6]}</option>`).join('')}</select></label>
      <label>Room code<input id="code" maxlength="10" value="PUBLIC"></label><small id="notice"></small>${button('join','Create / join convoy','gold')}`)
    find('#driverName').value=state.driver||'Driver '+Math.floor(1000+Math.random()*9000)
    find('#track').value=route
  },
  join(){
    const name=find('#driverName').value.trim(),roomCode=find('#code').value.trim().toUpperCase(),index=Number(find('#track').value)
    if(!name||!/^[A-Z0-9]{3,10}$/.test(roomCode)){find('#notice').textContent='Enter a name and 3–10 letters or digits for the code.';return}
    state.driver=name;start(index,false,{name,roomCode,route:index})
  },
  pause(){keys.clear();show('pause','Paused',button('close','Resume','gold')+button('controls','Controls')+button('settings','Settings')+button('menu','End drive'))},
  camera(){run.camera()}
}
function connect(details){
  return new Promise((resolve,reject)=>{
    const socket=new WebSocket('/convoy')
    const convoy={socket,players:[],...details}
    const timeout=setTimeout(()=>{reject(new Error('Connection timed out'));socket.close()},8000)
    socket.onopen=()=>socket.send(JSON.stringify(details))
    socket.onmessage=event=>{
      const packet=JSON.parse(event.data)
      if(packet.driver){clearTimeout(timeout);convoy.driver=packet.driver;resolve(convoy)}
      if(packet.players)convoy.players=packet.players
    }
    socket.onclose=event=>{clearTimeout(timeout);reject(new Error(event.reason||'Convoy server unavailable'))}
  })
}
async function start(index,free,details,quick=false){
  route=index;update();show('loading','Starting engine…','Preparing '+routes[index][1]);modal.querySelector('button').hidden=true
  let convoy
  if(details){
    try{convoy=await connect(details)}catch(error){actions.convoy();find('#notice').textContent=error.message;return}
  }
  try{
    const {drive}=await import('./road.js')
    run=drive(index,free,state,keys,find,convoy,quick)
    find('#home').hidden=true;find('#game').hidden=false;page='pause';close()
  }catch(error){
    convoy?.socket.close();console.error(error);find('#game>canvas')?.remove()
    show('error','Unable to start','The game could not load. Refresh to get the latest files.'+button('reload','Reload game','gold'));return
  }
  progress=0;freeDrive=free;find('#miniMap').hidden=false
  try{mini=navigation(find('#miniMap'),index,true);mini.update(0)}catch(error){console.warn('Map unavailable',error);find('#miniMap').hidden=true}
}
document.addEventListener('click',event=>{
  const action=event.target.closest('[data-action]')?.dataset.action
  if(!action||page==='loading')return
  if(action==='reload')return location.reload()
  if(action.startsWith('job')||action==='free')start(action==='free'?route:Number(action[3]),action==='free')
  else if(['engine','brakes'].includes(action)){
    const cost=1500*(state[action]+1)
    if(state.cash>=cost&&state[action]<3){state.cash-=cost;state[action]++;update();actions.garage()}
  }else actions[action]()
  try{sound()}catch{state.sound=false}
})
modal.oncancel=event=>{event.preventDefault();if(page!=='loading')close()}
const keyName=event=>({ArrowUp:'w',ArrowDown:'s',ArrowLeft:'a',ArrowRight:'d'}[event.key]||event.key.toLowerCase())
window.onkeydown=event=>{
  if(!run||event.repeat)return
  const key=keyName(event)
  if(page){if(key==='p'&&page==='pause'||key==='m'&&page==='planner')close();return}
  event.preventDefault()
  if(key==='p'||key==='escape')actions.pause()
  else if(key==='c')actions.camera()
  else if(key==='m')actions.map()
  else if(key==='r')run.cruise()
  else keys.add(key)
}
window.onkeyup=event=>keys.delete(keyName(event))
window.onblur=()=>{if(run&&!page)actions.pause()}
window.onresize=()=>run?.resize()
for(const control of document.querySelectorAll('[data-key]')){
  control.onpointerdown=event=>{event.preventDefault();control.setPointerCapture(event.pointerId);keys.add(control.dataset.key);control.classList.add('pressed')}
  control.oncontextmenu=event=>event.preventDefault()
  control.onpointercancel=control.onpointerup=control.onlostpointercapture=()=>{keys.delete(control.dataset.key);control.classList.remove('pressed')}
}
let previous=performance.now()
function frame(now){
  requestAnimationFrame(frame)
  const elapsed=Math.min(.1,(now-previous)/1000);previous=now
  if(gain)gain.gain.value=run&&!page&&state.sound?.1:0
  if(!run||page)return
  const result=run.step(elapsed)
  progress=result.progress;mini?.update(progress)
  if(engine)engine.frequency.setTargetAtTime(result.rpm/18,audio.currentTime,.06)
  if(result.done){
    const pay=Math.round(routes[route][5]*result.health/100),xp=Math.round(pay/8)
    state.cash+=pay;state.xp+=xp;state.jobs++;state.miles+=routes[route][4]/1609
    menu();show('done','Delivery complete',row('Cargo condition',result.health+'%')+row('Payment',money(pay))+row('Experience','+'+xp+' XP')+button('drive','Next delivery','gold')+button('close','Main menu'))
  }
}
update();requestAnimationFrame(frame)
