(() => {
  const panel=document.getElementById("conversationPanel");
  const form=panel?.querySelector("#messageForm");
  const input=document.getElementById("messageBody");
  if(!panel||!form||!input)return;
  const style=document.createElement("style");
  style.textContent=`
    #nugaalChatEmojiTools{display:flex;gap:5px;align-items:center;position:relative}
    #nugaalChatEmojiTools>button{width:38px;height:38px;flex:0 0 38px;border:0;border-radius:50%;background:#2a3942;color:#e9edef;font-size:20px}
    #nugaalEmojiPicker{position:absolute;left:0;bottom:48px;z-index:120;display:none;width:min(290px,82vw);max-height:250px;overflow:auto;padding:10px;border:1px solid #40535c;border-radius:14px;background:#17232a;box-shadow:0 12px 30px #0009}
    #nugaalEmojiPicker.open{display:block}
    #nugaalEmojiPicker h4{margin:4px 0 8px;font-size:12px;color:#aebdc4}
    #nugaalEmojiPicker .emoji-grid{display:grid;grid-template-columns:repeat(6,1fr);gap:5px}
    #nugaalEmojiPicker .emoji-grid button{min-height:38px;border:0;border-radius:9px;background:#263840;color:#fff;font-size:23px}
    #nugaalEmojiPicker .emoji-grid button:active{background:#00a884}
  `;
  document.head.append(style);
  const tools=document.createElement("div");
  tools.id="nugaalChatEmojiTools";
  tools.innerHTML='<button type="button" id="nugaalStickers" aria-label="Stickers" title="Stickers">☺</button><button type="button" id="nugaalFlags" aria-label="Calamo" title="Calamo">🌍</button><div id="nugaalEmojiPicker" role="dialog" aria-label="Stickers iyo calamo"></div>';
  const attach=document.getElementById("chatAttachmentButton");
  form.insertBefore(tools,attach||form.firstChild);
  const picker=document.getElementById("nugaalEmojiPicker");
  const stickerSet=["😀","😂","🥰","😍","😎","😭","😅","🤣","🥳","🤝","👏","🙏","❤️","💚","🔥","⭐","🎉","💯","👍","👎","🙌","🤔","😴","💪"];
  const flagSet=["🇸🇴","🇩🇯","🇪🇹","🇰🇪","🇺🇬","🇹🇿","🇸🇸","🇸🇩","🇾🇪","🇸🇦","🇦🇪","🇶🇦","🇹🇷","🇵🇸","🇬🇧","🇺🇸","🇨🇦","🇩🇪","🇫🇷","🇮🇹","🇪🇸","🇳🇬","🇪🇬","🇲🇦"];
  function render(title,items){
    picker.innerHTML='<h4>'+title+'</h4><div class="emoji-grid">'+items.map((emoji,i)=>'<button type="button" data-chat-emoji="'+i+'" aria-label="'+title+' '+(i+1)+'">'+emoji+'</button>').join('')+'</div>';
    picker.dataset.items=JSON.stringify(items);
    picker.classList.add("open");
  }
  document.getElementById("nugaalStickers").addEventListener("click",()=>render("Stickers",stickerSet));
  document.getElementById("nugaalFlags").addEventListener("click",()=>render("Calamada",flagSet));
  picker.addEventListener("click",event=>{
    const button=event.target.closest("[data-chat-emoji]");if(!button)return;
    const items=JSON.parse(picker.dataset.items||"[]"),emoji=items[Number(button.dataset.chatEmoji)];
    if(!emoji)return;
    input.value=(input.value?input.value+" ":"")+emoji;
    input.focus();input.dispatchEvent(new Event("input",{bubbles:true}));
    picker.classList.remove("open");
  });
  document.addEventListener("click",event=>{if(!tools.contains(event.target))picker.classList.remove("open")});
  input.addEventListener("focus",()=>picker.classList.remove("open"));
})();