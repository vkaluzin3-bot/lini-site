(function(){
  var CLOUD_NAME='owjeof9n',UPLOAD_PRESET='lini_uploads';
  var recorder=null,stream=null,chunks=[],startedAt=0,recordTimer=null,autoStopTimer=null,busy=false;
  var recordingState='idle',pendingBlob=null,pendingDuration=0,previewAudio=null,previewUrl=null;
  var audioContext=null,analyser=null,sourceNode=null,gainNode=null,recordingDestination=null,waveBars=[],visualizerData=null,discardRequested=false,requestGeneration=0;
  var button=document.getElementById('voiceRecordButton');
  var composer=document.querySelector('#chatScreen .composer');
  var panel=null;

  function formatTime(seconds){
    var sec=Math.max(0,Math.floor(Number(seconds)||0));
    return String(Math.floor(sec/60)).padStart(2,'0')+':'+String(sec%60).padStart(2,'0');
  }
  function stopTracks(){
    if(stream){stream.getTracks().forEach(function(track){try{track.stop();}catch(e){}});stream=null;}
    if(recordingDestination){recordingDestination.stream.getTracks().forEach(function(track){try{track.stop();}catch(e){}});recordingDestination=null;}
  }
  function setButton(recording){
    if(!button)return;
    button.classList.toggle('is-recording',!!recording);
    button.setAttribute('aria-label',recording?'Идёт запись голосового сообщения':'Записать голосовое сообщение');
    button.setAttribute('aria-pressed',recording?'true':'false');
  }
  function icon(name){
    var icons={
      trash:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 7h15M9 7V4.8h6V7m-8.5 0 .8 12.2h9.4L17.5 7M10 10.5v5.5m4-5.5v5.5"/></svg>',
      stop:'<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="7.5" y="7.5" width="9" height="9" rx="2.1" fill="currentColor" stroke="none"/></svg>',
      send:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12 20 4l-6 16-2.7-6.3L4 12Z"/><path d="m11.3 13.7 4.2-4.2"/></svg>',
      play:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.8v12.4c0 .8.9 1.3 1.6.8l9-6.2a1 1 0 0 0 0-1.6l-9-6.2c-.7-.5-1.6 0-1.6.8Z" fill="currentColor" stroke="none"/></svg>',
      pause:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5.5h3.5v13H7zm6.5 0H17v13h-3.5z" fill="currentColor" stroke="none"/></svg>'
    };
    return icons[name]||'';
  }
  function makePanel(){
    if(panel||!composer)return panel;
    panel=document.createElement('div');
    panel.className='lini-voice-panel';
    panel.innerHTML='<button class="lini-voice-cancel" type="button" data-voice-action="cancel" aria-label="Удалить запись">'+icon('trash')+'</button>'+
      '<div class="lini-voice-main"><span class="lini-voice-live-dot"></span>'+
      '<button class="lini-voice-play" type="button" data-voice-action="play" aria-label="Прослушать запись">'+icon('play')+'</button>'+
      '<span class="lini-voice-timer">00:00</span><div class="lini-voice-wave" aria-hidden="true"></div><span class="lini-voice-total">00:00</span></div>'+
      '<button class="lini-voice-primary" type="button" data-voice-action="primary" aria-label="Остановить запись">'+icon('stop')+'</button>';
    composer.appendChild(panel);
    panel.addEventListener('click',function(e){
      var action=e.target.closest('[data-voice-action]');
      if(!action||action.disabled)return;
      e.stopPropagation();
      var name=action.getAttribute('data-voice-action');
      if(name==='cancel')cancelVoice();
      else if(name==='primary'){
        if(recordingState==='recording')stopRecording();
        else if(recordingState==='preview')sendPending();
      }else if(name==='play')togglePreviewPlayback();
    });
    return panel;
  }
  function setPanelState(state){
    recordingState=state;
    var p=makePanel();if(!p)return;
    p.dataset.state=state;
    composer.classList.add('voice-mode');
    var primary=p.querySelector('.lini-voice-primary');
    var play=p.querySelector('.lini-voice-play');
    var cancel=p.querySelector('.lini-voice-cancel');
    if(state==='recording'){
      primary.innerHTML=icon('stop');primary.setAttribute('aria-label','Завершить запись');primary.disabled=false;
      cancel.disabled=false;play.style.display='none';
      p.querySelector('.lini-voice-timer').textContent='00:00';
      p.querySelector('.lini-voice-total').textContent='';
    }else if(state==='preview'){
      primary.innerHTML=icon('send');primary.setAttribute('aria-label','Отправить голосовое');primary.disabled=false;
      cancel.disabled=false;play.innerHTML=icon('play');play.setAttribute('aria-label','Прослушать запись');
      play.style.display='grid';
      p.querySelector('.lini-voice-timer').textContent='00:00';
      p.querySelector('.lini-voice-total').textContent=formatTime(Math.round(pendingDuration/1000));
    }else if(state==='uploading'){
      primary.innerHTML=icon('send');primary.setAttribute('aria-label','Отправка');primary.disabled=true;
      cancel.disabled=true;play.disabled=true;
      p.querySelector('.lini-voice-timer').textContent='Отправка';
      p.querySelector('.lini-voice-total').textContent='';
    }else if(state==='starting'){
      primary.innerHTML=icon('stop');primary.setAttribute('aria-label','Отменить запуск записи');primary.disabled=false;
      cancel.disabled=false;
      p.querySelector('.lini-voice-timer').textContent='Микрофон';
      p.querySelector('.lini-voice-total').textContent='';
    }
    if(state==='recording'||state==='starting')play.style.display='none';
  }
  function createWave(el,count,seed){
    el.innerHTML='';waveBars=[];
    for(var i=0;i<count;i++){
      var bar=document.createElement('i');
      seed=(seed*1664525+1013904223)>>>0;
      bar.style.height=(5+(seed%15))+'px';
      el.appendChild(bar);waveBars.push(bar);
    }
  }
  function updateWave(progress,amplitude){
    if(!waveBars.length)return;
    var level=Math.max(0,Math.min(1,amplitude||0));
    waveBars.forEach(function(bar,index){
      var base=5+((index*7)%8),height=base;
      if(recordingState==='recording'){
        var variation=Math.abs(Math.sin((index+1)*1.71+Date.now()/175));
        height=5+Math.round(variation*(7+level*20));
      }else if(recordingState==='preview'){
        height=5+((index*7)%12);
        bar.classList.toggle('is-played',index/waveBars.length<(progress||0));
      }
      bar.style.height=height+'px';
    });
  }
  async function prepareRecordingAudio(){
    var AudioCtx=window.AudioContext||window.webkitAudioContext;
    if(!AudioCtx||!stream)return stream;
    try{
      audioContext=new AudioCtx();
      sourceNode=audioContext.createMediaStreamSource(stream);
      analyser=audioContext.createAnalyser();analyser.fftSize=256;
      visualizerData=new Uint8Array(analyser.fftSize);
      gainNode=audioContext.createGain();
      gainNode.gain.value=1.22;
      recordingDestination=audioContext.createMediaStreamDestination();
      sourceNode.connect(analyser);
      sourceNode.connect(gainNode);
      gainNode.connect(recordingDestination);
      if(audioContext.state==='suspended')await audioContext.resume();
      return recordingDestination.stream;
    }catch(e){
      stopVisualizer();
      return stream;
    }
  }
  function startVisualizer(){
    createWave(panel.querySelector('.lini-voice-wave'),34,Math.floor(Date.now()/13));
  }
  function readAmplitude(){
    if(!analyser||!visualizerData)return 0;
    analyser.getByteTimeDomainData(visualizerData);
    var sum=0;
    for(var i=0;i<visualizerData.length;i++){var value=(visualizerData[i]-128)/128;sum+=value*value;}
    return Math.min(1,Math.sqrt(sum/visualizerData.length)*3.2);
  }
  function stopVisualizer(){
    try{if(sourceNode)sourceNode.disconnect();}catch(e){}
    sourceNode=null;analyser=null;visualizerData=null;gainNode=null;
    if(audioContext){var ctx=audioContext;audioContext=null;ctx.close().catch(function(){});}
  }
  function clearTimers(){
    if(recordTimer){clearInterval(recordTimer);recordTimer=null;}
    if(autoStopTimer){clearTimeout(autoStopTimer);autoStopTimer=null;}
  }
  function tickRecording(){
    var elapsed=Date.now()-startedAt;
    pendingDuration=elapsed;
    if(panel){
      panel.querySelector('.lini-voice-timer').textContent=formatTime(Math.floor(elapsed/1000));
      panel.querySelector('.lini-voice-total').textContent='';
    }
    updateWave(0,readAmplitude());
  }
  async function uploadAudio(blob){
    if(typeof window.liniUploadCloudinaryMedia!=='function')throw new Error('Сервис отправки голосовых пока недоступен.');
    return window.liniUploadCloudinaryMedia(blob,'lini-voice.'+(blob.type.indexOf('mp4')!==-1?'m4a':'webm'),'video',null,120000);
  }
  async function sendBlob(blob,duration){
    var chatId=window.liniGetActiveChatId&&window.liniGetActiveChatId(),user=window.liniAuth&&window.liniAuth.currentUser,db=window.liniDb;
    var chatStateSnapshot=(window.liniGetActiveChatState&&window.liniGetActiveChatState())||{};
    if(!chatId||!user||!db)throw new Error('Открой диалог и войди в аккаунт.');
    if(blob.size>20*1024*1024)throw new Error('Запись слишком большая. Максимум 20 МБ.');
    var placeholder=document.createElement('div');placeholder.className='bubble mine voice-message';
    var note=document.createElement('small');note.textContent='Отправляем голосовое…';placeholder.appendChild(note);
    var messages=document.getElementById('messages');messages.appendChild(placeholder);
    if(window.liniScrollLatest)window.liniScrollLatest();
    try{
      var url=await uploadAudio(blob);
      if(!window.liniAuth||!window.liniAuth.currentUser||window.liniAuth.currentUser.uid!==user.uid||window.liniDb!==db)throw new Error('Аккаунт изменился во время загрузки. Голосовое не отправлено.');
      var isSaved=window.liniIsSavedChat&&window.liniIsSavedChat(chatId),senderId=user.uid;
      if(isSaved&&window.liniEnsureSavedChat)await window.liniEnsureSavedChat();
      if(!window.liniAuth||!window.liniAuth.currentUser||window.liniAuth.currentUser.uid!==user.uid||window.liniDb!==db)throw new Error('Аккаунт изменился во время загрузки. Голосовое не отправлено.');
      var ref=window.liniMessageCollection(chatId).doc(),now=firebase.firestore.FieldValue.serverTimestamp();
      placeholder.dataset.messageId=ref.id;placeholder.dataset.chatId=chatId;
      if(window.liniRegisterPendingMessageBubble)window.liniRegisterPendingMessageBubble(ref.id,placeholder);
      var payload={senderId:senderId,type:'audio',audioUrl:url,duration:Math.round(duration/1000),mimeType:blob.type||'audio/mp4',createdAt:now};
      var writeOutcomePromise=ref.set(payload).then(function(){return {ok:true};},function(error){return {ok:false,error:error};});
      var writeTimer=null,writeOutcome=await Promise.race([writeOutcomePromise,new Promise(function(resolve){writeTimer=setTimeout(function(){resolve({pending:true});},8000);})]);
      if(writeTimer)clearTimeout(writeTimer);
      function finishVoiceSave(lateAck){
        if(!isSaved){
          var chatRef=db.collection('chats').doc(chatId),chatData=chatStateSnapshot;
          var patch={lastMessage:'🎤 Голосовое сообщение',lastSenderId:senderId,lastSenderName:(window.liniCurrentProfileData||{}).displayName||(window.liniCurrentProfileData||{}).username||'Участник',updatedAt:now,lastMessageAt:now};
          patch['typing.'+senderId]=false;patch['typingAt.'+senderId]=now;
          Object.assign(patch,window.liniBuildUnreadCountsPatch?window.liniBuildUnreadCountsPatch(chatData.participants||[],senderId):{});
          chatRef.update(patch).catch(function(metaError){console.warn('LINI voice preview update failed:',metaError);});
        }
        if(placeholder.isConnected)placeholder.remove();
        if(!isSaved&&window.liniNotifyPush&&window.liniAuth&&window.liniAuth.currentUser&&window.liniAuth.currentUser.uid===user.uid)window.liniNotifyPush(ref.id,chatId);
        if(window.liniAuth&&window.liniAuth.currentUser&&window.liniAuth.currentUser.uid===user.uid&&window.liniScheduleMirrorRewardSync)window.liniScheduleMirrorRewardSync();
      }
      if(writeOutcome.pending){
        note.textContent='Голосовое ожидает сеть…';
        writeOutcomePromise.then(function(result){if(result.ok)finishVoiceSave(true);else if(placeholder.isConnected)note.textContent='Не удалось отправить голосовое';});
        return;
      }
      if(!writeOutcome.ok)throw writeOutcome.error;
      finishVoiceSave(false);
    }catch(err){placeholder.remove();throw err;}
  }
  function resetVoiceUI(){
    requestGeneration++;clearTimers();stopVisualizer();stopTracks();
    if(previewAudio){try{previewAudio.pause();previewAudio.src='';}catch(e){}previewAudio=null;}
    if(previewUrl){URL.revokeObjectURL(previewUrl);previewUrl=null;}
    pendingBlob=null;pendingDuration=0;chunks=[];recorder=null;discardRequested=false;recordingState='idle';busy=false;
    if(panel&&panel.parentNode)panel.parentNode.removeChild(panel);
    panel=null;if(composer)composer.classList.remove('voice-mode');
    setButton(false);if(button)button.disabled=false;
  }
  function cancelVoice(){
    if(busy&&recordingState==='uploading')return;
    if(recordingState==='recording'&&recorder){
      discardRequested=true;clearTimers();
      if(recorder.state==='recording'){
        try{recorder.stop();}catch(e){resetVoiceUI();}
      }
      return;
    }
    resetVoiceUI();
  }
  function stopRecording(){
    if(!recorder||recorder.state!=='recording')return;
    clearTimers();try{recorder.stop();}catch(e){console.warn('Lini voice stop:',e);}
  }
  async function togglePreviewPlayback(){
    if(!previewAudio)return;
    if(previewAudio.paused){
      try{await previewAudio.play();if(panel)panel.querySelector('.lini-voice-play').innerHTML=icon('pause');}
      catch(e){alert('Не удалось прослушать запись: '+e.message);}
    }else{previewAudio.pause();if(panel)panel.querySelector('.lini-voice-play').innerHTML=icon('play');}
  }
  async function sendPending(){
    if(busy||!pendingBlob)return;
    busy=true;setPanelState('uploading');
    try{
      await sendBlob(pendingBlob,pendingDuration);
      resetVoiceUI();
    }catch(e){
      if(window.liniRecoverAfterSendError)window.liniRecoverAfterSendError(e,'voice-send');
      busy=false;setPanelState('preview');
      alert('Не удалось отправить голосовое: '+e.message);
    }
  }
  async function startRecording(requestToken){
    if(!navigator.mediaDevices||!navigator.mediaDevices.getUserMedia||!window.MediaRecorder)throw new Error('Запись аудио не поддерживается этим браузером. Открой Lini в Safari.');
    if(!composer)throw new Error('Не найдена строка ввода сообщения.');
    var input=document.getElementById('messageInput');if(input)input.blur();
    setPanelState('starting');
    var acquiredStream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true}});
    if(requestToken!==requestGeneration||recordingState!=='starting'){
      acquiredStream.getTracks().forEach(function(track){try{track.stop();}catch(e){}});
      return;
    }
    stream=acquiredStream;
    var recordingStream=await prepareRecordingAudio();
    if(requestToken!==requestGeneration||recordingState!=='starting'){stopVisualizer();stopTracks();return;}
    var preferred=['audio/mp4;codecs=mp4a.40.2','audio/mp4','audio/webm;codecs=opus','audio/webm'];
    var mime=preferred.find(function(type){return MediaRecorder.isTypeSupported&&MediaRecorder.isTypeSupported(type);});
    recorder=mime?new MediaRecorder(recordingStream,{mimeType:mime}):new MediaRecorder(recordingStream);
    chunks=[];discardRequested=false;
    recorder.ondataavailable=function(event){if(event.data&&event.data.size)chunks.push(event.data);};
    recorder.onerror=function(){
      discardRequested=true;clearTimers();
      try{if(recorder&&recorder.state==='recording')recorder.stop();}
      catch(e){resetVoiceUI();}
      alert('Во время записи произошла ошибка.');
    };
    recorder.onstop=function(){
      clearTimers();stopVisualizer();stopTracks();setButton(false);
      if(discardRequested){resetVoiceUI();return;}
      pendingDuration=Math.max(0,Date.now()-startedAt);
      pendingBlob=new Blob(chunks,{type:recorder&&recorder.mimeType||'audio/mp4'});
      if(!pendingBlob.size){resetVoiceUI();alert('Запись получилась пустой. Попробуй ещё раз.');return;}
      if(pendingDuration<450)pendingDuration=450;
      if(previewUrl)URL.revokeObjectURL(previewUrl);
      previewUrl=URL.createObjectURL(pendingBlob);
      previewAudio=new Audio(previewUrl);previewAudio.preload='auto';
      previewAudio.addEventListener('timeupdate',function(){
        if(!panel||recordingState!=='preview')return;
        var total=previewAudio.duration||pendingDuration/1000;
        panel.querySelector('.lini-voice-timer').textContent=formatTime(previewAudio.currentTime);
        panel.querySelector('.lini-voice-total').textContent=formatTime(total);
        updateWave(total>0?previewAudio.currentTime/total:0,0);
      });
      previewAudio.addEventListener('ended',function(){
        if(!panel)return;
        panel.querySelector('.lini-voice-play').innerHTML=icon('play');
        panel.querySelector('.lini-voice-timer').textContent='00:00';
        updateWave(0,0);
      });
      previewAudio.addEventListener('pause',function(){if(panel&&recordingState==='preview')panel.querySelector('.lini-voice-play').innerHTML=icon('play');});
      previewAudio.addEventListener('play',function(){if(panel&&recordingState==='preview')panel.querySelector('.lini-voice-play').innerHTML=icon('pause');});
      setPanelState('preview');createWave(panel.querySelector('.lini-voice-wave'),34,pendingBlob.size+Math.floor(pendingDuration));
      panel.querySelector('.lini-voice-timer').textContent='00:00';
      panel.querySelector('.lini-voice-total').textContent=formatTime(Math.round(pendingDuration/1000));
      updateWave(0,0);
    };
    startedAt=Date.now();recorder.start(250);setButton(true);setPanelState('recording');startVisualizer();
    recordTimer=setInterval(tickRecording,100);tickRecording();
    autoStopTimer=setTimeout(function(){stopRecording();},120000);
  }
  window.liniToggleVoiceRecording=async function(){
    if(busy)return;
    if(recordingState==='recording'){stopRecording();return;}
    if(recordingState==='preview'||recordingState==='uploading'||recordingState==='starting')return;
    busy=true;if(button)button.disabled=true;
    var requestToken=++requestGeneration;
    try{await startRecording(requestToken);}
    catch(error){resetVoiceUI();alert('Не удалось включить микрофон: '+error.message);}
    finally{if(recordingState!=='idle')busy=false;if(button)button.disabled=false;}
  };
  window.addEventListener('pagehide',function(){
    discardRequested=true;clearTimers();
    if(recorder&&recordingState==='recording'){
      if(recorder.state==='recording'){try{recorder.stop();}catch(e){resetVoiceUI();}}
    }else resetVoiceUI();
  });
})();
