(function(){
  var activeMessage=null, pendingDeleteMessage=null, holdTimer=null, startPoint=null;
  function closeMessageActions(){
    var old=document.querySelector('.message-actions-backdrop');
    if(old) old.remove();
    if(activeMessage)activeMessage.classList.remove('lini-message-lifted');
    activeMessage=null;
  }
  function showDeleteDialog(){
    var old=document.getElementById('liniDeleteConfirm');if(old)old.remove();
    var overlay=document.createElement('div');overlay.id='liniDeleteConfirm';overlay.className='lini-confirm-backdrop';
    overlay.innerHTML='<div class="lini-confirm-card" role="dialog" aria-modal="true" aria-labelledby="liniDeleteTitle"><div class="lini-confirm-mark">×</div><div class="lini-confirm-title" id="liniDeleteTitle">Удалить у всех?</div><div class="lini-confirm-copy">Сообщение исчезнет из переписки у тебя и у собеседника.</div><div class="lini-confirm-buttons"><button type="button" class="lini-confirm-cancel">Отмена</button><button type="button" class="lini-confirm-danger">Удалить</button></div></div>';
    document.body.appendChild(overlay);
    overlay.addEventListener('click',function(e){
      if(e.target===overlay||e.target.closest('.lini-confirm-cancel')){overlay.remove();pendingDeleteMessage=null;return;}
      if(e.target.closest('.lini-confirm-danger')){overlay.remove();deleteMessage('everyone',true);}
    });
  }
  function showDeleteError(message){
    var old=document.getElementById('liniDeleteError');if(old)old.remove();
    var overlay=document.createElement('div');overlay.id='liniDeleteError';overlay.className='lini-confirm-backdrop';
    overlay.innerHTML='<div class="lini-confirm-card" role="alertdialog" aria-modal="true"><div class="lini-confirm-mark">!</div><div class="lini-confirm-title">Не удалось удалить</div><div class="lini-confirm-copy"></div><div class="lini-confirm-buttons"><button type="button" class="lini-confirm-primary">Закрыть</button></div></div>';
    overlay.querySelector('.lini-confirm-copy').textContent=message;
    overlay.querySelector('.lini-confirm-primary').addEventListener('click',function(){overlay.remove();});
    overlay.addEventListener('click',function(e){if(e.target===overlay)overlay.remove();});
    document.body.appendChild(overlay);
  }
  function captureDeleteScroll(excludedBubble){
    var box=document.getElementById('messages');if(!box)return null;
    var boxRect=box.getBoundingClientRect(),items=box.querySelectorAll('.bubble[data-message-id]'),anchor=null,offset=0;
    for(var i=0;i<items.length;i++){
      if(items[i]===excludedBubble)continue;
      var rect=items[i].getBoundingClientRect();
      if(rect.bottom>boxRect.top+2){anchor=items[i];offset=rect.top-boxRect.top;break;}
    }
    return {box:box,top:box.scrollTop,anchorId:anchor&&anchor.dataset.messageId,offset:offset};
  }
  function restoreDeleteScroll(saved){
    if(!saved||!saved.box||!saved.box.isConnected)return;
    function restore(){
      var box=saved.box;if(!box.isConnected)return;
      if(saved.anchorId){
        var anchor=box.querySelector('.bubble[data-message-id="'+saved.anchorId+'"]');
        if(anchor){box.scrollTop+=anchor.getBoundingClientRect().top-box.getBoundingClientRect().top-saved.offset;return;}
      }
      box.scrollTop=saved.top;
    }
    requestAnimationFrame(function(){restore();requestAnimationFrame(restore);setTimeout(restore,100);});
  }
  function deleteMessage(mode,confirmed){
    var bubble=activeMessage||pendingDeleteMessage;
    if(!bubble) return;
    var messageId=bubble.dataset.messageId,chatId=bubble.dataset.chatId||(window.liniGetActiveChatId&&window.liniGetActiveChatId());
    if(mode==='everyone'){
      if(!confirmed){pendingDeleteMessage=bubble;closeMessageActions();showDeleteDialog();return;}
      if(!messageId||!chatId||typeof window.liniDeleteMessageForEveryone!=='function'){showDeleteError('Не удалось определить сообщение или чат.');return;}
      var actionButtons=document.querySelectorAll('.message-actions [data-action]');actionButtons.forEach(function(button){button.disabled=true;});
      var savedScroll=captureDeleteScroll(bubble),parent=bubble.parentNode,next=bubble.nextSibling;
      // Hide immediately so media-heavy messages do not remain on screen while Firestore updates.
      bubble.remove();
      pendingDeleteMessage=null;closeMessageActions();restoreDeleteScroll(savedScroll);
      window.liniDeleteMessageForEveryone(messageId,chatId).catch(async function(err){
        // A listener/cache error can happen after the server has already accepted the delete.
        try{
          var collection=window.liniMessageCollection&&window.liniMessageCollection(chatId);
          var latest=collection?await collection.doc(messageId).get({source:'server'}):null;
          var data=latest&&latest.exists?latest.data()||{}:{};
          if(data.text==='__LINI_DELETED_FOR_EVERYONE__'||data.type==='deleted')return;
        }catch(checkError){}
        if(parent&&parent.isConnected&&!bubble.isConnected)parent.insertBefore(bubble,next&&next.parentNode===parent?next:null);
        showDeleteError(err.message||'Проверь подключение и попробуй ещё раз.');
      });
      return;
    }
    if(!messageId||!chatId||typeof window.liniHideMessageForMe!=='function'){alert('Не удалось сохранить удаление.');return;}
    window.liniHideMessageForMe(messageId,chatId).then(function(){bubble.remove();closeMessageActions();}).catch(function(err){alert(err.message||'Не удалось удалить у меня.');});
    closeMessageActions();
  }
  function showMessageActions(message){
    closeMessageActions();
    if(!message||message.dataset.messageType==='deleted')return;
    activeMessage=message;
    activeMessage.classList.add('lini-message-lifted');
    var overlay=document.createElement('div');
    overlay.className='message-actions-backdrop';
    overlay.innerHTML='<div class="message-actions" role="dialog" aria-label="Действия с сообщением">'+
      '<div class="message-actions-handle"></div>'+
      '<div class="message-reaction-picker" aria-label="Выбрать реакцию">'+
      '<button type="button" data-reaction="❤️" aria-label="Сердце">❤️</button>'+
      '<button type="button" data-reaction="😎" aria-label="Круто">😎</button>'+
      '<button type="button" data-reaction="👍" aria-label="Нравится">👍</button>'+
      '<button type="button" data-reaction="🔥" aria-label="Огонь">🔥</button>'+
      '</div>'+
      '<div class="message-actions-heading">ДЕЙСТВИЯ С СООБЩЕНИЕМ</div>'+
      '<button class="message-action" data-action="reply"><span class="message-action-icon reply-action-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 14 4 9l5-5M4 9h9a7 7 0 0 1 7 7v3" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg></span><span>Ответить</span></button>'+
      '<button class="message-action" data-action="pin"><span class="message-action-icon">⌖</span><span>Закрепить / открепить</span></button>'+
      (message.classList.contains('mine') && message.dataset.messageId && message.dataset.messageType==='text' ? '<button class="message-action" data-action="edit"><span class="message-action-icon">✎</span><span>Редактировать</span></button>' : '')+
      '<button class="message-action" data-action="forward"><span class="message-action-icon">↗</span><span>Переслать</span></button>'+
      '<button class="message-action" data-action="copy"><span class="message-action-icon">⌑</span><span>Копировать</span></button>'+
      '<div class="message-action-divider"></div>'+
      '<button class="message-action" data-action="mine"><span class="message-action-icon">×</span><span>Удалить у меня</span></button>'+
      (message.classList.contains('mine') && !(window.liniIsSavedChat&&window.liniIsSavedChat(window.liniGetActiveChatId&&window.liniGetActiveChatId())) ? '<button class="message-action danger" data-action="everyone"><span class="message-action-icon">⌫</span><span>Удалить у всех</span></button>' : '')+'</div>';
    overlay.addEventListener('click',function(e){
      if(e.target===overlay){closeMessageActions();return;}
      var reaction=e.target.closest('[data-reaction]');
      if(reaction){
        var reactionMessageId=activeMessage&&activeMessage.dataset.messageId;
        var reactionEmoji=reaction.dataset.reaction;
        var reactionRect=reaction.getBoundingClientRect();
        var reactionOrigin={left:reactionRect.left,top:reactionRect.top,width:reactionRect.width,height:reactionRect.height};
        if(window.liniToggleReaction)Promise.resolve(window.liniToggleReaction(reactionMessageId,reactionEmoji)).then(function(saved){
          if(saved&&window.liniAnimateReactionAfterSave)window.liniAnimateReactionAfterSave(reactionMessageId,reactionEmoji,reactionOrigin);
        });
        closeMessageActions();
        return;
      }
      var action=e.target.closest('[data-action]');
      if(!action) return;
      if(action.dataset.action==='reply'){
        var bubble=activeMessage;
        if(typeof window.liniReplyToMessage==='function')window.liniReplyToMessage(bubble);
        closeMessageActions();
      }else if(action.dataset.action==='pin'){
        var bubble=activeMessage;closeMessageActions();if(window.liniPinMessage)window.liniPinMessage(bubble.dataset.messageId).catch(function(err){alert('Не удалось закрепить: '+err.message);});
      }else if(action.dataset.action==='edit'){
        var bubble=activeMessage;
        var current=(bubble.dataset.messageText||'').trim();
        closeMessageActions();
        if(typeof window.liniShowEditDialog==='function')window.liniShowEditDialog(bubble.dataset.messageId,current);
      }else if(action.dataset.action==='forward'){
        var bubble=activeMessage,sourceChatId=document.getElementById('chatScreen').dataset.chatId,messageId=bubble.dataset.messageId;
        closeMessageActions();showForwardPicker(messageId,sourceChatId,bubble);
      }else if(action.dataset.action==='copy'){
        var text=(activeMessage.innerText||'').replace(/\\s*(сейчас|\\d{1,2}:\\d{2})\\s*$/,'').trim();
        if(navigator.clipboard && navigator.clipboard.writeText){
          navigator.clipboard.writeText(text).catch(function(){});
        }else{
          var temp=document.createElement('textarea');temp.value=text;document.body.appendChild(temp);
          temp.select();try{document.execCommand('copy')}catch(err){}temp.remove();
        }
        closeMessageActions();
      }else if(action.dataset.action==='mine' || action.dataset.action==='everyone'){
        deleteMessage(action.dataset.action);
      }
    });
    document.body.appendChild(overlay);
    enableMessageSheetSwipe(overlay);
  }
  function showForwardPicker(messageId,sourceChatId,sourceBubble){
    var old=document.getElementById('liniForwardPicker');if(old)old.remove();
    var overlay=document.createElement('div');overlay.id='liniForwardPicker';overlay.className='message-actions-backdrop';
    var panel=document.createElement('section');panel.className='message-actions';panel.style.maxHeight='min(72vh,620px)';panel.style.display='flex';panel.style.flexDirection='column';
    var heading=document.createElement('div');heading.className='message-actions-heading';heading.textContent='ПЕРЕСЛАТЬ В ЧАТ';
    var handle=document.createElement('div');handle.className='message-actions-handle';
    var list=document.createElement('div');list.style.cssText='overflow-y:auto;min-height:80px;padding:0 2px;';
    var sourceImages=sourceBubble?Array.from(sourceBubble.querySelectorAll('img.lini-message-image')).map(function(img){return {url:img.currentSrc||img.src,width:Number(img.dataset.imageWidth)||img.naturalWidth||0,height:Number(img.dataset.imageHeight)||img.naturalHeight||0,fileName:img.dataset.fileName||'photo'};}):[];
    var sourceImage=sourceImages[0]||null;
    var sourceHint=sourceBubble?{messageId:messageId,senderId:sourceBubble.dataset.senderId||'',type:sourceBubble.dataset.messageType||'text',text:sourceBubble.dataset.messageText||'',imageUrl:sourceImage?sourceImage.url:'',images:sourceImages}:null;
    var rows=document.querySelectorAll('#chatList .chat[data-chat-id]');
    rows.forEach(function(row){var targetId=row.dataset.chatId;if(!targetId)return;var button=document.createElement('button');button.type='button';button.className='message-action';var isSaved=targetId.indexOf('__lini_saved__')===0;var icon=document.createElement('span');icon.className='message-action-icon';icon.textContent=isSaved?'★':'↗';var label=document.createElement('span');label.textContent=row.querySelector('.chat-name')?row.querySelector('.chat-name').textContent:'Чат';button.append(icon,label);button.addEventListener('click',function(){button.disabled=true;label.textContent=isSaved?'Сохраняем…':'Отправляем…';window.liniForwardMessage(messageId,sourceChatId,targetId,sourceHint).then(function(){overlay.remove();}).catch(function(err){button.disabled=false;label.textContent='Не удалось: '+(err.message||err);});});list.appendChild(button);});
    if(!rows.length){var empty=document.createElement('div');empty.className='empty';empty.textContent='Нет доступных чатов для пересылки.';list.appendChild(empty);}
    panel.append(handle,heading,list);overlay.appendChild(panel);overlay.addEventListener('click',function(e){if(e.target===overlay)overlay.remove();});document.body.appendChild(overlay);enableMessageSheetSwipe(overlay);
  }
  function enableMessageSheetSwipe(overlay){
    var panel=overlay.querySelector('.message-actions');
    var handle=overlay.querySelector('.message-actions-handle');
    if(!panel||!handle)return;
    var startY=0,lastY=0,dragging=false,pointerId=null;
    function down(e){
      if(e.pointerType==='mouse'&&e.button!==0)return;
      startY=lastY=e.clientY;dragging=true;pointerId=e.pointerId;
      panel.style.transition='none';
      try{handle.setPointerCapture(pointerId);}catch(err){}
      e.preventDefault();
    }
    function move(e){
      if(!dragging||e.pointerId!==pointerId)return;
      lastY=e.clientY;
      panel.style.transform='translate3d(0,'+Math.max(0,lastY-startY)+'px,0)';
      e.preventDefault();
    }
    function finish(e){
      if(!dragging||e.pointerId!==pointerId)return;
      dragging=false;pointerId=null;
      var distance=lastY-startY;
      panel.style.transition='transform .22s ease';
      if(distance>75){
        panel.style.transform='translate3d(0,120%,0)';
        overlay.style.transition='opacity .18s ease';
        overlay.style.opacity='0';
        setTimeout(function(){closeMessageActions();},180);
      }else{
        panel.style.transform='';
        setTimeout(function(){panel.style.transition='';},230);
      }
    }
    handle.style.touchAction='none';
    handle.style.minHeight='30px';
    handle.style.padding='10px 0';
    handle.style.boxSizing='content-box';
    handle.addEventListener('pointerdown',down);
    handle.addEventListener('pointermove',move);
    handle.addEventListener('pointerup',finish);
    handle.addEventListener('pointercancel',finish);
  }
  var lastTapTarget=null,lastTapAt=0,lastTapX=0,lastTapY=0,lastTouchReactionAt=0,suppressMessageActionsUntil=0;
  function quickHeart(bubble,origin){
    if(!bubble||!bubble.dataset.messageId||bubble.dataset.messageType==='deleted')return;
    var messageId=bubble.dataset.messageId;
    if(window.liniToggleReaction)Promise.resolve(window.liniToggleReaction(messageId,'❤️')).then(function(saved){
      if(saved&&window.liniAnimateReactionAfterSave)window.liniAnimateReactionAfterSave(messageId,'❤️',origin);
    });
    if(navigator.vibrate)navigator.vibrate(8);
  }
  document.addEventListener('dblclick',function(e){
    var bubble=e.target.closest('#messages .bubble[data-message-id]');
    if(!bubble||e.target.closest('button,a,input,textarea,[contenteditable="true"]'))return;
    suppressMessageActionsUntil=Date.now()+1000;
    if(Date.now()-lastTouchReactionAt<650){e.preventDefault();e.stopPropagation();return;}
    e.preventDefault();e.stopPropagation();quickHeart(bubble,{left:e.clientX-24,top:e.clientY-24,width:48,height:48});
  },true);
  document.addEventListener('touchend',function(e){
    if(!e.changedTouches||e.changedTouches.length!==1)return;
    var touch=e.changedTouches[0],bubble=e.target.closest&&e.target.closest('#messages .bubble[data-message-id]');
    if(!bubble||e.target.closest('button,a,input,textarea,[contenteditable="true"]')){lastTapTarget=null;return;}
    var now=Date.now(),closeTap=lastTapTarget===bubble&&now-lastTapAt<340&&Math.abs(touch.clientX-lastTapX)<32&&Math.abs(touch.clientY-lastTapY)<32;
    lastTapTarget=bubble;lastTapAt=now;lastTapX=touch.clientX;lastTapY=touch.clientY;
    if(closeTap){lastTapTarget=null;lastTouchReactionAt=now;suppressMessageActionsUntil=now+1000;if(holdTimer){clearTimeout(holdTimer);holdTimer=null;}e.preventDefault();e.stopPropagation();quickHeart(bubble,{left:touch.clientX-24,top:touch.clientY-24,width:48,height:48});}
  },{capture:true,passive:false});
  document.addEventListener('contextmenu',function(e){
    var bubble=e.target.closest('#messages .bubble');
    if(bubble){e.preventDefault();e.stopPropagation();if(Date.now()<suppressMessageActionsUntil)return;showMessageActions(bubble);}
  },true);
  document.addEventListener('touchstart',function(e){
    var target=e.target;
    var bubble=target.closest&&target.closest('#messages .bubble');
    if(!bubble || e.touches.length!==1 || target.closest('button,a,input,textarea,select,[contenteditable="true"],video,audio,.lini-video-message-player,.lini-message-image')) {
      if(holdTimer){clearTimeout(holdTimer);holdTimer=null;}
      startPoint=null;lastTapTarget=null;
      return;
    }
    if(holdTimer){clearTimeout(holdTimer);holdTimer=null;}
    startPoint={x:e.touches[0].clientX,y:e.touches[0].clientY,bubble:bubble,moved:false};
    holdTimer=setTimeout(function(){
      holdTimer=null;
      if(!startPoint||startPoint.moved||!bubble.isConnected)return;
      lastTapTarget=null;
      if(navigator.vibrate) navigator.vibrate(12);
      showMessageActions(bubble);
    },520);
  },{passive:true});
  document.addEventListener('touchmove',function(e){
    if(!startPoint||!e.touches.length)return;
    var dx=e.touches[0].clientX-startPoint.x,dy=e.touches[0].clientY-startPoint.y;
    if(Math.abs(dx)>12 || Math.abs(dy)>12){
      startPoint.moved=true;
      lastTapTarget=null;
      if(holdTimer){clearTimeout(holdTimer);holdTimer=null;}
    }
  },{passive:true});
  ['touchend','touchcancel'].forEach(function(type){
    document.addEventListener(type,function(){if(holdTimer){clearTimeout(holdTimer);holdTimer=null;}startPoint=null;},{passive:true});
  });
})();
