(() => {
  'use strict';
  const db = window.gogolSupabase;
  const $ = id => document.getElementById(id);
  const panel = $('conversationPanel'), list = $('messageList'), input = $('messageBody');
  const inbox = $('inboxConversations'), groups = $('chatGroupsList');
  if (!db || !panel || !list || !input || !inbox || !groups) return;
  const notify = message => { if (typeof window.notice === 'function') window.notice(message); else console.info(message); };
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const me = () => (typeof currentUser !== 'undefined' && currentUser ? currentUser.id : null);
  const direct = () => typeof activeChatUser !== 'undefined' ? activeChatUser : null;
  const group = () => typeof activeChatGroup !== 'undefined' ? activeChatGroup : null;
  const prefs = new Map();
  let prefUser = null, typingChannel = null, typingTimer = null, typingClearTimer = null, typingLastSent = 0, notificationChannel = null;
  let searchMode = false;
  const prefKey = (type,id) => type + ':' + id;
  const getPref = (type,id) => prefs.get(prefKey(type,id)) || {user_id:me(),chat_type:type,chat_id:id,archived_at:null,pinned_at:null,muted_until:null,disappearing_seconds:0};
  const style = document.createElement('style');
  style.textContent = `
    .nugaal-chat-actions{display:flex;gap:6px;flex-wrap:wrap;padding:0 10px 9px 66px}
    .nugaal-chat-actions button,.nugaal-group-actions button{border:1px solid var(--wa-line);border-radius:10px;background:var(--wa-panel-2);color:var(--wa-text);padding:6px 9px;font-size:11px}
    .nugaal-group-actions{display:flex;gap:6px;padding:0 0 8px 56px;flex-wrap:wrap}
    .nugaal-chat-tools{display:flex;gap:7px;align-items:center;padding:8px 10px;background:var(--wa-panel);border-bottom:1px solid var(--wa-line)}
    .nugaal-chat-tools input{flex:1;min-width:0;margin:0;padding:9px 11px;border-radius:18px;background:var(--wa-panel-2);color:var(--wa-text);border:1px solid var(--wa-line)}
    .nugaal-chat-tools select,.nugaal-chat-tools button{width:auto;min-width:0;margin:0;padding:8px 9px;border-radius:12px;background:var(--wa-panel-2);color:var(--wa-text);border:1px solid var(--wa-line);font-size:12px}
    .nugaal-chat-status{padding:2px 12px 6px;background:var(--wa-panel);color:#6dd9bd;font-size:12px;min-height:22px}
    .nugaal-search-result{display:block;width:100%;text-align:left;padding:12px;margin:6px 0;border:1px solid var(--wa-line);border-radius:12px;background:var(--wa-panel);color:var(--wa-text)}
    .nugaal-search-result small{display:block;color:var(--wa-muted);margin-top:4px}
    .nugaal-settings-card{margin:12px;padding:14px;border:1px solid var(--wa-line);border-radius:14px;background:var(--wa-panel)}
    .nugaal-settings-card button{border:0;border-radius:10px;padding:10px 14px;background:var(--wa-green);color:#fff;font-weight:700}
    .nugaal-status-check{color:#53bdeb;font-size:11px;margin-left:5px}
    .nugaal-message-deleted{font-style:italic;color:var(--wa-muted)}
    .nugaal-reply-quote{padding:6px 9px;margin:3px 0 7px;border-left:3px solid var(--wa-green);border-radius:6px;background:#ffffff0c;color:var(--wa-muted);font-size:12px;overflow-wrap:anywhere}
    .nugaal-saved-layer{position:fixed;inset:0;z-index:9800;display:grid;place-items:center;padding:18px;background:#000b}
    .nugaal-saved-layer.hidden{display:none}
    .nugaal-saved-panel{width:min(100%,560px);max-height:78dvh;overflow:auto;border:1px solid var(--wa-line);border-radius:18px;background:var(--wa-panel);padding:14px}
    .nugaal-saved-head{display:flex;align-items:center;justify-content:space-between;margin-bottom:10px}
    .nugaal-saved-head button{width:36px;height:36px;border:0;border-radius:50%;background:var(--wa-panel-2);color:var(--wa-text);font-size:24px}
    .nugaal-saved-item{padding:10px 2px;border-bottom:1px solid var(--wa-line)}
    .nugaal-saved-item small{color:var(--wa-muted)}
    .nugaal-saved-item p{margin:5px 0;overflow-wrap:anywhere}
    #nugaalSavedMessagesButton{border-radius:50%;width:40px;height:40px;color:var(--wa-green);font-size:21px}
    .nugaal-setting-row{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:11px 0;border-bottom:1px solid var(--wa-line);color:var(--wa-text)}
    .nugaal-setting-row input{width:22px;height:22px;flex:none;accent-color:var(--wa-green)}
    #messages [data-inbox-filter="archived"]{border:1px solid var(--wa-line)}
  `;
  document.head.append(style);

  async function refreshPrefs() {
    const uid=me(); if(!uid){prefs.clear();prefUser=null;return}
    if(prefUser===uid && prefs.size) return;
    prefUser=uid;prefs.clear();
    const {data,error}=await db.from('madal_chat_preferences').select('chat_type,chat_id,archived_at,pinned_at,muted_until,disappearing_seconds').eq('user_id',uid);
    if(error){console.warn('Chat preferences:',error.message);return}
    for(const row of data||[])prefs.set(prefKey(row.chat_type,row.chat_id),{...row,user_id:uid});
  }
  async function savePref(type,id,patch) {
    const uid=me();if(!uid||!id)throw new Error('Sign in to change chat settings.');
    const old=getPref(type,id),row={...old,...patch,user_id:uid,chat_type:type,chat_id:id,updated_at:new Date().toISOString()};
    const {error}=await db.from('madal_chat_preferences').upsert(row,{onConflict:'user_id,chat_type,chat_id'});
    if(error)throw error;
    prefs.set(prefKey(type,id),row);
    return row;
  }
  function actionButton(label,action,type,id) {
    const b=document.createElement('button');b.type='button';b.textContent=label;b.dataset.chatPrefAction=action;b.dataset.chatType=type;b.dataset.chatId=id;return b;
  }
  async function renderInboxPrefs() {
    await refreshPrefs();
    const uid=me();if(!uid)return;
    inbox.querySelectorAll('.inbox-conversation[data-pref-ready]').forEach(n=>n.removeAttribute('data-pref-ready'));
    const directRows=[...inbox.querySelectorAll('[data-inbox-user]')];
    for(const openButton of directRows){
      const id=openButton.dataset.inboxUser,wrap=openButton.parentElement?.classList.contains('inbox-conversation')?openButton.parentElement:openButton.closest('div.inbox-conversation');if(!wrap)continue;
      const pref=getPref('direct',id),archived=!!pref.archived_at,pinned=!!pref.pinned_at;
      wrap.style.display=activeInboxFilter==='archived'?!archived:(archived?'none':'');
      if(wrap.dataset.prefReady==='1')continue;
      wrap.dataset.prefReady='1';
      const actions=document.createElement('div');actions.className='nugaal-chat-actions';
      actions.append(actionButton(archived?'Unarchive':'Archive','archive','direct',id));
      actions.append(actionButton(pinned?'Unpin':'Pin','pin','direct',id));
      actions.append(actionButton(pref.muted_until?'Unmute':'Mute 8h','mute','direct',id));
      wrap.append(actions);
    }
    const directNodes=[...inbox.querySelectorAll('.inbox-conversation')].filter(n=>n.dataset.prefReady==='1');
    directNodes.sort((a,b)=>{
      const pa=getPref('direct',a.querySelector('[data-inbox-user]')?.dataset.inboxUser||'');
      const pb=getPref('direct',b.querySelector('[data-inbox-user]')?.dataset.inboxUser||'');
      return Number(!!pb.pinned_at)-Number(!!pa.pinned_at);
    }).forEach(n=>inbox.append(n));

    const groupRows=[...groups.querySelectorAll('[data-chat-group]')];
    for(const row of groupRows){
      const id=row.dataset.chatGroup,pref=getPref('group',id),archived=!!pref.archived_at;
      row.style.display=activeInboxFilter==='archived'?!archived:(archived?'none':'');
      if(row.dataset.prefReady==='1')continue;
      row.dataset.prefReady='1';
      const actions=document.createElement('div');actions.className='nugaal-group-actions';
      actions.append(actionButton(pref.archived_at?'Unarchive':'Archive','archive','group',id));
      actions.append(actionButton(pref.pinned_at?'Unpin':'Pin','pin','group',id));
      actions.append(actionButton(pref.muted_until?'Unmute':'Mute 8h','mute','group',id));
      row.insertAdjacentElement('afterend',actions);
    }
    const groupEntries=groupRows.map(row=>({row,actions:row.nextElementSibling,pinned:!!getPref('group',row.dataset.chatGroup).pinned_at}));
    groupEntries.sort((a,b)=>Number(b.pinned)-Number(a.pinned)).forEach(x=>{groups.append(x.row);if(x.actions?.classList.contains('nugaal-group-actions'))groups.append(x.actions)});
    const filter=$('nugaalArchivedFilter');if(filter)filter.classList.toggle('active',activeInboxFilter==='archived');
  }
  const archivedFilter=document.createElement('button');
  archivedFilter.type='button';archivedFilter.id='nugaalArchivedFilter';archivedFilter.dataset.inboxFilter='archived';archivedFilter.textContent='Archived';
  const filters=document.querySelector('.inbox-filters');if(filters)filters.append(archivedFilter);
  archivedFilter.addEventListener('click',()=>{activeInboxFilter='archived';document.querySelectorAll('[data-inbox-filter]').forEach(b=>b.classList.toggle('active',b===archivedFilter));loadInbox();});
  const baseLoadInbox=loadInbox;
  loadInbox=async function(){await baseLoadInbox();await renderInboxPrefs()};
  const baseLoadGroups=loadChatGroups;
  loadChatGroups=async function(){await baseLoadGroups();await renderInboxPrefs()};

  document.addEventListener('click',async event=>{
    const button=event.target.closest('[data-chat-pref-action]');if(!button)return;
    event.preventDefault();event.stopPropagation();button.disabled=true;
    const type=button.dataset.chatType,id=button.dataset.chatId,action=button.dataset.chatPrefAction,pref=getPref(type,id);
    try{
      if(action==='archive')await savePref(type,id,{archived_at:pref.archived_at?null:new Date().toISOString()});
      if(action==='pin')await savePref(type,id,{pinned_at:pref.pinned_at?null:new Date().toISOString()});
      if(action==='mute')await savePref(type,id,{muted_until:pref.muted_until?null:new Date(Date.now()+8*3600000).toISOString()});
      await renderInboxPrefs();notify(action==='archive'?(pref.archived_at?'Chat restored.':'Chat archived.'):action==='pin'?(pref.pinned_at?'Chat unpinned.':'Chat pinned.'):(pref.muted_until?'Chat unmuted.':'Chat muted for 8 hours.'));
    }catch(error){notify(error.message||'Could not update chat settings.')}
    finally{button.disabled=false}
  });

  const inboxHeading=document.querySelector('#messages .inbox-heading');
  if(inboxHeading&&!$('nugaalSavedMessagesButton')){
    const savedButton=document.createElement('button');savedButton.id='nugaalSavedMessagesButton';savedButton.type='button';savedButton.title='Saved messages';savedButton.setAttribute('aria-label','Saved messages');savedButton.textContent='★';inboxHeading.append(savedButton);
    const savedLayer=document.createElement('div');savedLayer.id='nugaalSavedMessagesLayer';savedLayer.className='nugaal-saved-layer hidden';savedLayer.setAttribute('role','dialog');savedLayer.setAttribute('aria-modal','true');savedLayer.innerHTML='<div class="nugaal-saved-panel"><div class="nugaal-saved-head"><strong>Starred messages</strong><button type="button" id="nugaalSavedClose" aria-label="Close">×</button></div><div id="nugaalSavedList" class="nugaal-saved-list">Loading…</div></div>';document.body.append(savedLayer);
    savedButton.addEventListener('click',async()=>{
      const uid=me();if(!uid)return notify('Sign in to view saved messages.');
      savedLayer.classList.remove('hidden');$('nugaalSavedList').textContent='Loading saved messages…';
      try{
        const [directStars,groupStars]=await Promise.all([
          db.from('madal_starred_messages').select('message_id,created_at').eq('user_id',uid).order('created_at',{ascending:false}).limit(100),
          db.from('madal_starred_group_messages').select('message_id,group_id,created_at').eq('user_id',uid).order('created_at',{ascending:false}).limit(100)
        ]);
        if(directStars.error)throw directStars.error;if(groupStars.error)throw groupStars.error;
        const directIds=(directStars.data||[]).map(x=>x.message_id),groupIds=(groupStars.data||[]).map(x=>x.message_id);
        const [directMessages,groupMessages]=await Promise.all([
          directIds.length?db.from('madal_messages').select('id,body,created_at,deleted_for_everyone_at').in('id',directIds):Promise.resolve({data:[],error:null}),
          groupIds.length?db.from('madal_chat_group_messages').select('id,body,created_at,deleted_for_everyone_at').in('id',groupIds):Promise.resolve({data:[],error:null})
        ]);
        if(directMessages.error)throw directMessages.error;if(groupMessages.error)throw groupMessages.error;
        const rows=[...(directMessages.data||[]).map(x=>({...x,kind:'Chat'})),...(groupMessages.data||[]).map(x=>({...x,kind:'Group'}))].sort((a,b)=>new Date(b.created_at)-new Date(a.created_at));
        $('nugaalSavedList').innerHTML=rows.map(x=>'<article class="nugaal-saved-item"><small>'+x.kind+' · '+new Date(x.created_at).toLocaleString('en-GB')+'</small><p>'+esc(x.deleted_for_everyone_at?'This message was deleted.':x.body||'Attachment')+'</p></article>').join('')||'<p class="muted">No starred messages yet.</p>';
      }catch(error){$('nugaalSavedList').textContent=error.message||'Saved messages could not be loaded.'}
    });
    $('nugaalSavedClose').addEventListener('click',()=>savedLayer.classList.add('hidden'));
    savedLayer.addEventListener('click',event=>{if(event.target===savedLayer)savedLayer.classList.add('hidden')});
  }

  const topbar=panel.querySelector('.chat-topbar');
  const tools=document.createElement('div');tools.className='nugaal-chat-tools';tools.innerHTML='<input id="nugaalMessageSearch" type="search" placeholder="Search in this chat" aria-label="Search in this chat"><button id="nugaalSearchButton" type="button">Search</button><select id="nugaalDisappearTimer" aria-label="Disappearing messages"><option value="0">Timer off</option><option value="86400">24 hours</option><option value="604800">7 days</option><option value="7776000">90 days</option></select><button id="nugaalTimerSave" type="button">Save</button>';
  if(topbar)topbar.insertAdjacentElement('afterend',tools);
  const status=document.createElement('div');status.id='nugaalChatStatus';status.className='nugaal-chat-status';status.setAttribute('aria-live','polite');tools.insertAdjacentElement('afterend',status);

  async function loadActivePref() {
    await refreshPrefs();
    const d=direct(),g=group(),type=g?'group':'direct',id=g?.id||d?.id;
    if(!id)return;
    $('nugaalDisappearTimer').value=String(getPref(type,id).disappearing_seconds||0);
  }
  $('nugaalTimerSave').addEventListener('click',async()=>{
    const d=direct(),g=group(),type=g?'group':'direct',id=g?.id||d?.id;if(!id)return;
    try{await savePref(type,id,{disappearing_seconds:Number($('nugaalDisappearTimer').value)||0});notify('Disappearing-message timer saved. New messages will use this timer.');}
    catch(error){notify(error.message||'Timer could not be saved.')}
  });

  async function searchMessages() {
    const term=$('nugaalMessageSearch').value.trim();if(!term){notify('Enter a word to search.');return}
    const d=direct(),g=group();if(!d&&!g)return;
    const escaped=term.replace(/[%_]/g,'\\$&');
    let query;
    if(g)query=db.from('madal_chat_group_messages').select('id,group_id,sender_id,body,created_at,expires_at').eq('group_id',g.id).ilike('body','%'+escaped+'%');
    else {
      const uid=me(),peer=d.id;
      query=db.from('madal_messages').select('id,sender_id,recipient_id,body,created_at,expires_at').or('and(sender_id.eq.'+uid+',recipient_id.eq.'+peer+'),and(sender_id.eq.'+peer+',recipient_id.eq.'+uid+')').ilike('body','%'+escaped+'%');
    }
    const {data,error}=await query.order('created_at',{ascending:false}).limit(100);
    if(error)throw error;
    const rows=(data||[]).filter(m=>!m.expires_at||new Date(m.expires_at).getTime()>Date.now());
    searchMode=true;
    list.innerHTML=rows.map(m=>'<button type="button" class="nugaal-search-result" data-search-message="'+esc(m.id)+'"><span>'+esc(m.body||'Attachment')+'</span><small>'+new Date(m.created_at).toLocaleString('en-GB')+'</small></button>').join('')||'<p class="muted">No matching messages.</p>';
  }
  $('nugaalSearchButton').addEventListener('click',()=>searchMessages().catch(e=>notify(e.message||'Search failed.')));
  $('nugaalMessageSearch').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();searchMessages().catch(x=>notify(x.message||'Search failed.'))}});
  list.addEventListener('click',async event=>{
    const mediaButton=event.target.closest('[data-load-chat-media]');
    if(mediaButton){
      mediaButton.disabled=true;mediaButton.textContent='Loading…';
      try{
        const id=mediaButton.dataset.loadChatMedia,kind=mediaButton.dataset.mediaKind;
        const table=kind==='group'?'madal_chat_group_messages':'madal_messages';
        const {data:message,error}=await db.from(table).select('media_path,media_mime_type,body,deleted_for_everyone_at').eq('id',id).maybeSingle();
        if(error)throw error;if(!message||message.deleted_for_everyone_at||!message.media_path)throw new Error('Attachment is no longer available.');
        const bucket=String(message.media_mime_type||'').startsWith('audio/')?'madal-voice-notes':'madal-chat-files';
        const {data:asset,error:assetError}=await db.storage.from(bucket).createSignedUrl(message.media_path,3600);
        if(assetError)throw assetError;
        const mime=String(message.media_mime_type||''),url=asset.signedUrl;
        let node;
        if(mime.startsWith('image/')){node=document.createElement('a');node.href=url;node.target='_blank';node.rel='noopener';const img=document.createElement('img');img.src=url;img.alt='Chat attachment';img.loading='lazy';img.className='chat-attachment-image';node.append(img)}
        else if(mime.startsWith('video/')){node=document.createElement('video');node.controls=true;node.preload='metadata';node.playsInline=true;node.src=url;node.className='chat-attachment-video'}
        else if(mime.startsWith('audio/')){node=document.createElement('audio');node.controls=true;node.preload='none';node.src=url;node.className='message-audio'}
        else{node=document.createElement('a');node.href=url;node.target='_blank';node.rel='noopener';node.className='chat-attachment-file';node.textContent='📎 '+(message.body||'Open file')}
        mediaButton.replaceWith(node);
      }catch(error){mediaButton.disabled=false;mediaButton.textContent='Try again';notify(error.message||'Attachment could not be loaded.')}
      return;
    }
    const result=event.target.closest('[data-search-message]');if(!result)return;
    const id=result.dataset.searchMessage;searchMode=false;
    if(group())await loadGroupConversation();else if(direct())await loadConversation();
    requestAnimationFrame(()=>{const target=list.querySelector('[data-message-id="'+CSS.escape(id)+'"]');if(target)target.scrollIntoView({behavior:'smooth',block:'center'});else notify('This message is older than the loaded chat window. Search result is still available.');});
  });

  function stopTyping() {
    clearTimeout(typingTimer);clearTimeout(typingClearTimer);
    const uid=me(),d=direct(),g=group();
    if(uid&&d)db.from('madal_typing_status').delete().eq('user_id',uid).eq('peer_id',d.id).then(()=>{});
    if(uid&&g)db.from('madal_group_typing_status').delete().eq('user_id',uid).eq('group_id',g.id).then(()=>{});
    status.textContent='';
  }
  async function publishTyping() {
    const uid=me(),d=direct(),g=group();if(!uid||(!d&&!g))return;
    const now=Date.now();if(now-typingLastSent<1800)return;typingLastSent=now;
    try{
      if(d)await db.from('madal_typing_status').upsert({user_id:uid,peer_id:d.id,updated_at:new Date().toISOString()},{onConflict:'user_id,peer_id'});
      if(g)await db.from('madal_group_typing_status').upsert({user_id:uid,group_id:g.id,updated_at:new Date().toISOString()},{onConflict:'group_id,user_id'});
    }catch(error){console.debug('Typing status unavailable:',error.message)}
    clearTimeout(typingClearTimer);typingClearTimer=setTimeout(stopTyping,2800);
  }
  input.addEventListener('input',()=>{clearTimeout(typingTimer);typingTimer=setTimeout(publishTyping,350)});
  input.addEventListener('blur',stopTyping);
  $('messageForm').addEventListener('submit',stopTyping,true);
  $('closeConversation').addEventListener('click',()=>{stopTyping();if(typingChannel){db.removeChannel(typingChannel);typingChannel=null}},true);

  function startTypingWatch() {
    stopTyping();
    if(typingChannel){db.removeChannel(typingChannel);typingChannel=null}
    const uid=me(),d=direct(),g=group();if(!uid||(!d&&!g))return;
    if(d){
      typingChannel=db.channel('nugaal-typing-'+uid+'-'+d.id)
        .on('postgres_changes',{event:'*',schema:'public',table:'madal_typing_status',filter:'peer_id=eq.'+uid},payload=>{
          const row=payload.new||payload.old;
          if(row?.user_id!==d.id)return;
          status.textContent=payload.eventType==='DELETE'||Date.now()-new Date(row.updated_at).getTime()>4500?'': 'typing…';
        }).subscribe();
    }else{
      typingChannel=db.channel('nugaal-group-typing-'+g.id+'-'+uid)
        .on('postgres_changes',{event:'*',schema:'public',table:'madal_group_typing_status',filter:'group_id=eq.'+g.id},payload=>{
          const row=payload.new||payload.old;
          if(row?.user_id===uid)return;
          status.textContent=payload.eventType==='DELETE'||Date.now()-new Date(row.updated_at).getTime()>4500?'':'Someone is typing…';
        }).subscribe();
    }
  }
  const baseOpenDirect=openConversation;
  openConversation=async function(id){await baseOpenDirect(id);await loadActivePref();startTypingWatch()};
  const baseOpenGroup=openChatGroup;
  openChatGroup=async function(id,name){await baseOpenGroup(id,name);await loadActivePref();startTypingWatch()};

  // Group delivery/read receipts. The receipt table is protected by group membership RLS.
  const baseLoadGroup=loadGroupConversation;
  loadGroupConversation=async function(){
    await baseLoadGroup();
    const g=group(),uid=me();if(!g||!uid)return;
    const ids=[...list.querySelectorAll('.message-bubble[data-message-id]')].map(x=>x.dataset.messageId);
    if(!ids.length)return;
    const incoming=[...list.querySelectorAll('.message-bubble[data-message-id]:not(.mine)')].map(x=>x.dataset.messageId);
    if(incoming.length){
      const now=new Date().toISOString(),readEnabled=window.__nugaalReadReceiptsEnabled!==false;
      const rows=incoming.map(message_id=>({message_id,group_id:g.id,user_id:uid,delivered_at:now,read_at:readEnabled?now:null}));
      const {error}=await db.from('madal_group_message_receipts').upsert(rows,{onConflict:'message_id,user_id',ignoreDuplicates:!readEnabled});
      if(error)console.warn('Group delivery receipts:',error.message);
    }
    const {data,error}=await db.from('madal_group_message_receipts').select('message_id,user_id,read_at').in('message_id',ids);
    if(error)return;
    const counts=new Map();
    for(const row of data||[])if(row.read_at)counts.set(row.message_id,(counts.get(row.message_id)||0)+1);
    list.querySelectorAll('.message-bubble.mine[data-message-id]').forEach(b=>{
      const count=counts.get(b.dataset.messageId)||0;
      if(count&&!b.querySelector('.nugaal-status-check')){const small=document.createElement('small');small.className='nugaal-status-check';small.textContent='✓✓ Seen by '+count;b.append(small)}
    });
  };

  // Message notifications are created server-side. This listener shows them only when permission exists.
  async function startNotifications() {
    const uid=me();if(!uid)return;
    if(notificationChannel)await db.removeChannel(notificationChannel);
    notificationChannel=db.channel('nugaal-notifications-'+uid)
      .on('postgres_changes',{event:'INSERT',schema:'public',table:'madal_notifications',filter:'user_id=eq.'+uid},payload=>{
        const row=payload.new;if(!row||document.visibilityState==='visible')return;
        if(row.chat_type&&row.chat_id){
          db.from('madal_chat_preferences').select('muted_until').eq('user_id',uid).eq('chat_type',row.chat_type).eq('chat_id',row.chat_id).maybeSingle().then(({data})=>{
            if(data?.muted_until&&new Date(data.muted_until).getTime()>Date.now())return;
            if(typeof preference==='function'&&!preference('app_alerts',true))return;
            if('Notification' in window&&Notification.permission==='granted'){try{new Notification('Nugaal Secondary Students',{body:row.message||'New message'});}catch(_){}}
          });
        }else if('Notification' in window&&Notification.permission==='granted'){
          try{new Notification('Nugaal Secondary Students',{body:row.message||'New message'});}catch(_){}
        }
      }).subscribe();
  }
  db.auth.onAuthStateChange(()=>{startNotifications().catch(()=>{});refreshPrefs().then(renderInboxPrefs).catch(()=>{});loadUserSettings().catch(()=>{})});
  db.auth.getUser().then(()=>{startNotifications().catch(()=>{});refreshPrefs().then(renderInboxPrefs).catch(()=>{});loadUserSettings().catch(()=>{})});

  async function loadUserSettings(){
    const uid=me();if(!uid)return;
    let {data,error}=await db.from('madal_user_settings').select('read_receipts_enabled,show_online_status,data_saver_enabled').eq('user_id',uid).maybeSingle();
    if(error){console.warn('Privacy settings:',error.message);return}
    if(!data){
      const result=await db.from('madal_user_settings').upsert({user_id:uid,read_receipts_enabled:true,show_online_status:true,data_saver_enabled:false},{onConflict:'user_id'});
      if(result.error)console.warn('Create privacy settings:',result.error.message);
      data={read_receipts_enabled:true,show_online_status:true,data_saver_enabled:false};
    }
    window.__nugaalReadReceiptsEnabled=data.read_receipts_enabled!==false;
    window.__nugaalShowOnlineStatus=data.show_online_status!==false;
    window.__nugaalDataSaverEnabled=data.data_saver_enabled===true;
    const read=$('nugaalReadReceipts'),online=$('nugaalShowOnline'),saver=$('nugaalDataSaver');
    if(read)read.checked=window.__nugaalReadReceiptsEnabled;
    if(online)online.checked=window.__nugaalShowOnlineStatus;
    if(saver)saver.checked=window.__nugaalDataSaverEnabled;
  }
  async function saveUserSettings(){
    const uid=me();if(!uid)return notify('Sign in to save privacy settings.');
    const row={user_id:uid,read_receipts_enabled:$('nugaalReadReceipts').checked,show_online_status:$('nugaalShowOnline').checked,data_saver_enabled:$('nugaalDataSaver').checked,updated_at:new Date().toISOString()};
    const {error}=await db.from('madal_user_settings').upsert(row,{onConflict:'user_id'});
    if(error){notify(error.message||'Settings could not be saved.');return}
    window.__nugaalReadReceiptsEnabled=row.read_receipts_enabled;
    window.__nugaalShowOnlineStatus=row.show_online_status;
    window.__nugaalDataSaverEnabled=row.data_saver_enabled;
    if(typeof savePreference==='function')savePreference('data_saver',row.data_saver_enabled);
    window.dispatchEvent(new Event('nugaal-privacy-settings-updated'));
    notify('Privacy and data settings saved.');
  }
  const settings=document.getElementById('settings');
  if(settings&&!$('nugaalNotificationSettings')){
    const card=document.createElement('div');card.id='nugaalNotificationSettings';card.className='nugaal-settings-card';
    card.innerHTML='<strong>Message notifications</strong><p class="muted">Allow notifications while the app is open or running in the background where your device supports them.</p><button type="button" id="nugaalEnableNotifications">Enable notifications</button><p id="nugaalNotificationState" class="muted small"></p>';
    settings.append(card);
    const privacy=document.createElement('div');privacy.id='nugaalPrivacyDataSettings';privacy.className='nugaal-settings-card';
    privacy.innerHTML='<strong>Privacy and data</strong><label class="nugaal-setting-row"><span>Read receipts</span><input id="nugaalReadReceipts" type="checkbox" checked></label><label class="nugaal-setting-row"><span>Show online status</span><input id="nugaalShowOnline" type="checkbox" checked></label><label class="nugaal-setting-row"><span>Data saver</span><input id="nugaalDataSaver" type="checkbox"></label><button type="button" id="nugaalSavePrivacy">Save settings</button><button type="button" id="nugaalStorageCheck">Check storage usage</button><p id="nugaalStorageUsage" class="muted small" aria-live="polite">Storage usage has not been checked.</p>';
    settings.append(privacy);
    ['nugaalReadReceipts','nugaalShowOnline','nugaalDataSaver'].forEach(id=>$(id).addEventListener('change',()=>{if(me())saveUserSettings().catch(e=>notify(e.message||'Settings could not be saved.'))}));
    $('nugaalSavePrivacy').addEventListener('click',()=>saveUserSettings().catch(e=>notify(e.message||'Settings could not be saved.')));
    $('nugaalStorageCheck').addEventListener('click',async()=>{
      const uid=me(),label=$('nugaalStorageUsage');if(!uid){label.textContent='Sign in to check storage usage.';return}
      label.textContent='Checking your uploaded chat files…';
      try{
        let total=0,count=0;
        for(const bucket of ['madal-chat-files','madal-voice-notes']){
          let offset=0;
          while(true){
            const {data,error}=await db.storage.from(bucket).list(uid+'/messages',{limit:100,offset});
            if(error)throw error;
            for(const item of data||[]){if(item.id){count++;total+=Number(item.metadata?.size||0)}}
            if(!data||data.length<100)break;
            offset+=data.length;
          }
        }
        const size=total<1024*1024?(total/1024).toFixed(1)+' KB':(total/1024/1024).toFixed(2)+' MB';
        label.textContent=count+' files · '+size+' of your sent chat attachments and voice notes.';
      }catch(error){label.textContent=error.message||'Storage usage could not be checked.'}
    });
    const state=$('nugaalNotificationState');
    const refresh=()=>{state.textContent=('Notification' in window)?'Permission: '+Notification.permission:'Notifications are not supported in this browser.'};
    refresh();
    $('nugaalEnableNotifications').addEventListener('click',async()=>{
      if(!('Notification' in window)){notify('This device does not support browser notifications.');return}
      const permission=await Notification.requestPermission();refresh();
      notify(permission==='granted'?'Notifications enabled.':'Notification permission was not granted.');
    });
  }
  renderInboxPrefs().catch(()=>{});
})();