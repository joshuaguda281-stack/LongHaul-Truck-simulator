import * as THREE from 'three'

export function sedan(color,estate,lightweight){
  const model=new THREE.Group()
  const paint=new THREE.MeshStandardMaterial({color,metalness:.36,roughness:.26})
  const glass=new THREE.MeshStandardMaterial({color:0x203144,metalness:.45,roughness:.12})
  const trim=new THREE.MeshLambertMaterial({color:0x14161a})
  const alloy=new THREE.MeshStandardMaterial({color:0xbcc4c9,metalness:.6,roughness:.26})
  const headlight=new THREE.MeshBasicMaterial({color:0xfffee6})
  const taillight=new THREE.MeshBasicMaterial({color:0xf52a1b})
  const cut=(back)=>{
    const gap=Math.abs(Math.abs(back)-1.44)
    return gap>.397?.22:.34+Math.sqrt(.16-gap*gap)
  }
  function loft(stations,material,cabin=false){
    const vertices=[],faces=[]
    for(const [back,width,top] of stations){
      const floor=cabin?.918:cut(back),low=cabin?.907:floor-.04
      const edge=cabin?.918:top-.116
      const profile=[[0,top+.038],[width*.83,top+.01],[width*.96,top-.025],[width,edge],[cabin?.92:width*.995,floor],[width*.91,low],[0,low]]
      const section=[...profile,...profile.slice(1,-1).reverse().map(([left,height])=>[-left,height])]
      const base=vertices.length/3
      section.forEach(([left,height],step)=>{
        vertices.push(left,height,back)
        if(base){
          const current=base+step,next=base+(step+1)%12
          faces.push(current-12,current,next,next,next-12,current-12)
        }
      })
    }
    for(const end of [0,vertices.length/3-12])for(let step=1;step<11;step++)faces.push(end,end+step,end+step+1)
    const geometry=new THREE.BufferGeometry()
    geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));geometry.setIndex(faces);geometry.computeVertexNormals()
    material.side=THREE.DoubleSide
    const shell=new THREE.Mesh(geometry,material);shell.castShadow=true;model.add(shell)
  }
  const stations=[[-2.32,.78,.76],[-2.22,.92,.83],[-1.88,.97,.91]]
  for(const axle of [-1.44,1.44]){
    stations.push([axle-.41,.97,.95])
    for(let step=0;step<=10;step++)stations.push([axle-.395+.079*step,.98,.966])
    stations.push([axle+.41,.97,.96])
  }
  loft([...stations,[2.16,.94,.95],[2.28,.85,.86]],paint)
  const roof=estate?1.61:1.43,rear=estate?1.47:.85
  loft([[-1.15,.88,1],[-.45,.76,roof-.06],[-.24,.744,roof],[rear,.741,roof],[rear+.18,.76,roof-.06],[estate?1.95:1.67,.88,1]],glass,true)
  loft([[-.48,.7,roof-.023],[-.23,.76,roof+.036],[rear,.76,roof+.036],[rear+.23,.69,roof-.025]],paint,false)
  const roofMesh=model.children.at(-1),position=roofMesh.geometry.attributes.position
  for(let index=0;index<position.count;index++)position.setY(index,Math.max(position.getY(index),roof-.035))
  roofMesh.geometry.computeVertexNormals()
  const block=new THREE.BoxGeometry(),tire=new THREE.CylinderGeometry(.35,.35,.21,lightweight?16:30),hub=new THREE.CylinderGeometry(.23,.23,.22,20)
  const rims=[]
  function detail(material,left,height,back,width,tall,length,pitch=0,roll=0){
    const mesh=new THREE.Mesh(block,material)
    mesh.scale.set(width,tall,length);mesh.position.set(left,height,back);mesh.rotation.set(pitch,0,roll);model.add(mesh)
  }
  detail(trim,0,.484,-2.327,1.32,.29,.034)
  detail(alloy,0,.613,-2.35,1.4,.025,.035)
  detail(trim,0,.323,2.29,1.68,.12,.06)
  detail(new THREE.MeshBasicMaterial({color:0xffc835}),0,.606,2.3,.51,.14,.034)
  for(const side of [-1,1]){
    detail(headlight,side*.604,.722,-2.33,.38,.09,.046)
    detail(taillight,side*.631,.747,2.294,.436,.126,.04)
    detail(paint,side*1.011,1.074,-.74,.239,.125,.175)
    detail(trim,side*.837,(roof+.95)/2,.28,.046,roof-.89,.103,0,side*.36)
    detail(alloy,side*.949,.954,0,.026,.032,2.6)
    for(const back of [-1.44,1.44]){
      const wheel=new THREE.Group();wheel.position.set(side*.866,.35,back);model.add(wheel)
      for(const [geometry,material] of [[tire,trim],[hub,alloy]]){
        const mesh=new THREE.Mesh(geometry,material);mesh.rotation.z=Math.PI/2;wheel.add(mesh)
      }
      const spoke=new THREE.Mesh(block,trim);spoke.position.x=side*.113;spoke.scale.set(.007,.081,.4);wheel.add(spoke)
      const other=spoke.clone();other.rotation.x=Math.PI/2;wheel.add(other);rims.push(wheel)
    }
  }
  model.userData.roll=distance=>{for(const wheel of rims)wheel.rotation.x-=distance/.35}
  return model
}
