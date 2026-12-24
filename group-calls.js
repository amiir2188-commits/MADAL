(() => {
  const db = window.gogolSupabase;
  if (!db) return;
  let room = null, activeCall = null, currentUserId = null, channel = null;
  let joining = false;
  const style = document.createElement("style");
  style.textContent = `
    #nugaalGroupCallLayer{position:fixed;inset:0;z-index:9100;display:none;flex-direction:column;gap:12px;padding:calc(14px + env(safe-area-inset-top)) 14px calc(14px + env(safe-area-inset-bottom));background:#07131b;color:#e9edef}
    #nugaalGroupCallLayer.open{display:flex}
    #nugaalGroupCallLayer .gcall-head{display:flex;align-items:center;justify-content:space-between;gap:10px}
    #nugaalGroupCallLayer h2{font-size:19px;margin:0}
    #nugaalGroupCallLayer p{font-size:12px;color:#9fb0b8;margin:4px 0}
    #nugaalGroupCallTiles{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;flex:1;min-height:0;overflow:auto;align-content:center}
    #nugaalGroupCallTiles .gcall-tile{position:relative;min-height:150px;max-height:38vh;overflow:hidden;border-radius:14px;background:#202c33;display:grid;place-items:center}
    #nugaalGroupCallTiles video{width:100%;height:100%;object-fit:cover}
    #nugaalGroupCallTiles .gcall-name{position:absolute;left:7px;right:7px;bottom:7px;padding:4px 7px;border-radius:8px;background:#0009;font-size:11px}
    #nugaalGroupCallTiles .gcall-placeholder{font-size:28px;color:#b8c7cd}
    #nugaalGroupCallControls{display:flex;gap:8px;justify-content:center;flex-wrap:wrap}
    #nugaalGroupCallControls button{min-width:68px;min-height:46px;padding:10px 12px;border:0;border-radius:24px;background:#26343b;color:#fff;font-weight:700}
    #nugaalGroupCallControls .gcall-end{background:#d94b4b}
    #nugaalGroupCallLayer .gcall-close{border:0;background:transparent;color:#fff;font-size:22px}
    #chatGroupCall{width:36px;height:36px;flex:0 0 36px;border:0;border-radius:50%;background:transparent;color:#00a884;font-size:20px}
  `;
  document.head.append(style);
  const layer=document.createElement("section");
  layer.id="nugaalGroupCallLayer";
  layer.setAttribute("role","dialog");layer.setAttribute("aria-modal","true");layer.setAttribute("aria-label","Wicitaanka kooxda");
  layer.innerHTML='<div class="gcall-head"><div><h2 id="gcallTitle">Wicitaanka kooxda</h2><p id="gcallStatus" role="status">Diyaar garow...</p></div><button class="gcall-close" id="gcallClose" aria-label="Yaree wicitaanka">⌄</button></div><div id="nugaalGroupCallTiles"></div><div id="nugaalGroupCallControls"></div>';
  document.body.append(layer);
  const $=id=>document.getElementById(id);
  const show=()=>layer.classList.add("open"), hide=()=>layer.classList.remove("open");
  const status=s=>{$("gcallStatus").textContent=s};
  const controls=html=>{$("nugaalGroupCallControls").innerHTML=html};
  const groupId=()=>document.getElementById("conversationPanel")?.dataset.groupId||"";
  const tileId=identity=>"gcall-"+String(identity).replace(/[^a-zA-Z0-9_-]/g,"_");
  function addTile(identity,name){
    let tile=document.getElementById(tileId(identity));
    if(!tile){tile=document.createElement("div");tile.className="gcall-tile";tile.id=tileId(identity);tile.innerHTML='<div class="gcall-placeholder">👤</div><div class="gcall-name"></div>';$("nugaalGroupCallTiles").append(tile)}
    tile.querySelector(".gcall-name").textContent=name||"Arday";
    return tile;
  }
  function removeParticipant(identity){document.getElementById(tileId(identity))?.remove()}
  async function sdk(){return import("https://cdn.jsdelivr.net/npm/livekit-client@2.24.1/+esm")}
  async function connect(call){
    const {data,error}=await db.functions.invoke("call-token",{body:{group_call_id:call.id}});
    if(error||!data?.token)throw new Error(data?.error||error?.message||"Token-ka group call lama helin.");
    const LK=await sdk();
    room=new LK.Room({adaptiveStream:true,dynacast:true});
    room.on(LK.RoomEvent.TrackSubscribed,(track,publication,participant)=>{
      const tile=addTile(participant.identity,participant.name||"Xubin");
      const node=track.attach();
      if(track.kind==="video"){node.autoplay=true;node.playsInline=true;node.style.cssText="width:100%;height:100%;object-fit:cover";tile.prepend(node)}
      else{node.autoplay=true;node.style.display="none";document.body.append(node)}
    });
    room.on(LK.RoomEvent.TrackUnsubscribed,track=>track.detach().forEach(node=>node.remove()));
    room.on(LK.RoomEvent.ParticipantConnected,p=>addTile(p.identity,p.name||"Xubin"));
    room.on(LK.RoomEvent.ParticipantDisconnected,p=>removeParticipant(p.identity));
    room.on(LK.RoomEvent.Disconnected,()=>{if(activeCall?.id===call.id)leaveLocal(false)});
    await room.connect(data.server_url,data.token);
    activeCall=call;
    await room.localParticipant.setMicrophoneEnabled(true);
    if(call.call_type==="video")await room.localParticipant.setCameraEnabled(true);
    addTile(currentUserId,"Adiga");
    const videoPub=[...room.localParticipant.videoTrackPublications.values()].find(x=>x.track);
    if(videoPub?.track){const tile=addTile(currentUserId,"Adiga");const node=videoPub.track.attach();node.muted=true;node.autoplay=true;node.playsInline=true;node.style.cssText="width:100%;height:100%;object-fit:cover";tile.prepend(node)}
    await db.rpc("madal_update_group_call",{p_call_id:call.id,p_status:"active"});
    status("Wicitaanku wuu socdaa · "+(room.remoteParticipants.size+1)+" qof");
    controls('<button id="gcallMute">🎙 Aamus</button><button id="gcallCamera">📷 Camera</button><button id="gcallLeave" class="gcall-end">Ka bax</button>');
    $("gcallMute").onclick=async()=>{const enabled=room.localParticipant.isMicrophoneEnabled;await room.localParticipant.setMicrophoneEnabled(!enabled);$("gcallMute").textContent=enabled?"🎙 Daar codka":"🔇 Aamus"};
    $("gcallCamera").onclick=async()=>{const enabled=room.localParticipant.isCameraEnabled;await room.localParticipant.setCameraEnabled(!enabled);$("gcallCamera").textContent=enabled?"📷 Daar camera":"📷 Demi camera"};
    $("gcallLeave").onclick=()=>leaveLocal(true);
    show();
  }
  async function leaveLocal(tryEnd){
    const old=activeCall;activeCall=null;
    if(room){try{await room.disconnect()}catch(_){}room=null}
    $("nugaalGroupCallTiles").replaceChildren();hide();
    if(tryEnd&&old&&old.caller_id===currentUserId)await db.rpc("madal_update_group_call",{p_call_id:old.id,p_status:"ended"}).catch(()=>{});
  }
  async function joinCall(call){
    if(joining||activeCall)return;
    joining=true;
    try{await connect(call)}catch(error){status("Wicitaanka lama geli karin: "+(error.message||"Mar kale isku day."));show();controls('<button id="gcallDismiss">Xir</button>');$("gcallDismiss").onclick=hide}
    finally{joining=false}
  }
  async function startCall(type){
    const gid=groupId();
    if(!currentUserId){location.href="./account.html";return}
    if(!gid){alert("Fur group chat ka hor wicitaanka.");return}
    if(activeCall||joining){return}
    try{
      const {data:id,error}=await db.rpc("madal_start_group_call",{p_group_id:gid,p_call_type:type});
      if(error||!id)throw error||new Error("Group call lama bilaabi karin.");
      const call={id,group_id:gid,caller_id:currentUserId,call_type:type,status:"ringing"};
      $("gcallTitle").textContent=type==="video"?"Group video call":"Group voice call";
      await joinCall(call);
    }catch(error){alert("Group call ma bilaaban: "+(error.message||"Hubi internetka."))}
  }
  async function refreshActiveCall(gid){
    if(!gid||!currentUserId)return;
    const {data,error}=await db.from("madal_chat_group_calls").select("id,group_id,caller_id,call_type,status,created_at").eq("group_id",gid).in("status",["ringing","active"]).order("created_at",{ascending:false}).limit(1).maybeSingle();
    if(error||!data||activeCall?.id===data.id)return;
    $("gcallTitle").textContent=data.call_type==="video"?"Group video call":"Group voice call";
    status("Wicitaan kooxeed ayaa socda. Ku biir?");
    controls('<button id="gcallJoin" style="background:#00a884">Ku biir</button><button id="gcallIgnore">Hadda maya</button>');
    $("gcallJoin").onclick=()=>joinCall(data);
    $("gcallIgnore").onclick=hide;
    show();
  }
  function installButton(){
    const panel=document.getElementById("conversationPanel"),top=panel?.querySelector(".chat-topbar");
    if(!top||document.getElementById("chatGroupCall"))return;
    const button=document.createElement("button");button.id="chatGroupCall";button.type="button";button.title="Group call";button.setAttribute("aria-label","Group voice/video call");button.textContent="👥";
    button.onclick=()=>{
      const gid=groupId();if(!gid){alert("Group call waxaa laga bilaabaa group chat.");return}
      const choice=window.prompt("Qor audio ama video si aad u bilowdo group call.","video");
      if(choice==="audio"||choice==="video")startCall(choice);
    };
    const video=document.getElementById("chatVideoCall");top.insertBefore(button,video||null);
    const sync=()=>{const inGroup=!!groupId();button.classList.toggle("hidden",!inGroup);document.getElementById("chatAudioCall")?.classList.toggle("hidden",inGroup);document.getElementById("chatVideoCall")?.classList.toggle("hidden",inGroup)};
    new MutationObserver(sync).observe(panel,{attributes:true,attributeFilter:["data-group-id"]});sync();
  }
  function subscribe(){
    if(channel)db.removeChannel(channel);
    if(!currentUserId)return;
    channel=db.channel("nugaal-group-calls-"+currentUserId)
      .on("postgres_changes",{event:"INSERT",schema:"public",table:"madal_chat_group_calls"},payload=>{
        if(payload.new?.group_id===groupId()&&payload.new?.caller_id!==currentUserId)refreshActiveCall(payload.new.group_id);
      })
      .on("postgres_changes",{event:"UPDATE",schema:"public",table:"madal_chat_group_calls"},payload=>{
        if(activeCall?.id===payload.new?.id&&payload.new.status==="ended")leaveLocal(false);
      }).subscribe();
  }
  db.auth.getUser().then(({data})=>{currentUserId=data.user?.id||null;subscribe();installButton()});
  db.auth.onAuthStateChange((_event,session)=>{currentUserId=session?.user?.id||null;subscribe();installButton()});
  const panel=document.getElementById("conversationPanel");
  if(panel){
    new MutationObserver(()=>{if(!groupId())return;installButton();refreshActiveCall(groupId())})
      .observe(panel,{attributes:true,attributeFilter:["data-group-id","class"]});
  }
  $("gcallClose").onclick=hide;
  document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="visible"&&groupId())refreshActiveCall(groupId())});
  window.addEventListener("beforeunload",()=>{if(room)room.disconnect()});
})();