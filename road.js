import * as THREE from 'three'
import {routes,lengthLabel} from './routes.mjs'
import {sedan} from './sedan.js'
import {canvasRoad} from './canvas-road.js'

const {sin,cos,atan,abs,min,max,random,PI}=Math
const clamp=(value,low,high)=>max(low,min(value,high))
const black=0x181d25, chrome=0xcbd2d5,red=0xdd2811

function fleet(lightweight,leaves,doors){
  const shapes={tree:new THREE.PlaneGeometry(),box:new THREE.BoxGeometry(),wheel:new THREE.CylinderGeometry(.5,.5,1,20),pine:new THREE.ConeGeometry(.5,1,8),rock:new THREE.DodecahedronGeometry(.5)}
  const foliage=new THREE.MeshBasicMaterial({map:leaves,alphaTest:.45,side:THREE.DoubleSide})
  const paint=lightweight?new THREE.MeshLambertMaterial():new THREE.MeshStandardMaterial({roughness:.56,flatShading:true})
  const dummy=new THREE.Object3D()
  let parts={}
  function part(type,color,left,height,back,width,tall,length,pitch=0,yaw=0,roll=0){
    dummy.position.set(left,height,back);dummy.scale.set(width,tall,length);dummy.rotation.set(pitch,yaw,roll);dummy.updateMatrix()
    ;(parts[type]??=[]).push([dummy.matrix.clone(),new THREE.Color(color)])
  }
  const box=(...params)=>part('box',...params)
  function build(){
    const group=new THREE.Group()
    for(const [shape,items] of Object.entries(parts)){
      const mesh=new THREE.InstancedMesh(shapes[shape],shape==='tree'?foliage:paint,items.length)
      items.forEach(([matrix,color],index)=>{mesh.setMatrixAt(index,matrix);mesh.setColorAt(index,color)})
      mesh.castShadow=mesh.receiveShadow=true;group.add(mesh)
    }
    parts={};return group
  }
  function wheels(axles,radius,track){
    for(const side of [-1,1])for(const axle of axles){
      for(const [offset,size,color] of [[0,2,0x111216],[.182,1.24,chrome],[.205,.95,0x525e67],[.236,.57,chrome]]){
        part('wheel',color,side*(track+offset),radius,axle,radius*size,offset?.07:.37,radius*size,0,0,PI/2)
      }
    }
  }
  function truck(africa,paintColor=red){
    const red=paintColor
    box(black,0,.83,0,2,.48,7.7)
    if(africa){
      box(red,0,2.4,-2.54,2.52,3.13,2.77)
      box(0x162739,0,2.93,-2.95,2.54,1.01,2.06)
      box(black,0,1.64,-3.94,1.99,1.47,.09)
      box(red,0,.65,-3.88,2.5,.64,.29)
      box(red,0,3.98,-2.48,2.4,.23,2.64)
      box(chrome,0,1.5,-.25,1.85,.12,1.62)
      for(let bar=0;bar<6;bar++)box(chrome,0,1.03+bar*.19,-4,.1*bar+1.27,.044,.04)
      for(const side of [-1,1]){
        box(0xffffff,side*.98,.78,-4.04,.45,.18,.06)
        box(black,side*1.44,2.86,-3.64,.26,.78,.21)
        box(black,side*1.31,3.31,-3.64,.54,.07,.09)
        box(red,side*1.21,2.97,-3.98,.1,1.12,.06)
        box(chrome,side*1.08,.79,.07,.42,.79,2.04)
        box(red,side*1.1,1.22,2.92,.52,.14,2.75)
      }
      wheels([-2.73,2.34,3.56],.56,1.08)
      return build()
    }
    box(red,0,1.54,-2.65,1.68,1.32,2.8)
    box(red,0,1.84,-.12,2.45,1.7,2.75)
    box(0x233849,0,2.81,-.38,2.36,.96,2.19)
    box(red,0,3.36,-.3,2.53,.22,2.67)
    box(red,0,2.47,1.03,2.48,2.98,1.62)
    box(0xa91c0e,0,3.97,1.02,2.37,.14,1.55)
    box(chrome,0,1.4,-4.09,1.55,1.75,.12)
    for(let bar=-6;bar<=6;bar++)box(black,bar*.105,1.44,-4.16,.055,1.44,.03)
    box(chrome,0,.54,-4.13,2.64,.36,.18)
    for(let light=-2;light<=2;light++)box(0xffb318,light*.49,3.52,-1.46,.18,.1,.2)
    for(const side of [-1,1]){
      box(red,side*1.02,1.26,-2.65,.66,.48,2.83)
      box(0xfffbd8,side*1.04,1.17,-4.09,.42,.23,.1)
      box(chrome,side*1.23,1.98,-.15,.08,.13,3.6)
      box(chrome,side*1.4,2.62,-1.08,.42,.07,.11)
      box(black,side*1.59,2.7,-1.08,.2,.51,.16)
      part('wheel',chrome,side*1.14,.78,.04,.61,2,.61,PI/2)
      part('wheel',chrome,side*1.32,2.91,1.34,.19,3.35,.19)
      part('wheel',black,side*1.32,4.59,1.34,.15,.01,.15)
      box(red,side*1.07,1.23,2.95,.61,.13,2.65)
    }
    wheels([-2.86,2.34,3.56],.56,1.08)
    return build()
  }
  function trailer(route){
    box(black,0,1,6,1.7,.42,8.1);box(chrome,0,1.39,4.58,2.63,.24,10.6)
    box(black,0,.69,9.78,2.46,.92,.16)
    box(chrome,0,.4,9.9,2.54,.14,.16)
    for(let stripe=-5;stripe<=5;stripe++){
      box(stripe%2?red:0xffffff,stripe*.23,1.4,9.9,.23,.12,.04)
    }
    for(const side of [-1,1]){
      for(let marker=0;marker<10;marker++)box(0xff9814,side*1.32,1.39,marker,.04,.11,.21)
      for(let light=0;light<3;light++)box(0xff1912,side*(.63+light*.23),.91,9.89,.17,.18,.06)
      for(const post of [0,3,6,9])box(0x444e54,side*1.24,2.28,post,.12,1.75,.14)
    }
    if(route>=3){
      const color=[0xc2c8ce,0x175d79,0x9a4225][route%3]
      box(color,0,2.77,4.58,2.53,2.54,10.44)
      for(const side of [-1,1]){
        for(let rib=0;rib<38;rib++)box(color,side*1.28,2.77,rib*.275-.48,.067,2.44,.13)
        for(const lock of [.23,.96])box(chrome,side*lock,2.75,9.86,.066,2.38,.08)
        box(black,side*.62,2.04,9.92,.52,.075,.08)
        box(0xfad22f,side*.77,1.68,9.86,.8,.12,.06)
      }
      box(black,0,2.77,9.82,.03,2.54,.05)
    }else for(let layer=0;layer<3;layer++)for(let column=0;column<4;column++){
      const left=column*.57-.855,height=1.8+layer*.57
      if(route===2)box(0xe8be82,left,height,4.6,.55,.54,10.2)
      else{
        part('wheel',route?0x87949f:0x684122,left,height,4.6,.56,10.2,.56,PI/2)
        part('wheel',route?black:0xd29b5d,left,height,9.71,.46,.04,.46,PI/2)
      }
    }
    for(const strap of [0,3,6,9])box(0xfb6412,0,3.24,strap,2.55,.055,.135)
    wheels([7.28,8.53],.55,1.06)
    const rig=build()
    if(route>=3){
      const panel=new THREE.Mesh(new THREE.PlaneGeometry(2.54,2.52),new THREE.MeshLambertMaterial({map:doors}))
      panel.position.set(0,2.77,9.96);panel.receiveShadow=true;rig.add(panel)
    }
    return rig
  }
  function minibus(color){
      box(color,0,1.35,0,2.03,1.94,5.4);box(0x1a2933,0,1.85,0,2.05,.81,5.43)
      box(0xffc522,0,1.19,0,2.07,.18,5.45)
      for(const side of [-1,1]){
        for(let post=-2;post<=2;post++)box(color,side*1.03,1.87,post,.035,.9,.08)
        box(0xfff9db,side*.68,.79,-2.71,.4,.2,.06);box(red,side*.85,.9,2.71,.18,.42,.06)
      }
      wheels([-1.75,1.7],.4,.88);return build()
  }
  return {part,box,build,truck,trailer,minibus}
}

export function drive(route,free,state,keys,find,convoy,quick=false){
  const [,region,journey,,finish,,highway,sky,bends,relief,tons]=routes[route]
  const destination=journey.split(' → ')[1],africa=route>=3,sideOfRoad=africa?-1:1,loop=6400
  const uphill=distance=>relief*(sin(distance*PI/400)+.38*sin(distance*PI/200))
  const grade=distance=>(uphill(distance+2)-uphill(distance-2))/4
  const curve=distance=>48*sin(distance*PI/640)+bends*sin(distance*PI/160)
  const slope=distance=>(curve(distance+1)-curve(distance-1))*.5
  const cockpit=find('#cockpit'),roster=find('#roster'),wheel=find('#wheel')
  const dial=find('#cluster strong'),readout=find('#cluster span'),tachometer=find('#cluster b')
  roster.hidden=!convoy;roster.textContent='';cockpit.hidden=!quick
  const game=find('#game'),job=find('#job'),speedometer=find('#speed'),hint=find('#hint'),condition=find('#condition')
  let renderer,compatibility
  if(!state.compatibility){
    try{
      const canvas=document.createElement('canvas')
      const context=canvas.getContext('webgl2',{alpha:true,antialias:state.quality})
      const info=context?.getExtension('WEBGL_debug_renderer_info')
      const software=info&&/swiftshader|llvmpipe|software/i.test(context.getParameter(info.UNMASKED_RENDERER_WEBGL))
      if(context&&!software){
        renderer=new THREE.WebGLRenderer({canvas,context,alpha:true})
        renderer.shadowMap.enabled=state.quality;renderer.shadowMap.type=THREE.PCFShadowMap
        game.prepend(canvas)
      }else context?.getExtension('WEBGL_lose_context')?.loseContext()
    }catch(error){console.warn('Using compatibility graphics',error)}
  }
  const lightweight=!renderer||!state.quality
  game.style.background=`url(/${sky}.jpg) center top / max(130%, 165vh) 54% no-repeat,#95bcd4`
  const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(55,1,.09,700)
  scene.fog=new THREE.FogExp2(africa?sky==='rift'?0xd8e2de:0xffdfb2:[0xffe6bf,0xffdeb7,0xc4dfea][route],.0043)
  const sun=new THREE.DirectionalLight(0xffe2bb,2.45)
  sun.castShadow=true;sun.shadow.mapSize.set(1024,1024)
  Object.assign(sun.shadow.camera,{left:-38,right:38,top:38,bottom:-38,far:180});sun.shadow.normalBias=.04
  scene.add(sun,sun.target,new THREE.HemisphereLight(0xe3efff,0xdbb788,1.55))
  function resize(){
    if(compatibility)return compatibility.resize()
    if(!renderer)return
    renderer.shadowMap.enabled=state.quality
    renderer.setPixelRatio(lightweight?min(1,(state.quality?800:540)/innerWidth):state.quality?min(devicePixelRatio,1.5):.72)
    renderer.setSize(innerWidth,innerHeight);camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix()
  }
  resize()
  const textures=[]
  function image(path){
    const map=new THREE.TextureLoader().load('/'+path);map.colorSpace=THREE.SRGBColorSpace;textures.push(map);return map
  }
  const pavement=image('road.webp');pavement.wrapS=pavement.wrapT=THREE.RepeatWrapping
  const grass=image('grass.webp');grass.wrapS=grass.wrapT=THREE.RepeatWrapping;grass.repeat.set(.45,.45)
  if(renderer)pavement.anisotropy=min(8,renderer.capabilities.getMaxAnisotropy())
  if(!lightweight){
    const environment=image(sky+'.jpg');environment.mapping=THREE.EquirectangularReflectionMapping;scene.environment=environment;scene.environmentIntensity=.55
  }
  const {part:object,build,truck,trailer,minibus}=fleet(lightweight,africa?image('tree.webp'):null,africa?image('doors.webp'):null)
  function part(type,color,left,height,back,...shape){object(type,color,left,height+uphill(-back),back,...shape)}
  const box=(...params)=>part('box',...params)
  const cab=truck(africa),load=free?null:trailer(route)
  scene.add(cab);if(load)scene.add(load)
  const brakeLamp=new THREE.MeshBasicMaterial({color:0x990d06})
  for(const side of [-1,1]){
    const lamp=new THREE.Mesh(new THREE.BoxGeometry(.59,.15,.08),brakeLamp)
    lamp.position.set(side*.86,.915,load?9.95:3.89);(load||cab).add(lamp)
  }
  function contact(model,width,length,offset){
    const shadow=new THREE.Mesh(new THREE.PlaneGeometry(width,length),new THREE.MeshBasicMaterial({color:0x070912,transparent:true,opacity:.52,depthWrite:false}))
    shadow.rotation.x=-PI/2;shadow.position.set(0,.048,offset);model.add(shadow)
  }
  contact(cab,2.6,7.9,0)
  if(load)contact(load,2.66,8.6,5.6)
  const noise=new Uint8Array(256*256*4)
  for(let index=0;index<noise.length;index+=4){noise[index]=noise[index+1]=noise[index+2]=155+random()*100;noise[index+3]=255}
  const texture=new THREE.DataTexture(noise,256,256);texture.wrapS=texture.wrapT=THREE.RepeatWrapping;texture.magFilter=THREE.LinearFilter;texture.minFilter=THREE.LinearMipMapLinearFilter;texture.generateMipmaps=true;texture.needsUpdate=true
  const strips=[]
  function strip(left,right,height,color,terrain=false){
    if(!renderer)return
    const coordinates=[],uv=[],indices=[]
    const slices=terrain?(lightweight?7:16):1
    for(let distance=-600;distance<=loop+600;distance+=4){
      for(let step=0;step<=slices;step++){
        const offset=left+(right-left)*step/slices
        const hill=terrain?max(0,abs(offset)-12)*(.27+.15*sin(distance*.036+offset*.04)+.13*cos(offset*.16+distance*.05))*(sky==='savanna'?.18:1):0
        coordinates.push(curve(distance)+offset,height+hill+uphill(distance),-distance);uv.push(offset/6,distance/6)
        const end=coordinates.length/3-1,start=end-slices-1
        if(step&&distance>-600)indices.push(start-1,start,end,end,end-1,start-1)
      }
    }
    const geometry=new THREE.BufferGeometry()
    geometry.setAttribute('position',new THREE.Float32BufferAttribute(coordinates,3));geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));geometry.setIndex(indices);geometry.computeVertexNormals()
    strips.push({geometry,slices})
    const verge=height===-.08
    const material=new THREE.MeshLambertMaterial({color:verge?new THREE.Color(color).lerp(new THREE.Color(0xffffff),.44):color,map:verge?grass:height===0?pavement:texture,flatShading:terrain})
    const mesh=new THREE.Mesh(geometry,material)
    mesh.receiveShadow=true;scene.add(mesh)
  }
  const soil=[0x899044,0xd9965a,0x799643,0xc79649,0x7d953c,0xc47240,0x80943e,0xb8a451,0x6a9939][route]
  strip(-10,10,-.08,soil);strip(10,240,-.08,soil,true)
  if(route===2)strip(-500,-10,-2,0x4196b2);else strip(-240,-10,-.08,soil,true)
  strip(-6.8,6.8,-.04,0xa89782);strip(-6,6,0,0xffffff)
  for(const side of [-1,1])strip(side*5-.085,side*5+.085,.018,africa?0xffbd17:0xffffff)
  if(!africa)strip(-.18,-.05,.022,0xffc21a)
  const signMaps=[]
  function sign(at,text,subtitle){
    const panel=document.createElement('canvas');panel.width=512;panel.height=200
    const pen=panel.getContext('2d');pen.fillStyle='#095239';pen.fillRect(0,0,512,200)
    pen.strokeStyle='white';pen.lineWidth=6;pen.strokeRect(8,8,496,184)
    pen.fillStyle='#ffcb36';pen.font='bold 42px Arial';pen.fillText(subtitle,26,65,454)
    pen.fillStyle='white';pen.font='bold 62px Arial';pen.fillText(text,26,151,456)
    const map=new THREE.CanvasTexture(panel);map.colorSpace=THREE.SRGBColorSpace;signMaps.push(map)
    const board=new THREE.Mesh(new THREE.PlaneGeometry(5.12,2),new THREE.MeshBasicMaterial({map}))
    const left=curve(at)+sideOfRoad*8.55
    board.position.set(left,uphill(at)+3.9,-at);board.rotation.y=-atan(slope(at));scene.add(board)
    for(const support of [-1.6,1.6])box(chrome,left+support,1.55,-at,.105,3.12,.105)
  }
  if(renderer)for(let at=55;at<(free?loop:finish);at+=800)sign(at,`↑ ${destination}`,`${highway}   •   ${free?region:lengthLabel(route,finish-at)}`)
  if(renderer&&!free)sign(finish-90,'Delivery bay', 'SLOW   •   90 m')
  const sectors=[]
  for(let start=-480;renderer&&start<loop+480;start+=120){
    for(let distance=start;distance<start+120;distance+=4){
      const center=curve(distance),angle=-atan(slope(distance)),length=Math.hypot(4,curve(distance+4)-center)
      if(distance%12===0)box(africa?0xffffff:0xffbc00,curve(distance+2)+(africa?0:.15),.035,-distance-2,.14,.02,length,atan(grade(distance+2)),angle)
      for(const side of [-1,1]){
        if(africa?cos(distance/76)<-.8:side<0||cos(distance/76)>.36){
          box(0x999fa3,curve(distance+2)+side*6.45,.78,-distance-2,.14,.38,length+.07,0,-atan(slope(distance+2)))
          box(0x626060,center+side*6.45,.42,-distance,.14,1,.14)
        }
        if(distance%20===0){box(0xffffff,center+side*6.34,.65,-distance,.13,1.35,.15);box(0xffa412,center+side*6.34,1.2,-distance,.15,.15,.18)}
        if(route===2&&side<0)continue
        if(africa){
          if(side===1&&distance%48===0){
            box(0x624434,center+9,4,-distance,.2,8,.2);box(0x624434,center+9,7.6,-distance,2,.14,.13)
          }
          if(distance%640<64&&distance%640>=0){
            if(distance%16===0){
              const left=center+side*13
              box(distance%32?0xdc9d61:0xf5e1bf,left,1.7,-distance,7,3.6,10)
              box(distance%32?0x8b4434:0x43837c,left,3.64,-distance,8,.38,11)
              for(const door of [-3,0,3])box(0x33444c,left-side*3.53,1.48,-distance+door,.16,2.85,2.3)
            }
            continue
          }
          if(distance%8===0||random()<.27)continue
          const span=8+random()*26,left=center+side*span,tall=3+random()*5+span*.065
          const crown=tall*(sky==='rift'?1.55:1.23),base=max(0,span-12)*(sky==='rift'?.21:.04)
          for(const yaw of [-.72,.85])part('tree',sky==='rift'?0xb8ffbc:0xfff3cb,left,base+crown*.47,-distance,tall*1.63,crown,1,0,yaw)
          continue
        }
        for(let count=0;count<(lightweight?1:3);count++){
          const offset=8+random()**1.5*72,left=center+side*offset,back=-distance+random()*4
          const size=2+random()*7
          if(random()<.26){part('rock',route===1?0xb6693c:0x81786c,left,0,back,size,size*1.2,size,random(),random());continue}
          if(route===1){
            if(count||random()<.5)continue
            box(0x50733a,left,size*.26,back,.37,size*.56,.35);box(0x50733a,left+.45,size*.29,back,1,.3,.34);box(0x50733a,left+.79,size*.36,back,.32,size*.16,.32)
          }else{
            const tall=size*2.3+offset*.3
            box(0x573a28,left,tall*.23,back,.45,tall*.5,.45)
            for(let layer=0;layer<3;layer++)part('pine',[0x204631,0x285637,0x376747][layer],left,tall*(.41+.2*layer),back,tall*(.38-layer*.07),tall*.48,tall*(.38-layer*.07))
          }
        }
      }
    }
    const sector=build();scene.add(sector);sectors.push({start,sector})
  }
  if(renderer&&!free){
    for(let distance=finish;distance<=finish+58;distance+=2){
      for(const edge of [.38,4.75])box(0x32ff88,curve(distance)+sideOfRoad*edge,.055,-distance,.23,.06,2.4,atan(grade(distance)),-atan(slope(distance)))
    }
    for(const distance of [finish,finish+58]){
      box(0x47ff9b,curve(distance)+sideOfRoad*2.5,.07,-distance,4.65,.08,.34)
      for(const edge of [.38,4.75])box(0x47ff9b,curve(distance)+sideOfRoad*edge,2.5,-distance,.18,5,.18)
    }
    scene.add(build())
  }
  const traffic=Array.from({length:convoy?0:12},(_,index)=>{
    const color=[0xf2efdf,0x2974ab,0x922318,0x888589][index%4]
    const heavy=index%4===1,bus=africa&&index%3===0&&index>0
    const model=heavy?truck(africa,color):bus?minibus(color):sedan(color,index%4===2,lightweight);scene.add(model)
    contact(model,heavy?2.5:2,heavy?7.7:4.65,0)
    return {model,position:72+index*92,velocity:index%4===2?15+index*.35:-22-random()*6,heavy}
  })
  const start=convoy?.driver.distance??0
  const nextCamera=quick?[2,0,3,1]:[1,2,3,0]
  let distance=start,lane=2.5*sideOfRoad,velocity=0,steer=0,health=100,mode=quick?1:0,cooldown=0,time=0
  let heading=atan(slope(distance)),trailerAngle=heading,gear=0,shift=0,reverseHold=0,cruise=0
  const peers=new Map(),mass=free?8:14+tons
  const scenery={sky,curve,slope,sideOfRoad,finish,free,traffic,peers,soil,highway,destination}
  const mirror=canvasRoad({...scenery,game:find('#mirror'),mirror:true})
  let lastMirror=-1
  if(quick){velocity=10;cruise=10;gear=4}
  function useCanvas(){
    if(compatibility)return
    renderer?.domElement.remove()
    compatibility=canvasRoad({...scenery,game})
  }
  if(!renderer)useCanvas()
  else renderer.domElement.addEventListener('webglcontextlost',useCanvas,{once:true})
  const weight=(mass-8)/30,wheelbase=5.6
  const serviceBrake=free?6.2:5.3-tons*.052
  const brakeDelay=.115+.11*weight
  let yawRate=0,pressure=0,throttle=0,roll=0,pitch=0,acceleration=0
  const ratios=[36,25,17,12,8.6,6.3,4.7,3.6,2.96]
  let lastSent=-1
  function place(model,at,offset,yaw){
    model.position.set(curve(at)+offset,uphill(at),-at)
    model.rotation.set(atan(grade(at)*cos(yaw)),-yaw,0,'YXZ')
  }
  function haul(model,container,at,offset,yaw,trailing){
    place(model,at,offset,yaw)
    if(!container)return
    const pivot=at-2.8*cos(yaw)
    container.position.set(model.position.x-2.8*sin(yaw),uphill(pivot),-pivot)
    container.rotation.set(atan(grade(pivot-5)*cos(trailing)),-trailing,0,'YXZ')
  }
  function network(delta){
    const {socket,driver,players,roomCode}=convoy
    if(socket.readyState!==1){roster.textContent='Disconnected • Driving solo';for(const peer of peers.values())peer.rig.visible=false;return}
    if(time-lastSent>=.09){
      socket.send(JSON.stringify({distance,lane,speed:velocity,turn:heading-atan(slope(distance))}));lastSent=time
    }
    const names=[`${roomCode}   •   ${players.length || 1}/8 online`]
    for(const peer of peers.values())peer.rig.visible=false
    for(const player of players){
      if(player.slot===driver.slot)continue
      const gap=Math.round(player.distance-distance)
      names.push(`${player.name}   ${gap>0?'+':''}${gap} m`)
      if(!peers.has(player.slot)){
        const rig=new THREE.Group(),body=truck(africa,[0x2057b5,0x0a9773,0xffaa22,0x813e9c][player.slot%4]),cargo=trailer(route)
        rig.add(body,cargo);scene.add(rig)
        peers.set(player.slot,{body,cargo,rig,at:player.distance,offset:player.lane})
      }
      const peer=peers.get(player.slot),blend=min(1,delta*10)
      peer.at+=(player.distance-peer.at)*blend;peer.offset+=(player.lane-peer.offset)*blend
      peer.rig.visible=abs(gap)<350&&abs(gap)>5
      haul(peer.body,peer.cargo,peer.at,peer.offset,atan(slope(peer.at))+player.turn,atan(slope(peer.at-7))+player.turn*.55)
    }
    roster.textContent=names.join('\n')
  }
  job.innerHTML=`${highway} • ${free?'Free drive':destination} &nbsp; <small></small><progress max="${finish}"></progress>`
  const label=job.querySelector('small'),progress=job.querySelector('progress')
  progress.hidden=free
  function simulate(delta){
    time+=delta;cooldown-=delta
    const gas=keys.has('w'),braking=keys.has('s'),park=keys.has(' ')
    const brake=serviceBrake*(1+state.brakes*.2)
    if(park||braking||quick&&gas||velocity<7){cruise=0;quick=false}
    reverseHold=braking&&velocity<=0?reverseHold+delta:0
    const rpm=max(650,abs(velocity)*(velocity<0?21:ratios[gear])*18.4)
    shift-=delta
    if(shift<=0){
      if(rpm>1850&&gear<ratios.length-1){gear++;shift=.36}
      else if(rpm<1020&&gear>0){gear--;shift=.22}
    }
    const incline=grade(distance),drag=.078+.004*velocity**2/mass
    const gravity=incline*9.81*cos(heading),prior=velocity
    const torque=clamp(1-((rpm-1350)/1750)**2,.72,1)
    const force=min(2.65,59/mass,380/(mass*max(abs(velocity),1)))*torque*(1+state.engine*.15)
    const footBrake=braking&&velocity>0||gas&&velocity<0
    pressure+=(Number(park||footBrake)-pressure)*delta/brakeDelay
    throttle+=(Number(gas&&!braking&&!park)-throttle)*delta/(.16+.18*weight)
    const resistance=drag+gravity
    if(park||footBrake){
      const stopping=(park?6:brake)*pressure+drag+Math.sign(velocity)*gravity
      velocity-=Math.sign(velocity)*min(abs(velocity),delta*stopping)
    }else if(reverseHold>.65)velocity-=delta*clamp(1.8-weight+gravity,.5,2.3)
    else if(cruise)velocity+=delta*(clamp((cruise-velocity)*1.6+resistance,-brake,force)-resistance)
    else if(gas)velocity=max(0,velocity+delta*((shift>0?.08:force*throttle)-resistance-pressure*brake))
    else if(velocity>0)velocity=max(0,velocity-delta*(resistance+.17+pressure*brake))
    else velocity=min(0,velocity+delta*.6)
    velocity=clamp(velocity,-4.5,30+state.engine*1.8)
    acceleration+=( (velocity-prior)/delta-acceleration)*delta*5
    const input=Number(keys.has('d'))-Number(keys.has('a'))
    const rate=input===0?3.7:2.5-.68*weight
    steer+=clamp(input-steer,-rate*delta,rate*delta)
    const before=distance,roadAngle=atan(slope(before))
    const lock=atan(.73/(1+velocity**2*(.022+.009*weight)))
    const desiredRate=velocity*Math.tan(steer*lock)/wheelbase
    const ahead=velocity*cos(heading)*delta
    const bend=(atan(slope(distance+ahead))-roadAngle)/delta
    const assist=state.assist?bend-clamp(abs(velocity)*.22,0,1.7)*(heading-roadAngle):0
    const yawLimit=min(.55,(5.8-weight*1.5)/max(abs(velocity),1))
    const target=clamp(desiredRate+assist,-yawLimit,yawLimit)
    yawRate+=(target-yawRate)*delta/(.085+.105*weight)
    if(abs(velocity)<.06)yawRate=0
    const midpoint=heading+yawRate*delta*.5
    heading+=yawRate*delta
    distance=max(start,distance+velocity*cos(midpoint)*delta)
    lane+=curve(before)-curve(distance)+velocity*sin(midpoint)*delta
    const joint=heading-trailerAngle
    trailerAngle+=(velocity*sin(joint)-2.8*yawRate*cos(joint))/8*delta
    trailerAngle=heading+clamp(trailerAngle-heading,-.85,.85)
    roll+=(clamp(velocity*yawRate*(.009+.005*weight),-.075,.075)-roll)*delta*4.6
    pitch+=(clamp(acceleration*.006,-.04,.025)-pitch)*delta*5
    if(free&&distance>loop){distance-=loop;traffic.forEach(auto=>auto.position-=loop)}
    if(distance===start)velocity=max(0,velocity)
    if(!free&&distance>finish+160){distance=finish+160;velocity=min(0,velocity)}
    function crash(penalty){
      if(cooldown>0)return
      cooldown=1.6;health=max(0,health-penalty);velocity*=.25;cruise=0
    }
    if(abs(lane)>5.03){crash(5);lane=clamp(lane,-4.76,4.76);heading=roadAngle;yawRate=0;steer=0}
    for(const auto of traffic){
      auto.position+=auto.velocity*delta
      if(auto.position<distance-42||auto.position>distance+1120)auto.position=distance+760+random()*280
      const offset=(auto.velocity<0?-2.5:2.5)*sideOfRoad
      if(abs(auto.position-distance)<(auto.heavy?7.8:6.15)&&abs(lane-offset)<2.12){crash(15);auto.position=distance+710}
      auto.model.visible=abs(auto.position-distance)<360
      if(auto.model.visible)auto.model.userData.roll?.(abs(auto.velocity)*delta)
      place(auto.model,auto.position,offset,atan(slope(auto.position))+(auto.velocity<0?PI:0))
    }
    return rpm
  }
  function step(delta){
    const steps=max(1,Math.ceil(delta*60))
    let rpm=650
    for(let tick=0;tick<steps;tick++)rpm=simulate(max(.00001,delta/steps))
    brakeLamp.color.setHex(pressure>.12?0xff2510:0x940901)
    for(const {geometry,slices} of strips)geometry.setDrawRange((Math.floor(distance/4)+136)*6*slices,6*slices*136)
    for(const {start,sector} of sectors)sector.visible=start<distance+(lightweight?240:415)&&start>distance-170
    const center=curve(distance)+lane,angle=atan(slope(distance)),height=uphill(distance),incline=grade(distance)
    haul(cab,load,distance,lane,heading,trailerAngle)
    cab.rotation.z=roll;cab.rotation.x+=pitch
    if(load)load.rotation.z=roll*.65
    if(convoy)network(delta)
    sun.position.set(center+42,height+50,-distance-38);sun.target.position.set(center,height,-distance)
    const retreat=(free?17:27)+max(0,1-camera.aspect)*10
    if(mode===3){
      camera.position.set(center+14*sin(angle),height+6,-distance-14*cos(angle))
      camera.lookAt(center-10*sin(angle),height+2,-distance+10*cos(angle))
    }else if(mode===1){
      const front=africa?4.25:1.82,seat=-sideOfRoad*.63
      const rise=incline*cos(heading),bounce=.016*sin(distance*1.2)*min(1,abs(velocity)/8)
      camera.position.set(center+front*sin(heading)+seat*cos(heading),height+3.03+front*rise+bounce,-distance-front*cos(heading)+seat*sin(heading))
      camera.lookAt(camera.position.x+28*sin(heading),camera.position.y-2.7+28*(rise+pitch),camera.position.z-28*cos(heading))
      camera.rotateZ(roll*.65)
      if(time-lastMirror>.08){
        mirror.render({distance,lane,heading,mode:3,roll:0,pitch:0,pressure});lastMirror=time
      }
      const wheelAngle=steer*min(330,345/(1+.014*velocity**2))+yawRate*64
      wheel.style.transform=`rotate(${wheelAngle}deg)`
    }else{
      const side=mode===2?-6:0
      const follow=heading*.45+trailerAngle*.25+angle*.3
      camera.position.set(center-retreat*sin(follow)+side*cos(follow),uphill(distance-retreat*cos(follow))+(mode===2?5.6:8.7),-distance+retreat*cos(follow)+side*sin(follow))
      camera.lookAt(center+9*sin(heading),uphill(distance+9)+1.45,-distance-9*cos(heading))
    }
    if(!compatibility){
      game.style.backgroundPosition=`${50+heading*36}% top`
      game.style.backgroundSize=`max(130%, 165vh) ${mode===1?57:41}%`
      try{renderer.render(scene,camera)}catch(error){console.warn('Switching to compatibility graphics',error);useCanvas()}
    }
    compatibility?.render({distance,lane,heading,mode,roll,pitch,pressure})
    const speed=Math.round(abs(velocity)*(africa?3.6:2.237)),remaining=finish-distance,inside=remaining<=0&&remaining>=-58
    if(mode===1){
      dial.textContent=`${speed} ${africa?'km/h':'mph'}`
      readout.textContent=`${velocity<0?'R':'D'+(gear+1)}   •   ${Math.round(rpm)} RPM`
      tachometer.style.width=`${min(100,rpm/23)}%`
    }
    const aligned=lane*sideOfRoad>=1.3&&lane*sideOfRoad<=4
    progress.value=distance;label.textContent=free?lengthLabel(route,distance):remaining>160?lengthLabel(route,remaining):`${max(0,Math.round(remaining))} m`
    const decel=serviceBrake*(1+state.brakes*.2)+9.81*incline*cos(heading)
    const stopping=velocity**2/(2*decel)+max(0,velocity)*brakeDelay*(1-pressure)
    const brakeNow=!free&&velocity>1&&remaining+25<stopping+velocity*.6&&remaining>0
    const sharpBend=abs(atan(slope(distance+velocity*2+6))-atan(slope(distance+velocity*2-6)))/12
    const tooFast=velocity>0&&sharpBend*velocity**2>4.55-weight*1.25
    speedometer.innerHTML=`${speed} <small>${africa?'KM/H':'MPH'}</small><span>${velocity<0?'R':'D'+(gear+1)} • ${Math.round(rpm)} RPM ${cruise?'• CRUISE':''}</span><div class="steer"><b style="left:${50+steer*48}%"></b></div>`
    condition.textContent=mode===3?'Rear view':free?'Free drive':`${tons} t • ${health}% cargo`
    const direction=africa?'left':'right'
    hint.textContent=cooldown>0?'Collision!':!free&&remaining< -58?'Missed bay • Hold brake to reverse':!free&&inside?aligned?'Stop to deliver':`Center in the ${direction} lane`:brakeNow?`Brake now • ~${Math.ceil(stopping)} m to stop`:!free&&remaining<200?'Stop in the green bay':distance<start+20?`Keep ${direction} • W / ↑ or Gas`:lane*sideOfRoad<0?'Oncoming lane':tooFast?'Sharp bend • Reduce speed':time<11?'C • Camera   /   M • Map   /   Esc • Pause':''
    return {rpm,health,progress:clamp(distance/(free?loop:finish),0,1),done:!free&&inside&&aligned&&abs(velocity)<.15}
  }
  function dispose(){
    convoy?.socket.close();signMaps.forEach(map=>map.dispose())
    scene.traverse(object=>{object.geometry?.dispose();object.material?.dispose();if(object.isInstancedMesh)object.dispose()})
    textures.forEach(map=>map.dispose());texture.dispose();sun.shadow.dispose();compatibility?.dispose();mirror.dispose()
    if(renderer){renderer.domElement.removeEventListener('webglcontextlost',useCanvas);renderer.dispose();renderer.domElement.remove()}
  }
  return {step,resize,dispose,camera(){mode=nextCamera[mode];cockpit.hidden=mode!==1},cruise(){quick=false;cruise=cruise||velocity<8.34?0:velocity}}
}
