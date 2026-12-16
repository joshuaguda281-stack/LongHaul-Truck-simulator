const picture=name=>{
  const image=new Image()
  image.src='/'+name
  return image
}

export function canvasRoad({game,sky,curve,slope,sideOfRoad,finish,free,traffic,peers,soil,highway,destination,mirror=false}){
  const canvas=document.createElement('canvas')
  const buffer=typeof OffscreenCanvas==='function'?new OffscreenCanvas(1,1):canvas
  const pen=buffer.getContext('2d',{alpha:false,willReadFrequently:true})
  const output=buffer!==canvas?canvas.getContext('2d',{alpha:false}):null
  game.prepend(canvas)
  const tree=picture('tree.webp'),rig=picture('rig.webp'),car=picture('car.webp'),ground=picture('road.webp')
  const background=picture(sky+'.jpg'),verge=picture('grass.webp')
  const signboard=document.createElement('canvas'),letters=signboard.getContext('2d')
  signboard.width=500;signboard.height=190
  letters.fillStyle='#07513b';letters.fillRect(0,0,500,190)
  letters.strokeStyle='#ffffff';letters.lineWidth=6;letters.strokeRect(9,9,482,172)
  letters.fillStyle='#ffce41';letters.font='bold 44px sans-serif';letters.fillText(highway,28,65)
  letters.fillStyle='white';letters.font='bold 64px sans-serif';letters.fillText('↑ '+destination,28,147,445)
  const grass='#'+soil.toString(16).padStart(6,'0')
  function resize(){
    const scale=Math.min(devicePixelRatio,1.5,1080/innerWidth,800/innerHeight)
    canvas.width=buffer.width=mirror?210:Math.round(innerWidth*scale)
    canvas.height=buffer.height=mirror?140:Math.round(innerHeight*scale)
  }
  resize()
  function render({distance,lane,heading,mode,roll,pitch,pressure}){
    const {width,height}=canvas,front=mode===1,reverse=mode===3,sign=reverse?-1:1
    const horizon=height*(front?.39:.343)+pitch*height+roll*height*.12
    const eye=front||mirror?3.05:7.2,zoom=Math.min(width*.89,height*.98)
    const offset=front||mirror?0:zoom*eye/(height*.49)+4
    const road=curve(distance),tangent=slope(distance),turn=heading-Math.atan(tangent)
    const view=width*.5+(mode===2?width*.145:0)-zoom*turn*(front?.85:.15)
    const project=depth=>{
      const scale=zoom/depth,at=distance+sign*(depth-offset)
      const bend=curve(at)-road-(at-distance)*tangent
      return {left:view+sign*(bend-lane+(front?sideOfRoad*.53:0))*scale,top:horizon+eye*scale,scale,at}
    }
    pen.fillStyle='#a1c4d8';pen.fillRect(0,0,width,height)
    if(background.naturalWidth)pen.drawImage(background,-width*(.2+heading*.16),0,width*1.4,horizon*1.06)
    pen.fillStyle=grass;pen.fillRect(0,horizon,width,height)
    const depthLimit=mirror?125:270
    const near=Math.max(.5,zoom*eye/(height-horizon+10))
    let far=project(depthLimit)
    function strip(from,to,start,end,color){
      pen.fillStyle=color;pen.beginPath()
      pen.moveTo(from.left+start*from.scale,from.top-1)
      pen.lineTo(from.left+end*from.scale,from.top-1)
      pen.lineTo(to.left+end*to.scale,to.top)
      pen.lineTo(to.left+start*to.scale,to.top)
      pen.closePath();pen.fill()
    }
    const objects=[]
    function surface(image,top,bottom,left,span,repeat){
      const sourceHeight=image.naturalHeight
      const start=(((-sign*top.at/repeat)%1)+1)%1*sourceHeight
      const length=Math.max(1,Math.abs(top.at-bottom.at)*sourceHeight/repeat)
      const rows=bottom.top-top.top+1
      const first=Math.min(sourceHeight-start,length)
      pen.drawImage(image,0,start,image.naturalWidth,first,left,top.top,span,rows*first/length)
      if(first<length)pen.drawImage(image,0,0,image.naturalWidth,length-first,left,top.top+rows*first/length,span,rows*(1-first/length))
    }
    for(let depth=depthLimit;depth>near;){
      const next=Math.max(near,depth-Math.min(mirror?4:2,depth*(mirror?.11:.045))),close=project(next)
      const patch=Math.floor(far.at/4)
      if(!mirror&&verge.naturalWidth&&next<110){
        pen.globalAlpha=.72
        surface(verge,far,close,0,width,21)
        pen.globalAlpha=1
      }
      strip(far,close,-6.6,6.6,'#a9835c');strip(far,close,-6,6,'#43454a')
      if(ground.naturalWidth){
        pen.globalAlpha=.69
        surface(ground,far,close,close.left-5.85*close.scale,11.7*close.scale,14)
        pen.globalAlpha=1
      }
      for(const track of [-3.4,-1.6,1.6,3.4])strip(far,close,track-.18,track+.18,'#12162115')
      for(const side of [-1,1])strip(far,close,side*5-.072,side*5+.072,sideOfRoad<0?'#f5c44c':'#f6f3eb')
      if(patch%3===0)strip(far,close,-.082,.082,sideOfRoad<0?'#fbf7e9':'#f7b838')
      if(!free&&far.at>finish&&far.at<finish+58){
        const middle=sideOfRoad*sign*2.5
        strip(far,close,middle-2.2,middle+2.2,'#32fc9277')
      }
      far=close;depth=next
    }
    const haze=pen.createLinearGradient(0,horizon,0,horizon+height*.115)
    haze.addColorStop(0,'#edd6b9');haze.addColorStop(1,'#ffe7cf00');pen.fillStyle=haze;pen.fillRect(0,horizon,width,height*.12)
    if(!reverse)for(let at=55;at<(free?6400:finish);at+=800){
      objects.push({depth:at-distance+offset,side:sideOfRoad*8.8,type:'sign'})
    }
    for(let at=Math.floor((distance-depthLimit)/10)*10;at<distance+depthLimit;at+=10){
      const depth=(at-distance)*sign+offset
      if(depth<near||depth>depthLimit)continue
      for(const side of [-1,1]){
        const noise=Math.sin(at*1.92+side*53)
        if(noise>-.45)objects.push({depth,side:side*(11+noise*4),type:'tree',size:10+noise*3})
        objects.push({depth,side:side*6.4,type:'post'})
      }
    }
    for(const auto of traffic){
      const depth=(auto.position-distance)*sign+offset
      const side=(auto.lane??(auto.velocity<0?-1:1)*sideOfRoad*2.5)*sign
      objects.push({depth,side,type:auto.velocity*sign<0?'car':'truck'})
    }
    for(const peer of peers.values())if(peer.rig.visible)objects.push({depth:(peer.at-distance)*sign+offset,side:peer.offset*sign,type:'truck'})
    if(!front&&!reverse)objects.push({depth:offset-4,side:lane,type:'player'})
    objects.sort((first,second)=>second.depth-first.depth)
    for(const object of objects){
      const {depth,side,type}=object
      if(depth<near||depth>depthLimit)continue
      const {left,top,scale}=project(depth)
      const center=type==='player'?view:left+side*scale
      pen.save();pen.translate(center,top);pen.globalAlpha=Math.min(1,(depthLimit-depth)/115)
      if(type==='sign'){
        pen.fillStyle='#a29b8f'
        for(const edge of [-1.7,1.7])pen.fillRect(edge*scale,-scale*3.5,scale*.13,scale*3.5)
        pen.drawImage(signboard,-2.6*scale,-5*scale,5.2*scale,2*scale)
      }else if(type==='post'){
        pen.fillStyle='#fcfcf1';pen.fillRect(-scale*.09,-scale*1.4,scale*.18,scale*1.4)
        pen.fillStyle='#c43717';pen.fillRect(-scale*.09,-scale*1.25,scale*.18,scale*.25)
      }else{
        const sprite=type==='tree'?tree:type==='car'?car:rig
        const wide=scale*(object.size|| (type==='car'?2.1:2.82))
        const tall=wide*(type==='tree'?.86:type==='car'?.76:2.07)
        pen.fillStyle='#10101866';pen.beginPath();pen.ellipse(0,-2,wide*.65,wide*.12,0,0,Math.PI*2);pen.fill()
        if(type==='player')pen.rotate(-roll)
        if(sprite.naturalWidth)pen.drawImage(sprite,-wide/2,-tall,wide,tall)
        if(type==='player'&&pressure>.15){
          pen.fillStyle='#ff2820';pen.shadowColor='red';pen.shadowBlur=12
          for(const edge of [-.43,.23])pen.fillRect(edge*wide,-tall*.13,wide*.2,wide*.066)
        }
      }
      pen.restore()
    }
    output?.drawImage(buffer,0,0)
  }
  return {render,resize,dispose:()=>canvas.remove()}
}
