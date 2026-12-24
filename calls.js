(() => {
  const db = window.gogolSupabase;
  if (!db) return;
  let userId = null, room = null, livekit = null, currentCall = null, incomingCall = null, callChannel = null;
  const style = document.createElement("style");
  style.textContent = `
    #nugaalCallLayer{position:fixed;inset:0;z-index:9000;display:none;flex-direction:column;align-items:center;justify-content:center;gap:14px;padding:20px;background:#07131b;color:#e9edef}
    #nugaalCallLayer.open{display:flex}
    #nugaalCallLayer h2{font-size:22px;margin:0;text-align:center}
    #nugaalCallLayer p{color:#a9b7be;margin:0;text-align:center}
    #nugaalCallStage{position:relative;width:min(92vw,560px);height:min(55vh,480px);display:flex;align-items:center;justify-content:center;gap:8px;overflow:hidden;border-radius:20px;background:#111b21}
    #nugaalCallStage video{width:100%;height:100%;object-fit:cover}
    #nugaalCallActions{display:flex;gap:12px;flex-wrap:wrap;justify-content:center}
    #nugaalCallActions button{min-width:88px;padding:13px 16px;border:0;border-radius:24px;background:#26343b;color:white;font-weight:700}
    #nugaalCallActions .accept{background:#00a884}
    #nugaalCallActions .end{background:#d94b4b}
    #nugaalCallLayer .call-avatar{width:104px;height:104px;border-radius:50%;display:grid;place-items:center;background:#00a884;color:white;font-size:38px}
  `;
  document.head.append(style);
  const layer=document.createElement("section");
  layer.id="nugaalCallLayer";layer.setAttribute("role","dialog");layer.setAttribute("aria-modal","true");layer.setAttribute("aria-label","Wicitaan");
  layer.innerHTML='<div class="call-avatar" id="nugaalCallAvatar">☎</div><h2 id="nugaalCallTitle">Wicitaan</h2><p id="nugaalCallStatus" role="status">Diyaar garow...</p><div id="nugaalCallStage"></div><div id="nugaalCallActions"></div>';
  document.body.append(layer);
  const el=id=>document.getElementById(id), status=value=>{el("nugaalCallStatus").textContent=value}, actions=markup=>{el("nugaalCallActions").innerHTML=markup};
  const show=()=>layer.classList.add("open"), hide=()=>layer.classList.remove("open");
  async function sdk(){if(!livekit)livekit=await import("https://cdn.jsdelivr.net/npm/livekit-client@2.24.1/+esm");return livekit}
  async function connectCall(call,video){
    const {data,error}=await db.functions.invoke("call-token",{body:{call_id:call.id}});
    if(error||!data?.token)throw new Error(data?.error||error?.message||"Token-ka wicitaanka lama helin.");
    const LK=await sdk();room=new LK.Room({adaptiveStream:true,dynacast:true});
    room.on(LK.RoomEvent.TrackSubscribed,(track,publication,participant)=>{
      const node=track.attach();node.dataset.participant=participant.identity;
      if(track.kind==="video"){node.autoplay=true;node.playsInline=true;el("nugaalCallStage").append(node)}
      else{node.autoplay=true;node.style.display="none";document.body.append(node)}
    });
    room.on(LK.RoomEvent.TrackUnsubscribed,track=>track.detach().forEach(node=>node.remove()));
    room.on(LK.RoomEvent.Disconnected,()=>{if(currentCall?.id===call.id)finishLocal("Wicitaanku wuu dhammaaday.",false)});
    await room.connect(data.server_url,data.token);
    await room.localParticipant.setMicrophoneEnabled(true);
    if(video){
      await room.localParticipant.setCameraEnabled(true);
      const pub=[...room.localParticipant.videoTrackPublications.values()].find(x=>x.track);
      if(pub?.track){const node=pub.track.attach();node.muted=true;node.autoplay=true;node.playsInline=true;node.style.cssText="position:absolute;right:12px;top:12px;width:105px;height:145px;object-fit:cover;border:2px solid #fff;border-radius:12px;z-index:2";el("nugaalCallStage").append(node)}
    }
    status(video?"Video call ayaa socda":"Voice call ayaa socda");
    actions('<button type="button" id="nugaalMute">🎙 Aamus</button>'+(video?'<button type="button" id="nugaalCamera">📷 Demi camera</button>':'')+'<button type="button" class="end" id="nugaalEnd">Jooji</button>');
    el("nugaalMute").onclick=async()=>{const enabled=room.localParticipant.isMicrophoneEnabled;await room.localParticipant.setMicrophoneEnabled(!enabled);el("nugaalMute").textContent=enabled?"🎙 Daar codka":"🔇 Aamus"};
    if(video)el("nugaalCamera").onclick=async()=>{const enabled=room.localParticipant.isCameraEnabled;await room.localParticipant.setCameraEnabled(!enabled);el("nugaalCamera").textContent=enabled?"📷 Daar camera":"📷 Demi camera"};
    el("nugaalEnd").onclick=()=>finishLocal("Wicitaankii waa la dhammeeyey.",true);
  }
  async function finishLocal(message,updateServer=true){
    const old=currentCall;currentCall=null;incomingCall=null;
    if(room){try{await room.disconnect()}catch(_){}room=null}
    el("nugaalCallStage").replaceChildren();if(message)status(message);
    actions('<button type="button" id="nugaalCallClose">Xir</button>');el("nugaalCallClose").onclick=hide;
    if(updateServer&&old?.id)db.rpc("madal_update_direct_call",{p_call_id:old.id,p_status:"ended"}).then(()=>{}).catch(()=>{});
  }
  async function startCall(type){
    const panel=document.getElementById("conversationPanel"),peerId=panel?.dataset.peerId;
    if(!userId){location.href="./account.html";return}
    if(!peerId){alert("Fur chat qofeed ka hor wicitaanka.");return}
    if(currentCall||incomingCall){alert("Wicitaan kale ayaa socda.");return}
    try{
      const {data:callId,error}=await db.rpc("madal_create_direct_call",{p_callee_id:peerId,p_call_type:type});
      if(error||!callId)throw error||new Error("Wicitaanka lama bilaabi karin.");
      currentCall={id:callId,caller_id:userId,call_type:type};
      el("nugaalCallAvatar").textContent=type==="video"?"📹":"☎";
      el("nugaalCallTitle").textContent=type==="video"?"Video call":"Voice call";
      status("Qofka kale waa la wacayaa...");el("nugaalCallStage").replaceChildren();
      actions('<button type="button" class="end" id="nugaalCancel">Jooji wicitaanka</button>');show();
      el("nugaalCancel").onclick=()=>finishLocal("Wicitaanka waa la joojiyey.",true);
      await connectCall(currentCall,type==="video");
    }catch(error){await finishLocal("Wicitaanku ma bilaaban: "+(error.message||"Hubi rukhsadaha camera/microphone iyo adeegga wicitaanka."),false);show()}
  }
  async function handleIncoming(call){
    if(!call||currentCall||incomingCall||call.status!=="ringing")return;
    incomingCall=call;
    const {data:profile}=await db.from("madal_profiles").select("username,display_name").eq("id",call.caller_id).maybeSingle();
    el("nugaalCallAvatar").textContent=call.call_type==="video"?"📹":"☎";
    el("nugaalCallTitle").textContent=(profile?.display_name||profile?.username||"Qof")+" ayaa ku soo wacaya";
    status(call.call_type==="video"?"Video call soo galaya":"Voice call soo galaya");
    el("nugaalCallStage").replaceChildren();
    actions('<button type="button" class="accept" id="nugaalAccept">Jawaab</button><button type="button" class="end" id="nugaalDecline">Diid</button>');show();
    el("nugaalAccept").onclick=async()=>{
      const target=incomingCall;if(!target)return;
      try{
        const {error}=await db.rpc("madal_update_direct_call",{p_call_id:target.id,p_status:"accepted"});
        if(error)throw error;
        currentCall=target;incomingCall=null;
        await connectCall(target,target.call_type==="video");
      }catch(error){await finishLocal("Wicitaanka lama qaban karin: "+error.message,false);show()}
    };
    el("nugaalDecline").onclick=async()=>{
      const target=incomingCall;incomingCall=null;
      if(target)await db.rpc("madal_update_direct_call",{p_call_id:target.id,p_status:"missed"});
      status("Wicitaanka waa la diiday.");actions('<button id="nugaalCallClose">Xir</button>');el("nugaalCallClose").onclick=hide;
    };
  }
  function subscribe(){
    if(!userId)return;
    if(callChannel)db.removeChannel(callChannel);
    callChannel=db.channel("nugaal-direct-calls-"+userId)
      .on("postgres_changes",{event:"INSERT",schema:"public",table:"madal_direct_calls",filter:"callee_id=eq."+userId},payload=>handleIncoming(payload.new))
      .on("postgres_changes",{event:"UPDATE",schema:"public",table:"madal_direct_calls",filter:"caller_id=eq."+userId},payload=>{
        const call=payload.new;
        if(currentCall?.id===call.id&&["ended","missed"].includes(call.status))finishLocal("Qofka kale ayaa dhammeeyey wicitaanka.",false);
      })
      .on("postgres_changes",{event:"UPDATE",schema:"public",table:"madal_direct_calls",filter:"callee_id=eq."+userId},payload=>{
        const call=payload.new;
        if(currentCall?.id===call.id&&["ended","missed"].includes(call.status))finishLocal("Qofka kale ayaa dhammeeyey wicitaanka.",false);
        if(incomingCall?.id===call.id&&["ended","missed"].includes(call.status)){incomingCall=null;el("nugaalCallStage").replaceChildren();status("Wicitaanku waa la joojiyey.");actions('<button id="nugaalCallClose">Xir</button>');el("nugaalCallClose").onclick=hide}
      }).subscribe();
  }
  db.auth.getUser().then(({data})=>{userId=data.user?.id||null;subscribe()});
  db.auth.onAuthStateChange((_event,session)=>{userId=session?.user?.id||null;subscribe()});
  document.addEventListener("click",event=>{
    const audio=event.target.closest("#chatAudioCall"),video=event.target.closest("#chatVideoCall");
    if(audio){event.preventDefault();startCall("audio")}
    if(video){event.preventDefault();startCall("video")}
  });
  window.addEventListener("beforeunload",()=>{if(room)room.disconnect()});
})();