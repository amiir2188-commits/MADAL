(() => {
  const db = window.gogolSupabase;
  if (!db) return;
  let userId = null, room = null, livekit = null, currentCall = null, callChannel = null;
  let localTracks = [], incomingCall = null;
  const style = document.createElement("style");
  style.textContent = `
  #nugaalCallLayer{position:fixed;inset:0;z-index:9000;display:none;flex-direction:column;align-items:center;justify-content:center;gap:14px;padding:20px;background:#07131b;color:#e9edef}
  #nugaalCallLayer.open{display:flex}
  #nugaalCallLayer h2{font-size:22px;margin:0;text-align:center}
  #nugaalCallLayer p{color:#a9b7be;margin:0;text-align:center}
  #nugaalCallStage{width:min(92vw,560px);height:min(55vh,480px);display:flex;align-items:center;justify-content:center;gap:8px;overflow:hidden;border-radius:20px;background:#111b21}
  #nugaalCallStage video{width:100%;height:100%;object-fit:cover}
  #nugaalCallActions{display:flex;gap:12px;flex-wrap:wrap;justify-content:center}
  #nugaalCallActions button{min-width:88px;padding:13px 16px;border:0;border-radius:24px;background:#26343b;color:white;font-weight:700}
  #nugaalCallActions .accept{background:#00a884}
  #nugaalCallActions .end{background:#d94b4b}
  #nugaalCallLayer .call-avatar{width:104px;height:104px;border-radius:50%;display:grid;place-items:center;background:#00a884;color:white;font-size:38px}
  `;
  document.head.append(style);
  const layer = document.createElement("section");
  layer.id = "nugaalCallLayer";
  layer.setAttribute("role","dialog");
  layer.setAttribute("aria-modal","true");
  layer.setAttribute("aria-label","Wicitaan");
  layer.innerHTML = `
    <div class="call-avatar" id="nugaalCallAvatar">☎</div>
    <h2 id="nugaalCallTitle">Wicitaan</h2>
    <p id="nugaalCallStatus" role="status">Diyaar garow...</p>
    <div id="nugaalCallStage"></div>
    <div id="nugaalCallActions"></div>
  `;
  document.body.append(layer);
  const el = id => document.getElementById(id);
  const status = value => { el("nugaalCallStatus").textContent = value; };
  const actions = markup => { el("nugaalCallActions").innerHTML = markup; };
  const show = () => layer.classList.add("open");
  const hide = () => layer.classList.remove("open");
  async function sdk(){
    if(!livekit) livekit=await import("https://cdn.jsdelivr.net/npm/livekit-client@2.24.1/+esm");
    return livekit;
  }
  async function connectCall(call, video){
    if(call.isGroup)await db.rpc("madal_update_group_call",{p_call_id:call.id,p_status:"active"});
    const {data,error}=await db.functions.invoke("call-token",{body:call.isGroup?{group_call_id:call.id}:{call_id:call.id}});
    if(error||!data?.token)throw new Error(data?.error||error?.message||"Token-ka wicitaanka lama helin.");
    const LK=await sdk();
    room=new LK.Room({adaptiveStream:true,dynacast:true});
    room.on(LK.RoomEvent.TrackSubscribed,(track,publication,participant)=>{
      const node=track.attach();
      node.dataset.participant=participant.identity;
      if(track.kind==="video"){node.autoplay=true;node.playsInline=true;el("nugaalCallStage").append(node)}
      else {node.autoplay=true;node.style.display="none";document.body.append(node)}
    });
    room.on(LK.RoomEvent.TrackUnsubscribed,track=>track.detach().forEach(node=>node.remove()));
    room.on(LK.RoomEvent.Disconnected,()=>{if(currentCall?.id===call.id)finishLocal("Wicitaanku wuu dhammaaday.")});
    await room.connect(data.server_url,data.token);
    await room.localParticipant.setMicrophoneEnabled(true);
    if(video){
      await room.localParticipant.setCameraEnabled(true);
      const pub=[...room.localParticipant.videoTrackPublications.values()].find(x=>x.track);
      if(pub?.track){const node=pub.track.attach();node.muted=true;node.autoplay=true;node.playsInline=true;node.className="call-local-video";node.style.cssText="position:absolute;right:18px;top:18px;width:105px;height:145px;object-fit:cover;border:2px solid #fff;border-radius:12px;z-index:2";el("nugaalCallStage").append(node)}
    }
    currentCall=call;
    status(video?"Wicitaan muuqaal ah ayaa socda":"Wicitaan cod ah ayaa socda");
    actions('<button type="button" id="nugaalMute">🎙 Codka</button>'+(video?'<button type="button" id="nugaalCamera">📷 Camera</button>':'')+'<button type="button" class="end" id="nugaalEnd">Jooji</button>');
    el("nugaalMute").onclick=async()=>{const muted=room.localParticipant.isMicrophoneEnabled;await room.localParticipant.setMicrophoneEnabled(!muted);el("nugaalMute").textContent=muted?"🎙 Daar codka":"🔇 Aamus"};
    if(video)el("nugaalCamera").onclick=async()=>{const enabled=room.localParticipant.isCameraEnabled;await room.localParticipant.setCameraEnabled(!enabled);el("nugaalCamera").textContent=enabled?"📷 Daar camera":"📷 Demi camera"};
    el("nugaalEnd").onclick=endCall;
  }
  async function finishLocal(message){
    const old=currentCall;currentCall=null;incomingCall=null;
    if(room){try{await room.disconnect()}catch(_){}room=null}
    el("nugaalCallStage").replaceChildren();
    if(message)status(message);
    actions('<button type="button" id="nugaalCallClose">Xir</button>');
    el("nugaalCallClose").onclick=hide;
    if(old&&userId){
      if(old.isGroup){if(old.caller_id===userId)db.rpc("madal_update_group_call",{p_call_id:old.id,p_status:"ended"}).then(()=>{}).catch(()=>{});}
      else db.rpc("madal_update_direct_call",{p_call_id:old.id,p_status:"ended"}).then(()=>{}).catch(()=>{});
    }
  }
  async function endCall(){
    await finishLocal("Wicitaankii waa la joojiyey.");
  }
  async function startCall(type){
    const panel=document.getElementById("conversationPanel");
    const peerId=panel?.dataset.peerId,groupId=panel?.dataset.groupId;
    if(!userId){location.href="./account.html";return}
    if(!peerId&&!groupId){alert("Fur chat qofeed ama koox ka hor wicitaanka.");return}
    try{
      let callId,error;
      if(groupId){({data:callId,error}=await db.rpc("madal_start_group_call",{p_group_id:groupId,p_call_type:type}));}
      else ({data:callId,error}=await db.rpc("madal_create_direct_call",{p_callee_id:peerId,p_call_type:type}));
      if(error||!callId)throw error||new Error("Wicitaanka lama bilaabi karin.");
      currentCall={id:callId,call_type:type,isGroup:Boolean(groupId),caller_id:userId};
      el("nugaalCallAvatar").textContent=type==="video"?"📹":"☎";
      el("nugaalCallTitle").textContent=(groupId?"Kooxda · ":"")+(type==="video"?"Video call":"Voice call");
      status(groupId?"Kooxda ayaa la wacayaa...":"Waa la wacayaa...");
      el("nugaalCallStage").replaceChildren();
      actions('<button type="button" class="end" id="nugaalCancel">Jooji wicitaanka</button>');
      show();
      el("nugaalCancel").onclick=endCall;
      await connectCall(currentCall,type==="video");
    }catch(error){await finishLocal("Wicitaanka lama bilaabi karin: "+(error.message||"Hubi rukhsadda camera/microphone iyo LiveKit."));show()}
  }
  async function handleIncoming(call){
    if(currentCall||incomingCall||call.status!=="ringing")return;
    incomingCall=call;
    const {data:profile}=await db.from("madal_profiles").select("username,display_name").eq("id",call.caller_id).maybeSingle();
    el("nugaalCallAvatar").textContent=call.call_type==="video"?"📹":"☎";
    el("nugaalCallTitle").textContent=(profile?.display_name||profile?.username||"Qof")+(call.call_type==="video"?" ayaa ku soo wacaya":" ayaa ku soo wacaya");
    status(call.call_type==="video"?"Video call soo galaya":"Voice call soo galaya");
    el("nugaalCallStage").replaceChildren();
    actions('<button type="button" class="accept" id="nugaalAccept">Jawaab</button><button type="button" class="end" id="nugaalDecline">Diid</button>');
    show();
    el("nugaalAccept").onclick=async()=>{
      const target=incomingCall;if(!target)return;
      try{
        const {error}=await db.rpc("madal_update_direct_call",{p_call_id:target.id,p_status:"accepted"});
        if(error)throw error;
        currentCall=target;incomingCall=null;
        await connectCall(target,target.call_type==="video");
      }catch(error){await finishLocal("Wicitaanka lama qaban karin: "+error.message);show()}
    };
    el("nugaalDecline").onclick=async()=>{
      const target=incomingCall;incomingCall=null;
      if(target)await db.rpc("madal_update_direct_call",{p_call_id:target.id,p_status:"missed"});
      status("Wicitaanka waa la diiday.");actions('<button id="nugaalCallClose">Xir</button>');el("nugaalCallClose").onclick=hide;
    };
  }
  async function handleGroupIncoming(call){
    if(!call||call.caller_id===userId||!["ringing","active"].includes(call.status)||currentCall||incomingCall)return;
    const {data:group}=await db.from("madal_chat_groups").select("name").eq("id",call.group_id).maybeSingle();
    const {data:profile}=await db.from("madal_profiles").select("username,display_name").eq("id",call.caller_id).maybeSingle();
    incomingCall={...call,isGroup:true};
    el("nugaalCallAvatar").textContent=call.call_type==="video"?"📹":"☎";
    el("nugaalCallTitle").textContent=(group?.name||"Koox")+(call.call_type==="video"?" · Video call":" · Voice call");
    status((profile?.display_name||profile?.username||"Xubin")+" ayaa kooxda wacaya");
    el("nugaalCallStage").replaceChildren();
    actions('<button type="button" class="accept" id="nugaalAccept">Ku biir</button><button type="button" id="nugaalIgnore">Iska dhaaf</button>');
    show();
    el("nugaalAccept").onclick=async()=>{
      const target=incomingCall;if(!target)return;
      incomingCall=null;currentCall={...target,isGroup:true};
      try{await connectCall(currentCall,target.call_type==="video")}
      catch(error){await finishLocal("Kooxda laguma biiri karin: "+error.message);show()}
    };
    el("nugaalIgnore").onclick=()=>{incomingCall=null;hide()};
  }
  function subscribe(){
    if(!userId)return;
    if(callChannel)db.removeChannel(callChannel);
    callChannel=db.channel("nugaal-direct-calls-"+userId)
      .on("postgres_changes",{event:"INSERT",schema:"public",table:"madal_direct_calls",filter:"callee_id=eq."+userId},payload=>handleIncoming(payload.new))
      .on("postgres_changes",{event:"UPDATE",schema:"public",table:"madal_direct_calls",filter:"caller_id=eq."+userId},payload=>{
        const call=payload.new;
        if(currentCall?.id===call.id&&["ended","missed"].includes(call.status))finishLocal("Qofka kale ayaa dhammeeyey wicitaanka.");
      })
      .on("postgres_changes",{event:"UPDATE",schema:"public",table:"madal_direct_calls",filter:"callee_id=eq."+userId},payload=>{
        const call=payload.new;
        if(currentCall?.id===call.id&&["ended","missed"].includes(call.status))finishLocal("Qofka kale ayaa dhammeeyey wicitaanka.");
        if(incomingCall?.id===call.id&&["ended","missed"].includes(call.status)){
          incomingCall=null;
          el("nugaalCallStage").replaceChildren();
          status("Wicitaanku waa la joojiyey.");
          actions('<button type="button" id="nugaalCallClose">Xir</button>');
          el("nugaalCallClose").onclick=hide;
        }
      })
      .on("postgres_changes",{event:"INSERT",schema:"public",table:"madal_chat_group_calls"},payload=>handleGroupIncoming(payload.new))
      .on("postgres_changes",{event:"UPDATE",schema:"public",table:"madal_chat_group_calls"},payload=>{
        const call=payload.new;
        if(currentCall?.id===call.id&&call.status==="ended")finishLocal("Wicitaanka kooxdu waa dhammaaday.");
        if(incomingCall?.id===call.id&&call.status==="ended"){incomingCall=null;hide()}
      })
      .subscribe();
  }
  db.auth.getUser().then(({data})=>{userId=data.user?.id||null;subscribe()});
  db.auth.onAuthStateChange((_event,session)=>{userId=session?.user?.id||null;subscribe()});
  document.addEventListener("click",event=>{
    const audio=event.target.closest("#chatAudioCall");
    const video=event.target.closest("#chatVideoCall");
    if(audio){event.preventDefault();startCall("audio")}
    if(video){event.preventDefault();startCall("video")}
  });
  window.addEventListener("beforeunload",()=>{if(room)room.disconnect()});
})();