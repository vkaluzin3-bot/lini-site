(function(){
  var uid=null,activeChatId=null,activeOther=null,messageUnsub=null,chatsUnsub=null,chatStateUnsub=null,activeChatState=null,secondaryListenersTimer=null,chatListCursorDoc=null,chatListHasMore=false,chatListLoadingMore=false,chatListPagingStarted=false;
  window.liniGetActiveChatId=function(){return activeChatId;};

  window.liniGetActiveOtherId=function(){return activeOther;};
  window.liniGetActiveChatState=function(){return activeChatState||{};};
  window.liniCloseChatState=function(){chatInitialLoading=false;chatStateServerReady=false;chatMessagesServerReady=false;if(chatLoadRetryTimer){clearTimeout(chatLoadRetryTimer);chatLoadRetryTimer=null;}if(chatLoadIndicatorTimer){clearTimeout(chatLoadIndicatorTimer);chatLoadIndicatorTimer=null;}if(chatLoadServerWatchdogTimer){clearTimeout(chatLoadServerWatchdogTimer);chatLoadServerWatchdogTimer=null;}if(chatStateUnsub){chatStateUnsub();chatStateUnsub=null;}if(messageUnsub){messageUnsub();messageUnsub=null;}clearHistoryPageListeners();messageBubbleMap=Object.create(null);activeChatState=null;lastMessageReceiptSignature=null;var pin=el('liniPinnedMessage');if(pin)pin.remove();};
  window.liniRetryActiveChat=function(){if(activeChatId&&activeOther){var id=activeChatId,other=activeOther,name=el('chatTitle').textContent||'Диалог';openRealChat(id,other,name,true);}};
  var chatLoadRetryTimer=null,chatLoadIndicatorTimer=null,chatLoadServerWatchdogTimer=null,chatLoadRetryCount=0,chatInitialLoading=false,chatStateServerReady=false,chatMessagesServerReady=false;var db=null,auth=null,messageBubbleMap=Object.create(null),activeReceiptCache={deliveredMs:0,readMs:0},lastMessageReceiptSignature=null,lastPinnedMessageSignature=null,profileUnsubs={},profileCache={},chatRows=[],hiddenChatIds=Object.create(null),hiddenUnsub=null,myProfileUnsub=null,firstChatSnapshot=true,chatNoticeTimer=null,contactIds=Object.create(null),contactProfileCache=Object.create(null),presenceCache=Object.create(null),contactProfileUnsubs={},presenceUnsubs={},contactsUnsub=null,profilesHydrating=false,profileFetches=Object.create(null),profileDataSignatures=Object.create(null),peerProfileRenderTimer=null;
   function schedulePeerProfileRender(){if(peerProfileRenderTimer)return;peerProfileRenderTimer=setTimeout(function(){peerProfileRenderTimer=null;paintRows();},70);}
  function el(id){return document.getElementById(id);}
  var SAVED_CHAT_ID=null,savedChatEnsurePromise=null;
  function clearPrivateAccountCache(accountUid){if(!accountUid)return;try{var prefixes=['lini-local-state-v1:'+accountUid,'lini-profile-cache-v1:'+accountUid,'lini-saved-migrated-v2:'+accountUid,'lini-message-cache-v1:'+accountUid+':','lini-pinned-message-v1:'+accountUid+':'];for(var ki=localStorage.length-1;ki>=0;ki--){var key=localStorage.key(ki);if(prefixes.some(function(prefix){return key===prefix||key.indexOf(prefix)===0;}))localStorage.removeItem(key);}}catch(cacheError){console.warn('Private account cache cleanup:',cacheError);}}
  function liniLocalCacheKey(kind){return 'lini-local-'+kind+'-v1:'+uid;}
  function liniRestoreLocalData(){
    if(!uid)return;
    try{
      var raw=localStorage.getItem(liniLocalCacheKey('state'));
      if(!raw)return;
      var saved=JSON.parse(raw);
      if(!saved||saved.version!==1)return;
      function revive(value){
        if(!value||typeof value!=='object')return value;
        if(value.__liniTimestamp===true||value.type==='firestore/timestamp/1.0'){var ms=value.__liniTimestamp===true?(Number(value.ms)||0):((Number(value.seconds)||0)*1000+(Number(value.nanoseconds)||0)/1000000);return {toMillis:function(){return ms;},toDate:function(){return new Date(ms);}};}
        if(Array.isArray(value))return value.map(revive);
        Object.keys(value).forEach(function(key){value[key]=revive(value[key]);});
        return value;
      }
      chatRows=Array.isArray(saved.chats)?saved.chats.map(function(row){return revive(row);}):[];
      hiddenChatIds=Object.assign(Object.create(null),saved.hidden||{});
      contactIds=Object.assign(Object.create(null),saved.contacts||{});
      profileCache=Object.assign(Object.create(null),saved.profiles||{});
      contactProfileCache=Object.assign(Object.create(null),saved.contactProfiles||{});
      paintRows();
      if(window.liniPerfMark)window.liniPerfMark('chat-list-cache-render');
    }catch(error){console.warn('Local startup cache:',error);}
  }
  var liniCacheWriteTimer=null;
  function liniSaveLocalData(){
    if(!uid)return;
    if(liniCacheWriteTimer)clearTimeout(liniCacheWriteTimer);
    liniCacheWriteTimer=setTimeout(function(){
      try{
        var chats=chatRows.slice(0,120).map(function(row){
          var copy={id:row.id,other:row.other||null,isGroup:!!row.isGroup,name:row.name||'',data:Object.assign({},row.data||{})};
          if(typeof copy.data.avatarDataUrl==='string'&&copy.data.avatarDataUrl.length>80000)delete copy.data.avatarDataUrl;
          return copy;
        });
        function safeProfiles(source){
          var out={};
          Object.keys(source||{}).slice(0,100).forEach(function(id){
            var p=source[id]||{},item={};
            ['displayName','username','role'].forEach(function(key){
              var value=p[key];
              if(typeof value==='string'&&value.length<=160)item[key]=value;
            });
            // Never copy inline/base64 avatars into the synchronous localStorage
            // snapshot. They can turn a tiny profile cache into several megabytes
            // and block the iPhone's main thread during every cache refresh.
            var avatar=p.avatarUrl;
            if(typeof avatar==='string'&&avatar.length<=2048&&/^https?:\/\//i.test(avatar))item.avatarUrl=avatar;
            var avatarKey=p.avatarKey;
            if(typeof avatarKey==='string'&&avatarKey.length<=512&&!/^data:/i.test(avatarKey))item.avatarKey=avatarKey;
            out[id]=item;
          });
          return out;
        }
        var payload={version:1,savedAt:Date.now(),chats:chats,hidden:hiddenChatIds,contacts:contactIds,profiles:safeProfiles(profileCache),contactProfiles:safeProfiles(contactProfileCache)};
        localStorage.setItem(liniLocalCacheKey('state'),JSON.stringify(payload,function(key,value){
          if(value&&typeof value.toMillis==='function')return {__liniTimestamp:true,ms:value.toMillis()};
          return value;
        }));
      }catch(error){console.warn('Local cache save:',error);}
    },180);
  }
  var LEGACY_SAVED_CHAT_ID='__lini_saved__null';
  function migrateLegacySavedChat(ref,savedId){
    var migrationUid=uid,migrationDb=db;
    var migrationKey='lini-saved-migrated-v2:'+migrationUid;
    var legacyRef=migrationDb.collection('chats').doc(LEGACY_SAVED_CHAT_ID);
    var checkpoint={lastDocId:''};
    try{
      if(localStorage.getItem(migrationKey+':done')==='1')return Promise.resolve();
      var raw=localStorage.getItem(migrationKey+':checkpoint');
      if(raw){var parsed=JSON.parse(raw);if(parsed&&parsed.version===2&&typeof parsed.lastDocId==='string')checkpoint=parsed;}
    }catch(e){}
    if(savedId===LEGACY_SAVED_CHAT_ID)return Promise.resolve();
    return legacyRef.get().then(function(legacySnap){
      if(!legacySnap.exists||(legacySnap.data()||{}).savedFor!==migrationUid){
        try{localStorage.setItem(migrationKey+':done','1');}catch(e){}
        return;
      }
      var source=legacyRef.collection('messages');
      var target=ref.collection('messages');
      function copyPage(){
        if(uid!==migrationUid||db!==migrationDb)throw new Error('Миграция «Избранного» остановлена: аккаунт изменился.');
        var query=source.orderBy(firebase.firestore.FieldPath.documentId()).limit(400);
        if(checkpoint.lastDocId)query=query.startAfter(checkpoint.lastDocId);
        return query.get().then(function(messageSnap){
          if(messageSnap.empty)return;
          var batch=migrationDb.batch();
          var allowedFields=['senderId','text','type','createdAt','replyTo','forwardedFrom','imageUrl','images','fileName','imageWidth','imageHeight','audioUrl','duration','mimeType','videoUrl','originalVideoUrl','trimStart','trimEnd','fileSize','isVideoNote'];
          messageSnap.docs.forEach(function(messageDoc){
            var sourceData=messageDoc.data()||{};
            if(sourceData.senderId!==migrationUid||!sourceData.createdAt||typeof sourceData.createdAt.toMillis!=='function'||['text','image','audio','video_file','circle'].indexOf(sourceData.type)===-1){
              throw new Error('Миграция «Избранного» остановлена: старое сообщение '+messageDoc.id+' не проходит проверку отправителя, даты или типа. Данные не пропущены.');
            }
            var safeData={};
            allowedFields.forEach(function(key){if(Object.prototype.hasOwnProperty.call(sourceData,key))safeData[key]=sourceData[key];});
            batch.set(target.doc(messageDoc.id),safeData,{merge:true});
          });
          var lastId=messageSnap.docs[messageSnap.docs.length-1].id;
          return batch.commit().then(function(){
            checkpoint={version:2,lastDocId:lastId};
            try{localStorage.setItem(migrationKey+':checkpoint',JSON.stringify(checkpoint));}
            catch(e){throw new Error('Миграция «Избранного» остановлена: не удалось сохранить контрольную точку. Повторный запуск безопасно начнётся с последней сохранённой партии.');}
            if(messageSnap.size<400)return;
            // Yield to the browser between committed pages so mobile rendering
            // and input handling are not starved by a long migration chain.
            return new Promise(function(resolve){setTimeout(resolve,0);}).then(copyPage);
          });
        });
      }
      return copyPage().then(function(){
        // This client-only completion marker is intentionally kept in localStorage.
        // Writing a custom field to the chat document is forbidden by Firestore rules.
        try{localStorage.setItem(migrationKey+':done','1');localStorage.removeItem(migrationKey+':checkpoint');}catch(e){}
      });
    }).catch(function(err){console.warn('Saved chat migration paused; it will resume from the last committed page:',err);});
  }
  function ensureSavedChatDocument(){
    if(savedChatEnsurePromise)return savedChatEnsurePromise;
    if(!uid||!db)return Promise.reject(new Error('Аккаунт ещё загружается.'));
    var ownerUid=uid,ownerDb=db,savedId=SAVED_CHAT_ID,ref=ownerDb.collection('chats').doc(savedId);
    var savedData={participants:[ownerUid,ownerUid],savedFor:ownerUid,isSaved:true,createdAt:firebase.firestore.FieldValue.serverTimestamp()};
    // Do not rewrite immutable membership fields on an existing legacy Saved chat.
    // Firestore rules correctly reject changing participants on an existing chat.
    var setupTimer=null;
    var setupWrite=ref.get().then(function(snap){
      if(snap.exists){
        var existing=snap.data()||{},members=Array.isArray(existing.participants)?existing.participants:[];
        if(members.indexOf(ownerUid)<0)throw new Error('Не удалось подтвердить доступ к «Избранному».');
        return true;
      }
      return ref.set(savedData);
    }).then(function(){
      // Legacy history migration must never block sending new messages.
      Promise.resolve().then(function(){return migrateLegacySavedChat(ref,savedId);}).catch(function(err){console.warn('Saved chat migration deferred:',err);});
      return true;
    });
    savedChatEnsurePromise=Promise.race([
      setupWrite,
      new Promise(function(resolve,reject){setupTimer=setTimeout(function(){var error=new Error('Не удалось подключить «Избранное» к серверу за 8 секунд. Проверь соединение и повтори отправку.');error.code='lini/saved-chat-timeout';reject(error);},8000);})
    ]).then(function(value){if(setupTimer)clearTimeout(setupTimer);return value;},function(error){if(setupTimer)clearTimeout(setupTimer);savedChatEnsurePromise=null;throw error;});
    return savedChatEnsurePromise;
  }
  window.liniEnsureSavedChat=ensureSavedChatDocument;
  function messageCollectionFor(chatId){
    return db.collection('chats').doc(chatId).collection('messages');
  }
  window.liniMessageCollection=function(chatId){return messageCollectionFor(chatId||activeChatId);};
  window.liniIsSavedChat=function(chatId){return (chatId||activeChatId)===SAVED_CHAT_ID;};
  window.liniRegisterPendingMessageBubble=function(messageId,bubble){if(messageId&&bubble)messageBubbleMap[messageId]=bubble;};

  var presenceTimer=null,presenceDisplayTimer=null,presenceOfflineTimer=null,presenceMode='unknown',presenceWriteQueue=Promise.resolve();
  var presenceOwnerUid=null,presenceSessionId=null,lastPresenceWriteAt=0;
  var profileServerConfirmed=Object.create(null);
  var typingTimer=null,typingDebounceTimer=null,typingRetryTimer=null,typingHeartbeatTimer=null,typingLastAttemptAt=0,typingActive=false,typingChatId=null,typingPublished=false,typingRetryCount=0,typingSession=0,typingWriteQueue=Promise.resolve();
  var PRESENCE_FRESH_MS=90000,TYPING_LEASE_MS=12000,TYPING_HEARTBEAT_MS=2800,TYPING_DEBOUNCE_MS=350;
  function timestampMillis(value){
    if(!value)return 0;
    if(typeof value==='number')return value;
    if(typeof value.toMillis==='function')return value.toMillis();
    if(typeof value.seconds==='number')return value.seconds*1000+(value.nanoseconds||0)/1000000;
    if(value instanceof Date)return value.getTime();
    return 0;
  }
  function createPresenceSessionId(){
    return 's_'+Date.now().toString(36)+'_'+Math.random().toString(36).slice(2,12);
  }
  function presenceLastSeenMillis(profile){
    var latest=Math.max(timestampMillis(profile&&profile.lastSeenAt),timestampMillis(profile&&profile.lastSeenAtMs));
    var sessions=profile&&profile.presenceSessions||{};
    Object.keys(sessions).forEach(function(id){
      var ms=timestampMillis(sessions[id]&&sessions[id].lastSeenAt);
      if(ms>latest)latest=ms;
    });
    return latest;
  }
  function isChatTyping(data,userId){
    if(!data||!userId||!data.typing||data.typing[userId]!==true)return false;
    var at=data.typingAt&&data.typingAt[userId],ms=timestampMillis(at);
    if(!ms)return false;
    var age=Date.now()-ms;
    return age>=-60000&&age<TYPING_LEASE_MS;
  }
  function getPeerPresenceProfile(userId){var primary=profileCache[userId]||{},contact=contactProfileCache[userId]||{},base=Object.assign({},primary,contact);return Object.assign(base,presenceCache[userId]||{});}
    function isUserOnline(userId,profile){
    if(!userId||!profile)return false;
    var sessions=profile.presenceSessions||{},now=Date.now(),online=false;
    Object.keys(sessions).some(function(id){
      var session=sessions[id]||{};
      if(session.state!=='online')return false;
      var ms=timestampMillis(session.lastSeenAt);
      if(!ms)return false;
      var age=now-ms;
      if(age>=-60000&&age<PRESENCE_FRESH_MS){online=true;return true;}
      return false;
    });
    if(!online&&profile.presenceState==='online'){
      var legacyMs=Math.max(timestampMillis(profile.lastSeenAt),timestampMillis(profile.lastSeenAtMs));
      var legacyAge=now-legacyMs;
      if(legacyMs&&legacyAge>=-60000&&legacyAge<PRESENCE_FRESH_MS)online=true;
    }
    return online;
  }
  function queuePresenceWrite(state,targetUid,targetSessionId){
    targetUid=targetUid||presenceOwnerUid||uid;
    targetSessionId=targetSessionId||presenceSessionId;
    if(!targetUid||!targetSessionId||!db)return Promise.resolve();
    var targetDb=db,now=Date.now(),session={state:state,lastSeenAt:firebase.firestore.FieldValue.serverTimestamp()};
    var patch={presenceSessions:{}};
    patch.presenceSessions[targetSessionId]=session;
    // Keep legacy timestamps fresh only while this page is actually online.
    // Offline writes touch only this device's session, never another device's presence.
    if(state==='online'){
      patch.presenceState='online';
      patch.lastSeenAt=firebase.firestore.FieldValue.serverTimestamp();
      patch.lastSeenAtMs=now;
    }
    var next=presenceWriteQueue.catch(function(){}).then(function(){
      return targetDb.collection('users').doc(targetUid).collection('private').doc('presence').set(patch,{merge:true});
    });
    presenceWriteQueue=next.catch(function(){});
    next.catch(function(e){console.warn('Presence update ('+state+'):',e);});
    return next;
  }
  function publishPresence(){
    var signedInUser=auth&&auth.currentUser;
    if(!uid||!db||!presenceSessionId||presenceOwnerUid!==uid||!signedInUser||signedInUser.uid!==presenceOwnerUid||document.visibilityState==='hidden'||navigator.onLine===false)return Promise.resolve();
    var now=Date.now();
    if(presenceMode==='online'&&now-lastPresenceWriteAt<4000)return Promise.resolve();
    presenceMode='online';lastPresenceWriteAt=now;
    return queuePresenceWrite('online',presenceOwnerUid,presenceSessionId);
  }
  function publishPresenceOffline(){
    if(!presenceOwnerUid||!presenceSessionId||presenceMode==='offline')return Promise.resolve();
    presenceMode='offline';lastPresenceWriteAt=0;
    return queuePresenceWrite('offline',presenceOwnerUid,presenceSessionId);
  }
  window.liniSetPresenceOffline=publishPresenceOffline;
  function pausePresenceTimers(){
    if(presenceTimer){clearInterval(presenceTimer);presenceTimer=null;}
    if(presenceDisplayTimer){clearInterval(presenceDisplayTimer);presenceDisplayTimer=null;}
  }
  function schedulePresenceOffline(){
    if(presenceOfflineTimer)clearTimeout(presenceOfflineTimer);
    presenceOfflineTimer=setTimeout(function(){
      presenceOfflineTimer=null;
      if(document.visibilityState==='hidden')publishPresenceOffline();
    },45000);
  }
  function cancelScheduledPresenceOffline(){
    if(presenceOfflineTimer){clearTimeout(presenceOfflineTimer);presenceOfflineTimer=null;}
  }
  function resumePresenceTimers(){
    if(document.visibilityState==='hidden'||!presenceOwnerUid||!presenceSessionId)return;
    if(!presenceTimer)presenceTimer=setInterval(publishPresence,25000);
    if(!presenceDisplayTimer)presenceDisplayTimer=setInterval(function(){renderChatPresence();renderChatListPresence();renderChatListTyping();},2000);
  }
  function stopPresence(){
    pausePresenceTimers();
    return publishPresenceOffline();
  }
  window.liniStopBackendPresence=stopPresence;
  function startPresence(){
    pausePresenceTimers();
    if(presenceOwnerUid&&presenceOwnerUid!==uid&&presenceSessionId){
      queuePresenceWrite('offline',presenceOwnerUid,presenceSessionId);
      presenceSessionId=null;
    }
    if(!presenceSessionId||presenceOwnerUid!==uid){
      presenceOwnerUid=uid;presenceSessionId=createPresenceSessionId();presenceMode='unknown';lastPresenceWriteAt=0;
    }
    publishPresence();
    resumePresenceTimers();
  }
  document.addEventListener('visibilitychange',function(){
    if(document.visibilityState==='visible'){
      cancelScheduledPresenceOffline();
      publishPresence();
      resumePresenceTimers();
    }else{
      pausePresenceTimers();
      schedulePresenceOffline();
      if(activeChatId)stopTyping(activeChatId);
    }
  });
  function onPresenceResume(){
    if(document.visibilityState==='hidden')return;
    cancelScheduledPresenceOffline();
    publishPresence();
    resumePresenceTimers();
  }
  window.addEventListener('focus',onPresenceResume);
  window.addEventListener('pageshow',onPresenceResume);
  window.addEventListener('online',onPresenceResume);
  window.addEventListener('pagehide',function(){pausePresenceTimers();schedulePresenceOffline();if(activeChatId)stopTyping(activeChatId);});
  window.removeEventListener('beforeunload',publishPresenceOffline);
  var privacyPermissionCache=Object.create(null);
  function liniCanShowPrivateField(targetUid,key){
    var profile=profileCache[targetUid]||contactProfileCache[targetUid]||{},privacy=profile.privacy||{},mode=privacy[key]||'everyone';
    if(mode==='everyone')return true;
    if(mode==='nobody')return false;
    var cacheKey=targetUid+'|'+key,entry=privacyPermissionCache[cacheKey];
    if(entry&&entry.expires>Date.now())return entry.allowed;
    liniPrivacyAllowsIncoming(targetUid,key).then(function(allowed){
      privacyPermissionCache[cacheKey]={allowed:allowed,expires:Date.now()+60000};
      renderChatPresence();renderChatListPresence();paintRows();
    }).catch(function(){privacyPermissionCache[cacheKey]={allowed:false,expires:Date.now()+15000};});
    return false;
  }
  function renderChatListPresence(){
    var rows=document.querySelectorAll('#chatList .chat[data-presence-uid]');
    rows.forEach(function(row){
      var other=row.dataset.presenceUid,profile=getPeerPresenceProfile(other);
      row.classList.toggle('chat-is-online',isUserOnline(other,profile));
    });
  }
  function renderChatListTyping(){
    var list=el('chatList');if(!list)return;
    Array.prototype.forEach.call(list.children,function(item){
      var data=item._liniChatData;if(!data||data.isSaved)return;
      var nodes=item._liniNodes;if(!nodes||!nodes.preview)return;
      var typing=!!data.other&&isChatTyping(data.data,data.other);
      var lastText=(data.data&&data.data.lastMessage)||'Начните разговор';
      var senderPrefix=data.data&&data.data.lastMessage?(data.data.lastSenderId===uid?'Вы':(data.isGroup?(data.data.lastSenderName||'Участник'):(data.name||'Пользователь'))):'';
      nodes.preview.classList.toggle('is-typing-preview',typing);
      var previewText=typing?'':(senderPrefix?senderPrefix+': '+lastText:lastText);
      if(nodes.preview.textContent!==previewText)safeText(nodes.preview,previewText);
    });
  }
  function finishChatInitialLoadingIfReady(chatId){if(activeChatId!==chatId||!chatInitialLoading)return;if(chatStateServerReady&&chatMessagesServerReady){chatInitialLoading=false;renderChatPresence();}}
  function renderChatPresence(){
    var node=el('chatPresence');if(!node)return;
    if(chatInitialLoading){node.innerHTML='Обновление<span class="lini-status-dots" aria-hidden="true"><i></i><i></i><i></i></span>';node.classList.add('lini-loading-status');node.classList.remove('is-online','is-typing');return;}node.classList.remove('lini-loading-status');
    var activeRow=chatRows.find(function(r){return r.id===activeChatId;});
    if((activeChatState&&activeChatState.isGroup)||(activeRow&&activeRow.isGroup)){var members=(activeChatState&&activeChatState.participants)||(activeRow&&activeRow.data&&activeRow.data.participants)||[];node.textContent=members.length+' участника';node.classList.remove('is-online','is-typing');return;}
    if(!activeOther){node.textContent='';node.classList.remove('is-online','is-typing');return;}
    var typing=isChatTyping(activeChatState,activeOther);
    if(typing){node.innerHTML='<span class="lini-typing-label">печатает</span><span class="lini-status-dots" aria-hidden="true"><i></i><i></i><i></i></span>';node.classList.remove('is-online','lini-loading-status');node.classList.add('is-typing');return;}
    node.classList.remove('is-typing');
    var profile=getPeerPresenceProfile(activeOther),ms=presenceLastSeenMillis(profile);
    var online=isUserOnline(activeOther,profile);
    node.textContent=online?'в сети':(ms?'был(а) недавно':'не в сети');
    node.classList.toggle('is-online',online);
  }
  function writeTypingState(chatId,value){
    if(!db||!uid||!chatId||chatId===SAVED_CHAT_ID)return Promise.resolve();
    var patch={};patch['typing.'+uid]=!!value;patch['typingAt.'+uid]=firebase.firestore.FieldValue.serverTimestamp();
    var nextWrite=typingWriteQueue.catch(function(){}).then(function(){return db.collection('chats').doc(chatId).update(patch);});
    typingWriteQueue=nextWrite.catch(function(){});return nextWrite;
  }
  function scheduleTypingRetry(chatId,session){
    if(typingRetryTimer)return;
    var delay=Math.min(450*Math.pow(2,Math.min(typingRetryCount,4)),5000);typingRetryCount++;
    typingRetryTimer=setTimeout(function(){
      typingRetryTimer=null;var input=el('messageInput');
      if(!typingActive||typingChatId!==chatId||activeChatId!==chatId||typingSession!==session||!input||!input.value.trim()||document.visibilityState==='hidden')return;
      publishTypingState(chatId);
    },delay);
  }
  function scheduleTypingHeartbeat(chatId,session){
    if(typingHeartbeatTimer)clearTimeout(typingHeartbeatTimer);
    typingHeartbeatTimer=setTimeout(function(){
      typingHeartbeatTimer=null;var input=el('messageInput');
      if(!typingActive||typingChatId!==chatId||activeChatId!==chatId||typingSession!==session||!input||!input.value.trim()||document.visibilityState==='hidden')return;
      publishTypingState(chatId);
    },TYPING_HEARTBEAT_MS);
  }
  function publishTypingState(chatId){
    if(!typingActive||typingChatId!==chatId)return;
    var session=typingSession;typingLastAttemptAt=Date.now();
    writeTypingState(chatId,true).then(function(){
      if(typingActive&&typingChatId===chatId&&typingSession===session){
        typingPublished=true;typingRetryCount=0;
        if(typingRetryTimer){clearTimeout(typingRetryTimer);typingRetryTimer=null;}
        scheduleTypingHeartbeat(chatId,session);
      }
    }).catch(function(e){
      console.warn('Typing status:',e);
      if(typingActive&&typingChatId===chatId&&typingSession===session)scheduleTypingRetry(chatId,session);
    });
  }
  function stopTyping(chatId,skipRemote){
    if(typingTimer){clearTimeout(typingTimer);typingTimer=null;}
    if(typingDebounceTimer){clearTimeout(typingDebounceTimer);typingDebounceTimer=null;}
    if(typingRetryTimer){clearTimeout(typingRetryTimer);typingRetryTimer=null;}
    if(typingHeartbeatTimer){clearTimeout(typingHeartbeatTimer);typingHeartbeatTimer=null;}
    var id=chatId||typingChatId||activeChatId,shouldClear=!!(typingActive&&typingChatId===id);
    typingSession++;typingActive=false;typingChatId=null;typingPublished=false;typingRetryCount=0;typingLastAttemptAt=0;
    if(shouldClear&&id&&!skipRemote)writeTypingState(id,false).catch(function(e){console.warn('Typing status clear:',e);});
  }
  window.liniStopTyping=stopTyping;
  function handleTypingInput(){
    var id=activeChatId,input=el('messageInput');
    if(!id||id===SAVED_CHAT_ID||!uid||!input)return;
    if(!input.value.trim()){stopTyping(id);return;}
    if(!typingActive||typingChatId!==id){
      if(typingActive&&typingChatId)stopTyping(typingChatId);
      typingSession++;typingActive=true;typingChatId=id;typingPublished=false;typingRetryCount=0;typingLastAttemptAt=0;
    }
    if(typingDebounceTimer)clearTimeout(typingDebounceTimer);
    if(!typingPublished){
      var session=typingSession;
      typingDebounceTimer=setTimeout(function(){
        typingDebounceTimer=null;
        if(typingActive&&typingChatId===id&&typingSession===session)publishTypingState(id);
      },TYPING_DEBOUNCE_MS);
    }
    if(typingTimer)clearTimeout(typingTimer);
    typingTimer=setTimeout(function(){if(typingChatId===id)stopTyping(id);},650);
  }
  var typingInput=el('messageInput');
  if(typingInput){
    typingInput.addEventListener('input',handleTypingInput);
    typingInput.addEventListener('compositionend',handleTypingInput);
    typingInput.addEventListener('paste',function(){setTimeout(handleTypingInput,0);});
    typingInput.addEventListener('focus',function(){if(typingInput.value.trim())handleTypingInput();});
    typingInput.addEventListener('blur',function(){stopTyping(activeChatId);});
  }
  function initials(name){return (name||'?').trim().charAt(0).toUpperCase();}
  function safeText(node,text){node.textContent=text==null?'':String(text);}
  function paintAvatar(node,url,name){if(!node)return;if(url){if(window.liniApplyAvatar){window.liniApplyAvatar(node,url);}else{node.style.backgroundImage='url('+JSON.stringify(String(url))+')';node.style.backgroundSize='cover';node.style.backgroundPosition='center';node.style.backgroundRepeat='no-repeat';safeText(node,'');}}else{node.style.backgroundImage='';node.style.backgroundSize='';node.style.backgroundPosition='';node.style.backgroundRepeat='';safeText(node,initials(name));}}
  /* In-app message banners are disabled; incoming messages remain in the chat list and push notifications are unchanged. */
  function showIncomingNotice(row,name,message){return;}
  /* Show network state only after a short outage, so brief mobile-network handoffs do not flash an error. */
  (function(){
    var offlineTimer=null,hideTimer=null,wasOfflineShown=false;
    function networkPill(message){
      window.liniShowNetworkStatus=networkPill;
      var pill=document.getElementById('liniNetworkStatus');
      if(!pill){
        pill=document.createElement('div');pill.id='liniNetworkStatus';
        pill.style.cssText='position:fixed;z-index:10030;top:calc(10px + env(safe-area-inset-top));left:50%;transform:translateX(-50%) translateY(-6px);padding:9px 14px;border:1px solid var(--line,rgba(255,255,255,.12));border-radius:18px;background:var(--surface,#252825);color:var(--ink,#fff);font:600 11px -apple-system,BlinkMacSystemFont,sans-serif;box-shadow:0 6px 22px rgba(0,0,0,.16);opacity:0;transition:opacity .18s ease,transform .18s ease;pointer-events:none;white-space:nowrap';
        document.body.appendChild(pill);
      }
      pill.textContent=message;pill.style.opacity='1';pill.style.transform='translateX(-50%) translateY(0)';
      clearTimeout(hideTimer);
      if(message==='Подключение восстановлено'){
        hideTimer=setTimeout(function(){pill.style.opacity='0';pill.style.transform='translateX(-50%) translateY(-6px)';},1900);
      }
    }
    function scheduleOffline(){
      clearTimeout(offlineTimer);
      offlineTimer=setTimeout(function(){
        if(!navigator.onLine){wasOfflineShown=true;networkPill('Нет подключения к интернету');}
      },1800);
    }
    window.addEventListener('offline',scheduleOffline);
    window.addEventListener('online',function(){
      clearTimeout(offlineTimer);
      if(wasOfflineShown){wasOfflineShown=false;networkPill('Подключение восстановлено');}
    });
    if(!navigator.onLine)scheduleOffline();
  })();
  function timeOf(ts){try{return ts&&ts.toDate?ts.toDate().toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit'}):'сейчас';}catch(e){return 'сейчас';}}

  function receiptMillis(value){
    if(!value)return 0;
    if(typeof value.toMillis==='function')return value.toMillis();
    if(value instanceof Date)return value.getTime();
    if(typeof value.seconds==='number')return value.seconds*1000+(value.nanoseconds||0)/1000000;
    return 0;
  }
  function receiptCacheKey(chatId){return 'lini-receipt-cache-v1:'+uid+':'+chatId;}
  function readReceiptCache(chatId){
    try{var raw=localStorage.getItem(receiptCacheKey(chatId));if(!raw)return {deliveredMs:0,readMs:0,ready:false};var saved=JSON.parse(raw)||{};return {deliveredMs:Number(saved.deliveredMs)||0,readMs:Number(saved.readMs)||0,ready:true};}
    catch(e){return {deliveredMs:0,readMs:0,ready:false};}
  }
  function updateReceiptCache(chatId,data){
    var delivered=receiptMillis(data&&data.lastDeliveredAt&&data.lastDeliveredAt[activeOther]);
    var read=receiptMillis(data&&data.lastReadAt&&data.lastReadAt[activeOther]);
    activeReceiptCache={deliveredMs:Math.max(activeReceiptCache.deliveredMs||0,delivered),readMs:Math.max(activeReceiptCache.readMs||0,read),ready:true};
    try{localStorage.setItem(receiptCacheKey(chatId),JSON.stringify(activeReceiptCache));}catch(e){}
  }
  function applyReceiptStatus(status,sentAt,receipt){
    if(!status)return;
    status.style.visibility='visible';
    var readMs=receipt&&receipt.readMs||0;
    var singleCheck='<svg viewBox="0 0 14 16" aria-hidden="true"><path d="M2 8.5 5.7 12.2 12.5 3.8"/></svg>';
    var doubleCheck='<svg viewBox="0 0 22 16" aria-hidden="true"><path d="M1.5 8.5 5.2 12.2 12.2 3.8M8.5 8.5 12.2 12.2 19.8 3.8"/></svg>';
    if(readMs>0&&Number.isFinite(sentAt)&&sentAt>0&&readMs>=sentAt){status.innerHTML=doubleCheck;status.classList.add('is-read');status.title='Прочитано';}
    else{status.innerHTML=singleCheck;status.classList.remove('is-read');status.title='Отправлено';}
  }

  async function migrateLegacyPrivateUserFields(targetUid,targetDb){
    if(!targetUid||!targetDb)return;
    var userRef=targetDb.collection('users').doc(targetUid);
    var snap=await userRef.get();
    if(!snap.exists)return;
    var data=snap.data()||{},legacy={};
    ['pushTokens','pushEnabled','pushUpdatedAt','activeChatId','activeChatUpdatedAt','presenceSessions','presenceState','lastSeenAt','lastSeenAtMs'].forEach(function(key){if(data[key]!==undefined)legacy[key]=data[key];});
    if(!Object.keys(legacy).length)return;
    var securityKeys=['pushTokens','pushEnabled','pushUpdatedAt','activeChatId','activeChatUpdatedAt'],presenceKeys=['presenceSessions','presenceState','lastSeenAt','lastSeenAtMs'],security={},presence={};
    securityKeys.forEach(function(k){if(legacy[k]!==undefined)security[k]=legacy[k];});presenceKeys.forEach(function(k){if(legacy[k]!==undefined)presence[k]=legacy[k];});
    var privateRef=userRef.collection('private').doc('security');
    if(Object.keys(security).length)await privateRef.set(security,{merge:true});
    if(Object.keys(presence).length)await userRef.collection('private').doc('presence').set(presence,{merge:true});
    var removal={};Object.keys(legacy).forEach(function(key){removal[key]=firebase.firestore.FieldValue.delete();});
    await userRef.update(removal);
  }
  function start(user){
    if(!window.liniDb||!user)return;
    var nextUid=user.uid;
    var wasOffline=!!window.liniOfflineMode;
    var cachedChatId=activeChatId;
    var cachedChatOther=activeOther;
    var cachedChatName=el('chatTitle').textContent||'Диалог';
    var shouldReopenCachedChat=wasOffline&&uid===nextUid&&cachedChatId&&el('chatScreen').classList.contains('active');
    if(uid===nextUid&&db===window.liniDb&&chatsUnsub&&myProfileUnsub){
      window.liniOfflineMode=false;
      var readyBanner=document.getElementById('liniOfflineBanner');if(readyBanner)readyBanner.remove();
      if(shouldReopenCachedChat)openRealChat(cachedChatId,cachedChatOther,cachedChatName,true);
      ensureBackendPresenceStarted();startBackendHealthCheck();return;
    }
    window.liniOfflineMode=false;
    var offlineBanner=document.getElementById('liniOfflineBanner');if(offlineBanner)offlineBanner.remove();
    try{localStorage.setItem('lini-last-account-uid-v1',user.uid);}catch(e){}
    if(uid&&uid!==nextUid){
      clearPrivateAccountCache(uid);
      if(window.liniCloseChatState)window.liniCloseChatState();
      if(myProfileUnsub){myProfileUnsub();myProfileUnsub=null;}
      if(chatsUnsub){chatsUnsub();chatsUnsub=null;}
      if(hiddenUnsub){hiddenUnsub();hiddenUnsub=null;}
      if(contactsUnsub){contactsUnsub();contactsUnsub=null;}
      if(groupInvitesUnsub){groupInvitesUnsub();groupInvitesUnsub=null;}
      seenGroupInvitePrompts=Object.create(null);
      Object.keys(profileUnsubs).forEach(function(id){profileUnsubs[id]();delete profileUnsubs[id];});
      Object.keys(contactProfileUnsubs).forEach(function(id){contactProfileUnsubs[id]();delete contactProfileUnsubs[id];});
      Object.keys(presenceUnsubs).forEach(function(id){presenceUnsubs[id]();delete presenceUnsubs[id];});
      profileCache=Object.create(null);contactProfileCache=Object.create(null);presenceCache=Object.create(null);profileServerConfirmed=Object.create(null);profileDataSignatures=Object.create(null);
      chatRows=[];hiddenChatIds=Object.create(null);contactIds=Object.create(null);activeChatId=null;activeOther=null;window.liniActiveChatId=null;
    }
    db=window.liniDb;auth=window.liniAuth;uid=nextUid;SAVED_CHAT_ID='__lini_saved__'+uid;savedChatEnsurePromise=null;
    liniRestoreLocalData();restoreCachedCurrentProfile();
    // Legacy private-field migration is maintenance work, not part of the first-message path.
    // Let cached chats and the first live listeners start before it consumes network/CPU.
    var migrationUid=nextUid,migrationDb=db;
    var runPrivateMigration=function(){if(uid!==migrationUid||db!==migrationDb)return;migrateLegacyPrivateUserFields(migrationUid,migrationDb).catch(function(error){console.error('Private profile migration:',error);});};
    if(typeof window.requestIdleCallback==='function')window.requestIdleCallback(runPrivateMigration,{timeout:5000});
    else setTimeout(runPrivateMigration,1600);
    var begin=function(){
      if(uid!==nextUid)return;
      if(chatsUnsub&&myProfileUnsub)return;
      loadProfile();watchChats();scheduleSecondaryBackendListeners(nextUid);
    };
    backendStartupReady={profile:false,chats:false,contacts:false};backendPresenceStarted=false;
    begin();
    // A chat opened from the offline cache has no Firestore message listener.
    // Re-open it after Auth restores the real session so history and live updates attach.
    if(shouldReopenCachedChat)openRealChat(cachedChatId,cachedChatOther,cachedChatName,true);
    armBackendStartupWatchdog(nextUid);startBackendHealthCheck();
  }
  var backendReconnectTimer=null,backendHealthTimer=null,backendHealthWarmupTimer=null,backendStartupTimer=null,backendStartupGeneration=0,backendStartupReady={profile:false,chats:false,contacts:false},backendPresenceStarted=false,backendReconnectDelay=1500,backendReconnectNeeded=false,backendReconnectBusy=false,backendReconnectGeneration=0;
  function ensureBackendPresenceStarted(){if(!backendPresenceStarted&&backendStartupReady.profile&&backendStartupReady.chats&&uid&&db&&!window.liniOfflineMode){backendPresenceStarted=true;startPresence();}}
  function markBackendStartupReady(part){var first=!backendStartupReady[part];backendStartupReady[part]=true;if(first&&window.liniPerfMark)window.liniPerfMark('server-'+part);if(backendStartupReady.profile&&backendStartupReady.chats){if(window.liniPerfMark)window.liniPerfMark('server-account-ready');if(backendStartupTimer){clearTimeout(backendStartupTimer);backendStartupTimer=null;}}ensureBackendPresenceStarted();}
  function armBackendStartupWatchdog(expectedUid){if(backendStartupTimer)clearTimeout(backendStartupTimer);var generation=++backendStartupGeneration;backendStartupTimer=setTimeout(function(){backendStartupTimer=null;if(generation!==backendStartupGeneration||uid!==expectedUid||!db||window.liniOfflineMode)return;if(backendStartupReady.profile&&backendStartupReady.chats)return;console.warn('LINI startup listeners did not receive server data in time:',JSON.stringify(backendStartupReady));requestBackendReconnect('startup-listener-timeout',true);},8000);}
  function backendRequestWithTimeout(promise,timeoutMs,label){return new Promise(function(resolve,reject){var settled=false,timer=setTimeout(function(){if(settled)return;settled=true;reject(new Error((label||'Firebase request')+' timed out after '+timeoutMs+'ms'));},timeoutMs);Promise.resolve(promise).then(function(value){if(settled)return;settled=true;clearTimeout(timer);resolve(value);},function(error){if(settled)return;settled=true;clearTimeout(timer);reject(error);});});}
  function requestBackendReconnect(reason,immediate){
    if(!uid||!db||window.liniOfflineMode)return;
    var reconnectUid=uid,reconnectDb=db,reconnectGeneration=backendReconnectGeneration;
    backendReconnectNeeded=true;
    if(backendReconnectTimer)clearTimeout(backendReconnectTimer);
    backendReconnectTimer=setTimeout(async function(){
      backendReconnectTimer=null;
      if(reconnectGeneration!==backendReconnectGeneration||uid!==reconnectUid||db!==reconnectDb||backendReconnectBusy)return;
      backendReconnectBusy=true;
      try{
        await backendRequestWithTimeout(reconnectDb.enableNetwork(),10000,'Firebase network enable');
        await Promise.all([
          backendRequestWithTimeout(reconnectDb.collection('users').doc(reconnectUid).get({source:'server'}),10000,'Firebase profile check'),
          backendRequestWithTimeout(reconnectDb.collection('chats').where('participants','array-contains',reconnectUid).limit(1).get({source:'server'}),10000,'Firebase chats check')
        ]);
        if(reconnectGeneration!==backendReconnectGeneration||uid!==reconnectUid||db!==reconnectDb)return;
        if(backendReconnectNeeded){
          backendReconnectNeeded=false;
          backendStartupReady={profile:false,chats:false,contacts:false};
          loadProfile();watchChats();scheduleSecondaryBackendListeners(reconnectUid);
          armBackendStartupWatchdog(reconnectUid);
          if(activeChatId){var activeName=el('chatTitle').textContent||'Диалог';openRealChat(activeChatId,activeOther,activeName,true);}
          ensureBackendPresenceStarted();
        }
        backendReconnectDelay=1500;
        if(window.liniShowNetworkStatus)window.liniShowNetworkStatus('Подключение восстановлено');
      }catch(error){
        if(reconnectGeneration!==backendReconnectGeneration||uid!==reconnectUid||db!==reconnectDb)return;
        console.warn('LINI backend reconnect ('+(reason||'network')+'):',error);
        if(window.liniShowNetworkStatus)window.liniShowNetworkStatus('Подключаемся к LINI…');
        backendReconnectDelay=Math.min(backendReconnectDelay*2,20000);
        requestBackendReconnect(reason,false);
      }finally{
        if(reconnectGeneration===backendReconnectGeneration)backendReconnectBusy=false;
      }
    },immediate?250:backendReconnectDelay);
  }
  window.liniReconnectBackend=function(){requestBackendReconnect('manual-or-network',true);};
  window.liniRecoverAfterSendError=function(error,source){
    var code=String(error&&error.code||'').toLowerCase();
    if(['unavailable','deadline-exceeded','network-request-failed','cancelled','unknown','lini/saved-chat-timeout'].indexOf(code)>=0){
      requestBackendReconnect(source||'message-send',true);
      return true;
    }
    return false;
  };
function startBackendHealthCheck(){
    if(backendHealthTimer){clearInterval(backendHealthTimer);backendHealthTimer=null;}
    if(backendHealthWarmupTimer){clearTimeout(backendHealthWarmupTimer);backendHealthWarmupTimer=null;}
    function check(){
      backendHealthWarmupTimer=null;
      /* A healthy Firestore session is already monitored by live listeners.
         Probe the server only while a listener has reported a connection failure. */
      if(!uid||!db||!backendReconnectNeeded||window.liniOfflineMode||document.visibilityState==='hidden'||navigator.onLine===false)return;
      db.collection('users').doc(uid).get({source:'server'}).then(function(){
        if(backendReconnectNeeded)requestBackendReconnect('health-recovered',true);
      }).catch(function(error){requestBackendReconnect('health-check',false);});
    }
    backendHealthWarmupTimer=setTimeout(check,5000);
    backendHealthTimer=setInterval(check,20000);
  }
  function recoverBackendIfNeeded(reason){if(!uid||!db||window.liniOfflineMode)return;var startupIncomplete=!backendStartupReady.profile||!backendStartupReady.chats;if(backendReconnectNeeded||startupIncomplete)requestBackendReconnect(reason,true);}
  window.addEventListener('online',function(){recoverBackendIfNeeded('online-event');});
  window.addEventListener('pageshow',function(){if(document.visibilityState!=='hidden')recoverBackendIfNeeded('pageshow');});
  document.addEventListener('visibilitychange',function(){if(document.visibilityState==='visible')recoverBackendIfNeeded('visible');});
  window.liniStartBackend=start;
  window.liniStopBackend=function(){
    /* Stop every account-scoped listener and timer before showing the sign-in screen. */
    flushChatMessageCacheWrites();
    backendReconnectGeneration++;backendReconnectBusy=false;backendReconnectNeeded=false;backendReconnectDelay=1500;backendPresenceStarted=false;backendStartupGeneration++;if(backendStartupTimer){clearTimeout(backendStartupTimer);backendStartupTimer=null;}
    pausePresenceTimers();
    cancelScheduledPresenceOffline();
    if(backendReconnectTimer){clearTimeout(backendReconnectTimer);backendReconnectTimer=null;}
    if(backendHealthTimer){clearInterval(backendHealthTimer);backendHealthTimer=null;}
    if(backendHealthWarmupTimer){clearTimeout(backendHealthWarmupTimer);backendHealthWarmupTimer=null;}
    
    if(chatLoadRetryTimer){clearTimeout(chatLoadRetryTimer);chatLoadRetryTimer=null;}
    if(chatLoadServerWatchdogTimer){clearTimeout(chatLoadServerWatchdogTimer);chatLoadServerWatchdogTimer=null;}
    if(secondaryListenersTimer){clearTimeout(secondaryListenersTimer);secondaryListenersTimer=null;}
    if(chatNoticeTimer){clearTimeout(chatNoticeTimer);chatNoticeTimer=null;}
    if(liniCacheWriteTimer){clearTimeout(liniCacheWriteTimer);liniCacheWriteTimer=null;}
    if(window.liniCloseChatState)window.liniCloseChatState();
    [chatsUnsub,hiddenUnsub,contactsUnsub,groupInvitesUnsub,myProfileUnsub].forEach(function(unsub){
      try{if(unsub)unsub();}catch(e){}
    });
    chatsUnsub=hiddenUnsub=contactsUnsub=groupInvitesUnsub=myProfileUnsub=null;
    Object.keys(profileUnsubs).forEach(function(id){try{profileUnsubs[id]();}catch(e){}});
    Object.keys(contactProfileUnsubs).forEach(function(id){try{contactProfileUnsubs[id]();}catch(e){}});
    Object.keys(presenceUnsubs).forEach(function(id){try{presenceUnsubs[id]();}catch(e){}});
    profileUnsubs=Object.create(null);contactProfileUnsubs=Object.create(null);presenceUnsubs=Object.create(null);
    clearPrivateAccountCache(uid);
    uid=null;db=null;auth=null;activeChatId=null;activeOther=null;activeChatState=null;
    chatRows=[];hiddenChatIds=Object.create(null);contactIds=Object.create(null);chatListCursorDoc=null;chatListHasMore=false;chatListLoadingMore=false;chatListPagingStarted=false;
    profileCache=Object.create(null);contactProfileCache=Object.create(null);presenceCache=Object.create(null);profileServerConfirmed=Object.create(null);
    savedChatEnsurePromise=null;SAVED_CHAT_ID=null;
    firstChatSnapshot=true;backendReconnectNeeded=false;backendReconnectBusy=false;backendReconnectDelay=1500;
    window.liniActiveChatId=null;window.liniCurrentProfileData=null;window.liniOfflineMode=false;
    var chatScreen=el('chatScreen');if(chatScreen)chatScreen.classList.remove('active');
    var appRoot=document.querySelector('.app');if(appRoot)appRoot.classList.remove('chat-open','saved-chat-open');
    var chatList=el('chatList');if(chatList)chatList.innerHTML='';
    var peopleList=el('peopleList');if(peopleList)peopleList.innerHTML='';
  };
  window.liniStartOfflineCache=function(){
    if(uid&&window.liniOfflineMode)return true;
    var cachedUid='';
    try{
      cachedUid=localStorage.getItem('lini-last-account-uid-v1')||'';
      if(!cachedUid){
        var newest=0;
        for(var i=0;i<localStorage.length;i++){
          var key=localStorage.key(i)||'';
          if(key.indexOf('lini-local-state-v1:')!==0)continue;
          var candidate=key.slice('lini-local-state-v1:'.length),raw=localStorage.getItem(key),saved=null;
          try{saved=JSON.parse(raw||'{}');}catch(e){}
          var stamp=Number(saved&&saved.savedAt)||0;
          if(candidate&&stamp>=newest){newest=stamp;cachedUid=candidate;}
        }
      }
    }catch(e){return false;}
    if(!cachedUid)return false;
    window.liniOfflineMode=true;
    uid=cachedUid;SAVED_CHAT_ID='__lini_saved__'+uid;
    db=null;auth=null;window.liniCurrentProfileData=null;
    liniRestoreLocalData();
    /* Restore the signed-in user's own profile as well as conversations.
       This must not depend on Auth or Firestore becoming reachable first. */
    restoreCachedCurrentProfile();
    if(!chatRows.length&&!window.liniCurrentProfileData)return false;
    /* Network state is shown by the shared, delayed network indicator. */
    return true;
  };
  var groupInvitesUnsub=null,seenGroupInvitePrompts=Object.create(null);
  function showGroupInvitePrompt(invite){
    return new Promise(function(resolve){
      var old=document.getElementById('liniGroupInvitePrompt');if(old)old.remove();
      var overlay=document.createElement('div');overlay.id='liniGroupInvitePrompt';overlay.className='lini-dialog-backdrop lini-group-notice-backdrop';
      var appRoot=document.querySelector('.app'),themeSource=appRoot?getComputedStyle(appRoot):getComputedStyle(document.documentElement);
      ['--paper','--ink','--muted','--line','--surface','--field','--lime'].forEach(function(v){var value=themeSource.getPropertyValue(v);if(value)overlay.style.setProperty(v,value);});
      var panel=document.createElement('section');panel.className='lini-dialog lini-group-notice';panel.setAttribute('role','dialog');panel.setAttribute('aria-modal','true');
      panel.style.touchAction='pan-y';
      var grip=document.createElement('div');grip.className='lini-dialog-grabber';
      var kicker=document.createElement('div');kicker.className='lini-dialog-kicker';safeText(kicker,'LINI / ПРИГЛАШЕНИЕ');
      var title=document.createElement('h2');title.className='lini-dialog-title';safeText(title,'Тебя пригласили в группу');
      var copy=document.createElement('p');copy.className='lini-dialog-note';copy.style.cssText='font-size:13px;line-height:1.55;margin:0 4px 18px;';safeText(copy,(invite.fromName||'Пользователь')+' приглашает тебя в группу «'+(invite.groupName||'Без названия')+'».');
      var row=document.createElement('div');row.style.cssText='display:flex;gap:9px;';
      var decline=document.createElement('button');decline.type='button';decline.className='lini-group-submit';decline.style.cssText='flex:1;background:var(--surface)!important;color:var(--ink)!important;';safeText(decline,'Не сейчас');
      var accept=document.createElement('button');accept.type='button';accept.className='auth-primary';accept.style.cssText='flex:1;';safeText(accept,'Вступить');
      var finished=false,touchStartY=0,touchStartX=0,dragY=0,tracking=false;
      function finish(value){if(finished)return;finished=true;overlay.remove();resolve(value);}
      decline.addEventListener('click',function(){finish(false);});accept.addEventListener('click',function(){finish(true);});
      overlay.addEventListener('click',function(e){if(e.target===overlay)finish(null);});
      panel.addEventListener('touchstart',function(e){
        if(finished||!e.touches||e.touches.length!==1)return;
        var t=e.touches[0];touchStartY=t.clientY;touchStartX=t.clientX;dragY=0;tracking=panel.scrollTop<=0;
        panel.style.transition='none';
      },{passive:true});
      panel.addEventListener('touchmove',function(e){
        if(!tracking||!e.touches||e.touches.length!==1)return;
        var t=e.touches[0],dy=t.clientY-touchStartY,dx=t.clientX-touchStartX;
        if(dy<=0||Math.abs(dx)>Math.abs(dy))return;
        dragY=Math.min(180,dy);panel.style.transform='translate3d(0,'+dragY+'px,0)';panel.style.opacity=String(Math.max(.45,1-dragY/260));
        if(e.cancelable)e.preventDefault();
      },{passive:false});
      function endSwipe(){
        if(!tracking)return;tracking=false;
        if(dragY>85){finish(null);return;}
        panel.style.transition='transform .22s ease, opacity .22s ease';panel.style.transform='translate3d(0,0,0)';panel.style.opacity='1';dragY=0;
      }
      panel.addEventListener('touchend',endSwipe,{passive:true});panel.addEventListener('touchcancel',endSwipe,{passive:true});
      row.append(decline,accept);panel.append(grip,kicker,title,copy,row);overlay.appendChild(panel);document.body.appendChild(overlay);
    });
  }
  async function liniRespondToGroupInvite(inviteId,accept){
    var stage='загрузки приглашения';
    var inviteRef=db.collection('users').doc(uid).collection('groupInvites').doc(inviteId);
    var chatRef=db.collection('chats').doc(inviteId);
    try{
      var inviteSnap=await inviteRef.get();
      if(!inviteSnap.exists)throw new Error('Приглашение не найдено по UID текущего аккаунта.');
      var invite=inviteSnap.data()||{};
      if(invite.to!==uid)throw new Error('Приглашение адресовано другому аккаунту.');
      if(invite.status!=='pending'){
        if(invite.status==='accepted'){
          stage='проверки уже принятого приглашения';
          var alreadyChat=await chatRef.get();
          if(alreadyChat.exists&&(alreadyChat.data().participants||[]).indexOf(uid)!==-1){
            openRealChat(inviteId,null,alreadyChat.data().name||invite.groupName||'Группа');
            return true;
          }
        }
        throw new Error('Приглашение уже обработано. Его статус: '+String(invite.status||'не указан')+'.');
      }
      if(!accept){
        stage='отклонения приглашения';
        await inviteRef.update({status:'rejected',respondedAt:firebase.firestore.FieldValue.serverTimestamp()});
        return true;
      }
      stage='чтения группы по приглашению';
      var chatSnap=await chatRef.get();
      if(!chatSnap.exists)throw new Error('Документ группы не найден.');
      var group=chatSnap.data()||{};
      if(group.isGroup!==true)throw new Error('Документ приглашения не связан с группой.');
      var participants=Array.isArray(group.participants)?group.participants:[];
      if(participants.indexOf(uid)!==-1){
        stage='подтверждения уже существующего участия';
        await inviteRef.update({status:'accepted',respondedAt:firebase.firestore.FieldValue.serverTimestamp()});
        openRealChat(inviteId,null,group.name||invite.groupName||'Группа');
        return true;
      }
      if(group.deleting===true)throw new Error('Группа закрывается и больше не принимает участников.');
      stage='одновременного добавления участника и подтверждения приглашения';
      var batch=db.batch();
      batch.update(chatRef,{participants:firebase.firestore.FieldValue.arrayUnion(uid)});
      batch.update(inviteRef,{status:'accepted',respondedAt:firebase.firestore.FieldValue.serverTimestamp()});
      await batch.commit();
      stage='открытия группового чата';
      var joined=await chatRef.get();
      if(!joined.exists||(joined.data().participants||[]).indexOf(uid)===-1)throw new Error('Firebase подтвердил запрос, но участник не появился в составе группы.');
      openRealChat(inviteId,null,joined.data().name||invite.groupName||'Группа');
      return true;
    }catch(error){
      error.liniGroupInviteStage=error.liniGroupInviteStage||stage;
      throw error;
    }
  }
  function liniShowGroupInviteFailure(inviteId,invite,accept,error){
    var stage=error.liniGroupInviteStage||'обработки приглашения';
    var details='Этап: '+stage+'\n'+(error.code?error.code+': ':'')+(error.message||'Неизвестная ошибка.');
    console.error('Group invite failed:',{inviteId:inviteId,stage:stage,code:error.code,message:error.message,error:error});
    var retry=function(){
      liniRespondToGroupInvite(inviteId,accept).catch(function(nextError){
        liniShowGroupInviteFailure(inviteId,invite,accept,nextError);
      });
    };
    liniShowGroupNotice('Не удалось обработать приглашение',details+'\n\nПриглашение не принято. Можно повторить попытку.',true,'Повторить',retry);
  }
  function watchHiddenChats(){if(hiddenUnsub)hiddenUnsub();if(!uid||!db)return;hiddenUnsub=db.collection('users').doc(uid).collection('hiddenChats').onSnapshot(function(snap){hiddenChatIds=Object.create(null);snap.forEach(function(d){hiddenChatIds[d.id]=d.data()||{};});liniSaveLocalData();paintRows();},function(e){console.warn('Hidden chats listener:',e);if(window.liniRecoverAfterSendError)window.liniRecoverAfterSendError(e,'hidden-chats-listener');});}
  function scheduleSecondaryBackendListeners(expectedUid){if(secondaryListenersTimer){clearTimeout(secondaryListenersTimer);secondaryListenersTimer=null;}var run=function(){secondaryListenersTimer=null;if(uid!==expectedUid||!db||window.liniOfflineMode)return;if(!hiddenUnsub)watchHiddenChats();if(!contactsUnsub)watchContacts();if(!groupInvitesUnsub)watchGroupInvites();};if(typeof window.requestIdleCallback==='function')window.requestIdleCallback(run,{timeout:3500});else secondaryListenersTimer=setTimeout(run,1800);}
  function watchGroupInvites(){
    if(groupInvitesUnsub)groupInvitesUnsub();
    groupInvitesUnsub=db.collection('users').doc(uid).collection('groupInvites').where('status','==','pending').onSnapshot(function(snapshot){
      snapshot.docChanges().forEach(function(change){
        if(change.type!=='added'&&change.type!=='modified')return;
        var invite=change.doc.data()||{},inviteId=change.doc.id;
        if(invite.status!=='pending')return;
        var inviteVersion=String(invite.inviteToken||(
          invite.createdAt&&typeof invite.createdAt.toMillis==='function'?invite.createdAt.toMillis():
          invite.createdAt&&invite.createdAt.seconds?invite.createdAt.seconds:'legacy'
        ));
        if(seenGroupInvitePrompts[inviteId]===inviteVersion)return;
        seenGroupInvitePrompts[inviteId]=inviteVersion;
        setTimeout(async function(){
          if(!uid||!inviteId)return;
          var accept=await showGroupInvitePrompt(invite);
          if(accept===null)return;
          try{
            await liniRespondToGroupInvite(inviteId,accept);
            if(!accept)liniShowGroupNotice('Приглашение отклонено','Ты не вступил(а) в эту группу.',false);
          }catch(error){
            liniShowGroupInviteFailure(inviteId,invite,accept,error);
          }
        },250);
      });
    },function(error){
      console.error('Group invites listener failed:',error);
      requestBackendReconnect('group-invites',false);
      liniShowGroupNotice('Не удалось загрузить приглашения',(error.code?error.code+': ':'')+(error.message||'Проверь подключение и правила доступа Firestore.'),true);
    });
  }
  function tryOpenNotificationChat(){
    var params=new URLSearchParams(window.location.search);
    var requested=params.get('openChat');
    if(!requested||!uid)return;
    var row=chatRows.find(function(item){return item.id===requested;});
    if(!row)return;
    params.delete('openChat');
    var query=params.toString();
    var cleanUrl=window.location.pathname+(query?'?'+query:'')+window.location.hash;
    window.history.replaceState({},'',cleanUrl);
    var peer=profileCache[row.other]||contactProfileCache[row.other]||{};
    openRealChat(row.id,row.other,peer.displayName||peer.username||row.name||'Пользователь');
  }
  function applyCurrentProfileToUI(d){d=d||{};var name=d.displayName||userEmailName(),avatarUrl=d.avatarUrl||d.avatarKey||'';window.liniCurrentProfileData=Object.assign({},d);if(window.liniRenderProfileRewards)window.liniRenderProfileRewards(d);renderPrivacySettings(d);if(document.activeElement!==el('profileNameInput'))el('profileNameInput').value=name;if(document.activeElement!==el('profileUsernameInput'))el('profileUsernameInput').value=d.username||'';paintAvatar(el('profileAvatar'),avatarUrl,name);paintAvatar(el('headerProfileAvatar'),avatarUrl,name);if(window.liniApplyCompactRewardStyle)window.liniApplyCompactRewardStyle(el('headerProfileAvatar'),d.mirrorFeaturedReward,null);el('profileAccountHint').textContent=(d.role==='creator'?'Создатель LINI · ':'Аккаунт: ')+(d.email||(auth&&auth.currentUser&&auth.currentUser.email)||'');}
  function restoreCachedCurrentProfile(){if(!uid)return;try{var raw=localStorage.getItem('lini-profile-cache-v1:'+uid);if(!raw)return;var cached=JSON.parse(raw);if(cached&&typeof cached==='object')applyCurrentProfileToUI(cached);}catch(error){console.warn('Cached own profile:',error);}}
  function saveCachedCurrentProfile(data){if(!uid||!data)return;try{var cached={};['displayName','username','email','role','avatarUrl','avatarKey','mirrorFeaturedReward','privacy'].forEach(function(key){var value=data[key];if(value===undefined||value===null)return;if(typeof value==='string'&&value.length>260000)return;cached[key]=value;});localStorage.setItem('lini-profile-cache-v1:'+uid,JSON.stringify(cached));}catch(error){console.warn('Own profile cache save:',error);}}
  function liniRefreshMyChatPreviews(profile){
    if(!uid||!db||!profile)return Promise.resolve();
    var ownerUid=uid,ownerDb=db,profilePrivacy=profile.privacy||{},avatarAllowed=profilePrivacy.profileVisibility!=='nobody'&&profilePrivacy.profilePhoto!=='nobody',avatarUrl=avatarAllowed?String(profile.photoUrl||profile.avatarUrl||profile.photoURL||profile.photo||''):'',preview={
      displayName:String(profile.displayName||'Пользователь'),
      username:String(profile.username||''),photoUrl:avatarUrl,avatarUrl:avatarUrl,avatarKey:String(profile.avatarKey||'')
    };
    return ownerDb.collection('chats').where('participants','array-contains',ownerUid).get().then(function(snapshot){
      if(uid!==ownerUid||db!==ownerDb)return;
      var commits=[],batch=ownerDb.batch(),writes=0;
      snapshot.docs.forEach(function(doc){
        var old=(doc.data()||{}).participantsPreview||{},prior=old[ownerUid]||{};
        if(prior.displayName===preview.displayName&&prior.username===preview.username&&
           (prior.photoUrl||prior.avatarUrl||'')===preview.photoUrl&&(prior.avatarUrl||'')===preview.avatarUrl&&(prior.avatarKey||'')===preview.avatarKey)return;
        var patch={};patch['participantsPreview.'+ownerUid]=preview;
        batch.update(doc.ref,patch);writes++;
        if(writes>=400){commits.push(batch.commit());batch=ownerDb.batch();writes=0;}
      });
      if(writes)commits.push(batch.commit());
      return Promise.all(commits);
    }).catch(function(error){console.warn('LINI own chat preview refresh deferred:',error);});
  }
  function liniSyncPublicProfile(data){
    if(!uid||!db||!data)return Promise.resolve();
    var source=data||{},privacy=source.privacy||{},publicPrivacy={};
    ['addToGroups','sendMessages','onlineStatus','lastSeen','profilePhoto','profileVisibility'].forEach(function(key){
      if(typeof privacy[key]==='string')publicPrivacy[key]=privacy[key];
    });
    var username=typeof source.username==='string'?source.username.trim():'';
    if(!/^[a-zA-Zа-яА-ЯёЁ0-9_]{3,20}$/.test(username)){
      username='user_'+String(uid).replace(/[^a-z0-9]/gi,'').slice(0,10).toLowerCase();
    }
    var usernameLower=username.toLowerCase();
    var displayName=String(source.displayName||source.name||'').trim()||'Пользователь';
    var avatarUrl=source.avatarUrl||source.photoURL||source.photoUrl||source.photo||'';
    var publicRef=db.collection('publicProfiles').doc(uid);
    var profile={uid:uid,displayName:displayName,username:username,usernameLower:usernameLower,updatedAt:firebase.firestore.FieldValue.serverTimestamp(),privacy:publicPrivacy};
    profile.avatarUrl=String(avatarUrl||'');profile.photoUrl=String(avatarUrl||'');
    ['avatarKey','role','mirrorFeaturedReward','mirrorUnlockedAwards','createdAt'].forEach(function(key){
      if(source[key]!==undefined&&source[key]!==null)profile[key]=source[key];
    });
    var writeProfile=privacy.profileVisibility==='nobody'
      ?publicRef.delete().catch(function(){return publicRef.set({uid:uid,usernameLower:'',privacy:publicPrivacy,updatedAt:firebase.firestore.FieldValue.serverTimestamp()},{merge:true});})
      :publicRef.set(profile,{merge:true});
    return writeProfile.then(function(){
      return liniRefreshMyChatPreviews({displayName:displayName,username:username,avatarUrl:avatarUrl,photoUrl:avatarUrl,avatarKey:source.avatarKey||'',privacy:privacy});
    });
  }
  function liniWatchPeerPresence(targetUid){if(!targetUid||presenceUnsubs[targetUid]||!db)return;presenceUnsubs[targetUid]=db.collection('users').doc(targetUid).collection('private').doc('presence').onSnapshot(function(snap){var presence=snap.exists?snap.data()||{}:{};presenceCache[targetUid]=presence;var base=profileCache[targetUid]||contactProfileCache[targetUid]||{};var merged=Object.assign({},base,presence);profileCache[targetUid]=merged;if(contactIds[targetUid])contactProfileCache[targetUid]=merged;renderChatPresence();renderChatListPresence();},function(error){console.warn('Peer presence listener:',error);});}
  function loadProfile(){if(myProfileUnsub)myProfileUnsub();myProfileUnsub=db.collection('users').doc(uid).onSnapshot({includeMetadataChanges:true},function(snap){if(snap.metadata&&!snap.metadata.fromCache)markBackendStartupReady('profile');if(!snap.exists&&snap.metadata&&snap.metadata.fromCache&&window.liniCurrentProfileData)return;var d=snap.exists?snap.data()||{}:{};if(snap.metadata&&snap.metadata.fromCache&&window.liniCurrentProfileData)d=Object.assign({},window.liniCurrentProfileData,d);applyCurrentProfileToUI(d);if(snap.exists&&!snap.metadata.fromCache){saveCachedCurrentProfile(d);liniSyncPublicProfile(d).catch(function(error){console.warn('Own public profile sync unavailable:',error);});}},function(e){console.error('Profile listener:',e);el('profileSaveHint').textContent='Не удалось загрузить профиль: '+e.message;requestBackendReconnect('profile',false);});}
  window.liniSavePrivacySettings=async function(patch){
    if(!uid||!db)throw new Error('Аккаунт ещё загружается.');
    var allowed={addToGroups:['everyone','contacts','mutual','nobody'],sendMessages:['everyone','contacts','mutual'],onlineStatus:['everyone','contacts','mutual','nobody'],lastSeen:['everyone','contacts','mutual','nobody'],profilePhoto:['everyone','contacts','mutual','nobody'],profileVisibility:['everyone','nobody']};
    Object.keys(patch||{}).forEach(function(key){if(!allowed[key]||allowed[key].indexOf(patch[key])<0)throw new Error('Недопустимое значение настройки: '+key);});
    await db.collection('users').doc(uid).set({privacy:Object.assign({},(window.liniCurrentProfileData||{}).privacy||{},patch)},{merge:true});
    window.liniCurrentProfileData=Object.assign({},window.liniCurrentProfileData||{},{privacy:Object.assign({},(window.liniCurrentProfileData||{}).privacy||{},patch)});
    return true;
  };
  function bindPrivacySettings(){
    var card=el('liniPrivacySettings');if(!card||card.dataset.bound==='1')return;card.dataset.bound='1';
    card.addEventListener('change',async function(event){
      var select=event.target.closest('select[data-lini-privacy]');if(!select)return;
      var key=select.dataset.liniPrivacy,status=el('liniPrivacySaveStatus'),oldValue=(window.liniCurrentProfileData&&window.liniCurrentProfileData.privacy&&window.liniCurrentProfileData.privacy[key])||'everyone';
      select.disabled=true;if(status)status.textContent='Сохраняем…';
      try{await window.liniSavePrivacySettings({[key]:select.value});if(status)status.textContent='✓ Настройка сохранена';}
      catch(error){select.value=oldValue;if(status)status.textContent='Не удалось сохранить: '+error.message;}
      finally{select.disabled=false;}
    });
  }
  function renderPrivacySettings(data){
    bindPrivacySettings();var privacy=data&&data.privacy||{};
    document.querySelectorAll('#liniPrivacySettings select[data-lini-privacy]').forEach(function(select){var value=privacy[select.dataset.liniPrivacy]||'everyone';if(Array.prototype.some.call(select.options,function(option){return option.value===value;}))select.value=value;});
  }
  function userEmailName(){var email=(auth&&auth.currentUser&&auth.currentUser.email)||(window.liniCurrentProfileData&&window.liniCurrentProfileData.email)||'';return (email||'Пользователь').split('@')[0];}
  window.liniSaveProfileRemote=async function(){if(!uid)return;var name=el('profileNameInput').value.trim(),username=el('profileUsernameInput').value.trim().replace(/^@/,'');var lower=username.toLowerCase();if(!name){el('profileSaveHint').textContent='Введи имя.';return;}if(!/^[a-zA-Zа-яА-ЯёЁ0-9_]{3,20}$/.test(username)){el('profileSaveHint').textContent='Никнейм: 3–20 символов, буквы, цифры или _. ';return;}try{var taken=await db.collection('publicProfiles').where('usernameLower','==',lower).limit(2).get();if(taken.docs.some(function(d){return d.id!==uid;})){el('profileSaveHint').textContent='Этот никнейм уже занят. Выбери другой.';return;}var profilePatch={uid:uid,displayName:name,username:username,usernameLower:lower,email:auth.currentUser.email};await db.collection('users').doc(uid).set(profilePatch,{merge:true});var avatarUrl=(window.liniCurrentProfileData||{}).avatarUrl||'';if(avatarUrl&&window.liniApplyAvatar){window.liniApplyAvatar(el('profileAvatar'),avatarUrl);window.liniApplyAvatar(el('headerProfileAvatar'),avatarUrl);}else{safeText(el('profileAvatar'),initials(name));safeText(el('headerProfileAvatar'),initials(name));}el('profileSaveHint').textContent='✓ Изменения сохранены';el('profileSaveHint').style.color='var(--lime)';}catch(e){el('profileSaveHint').textContent='Не удалось сохранить: '+e.message;el('profileSaveHint').style.color='#d98b82';}};
  function ensureChatListMoreButton(){var list=el('chatList');if(!list)return null;var button=el('liniChatListMore');if(!button){button=document.createElement('button');button.id='liniChatListMore';button.type='button';button.className='lini-more-button';button.textContent='Загрузить ещё диалоги';button.style.cssText='display:block;width:100%;margin:12px 0 20px;padding:13px;border:1px solid var(--line);border-radius:14px;background:var(--surface);color:var(--ink);font:600 12px inherit;';button.addEventListener('click',window.liniLoadMoreChats);}button.style.display=chatListHasMore?'block':'none';button.disabled=chatListLoadingMore;button.textContent=chatListLoadingMore?'Загружаем…':'Загрузить ещё диалоги';list.appendChild(button);return button;}
  window.liniLoadMoreChats=async function(){if(!uid||!db||!chatListHasMore||chatListLoadingMore||!chatListCursorDoc)return;var ownerUid=uid,ownerDb=db;chatListLoadingMore=true;ensureChatListMoreButton();try{var page=await ownerDb.collection('chats').where('participants','array-contains',ownerUid).orderBy('updatedAt','desc').startAfter(chatListCursorDoc).limit(30).get();if(uid!==ownerUid||db!==ownerDb)return;var existing=Object.create(null);chatRows.forEach(function(row){existing[row.id]=row;});page.docs.forEach(function(doc){var d=doc.data()||{},members=d.participants||[],isGroup=d.isGroup===true,other=isGroup?null:members.find(function(id){return id!==ownerUid;});if(!isGroup&&!other)return;existing[doc.id]={id:doc.id,data:d,other:other,isGroup:isGroup,name:isGroup?(d.name||'Группа'):'Пользователь',avatarUrl:d.avatarDataUrl||''};});chatRows=Object.keys(existing).map(function(id){return existing[id];});if(page.docs.length)chatListCursorDoc=page.docs[page.docs.length-1];chatListPagingStarted=true;chatListHasMore=page.docs.length===30;liniSaveLocalData();paintRows();}catch(error){console.warn('Chat list pagination:',error);if(window.liniShowNetworkStatus)window.liniShowNetworkStatus('Не удалось загрузить старые диалоги');}finally{chatListLoadingMore=false;ensureChatListMoreButton();}};
  var liniAvatarFallbackRequests=Object.create(null),liniAvatarFallbackLastAttempt=Object.create(null);
  function liniAvatarValue(source){source=source||{};var values=[source.photoUrl,source.avatarUrl,source.photoURL,source.photo,source.avatarKey];for(var i=0;i<values.length;i++){var value=typeof values[i]==='string'?values[i].trim():'';if(value&&/^(https?:\/\/|data:image\/|blob:)/i.test(value))return value;}return '';}
  function liniNormalizePeerProfile(source){var data=Object.assign({},source||{}),url=liniAvatarValue(data);if(url){data.photoUrl=url;data.avatarUrl=url;}return data;}
  function liniCachePeerAvatar(targetUid,url){if(!targetUid||!url)return;try{localStorage.setItem('lini-peer-avatar-v1:'+targetUid,url);}catch(e){}}
  function liniCachePeerPublicProfile(targetUid,profile){if(!targetUid||!profile)return;try{var safe={};['displayName','username','photoUrl','avatarUrl','avatarKey','role','mirrorFeaturedReward'].forEach(function(key){if(profile[key]!==undefined&&profile[key]!==null)safe[key]=profile[key];});localStorage.setItem('lini-peer-public-profile-v1:'+targetUid,JSON.stringify(safe));}catch(e){}}
  function liniReadPeerPublicProfile(targetUid){try{var raw=localStorage.getItem('lini-peer-public-profile-v1:'+targetUid);return raw?liniNormalizePeerProfile(JSON.parse(raw)):null;}catch(e){return null;}}
  function liniResolveChatPeerAvatar(row){if(!row||row.isGroup||!row.other)return '';var peerId=row.other,preview=row.data&&row.data.participantsPreview&&row.data.participantsPreview[peerId]||{},publicCached=liniReadPeerPublicProfile(peerId)||{},cachedUrl='';try{cachedUrl=localStorage.getItem('lini-peer-avatar-v1:'+peerId)||'';}catch(e){}return liniAvatarValue(preview)||liniAvatarValue(profileCache[peerId])||liniAvatarValue(contactProfileCache[peerId])||liniAvatarValue(publicCached)||cachedUrl;}
  function liniFetchPeerAvatar(targetUid,forceRefresh){if(!targetUid||!db)return Promise.resolve(null);if(forceRefresh){delete liniAvatarFallbackLastAttempt[targetUid];delete liniAvatarFallbackRequests[targetUid];}if(liniAvatarFallbackRequests[targetUid])return liniAvatarFallbackRequests[targetUid];if(liniAvatarFallbackLastAttempt[targetUid]&&Date.now()-liniAvatarFallbackLastAttempt[targetUid]<5000){var recentProfile=profileCache[targetUid]||contactProfileCache[targetUid]||liniReadPeerPublicProfile(targetUid)||null;if(recentProfile&&liniAvatarValue(recentProfile))return Promise.resolve(recentProfile);}liniAvatarFallbackLastAttempt[targetUid]=Date.now();var targetDb=db;var request=targetDb.collection('publicProfiles').doc(targetUid).get({source:'server'}).then(function(snap){return snap.exists?liniNormalizePeerProfile(snap.data()):null;}).catch(function(){return null;}).then(function(profile){if(profile&&liniAvatarValue(profile))return profile;return targetDb.collection('users').doc(targetUid).get({source:'server'}).then(function(snap){return snap.exists?liniNormalizePeerProfile(snap.data()):profile;}).catch(function(){return profile;});}).then(function(profile){if(uid&&db===targetDb&&profile){profileCache[targetUid]=Object.assign({},profileCache[targetUid]||{},profile);if(contactIds[targetUid])contactProfileCache[targetUid]=Object.assign({},contactProfileCache[targetUid]||{},profile);var url=liniAvatarValue(profile);if(url)liniCachePeerAvatar(targetUid,url);liniCachePeerPublicProfile(targetUid,profile);schedulePeerProfileRender();}return profile;}).finally(function(){delete liniAvatarFallbackRequests[targetUid];});liniAvatarFallbackRequests[targetUid]=request;return request;}
  function liniPaintChatRowAvatar(node,row,name){if(!node||!row||row.isGroup)return;var targetUid=row.other,url=liniResolveChatPeerAvatar(row);if(!targetUid){paintAvatar(node,'',name);return;}if(!url){liniFetchPeerAvatar(targetUid).then(function(profile){var fresh=liniAvatarValue(profile);if(fresh&&node.isConnected){node.dataset.liniAvatarFailedUrl='';node.dataset.liniAvatarRequestedUrl=fresh;liniCachePeerAvatar(targetUid,fresh);window.liniApplyAvatar?window.liniApplyAvatar(node,fresh,function(){node.dataset.liniAvatarRequestedUrl='';paintAvatar(node,'',name);}):paintAvatar(node,fresh,name);}else if(node.isConnected)paintAvatar(node,'',name);});return;}if(node.dataset.liniAvatarFailedUrl===url){paintAvatar(node,'',name);return;}if(node.dataset.liniAvatarRequestedUrl===url&&node.style.backgroundImage)return;node.dataset.liniAvatarRequestedUrl=url;if(window.liniApplyAvatar){window.liniApplyAvatar(node,url,function(){if(!node.isConnected||node.dataset.liniAvatarFallbackFor===url)return;node.dataset.liniAvatarFallbackFor=url;liniFetchPeerAvatar(targetUid,true).then(function(profile){if(!node.isConnected)return;var fresh=liniAvatarValue(profile);if(fresh&&fresh!==url){node.dataset.liniAvatarFailedUrl='';window.liniApplyAvatar(node,fresh,function(){node.dataset.liniAvatarFailedUrl=fresh;paintAvatar(node,'',name);});}else{node.dataset.liniAvatarFailedUrl=url;node.dataset.liniAvatarRequestedUrl='';paintAvatar(node,'',name);}});});}else paintAvatar(node,url,name);liniCachePeerAvatar(targetUid,url);}
  window.liniRefreshMyChatPreviews=liniRefreshMyChatPreviews;
  function liniChatClearTime(chatId){var record=hiddenChatIds[chatId];return record?timestampMillis(record.deletedAt||record.updatedAt):0;}function liniChatIsHidden(chat){var record=hiddenChatIds[chat.id];if(!record)return false;var clearedAt=timestampMillis(record.deletedAt||record.updatedAt),updatedAt=timestampMillis(chat.data&&chat.data.updatedAt);return !clearedAt||updatedAt<=clearedAt;}function paintRows(){if(!window.__liniFirstChatListRenderMarked){window.__liniFirstChatListRenderMarked=true;if(window.liniPerfMark)window.liniPerfMark('first-chat-list-render');}var rows=chatRows.filter(function(r){return !liniChatIsHidden(r);}).map(function(r){var preview=r.data&&r.data.participantsPreview&&r.data.participantsPreview[r.other]||{},ud=Object.assign({},preview,contactProfileCache[r.other]||{},profileCache[r.other]||{});return Object.assign({},r,{name:r.isGroup?(r.data.name||r.name||'Группа'):(ud.displayName||ud.username||r.name||'Пользователь'),email:ud.email||r.email||'',username:ud.username||r.username||'',avatarUrl:r.isGroup?(r.data.avatarDataUrl||''):liniResolveChatPeerAvatar(r),role:ud.role||'',mirrorFeaturedReward:ud.mirrorFeaturedReward||null,data:r.data});});rows.sort(function(a,b){var x=a.data.updatedAt&&a.data.updatedAt.toMillis?a.data.updatedAt.toMillis():0;var y=b.data.updatedAt&&b.data.updatedAt.toMillis?b.data.updatedAt.toMillis():0;return y-x;});rows.unshift({id:SAVED_CHAT_ID,other:null,name:'Избранное',isSaved:true,data:{}});renderChats(rows);renderPeople(rows);tryOpenNotificationChat();if(activeOther){var active=rows.find(function(r){return r.other===activeOther;});if(active){safeText(el('chatTitle'),active.name);paintAvatar(el('chatAvatar'),active.avatarUrl,active.name);if(window.liniApplyCompactRewardStyle)window.liniApplyCompactRewardStyle(el('chatAvatar'),active.mirrorFeaturedReward,el('chatTitle'));}}}
  function watchChats(){
    if(chatsUnsub)chatsUnsub();firstChatSnapshot=true;chatListCursorDoc=null;chatListHasMore=false;chatListPagingStarted=false;
    chatsUnsub=db.collection('chats').where('participants','array-contains',uid).orderBy('updatedAt','desc').limit(30).onSnapshot({includeMetadataChanges:true},function(snap){
      // Preserve locally saved chats while Firestore is serving an incomplete cache snapshot.
      var needed=Object.create(null);
      var isCacheSnapshot=!!(snap.metadata&&snap.metadata.fromCache);
      if(!isCacheSnapshot)markBackendStartupReady('chats');
      var incomingChatRows=snap.docs.map(function(doc){var d=doc.data(),members=d.participants||[];if(d.isGroup===true){members.forEach(function(id){if(id!==uid){needed[id]=true;if(!profileCache[id]){var cachedGroupProfile=liniReadPeerPublicProfile(id);if(cachedGroupProfile)profileCache[id]=cachedGroupProfile;else{try{var cachedGroupAvatar=localStorage.getItem('lini-peer-avatar-v1:'+id);if(cachedGroupAvatar)profileCache[id]={photoUrl:cachedGroupAvatar,avatarUrl:cachedGroupAvatar};}catch(e){}}}}});return {id:doc.id,data:d,other:null,isGroup:true,name:d.name||'Группа',avatarUrl:d.avatarDataUrl||''};}var other=members.find(function(x){return x!==uid;});if(other){needed[other]=true;if(!profileCache[other]){var cachedPublic=liniReadPeerPublicProfile(other);if(cachedPublic)profileCache[other]=cachedPublic;else{try{var cachedAvatar=localStorage.getItem('lini-peer-avatar-v1:'+other);if(cachedAvatar)profileCache[other]={photoUrl:cachedAvatar,avatarUrl:cachedAvatar};}catch(e){}}}}return other?{id:doc.id,data:d,other:other,name:'Пользователь'}:null;}).filter(Boolean);
      if(isCacheSnapshot){
        var mergedCachedRows=Object.create(null);
        chatRows.forEach(function(row){if(row&&row.id)mergedCachedRows[row.id]=row;});
        incomingChatRows.forEach(function(row){mergedCachedRows[row.id]=row;});
        chatRows=Object.keys(mergedCachedRows).map(function(id){return mergedCachedRows[id];});
        chatRows.forEach(function(row){var members=(row.data&&row.data.participants)||[];members.forEach(function(id){if(id!==uid)needed[id]=true;});});
      }else{
        var mergedServerRows=Object.create(null);
        chatRows.forEach(function(row){if(row&&row.id)mergedServerRows[row.id]=row;});
        incomingChatRows.forEach(function(row){mergedServerRows[row.id]=row;});
        chatRows=Object.keys(mergedServerRows).map(function(id){return mergedServerRows[id];});
      }
      if(!isCacheSnapshot&&!chatListPagingStarted&&snap.docs&&snap.docs.length){chatListCursorDoc=snap.docs[snap.docs.length-1];chatListHasMore=snap.docs.length===30;}
      snap.docs.forEach(function(doc){var unread=Number((doc.data().unreadCounts||{})[uid]||0);if(doc.id===activeChatId&&unread>0)doc.ref.update('unreadCounts.'+uid,0).catch(function(e){console.warn('Active chat read state:',e);});});
      Object.keys(profileUnsubs).forEach(function(id){if(!needed[id]){profileUnsubs[id]();delete profileUnsubs[id];delete profileCache[id];if(!contactProfileUnsubs[id]){if(presenceUnsubs[id]){presenceUnsubs[id]();delete presenceUnsubs[id];}delete presenceCache[id];delete profileServerConfirmed[id];delete profileDataSignatures[id];}}});
      // A single profile listener serves both the local cache and live server updates.
      // Avoid duplicate forced-server get() requests for every chat participant.
      Object.keys(needed).forEach(function(id){
        var previewRow=chatRows.find(function(row){return row.other===id;});
        var preview=previewRow&&previewRow.data&&previewRow.data.participantsPreview&&previewRow.data.participantsPreview[id];
        if(preview)profileCache[id]=Object.assign({},profileCache[id]||{},liniNormalizePeerProfile(preview));
        var cachedPeer=profileCache[id]||contactProfileCache[id]||{};
        var cachedAvatar=liniAvatarValue(cachedPeer);
        if(preview&&preview.displayName&&cachedAvatar&&profileServerConfirmed[id]){return;}
        // Reuse the contact profile listener when one already exists. A second
        // listener for the same user only duplicates reads and network traffic.
        if(contactProfileUnsubs[id]){
          if(!profileCache[id])profileCache[id]=contactProfileCache[id]||{};
          return;
        }
        if(!profileUnsubs[id])profileUnsubs[id]=db.collection('publicProfiles').doc(id).onSnapshot({includeMetadataChanges:true},function(usnap){
          if(usnap.metadata&&!usnap.metadata.fromCache)profileServerConfirmed[id]=true;
          var priorProfile=profileCache[id]||contactProfileCache[id]||{};var data=liniNormalizePeerProfile(Object.assign({},priorProfile,usnap.exists?usnap.data()||{}:{},presenceCache[id]||{}));if(!liniAvatarValue(data)){var priorAvatar=liniAvatarValue(priorProfile);data.avatarUrl=priorAvatar;data.photoUrl=priorAvatar;}if(usnap.exists&&!usnap.metadata.fromCache)liniWatchPeerPresence(id);
          /* Firestore may emit an empty local-cache profile before the server copy arrives.
             Never let that temporary snapshot erase a name or avatar already on screen. */
          if(usnap.metadata&&usnap.metadata.fromCache){var cachedProfile=profileCache[id]||contactProfileCache[id]||{};data=Object.assign({},cachedProfile,data);}
          var signature;try{signature=JSON.stringify(data);}catch(e){signature='[profile-update]';}var changed=profileDataSignatures[id]!==signature;profileDataSignatures[id]=signature;
          profileCache[id]=data;
          if(contactIds[id])contactProfileCache[id]=data;
          if(activeOther===id){var activePeerName=data.displayName||data.username||'Пользователь';safeText(el('chatTitle'),activePeerName);paintAvatar(el('chatAvatar'),data.avatarUrl||data.avatarKey||'',activePeerName);renderChatPresence();}
          if(!changed)return;
          liniSaveLocalData();
          var freshAvatar=liniAvatarValue(data);if(freshAvatar)liniCachePeerAvatar(id,freshAvatar);liniCachePeerPublicProfile(id,data);
          schedulePeerProfileRender();if(activeOther===id)renderChatPresence();
        },function(e){profileServerConfirmed[id]=false;console.warn('Profile listener:',e);requestBackendReconnect('peer-profile',false);});
      });
      if(!firstChatSnapshot&&!isCacheSnapshot)snap.docChanges().forEach(function(change){if(change.type==='modified'){var d=change.doc.data();if(d.lastSenderId&&d.lastSenderId!==uid&&activeChatId!==change.doc.id){var other=(d.participants||[]).find(function(x){return x!==uid;});var p=profileCache[other]||{};showIncomingNotice(chatRows.find(function(r){return r.id===change.doc.id;}),p.displayName||p.username||'Новое сообщение',d.lastMessage||'Новое сообщение');}}});
      if(!isCacheSnapshot)firstChatSnapshot=false;
      liniSaveLocalData();paintRows();
    },function(err){console.error('chats',err);if(!chatRows.length)el('chatList').innerHTML='<div class="empty">Не удалось обновить диалоги. Повторяем подключение…</div>';requestBackendReconnect('chats-list',false);});
  }
  var liniPeopleMode='contacts',liniGlobalPeopleCursor=null,liniGlobalPeopleLoading=false,liniGlobalPeopleDone=false,liniGlobalPeopleTerm='',liniGlobalPeopleRequest=0,liniGlobalPeopleRows=Object.create(null);
  window.liniSetPeopleMode=function(mode){
    liniPeopleMode=mode==='global'?'global':'contacts';
    document.querySelectorAll('.lini-people-tab').forEach(function(tab){tab.classList.toggle('active',tab.dataset.peopleMode===liniPeopleMode);});
    var search=el('liniGlobalPeopleSearch'),heading=el('liniPeopleHeading'),more=el('liniPeopleMore');
    if(search)search.style.display=liniPeopleMode==='global'?'flex':'none';
    if(heading)heading.textContent=liniPeopleMode==='global'?'Все пользователи':'Твои контакты';
    if(more)more.style.display=liniPeopleMode==='global'&&!liniGlobalPeopleDone?'block':'none';
    if(liniPeopleMode==='global')liniResetGlobalPeople();else renderPeople();
  };
  function liniResetGlobalPeople(){
    liniGlobalPeopleRequest++;liniGlobalPeopleLoading=false;liniGlobalPeopleCursor=null;liniGlobalPeopleDone=false;liniGlobalPeopleRows=Object.create(null);
    var list=el('contactsList');if(list)list.innerHTML='<div class="empty">Загружаем пользователей LINI…</div>';
    var more=el('liniPeopleMore');if(more){more.style.display='block';more.disabled=true;more.textContent='Загружаем…';}
    liniLoadMoreGlobalPeople();
  }
  window.liniSearchGlobalPeople=function(value){
    liniGlobalPeopleTerm=(value||'').trim().replace(/^@/,'').toLowerCase();
    clearTimeout(window.liniGlobalPeopleSearchTimer);
    window.liniGlobalPeopleSearchTimer=setTimeout(liniResetGlobalPeople,260);
  };
  (function(){
    var peopleScreen=el('contacts');if(!peopleScreen)return;
    peopleScreen.addEventListener('scroll',function(){
      if(liniPeopleMode!=='global'||liniGlobalPeopleDone||liniGlobalPeopleLoading)return;
      if(peopleScreen.scrollHeight-peopleScreen.scrollTop-peopleScreen.clientHeight<260)window.liniLoadMoreGlobalPeople();
    },{passive:true});
  })();
  window.liniLoadMoreGlobalPeople=async function(){
    if(liniPeopleMode!=='global'||liniGlobalPeopleLoading||liniGlobalPeopleDone||!db||!uid)return;
    liniGlobalPeopleLoading=true;var request=liniGlobalPeopleRequest,more=el('liniPeopleMore'),list=el('contactsList');
    if(more){more.disabled=true;more.textContent='Загружаем…';more.style.display='block';}
    try{
      var query=db.collection('publicProfiles').orderBy('usernameLower');
      if(liniGlobalPeopleTerm)query=query.startAt(liniGlobalPeopleTerm).endAt(liniGlobalPeopleTerm+'\uf8ff');
      if(liniGlobalPeopleCursor)query=query.startAfter(liniGlobalPeopleCursor);
      var snap=await query.limit(31).get();if(request!==liniGlobalPeopleRequest)return;
      snap.docs.forEach(function(d){if(d.id===uid)return;var p=d.data()||{};if(!p.usernameLower)return;var peerProfile=liniNormalizePeerProfile(p),peerAvatar=liniAvatarValue(peerProfile);profileCache[d.id]=Object.assign({},profileCache[d.id]||{},peerProfile);liniCachePeerPublicProfile(d.id,peerProfile);if(peerAvatar)liniCachePeerAvatar(d.id,peerAvatar);liniGlobalPeopleRows[d.id]={id:d.id,name:p.displayName||p.username||'Пользователь',username:p.username||'',avatarUrl:peerAvatar,role:p.role||''};});
      if(snap.docs.length)liniGlobalPeopleCursor=snap.docs[snap.docs.length-1];
      liniGlobalPeopleDone=snap.docs.length<31;
      var rows=Object.keys(liniGlobalPeopleRows).map(function(id){return liniGlobalPeopleRows[id];}).sort(function(a,b){return a.name.localeCompare(b.name,'ru');});
      list.innerHTML='';
      if(!rows.length)list.innerHTML='<div class="empty">'+(liniGlobalPeopleTerm?'Никого не нашли. Проверь имя или никнейм.':'Пока нет пользователей с заполненным никнеймом.')+'</div>';
      rows.forEach(function(person){
        var item=document.createElement('button');item.type='button';item.className='modal-contact';
        var av=document.createElement('span');av.className='avatar a1';paintAvatar(av,person.avatarUrl,person.name);
        var label=document.createElement('span');label.style.cssText='display:flex;flex-direction:column;gap:4px;min-width:0;';
        var name=document.createElement('b');name.textContent=person.name;var nick=document.createElement('small');nick.style.cssText='font-size:10px;color:var(--muted);font-weight:500';nick.textContent='@'+person.username;label.append(name,nick);
        var arrow=document.createElement('b');arrow.textContent='›';item.append(av,label,arrow);
        item.addEventListener('click',function(){window.liniOpenPersonProfile({id:person.id,name:person.name,username:person.username,avatarUrl:person.avatarUrl,role:person.role,isContact:!!contactIds[person.id]});});
        list.appendChild(item);
      });
      var count=el('liniPeopleCount');if(count)count.textContent=rows.length+' '+(rows.length===1?'ЧЕЛОВЕК':'ЛЮДЕЙ');
      if(more){more.style.display=liniGlobalPeopleDone?'none':'block';more.disabled=liniGlobalPeopleDone;more.textContent='Показать ещё';}
    }catch(error){if(request===liniGlobalPeopleRequest){console.error('LINI global people directory load failed:',error);list.innerHTML='';var errorNode=document.createElement('div');errorNode.className='empty';errorNode.textContent='Не удалось загрузить пользователей. Попробуй ещё раз.';list.appendChild(errorNode);if(more){more.disabled=false;more.textContent='Повторить';more.style.display='block';}}}
    finally{if(request===liniGlobalPeopleRequest)liniGlobalPeopleLoading=false;}
  };
  function renderPeople(){
    if(liniPeopleMode!=='contacts')return;
    var list=el('contactsList');if(!list)return;
    var rows=Object.keys(contactIds).map(function(id){
      var p=liniNormalizePeerProfile(contactProfileCache[id]||{}),avatar=liniAvatarValue(p);if(!avatar){try{avatar=localStorage.getItem('lini-peer-avatar-v1:'+id)||'';}catch(e){}}
      if(p&&Object.keys(p).length){profileCache[id]=Object.assign({},profileCache[id]||{},p);liniCachePeerPublicProfile(id,p);if(avatar)liniCachePeerAvatar(id,avatar);}
      return {id:id,name:p.displayName||p.username||'Пользователь',username:p.username||'',avatarUrl:avatar,role:p.role||'',mirrorFeaturedReward:p.mirrorFeaturedReward||null};
    }).sort(function(a,b){return a.name.localeCompare(b.name,'ru');});
    var peopleCount=el('liniPeopleCount');if(peopleCount)peopleCount.textContent=rows.length+' '+(rows.length===1?'КОНТАКТ':'КОНТАКТОВ');
    /* Reconcile by uid instead of clearing the container. Presence/profile
       refreshes must never destroy an already loaded avatar element. */
    var existing=Object.create(null);
    Array.prototype.forEach.call(list.querySelectorAll('[data-contact-id]'),function(node){existing[node.dataset.contactId]=node;});
    var keep=Object.create(null);
    if(!rows.length){
      Object.keys(existing).forEach(function(id){existing[id].remove();});
      if(!list.querySelector('.empty')){var empty=document.createElement('div');empty.className='empty';safeText(empty,'Здесь пока пусто. Найди человека по никнейму и добавь его в контакты.');list.appendChild(empty);}
      return;
    }
    var emptyNode=list.querySelector('.empty');if(emptyNode)emptyNode.remove();
    Array.prototype.slice.call(list.children).forEach(function(node){if(!node.hasAttribute('data-contact-id')&&!node.classList.contains('empty'))node.remove();});
    rows.forEach(function(r,index){
      var item=existing[r.id],av,main,name,note;
      if(!item){
        item=document.createElement('div');item.className='chat';item.dataset.contactId=r.id;
        av=document.createElement('div');av.className='avatar a1';
        main=document.createElement('div');main.className='chat-main';
        name=document.createElement('div');name.className='chat-name';
        note=document.createElement('div');note.className='chat-preview';
        main.append(name,note);item.append(av,main);
        item.addEventListener('click',function(){
          var person=item._liniPerson;if(person)window.liniOpenPersonProfile({id:person.id,name:person.name,username:person.username,avatarUrl:person.avatarUrl,role:person.role,isContact:true});
        });
      }else{
        av=item.querySelector('.avatar');name=item.querySelector('.chat-name');note=item.querySelector('.chat-preview');
      }
      item._liniPerson=r;item.dataset.name=(r.name||'').toLowerCase();
      if(name.textContent!==r.name)safeText(name,r.name);
      var nick='@'+(r.username||'участник LINI');if(note.textContent!==nick)safeText(note,nick);
      var avatarUrl=r.avatarUrl||'';
      /* Once a contact avatar URL has been resolved, transient empty profile/presence snapshots must not replace it with initials. */
      var retainedAvatarUrl=item.dataset.liniAvatarUrl||'';
      if(!avatarUrl&&retainedAvatarUrl)avatarUrl=retainedAvatarUrl;
      if(item.dataset.liniAvatarUrl!==avatarUrl){
        if(avatarUrl){paintAvatar(av,avatarUrl,r.name);item.dataset.liniAvatarUrl=avatarUrl;}
        else if(item.dataset.liniAvatarUrl===undefined&&!av.textContent){paintAvatar(av,'',r.name);item.dataset.liniAvatarUrl='';}
      }
      var rewardSignature='';try{rewardSignature=JSON.stringify(r.mirrorFeaturedReward||null);}catch(e){}
      if(item.dataset.liniRewardSignature!==rewardSignature){
        if(window.liniApplyCompactRewardStyle)window.liniApplyCompactRewardStyle(av,r.mirrorFeaturedReward,name);
        item.dataset.liniRewardSignature=rewardSignature;
      }
      keep[r.id]=true;
      var current=list.children[index]||null;if(current!==item)list.insertBefore(item,current);
    });
    Object.keys(existing).forEach(function(id){if(!keep[id])existing[id].remove();});
  }
  function watchContacts(){
    if(contactsUnsub)contactsUnsub();
    contactsUnsub=db.collection('users').doc(uid).collection('contacts').onSnapshot({includeMetadataChanges:true},function(snap){
      if(!snap.metadata||!snap.metadata.fromCache)markBackendStartupReady('contacts');
      var next=Object.create(null);snap.forEach(function(d){next[d.id]=true;});contactIds=next;liniSaveLocalData();
      Object.keys(contactProfileUnsubs).forEach(function(id){if(!contactIds[id]){contactProfileUnsubs[id]();delete contactProfileUnsubs[id];delete contactProfileCache[id];if(!profileUnsubs[id]){if(presenceUnsubs[id]){presenceUnsubs[id]();delete presenceUnsubs[id];}delete presenceCache[id];delete profileServerConfirmed[id];delete profileDataSignatures[id];}}});
      Object.keys(contactIds).forEach(function(id){
        var knownContactProfile=profileCache[id]||contactProfileCache[id]||{};if(!knownContactProfile.avatarUrl&&!knownContactProfile.avatarKey){try{var cachedContactAvatar=localStorage.getItem('lini-peer-avatar-v1:'+id);if(cachedContactAvatar){contactProfileCache[id]=Object.assign({},knownContactProfile,{avatarUrl:cachedContactAvatar});if(!profileCache[id]||!profileCache[id].avatarUrl)profileCache[id]=contactProfileCache[id];}}catch(e){}}
        // Share one live profile subscription between the chat list and contacts.
        if(profileUnsubs[id]){
          contactProfileCache[id]=profileCache[id]||{};
          return;
        }
        if(!contactProfileUnsubs[id])contactProfileUnsubs[id]=db.collection('publicProfiles').doc(id).onSnapshot({includeMetadataChanges:true},function(usnap){
          if(usnap.metadata&&!usnap.metadata.fromCache)profileServerConfirmed[id]=true;
          var priorProfile=contactProfileCache[id]||profileCache[id]||{};var data=Object.assign({},priorProfile,usnap.exists?usnap.data()||{}:{},presenceCache[id]||{});var stableAvatar=liniAvatarValue(priorProfile);if(!stableAvatar){try{stableAvatar=localStorage.getItem('lini-peer-avatar-v1:'+id)||'';}catch(e){}}if(!liniAvatarValue(data)&&stableAvatar){data.photoUrl=stableAvatar;data.avatarUrl=stableAvatar;}if(usnap.exists&&!usnap.metadata.fromCache)liniWatchPeerPresence(id);
          /* Keep locally restored contact details until the authoritative server snapshot arrives. */
          if(usnap.metadata&&usnap.metadata.fromCache){var cachedProfile=contactProfileCache[id]||profileCache[id]||{};data=Object.assign({},cachedProfile,data);}
          var signature;try{signature=JSON.stringify(data);}catch(e){signature='[profile-update]';}var changed=profileDataSignatures[id]!==signature;profileDataSignatures[id]=signature;
          contactProfileCache[id]=data;profileCache[id]=data;
          if(activeOther===id){var activePeerName=data.displayName||data.username||'Пользователь';safeText(el('chatTitle'),activePeerName);paintAvatar(el('chatAvatar'),data.avatarUrl||data.avatarKey||'',activePeerName);renderChatPresence();}
          if(!changed)return;
          liniSaveLocalData();
          try{var contactAvatar=data.avatarUrl||data.avatarKey||'';if(contactAvatar)localStorage.setItem('lini-peer-avatar-v1:'+id,contactAvatar);}catch(e){}
          schedulePeerProfileRender();if(activeOther===id)renderChatPresence();
        },function(err){profileServerConfirmed[id]=false;console.warn('Contact profile:',err);requestBackendReconnect('contact-profile',false);});
      });
      renderPeople();
    },function(err){console.error('Contacts:',err);if(!Object.keys(contactIds).length)el('contactsList').innerHTML='<div class="empty">Не удалось обновить контакты. Повторяем подключение…</div>';requestBackendReconnect('contacts',false);});
  }
  function liniBindChatLongPress(item,chat){
    var timer=null,startX=0,startY=0,opened=false;
    function currentChat(){return item._liniChatData||chat;}
    function clear(){if(timer){clearTimeout(timer);timer=null;}}
    function show(){if(!timer)return;clear();opened=true;item.dataset.longPressed='1';liniShowChatActions(currentChat());}
    /* iOS Safari long press: capture touch before row click/navigation handlers. */
    item.addEventListener('touchstart',function(e){
      if(!e.touches||e.touches.length!==1)return;
      var t=e.touches[0];startX=t.clientX;startY=t.clientY;opened=false;clear();
      timer=setTimeout(show,750);
    },{passive:true,capture:true});
    item.addEventListener('touchmove',function(e){
      if(!timer||!e.touches||!e.touches.length)return;
      var t=e.touches[0];
      if(Math.abs(t.clientX-startX)>28||Math.abs(t.clientY-startY)>28)clear();
    },{passive:true,capture:true});
    ['touchend','touchcancel'].forEach(function(type){item.addEventListener(type,clear,{passive:true,capture:true});});
    item.addEventListener('click',function(e){if(opened||item.dataset.longPressed==='1'){e.preventDefault();e.stopImmediatePropagation();item.dataset.longPressed='0';opened=false;}},true);
    item.addEventListener('contextmenu',function(e){e.preventDefault();e.stopPropagation();clear();opened=true;item.dataset.longPressed='1';liniShowChatActions(currentChat());});
    /* Mouse support. */
    item.addEventListener('mousedown',function(e){if(e.button!==0)return;startX=e.clientX;startY=e.clientY;opened=false;clear();timer=setTimeout(show,750);});
    item.addEventListener('mousemove',function(e){if(Math.abs(e.clientX-startX)>28||Math.abs(e.clientY-startY)>28)clear();});
    ['mouseup','mouseleave'].forEach(function(type){item.addEventListener(type,clear);});
  }
  function liniShowChatActions(chat){
    var old=document.getElementById('liniChatActions');if(old)old.remove();
    var overlay=document.createElement('div');overlay.id='liniChatActions';overlay.className='message-actions-backdrop';
    overlay.innerHTML='<div class="message-actions" role="dialog" aria-modal="true" aria-label="Действия с чатом"><div class="message-actions-handle"></div><div class="message-actions-heading">ДЕЙСТВИЯ С ЧАТОМ</div><div class="lini-chat-action-name"></div><button class="message-action danger" data-action="delete-chat"><span class="message-action-icon">×</span><span>Удалить чат у меня</span></button><button class="message-action" data-action="cancel-chat"><span class="message-action-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 7 4 12l5 5M4 12h10a5 5 0 0 1 5 5"/></svg></span><span>Отмена</span></button><div class="lini-dialog-note">Чат и сообщения останутся у собеседника.</div></div>';
    safeText(overlay.querySelector('.lini-chat-action-name'),chat.name||'Диалог');
    overlay.addEventListener('click',async function(e){
      if(e.target===overlay||e.target.closest('[data-action="cancel-chat"]')){overlay.remove();return;}
      var btn=e.target.closest('[data-action="delete-chat"]');if(!btn)return;
      btn.disabled=true;safeText(btn.querySelector('span:last-child'),'Удаляем…');
      try{
        var clearedAt=firebase.firestore.Timestamp.now(),serverClearTime=firebase.firestore.FieldValue.serverTimestamp();await db.collection('users').doc(uid).collection('hiddenChats').doc(chat.id).set({chatId:chat.id,other:chat.other,deletedAt:serverClearTime,updatedAt:serverClearTime});hiddenChatIds[chat.id]={chatId:chat.id,other:chat.other,deletedAt:clearedAt,updatedAt:clearedAt};liniSaveLocalData();
        overlay.remove();
        if(activeChatId===chat.id)window.closeChat();
      }catch(err){btn.disabled=false;safeText(btn.querySelector('span:last-child'),'Не удалось удалить: '+err.message);}
    });
    document.body.appendChild(overlay);
  }
  function renderChats(rows){
    /* Every real conversation must remain visible, including a newly created
       direct chat whose preview metadata has not reached Firestore yet. */
    rows=Array.isArray(rows)?rows:[];
    var list=el('chatList');
    var count=el('home').querySelector('.section-count');
    if(count)count.textContent=String(rows.length).padStart(2,'0')+' ДИАЛОГОВ';
    if(!rows.length){
      if(list.children.length!==1||!list.firstElementChild.classList.contains('empty')){
        list.innerHTML='<div class="empty">Пока нет диалогов. Нажми «+» и найди человека по никнейму.</div>';
      }
      return;
    }
    if(list.firstElementChild&&!list.firstElementChild.dataset.chatId)list.firstElementChild.remove();
    var existing=Object.create(null);
    Array.prototype.forEach.call(list.children,function(node){
      if(node.dataset.chatId)existing[node.dataset.chatId]=node;
    });
    var desired=[];
    rows.forEach(function(r){
      var key=r.isSaved?SAVED_CHAT_ID:r.id;
      var item=existing[key];
      var av,main,name,preview,meta,time,badge;
      if(!item){
        item=document.createElement('div');
        av=document.createElement('div');av.className='avatar a1';
        main=document.createElement('div');main.className='chat-main';
        name=document.createElement('div');name.className='chat-name';
        preview=document.createElement('div');preview.className='chat-preview';
        main.append(name,preview);
        meta=document.createElement('div');meta.className='chat-meta';
        var metaLine=document.createElement('div');metaLine.className='chat-list-message-meta';
        var receipt=document.createElement('span');receipt.className='message-status chat-list-receipt';receipt.setAttribute('aria-label','Статус сообщения');
        time=document.createElement('span');metaLine.append(receipt,time);meta.appendChild(metaLine);
        item.append(av,main,meta);
        item._liniNodes={avatar:av,name:name,preview:preview,time:time,meta:meta,metaLine:metaLine,receipt:receipt,badge:null};
        liniBindChatLongPress(item,r);
        item.addEventListener('click',function(){
          if(item.dataset.longPressed==='1'){item.dataset.longPressed='0';return;}
          var current=item._liniChatData||r;
          openRealChat(current.isSaved?SAVED_CHAT_ID:current.id,current.other,current.name);
        });
      }
      item._liniChatData=r;
      var nodes=item._liniNodes;
      av=nodes.avatar;name=nodes.name;preview=nodes.preview;time=nodes.time;meta=nodes.meta;
      if(!nodes.metaLine){var metaLine=document.createElement('div'),receipt=document.createElement('span');metaLine.className='chat-list-message-meta';receipt.className='message-status chat-list-receipt';receipt.setAttribute('aria-label','Статус сообщения');metaLine.append(receipt,time);meta.insertBefore(metaLine,meta.firstChild);nodes.metaLine=metaLine;nodes.receipt=receipt;}
      var receiptNode=nodes.receipt;
      item.className='chat'+(r.isSaved?' saved-chat-row':'');
      item.dataset.name=(r.name||'').toLowerCase();
      item.dataset.type=r.isGroup?'group':'personal';
      item.dataset.chatId=key;
      if(!r.isSaved&&r.other)item.dataset.presenceUid=r.other;
      else delete item.dataset.presenceUid;
      av.className='avatar a1'+(r.isSaved?' saved-chat-avatar':'');
      var resolvedChatAvatar=r.isGroup?(r.avatarUrl||''):liniResolveChatPeerAvatar(r);
      var avatarSignature=r.isSaved?'saved':(resolvedChatAvatar?'url:'+String(resolvedChatAvatar):'name:'+String(r.name||''));
      if(av.dataset.liniAvatarSignature!==avatarSignature||(!r.isSaved&&!r.isGroup&&av.dataset.liniAvatarFailedUrl&&av.dataset.liniAvatarFailedUrl!==resolvedChatAvatar)){
        if(r.isSaved){av.style.backgroundImage='';av.style.backgroundSize='';safeText(av,'★');}
        else if(r.isGroup)paintAvatar(av,resolvedChatAvatar,r.name);
        else{av.dataset.liniAvatarRequestedUrl='';av.style.backgroundImage='';safeText(av,initials(r.name));}
        av.dataset.liniAvatarSignature=avatarSignature;
      }
      if(window.liniApplyCompactRewardStyle)window.liniApplyCompactRewardStyle(av,r.mirrorFeaturedReward,name);
      safeText(name,r.name||'Пользователь');
      var isTyping=!r.isSaved&&!!r.other&&isChatTyping(r.data,r.other);
      var lastText=r.isSaved?'Твои сохранённые сообщения':((r.data&&r.data.lastMessage)||'Начните разговор');
      var senderPrefix=!r.isSaved&&r.data&&r.data.lastMessage?(r.data.lastSenderId===uid?'Вы':(r.isGroup?(r.data.lastSenderName||'Участник'):(r.name||'Пользователь'))):'';
      preview.classList.toggle('is-typing-preview',isTyping);
      safeText(preview,isTyping?'':(senderPrefix?senderPrefix+': '+lastText:lastText));
      safeText(time,r.isSaved?'ЛИЧНОЕ':timeOf(r.data&&r.data.updatedAt));
      var chatData=r.data||{},isOwnLastMessage=!r.isSaved&&!r.isGroup&&!!r.other&&chatData.lastSenderId===uid;
      if(isOwnLastMessage){
        var sentAt=receiptMillis(chatData.lastMessageAt)||receiptMillis(chatData.updatedAt);
        var receiptData={deliveredMs:receiptMillis(chatData.lastDeliveredAt&&chatData.lastDeliveredAt[r.other]),readMs:receiptMillis(chatData.lastReadAt&&chatData.lastReadAt[r.other])};
        applyReceiptStatus(receiptNode,sentAt,receiptData);receiptNode.style.display='inline-flex';
      }else{receiptNode.style.display='none';receiptNode.innerHTML='';receiptNode.classList.remove('is-read');}
      var unreadCount=r.isSaved?0:Number(((r.data||{}).unreadCounts||{})[uid]||0);
      item.dataset.unread=unreadCount>0?'1':'0';
      badge=nodes.badge;
      if(unreadCount>0){
        if(!badge){badge=document.createElement('span');badge.className='chat-unread-badge';nodes.badge=badge;meta.appendChild(badge);}
        safeText(badge,unreadCount>99?'99+':String(unreadCount));
      }else if(badge){badge.remove();nodes.badge=null;}
      desired.push(item);
      delete existing[key];
    });
    for(var i=0;i<desired.length;i++){
      var at=list.children[i]||null;
      if(at!==desired[i])list.insertBefore(desired[i],at);
    }
    Object.keys(existing).forEach(function(key){if(existing[key].parentNode===list)list.removeChild(existing[key]);});
    /* Start avatar loading only after rows are attached to the live DOM.
       The avatar loader intentionally ignores detached nodes; starting it in
       the row-construction loop caused every first image load to be discarded. */
    desired.forEach(function(item){
      var row=item._liniChatData,nodes=item._liniNodes;
      if(row&&nodes&&!row.isSaved&&!row.isGroup)liniPaintChatRowAvatar(nodes.avatar,row,row.name);
    });
    renderChatListPresence();
    filterChats(el('search').value||'');
    ensureChatListMoreButton();
  }
  window.filterNewContacts=async function(q){var list=el('newContactList');list.innerHTML='';var term=(q||'').trim().replace(/^@/,'').toLowerCase();if(!term){var note=document.createElement('div');note.className='modal-note';note.textContent='Введи никнейм пользователя, например vlad.';list.appendChild(note);return;}if(!/^[a-zа-яё0-9_]{3,20}$/i.test(term)){var hint=document.createElement('div');hint.className='modal-note';hint.textContent='Никнейм должен содержать 3–20 символов.';list.appendChild(hint);return;}try{var snap=await db.collection('publicProfiles').where('usernameLower','==',term).limit(10).get();var found=snap.docs.filter(function(d){return d.id!==uid;});if(!found.length){list.innerHTML='<div class="modal-note">Пользователь с таким никнеймом не найден.</div>';return;}found.forEach(function(d){var u=d.data(),name=u.displayName||u.username||'Пользователь';var b=document.createElement('button');b.className='modal-contact';var av=document.createElement('span');av.className='avatar a1';paintAvatar(av,u.avatarUrl||u.avatarKey,name);var label=document.createElement('span');safeText(label,name+' · @'+(u.username||term));var arrow=document.createElement('b');safeText(arrow,'↗');b.append(av,label,arrow);b.addEventListener('click',function(){closeNewChat();window.liniOpenPersonProfile({id:d.id,name:name,username:u.username||term,avatarUrl:u.avatarUrl||u.avatarKey||'',role:u.role||'',isContact:!!contactIds[d.id]});});list.appendChild(b);});}catch(e){list.innerHTML='<div class="modal-note">Ошибка поиска: '+e.message+'</div>';}};
  async function liniPrivacyAllowsIncoming(targetUid,settingKey){
    if(!targetUid||targetUid===uid)return true;
    var targetSnap=await db.collection('publicProfiles').doc(targetUid).get();
    if(!targetSnap.exists)return false;
    var privacy=(targetSnap.data()||{}).privacy||{},rule=privacy[settingKey]||'everyone';
    if(rule==='everyone')return true;
    if(rule==='nobody')return false;
    var targetHasMe=await db.collection('users').doc(targetUid).collection('contacts').doc(uid).get().then(function(doc){return doc.exists;}).catch(function(){return false;});
    if(!targetHasMe)return false;
    if(rule==='contacts')return true;
    if(rule==='mutual')return !!contactIds[targetUid];
    return false;
  }
  var directChatOpenPromises=Object.create(null);
  async function createOrOpenChat(other,name){
    if(!other||other===uid||!uid||!db){liniShowGroupNotice('Не удалось открыть диалог','Аккаунт ещё подключается. Подожди немного и повтори.',true);return;}
    if(directChatOpenPromises[other])return directChatOpenPromises[other];
    directChatOpenPromises[other]=(async function(){
      try{
        /* Never trust a cached peer label alone: verify the exact two
           participant IDs against the server before reusing a direct chat. */
        var cached=chatRows.find(function(c){
          var p=c.data&&c.data.participants||[];
          return !c.isGroup&&!c.isSaved&&p.length===2&&p.indexOf(uid)!==-1&&p.indexOf(other)!==-1;
        });
        if(cached){
          var cachedSnap=await db.collection('chats').doc(cached.id).get();
          var cachedData=cachedSnap.exists?cachedSnap.data()||{}:{};
          var cachedMembers=cachedData.participants||[];
          if(cachedSnap.exists&&cachedData.isGroup!==true&&cachedData.isSaved!==true&&cachedMembers.length===2&&cachedMembers.indexOf(uid)!==-1&&cachedMembers.indexOf(other)!==-1){
            closeNewChat();openRealChat(cached.id,other,name);return;
          }
        }
        var targetSnap=await db.collection('publicProfiles').doc(other).get();
        if(!targetSnap.exists)throw new Error('Пользователь больше не найден.');
        var target=targetSnap.data()||{},privacy=target.privacy||{},mode=privacy.sendMessages||'everyone';
        var blockedByMe=await db.collection('users').doc(uid).collection('blockedUsers').doc(other).get().then(function(x){return x.exists;});
        var blockedMe=await db.collection('users').doc(other).collection('blockedUsers').doc(uid).get().then(function(x){return x.exists;}).catch(function(){return false;});
        if(blockedByMe||blockedMe){liniShowGroupNotice('Нельзя начать переписку',blockedByMe?'Сначала разблокируй этого пользователя.':'Этот пользователь ограничил взаимодействие с тобой.',false);return;}
        var targetHasMe=await db.collection('users').doc(other).collection('contacts').doc(uid).get().then(function(x){return x.exists;});
        var mutual=!!contactIds[other]&&targetHasMe;
        if(mode==='contacts'&&!targetHasMe){liniShowGroupNotice('Нельзя начать переписку','Этому человеку могут писать только пользователи из его контактов.',false);return;}
        if(mode==='mutual'&&!mutual){liniShowGroupNotice('Нельзя начать переписку','Для начала переписки вы должны добавить друг друга в контакты.',false);return;}
        var existing=await db.collection('chats').where('participants','array-contains',uid).get();
        var matches=existing.docs.filter(function(d){
          var data=d.data()||{},p=data.participants||[];
          return data.isGroup!==true&&data.isSaved!==true&&p.length===2&&p.indexOf(uid)!==-1&&p.indexOf(other)!==-1;
        });
        /* If old duplicate threads exist, reuse the most recently active exact
           match instead of whichever document Firestore happens to return first. */
        matches.sort(function(a,b){
          var ad=a.data()||{},bd=b.data()||{};
          var at=ad.updatedAt&&ad.updatedAt.toMillis?ad.updatedAt.toMillis():0;
          var bt=bd.updatedAt&&bd.updatedAt.toMillis?bd.updatedAt.toMillis():0;
          return bt-at;
        });
        var match=matches[0];
        var id;
        if(match)id=match.id;
        else{var now=firebase.firestore.FieldValue.serverTimestamp(),ref=db.collection('chats').doc();await ref.set({participants:[uid,other],isGroup:false,isSaved:false,createdAt:now,updatedAt:now,lastMessage:'',lastMessageAt:now});id=ref.id;}
        closeNewChat();openRealChat(id,other,name||target.displayName||target.username||'Пользователь');
      }catch(e){console.error('LINI direct chat open failed:',e);var message=e&&e.code==='permission-denied'?'Firebase отклонил создание диалога. Проверь ограничения приватности и блокировки у обоих пользователей.':(e.message||'Проверь подключение и повтори попытку.');liniShowGroupNotice('Не удалось открыть диалог',message,true);}
      finally{delete directChatOpenPromises[other];}
    })();
    return directChatOpenPromises[other];
  }
  window.liniBuildUnreadCountsPatch=function(participants,senderId){var patch={};(participants||[]).forEach(function(id){if(id&&id!==senderId)patch['unreadCounts.'+id]=firebase.firestore.FieldValue.increment(1);});return patch;};
  window.liniActiveChatIsGroup=function(){var row=chatRows.find(function(r){return r.id===activeChatId;});return !!((activeChatState&&activeChatState.isGroup)||(row&&row.isGroup));};
  window.liniOpenChatHeaderMenu=function(event){if(event){event.preventDefault();event.stopPropagation();}if(!activeChatId)return;window.liniShowChatOptions&&window.liniShowChatOptions();};

  window.liniCropAvatar=function(file){
    return new Promise(function(resolve,reject){
      if(!file||!file.type||file.type.indexOf('image/')!==0){reject(new Error('Выбери изображение.'));return;}
      var reader=new FileReader();
      reader.onerror=function(){reject(new Error('Не удалось прочитать изображение.'));};
      reader.onload=function(){
        var img=new Image();
        img.onerror=function(){reject(new Error('Не удалось открыть изображение.'));};
        img.onload=function(){
          var overlay=document.createElement('div');overlay.className='lini-crop-overlay';
          var panel=document.createElement('section');panel.className='lini-crop-panel';panel.setAttribute('role','dialog');panel.setAttribute('aria-modal','true');
          var head=document.createElement('div');head.className='lini-crop-head';
          var title=document.createElement('b');title.textContent='Обрезка фото';
          var close=document.createElement('button');close.type='button';close.className='lini-crop-close';close.textContent='×';head.append(title,close);
          var stage=document.createElement('div');stage.className='lini-crop-stage';
          var canvas=document.createElement('canvas');canvas.width=560;canvas.height=560;canvas.className='lini-crop-canvas';stage.appendChild(canvas);
          var help=document.createElement('div');help.className='lini-crop-help';help.textContent='Передвигай фото пальцем. Раздвигай два пальца, чтобы приблизить.';
          var zoomWrap=document.createElement('label');zoomWrap.className='lini-crop-zoom';var zoomText=document.createElement('span');zoomText.textContent='Масштаб';var zoom=document.createElement('input');zoom.type='range';zoom.min='1';zoom.max='4';zoom.step='.01';zoom.value='1';zoomWrap.append(zoomText,zoom);
          var actions=document.createElement('div');actions.className='lini-crop-actions';var cancel=document.createElement('button');cancel.type='button';cancel.className='lini-crop-cancel';cancel.textContent='Отмена';var apply=document.createElement('button');apply.type='button';apply.className='lini-crop-apply';apply.textContent='Сохранить';actions.append(cancel,apply);
          panel.append(head,stage,help,zoomWrap,actions);overlay.appendChild(panel);document.body.appendChild(overlay);
          var size=560,base=Math.max(size/img.naturalWidth,size/img.naturalHeight),scale=1,x=(size-img.naturalWidth*base)/2,y=(size-img.naturalHeight*base)/2,pointers={},pinchStart=0,pinchZoom=1,pinchMid=null,closed=false;
          function clamp(){var w=img.naturalWidth*base*scale,h=img.naturalHeight*base*scale;x=Math.min(0,Math.max(size-w,x));y=Math.min(0,Math.max(size-h,y));}
          function draw(){clamp();var ctx=canvas.getContext('2d');ctx.clearRect(0,0,size,size);ctx.drawImage(img,x,y,img.naturalWidth*base*scale,img.naturalHeight*base*scale);zoom.value=String(scale);}
          function cleanup(){if(closed)return;closed=true;overlay.remove();document.removeEventListener('keydown',onKey);}
          function onKey(e){if(e.key==='Escape')finish(false);}
          function finish(ok){if(closed)return;if(ok){var out=document.createElement('canvas');out.width=512;out.height=512;var c=out.getContext('2d');var ratio=512/size;c.drawImage(img,x*ratio,y*ratio,img.naturalWidth*base*scale*ratio,img.naturalHeight*base*scale*ratio);var result=out.toDataURL('image/jpeg',.88);cleanup();resolve(result);}else{cleanup();resolve(null);}}
          function points(){return Object.keys(pointers).map(function(k){return pointers[k];});}
          stage.addEventListener('pointerdown',function(e){e.preventDefault();stage.setPointerCapture&&stage.setPointerCapture(e.pointerId);pointers[e.pointerId]={x:e.clientX,y:e.clientY};if(Object.keys(pointers).length===2){var p=points(),rect=stage.getBoundingClientRect();pinchStart=Math.hypot(p[0].x-p[1].x,p[0].y-p[1].y);pinchZoom=scale;var mid={x:(p[0].x+p[1].x)/2,y:(p[0].y+p[1].y)/2},mx=(mid.x-rect.left)*size/rect.width,my=(mid.y-rect.top)*size/rect.height;pinchMid={x:mid.x,y:mid.y,imageX:(mx-x)/(base*scale),imageY:(my-y)/(base*scale)};} });
          stage.addEventListener('pointermove',function(e){if(!pointers[e.pointerId])return;e.preventDefault();var prev=pointers[e.pointerId],dx=e.clientX-prev.x,dy=e.clientY-prev.y;pointers[e.pointerId]={x:e.clientX,y:e.clientY};var p=points();if(p.length>=2&&pinchStart>0){var dist=Math.hypot(p[0].x-p[1].x,p[0].y-p[1].y);scale=Math.max(1,Math.min(4,pinchZoom*dist/Math.max(1,pinchStart)));var mid={x:(p[0].x+p[1].x)/2,y:(p[0].y+p[1].y)/2},rect=stage.getBoundingClientRect(),mx=(mid.x-rect.left)*size/rect.width,my=(mid.y-rect.top)*size/rect.height;x=mx-pinchMid.imageX*base*scale;y=my-pinchMid.imageY*base*scale;}else if(p.length===1){var rect=stage.getBoundingClientRect();x+=dx*size/rect.width;y+=dy*size/rect.height;}draw();});
          function pointerEnd(e){delete pointers[e.pointerId];if(Object.keys(pointers).length<2)pinchStart=0;}stage.addEventListener('pointerup',pointerEnd);stage.addEventListener('pointercancel',pointerEnd);
          zoom.addEventListener('input',function(){var next=Number(zoom.value)||1,ratio=next/scale;x=size/2-(size/2-x)*ratio;y=size/2-(size/2-y)*ratio;scale=next;draw();});
          close.addEventListener('click',function(){finish(false);});cancel.addEventListener('click',function(){finish(false);});overlay.addEventListener('click',function(e){if(e.target===overlay)finish(false);});apply.addEventListener('click',function(){finish(true);});
          document.addEventListener('keydown',onKey);draw();
        };img.src=reader.result;
      };reader.readAsDataURL(file);
    });
  };

  function compressGroupAvatar(file){return window.liniCropAvatar(file);}
  var groupSelectedIds=Object.create(null),groupAvatarDataUrl='';
  var groupOverlay=el('liniGroupCreateOverlay'),groupContactList=el('liniGroupContactList'),groupSearch=el('liniGroupContactSearch'),groupNameInput=el('liniGroupNameInput'),groupCount=el('liniGroupSelectedCount'),groupSubmit=el('liniGroupCreateSubmit'),groupAvatarFile=el('liniGroupAvatarFile'),groupAvatarPreview=el('liniGroupAvatarPreview');
  function refreshGroupSelection(){var count=Object.keys(groupSelectedIds).filter(function(id){return groupSelectedIds[id];}).length;if(groupCount)safeText(groupCount,count+' выбрано');if(groupSubmit)groupSubmit.disabled=count<1||!groupNameInput||!groupNameInput.value.trim();}
  function filterGroupContacts(value){var q=String(value||'').trim().toLowerCase();if(!groupContactList)return;groupContactList.querySelectorAll('[data-group-member]').forEach(function(node){node.style.display=!q||node.dataset.search.indexOf(q)>=0?'flex':'none';});}
  function renderGroupContactChoices(){if(!groupContactList)return;groupContactList.innerHTML='';var ids=Object.keys(contactIds);if(!ids.length){var empty=document.createElement('div');empty.className='modal-note';empty.textContent='Сначала добавь людей в контакты. Здесь появятся твои контакты.';groupContactList.appendChild(empty);refreshGroupSelection();return;}ids.sort(function(a,b){var pa=contactProfileCache[a]||{},pb=contactProfileCache[b]||{};return String(pa.displayName||pa.username||'').localeCompare(String(pb.displayName||pb.username||''),'ru');}).forEach(function(id){var person=contactProfileCache[id]||profileCache[id]||{},name=person.displayName||person.username||'Участник',button=document.createElement('button');button.type='button';button.className='lini-group-contact'+(groupSelectedIds[id]?' selected':'');button.dataset.groupMember=id;button.dataset.search=(name+' '+(person.username||'')).toLowerCase();button.setAttribute('aria-pressed',groupSelectedIds[id]?'true':'false');var avatar=document.createElement('span');avatar.className='avatar a1';paintAvatar(avatar,person.avatarUrl||person.avatarKey,name);var label=document.createElement('span');label.className='lini-group-contact-label';var strong=document.createElement('b');safeText(strong,name);var nick=document.createElement('small');safeText(nick,person.username?'@'+person.username:'Участник LINI');label.append(strong,nick);var check=document.createElement('span');check.className='lini-group-contact-check';safeText(check,groupSelectedIds[id]?'✓':'＋');button.append(avatar,label,check);groupContactList.appendChild(button);});refreshGroupSelection();if(groupSearch)filterGroupContacts(groupSearch.value);}
  function closeGroupCreator(){if(!groupOverlay)return;groupOverlay.classList.remove('active');groupOverlay.setAttribute('aria-hidden','true');var panel=groupOverlay.querySelector('.lini-group-panel');if(panel){panel.style.transform='';panel.style.transition='';}groupOverlay.style.opacity='';groupOverlay.style.transition='';}
  function enableGroupCreatorSwipe(){
    if(!groupOverlay)return;
    var panel=groupOverlay.querySelector('.lini-group-panel');
    var header=groupOverlay.querySelector('.modal-head');
    if(!panel||!header)return;
    var startY=0,lastY=0,dragging=false,touchId=null;
    function begin(y,target){
      if(!groupOverlay.classList.contains('active')||(target&&target.closest&&target.closest('button')))return false;
      startY=lastY=y;dragging=true;
      panel.style.transition='none';groupOverlay.style.transition='none';
      return true;
    }
    function update(y,prevent){
      if(!dragging)return;
      lastY=y;
      var dy=Math.max(0,lastY-startY);
      if(dy>3&&prevent)prevent();
      panel.style.transform='translate3d(0,'+dy+'px,0)';
      groupOverlay.style.opacity=String(Math.max(.25,1-dy/420));
    }
    function finish(){
      if(!dragging)return;
      dragging=false;touchId=null;
      var dy=Math.max(0,lastY-startY);
      panel.style.transition='transform .22s ease';
      groupOverlay.style.transition='opacity .18s ease';
      if(dy>75){
        panel.style.transform='translate3d(0,120%,0)';
        groupOverlay.style.opacity='0';
        setTimeout(closeGroupCreator,180);
      }else{
        panel.style.transform='';
        groupOverlay.style.opacity='';
        setTimeout(function(){panel.style.transition='';groupOverlay.style.transition='';},230);
      }
    }
    header.style.touchAction='none';
    header.addEventListener('touchstart',function(e){
      if(!e.changedTouches||!e.changedTouches.length)return;
      var t=e.changedTouches[0];
      if(begin(t.clientY,e.target)){touchId=t.identifier;e.preventDefault();}
    },{passive:false});
    header.addEventListener('touchmove',function(e){
      if(!dragging)return;
      for(var i=0;i<e.changedTouches.length;i++){
        var t=e.changedTouches[i];
        if(t.identifier===touchId){update(t.clientY,function(){e.preventDefault();});break;}
      }
    },{passive:false});
    header.addEventListener('touchend',function(e){
      if(!dragging)return;
      for(var i=0;i<e.changedTouches.length;i++)if(e.changedTouches[i].identifier===touchId){lastY=e.changedTouches[i].clientY;finish();break;}
    },{passive:false});
    header.addEventListener('touchcancel',finish,{passive:true});
    header.addEventListener('pointerdown',function(e){
      if(e.pointerType==='touch'||(e.pointerType==='mouse'&&e.button!==0))return;
      if(!begin(e.clientY,e.target))return;
      try{header.setPointerCapture(e.pointerId);}catch(err){}
    });
    header.addEventListener('pointermove',function(e){
      if(e.pointerType==='touch')return;
      update(e.clientY,function(){e.preventDefault();});
    });
    header.addEventListener('pointerup',function(e){if(e.pointerType!=='touch')finish();});
    header.addEventListener('pointercancel',function(e){if(e.pointerType!=='touch')finish();});
  }
  enableGroupCreatorSwipe();
  window.liniOpenGroupCreator=function(){if(!uid){alert('Аккаунт ещё загружается.');return;}groupSelectedIds=Object.create(null);groupAvatarDataUrl='';if(groupNameInput)groupNameInput.value='';if(groupSearch)groupSearch.value='';if(groupAvatarFile)groupAvatarFile.value='';if(groupAvatarPreview){groupAvatarPreview.style.backgroundImage='';safeText(groupAvatarPreview,'＋');}renderGroupContactChoices();if(groupOverlay){groupOverlay.classList.add('active');groupOverlay.setAttribute('aria-hidden','false');}};
  if(groupOverlay)groupOverlay.addEventListener('click',function(e){if(e.target===groupOverlay||e.target.closest('[data-group-close]'))closeGroupCreator();});
  if(groupContactList)groupContactList.addEventListener('click',function(e){var button=e.target.closest('[data-group-member]');if(!button)return;var id=button.dataset.groupMember;groupSelectedIds[id]=!groupSelectedIds[id];button.classList.toggle('selected',!!groupSelectedIds[id]);button.setAttribute('aria-pressed',groupSelectedIds[id]?'true':'false');safeText(button.querySelector('.lini-group-contact-check'),groupSelectedIds[id]?'✓':'＋');refreshGroupSelection();});
  if(groupSearch)groupSearch.addEventListener('input',function(){filterGroupContacts(groupSearch.value);});
  if(groupNameInput)groupNameInput.addEventListener('input',refreshGroupSelection);
  if(groupAvatarFile)groupAvatarFile.addEventListener('change',async function(){var file=groupAvatarFile.files&&groupAvatarFile.files[0];if(!file)return;try{groupAvatarDataUrl=await compressGroupAvatar(file);if(groupAvatarPreview){groupAvatarPreview.style.backgroundImage='url("'+groupAvatarDataUrl+'")';safeText(groupAvatarPreview,'');}}catch(e){alert(e.message);}});
  function liniShowGroupNotice(title,message,isError,actionLabel,actionHandler){
    var old=document.getElementById('liniGroupNotice');if(old)old.remove();
    var overlay=document.createElement('div');overlay.id='liniGroupNotice';overlay.className='lini-dialog-backdrop lini-group-notice-backdrop';
    var appRoot=document.querySelector('.app'),themeSource=appRoot?getComputedStyle(appRoot):getComputedStyle(document.documentElement);
    ['--paper','--ink','--muted','--line','--surface','--field','--lime'].forEach(function(v){var value=themeSource.getPropertyValue(v);if(value)overlay.style.setProperty(v,value);});
    var panel=document.createElement('section');panel.className='lini-dialog lini-group-notice';panel.setAttribute('role','alertdialog');panel.setAttribute('aria-modal','true');
    var grabber=document.createElement('div');grabber.className='lini-dialog-grabber';
    var kicker=document.createElement('div');kicker.className='lini-dialog-kicker';safeText(kicker,isError?'LINI / ОШИБКА':'LINI / ГОТОВО');
    var heading=document.createElement('h2');heading.className='lini-dialog-title';safeText(heading,title);
    var copy=document.createElement('p');copy.className='lini-dialog-note';copy.style.cssText='font-size:13px;line-height:1.55;margin:0 4px 18px;overflow-wrap:anywhere;white-space:pre-wrap;';
    safeText(copy,message);
    panel.append(grabber,kicker,heading,copy);
    if(actionLabel&&typeof actionHandler==='function'){
      var action=document.createElement('button');action.type='button';action.className='auth-primary';action.style.cssText='width:100%;margin-bottom:9px;';safeText(action,actionLabel);
      action.addEventListener('click',function(){overlay.remove();actionHandler();});
      panel.appendChild(action);
    }
    var button=document.createElement('button');button.type='button';button.className='lini-group-submit';button.style.width='100%';safeText(button,'Понятно');
    button.addEventListener('click',function(){overlay.remove();});
    panel.appendChild(button);overlay.appendChild(panel);
    overlay.addEventListener('click',function(e){if(e.target===overlay)overlay.remove();});
    document.body.appendChild(overlay);
  }
  async function liniSendGroupInvite(chatId,targetUid){
    if(!uid||!db)throw new Error('Аккаунт ещё загружается.');
    if(!targetUid||targetUid===uid)throw new Error('Нельзя пригласить этот аккаунт.');
    var chatRef=db.collection('chats').doc(chatId);
    var chatSnap=await chatRef.get();
    if(!chatSnap.exists)throw new Error('Группа не найдена.');
    var group=chatSnap.data()||{};
    if(group.isGroup!==true)throw new Error('Выбранный диалог не является группой.');
    if(group.createdBy!==uid)throw new Error('Приглашать участников может только создатель группы.');
    if((group.participants||[]).indexOf(targetUid)!==-1)throw new Error('Этот человек уже состоит в группе.');
    var allowed=await liniPrivacyAllowsIncoming(targetUid,'addToGroups');
    if(!allowed)throw new Error('Пользователь не разрешает приглашения в группы или не добавил тебя в контакты.');
    var profile=window.liniCurrentProfileData||{};
    var inviteData={
      from:uid,to:targetUid,
      fromName:profile.displayName||profile.username||'Пользователь',
      groupName:group.name||'Группа',
      status:'pending',
      inviteToken:Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,10),
      createdAt:firebase.firestore.FieldValue.serverTimestamp()
    };
    await db.collection('users').doc(targetUid).collection('groupInvites').doc(chatId).set(inviteData);
    return group;
  }
  if(groupSubmit)groupSubmit.addEventListener('click',async function(){
    var name=(groupNameInput.value||'').trim();
    var selected=Object.keys(groupSelectedIds).filter(function(id){return groupSelectedIds[id]&&contactIds[id]&&id!==uid;});
    var createdRef=null;
    if(!name){liniShowGroupNotice('Не указано название','Введи название группы.',true);return;}
    if(!selected.length){liniShowGroupNotice('Нет участников','Выбери хотя бы одного человека из контактов.',true);return;}
    groupSubmit.disabled=true;safeText(groupSubmit,'Создаём группу…');
    try{
      var now=firebase.firestore.FieldValue.serverTimestamp(),profile=window.liniCurrentProfileData||{};
      createdRef=await db.collection('chats').add({
        isGroup:true,name:name,avatarDataUrl:groupAvatarDataUrl||'',
        createdBy:uid,admins:[uid],participants:[uid],unreadCounts:{},
        lastMessage:'',lastSenderId:uid,lastSenderName:profile.displayName||profile.username||'Создатель',
        createdAt:now,updatedAt:now,lastMessageAt:now
      });
      safeText(groupSubmit,'Отправляем приглашения…');
      var results=await Promise.all(selected.map(async function(targetUid){
        var person=contactProfileCache[targetUid]||profileCache[targetUid]||{};
        var personName=person.displayName||person.username||targetUid;
        try{
          await liniSendGroupInvite(createdRef.id,targetUid);
          return {ok:true,name:personName};
        }catch(error){
          console.warn('Group invite creation failed:',targetUid,error);
          return {ok:false,name:personName,error:(error.code?error.code+': ':'')+(error.message||'Не удалось отправить приглашение.')};
        }
      }));
      var failed=results.filter(function(item){return !item.ok;});
      closeGroupCreator();openRealChat(createdRef.id,null,name);
      if(failed.length){
        var detail=failed.map(function(item){return '• '+item.name+': '+item.error;}).join('\n');
        liniShowGroupNotice('Группа создана не для всех','Группа уже создана. Не удалось отправить приглашения некоторым участникам:\n'+detail+'\n\nОткрой управление группой и попробуй пригласить их ещё раз.',true);
      }else{
        liniShowGroupNotice('Группа создана','Все приглашения отправлены. Участники смогут вступить самостоятельно.',false);
      }
    }catch(error){
      console.error('Group creation failed:',error);
      if(createdRef){
        closeGroupCreator();openRealChat(createdRef.id,null,name);
        liniShowGroupNotice('Группа создана, но возникла ошибка','Группа сохранена. Ошибка: '+(error.code?error.code+': ':'')+(error.message||'Не удалось завершить настройку группы.'),true);
      }else{
        liniShowGroupNotice('Не удалось создать группу',(error.code?error.code+': ':'')+(error.message||'Проверь подключение и повтори попытку.'),true);
      }
    }finally{
      safeText(groupSubmit,'Создать группу ↗');refreshGroupSelection();
    }
  });
  window.liniOpenGroupSettings=async function(){
    if(!window.liniActiveChatIsGroup()||!activeChatId)return;
    var chatId=activeChatId,data=activeChatState||{},members=data.participants||[],isAdmin=data.createdBy===uid;
    var overlay=document.createElement('div');overlay.className='lini-dialog-backdrop lini-group-settings-backdrop';overlay.id='liniGroupSettingsDialog';
    var appRoot=document.querySelector('.app'),themeSource=appRoot?getComputedStyle(appRoot):getComputedStyle(document.documentElement);
    ['--paper','--ink','--muted','--line','--surface','--field','--lime'].forEach(function(v){var value=themeSource.getPropertyValue(v);if(value)overlay.style.setProperty(v,value);});
    var panel=document.createElement('section');panel.className='lini-dialog lini-group-settings';panel.setAttribute('role','dialog');panel.setAttribute('aria-modal','true');var grabber=document.createElement('div');grabber.className='lini-dialog-grabber';panel.append(grabber);
    var head=document.createElement('div');head.className='lini-group-settings-head';
    var heading=document.createElement('div');heading.className='lini-group-settings-heading';
    var kicker=document.createElement('div');kicker.className='lini-dialog-kicker';safeText(kicker,'LINI / УПРАВЛЕНИЕ ГРУППОЙ');
    var title=document.createElement('h2');title.className='lini-group-settings-title';safeText(title,data.name||'Группа');heading.append(kicker,title);
    var close=document.createElement('button');close.type='button';close.className='lini-group-settings-close';close.setAttribute('aria-label','Закрыть');close.textContent='×';head.append(heading,close);panel.append(head);
    var hint=document.createElement('div');hint.className='lini-group-settings-hint';safeText(hint,'Настройки и участники');panel.append(hint);
    var info=document.createElement('section');info.className='lini-group-settings-card';
    var infoHead=document.createElement('div');infoHead.className='lini-group-settings-card-head';safeText(infoHead,'ИНФОРМАЦИЯ О ГРУППЕ');info.append(infoHead);
    var creatorLine=document.createElement('div');creatorLine.className='lini-group-settings-info-row';
    var creatorCopy=document.createElement('span');creatorCopy.className='lini-group-settings-info-copy';var creatorLabel=document.createElement('small');safeText(creatorLabel,'Создатель');var creatorValue=document.createElement('b');safeText(creatorValue,isAdmin?'Вы':'Администратор группы');creatorCopy.append(creatorLabel,creatorValue);creatorLine.append(creatorCopy);info.append(creatorLine);
    if(isAdmin){
      title.classList.add('lini-group-settings-title-editable');title.setAttribute('role','button');title.setAttribute('tabindex','0');title.setAttribute('aria-label','Изменить название группы');
      var editWrap=document.createElement('div');editWrap.className='lini-group-settings-edit';editWrap.hidden=true;
      var nameInput=document.createElement('input');nameInput.type='text';nameInput.maxLength=40;nameInput.value=data.name||'';nameInput.placeholder='Название группы';nameInput.setAttribute('aria-label','Название группы');
      var avatarLabel=document.createElement('label');avatarLabel.className='lini-group-avatar-picker lini-group-settings-avatar';
      var file=document.createElement('input');file.type='file';file.accept='image/*';file.hidden=true;var avatarDataUrl='';
      var preview=document.createElement('span');preview.className='lini-group-avatar-preview';if(data.avatarDataUrl)preview.style.backgroundImage='url("'+data.avatarDataUrl+'")';else safeText(preview,'＋');
      var avatarCopy=document.createElement('span');var avatarStrong=document.createElement('b');safeText(avatarStrong,'Изменить фото группы');var avatarSmall=document.createElement('small');safeText(avatarSmall,'Выбрать изображение');avatarCopy.append(avatarStrong,avatarSmall);avatarLabel.append(file,preview,avatarCopy);
      var save=document.createElement('button');save.className='lini-group-submit';save.type='button';safeText(save,'Сохранить изменения');
      function showEditor(){editWrap.hidden=false;requestAnimationFrame(function(){editWrap.scrollIntoView({behavior:'smooth',block:'nearest'});nameInput.focus({preventScroll:true});});}
      title.addEventListener('click',showEditor);title.addEventListener('keydown',function(e){if(e.key==='Enter'||e.key===' '){e.preventDefault();showEditor();}});
      save.addEventListener('click',async function(){var nextName=nameInput.value.trim();if(!nextName){alert('Название группы не может быть пустым.');return;}save.disabled=true;safeText(save,'Сохраняем…');try{var patch={name:nextName,updatedAt:firebase.firestore.FieldValue.serverTimestamp()};if(avatarDataUrl)patch.avatarDataUrl=avatarDataUrl;await db.collection('chats').doc(chatId).update(patch);if(activeChatState){activeChatState.name=nextName;if(avatarDataUrl)activeChatState.avatarDataUrl=avatarDataUrl;}safeText(title,nextName);editWrap.hidden=true;overlay.remove();}catch(e){alert('Не удалось сохранить группу: '+e.message);save.disabled=false;safeText(save,'Сохранить изменения');}});
      file.addEventListener('change',async function(){if(file.files&&file.files[0]){try{avatarDataUrl=await compressGroupAvatar(file.files[0]);if(avatarDataUrl){preview.style.backgroundImage='url("'+avatarDataUrl+'")';safeText(preview,'');}}catch(e){alert(e.message);file.value='';}}});
      editWrap.append(nameInput,avatarLabel,save);info.append(editWrap);
      var editHint=document.createElement('div');editHint.className='lini-group-settings-readonly';safeText(editHint,'Нажми на название сверху, чтобы изменить его.');info.append(editHint);
    }
    panel.append(info);
    var memberCard=document.createElement('section');memberCard.className='lini-group-settings-card';
    var memberHead=document.createElement('div');memberHead.className='lini-group-settings-card-head';var memberStrong=document.createElement('b');safeText(memberStrong,'УЧАСТНИКИ');var memberCount=document.createElement('span');safeText(memberCount,String(members.length));memberHead.append(memberStrong,memberCount);memberCard.append(memberHead);
    var list=document.createElement('div');list.className='lini-group-settings-members';safeText(list,'Загружаем участников…');memberCard.append(list);
    var addMembersButton=null,addMembersPanel=null;
    if(isAdmin){
      addMembersButton=document.createElement('button');addMembersButton.type='button';addMembersButton.className='lini-group-submit';addMembersButton.style.cssText='width:100%;margin-top:12px;background:var(--surface)!important;color:var(--ink)!important;border:1px solid var(--line)!important;';safeText(addMembersButton,'＋ Добавить участников');
      addMembersPanel=document.createElement('div');addMembersPanel.className='lini-group-settings-members';addMembersPanel.hidden=true;addMembersPanel.style.marginTop='10px';
      addMembersButton.addEventListener('click',function(){
        addMembersPanel.hidden=!addMembersPanel.hidden;
        if(!addMembersPanel.hidden)renderAvailableGroupContacts();
        safeText(addMembersButton,addMembersPanel.hidden?'＋ Добавить участников':'Скрыть список');
      });
      memberCard.append(addMembersButton,addMembersPanel);
    }
    panel.append(memberCard);
    var footer=document.createElement('div');footer.className='lini-group-settings-footer';footer.style.display='flex';footer.style.flexDirection='column';footer.style.gap='9px';
    var exitGroup=document.createElement('button');exitGroup.type='button';exitGroup.className='lini-group-submit lini-group-settings-danger';exitGroup.style.cssText='width:100%;background:var(--surface)!important;color:var(--ink)!important;border:1px solid var(--line)!important;';safeText(exitGroup,'Выйти из группы');
    var deleteGroup=null;
    if(isAdmin){deleteGroup=document.createElement('button');deleteGroup.type='button';deleteGroup.className='lini-group-submit lini-group-settings-danger';deleteGroup.style.cssText='width:100%;background:#b83d43!important;color:#fff!important;';safeText(deleteGroup,'Удалить группу у всех навсегда');footer.append(deleteGroup);}
    var closeBottom=document.createElement('button');closeBottom.type='button';closeBottom.className='lini-group-submit lini-group-settings-done';closeBottom.style.width='100%';safeText(closeBottom,'Готово');footer.append(exitGroup,closeBottom);panel.append(footer);
    overlay.appendChild(panel);document.body.appendChild(overlay);requestAnimationFrame(function(){overlay.classList.add('is-visible');});
    function dismiss(){overlay.classList.remove('is-visible');setTimeout(function(){overlay.remove();},180);}
    close.addEventListener('click',dismiss);closeBottom.addEventListener('click',dismiss);
    overlay.addEventListener('click',function(e){if(e.target===overlay)dismiss();});
    function confirmGroupAction(titleText,bodyText,actionText){
      return new Promise(function(resolve){
        var shade=document.createElement('div');shade.className='lini-dialog-backdrop';shade.style.zIndex='170';
        var box=document.createElement('section');box.className='lini-dialog';box.setAttribute('role','alertdialog');box.setAttribute('aria-modal','true');
        var grip=document.createElement('div');grip.className='lini-dialog-grabber';
        var label=document.createElement('div');label.className='lini-dialog-kicker';safeText(label,'LINI / ПОДТВЕРЖДЕНИЕ');
        var h=document.createElement('h2');h.className='lini-dialog-title';safeText(h,titleText);
        var msg=document.createElement('p');msg.className='lini-dialog-note';msg.style.cssText='font-size:13px;line-height:1.55;margin:0 4px 18px;';safeText(msg,bodyText);
        var row=document.createElement('div');row.style.cssText='display:flex;gap:9px;';
        var cancel=document.createElement('button');cancel.type='button';cancel.className='lini-group-submit';cancel.style.cssText='flex:1;background:var(--surface)!important;color:var(--ink)!important;';safeText(cancel,'Отмена');
        var yes=document.createElement('button');yes.type='button';yes.className='lini-group-submit';yes.style.cssText='flex:1;background:#b83d43!important;color:#fff!important;';safeText(yes,actionText);
        function finish(value){shade.remove();resolve(value);}
        cancel.addEventListener('click',function(){finish(false);});yes.addEventListener('click',function(){finish(true);});
        shade.addEventListener('click',function(e){if(e.target===shade)finish(false);});
        row.append(cancel,yes);box.append(grip,label,h,msg,row);shade.appendChild(box);document.body.appendChild(shade);
      });
    }
    async function eraseGroupPermanently(ref){
      await ref.update({deleting:true,updatedAt:firebase.firestore.FieldValue.serverTimestamp()});
      try{
        while(true){
          var page=await ref.collection('messages').limit(400).get();
          if(page.empty)break;
          var batch=db.batch();page.docs.forEach(function(doc){batch.delete(doc.ref);});
          await batch.commit();
          if(page.size<400)break;
        }
        await ref.delete();
      }catch(err){
        // If deletion is interrupted, unlock the group so it is not left frozen.
        try{
          var latest=await ref.get();
          if(latest.exists&&(latest.data()||{}).createdBy===uid){
            await ref.update({deleting:false,updatedAt:firebase.firestore.FieldValue.serverTimestamp()});
          }
        }catch(unlockError){}
        throw err;
      }
    }
    exitGroup.addEventListener('click',async function(){
      var confirmed=await confirmGroupAction('Выйти из группы?','Ты больше не будешь видеть группу и получать новые сообщения. История останется у остальных участников.','Выйти');
      if(!confirmed)return;
      exitGroup.disabled=true;safeText(exitGroup,'Выходим…');
      try{
        var ref=db.collection('chats').doc(chatId),fresh=await ref.get();
        if(!fresh.exists)throw new Error('Группа уже удалена.');
        var latest=fresh.data()||{},current=latest.participants||[];
        if(current.indexOf(uid)<0)throw new Error('Ты уже не состоишь в этой группе.');
        var remaining=current.filter(function(id){return id!==uid;});
        if(!remaining.length){
          if(!isAdmin)throw new Error('В группе не осталось участников.');
          await eraseGroupPermanently(ref);
        }else{
          var patch={participants:remaining,updatedAt:firebase.firestore.FieldValue.serverTimestamp()};
          if(latest.createdBy===uid){patch.createdBy=remaining[0];patch.admins=[remaining[0]];}
          await ref.update(patch);
        }
        dismiss();if(activeChatId===chatId)window.closeChat();
        liniShowGroupNotice('Ты вышел из группы',remaining.length?'Группа останется доступна другим участникам.':'Последний участник вышел, поэтому группа удалена.',false);
      }catch(err){exitGroup.disabled=false;safeText(exitGroup,'Выйти из группы');liniShowGroupNotice('Не удалось выйти из группы',err.message,true);}
    });
    if(deleteGroup)deleteGroup.addEventListener('click',async function(){
      var confirmed=await confirmGroupAction('Удалить группу навсегда?','Группа и все сообщения будут удалены из LINI для всех участников. Восстановить их будет нельзя.','Удалить навсегда');
      if(!confirmed)return;
      deleteGroup.disabled=true;safeText(deleteGroup,'Удаляем группу…');
      try{
        var ref=db.collection('chats').doc(chatId),fresh=await ref.get();
        if(!fresh.exists)throw new Error('Группа уже удалена.');
        if((fresh.data()||{}).createdBy!==uid)throw new Error('Только администратор может удалить группу.');
        await eraseGroupPermanently(ref);
        dismiss();if(activeChatId===chatId)window.closeChat();
        liniShowGroupNotice('Группа удалена','Группа и её сообщения удалены для всех участников.',false);
      }catch(err){deleteGroup.disabled=false;safeText(deleteGroup,'Удалить группу у всех навсегда');liniShowGroupNotice('Не удалось удалить группу',err.message,true);}
    });
    if(typeof liniEnablePersonSheetSwipe==='function')liniEnablePersonSheetSwipe(overlay);
    var profiles=await Promise.all(members.map(function(id){return db.collection('publicProfiles').doc(id).get().catch(function(){return null;});}));
    if(!overlay.isConnected)return;
    list.innerHTML='';
    members.forEach(function(id,index){var person=profiles[index]&&profiles[index].exists?profiles[index].data()||{}:(id===uid?(window.liniCurrentProfileData||{}):{}),personName=person.displayName||person.username||(id===uid?'Вы':'Участник'),row=document.createElement('div');row.className='lini-group-settings-member';var avatar=document.createElement('span');avatar.className='avatar a1';paintAvatar(avatar,person.avatarUrl||person.avatarKey,personName);var copy=document.createElement('span');var nm=document.createElement('b');safeText(nm,personName);var sub=document.createElement('small');safeText(sub,id===data.createdBy?'Создатель группы':(id===uid?'Ваш аккаунт':'Участник'));copy.append(nm,sub);row.append(avatar,copy);list.appendChild(row);});
    function renderAvailableGroupContacts(){
      if(!addMembersPanel)return;
      addMembersPanel.innerHTML='';
      var available=Object.keys(contactIds).filter(function(id){return !!contactIds[id]&&members.indexOf(id)===-1;});
      available.sort(function(a,b){var pa=contactProfileCache[a]||profileCache[a]||{},pb=contactProfileCache[b]||profileCache[b]||{};return String(pa.displayName||pa.username||'').localeCompare(String(pb.displayName||pb.username||''),'ru');});
      if(!available.length){var empty=document.createElement('div');empty.className='lini-group-settings-readonly';safeText(empty,'Нет контактов, которых ещё нет в этой группе.');addMembersPanel.appendChild(empty);return;}
      available.forEach(function(targetUid){
        var person=contactProfileCache[targetUid]||profileCache[targetUid]||{},personName=person.displayName||person.username||'Участник';
        var row=document.createElement('div');row.className='lini-group-settings-member';
        var avatar=document.createElement('span');avatar.className='avatar a1';paintAvatar(avatar,person.avatarUrl||person.avatarKey,personName);
        var copy=document.createElement('span');var nm=document.createElement('b');safeText(nm,personName);var sub=document.createElement('small');safeText(sub,person.username?'@'+person.username:'Контакт');copy.append(nm,sub);
        var inviteButton=document.createElement('button');inviteButton.type='button';inviteButton.className='lini-group-submit';inviteButton.style.cssText='margin-left:auto;padding:8px 11px;white-space:nowrap;';safeText(inviteButton,'Пригласить');
        async function sendGroupInviteFromSettings(){
          inviteButton.disabled=true;safeText(inviteButton,'Отправляем…');
          try{
            var latest=await liniSendGroupInvite(chatId,targetUid);
            members=latest.participants||members;
            safeText(inviteButton,'Приглашено');
            inviteButton.disabled=true;
          }catch(err){
            inviteButton.disabled=false;safeText(inviteButton,'Повторить');
            var details=(err.code?err.code+': ':'')+(err.message||'Проверь настройки приватности и попробуй снова.');
            liniShowGroupNotice('Не удалось пригласить участника',details,true,'Повторить',sendGroupInviteFromSettings);
          }
        }
        inviteButton.addEventListener('click',sendGroupInviteFromSettings);
        row.append(avatar,copy,inviteButton);addMembersPanel.appendChild(row);
      });
    }
  };
  function updateMessageReceipts(force){
    /* Pending and failed writes must never be repainted as successful receipts. */
    lastMessageReceiptSignature=String(activeChatId||'')+'|'+(activeReceiptCache.deliveredMs||0)+'|'+(activeReceiptCache.readMs||0);
    document.querySelectorAll('#messages .bubble.mine[data-created-at-ms]').forEach(function(b){
      if(b.dataset.chatId&&activeChatId&&b.dataset.chatId!==activeChatId)return;
      var small=b.querySelector(':scope > small')||b.querySelector(':scope > .lini-audio-card > small');
      if(!small)return;
      var status=small.querySelector('.message-status');
      if(activeChatId===SAVED_CHAT_ID||b.dataset.chatId===SAVED_CHAT_ID){
        if(status&&!status.classList.contains('is-pending')&&!status.classList.contains('is-error')){
          status.classList.add('is-empty');
          status.innerHTML='';
          status.style.visibility='hidden';
          status.removeAttribute('title');
          status.removeAttribute('aria-label');
        }
        return;
      }
      if(status&&(status.classList.contains('is-pending')||status.classList.contains('is-error')))return;
      if(!status){status=document.createElement('span');status.className='message-status';small.appendChild(status);}
      applyReceiptStatus(status,Number(b.dataset.createdAtMs||0),activeReceiptCache);
    });
  }
  function pinnedMessageCacheKey(chatId){return 'lini-pinned-message-v1:'+uid+':'+chatId;}
  function readPinnedMessageCache(chatId){
    try{var raw=localStorage.getItem(pinnedMessageCacheKey(chatId));return raw?JSON.parse(raw):null;}catch(e){return null;}
  }
  function writePinnedMessageCache(chatId,pin){
    try{if(pin)localStorage.setItem(pinnedMessageCacheKey(chatId),JSON.stringify(pin));else localStorage.removeItem(pinnedMessageCacheKey(chatId));}catch(e){}
  }
  function renderPinnedMessage(data){
    var box=el('messages'),old=el('liniPinnedMessage'),screen=el('chatScreen');
    if(!box)return;
    var pin=data&&data.pinnedMessage,signature=pin?JSON.stringify([pin.messageId||'',pin.text||'',pin.type||'',pin.senderName||'']):'';
    if(signature===lastPinnedMessageSignature&&((pin&&old)||(!pin&&!old)))return;
    lastPinnedMessageSignature=signature;
    if(!data||!data.pinnedMessage){if(old)old.remove();if(screen)screen.classList.remove('has-pinned-message');return;}
    if(screen)screen.classList.add('has-pinned-message');
    pin=data.pinnedMessage;
    if(!old){old=document.createElement('button');old.id='liniPinnedMessage';old.type='button';box.parentNode.insertBefore(old,box);}
    old.innerHTML='';
    var icon=document.createElement('span');icon.className='pin-mark';icon.textContent='';
    var copy=document.createElement('span');copy.className='pin-copy';
    var label=document.createElement('small');label.textContent='ЗАКРЕПЛЕНО';
    var body=document.createElement('span');body.textContent=(pin.senderName||'Сообщение')+': '+(pin.type==='image'?'Фотография':(pin.text||'Сообщение'));
    copy.append(label,body);old.append(icon,copy);
    old.onclick=function(){var target=el('messages').querySelector('.bubble[data-message-id="'+pin.messageId+'"]');if(target){target.scrollIntoView({behavior:'smooth',block:'center'});target.classList.add('reply-target-flash');setTimeout(function(){target.classList.remove('reply-target-flash');},900);}};
  }
  window.liniPinMessage=async function(messageId){
    if(!activeChatId||!uid||!messageId)throw new Error('Нет активного сообщения.');
    if(activeChatId===SAVED_CHAT_ID)throw new Error('В Избранном закрепление не требуется.');var chatRef=db.collection('chats').doc(activeChatId),msg=await chatRef.collection('messages').doc(messageId).get();
    if(!msg.exists)throw new Error('Сообщение уже недоступно.');
    var m=msg.data()||{},pin=activeChatState&&activeChatState.pinnedMessage;
    if(pin&&pin.messageId===messageId){await chatRef.update({pinnedMessage:firebase.firestore.FieldValue.delete()});}
    else{await chatRef.update({pinnedMessage:{messageId:messageId,text:m.text||'',type:m.type||'text',senderId:m.senderId||'',senderName:m.senderId===uid?'Вы':(el('chatTitle').textContent||'Собеседник'),pinnedAt:firebase.firestore.FieldValue.serverTimestamp()}});}
  };

  function chatMessageCacheKey(chatId){return 'lini-message-cache-v1:'+uid+':'+chatId;}
  var chatMessageCachePending=Object.create(null),chatMessageCacheWriteTimer=null,chatMessageCacheIdleHandle=null,chatMessageCacheMemory=Object.create(null);
  function rememberChatMessageCache(key,rows){
    chatMessageCacheMemory[key]=rows.slice();
    var keys=Object.keys(chatMessageCacheMemory);
    while(keys.length>6){delete chatMessageCacheMemory[keys.shift()];}
  }
  window.addEventListener('storage',function(event){
    if(event.key&&event.key.indexOf('lini-message-cache-v1:')===0)delete chatMessageCacheMemory[event.key];
  });
  function flushChatMessageCacheWrites(){
    if(chatMessageCacheWriteTimer){clearTimeout(chatMessageCacheWriteTimer);chatMessageCacheWriteTimer=null;}
    if(chatMessageCacheIdleHandle!==null&&typeof window.cancelIdleCallback==='function'){window.cancelIdleCallback(chatMessageCacheIdleHandle);chatMessageCacheIdleHandle=null;}
    var keys=Object.keys(chatMessageCachePending);
    keys.forEach(function(key){
      var pending=chatMessageCachePending[key];if(!pending)return;
      try{
        var rows=pending.rows.slice(),encoded=JSON.stringify(rows);
        while(encoded.length>1200000&&rows.length>1){rows.shift();encoded=JSON.stringify(rows);}
        localStorage.setItem(key,encoded);
        rememberChatMessageCache(key,rows);
        delete chatMessageCachePending[key];
      }catch(error){console.warn('Message cache could not be saved:',error);}
    });
    if(Object.keys(chatMessageCachePending).length&&!chatMessageCacheWriteTimer)chatMessageCacheWriteTimer=setTimeout(flushChatMessageCacheWrites,1500);
  }
  function scheduleChatMessageCacheWrite(key,rows){
    chatMessageCachePending[key]={rows:rows,encoded:null};
    if(chatMessageCacheWriteTimer)clearTimeout(chatMessageCacheWriteTimer);
    if(chatMessageCacheIdleHandle!==null&&typeof window.cancelIdleCallback==='function')window.cancelIdleCallback(chatMessageCacheIdleHandle);
    chatMessageCacheIdleHandle=null;
    if(typeof window.requestIdleCallback==='function'){
      chatMessageCacheIdleHandle=window.requestIdleCallback(function(){chatMessageCacheIdleHandle=null;flushChatMessageCacheWrites();},{timeout:1200});
    }else{
      chatMessageCacheWriteTimer=setTimeout(flushChatMessageCacheWrites,450);
    }
  }
  window.addEventListener('pagehide',flushChatMessageCacheWrites);
  function cachedMessageMillis(m){
    var value=m&&m.createdAt;
    if(value&&typeof value.toMillis==='function')return value.toMillis();
    if(value&&typeof value.seconds==='number')return value.seconds*1000+(value.nanoseconds||0)/1000000;
    if(value instanceof Date)return value.getTime();
    if(m&&typeof m.createdAtMillis==='number')return m.createdAtMillis;
    return Date.now();
  }
  function readChatMessageCache(chatId){
    var key=chatMessageCacheKey(chatId);
    if(Object.prototype.hasOwnProperty.call(chatMessageCachePending,key))return chatMessageCachePending[key].rows.slice();
    if(Object.prototype.hasOwnProperty.call(chatMessageCacheMemory,key))return chatMessageCacheMemory[key].slice();
    try{
      var raw=localStorage.getItem(key);if(!raw)return [];
      var rows=JSON.parse(raw);rows=Array.isArray(rows)?rows.filter(function(row){return row&&row.id;}):[];
      rememberChatMessageCache(key,rows);
      return rows.slice();
    }catch(e){return [];}
  }

  function chatMessageCacheRow(doc){
    var m=typeof doc.data==='function'?doc.data():(doc.data||doc),id=doc.id||m.id;
    if(!id)return null;
    var reply=null;
    if(m.replyTo&&typeof m.replyTo==='object')reply={messageId:m.replyTo.messageId||'',senderId:m.replyTo.senderId||'',senderName:m.replyTo.senderName||'Сообщение',type:m.replyTo.type||'text',text:m.replyTo.text||''};
    var reactions={};
    if(m.reactions&&typeof m.reactions==='object')Object.keys(m.reactions).forEach(function(key){if(typeof m.reactions[key]==='string')reactions[key]=m.reactions[key];});
    var images=Array.isArray(m.images)?m.images.filter(function(item){return item&&typeof item.url==='string'&&item.url.indexOf('data:')!==0;}).slice(0,12).map(function(item){return {url:item.url,width:Number(item.width)||0,height:Number(item.height)||0,fileName:typeof item.fileName==='string'?item.fileName:'photo'};}):[];
    var imageUrl=typeof m.imageUrl==='string'&&m.imageUrl.indexOf('data:')!==0?m.imageUrl:(images[0]&&images[0].url||'');
    return {id:id,senderId:m.senderId||'',text:typeof m.text==='string'?m.text:'',type:m.type||'text',imageUrl:imageUrl,images:images,audioUrl:typeof m.audioUrl==='string'?m.audioUrl:'',videoUrl:typeof m.videoUrl==='string'?m.videoUrl:'',duration:Number(m.duration)||0,mimeType:typeof m.mimeType==='string'?m.mimeType:'',replyTo:reply,forwardedFrom:m.forwardedFrom||null,reactions:reactions,createdAtMillis:cachedMessageMillis(m)};
  }
  function writeChatMessageCache(chatId,merged){
    var rows=Object.keys(merged).map(function(id){return merged[id];});
    rows.sort(function(a,b){var diff=(a.createdAtMillis||0)-(b.createdAtMillis||0);return diff||(a.id<b.id?-1:(a.id>b.id?1:0));});
    while(rows.length>2000)rows.shift();
    var cacheKey=chatMessageCacheKey(chatId);
    rememberChatMessageCache(cacheKey,rows);
    scheduleChatMessageCacheWrite(cacheKey,rows);
    return rows;
  }
  function saveChatMessageCache(chatId,docs,fromCache){
    var merged=Object.create(null);
    readChatMessageCache(chatId).forEach(function(row){merged[row.id]=row;});
    (docs||[]).forEach(function(doc){var row=chatMessageCacheRow(doc);if(row)merged[row.id]=row;});
    return writeChatMessageCache(chatId,merged);
  }
  function updateChatMessageCache(chatId,changes){
    var merged=Object.create(null);
    readChatMessageCache(chatId).forEach(function(row){merged[row.id]=row;});
    (changes||[]).forEach(function(change){
      if(change.type==='removed'){delete merged[change.doc.id];return;}
      var row=chatMessageCacheRow(change.doc);if(row)merged[row.id]=row;
    });
    return writeChatMessageCache(chatId,merged);
  }
  function makeCachedMessageSnapshot(rows){
    var docs=(rows||[]).map(function(row){
      var ms=Number(row.createdAtMillis)||Date.now();
      var data=Object.assign({},row,{createdAt:{toDate:function(){return new Date(ms);},toMillis:function(){return ms;}}});
      return {id:row.id,data:function(){return data;}};
    });
    return {docs:docs,metadata:{fromCache:true},_liniLocalCache:true,forEach:function(fn){docs.forEach(fn);},docChanges:function(){return docs.map(function(doc){return {type:'added',doc:doc};});}};
  }

  function messageRenderContentSignature(m){
    var created=m&&m.createdAt,ms=created&&typeof created.toMillis==='function'?created.toMillis():(created&&typeof created.seconds==='number'?created.seconds*1000+(created.nanoseconds||0)/1000000:(m&&typeof m.createdAtMillis==='number'?m.createdAtMillis:0));
    return JSON.stringify([m.senderId||'',m.text||'',m.type||'text',m.imageUrl||'',Array.isArray(m.images)?m.images:[],m.audioUrl||'',m.videoUrl||'',m.duration||0,m.replyTo||null,m.forwardedFrom||null]);
  }
  function messageRenderSignature(m){return messageRenderContentSignature(m)+'|'+JSON.stringify(m.reactions||{});}
  function syncMessageReactionRow(bubble,doc,m,animateNew){
    var values=m.reactions&&typeof m.reactions==='object'?m.reactions:{};
    var previous={};
    try{previous=JSON.parse(bubble.dataset.reactions||'{}')||{};}catch(e){}
    var counts={},allowed=['❤️','😎','👍','🔥'];
    Object.keys(values).forEach(function(userId){var emoji=values[userId];if(allowed.indexOf(emoji)!==-1)counts[emoji]=(counts[emoji]||0)+1;});
    var emojis=allowed.filter(function(emoji){return counts[emoji];});
    var row=bubble.querySelector(':scope > .message-reaction-list');
    bubble.dataset.reactions=JSON.stringify(values);
    if(!emojis.length){if(row)row.remove();return;}
    if(!row){row=document.createElement('div');row.className='message-reaction-list';bubble.appendChild(row);}
    row.className='message-reaction-list'+(m.senderId===uid?' mine':'');
    var keep=Object.create(null);
    Array.prototype.forEach.call(row.querySelectorAll('.message-reaction-chip[data-reaction-emoji]'),function(chip){keep[chip.dataset.reactionEmoji]=chip;});
    emojis.forEach(function(emoji){
      var chip=keep[emoji],isNew=!chip;
      if(!chip){
        chip=document.createElement('button');chip.type='button';chip.className='message-reaction-chip';
        chip.dataset.reactionEmoji=emoji;
        var emojiNode=document.createElement('span');emojiNode.className='lini-reaction-emoji';emojiNode.textContent=emoji;chip.appendChild(emojiNode);
        chip.addEventListener('click',function(e){
          e.preventDefault();e.stopPropagation();
          var liveValues={};try{liveValues=JSON.parse(bubble.dataset.reactions||'{}')||{};}catch(err){}
          var adding=liveValues[uid]!==emoji;
          var messageBox=el('messages'),savedTop=messageBox?messageBox.scrollTop:0;
          if(document.activeElement===chip)chip.blur();
          var restore=function(){if(messageBox&&activeChatId===bubble.dataset.chatId)messageBox.scrollTop=savedTop;};
          if(window.liniToggleReaction)Promise.resolve(window.liniToggleReaction(doc.id,emoji)).catch(function(err){console.warn('Reaction update:',err);}).finally(function(){
            requestAnimationFrame(restore);setTimeout(restore,80);setTimeout(restore,260);
          });
        });
        row.appendChild(chip);
      }
      chip.classList.toggle('selected',values[uid]===emoji);
      chip.setAttribute('aria-label','Реакция '+emoji+(counts[emoji]>1?', '+counts[emoji]+' участников':', 1 участник'));
      var countNode=chip.querySelector('.lini-reaction-count');
      if(counts[emoji]>1){
        if(!countNode){countNode=document.createElement('span');countNode.className='lini-reaction-count';chip.appendChild(countNode);}
        if(countNode.textContent!==String(counts[emoji]))countNode.textContent=String(counts[emoji]);
      }else if(countNode)countNode.remove();
      delete keep[emoji];
      /* Keep newly added reactions visually stable: no one-frame pop/opacity flash. */
    });
    Object.keys(keep).forEach(function(emoji){keep[emoji].remove();});
  }
  function buildChatMessageBubble(doc){
    if(activeChatId&&(isMessageHiddenForMe(activeChatId,doc.id)))return null;
    var m=doc.data()||{};if(activeChatId&&isMessageBeforeChatClear(activeChatId,m))return null;
    if(m.type==='audio'&&!m.audioUrl)return null;
    if((m.type==='video'||m.type==='video_file')&&!m.videoUrl)return null;
    var b=document.createElement('div');
    if(m.text==='__LINI_DELETED_FOR_EVERYONE__')return null;
    var deletedForEveryone=false;
    b.className='bubble'+(m.senderId===uid?' mine':'');
    b.dataset.messageId=doc.id;b.dataset.clientMessageId=m.clientMessageId||doc.id;b.dataset.chatId=activeChatId||'';b.dataset.senderId=m.senderId||'';b.dataset.messageType=deletedForEveryone?'deleted':(m.type||'text');b.dataset.messageText=deletedForEveryone?'Сообщение удалено':(m.text||'');
    b.dataset.createdAtMs=m.createdAt&&m.createdAt.toMillis?String(m.createdAt.toMillis()):(m.createdAt&&typeof m.createdAt.seconds==='number'?String(m.createdAt.seconds*1000):String(m.createdAtMillis||0));
    var activeGroupRow=chatRows.find(function(r){return r.id===activeChatId;}),isGroupMessage=!!((activeChatState&&activeChatState.isGroup)||(activeGroupRow&&activeGroupRow.isGroup));
    var messageList=el('messages');if(messageList)messageList.classList.toggle('lini-group-chat',isGroupMessage);
    if(isGroupMessage&&m.senderId!==uid){var senderProfile=profileCache[m.senderId]||contactProfileCache[m.senderId]||{},senderLabel=document.createElement('div');senderLabel.className='group-message-sender';safeText(senderLabel,senderProfile.displayName||senderProfile.username||'Участник');b.appendChild(senderLabel);}
    b.dataset.renderSignature=messageRenderSignature(m);
    b.dataset.contentSignature=messageRenderContentSignature(m);
    b.dataset.reactions=JSON.stringify(m.reactions||{});
    if(!deletedForEveryone&&m.forwardedFrom){var forwarded=document.createElement('div');forwarded.className='message-forwarded-label';var originalName=m.forwardedFrom.senderName||'';if(!originalName){var originalId=m.forwardedFrom.senderId||'',originalProfile=profileCache[originalId]||contactProfileCache[originalId]||{};originalName=originalId===uid?'Вы':(originalProfile.displayName||originalProfile.username||(originalId===activeOther?el('chatTitle').textContent:'Собеседник'));}safeText(forwarded,originalName==='Вы'?'Переслано вами':'Переслано от '+originalName);b.appendChild(forwarded);}
    if(!deletedForEveryone&&m.replyTo){
      var quote=document.createElement('div');quote.className='message-reply-quote';quote.dataset.replyTarget=m.replyTo.messageId||'';
      var bar=document.createElement('span');bar.className='message-reply-bar';
      var meta=document.createElement('div');meta.className='message-reply-meta';safeText(meta,m.replyTo.senderName||'Сообщение');
      var body=document.createElement('div');body.className='message-reply-text';safeText(body,m.replyTo.type==='image'?'Фотография':(m.replyTo.text||'Сообщение'));
      quote.appendChild(bar);var quoteContent=document.createElement('div');quoteContent.appendChild(meta);quoteContent.appendChild(body);quote.appendChild(quoteContent);
      quote.addEventListener('click',function(){var target=document.querySelector('#messages .bubble[data-message-id="'+(m.replyTo.messageId||'')+'"]');if(target){target.scrollIntoView({behavior:'smooth',block:'center'});target.classList.add('reply-target-flash');setTimeout(function(){target.classList.remove('reply-target-flash');},900);}});
      b.appendChild(quote);
    }
    if(deletedForEveryone){
      var deletedLabel=document.createElement('span');
      deletedLabel.className='deleted-message-label';
      deletedLabel.textContent='Сообщение удалено';
      b.appendChild(deletedLabel);
    }
    else if(m.type==='text'){b.appendChild(document.createTextNode(m.text||''));}
    else if(m.type==='image'&&(m.imageUrl||(Array.isArray(m.images)&&m.images.length))){
      var photoItems=Array.isArray(m.images)&&m.images.length?m.images:[{url:m.imageUrl,width:m.imageWidth,height:m.imageHeight,fileName:m.fileName||'photo'}];
      photoItems=photoItems.filter(function(item){return item&&typeof item.url==='string'&&item.url.length;}).slice(0,12);
      b.classList.add('photo-message');if(photoItems.length>1)b.classList.add('photo-album');
      var gallery=document.createElement('div');gallery.className='lini-photo-grid';gallery.dataset.count=String(photoItems.length);
      photoItems.forEach(function(item,index){
        var cell=document.createElement('div');cell.className='lini-photo-cell';
        var img=document.createElement('img');img.className='lini-message-image';
        img.dataset.imageWidth=String(Number(item.width)||0);img.dataset.imageHeight=String(Number(item.height)||0);img.dataset.fileName=item.fileName||'photo';
        img.src=item.url;img.alt=photoItems.length>1?'Фотография '+(index+1):'Фотография';img.loading='lazy';img.decoding='async';img.referrerPolicy='no-referrer';
        img.onload=function(){img.classList.add('lini-image-ready');};img.onerror=function(){img.classList.add('lini-image-error');};
        cell.appendChild(img);gallery.appendChild(cell);
      });
      b.appendChild(gallery);
    }
    else if(m.type==='video_file'&&m.videoUrl){
      b.classList.add('video-file-message');
      var videoThumb=document.createElement('div');videoThumb.className='lini-video-inline-thumb';
      var fileVideo=document.createElement('video');fileVideo.className='lini-video-file-player';fileVideo.src=m.videoUrl;fileVideo.controls=false;fileVideo.playsInline=true;fileVideo.preload='none';fileVideo.muted=true;fileVideo.setAttribute('webkit-playsinline','true');fileVideo.setAttribute('aria-label','Открыть видео');
      if(m.posterUrl)fileVideo.poster=m.posterUrl;
      var videoPlay=document.createElement('span');videoPlay.className='lini-video-inline-play';videoPlay.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l11-6.5z"/></svg>';
      videoThumb.append(fileVideo,videoPlay);videoThumb.addEventListener('click',function(e){e.stopPropagation();if(window.liniOpenVideoPreview)window.liniOpenVideoPreview(m.videoUrl,m.fileName||'Видео');});
      b.appendChild(videoThumb);
      if(m.text){var fileCaption=document.createElement('div');fileCaption.className='lini-video-file-caption';safeText(fileCaption,m.text);b.appendChild(fileCaption);}
    }
    else if(m.type==='audio'&&m.audioUrl){
      b.classList.add('voice-message');
      var audio=new Audio(m.audioUrl);audio.preload='none';
      var player=document.createElement('div');player.className='lini-audio-card';
      var record=document.createElement('div');record.className='lini-audio-record';var disc=document.createElement('span');disc.className='lini-audio-record-disc';var discGroove=document.createElement('span');discGroove.className='lini-audio-record-groove';var discCenter=document.createElement('span');discCenter.className='lini-audio-record-center';disc.append(discGroove,discCenter);record.appendChild(disc);var play=document.createElement('button');play.type='button';play.className='lini-audio-play';play.setAttribute('aria-label','Воспроизвести голосовое');play.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.8v12.4c0 .8.9 1.3 1.6.8l9-6.2a1 1 0 0 0 0-1.6l-9-6.2c-.7-.5-1.6 0-1.6.8Z"/></svg>';record.appendChild(play);
      var currentTime=document.createElement('span');currentTime.className='lini-audio-current';currentTime.textContent='0:00';
      /* Voice cards stay flat. 3D is reserved for the fullscreen media viewer. */
      var wave=document.createElement('button');wave.type='button';wave.className='lini-audio-wave';wave.setAttribute('aria-label','Перемотать голосовое сообщение');
      var seed=0;String(doc.id||'voice').split('').forEach(function(ch){seed=(seed*31+ch.charCodeAt(0))>>>0;});
      var bars=[];for(var wi=0;wi<30;wi++){seed=(seed*1664525+1013904223)>>>0;var bar=document.createElement('i');bar.style.setProperty('height',(4+(seed%13))+'px','important');bar.style.setProperty('min-height','4px','important');bar.style.setProperty('display','block','important');bar.style.setProperty('opacity','.62','important');bar.style.setProperty('--wave-index',wi);wave.appendChild(bar);bars.push(bar);}      var totalTime=document.createElement('span');totalTime.className='lini-audio-total';
      function formatVoiceTime(value){var sec=Math.max(0,Math.floor(Number(value)||0));return Math.floor(sec/60)+':'+String(sec%60).padStart(2,'0');}
      totalTime.textContent=formatVoiceTime(Number(m.duration)||0);
      var voiceWidthSec=Number(m.duration)||0;b.style.setProperty('width',Math.min(248,Math.max(158,158+voiceWidthSec*4))+'px','important');b.style.setProperty('max-width','72%','important');b.style.setProperty('min-width','0','important');
      function syncVoicePlayer(){
        var duration=Number.isFinite(audio.duration)&&audio.duration>0?audio.duration:(Number(m.duration)||0);
        var current=Number(audio.currentTime)||0,progress=duration>0?Math.max(0,Math.min(1,current/duration)):0;
        currentTime.textContent='';totalTime.textContent=formatVoiceTime(duration);
        bars.forEach(function(node,index){node.classList.toggle('is-played',index/bars.length<progress);node.style.setProperty('--bar-phase',String((index%7)*.11)+'s');});
        wave.style.setProperty('--voice-progress',String(progress*100)+'%');
        play.innerHTML=audio.paused?'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.8v12.4c0 .8.9 1.3 1.6.8l9-6.2a1 1 0 0 0 0-1.6l-9-6.2c-.7-.5-1.6 0-1.6.8Z"/></svg>':'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5.5h3.5v13H7zm6.5 0H17v13h-3.5z"/></svg>';
        play.setAttribute('aria-label',audio.paused?'Воспроизвести голосовое':'Приостановить голосовое');
        player.classList.toggle('is-playing',!audio.paused);player.classList.toggle('is-paused',audio.paused);
      }
      play.addEventListener('click',function(e){
        e.stopPropagation();
        if(audio.paused){
          if(window.liniActiveVoiceAudio&&window.liniActiveVoiceAudio!==audio)window.liniActiveVoiceAudio.pause();
          window.liniActiveVoiceAudio=audio;
          var result=audio.play();if(result&&typeof result.catch==='function')result.catch(function(){play.setAttribute('aria-label','Не удалось воспроизвести');});
        }else audio.pause();
      });
      function seekVoiceWave(e){
        if(!Number.isFinite(audio.duration)||audio.duration<=0)return;
        var rect=wave.getBoundingClientRect(),ratio=Math.max(0,Math.min(1,(e.clientX-rect.left)/Math.max(1,rect.width)));
        audio.currentTime=ratio*audio.duration;
      }
      var voiceSeekPointer=null;
      wave.addEventListener('pointerdown',function(e){
        if(e.button!==undefined&&e.button!==0)return;
        voiceSeekPointer=e.pointerId;wave.classList.add('is-seeking');
        try{wave.setPointerCapture(e.pointerId);}catch(err){}
        seekVoiceWave(e);e.preventDefault();e.stopPropagation();
      });
      wave.addEventListener('pointermove',function(e){
        if(voiceSeekPointer!==e.pointerId)return;
        seekVoiceWave(e);e.preventDefault();e.stopPropagation();
      });
      function finishVoiceSeek(e){
        if(voiceSeekPointer!==e.pointerId)return;
        seekVoiceWave(e);voiceSeekPointer=null;wave.classList.remove('is-seeking');
      }
      wave.addEventListener('pointerup',finishVoiceSeek);
      wave.addEventListener('pointercancel',finishVoiceSeek);
      wave.addEventListener('click',function(e){
        e.stopPropagation();seekVoiceWave(e);
        if(audio.paused){if(window.liniActiveVoiceAudio&&window.liniActiveVoiceAudio!==audio)window.liniActiveVoiceAudio.pause();window.liniActiveVoiceAudio=audio;audio.play().catch(function(){});}
      });
      ['loadedmetadata','durationchange','timeupdate','play','pause','ended'].forEach(function(eventName){audio.addEventListener(eventName,syncVoicePlayer);});
      audio.addEventListener('ended',function(){if(window.liniActiveVoiceAudio===audio)window.liniActiveVoiceAudio=null;});
      player.appendChild(play);player.appendChild(wave);player.appendChild(totalTime);b.appendChild(player);syncVoicePlayer();
    }
    else if((m.type==='video'||m.type==='circle'||m.type==='video_note'||m.type==='videonote')&&m.videoUrl){
      b.classList.add('video-message');
      var wrap=document.createElement('div');wrap.className='lini-video-message-player';
      var video=document.createElement('video');video.className='lini-video-circle';video.src=m.videoUrl;video.controls=false;video.playsInline=true;video.preload='none';video.muted=true;video.setAttribute('webkit-playsinline','true');video.setAttribute('aria-label','Видеосообщение');
      /* Cloudinary can generate a still thumbnail from the first video frame. Show it before playback instead of a black circle. */
      if(m.videoUrl.indexOf('/video/upload/')!==-1){var posterUrl=m.videoUrl.replace('/video/upload/','/video/upload/so_0,w_360,h_360,c_fill,q_auto,f_jpg/'),posterParts=posterUrl.split('?');posterParts[0]=posterParts[0].replace(/\.(mp4|webm|mov)$/i,'.jpg');video.poster=posterParts.join('?');}
      var ring=document.createElementNS('http://www.w3.org/2000/svg','svg');ring.setAttribute('viewBox','0 0 100 100');ring.setAttribute('class','lini-video-message-ring');
      var track=document.createElementNS('http://www.w3.org/2000/svg','circle');track.setAttribute('cx','50');track.setAttribute('cy','50');track.setAttribute('r','47');track.setAttribute('class','track');ring.appendChild(track);
      var progress=document.createElementNS('http://www.w3.org/2000/svg','circle');progress.setAttribute('cx','50');progress.setAttribute('cy','50');progress.setAttribute('r','47');progress.setAttribute('pathLength','100');progress.setAttribute('class','progress');progress.style.setProperty('stroke-dasharray','100','important');progress.style.setProperty('stroke-dashoffset','100','important');ring.appendChild(progress);
      var playButton=document.createElement('button');playButton.type='button';playButton.className='lini-video-message-toggle';playButton.setAttribute('aria-label','Воспроизвести видеосообщение');
      var seekPointer=null;
      var hideTimer=null;
      var progressFrame=0;
      var lastTimeLabelUpdate=0;
      var seekHit=document.createElementNS('http://www.w3.org/2000/svg','circle');seekHit.setAttribute('cx','50');seekHit.setAttribute('cy','50');seekHit.setAttribute('r','47');seekHit.setAttribute('class','seek-hit');seekHit.setAttribute('role','slider');seekHit.setAttribute('tabindex','0');seekHit.setAttribute('aria-label','Круговая перемотка видеосообщения');seekHit.setAttribute('aria-valuemin','0');seekHit.setAttribute('aria-valuemax','100');ring.appendChild(seekHit);
      var seekThumb=document.createElementNS('http://www.w3.org/2000/svg','circle');seekThumb.setAttribute('r','2.3');seekThumb.setAttribute('cx','50');seekThumb.setAttribute('cy','0');seekThumb.setAttribute('class','seek-thumb');ring.appendChild(seekThumb);
      var seekDot=document.createElement('span');seekDot.className='lini-video-seek-dot';seekDot.setAttribute('aria-hidden','true');wrap.appendChild(seekDot);
            function updateVideoRing(updateLabels){
        var duration=video.duration||Number(m.duration)||0,current=video.currentTime||0,ratio=duration?Math.max(0,Math.min(1,current/duration)):0;
        progress.style.setProperty('stroke-dashoffset',String(100*(1-ratio)),'important');
        /* The SVG itself is rotated -90deg, so the thumb starts at 3 o'clock
           in local coordinates and appears exactly at 12 o'clock on screen. */
        var angle=ratio*2*Math.PI;
        seekThumb.setAttribute('cx',String(50+47*Math.cos(angle)));
        seekThumb.setAttribute('cy',String(50+47*Math.sin(angle)));
        /* Handle is a child of the player, so it follows every scale and resize. */
        seekDot.style.left=(50+47*Math.sin(angle))+'%';
        seekDot.style.top=(50-47*Math.cos(angle))+'%';
        seekDot.style.visibility='visible';
        seekHit.setAttribute('aria-valuenow',String(Math.round(ratio*100)));
      }
      function drawVideoState(){
        updateVideoRing(true);
        wrap.classList.toggle('is-paused-card',video.paused&&!video.ended);
        wrap.classList.toggle('is-playing',!video.paused&&!video.ended);
        if(!video.paused){wrap.style.transform='';wrap.classList.remove('is-tilted');}
        playButton.innerHTML=video.paused?'<svg viewBox="0 0 24 24"><path d="M8 5.8v12.4c0 .8.9 1.3 1.6.8l9-6.2a1 1 0 0 0 0-1.6l-9-6.2a1 1 0 0 0-1.6.8Z"/></svg>':'<svg viewBox="0 0 24 24"><path d="M8 5.5v13M16 5.5v13"/></svg>';
        playButton.setAttribute('aria-label',video.paused?'Воспроизвести видеосообщение':'Приостановить видеосообщение');
      }
      function animateVideoRing(){
        if(video.paused||video.ended){progressFrame=0;return;}
        updateVideoRing(false);
        var now=performance.now();
        progressFrame=requestAnimationFrame(animateVideoRing);
      }
      function startVideoRingAnimation(){
        if(progressFrame)cancelAnimationFrame(progressFrame);
        progressFrame=requestAnimationFrame(animateVideoRing);
      }
      function stopVideoRingAnimation(){
        if(progressFrame)cancelAnimationFrame(progressFrame);
        progressFrame=0;updateVideoRing(true);
      }
      function showControls(){
        wrap.classList.add('controls-visible');if(hideTimer)clearTimeout(hideTimer);
        if(!video.paused)hideTimer=setTimeout(function(){wrap.classList.remove('controls-visible');},550);
      }
      function toggleVideo(){
        if(video.paused){if(video.ended||(video.duration&&video.currentTime>=video.duration))video.currentTime=0;video.muted=false;video.play().then(showControls).catch(drawVideoState);}
        else video.pause();
      }
      playButton.addEventListener('click',function(e){e.stopPropagation();toggleVideo();showControls();});
      video.addEventListener('click',function(e){e.stopPropagation();toggleVideo();showControls();});
      function seekFromCircle(e){
        if(!video.duration)return;
        var rect=ring.getBoundingClientRect(),x=(e.clientX-rect.left)/Math.max(1,rect.width)*100,y=(e.clientY-rect.top)/Math.max(1,rect.height)*100;
        var angle=Math.atan2(y-50,x-50)*180/Math.PI;
        var ratio=((angle+90+360)%360)/360;
        video.currentTime=ratio*video.duration;drawVideoState();
      }
      seekHit.addEventListener('pointerdown',function(e){
        e.preventDefault();e.stopPropagation();seekPointer=e.pointerId;
        if(hideTimer)clearTimeout(hideTimer);wrap.classList.add('controls-visible','is-seeking');seekDot.classList.add('is-seeking');seekThumb.setAttribute('r','4.1');
        try{ring.setPointerCapture(e.pointerId);}catch(err){}seekFromCircle(e);
      });
      ring.addEventListener('pointermove',function(e){if(seekPointer!==e.pointerId)return;e.preventDefault();e.stopPropagation();seekFromCircle(e);});
      function endCircleSeek(e){if(seekPointer!==e.pointerId)return;e.preventDefault();e.stopPropagation();seekPointer=null;wrap.classList.remove('is-seeking');seekDot.classList.remove('is-seeking');seekThumb.setAttribute('r','3.2');showControls();}
      ring.addEventListener('pointerup',endCircleSeek);ring.addEventListener('pointercancel',endCircleSeek);
      var circleReducedMotion=!!(window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches),circleTilt={x:0,y:0,tx:0,ty:0,raf:0};
      function renderCircleTilt(){
        circleTilt.x+=(circleTilt.tx-circleTilt.x)*.16;circleTilt.y+=(circleTilt.ty-circleTilt.y)*.16;
        wrap.style.transform='perspective(1000px) rotateX('+circleTilt.x.toFixed(2)+'deg) rotateY('+circleTilt.y.toFixed(2)+'deg)';
        if(Math.abs(circleTilt.tx-circleTilt.x)>.04||Math.abs(circleTilt.ty-circleTilt.y)>.04)circleTilt.raf=requestAnimationFrame(renderCircleTilt);
        else{circleTilt.x=circleTilt.tx;circleTilt.y=circleTilt.ty;wrap.style.transform=circleTilt.x||circleTilt.y?'perspective(1000px) rotateX('+circleTilt.x+'deg) rotateY('+circleTilt.y+'deg)':'';circleTilt.raf=0;}
      }
      function setCircleCardTilt(x,y){
        if(circleReducedMotion||!video.paused||seekPointer!==null)return;
        var rect=wrap.getBoundingClientRect(),nx=(x-rect.left)/Math.max(1,rect.width)-.5,ny=(y-rect.top)/Math.max(1,rect.height)-.5;
        circleTilt.tx=Math.max(-6,Math.min(6,-ny*12));circleTilt.ty=Math.max(-6,Math.min(6,nx*12));
        wrap.classList.add('is-tilted');if(!circleTilt.raf)circleTilt.raf=requestAnimationFrame(renderCircleTilt);
      }
      function resetCircleCardTilt(){
        circleTilt.tx=0;circleTilt.ty=0;if(!circleTilt.raf)circleTilt.raf=requestAnimationFrame(renderCircleTilt);
        wrap.classList.remove('is-tilted');
      }
      wrap.addEventListener('touchstart',function(e){if(e.touches.length!==1||e.target.closest('.seek-hit'))return;if(video.paused)setCircleCardTilt(e.touches[0].clientX,e.touches[0].clientY);},{passive:true});
      wrap.addEventListener('touchmove',function(e){if(e.touches.length===1&&video.paused&&!e.target.closest('.seek-hit'))setCircleCardTilt(e.touches[0].clientX,e.touches[0].clientY);},{passive:true});
      wrap.addEventListener('touchend',resetCircleCardTilt,{passive:true});
      wrap.addEventListener('touchcancel',resetCircleCardTilt,{passive:true});
      wrap.addEventListener('pointermove',function(e){if(e.pointerType==='mouse'&&video.paused)setCircleCardTilt(e.clientX,e.clientY);});
      wrap.addEventListener('pointerleave',resetCircleCardTilt);
      seekHit.addEventListener('keydown',function(e){if(!video.duration)return;var step=Math.max(1,video.duration*.05);if(e.key==='ArrowRight'||e.key==='ArrowLeft'){e.preventDefault();video.currentTime=Math.max(0,Math.min(video.duration,video.currentTime+(e.key==='ArrowRight'?step:-step)));showControls();}});
      ['loadedmetadata','timeupdate','play','pause','ended'].forEach(function(name){video.addEventListener(name,function(){
        if(name==='ended'){stopVideoRingAnimation();if(hideTimer)clearTimeout(hideTimer);wrap.classList.add('controls-visible');}
        if(name==='play'){startVideoRingAnimation();showControls();}
        if(name==='pause')stopVideoRingAnimation();
        wrap.classList.toggle('is-playing',!video.paused&&!video.ended);
        drawVideoState();
      });});
      wrap.appendChild(video);wrap.appendChild(ring);wrap.appendChild(playButton);b.appendChild(wrap);drawVideoState();wrap.classList.add('controls-visible');
    }
    else{b.appendChild(document.createTextNode('[Вложение]'));}
    var small=document.createElement('small'),timeNode=document.createElement('span');timeNode.className='message-time';safeText(timeNode,timeOf(m.createdAt));small.appendChild(timeNode);b.appendChild(small);
    if(m.senderId===uid&&(activeChatId!==SAVED_CHAT_ID||m._liniPendingSend===true)){var receipt=document.createElement('span');receipt.className='message-status';if(activeChatId!==SAVED_CHAT_ID)applyReceiptStatus(receipt,Number(b.dataset.createdAtMs||0),activeReceiptCache);else receipt.classList.add('is-empty');small.appendChild(receipt);}
    syncMessageReactionRow(b,doc,m,false);
    return b;
  }
  function findChatMessageBubble(box,messageId){
    var cached=messageBubbleMap[messageId];
    if(cached&&cached.parentNode===box)return cached;
    if(cached)delete messageBubbleMap[messageId];
    var bubbles=box.querySelectorAll('.bubble[data-message-id]');
    for(var i=0;i<bubbles.length;i++)if(bubbles[i].dataset.messageId===messageId){messageBubbleMap[messageId]=bubbles[i];return bubbles[i];}
    return null;
  }
  function insertChatMessageBubble(box,bubble,docs,newIndex){
    var next=null,index=typeof newIndex==='number'?newIndex:-1;
    if(index>=0)for(var i=index+1;i<docs.length;i++){next=findChatMessageBubble(box,docs[i].id);if(next)break;}
    if(next)box.insertBefore(bubble,next);else box.appendChild(bubble);
  }

  var historyPageUnsubs=[],olderMessagesLoading=false,olderMessagesExhausted=false,olderCursorDoc=null;
  function clearHistoryPageListeners(){historyPageUnsubs.forEach(function(unsub){try{unsub();}catch(e){}});historyPageUnsubs=[];olderMessagesLoading=false;olderMessagesExhausted=false;}
  function ensureOlderMessagesButton(box){
    var button=box.querySelector('#liniOlderMessagesButton');
    if(!button){button=document.createElement('button');button.type='button';button.id='liniOlderMessagesButton';button.className='lini-older-messages';button.textContent='Предыдущие сообщения';button.addEventListener('click',function(){window.liniLoadOlderMessages&&window.liniLoadOlderMessages();});box.insertBefore(button,box.firstChild);}
    return button;
  }
  function messageKeyIsBefore(row,bubble){
    var rowTime=Number(row.createdAtMillis)||0,bubbleTime=Number(bubble.dataset.createdAtMs)||0;
    return rowTime<bubbleTime||(rowTime===bubbleTime&&String(row.id)<String(bubble.dataset.messageId));
  }
  function hiddenMessagesKey(chatId){return 'lini-hidden-messages-v1:'+uid+':'+chatId;}
  function isMessageHiddenForMe(chatId,messageId){try{var ids=JSON.parse(localStorage.getItem(hiddenMessagesKey(chatId))||'[]');return (Array.isArray(ids)&&ids.indexOf(messageId)!==-1);}catch(e){return false;}}function isMessageBeforeChatClear(chatId,message){var cutoff=liniChatClearTime(chatId);return !!(cutoff&&cachedMessageMillis(message)<=cutoff);}
  window.liniHideMessageForMe=function(messageId,chatId){if(!uid||!messageId||!chatId)return Promise.reject(new Error('Не удалось определить сообщение.'));try{var key=hiddenMessagesKey(chatId),ids=JSON.parse(localStorage.getItem(key)||'[]');if(!Array.isArray(ids))ids=[];if(ids.indexOf(messageId)===-1)ids.push(messageId);if(ids.length>3000)ids=ids.slice(-3000);localStorage.setItem(key,JSON.stringify(ids));return Promise.resolve();}catch(e){return Promise.reject(new Error('Не удалось сохранить удаление на этом устройстве.'));}};
  function insertOlderMessageDocs(chatId,docs){
     if(activeChatId!==chatId||!docs||!docs.length)return;
     var box=el('messages'),beforeHeight=box.scrollHeight,beforeTop=box.scrollTop;
     var anchorBubble=null,anchorId='',anchorTop=0,boxRect=box.getBoundingClientRect();
     var visible=box.querySelectorAll('.bubble[data-message-id]');
     for(var vi=0;vi<visible.length;vi++){
       var rect=visible[vi].getBoundingClientRect();
       if(rect.bottom>boxRect.top+2){anchorBubble=visible[vi];anchorId=visible[vi].dataset.messageId;anchorTop=rect.top-boxRect.top;break;}
     }
     var sorted=docs.slice().sort(function(a,b){
       var am=cachedMessageMillis(a.data()),bm=cachedMessageMillis(b.data());
       return am-bm||(a.id<b.id?-1:(a.id>b.id?1:0));
     });
     var fragment=document.createDocumentFragment(),added=0;
     sorted.forEach(function(doc){
       if(isMessageHiddenForMe(chatId,doc.id)||isMessageBeforeChatClear(chatId,doc.data()||{})){var hiddenExisting=findChatMessageBubble(box,doc.id);if(hiddenExisting)hiddenExisting.remove();delete messageBubbleMap[doc.id];return;}
       var existing=findChatMessageBubble(box,doc.id),fresh=buildChatMessageBubble(doc);
       if(!fresh){
         if(existing){existing.remove();delete messageBubbleMap[doc.id];}
         return;
       }
       if(existing){
         if(existing.dataset.contentSignature===fresh.dataset.contentSignature&&existing.dataset.renderSignature!==fresh.dataset.renderSignature){
           syncMessageReactionRow(existing,doc,doc.data()||{},false);
           existing.dataset.renderSignature=fresh.dataset.renderSignature;
           existing.dataset.reactions=JSON.stringify((doc.data()||{}).reactions||{});
         }
         return;
       }
       messageBubbleMap[doc.id]=fresh;fragment.appendChild(fresh);added++;
     });
     if(added){
       var firstBubble=box.querySelector('.bubble[data-message-id]');
       if(firstBubble)box.insertBefore(fragment,firstBubble);
       else{var day=box.querySelector('.day');if(day&&day.nextSibling)box.insertBefore(fragment,day.nextSibling);else box.appendChild(fragment);}
       requestAnimationFrame(function(){
         if(activeChatId!==chatId||!box.isConnected)return;
         var anchor=anchorId?findChatMessageBubble(box,anchorId):anchorBubble;
         if(anchor&&anchor.isConnected){
           var nextOffset=anchor.getBoundingClientRect().top-box.getBoundingClientRect().top;
           box.scrollTop+=nextOffset-anchorTop;
         }else{
           box.scrollTop=beforeTop+(box.scrollHeight-beforeHeight);
         }
       });
     }
     updateMessageReceipts(true);
   }
  window.liniLoadOlderMessages=async function(){
    var chatId=activeChatId;if(!chatId||olderMessagesLoading||olderMessagesExhausted)return;
    var box=el('messages'),button=ensureOlderMessagesButton(box),oldest=box.querySelector('.bubble[data-message-id]');
    if(!olderCursorDoc&&!oldest){button.textContent='Сообщений пока нет';return;}
    olderMessagesLoading=true;button.disabled=true;button.textContent='Загружаем…';
    try{
      /* Local cache can contain a sparse set of older messages. Never treat
         cached rows as a complete history page: doing so skips messages that
         were not cached. Firestore remains the source of truth for pagination. */
      /* Use the actual Firestore document as the pagination cursor.
         createdAtMillis is only millisecond precision; converting it back to
         Date can move a nanosecond timestamp boundary and skip same-ms rows. */
      var cursorSnap=olderCursorDoc;
      if(!cursorSnap&&oldest){cursorSnap=await messageCollectionFor(chatId).doc(oldest.dataset.messageId).get();if(activeChatId!==chatId)return;}
      if(!cursorSnap||!cursorSnap.exists)throw new Error('Не удалось найти границу истории. Повтори загрузку.');
      var olderQuery=messageCollectionFor(chatId)
        .orderBy('createdAt','asc')
        .endBefore(cursorSnap)
        .limitToLast(50);
      var pageSnap=await olderQuery.get();
      if(activeChatId!==chatId)return;
      if(pageSnap.docs.length){
        olderCursorDoc=pageSnap.docs[0];
        saveChatMessageCache(chatId,pageSnap.docs,true);
        insertOlderMessageDocs(chatId,pageSnap.docs);
      }
      if(pageSnap.docs.length<50||(pageSnap.docs.length&&isMessageBeforeChatClear(chatId,pageSnap.docs[0].data()||{})))olderMessagesExhausted=true;
      button.textContent=olderMessagesExhausted?'Начало переписки':'Предыдущие сообщения';
      button.disabled=olderMessagesExhausted;
    }catch(err){
      if(activeChatId===chatId){
        console.warn('Load older messages:',err);
        button.disabled=false;button.textContent='Повторить загрузку';
      }
    }finally{
      if(activeChatId===chatId)olderMessagesLoading=false;
    }
  };
  function installOlderMessageScroll(box){
    if(box.dataset.liniPagingReady==='1')return;
    box.dataset.liniPagingReady='1';
    box.addEventListener('scroll',function(){
      if(box.scrollTop<35&&window.liniLoadOlderMessages&&!olderMessagesLoading&&!olderMessagesExhausted)window.liniLoadOlderMessages();
    },{passive:true});
  }
  function liniCaptureChatOriginScroll(){if(window.liniChatOriginScroll)return;var origin=document.querySelector('.screen.active');if(origin){window.liniChatOriginScroll={id:origin.id,top:origin.scrollTop,left:origin.scrollLeft};}}
  function openRealChat(chatId,other,name,isRetry){if(window.liniPerfMark)window.liniPerfMark('chat-open-start');var wasChatActive=el('chatScreen').classList.contains('active');if(!wasChatActive)liniCaptureChatOriginScroll();if(activeChatId&&activeChatId!==chatId)stopTyping(activeChatId);var isSavedChat=chatId===SAVED_CHAT_ID,chatRow=chatRows.find(function(r){return r.id===chatId;});
if(!isSavedChat&&!other&&chatRow&&!chatRow.isGroup){var cachedMembers=chatRow.data&&Array.isArray(chatRow.data.participants)?chatRow.data.participants:[];other=cachedMembers.find(function(memberId){return memberId!==uid;})||null;}
var isGroupChat=!!(chatRow&&chatRow.isGroup);
document.querySelector('.app').classList.toggle('saved-chat-open',isSavedChat);var chatEl=el('chatScreen');var appEl=document.querySelector('.app');var animateChatOpen=!wasChatActive&&!isRetry;var openingUnderlay=animateChatOpen?appEl.querySelector(':scope > .screen.active:not(#chatScreen)'):null;appEl.classList.add('chat-open');chatEl.dataset.liniChatOpening='1';chatEl.classList.add('active');if(animateChatOpen){var reducedOpen=window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches;var openDuration=reducedOpen?1:270;chatEl.style.setProperty('transition','none','important');chatEl.style.setProperty('transform','translate3d(100%,0,0)','important');chatEl.style.setProperty('will-change','transform');if(openingUnderlay){openingUnderlay.style.setProperty('transition','none','important');openingUnderlay.style.setProperty('transform','translate3d(-16%,0,0)','important');openingUnderlay.style.setProperty('will-change','transform');}chatEl.getBoundingClientRect();requestAnimationFrame(function(){requestAnimationFrame(function(){if(!chatEl.classList.contains('active'))return;chatEl.style.setProperty('transition','transform '+openDuration+'ms cubic-bezier(.22,.72,.2,1)','important');chatEl.style.setProperty('transform','translate3d(0,0,0)','important');if(openingUnderlay){openingUnderlay.style.setProperty('transition','transform '+openDuration+'ms cubic-bezier(.22,.72,.2,1)','important');openingUnderlay.style.setProperty('transform','translate3d(0,0,0)','important');}var openFinished=false;function finishOpen(e){if(openFinished)return;if(e&& (e.target!==chatEl||e.propertyName!=='transform'))return;openFinished=true;chatEl.removeEventListener('transitionend',finishOpen);['transform','transition','will-change'].forEach(function(p){chatEl.style.removeProperty(p);});if(openingUnderlay)['transform','transition','will-change'].forEach(function(p){openingUnderlay.style.removeProperty(p);});}chatEl.addEventListener('transitionend',finishOpen);setTimeout(finishOpen,openDuration+100);});});} if(!isRetry)chatLoadRetryCount=0;activeChatId=chatId;chatInitialLoading=!isSavedChat;chatStateServerReady=isSavedChat;chatMessagesServerReady=false;window.liniActiveChatId=chatId;if(!window.liniOfflineMode&&db&&chatId!==SAVED_CHAT_ID)db.collection('chats').doc(chatId).update('unreadCounts.'+uid,0).catch(function(e){console.warn('Unread reset:',e);});window.liniClearReply&&window.liniClearReply();el('chatScreen').dataset.chatId=chatId;activeOther=(isSavedChat||isGroupChat)?null:other;renderChatPresence();window.liniApplyChatWallpaper&&window.liniApplyChatWallpaper();var peer=profileCache[other]||contactProfileCache[other]||{};var fallbackPeerName=(name&&name!=='Диалог'&&name!=='Пользователь')?name:'Загрузка…';var peerName=isSavedChat?'Избранное':(isGroupChat?(chatRow&&chatRow.name||name||'Группа'):(peer.displayName||peer.username||fallbackPeerName));safeText(el('chatTitle'),peerName);if(window.liniPerfMark)window.liniPerfMark('chat-composer-ready');el('chatAvatar').className='avatar a1'+(isSavedChat?' saved-chat-avatar':'');if(isSavedChat){el('chatAvatar').textContent='★';}else{paintAvatar(el('chatAvatar'),isGroupChat?(chatRow&&chatRow.avatarUrl||''):(peer.avatarUrl||peer.avatarKey||''),peerName);}var box=el('messages');box.innerHTML='';var oldPin=el('liniPinnedMessage');if(oldPin)oldPin.remove();clearHistoryPageListeners();olderMessagesLoading=false;olderMessagesExhausted=false;olderCursorDoc=null;ensureOlderMessagesButton(box);installOlderMessageScroll(box);lastMessageReceiptSignature=null;lastPinnedMessageSignature=null;messageBubbleMap=Object.create(null);activeReceiptCache=readReceiptCache(chatId);if(messageUnsub)messageUnsub();if(chatStateUnsub)chatStateUnsub();activeChatState=null;if(!isSavedChat){var cachedPin=readPinnedMessageCache(chatId);if(cachedPin)renderPinnedMessage({pinnedMessage:cachedPin});if(!window.liniOfflineMode&&db)chatStateUnsub=db.collection('chats').doc(chatId).onSnapshot({includeMetadataChanges:true},function(chatSnap){if(!chatSnap.exists||activeChatId!==chatId)return;if(!chatSnap.metadata||!chatSnap.metadata.fromCache){chatStateServerReady=true;finishChatInitialLoadingIfReady(chatId);}activeChatState=chatSnap.data()||{};var listRow=chatRows.find(function(row){return row.id===chatId;});if(listRow){listRow.data=activeChatState;var listItem=el('chatList').querySelector('[data-chat-id="'+CSS.escape(chatId)+'"]');if(listItem&&listItem._liniChatData)listItem._liniChatData.data=activeChatState;renderChatListTyping();}writePinnedMessageCache(chatId,activeChatState.pinnedMessage||null);updateReceiptCache(chatId,activeChatState);renderPinnedMessage(activeChatState);updateMessageReceipts(true);if(activeChatState.isGroup===true){var currentGroupName=activeChatState.name||'Группа';safeText(el('chatTitle'),currentGroupName);paintAvatar(el('chatAvatar'),activeChatState.avatarDataUrl||'',currentGroupName);activeOther=null;}else{var serverMembers=Array.isArray(activeChatState.participants)?activeChatState.participants:[];var resolvedPeerId=activeOther&&serverMembers.indexOf(activeOther)!==-1?activeOther:serverMembers.find(function(memberId){return memberId!==uid;});if(resolvedPeerId){activeOther=resolvedPeerId;var peerProfile=profileCache[resolvedPeerId]||contactProfileCache[resolvedPeerId]||{};var resolvedPeerName=peerProfile.displayName||peerProfile.username||(listRow&&listRow.name&&listRow.name!=='Пользователь'?listRow.name:'Пользователь');safeText(el('chatTitle'),resolvedPeerName);paintAvatar(el('chatAvatar'),peerProfile.avatarUrl||peerProfile.avatarKey||'',resolvedPeerName);}}renderChatPresence();},function(e){console.warn('Chat state listener:',e);if(activeChatId!==chatId)return;if(e&&(e.code==='permission-denied'||e.code==='not-found')){chatInitialLoading=false;safeText(el('chatTitle'),'Чат недоступен');renderChatPresence();}if(window.liniRecoverAfterSendError)window.liniRecoverAfterSendError(e,'chat-state-listener');});}var firstMessageSnapshot=true,firstServerMessageSnapshot=true;if(chatLoadIndicatorTimer){clearTimeout(chatLoadIndicatorTimer);chatLoadIndicatorTimer=null;}if(chatLoadRetryTimer){clearTimeout(chatLoadRetryTimer);chatLoadRetryTimer=null;}if(chatLoadServerWatchdogTimer){clearTimeout(chatLoadServerWatchdogTimer);chatLoadServerWatchdogTimer=null;}var allCachedMessages=readChatMessageCache(chatId),cachedMessages=allCachedMessages.slice(-50);var handleMessageSnapshot=function(snap){if(activeChatId!==chatId||!el('chatScreen').classList.contains('active'))return;var changes=snap.docChanges();var isFirstServerMessageSnapshot=!!(!snap._liniLocalCache&&(!snap.metadata||!snap.metadata.fromCache)&&firstServerMessageSnapshot);if(isFirstServerMessageSnapshot){firstServerMessageSnapshot=false;chatMessagesServerReady=true;finishChatInitialLoadingIfReady(chatId);if(window.liniPerfMark)window.liniPerfMark('server-first-chat-messages');if(!olderCursorDoc&&snap.docs&&snap.docs.length)olderCursorDoc=snap.docs[0];/* The first server snapshot is the authoritative first page. Reconcile every document, not only docChanges: localStorage may have restored a partial page while Firestore's cache already knows the remaining documents. */changes=(snap.docs||[]).map(function(doc,index){return {type:'added',doc:doc,newIndex:index};});}if(!snap._liniLocalCache&&changes.length){if(firstMessageSnapshot)saveChatMessageCache(chatId,snap.docs,true);else updateChatMessageCache(chatId,changes);}
if(!firstMessageSnapshot&&changes.length===0&&!isFirstServerMessageSnapshot){updateMessageReceipts();return;}
var isFirstRender=firstMessageSnapshot;
firstMessageSnapshot=false;
if(chatLoadIndicatorTimer){clearTimeout(chatLoadIndicatorTimer);chatLoadIndicatorTimer=null;}
if(!snap._liniLocalCache&&(!snap.metadata||!snap.metadata.fromCache)){chatLoadRetryCount=0;if(chatLoadServerWatchdogTimer){clearTimeout(chatLoadServerWatchdogTimer);chatLoadServerWatchdogTimer=null;}}
if(chatLoadRetryTimer){clearTimeout(chatLoadRetryTimer);chatLoadRetryTimer=null;}

var savedScrollTop=box.scrollTop;
/* Read the scroll metrics first. Most live updates arrive while the user is
   at the bottom, where scanning every bubble and forcing layout is pointless. */
var wasAtBottom=(box.scrollHeight-box.scrollTop-box.clientHeight)<90;
var anchor=null,anchorOffset=0;
if(!firstMessageSnapshot&&!wasAtBottom){
  var boxRect=box.getBoundingClientRect();
  var visibleBubbles=box.querySelectorAll('.bubble[data-message-id]');
  for(var ai=0;ai<visibleBubbles.length;ai++){
    var ar=visibleBubbles[ai].getBoundingClientRect();
    if(ar.bottom>boxRect.top+2){anchor=visibleBubbles[ai].dataset.messageId;anchorOffset=ar.top-boxRect.top;break;}
  }
}
var reactionOnlyChange=changes.length>0&&changes.every(function(change){if(change.type!=='modified')return false;var existing=findChatMessageBubble(box,change.doc.id),data=change.doc.data()||{};return !!(existing&&existing.dataset.contentSignature===messageRenderContentSignature(data));});
if(!box.querySelector('.day')){
  var waitingForFirstServerPage=!!(snap.metadata&&snap.metadata.fromCache&&!snap._liniLocalCache&&firstServerMessageSnapshot&&(!snap.docs||!snap.docs.length));
  if(waitingForFirstServerPage){
    box.innerHTML='<div class="empty chat-loading-indicator">Подключаемся к переписке…</div>';
  }else{
    box.innerHTML='';
    var day=document.createElement('div');day.className='day';safeText(day,'СООБЩЕНИЯ');box.appendChild(day);ensureOlderMessagesButton(box);
    var initialFragment=document.createDocumentFragment();
    snap.docs.forEach(function(doc){var bubble=buildChatMessageBubble(doc);if(bubble){messageBubbleMap[doc.id]=bubble;initialFragment.appendChild(bubble);}});
    box.appendChild(initialFragment);
  }
}else{
  changes.forEach(function(change){
    var id=change.doc.id,existing=findChatMessageBubble(box,id);
    if(change.type==='removed'){if(existing)existing.remove();delete messageBubbleMap[id];return;}
    var messageData=change.doc.data()||{};
    if(existing&&existing.dataset.liniPending==='1'&&change.doc.metadata&&change.doc.metadata.hasPendingWrites)return;
    if(existing&&existing.dataset.liniPending==='1'&&messageRenderContentSignature(messageData)===existing.dataset.contentSignature){existing.dataset.createdAtMs=String(cachedMessageMillis(messageData));existing.dataset.liniServerConfirmed='1';existing.style.opacity='';delete existing.dataset.liniPending;var pendingStatus=existing.querySelector('.message-status');if(pendingStatus){pendingStatus.classList.remove('is-pending');applyReceiptStatus(pendingStatus,Number(existing.dataset.createdAtMs||0),activeReceiptCache);}return;}
    if(existing&&existing.dataset.contentSignature===messageRenderContentSignature(messageData)&&existing.dataset.renderSignature!==messageRenderSignature(messageData)){
      syncMessageReactionRow(existing,change.doc,messageData,true);
      existing.dataset.renderSignature=messageRenderSignature(messageData);
      existing.dataset.contentSignature=messageRenderContentSignature(messageData);
      existing.dataset.reactions=JSON.stringify(messageData.reactions||{});
      existing.dataset.createdAtMs=String(cachedMessageMillis(messageData));
      return;
    }
    if(existing&&existing.dataset.renderSignature===messageRenderSignature(messageData)){existing.dataset.createdAtMs=String(cachedMessageMillis(messageData));var oldTime=existing.querySelector(':scope > small'),nextTime=timeOf(messageData.createdAt);if(oldTime&&nextTime&&oldTime.textContent!==nextTime)oldTime.textContent=nextTime;if(messageData.senderId===uid&&activeChatId!==SAVED_CHAT_ID){var receiptNode=existing.querySelector('.message-status');if(receiptNode)applyReceiptStatus(receiptNode,Number(existing.dataset.createdAtMs||0),activeReceiptCache);}return;}
    var fresh=buildChatMessageBubble(change.doc);
    if(!fresh){if(existing)existing.remove();delete messageBubbleMap[id];return;}
    if(existing)existing.remove();
    messageBubbleMap[id]=fresh;
    insertChatMessageBubble(box,fresh,snap.docs,change.newIndex);
  });
}
if(!isSavedChat&&(!snap.metadata||!snap.metadata.fromCache)){var hasNewIncoming=changes.some(function(change){return change.type==='added'&&(change.doc.data()||{}).senderId!==uid;});if(hasNewIncoming){var receiptRef=db.collection('chats').doc(chatId),receiptStamp=firebase.firestore.FieldValue.serverTimestamp(),receiptPatch={};receiptPatch['lastDeliveredAt.'+uid]=receiptStamp;receiptPatch['lastReadAt.'+uid]=receiptStamp;receiptRef.update(receiptPatch).catch(function(e){console.warn('Read/delivery marker:',e);});}}updateMessageReceipts(true);requestAnimationFrame(function(){if(isFirstRender){if(activeChatId===chatId&&el('chatScreen').classList.contains('active'))box.scrollTop=box.scrollHeight;requestAnimationFrame(function(){requestAnimationFrame(function(){if(activeChatId===chatId)delete el('chatScreen').dataset.liniChatOpening;});});return;}if(wasAtBottom&&!reactionOnlyChange){if(!(isFirstServerMessageSnapshot&&cachedMessages.length)&&window.liniScrollLatest)window.liniScrollLatest();return;}if(anchor){var target=box.querySelector('.bubble[data-message-id="'+anchor+'"]');if(target){var newOffset=target.getBoundingClientRect().top-box.getBoundingClientRect().top;box.scrollTop+=newOffset-anchorOffset;}else if(reactionOnlyChange)box.scrollTop=savedScrollTop;}else if(reactionOnlyChange)box.scrollTop=savedScrollTop;});};if(cachedMessages.length){handleMessageSnapshot(makeCachedMessageSnapshot(cachedMessages));firstMessageSnapshot=false;if(window.liniPerfMark)window.liniPerfMark('chat-open-cache-render');}else{box.innerHTML='';chatLoadIndicatorTimer=setTimeout(function(){if(activeChatId===chatId&&firstMessageSnapshot&&!box.querySelector('.bubble[data-message-id]'))box.innerHTML='<div class="empty chat-loading-indicator">Загружаем сообщения…</div>';},280);}var attachMessageListener=function(){if(activeChatId!==chatId)return;messageUnsub=messageCollectionFor(chatId).orderBy('createdAt','asc').limitToLast(50).onSnapshot({includeMetadataChanges:true},handleMessageSnapshot,function(err){if(chatLoadRetryTimer){clearTimeout(chatLoadRetryTimer);chatLoadRetryTimer=null;}if(chatLoadServerWatchdogTimer){clearTimeout(chatLoadServerWatchdogTimer);chatLoadServerWatchdogTimer=null;}console.error('Message listener:',err);if(activeChatId!==chatId)return;if(err&&(err.code==='permission-denied'||err.code==='not-found')){chatInitialLoading=false;renderChatPresence();box.innerHTML='<div class="empty">Нет доступа к этой переписке. Обнови список чатов и открой диалог заново.</div>';return;}if(!box.querySelector('.bubble[data-message-id]'))box.innerHTML='<div class="empty chat-loading-indicator">Соединение с чатом потеряно. Восстанавливаем…</div>';if(window.liniRecoverAfterSendError)window.liniRecoverAfterSendError(err,'message-listener');chatLoadRetryCount++;var retryDelay=Math.min(1000*Math.pow(2,Math.min(chatLoadRetryCount-1,4)),15000);console.warn('Message listener failed; automatic reconnect in '+Math.round(retryDelay)+'ms (attempt '+chatLoadRetryCount+').',err);chatLoadRetryTimer=setTimeout(function(){chatLoadRetryTimer=null;if(activeChatId===chatId&&el('chatScreen').classList.contains('active'))openRealChat(chatId,other,name,true);},retryDelay);return;});if(chatLoadServerWatchdogTimer)clearTimeout(chatLoadServerWatchdogTimer);chatLoadServerWatchdogTimer=setTimeout(function(){chatLoadServerWatchdogTimer=null;if(activeChatId!==chatId||!el('chatScreen').classList.contains('active')||!firstServerMessageSnapshot||chatLoadRetryTimer)return;chatLoadRetryCount++;var retryDelay=Math.min(1000*Math.pow(2,Math.min(chatLoadRetryCount-1,4)),15000);console.warn('Message listener has not delivered its first server snapshot; reconnecting in '+retryDelay+'ms.');requestBackendReconnect('message-listener-timeout',true);chatLoadRetryTimer=setTimeout(function(){chatLoadRetryTimer=null;if(activeChatId===chatId&&el('chatScreen').classList.contains('active'))openRealChat(chatId,other,name,true);},retryDelay);},7000);};if(window.liniOfflineMode){if(!cachedMessages.length)box.innerHTML='<div class="empty">Нет сохранённых сообщений для этого диалога.</div>';}else if(isSavedChat){ensureSavedChatDocument().then(attachMessageListener).catch(function(err){console.error('Saved chat setup failed:',err);if(activeChatId===chatId)box.innerHTML='<div class="empty">Не удалось открыть Избранное: '+String(err.message||err)+'</div>';});}else{attachMessageListener();}}
  window.openChat=function(name){var foundName=(name||'').trim();if(foundName)alert('Открой диалог через список аккаунтов LINI.');};
  var pendingReply=null;
  function replyPreview(){var composer=el('chatScreen').querySelector('.composer');if(!composer)return;var bar=composer.querySelector('.reply-composer-preview');if(!bar){bar=document.createElement('div');bar.className='reply-composer-preview';bar.innerHTML='<span class="reply-composer-accent"></span><div class="reply-composer-copy"><div class="reply-composer-label"></div><div class="reply-composer-text"></div></div><button type="button" class="reply-composer-close" aria-label="Отменить ответ">×</button>';composer.insertBefore(bar,composer.firstChild);bar.querySelector('button').addEventListener('click',function(){window.liniClearReply();});}if(pendingReply){bar.querySelector('.reply-composer-label').textContent='ОТВЕТ ДЛЯ '+pendingReply.senderName.toUpperCase();bar.querySelector('.reply-composer-text').textContent=pendingReply.type==='image'?'Фотография':pendingReply.text;bar.hidden=false;composer.classList.add('has-reply');}else{bar.hidden=true;composer.classList.remove('has-reply');}}
  window.liniReplyToMessage=function(bubble){if(!bubble||!bubble.dataset.messageId)return;var mine=bubble.classList.contains('mine');pendingReply={messageId:bubble.dataset.messageId,senderId:mine?uid:activeOther,senderName:mine?'Вы':(el('chatTitle').textContent||'Собеседник'),type:bubble.dataset.messageType||'text',text:bubble.dataset.messageText||''};replyPreview();el('messageInput').focus({preventScroll:true});};
  window.liniClearReply=function(){pendingReply=null;replyPreview();};
  window.liniEditMessage=async function(messageId,newText){
    if(!activeChatId||!uid||!messageId||!newText.trim())throw new Error('Нет активного сообщения.');
    var ref=messageCollectionFor(activeChatId).doc(messageId);
    var snap=await ref.get();
    if(!snap.exists||snap.data().senderId!==uid)throw new Error('Можно редактировать только свои сообщения.');
    await ref.update({text:newText.trim(),editedAt:firebase.firestore.FieldValue.serverTimestamp()});
  };
  var LINI_DELETED_MESSAGE_MARKER='__LINI_DELETED_FOR_EVERYONE__';
  window.liniDeleteMessageForEveryone=async function(messageId,chatId){
    if(!uid||!messageId||!chatId)throw new Error('Не удалось определить сообщение.');
    var ref=messageCollectionFor(chatId).doc(messageId),snap=await ref.get();
    if(!snap.exists)return;
    var messageData=snap.data()||{};
    var currentUid=(auth&&auth.currentUser&&auth.currentUser.uid)||uid;
    if(!currentUid)throw new Error('Сессия аккаунта не найдена. Перезайди в LINI.');
    if(messageData.senderId!==currentUid)throw new Error('Автор сообщения не совпадает с текущим аккаунтом. Обнови чат и попробуй ещё раз.');
    if(messageData.text===LINI_DELETED_MESSAGE_MARKER)return;
    // Replace the message with a shared tombstone and clear all media references.
    // The Firestore rules permit this only for the original sender.
    await ref.update({
      text:LINI_DELETED_MESSAGE_MARKER,
      type:'deleted',
      imageUrl:firebase.firestore.FieldValue.delete(),
      images:[],
      audioUrl:'',
      videoUrl:'',
      originalVideoUrl:firebase.firestore.FieldValue.delete(),
      fileName:'',
      mimeType:firebase.firestore.FieldValue.delete(),
      trimStart:firebase.firestore.FieldValue.delete(),
      trimEnd:firebase.firestore.FieldValue.delete(),
      fileSize:firebase.firestore.FieldValue.delete(),
      isVideoNote:firebase.firestore.FieldValue.delete(),
      imageWidth:firebase.firestore.FieldValue.delete(),
      imageHeight:firebase.firestore.FieldValue.delete(),
      duration:0,
      editedAt:firebase.firestore.FieldValue.serverTimestamp()
    });
    // Cache maintenance is best-effort; it must not turn a successful server delete into a UI error.
    try{
      var rows=readChatMessageCache(chatId),merged=Object.create(null);
      rows.forEach(function(row){
        if(row.id===messageId)merged[row.id]=Object.assign({},row,{
          text:LINI_DELETED_MESSAGE_MARKER,type:'deleted',imageUrl:'',images:[],audioUrl:'',videoUrl:'',fileName:'',duration:0
        });
        else merged[row.id]=row;
      });
      writeChatMessageCache(chatId,merged);
    }catch(cacheError){console.warn('Deleted message cache update failed:',cacheError);}
  };
  window.LINI_PUSH_GATEWAY_URL=window.LINI_PUSH_GATEWAY_URL||"https://script.google.com/macros/s/AKfycbzqd6x0N5ZVGuJlWV4_BkSkB70GbEKwUpSwtpZz0sVQisHnjJIfAkBjwn0fLIAkT66V/exec";
  window.liniNotifyPush=function(messageId,chatId){
    var current=window.liniAuth&&window.liniAuth.currentUser,endpoint=window.LINI_PUSH_GATEWAY_URL;
    if(!current||!endpoint||!messageId||!chatId)return Promise.resolve(false);
    var payload={chatId:chatId,messageId:messageId},attempt=0;
    function send(){
      if(!window.liniAuth||window.liniAuth.currentUser!==current)return Promise.resolve(false);
      attempt++;
      return current.getIdToken(attempt>1).then(function(idToken){
        return fetch(endpoint,{method:'POST',mode:'no-cors',cache:'no-store',headers:{'Content-Type':'text/plain;charset=utf-8'},body:JSON.stringify({idToken:idToken,chatId:payload.chatId,messageId:payload.messageId})});
      }).then(function(){
        // no-cors deliberately hides the Apps Script response. A resolved fetch
        // confirms only that the browser handed off the request, not FCM delivery.
        console.info('LINI push gateway request handed off:',{chatId:chatId,messageId:messageId,attempt:attempt});
        return true;
      }).catch(function(error){
        console.warn('LINI push gateway transport attempt failed:',attempt,error);
        if(attempt>=3)return false;
        return new Promise(function(resolve){setTimeout(resolve,attempt===1?700:1800);}).then(send);
      });
    }
    return send();
  };
  window.liniForwardMessage=async function(messageId,sourceChatId,targetChatId,sourceHint){
    if(!uid||!messageId||!sourceChatId||!targetChatId)throw new Error('Не удалось определить сообщение или чат.');
    if(sourceChatId===targetChatId)throw new Error('Выбери другой чат для пересылки.');
    var source=null;
    if(sourceHint&&sourceHint.messageId===messageId&&sourceHint.senderId&&
      (sourceHint.type==='text'||(sourceHint.type==='image'&&(sourceHint.imageUrl||(Array.isArray(sourceHint.images)&&sourceHint.images.length))))){
      source=sourceHint;
    }else{
      var sourceSnap=await messageCollectionFor(sourceChatId).doc(messageId).get();
      if(!sourceSnap.exists)throw new Error('Исходное сообщение не найдено.');
      source=sourceSnap.data()||{};
    }
    var type=source.type||'text';
    if(type==='text'&&typeof source.text!=='string')throw new Error('В сообщении нет текста.');
    if(type==='image'&&typeof source.imageUrl!=='string'&&!(Array.isArray(source.images)&&source.images.length))throw new Error('Не удалось получить фотографию.');
    if(type!=='text'&&type!=='image')throw new Error('Этот тип вложения пока нельзя переслать.');
    var isSaved=targetChatId===SAVED_CHAT_ID,targetRef=db.collection('chats').doc(targetChatId),targetData=null;
    if(isSaved){await ensureSavedChatDocument();}
    else{var targetSnap=await targetRef.get();if(!targetSnap.exists)throw new Error('Чат-получатель не найден.');targetData=targetSnap.data()||{};var members=targetData.participants||[];if(members.indexOf(uid)===-1)throw new Error('Нет доступа к этому чату.');}
    var originalSenderId=source.senderId||'',originalSenderProfile=profileCache[originalSenderId]||contactProfileCache[originalSenderId]||{};
    var originalSenderName=originalSenderId===uid?'Вы':(originalSenderProfile.displayName||originalSenderProfile.username||(originalSenderId===activeOther?el('chatTitle').textContent:'Собеседник'));
    var payload={senderId:uid,type:type,createdAt:firebase.firestore.FieldValue.serverTimestamp(),forwardedFrom:{senderId:originalSenderId,senderName:originalSenderName,label:'Пересланное сообщение'}};
    if(type==='text')payload.text=source.text;
    if(type==='image'){
      var forwardedImages=Array.isArray(source.images)?source.images.filter(function(item){return item&&typeof item.url==='string';}).slice(0,12):[];
      if(!forwardedImages.length&&source.imageUrl)forwardedImages=[{url:source.imageUrl,width:Number(source.imageWidth)||0,height:Number(source.imageHeight)||0,fileName:source.fileName||'photo'}];
      payload.imageUrl=source.imageUrl||forwardedImages[0].url;payload.fileName=source.fileName||forwardedImages[0].fileName||'photo';
      if(forwardedImages.length>1)payload.images=forwardedImages;
      if(Number(source.imageWidth)>0&&Number(source.imageHeight)>0){payload.imageWidth=Number(source.imageWidth);payload.imageHeight=Number(source.imageHeight);}
      else if(Number(forwardedImages[0].width)>0&&Number(forwardedImages[0].height)>0){payload.imageWidth=Number(forwardedImages[0].width);payload.imageHeight=Number(forwardedImages[0].height);}
    }
    var messageRef=messageCollectionFor(targetChatId).doc(),now=firebase.firestore.FieldValue.serverTimestamp();
    payload.createdAt=now;
    await messageRef.set(payload);
    var preview=type==='image'?'📷 Фото':source.text;
    if(!isSaved){
      var targetPatch={lastMessage:preview,lastSenderId:uid,lastSenderName:(window.liniCurrentProfileData||{}).displayName||(window.liniCurrentProfileData||{}).username||'Участник',updatedAt:now,lastMessageAt:now};
      Object.assign(targetPatch,window.liniBuildUnreadCountsPatch?window.liniBuildUnreadCountsPatch(targetData.participants||[],uid):{});
      targetRef.update(targetPatch).catch(function(metaError){console.warn('LINI forwarded-message preview update failed:',metaError);});
      window.liniNotifyPush(messageRef.id,targetChatId);
    }
    if(window.liniScheduleMirrorRewardSync)window.liniScheduleMirrorRewardSync();
    return true;
  };
  window.sendMessage=async function(){
    var input=el('messageInput'),text=input.value.trim(),pending=window.liniPendingVideoFile;
    var sendButton=document.querySelector('#chatScreen .send');
    var chatScreen=el('chatScreen'),keepKeyboard=document.activeElement===input||!!(chatScreen&&chatScreen.classList.contains('keyboard-open'));
    if(window.__liniSendingMessage)return;
    if(pending&&activeChatId&&uid){
      window.__liniSendingMessage=true;
      if(text){input.value='';if(window.liniSyncComposer)window.liniSyncComposer();}
      if(keepKeyboard)input.focus({preventScroll:true});
      if(sendButton){sendButton.disabled=true;sendButton.textContent='…';}
      try{await window.liniSendVideoFile(pending.file,pending.trim,text);window.liniClearPendingVideo();input.focus({preventScroll:true});}
      catch(e){if(window.liniRecoverAfterSendError)window.liniRecoverAfterSendError(e,'video-send');if(text&&!input.value){input.value=text;if(window.liniSyncComposer)window.liniSyncComposer();}alert('Не удалось отправить видео: '+(e.message||'Проверь подключение.'));}
      finally{window.__liniSendingMessage=false;if(sendButton){sendButton.disabled=false;sendButton.textContent='↗';}}
      return;
    }
    if(!text)return;
    if(!activeChatId||!uid||!db||window.liniOfflineMode){alert('Чат ещё не подключён к серверу. Подожди восстановления соединения и повтори отправку.');return;}
    var sentChatId=activeChatId,isSaved=sentChatId===SAVED_CHAT_ID,sentDb=db,sentUid=uid;if(window.liniPerfMark)window.liniPerfMark('text-message-send-start');
    window.__liniSendingMessage=true;
    input.value='';
    if(window.liniSyncComposer)window.liniSyncComposer();
    if(keepKeyboard)input.focus({preventScroll:true});
    if(sendButton){sendButton.disabled=true;sendButton.textContent='…';}
    var messagePersisted=false,optimisticBubble=null,messageRef=null;
    try{
      stopTyping(sentChatId,true);
      if(isSaved)await ensureSavedChatDocument();
      if(uid!==sentUid||db!==sentDb)throw new Error('Аккаунт изменился во время отправки. Повтори отправку.');
      var chatRef=isSaved?null:sentDb.collection('chats').doc(sentChatId),messageRef=sentDb.collection('chats').doc(sentChatId).collection('messages').doc();
      var now=firebase.firestore.FieldValue.serverTimestamp();
      var payload={senderId:sentUid,text:text,type:'text',createdAt:now,clientMessageId:messageRef.id},replySnapshot=pendingReply;
      if(replySnapshot)payload.replyTo={messageId:replySnapshot.messageId,senderId:replySnapshot.senderId,senderName:replySnapshot.senderName,type:replySnapshot.type,text:replySnapshot.text};
      if(!isSaved){
        var ownProfile=window.liniCurrentProfileData||{},ownPrivacy=ownProfile.privacy||{},ownAvatar=ownPrivacy.profileVisibility==='nobody'||ownPrivacy.profilePhoto==='nobody'?'':String(ownProfile.photoUrl||ownProfile.avatarUrl||ownProfile.photoURL||''),ownPreview={displayName:ownProfile.displayName||ownProfile.username||'Участник',username:ownProfile.username||'',photoUrl:ownAvatar,avatarUrl:ownAvatar,avatarKey:ownProfile.avatarKey||''};
        var chatPatch={lastMessage:text,lastSenderId:sentUid,lastSenderName:ownPreview.displayName,updatedAt:now,lastMessageAt:now};
        chatPatch['participantsPreview.'+sentUid]=ownPreview;
        chatPatch['typing.'+sentUid]=false;chatPatch['typingAt.'+sentUid]=now;
        var activeMembers=(activeChatState&&activeChatState.participants)||((chatRows.find(function(r){return r.id===sentChatId;})||{}).data||{}).participants||[];
        Object.assign(chatPatch,window.liniBuildUnreadCountsPatch?window.liniBuildUnreadCountsPatch(activeMembers,sentUid):{});
      }
      var optimisticAt=Date.now(),optimisticData=Object.assign({},payload,{_liniPendingSend:true,createdAt:{toDate:function(){return new Date(optimisticAt);},toMillis:function(){return optimisticAt;}}});
      var optimisticBubble=buildChatMessageBubble({id:messageRef.id,data:function(){return optimisticData;}});
      if(optimisticBubble){
        optimisticBubble.style.opacity='0.72';
        optimisticBubble.dataset.liniPending='1';
        var optimisticStatus=optimisticBubble.querySelector('.message-status');
        if(optimisticStatus){optimisticStatus.classList.remove('is-empty','is-error','is-network-wait','is-read');optimisticStatus.classList.add('is-pending');optimisticStatus.style.visibility='visible';optimisticStatus.innerHTML='<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="5.6"/><path d="M8 4.7V8l2.2 1.4"/></svg>';optimisticStatus.title='Отправляется';optimisticStatus.setAttribute('aria-label','Отправляется');}
        messageBubbleMap[messageRef.id]=optimisticBubble;
        el('messages').appendChild(optimisticBubble);
        if(window.liniPerfMark)window.liniPerfMark('text-message-optimistic-render');
        if(window.liniScrollLatest)window.liniScrollLatest();
      }
      function finishPersistedMessage(lateAck){
        if(messagePersisted)return;
        messagePersisted=true;
        if(optimisticBubble&&optimisticBubble.isConnected){optimisticBubble.style.opacity='';delete optimisticBubble.dataset.liniPending;var pendingStatus=optimisticBubble.querySelector('.message-status');if(pendingStatus){pendingStatus.classList.remove('is-pending','is-error','is-network-wait');var retryControl=optimisticBubble.querySelector('.lini-retry-send');if(retryControl)retryControl.remove();if(isSaved){pendingStatus.classList.add('is-empty');pendingStatus.innerHTML='';pendingStatus.style.visibility='hidden';pendingStatus.removeAttribute('title');pendingStatus.removeAttribute('aria-label');}else{pendingStatus.classList.remove('is-empty');pendingStatus.style.visibility='visible';applyReceiptStatus(pendingStatus,Number(optimisticBubble.dataset.createdAtMs||optimisticAt),activeReceiptCache);}}}
        // The message is already server-acknowledged. Update chat preview independently
        // so preview latency cannot delay message delivery or the next send.
        queueChatPreviewUpdate();
        if(window.liniSyncComposer)window.liniSyncComposer();
        if(replySnapshot&&pendingReply===replySnapshot){pendingReply=null;replyPreview();}
        if(!isSaved&&window.liniNotifyPush&&window.liniAuth&&window.liniAuth.currentUser&&window.liniAuth.currentUser.uid===sentUid)window.liniNotifyPush(messageRef.id,sentChatId);
        if(uid===sentUid&&window.liniScheduleMirrorRewardSync)window.liniScheduleMirrorRewardSync();

      }
      function setPendingDeliveryIcon(label){
        if(!optimisticBubble||!optimisticBubble.isConnected)return;
        var small=optimisticBubble.querySelector(':scope > small');
        if(!small)return;
        var status=small.querySelector('.message-status');
        if(!status){status=document.createElement('span');status.className='message-status';small.appendChild(status);}
        status.classList.remove('is-error','is-empty','is-network-wait');
        status.classList.add('is-pending');
        status.style.visibility='visible';
        status.innerHTML='<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="5.6"/><path d="M8 4.7V8l2.2 1.4"/></svg>';
        status.title=label||'Отправляется';
        status.setAttribute('aria-label',label||'Отправляется');
      }
      function showMessageSendError(error){
        if(messagePersisted||!optimisticBubble||!optimisticBubble.isConnected)return;
        optimisticBubble.style.opacity='';
        delete optimisticBubble.dataset.liniPending;
        var small=optimisticBubble.querySelector(':scope > small');
        if(!small)return;
        var status=small.querySelector('.message-status');
        if(!status){status=document.createElement('span');status.className='message-status';small.appendChild(status);}
        status.classList.remove('is-pending','is-empty','is-network-wait');
        status.classList.add('is-error');
        status.style.visibility='visible';
        status.innerHTML='<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2.2v7M8 12.1v1.7"/></svg>';
        var timeoutNotice=error&&error.code==='lini/send-ack-timeout'?'Сервер не подтвердил отправку за 30 секунд':'Не отправлено';
        status.title=timeoutNotice;
        status.setAttribute('aria-label',timeoutNotice);
        var retryButton=small.querySelector('.lini-retry-send');
        if(!retryButton){
          retryButton=document.createElement('button');
          retryButton.type='button';
          retryButton.className='lini-retry-send';
          retryButton.textContent='Повторить';
          retryButton.setAttribute('aria-label','Повторить отправку сообщения');
          retryButton.addEventListener('click',function(event){
            event.preventDefault();event.stopPropagation();
            if(messagePersisted)return;
            retryButton.disabled=true;
            retryButton.textContent='…';
            setPendingDeliveryIcon('Повторная отправка');
            Promise.resolve(sentDb.enableNetwork()).catch(function(){})
              .then(function(){return commitMessageWrite();})
              .then(function(){finishPersistedMessage(true);})
              .catch(function(retryError){retryButton.disabled=false;retryButton.textContent='Повторить';showMessageSendError(retryError);});
          });
          small.appendChild(retryButton);
        }else{
          retryButton.disabled=false;
          retryButton.textContent='Повторить';
        }
      }
      function handleDelayedMessageFailure(error){
        if(messagePersisted)return;
        console.warn('LINI delayed message write failed:',error);if(uid===sentUid&&db===sentDb&&window.liniRecoverAfterSendError)window.liniRecoverAfterSendError(error,'delayed-message-send');
        var sameChatActive=activeChatId===sentChatId&&uid===sentUid&&db===sentDb;
        if(sameChatActive&&replySnapshot&&!pendingReply){pendingReply=replySnapshot;replyPreview();}
        /* Keep the message in place and retry against the same Firestore document ID. */
        showMessageSendError(error);
      }
      // Firestore may keep a write pending while a mobile connection is unavailable.
      // Release the composer after 8 seconds, but keep the same write and message ID alive.
      function isRetryableTextWriteError(error){
        var code=String(error&&error.code||'').toLowerCase();
        return ['unavailable','deadline-exceeded','network-request-failed','cancelled','unknown','aborted','internal'].indexOf(code)>=0;
      }
      function commitMessageWrite(){
        // Persist the message independently. A slow chat-preview update must never
        // hold the message itself or the sender's composer hostage.
        return messageRef.set(payload);
      }
      function queueChatPreviewUpdate(){
        if(isSaved||!chatRef||!chatPatch)return;
        var queues=window.__liniChatPreviewWriteQueues||(window.__liniChatPreviewWriteQueues=Object.create(null));
        var previous=queues[sentChatId]||Promise.resolve();
        var task=previous.catch(function(){}).then(function(){return chatRef.update(chatPatch);}).catch(function(firstError){
          console.warn('LINI chat preview update delayed; retrying separately from message delivery:',firstError);
          return Promise.resolve(sentDb.enableNetwork()).catch(function(){}).then(function(){return new Promise(function(resolve){setTimeout(resolve,900);});}).then(function(){return chatRef.update(chatPatch);});
        }).catch(function(error){console.error('LINI message saved but chat preview update failed:',error);});
        queues[sentChatId]=task;
        task.finally(function(){if(queues[sentChatId]===task)delete queues[sentChatId];});
      }
      function persistTextMessageWithRetry(){
        var delays=[650,1500],attempt=0;
        function write(){
          if(uid!==sentUid||db!==sentDb)return Promise.reject(new Error('Аккаунт изменился во время отправки. Повтори отправку.'));
          return commitMessageWrite().then(function(){
            if(window.liniPerfMark)window.liniPerfMark('text-message-server-ack');
            return {ok:true};
          }).catch(function(error){
            if(!isRetryableTextWriteError(error)||attempt>=delays.length)return {ok:false,error:error};
            var delay=delays[attempt++];
            console.warn('LINI text message write failed temporarily; retrying same message ID:',error&&error.code||error);
            if(window.liniRecoverAfterSendError)window.liniRecoverAfterSendError(error,'text-message-retry');
            return Promise.resolve(sentDb.enableNetwork()).catch(function(){})
              .then(function(){return new Promise(function(resolve){setTimeout(resolve,delay);});})
              .then(write);
          });
        }
        return write();
      }
      var writeOutcomePromise=persistTextMessageWithRetry();
      // The message is already rendered and queued in Firestore locally.
      // Release the composer immediately; handle server acknowledgement in background.
      if(replySnapshot&&pendingReply===replySnapshot){pendingReply=null;replyPreview();}
      var waitingWriteTimer=setTimeout(function(){
        if(!messagePersisted&&optimisticBubble&&optimisticBubble.isConnected){
          var waitingStatus=optimisticBubble.querySelector('.message-status');
          if(waitingStatus){waitingStatus.classList.add('is-network-wait');waitingStatus.title='Ожидает сеть';waitingStatus.setAttribute('aria-label','Ожидает сеть');}
        }
      },8000);
      /* Firestore may keep an offline write pending instead of rejecting it.
         After 30 seconds, expose a same-ID retry without creating a duplicate message. */
      var deliveryAckTimeout=setTimeout(function(){
        if(!messagePersisted&&optimisticBubble&&optimisticBubble.isConnected){
          showMessageSendError({code:'lini/send-ack-timeout',message:'Сервер не подтвердил отправку за 30 секунд.'});
        }
      },30000);
      writeOutcomePromise.then(function(result){
        clearTimeout(waitingWriteTimer);clearTimeout(deliveryAckTimeout);
        if(result&&result.ok)finishPersistedMessage(true);
        else handleDelayedMessageFailure(result&&result.error||new Error('Не удалось подтвердить отправку.'));
      }).catch(function(error){
        clearTimeout(waitingWriteTimer);clearTimeout(deliveryAckTimeout);
        handleDelayedMessageFailure(error);
      });
      return;
    }catch(e){
      console.error('LINI message send failed:',e);if(uid===sentUid&&db===sentDb&&window.liniRecoverAfterSendError)window.liniRecoverAfterSendError(e,'message-send');
      if(!messagePersisted){
        var sameChatAfterFailure=activeChatId===sentChatId&&uid===sentUid&&db===sentDb,restoredText=false;
        if(optimisticBubble&&optimisticBubble.isConnected){
          if(!input.value.trim()&&sameChatAfterFailure){
            optimisticBubble.remove();
            if(messageRef&&messageBubbleMap[messageRef.id]===optimisticBubble)delete messageBubbleMap[messageRef.id];
            input.value=text;restoredText=true;
          }else{
            optimisticBubble.style.opacity='';
            delete optimisticBubble.dataset.liniPending;
            var failedPendingMeta=optimisticBubble.querySelector('.lini-pending-delivery');
            if(failedPendingMeta)failedPendingMeta.textContent=' · не отправлено';
          }
        }else if(!input.value.trim()&&sameChatAfterFailure){
          input.value=text;restoredText=true;
        }
        if(restoredText&&window.liniSyncComposer)window.liniSyncComposer();
        if(sameChatAfterFailure)alert('Сообщение не отправлено: '+(e&&e.message?e.message:'нет ответа от сервера')+(e&&e.code?' ['+e.code+']':'')+'. Текст восстановлен или сохранён в диалоге.');
      }else{
        if(optimisticBubble&&optimisticBubble.isConnected){optimisticBubble.style.opacity='';delete optimisticBubble.dataset.liniPending;var pendingMetaAfterSave=optimisticBubble.querySelector('.lini-pending-delivery');if(pendingMetaAfterSave)pendingMetaAfterSave.remove();}
        console.warn('LINI message was saved; a secondary update failed:',e);
      }
    }finally{
      window.__liniSendingMessage=false;
      if(sendButton){sendButton.disabled=false;sendButton.textContent='↗';}
    }
  };
  window.sendPhoto=function(picker){alert('Отправка фотографий подключается отдельно. Сейчас работают текстовые сообщения.');picker.value='';};
  var selectedPerson=null;
  window.liniOpenPersonProfile=function(person){
    selectedPerson=person;
    person.isContact=!!contactIds[person.id];
    var old=document.getElementById('liniPersonDialog');if(old)old.remove();
    var overlay=document.createElement('div');overlay.className='lini-dialog-backdrop';overlay.id='liniPersonDialog';
    /* The public profile is mounted on body; inherit the active LINI theme. */
    var themeRoot=document.querySelector('.app');if(themeRoot){var themeStyle=getComputedStyle(themeRoot);['--paper','--ink','--muted','--line','--lime','--surface','--sheet'].forEach(function(token){var value=themeStyle.getPropertyValue(token);if(value)overlay.style.setProperty(token,value.trim());});}
    var initial=(person.name||'?').trim().charAt(0).toUpperCase();
    overlay.innerHTML='<section class="lini-dialog" role="dialog" aria-modal="true"><div class="lini-dialog-grabber"></div><div class="lini-dialog-kicker">LINI / ПРОФИЛЬ</div><div class="lini-person-head"><div class="profile-avatar-wrap lini-person-avatar-wrap"><div class="avatar a1">'+initial+'</div><div><div class="lini-person-name"></div><div class="lini-person-nick"></div></div></div></div><button class="lini-person-action lini-person-rewards-trigger" type="button" data-open-rewards disabled><span class="action-icon">✦</span><span class="lini-person-rewards-label">Награды · загружаем…</span><span class="lini-person-rewards-count"></span></button><button class="lini-person-action" data-act="write"><span class="action-icon">↗</span>Написать</button><button class="lini-person-action" data-act="contact"><span class="action-icon">＋</span><span class="contact-action-label">Добавить в контакты</span></button><button class="lini-person-action danger" data-act="block"><span class="action-icon">⊘</span>Заблокировать</button><div class="lini-dialog-note">Блокировка должна также ограничивать отправку сообщений на уровне правил Firestore.</div></section>';
    var contactLabel=overlay.querySelector('.contact-action-label');if(contactLabel)contactLabel.textContent=person.isContact?'Удалить из контактов':'Добавить в контакты';var contactIcon=overlay.querySelector('[data-act="contact"] .action-icon');if(contactIcon)contactIcon.textContent=person.isContact?'×':'＋';
    overlay.querySelector('.lini-person-name').textContent=person.name||'Пользователь';
    var personNick=overlay.querySelector('.lini-person-nick');if(person.role==='creator'){personNick.classList.add('lini-creator-label');personNick.textContent='Создатель LINI';var verified=document.createElement('span');verified.className='lini-creator-check';verified.setAttribute('aria-label','Подтверждённый создатель');verified.innerHTML='<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2.2 6.1 4.8 8.5 9.8 3.6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';personNick.appendChild(verified);}else{personNick.textContent=person.username?'@'+person.username:'Участник LINI';}var personAvatar=overlay.querySelector('.lini-person-head .avatar');paintAvatar(personAvatar,person.avatarUrl,person.name);var personRewardButton=overlay.querySelector('[data-open-rewards]');if(personRewardButton){db.collection('publicProfiles').doc(person.id).get().then(function(snap){var data=snap.exists?snap.data()||{}:{};personRewardButton._liniRewardData=data;var count=Array.isArray(data.mirrorUnlockedAwards)?data.mirrorUnlockedAwards.length:0;personRewardButton.querySelector('.lini-person-rewards-label').textContent='Награды';personRewardButton.querySelector('.lini-person-rewards-count').textContent=count;personRewardButton.disabled=false;if(window.liniApplyPublicRewardStyle)window.liniApplyPublicRewardStyle(overlay,data);}).catch(function(){personRewardButton.querySelector('.lini-person-rewards-label').textContent='Награды недоступны';});}
    overlay.addEventListener('click',async function(e){
      if(e.target===overlay){overlay.remove();return;}
      var rewardsBtn=e.target.closest('[data-open-rewards]');if(rewardsBtn&&!rewardsBtn.disabled){window.liniOpenRewardsSheet(rewardsBtn._liniRewardData||{},'Награды пользователя');return;}
      var btn=e.target.closest('[data-act]');if(!btn)return;
      if(btn.dataset.act==='write'){overlay.remove();if(person.chatId)openRealChat(person.chatId,person.id,person.name);else createOrOpenChat(person.id,person.name);return;}
      btn.disabled=true;
      try{
        if(btn.dataset.act==='contact'){
          var contactRef=db.collection('users').doc(uid).collection('contacts').doc(person.id);
          if(contactIds[person.id]){await contactRef.delete();delete contactIds[person.id];person.isContact=false;}else{await contactRef.set({uid:person.id,createdAt:firebase.firestore.FieldValue.serverTimestamp()});contactIds[person.id]=true;person.isContact=true;}renderPeople();
          var label=overlay.querySelector('.contact-action-label');if(label)label.textContent=person.isContact?'Удалить из контактов':'Добавить в контакты';
          var icon=overlay.querySelector('[data-act="contact"] .action-icon');if(icon)icon.textContent=person.isContact?'×':'＋';
          btn.disabled=false;return;
        }else if(btn.dataset.act==='block'){
          await db.collection('users').doc(uid).collection('blockedUsers').doc(person.id).set({uid:person.id,createdAt:firebase.firestore.FieldValue.serverTimestamp()});
        }
        overlay.remove();
        if(btn.dataset.act==='block'&&activeOther===person.id)window.closeChat();
        watchChats();
      }catch(err){btn.disabled=false;var note=overlay.querySelector('.lini-dialog-note');note.classList.add('is-error');note.setAttribute('role','alert');note.textContent=btn.dataset.act==='contact'?'Не удалось изменить контакты. Firebase пока запрещает эту операцию: '+err.message:'Не удалось выполнить действие: '+err.message;}
    });
    document.body.appendChild(overlay);
    liniEnablePersonSheetSwipe(overlay);
  };
  function liniEnablePersonSheetSwipe(overlay){
    var panel=overlay.querySelector('.lini-dialog'),handle=overlay.querySelector('.lini-dialog-grabber'),head=overlay.querySelector('.lini-person-head');
    if(!panel||!handle)return;
    var startY=0,startX=0,lastY=0,dragging=false,armed=false;
    function start(e){if(!e.touches||e.touches.length!==1)return;var t=e.touches[0];startY=lastY=t.clientY;startX=t.clientX;dragging=true;armed=false;panel.style.transition='none';}
    function move(e){if(!dragging||!e.touches||e.touches.length!==1)return;var t=e.touches[0],dy=t.clientY-startY,dx=t.clientX-startX;if(dy<0||Math.abs(dx)>Math.abs(dy)*1.15)return;if(dy>7)armed=true;if(!armed)return;lastY=t.clientY;panel.style.transform='translate3d(0,'+Math.max(0,dy)+'px,0)';if(e.cancelable)e.preventDefault();}
    function finish(){if(!dragging)return;dragging=false;var distance=armed?Math.max(0,lastY-startY):0;panel.style.transition='transform .22s ease';if(distance>85){panel.style.transform='translate3d(0,120%,0)';overlay.style.transition='opacity .18s ease';overlay.style.opacity='0';setTimeout(function(){overlay.remove();},180);}else{panel.style.transform='';setTimeout(function(){panel.style.transition='';},230);}armed=false;}
    [handle,head].filter(Boolean).forEach(function(zone){zone.style.touchAction='pan-y';zone.addEventListener('touchstart',start,{passive:true});zone.addEventListener('touchmove',move,{passive:false});zone.addEventListener('touchend',finish,{passive:true});zone.addEventListener('touchcancel',finish,{passive:true});});
  }
  window.liniShowCurrentPersonProfile=function(){
    if(activeChatId&&activeOther)db.collection('publicProfiles').doc(activeOther).get().then(function(snap){var d=snap.exists?snap.data():{};window.liniOpenPersonProfile({chatId:activeChatId,id:activeOther,name:d.displayName||'Пользователь',username:d.username||'',avatarUrl:d.avatarUrl||d.avatarKey||'',role:d.role||''});}).catch(function(err){alert('Не удалось открыть профиль: '+err.message);});
  };
  window.closeChat=(function(){
    var closing=false,closeTimer=0;
    function parseTranslateX(value){
      if(!value||value==='none')return 0;
      var m=value.match(/^matrix\(([^)]+)\)$/);
      if(m){var p=m[1].split(',');return Number(p[4])||0;}
      m=value.match(/^matrix3d\(([^)]+)\)$/);
      if(m){var q=m[1].split(',');return Number(q[12])||0;}
      m=value.match(/translate3d\(\s*(-?[\d.]+)px/i);
      return m?Number(m[1])||0:0;
    }
    function clearMotion(screen,app){
      ['transform','transition','border-radius','box-shadow','will-change'].forEach(function(prop){screen.style.removeProperty(prop);});
      var underlay=app.querySelector(':scope > .screen.active:not(#chatScreen)');
      if(underlay)['transform','transition','will-change'].forEach(function(prop){underlay.style.removeProperty(prop);});
      var top=app.querySelector(':scope > .top'),bottom=app.querySelector(':scope > .bottom');
      [top,bottom].forEach(function(node){
        if(!node)return;
        ['transform','transition','opacity','translate','will-change'].forEach(function(prop){node.style.removeProperty(prop);});
      });
      screen.style.pointerEvents='';
      delete screen.dataset.closing;
      app.classList.remove('lini-chat-peeking');
    }
    function finish(screen,app,handler){
      if(!closing)return;
      closing=false;
      clearTimeout(closeTimer);
      if(handler)screen.removeEventListener('transitionend',handler);
      try{if(window.liniCloseChatState)window.liniCloseChatState();}catch(err){console.warn('Chat cleanup:',err);}
      activeChatId=null;activeOther=null;window.liniActiveChatId=null;
      delete screen.dataset.chatId;
      clearMotion(screen,app);
      screen.classList.remove('active','lini-chat-exit','has-pinned-message');
      app.classList.remove('chat-open','lini-chat-peeking');
      document.body.classList.remove('lini-chat-underlay');
      var origin=window.liniChatOriginScroll;
      if(origin){
        var originScreen=document.getElementById(origin.id);
        if(originScreen&&originScreen.classList.contains('active')){
          originScreen.scrollTop=origin.top;
          originScreen.scrollLeft=origin.left;
          if(window.liniScreenScrollState)window.liniScreenScrollState[origin.id]={top:origin.top,left:origin.left};
        }
        window.liniChatOriginScroll=null;
      }
      document.activeElement&&document.activeElement.blur();
    }
    return function(options){
      options=options||{};
      var screen=el('chatScreen'),app=document.querySelector('.app');
      if(closing||!screen.classList.contains('active'))return;
      closing=true;screen.dataset.closing='1';
      try{stopTyping(activeChatId);}catch(err){}
      var width=screen.getBoundingClientRect().width||window.innerWidth||430;
      // Reveal the originating tab with a restrained parallax movement.
      var underlay=app.querySelector(':scope > .screen.active:not(#chatScreen)');
      var currentX=parseTranslateX(getComputedStyle(screen).transform);
      var reduced=window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      var speed=Math.max(0,Math.min(1.35,Number(options.velocity)||0));
      var progress=Math.max(0,Math.min(1,currentX/width));
      var remaining=Math.max(0,1-progress);
      var remainingPx=Math.max(0,width-currentX);
      var duration=reduced?1:(options.fromGesture?Math.max(260,Math.min(520,remainingPx/Math.max(.75,speed*1.35))):300);
      app.classList.add('lini-chat-peeking');
      screen.style.pointerEvents='none';
      screen.style.setProperty('will-change','transform');

      if(underlay){
        underlay.style.setProperty('will-change','transform');
        if(!options.fromGesture){
          underlay.style.setProperty('transition','none','important');
          underlay.style.setProperty('transform','translate3d(-16%,0,0)','important');
        }
      }
      /* One layout flush is enough for both layers. Avoid a second forced layout
         during the close transition, which can stall Safari on older iPhones. */
      screen.getBoundingClientRect();
      screen.style.setProperty('transition','transform '+duration+'ms cubic-bezier(.35,.55,.25,1)','important');
      if(underlay){
        underlay.style.setProperty('transition','transform '+duration+'ms cubic-bezier(.35,.55,.25,1)','important');
        underlay.style.setProperty('transform','translate3d(0,0,0)','important');
      }
      var dock=app.querySelector(':scope > .bottom');
      if(dock){dock.style.setProperty('transition','opacity '+duration+'ms ease','important');dock.style.setProperty('opacity','1','important');}
      screen.style.setProperty('transform','translate3d('+(Math.ceil(width)+3)+'px,0,0)','important');
      var handler=function(event){
        if(event.target!==screen||event.propertyName!=='transform')return;
        finish(screen,app,handler);
      };
      screen.addEventListener('transitionend',handler);
      closeTimer=setTimeout(function(){finish(screen,app,handler);},duration+130);
    };
  })();
})();
