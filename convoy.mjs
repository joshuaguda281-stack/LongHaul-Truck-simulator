import { WebSocketServer } from 'ws'
import { routes } from './routes.mjs'

export function installConvoy(server){
  if(!server?.httpServer)return
  const rooms=new Map()
  const sockets=new WebSocketServer({noServer:true,maxPayload:512})
  server.httpServer.on('upgrade',(request,socket,head)=>{
    if(request.url?.split('?')[0]!=='/convoy')return
    sockets.handleUpgrade(request,socket,head,client=>{
      let room,code,driver
      client.on('error',()=>client.terminate())
      client.on('close',()=>{
        if(!room)return
        room.delete(client)
        if(!room.size)rooms.delete(code)
      })
      client.on('message',raw=>{
        let packet
        try{packet=JSON.parse(raw)}catch{return client.close(1008)}
        if(!packet)return
        if(!driver){
          const {name,route,roomCode}=packet
          if(typeof name!=='string'||!name.trim()||name.length>18||typeof roomCode!=='string'||!/^[A-Z0-9]{3,10}$/.test(roomCode)||!Number.isInteger(route)||!routes[route])return client.close(1008,'Invalid driver or route')
          code=`${route}-${roomCode}`
          const group=rooms.get(code)||new Map()
          if(group.size>=8)return client.close(1008,'Room full')
          const others=[...group.values()]
          if(others.some(other=>other.name===name))return client.close(1008,'Driver name already in use')
          room=group;rooms.set(code,room)
          let slot=0
          while(others.some(other=>other.slot===slot))slot++
          driver={name,slot,distance:-24*slot,lane:route>=3?-2.5:2.5,turn:0,speed:0}
          room.set(client,driver)
          client.send(JSON.stringify({driver}))
        }else{
          for(const [field,bound] of [['distance',6500],['lane',6],['turn',1],['speed',40]]){
            if(Number.isFinite(packet[field])&&Math.abs(packet[field])<=bound)driver[field]=packet[field]
          }
        }
      })
    })
  })
  const timer=setInterval(()=>{
    for(const room of rooms.values()){
      const snapshot=JSON.stringify({players:[...room.values()]})
      for(const client of room.keys())if(client.readyState===1&&client.bufferedAmount<8192)client.send(snapshot)
    }
  },100)
  server.httpServer.on('close',()=>clearInterval(timer))
}
