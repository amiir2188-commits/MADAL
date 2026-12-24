(() => {
  const db = window.gogolSupabase;
  const panel = document.getElementById('conversationPanel');
  const list = document.getElementById('messageList');
  const input = document.getElementById('messageBody');
  if (!db || !panel || !list || !input) return;
  let userId = null;
  const style = document.createElement('style');
  style.textContent = `
    .nugaal-message-tools{display:flex;flex-wrap:wrap;gap:5px;margin-top:7px}
    .nugaal-message-tools button{border:1px solid #303a3d;border-radius:9px;background:#101719;color:#dce5e8;padding:5px 8px;font-size:11px}
    .nugaal-message-tools button:active{background:#075e54}
    .nugaal-message-reaction{display:inline-block;margin:5px 4px 0 0;padding:3px 7px;border-radius:12px;background:#203a36;color:#d9fdd3;font-size:12px}
    .message-bubble[data-message-kind]{position:relative}
  `;
  document.head.append(style);
  const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const notify = message => {
    if (typeof window.notice === 'function') window.notice(message);
    else console.info(message);
  };
  async function decorate() {
    if (!userId) return;
    const bubbles = [...list.querySelectorAll('.message-bubble[data-message-id][data-message-kind]')];
    for (const bubble of bubbles) {
      if (bubble.dataset.actionsReady === '1') continue;
      bubble.dataset.actionsReady = '1';
      const id = bubble.dataset.messageId;
      const kind = bubble.dataset.messageKind;
      const mine = bubble.classList.contains('mine');
      if(bubble.dataset.deletedForEveryone==='true') continue;
      const tools = document.createElement('div');
      tools.className = 'nugaal-message-tools';
      const actions = [
        ['reply','Reply'],
        ['forward','Forward'],
        ['star','☆ Star'],
        ['react','React'],
        ['copy','Copy']
      ];
      if (mine) actions.splice(2,0,['edit','Edit'],['delete','Delete for everyone']);
      for (const [action,label] of actions) {
        const button = document.createElement('button');
        button.type = 'button';
        button.dataset.messageAction = action;
        button.textContent = label;
        tools.append(button);
      }
      bubble.append(tools);
      const replyId=bubble.dataset.replyToId;
      if(replyId&&!bubble.querySelector('.nugaal-reply-quote')){
        const sourceTable=kind==='group'?'madal_chat_group_messages':'madal_messages';
        const {data:parent}=await db.from(sourceTable).select('body,deleted_for_everyone_at').eq('id',replyId).maybeSingle();
        if(parent){
          const quote=document.createElement('div');quote.className='nugaal-reply-quote';
          quote.textContent=parent.deleted_for_everyone_at?'Message deleted':(parent.body||'Attachment');
          bubble.insertBefore(quote,tools);
        }
      }
      const table = kind === 'group' ? 'madal_group_message_reactions' : 'madal_message_reactions';
      let query = db.from(table).select('emoji,user_id').eq('message_id',id);
      const {data} = await query;
      if (data?.length) {
        const reactions = document.createElement('div');
        reactions.className = 'nugaal-reactions';
        for (const item of data) {
          const chip = document.createElement('span');
          chip.className = 'nugaal-message-reaction';
          chip.textContent = item.emoji;
          reactions.append(chip);
        }
        bubble.append(reactions);
      }
    }
  }
  const observer = new MutationObserver(() => { decorate().catch(error => console.warn('Message actions:',error)); });
  observer.observe(list,{childList:true,subtree:true});
  db.auth.getUser().then(({data}) => { userId=data.user?.id||null; decorate(); });
  db.auth.onAuthStateChange((_event,session)=>{userId=session?.user?.id||null;decorate();});
  list.addEventListener('click', async event => {
    const button = event.target.closest('[data-message-action]');
    if (!button || !userId) return;
    const bubble = button.closest('.message-bubble');
    const id = bubble?.dataset.messageId;
    const kind = bubble?.dataset.messageKind;
    if (!id || !kind) return;
    const action = button.dataset.messageAction;
    button.disabled = true;
    try {
      if (action === 'reply') {
        input.dataset.replyToId = id;
        input.placeholder = 'Replying to selected message…';
        input.focus();
        notify('Reply selected. Write your reply.');
      } else if (action === 'edit') {
        if (!bubble.classList.contains('mine')) return;
        const paragraph = bubble.querySelector('p');
        if (!paragraph) { notify('Only text messages can be edited here.'); return; }
        const updated = prompt('Edit message',paragraph.textContent||'');
        if (updated === null || !updated.trim()) return;
        const rpc = kind === 'group' ? 'madal_edit_group_message' : 'madal_edit_direct_message';
        const {data,error} = await db.rpc(rpc,{p_message_id:id,p_body:updated.trim()});
        if (error) throw error;
        if (data !== true) throw new Error('Message could not be edited.');
        paragraph.textContent = updated.trim();
        const stamp = bubble.querySelector('small');
        if (stamp && !stamp.textContent.includes('edited')) stamp.textContent += ' · edited';
        notify('Message updated.');
      } else if (action === 'copy') {
        const text = bubble.querySelector('p')?.textContent || '';
        if (!text) throw new Error('There is no text to copy.');
        await navigator.clipboard.writeText(text);
        notify('Message copied.');
      } else if (action === 'delete') {
        if (!bubble.classList.contains('mine')) return;
        if (!window.confirm('Delete this message for everyone?')) return;
        const table = kind === 'group' ? 'madal_chat_group_messages' : 'madal_messages';
        const {error} = await db.from(table).update({body:'This message was deleted.',deleted_for_everyone_at:new Date().toISOString()}).eq('id',id).eq('sender_id',userId);
        if (error) throw error;
        bubble.dataset.deletedForEveryone='true';
        bubble.querySelectorAll('p,a,video,audio,.nugaal-message-tools,.nugaal-reactions,.nugaal-message-reaction,.message-copy').forEach(node=>node.remove());
        const deleted=document.createElement('p');deleted.className='nugaal-message-deleted';deleted.textContent='This message was deleted.';bubble.insertBefore(deleted,bubble.querySelector('.nugaal-message-tools'));
        notify('Message deleted for everyone.');
      } else if (action === 'star') {
        const table = kind === 'group' ? 'madal_starred_group_messages' : 'madal_starred_messages';
        let q = db.from(table).select('message_id').eq('user_id',userId).eq('message_id',id);
        const {data,error} = await q.maybeSingle();
        if (error) throw error;
        if (data) {
          const result = await db.from(table).delete().eq('user_id',userId).eq('message_id',id);
          if (result.error) throw result.error;
          button.textContent='☆ Star';
          notify('Removed from starred messages.');
        } else {
          const row = kind === 'group'
            ? {user_id:userId,message_id:id,group_id:panel.dataset.groupId}
            : {user_id:userId,message_id:id};
          const result = await db.from(table).insert(row);
          if (result.error) throw result.error;
          button.textContent='★ Starred';
          notify('Message starred.');
        }
      } else if (action === 'react') {
        const emoji = prompt('Enter one emoji reaction','👍');
        if (!emoji || !emoji.trim()) return;
        const table = kind === 'group' ? 'madal_group_message_reactions' : 'madal_message_reactions';
        const row = kind === 'group'
          ? {message_id:id,group_id:panel.dataset.groupId,user_id:userId,emoji:emoji.trim()}
          : {message_id:id,user_id:userId,emoji:emoji.trim()};
        const {error} = await db.from(table).upsert(row,{onConflict:'message_id,user_id,emoji',ignoreDuplicates:true});
        if (error) throw error;
        const chip = document.createElement('span');
        chip.className='nugaal-message-reaction';
        chip.textContent=emoji.trim();
        bubble.append(chip);
        notify('Reaction added.');
      } else if (action === 'forward') {
        const username = prompt('Forward to username');
        if (!username?.trim()) return;
        const {data:profile,error:profileError} = await db.from('madal_profiles').select('id,username').eq('username',username.trim().replace(/^@/,'')).maybeSingle();
        if (profileError) throw profileError;
        if (!profile) throw new Error('User not found.');
        const sourceTable=kind==='group'?'madal_chat_group_messages':'madal_messages';
        const {data:source,error:sourceError}=await db.from(sourceTable).select('body,media_path,media_mime_type').eq('id',id).maybeSingle();
        if(sourceError)throw sourceError;
        if(!source)throw new Error('The original message is no longer available.');
        let copiedPath=null;
        const row={sender_id:userId,recipient_id:profile.id,body:source.body||'',forwarded_from_id:kind==='direct'?id:null};
        if(source.media_path){
          const bucket=String(source.media_mime_type||'').startsWith('audio/')?'madal-voice-notes':'madal-chat-files';
          const filename=String(source.media_path).split('/').pop().replace(/[^a-zA-Z0-9._-]/g,'_');
          copiedPath=userId+'/messages/'+Date.now()+'-forwarded-'+filename;
          const {error:copyError}=await db.storage.from(bucket).copy(source.media_path,copiedPath);
          if(copyError)throw copyError;
          row.media_path=copiedPath;row.media_mime_type=source.media_mime_type;
        }
        const {error}=await db.from('madal_messages').insert(row);
        if(error){if(copiedPath){const bucket=String(source.media_mime_type||'').startsWith('audio/')?'madal-voice-notes':'madal-chat-files';await db.storage.from(bucket).remove([copiedPath]).catch(()=>{})}throw error}
        notify('Message forwarded.');
      }
    } catch(error) {
      notify(error.message || 'That action could not be completed.');
    } finally {
      button.disabled=false;
    }
  });
})();