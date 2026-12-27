(function(){
  var CLOUD_NAME='owjeof9n',UPLOAD_PRESET='lini_uploads',MAX_RECORD_MS=60000,RING_LENGTH=295.31;
  var button=document.getElementById('videoRecordButton'),composer=document.querySelector('#chatScreen .composer');
  var state='idle',cameraStream=null,recordingStream=null,canvasStream=null,canvas=null,ctx=null,drawFrame=0,audioTrack=null,switchingCamera=false;
  var recorder=null,chunks=[],timer=null,segmentStartedAt=0,elapsedBeforeSegment=0,videoDuration=0,blob=null,objectUrl=null,panel=null,busy=false;
  var facing='user',previewVideo=null,torchEnabled=false,torchSupported=false,controlsTimer=null,uploadRequest=null,zoomFactor=1,pinchStartDistance=0,pinchStartZoom=1,zoomResetFrame=0;

  function stopTracks(){
    if(drawFrame){cancelAnimationFrame(drawFrame);drawFrame=0;}
    [cameraStream,recordingStream,canvasStream].forEach(function(media){if(media)media.getTracks().forEach(function(track){try{track.stop();}catch(e){}});});
    cameraStream=null;recordingStream=null;canvasStream=null;audioTrack=null;ctx=null;canvas=null;torchEnabled=false;torchSupported=false;
  }
  function elapsedMs(){return elapsedBeforeSegment+(state==='recording'?Math.max(0,Date.now()-segmentStartedAt):0);}
  function fmt(ms){var sec=Math.max(0,Math.floor((ms||0)/1000));return String(Math.floor(sec/60)).padStart(2,'0')+':'+String(sec%60).padStart(2,'0');}
  function setRing(progress){if(!panel)return;var ring=panel.querySelector('.lini-video-progress');if(ring)ring.style.strokeDashoffset=String(RING_LENGTH*(1-Math.max(0,Math.min(1,progress))));}
  function setStatus(label){if(panel){var el=panel.querySelector('.lini-video-state');if(el)el.textContent=label;}}
  function icon(name){
    var icons={
      trash:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 7h15M9 7V4.8h6V7m-8.5 0 .8 12.2h9.4L17.5 7M10 10.5v5.5m4-5.5v5.5"/></svg>',
      pause:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13M16 5.5v13"/></svg>',
      resume:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l10-6.5-10-6.5Z" fill="currentColor" stroke="none"/></svg>',
      check:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7"/></svg>',
      send:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12 20 4l-6 16-2.7-6.3L4 12Z"/><path d="m11.3 13.7 4.2-4.2"/></svg>',
      play:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.8v12.4c0 .8.9 1.3 1.6.8l9-6.2a1 1 0 0 0 0-1.6l-9-6.2c-.7-.5-1.6 0-1.6.8Z" fill="currentColor" stroke="none"/></svg>',
      flip:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 7v5h-5M4 17v-5h5"/><path d="M5.5 9A7 7 0 0 1 18 6l2 2M4 16l2 2a7 7 0 0 0 12.5-3"/></svg>',
      flash:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M13.5 2.8 5.8 13h5.1l-.5 8.2 7.8-11h-5.1l.4-7.4Z"/></svg>'
    };return icons[name]||'';
  }
  function syncControls(){
    if(!panel)return;
    var pause=panel.querySelector('[data-action="pause"]'),finish=panel.querySelector('[data-action="finish"]'),play=panel.querySelector('[data-action="play"]');
    var flip=panel.querySelector('[data-action="flip"]'),flash=panel.querySelector('[data-action="flash"]');
    var recording=state==='recording'||state==='paused'||state==='stopping';
    if(pause){pause.hidden=!recording;pause.innerHTML=state==='paused'?icon('resume'):icon('pause');pause.setAttribute('aria-label',state==='paused'?'Продолжить запись':'Пауза');}
    if(finish){finish.disabled=state==='stopping'||state==='uploading';finish.innerHTML='<span class="lini-video-finish-icon">'+(state==='preview'?icon('send'):icon('check'))+'</span><span class="lini-video-send-label">'+(state==='preview'?'Отправить':state==='uploading'?'Загрузка…':'Готово')+'</span>';}
    if(play){play.hidden=state!=='preview';play.innerHTML=previewVideo&&!previewVideo.paused?icon('pause'):icon('play');}
    if(flip)flip.hidden=state!=='recording'&&state!=='paused';
    if(flash)flash.hidden=!(torchSupported&&(state==='recording'||state==='paused'));
    panel.querySelectorAll('[data-action="cancel"]').forEach(function(el){el.disabled=state==='uploading';});
    panel.dataset.state=state;
  }
  function makePanel(){
    if(panel)return panel;
    panel=document.createElement('div');panel.className='lini-video-panel';
    panel.innerHTML=
      '<div class="lini-video-topbar"><button type="button" class="lini-video-close" data-action="cancel" aria-label="Закрыть"><svg viewBox="0 0 24 24"><path d="m6 6 12 12M18 6 6 18"/></svg></button><span class="lini-video-title">Видеокружок</span><span class="lini-video-state">REC</span></div>'+
      '<div class="lini-video-center"><div class="lini-video-stage"><video autoplay muted playsinline webkit-playsinline></video><svg class="lini-video-ring" viewBox="0 0 100 100" aria-hidden="true"><circle class="lini-video-ring-track" cx="50" cy="50" r="47"></circle><circle class="lini-video-progress" cx="50" cy="50" r="47"></circle></svg><button type="button" class="lini-video-preview-toggle" data-action="play" aria-label="Воспроизвести" hidden></button></div>'+
      '<div class="lini-video-timer-row"><button type="button" class="lini-video-flip" data-action="flip" aria-label="Переключить камеру">'+icon('flip')+'</button><button type="button" class="lini-video-flash" data-action="flash" aria-label="Фонарик">'+icon('flash')+'</button><span class="lini-video-timer">00:00</span><span class="lini-video-limit">/ 01:00</span></div></div>'+
      '<div class="lini-video-controls"><button type="button" class="lini-video-delete" data-action="cancel" aria-label="Удалить кружок">'+icon('trash')+'</button><button type="button" class="lini-video-pause" data-action="pause" aria-label="Пауза">'+icon('pause')+'</button><button type="button" class="lini-video-finish" data-action="finish"><span class="lini-video-finish-icon">'+icon('check')+'</span><span class="lini-video-send-label">Готово</span></button></div>';
    document.body.appendChild(panel);previewVideo=panel.querySelector('video');setupPinchZoom();
    panel.addEventListener('click',function(e){
      var target=e.target.closest('[data-action]');if(!target||target.disabled)return;e.stopPropagation();
      var action=target.dataset.action;
      if(action==='cancel')cleanup();
      else if(action==='pause')togglePause();
      else if(action==='finish'){if(state==='recording'||state==='paused')stopRecording();else if(state==='preview')sendVideo();}
      else if(action==='play')togglePlayback();
      else if(action==='flip')flipCamera();
      else if(action==='flash')toggleTorch();
    });
    previewVideo.addEventListener('timeupdate',updatePreviewProgress);
    previewVideo.addEventListener('play',function(){syncControls();showPreviewControls();});previewVideo.addEventListener('pause',function(){if(controlsTimer){clearTimeout(controlsTimer);controlsTimer=null;}if(panel)panel.classList.remove('preview-controls-hidden');syncControls();});
    previewVideo.addEventListener('ended',function(){if(previewVideo){setRing(1);syncControls();}});
    return panel;
  }
  function cleanup(){
    if(zoomResetFrame){cancelAnimationFrame(zoomResetFrame);zoomResetFrame=0;}
    zoomFactor=1;pinchStartDistance=0;
    if(timer){clearInterval(timer);timer=null;}if(controlsTimer){clearTimeout(controlsTimer);controlsTimer=null;}
    if(recorder&&(recorder.state==='recording'||recorder.state==='paused')){try{recorder.stop();}catch(e){}}
    stopTracks();state='idle';busy=false;elapsedBeforeSegment=0;videoDuration=0;blob=null;recorder=null;chunks=[];
    if(objectUrl){URL.revokeObjectURL(objectUrl);objectUrl=null;}
    if(panel&&panel.parentNode)panel.parentNode.removeChild(panel);panel=null;previewVideo=null;uploadRequest=null;
    if(composer)composer.classList.remove('video-mode');
    if(button){button.classList.remove('is-recording');button.disabled=false;button.setAttribute('aria-pressed','false');}
  }
  function applyFacingStyle(){if(previewVideo){previewVideo.style.setProperty('transform',facing==='user'?'scaleX(-1)':'none','important');previewVideo.style.setProperty('scale',String(zoomFactor),'important');}}
  function touchDistance(touches){var dx=touches[0].clientX-touches[1].clientX,dy=touches[0].clientY-touches[1].clientY;return Math.sqrt(dx*dx+dy*dy);}
  function cancelZoomReset(){if(zoomResetFrame){cancelAnimationFrame(zoomResetFrame);zoomResetFrame=0;}}
  function animateZoomReset(stage){
    cancelZoomReset();
    var from=zoomFactor;if(from<=1.001){zoomFactor=1;applyFacingStyle();stage.classList.remove('is-pinching');return;}
    var started=0,duration=1800;
    function frame(now){
      if(!started)started=now;
      var progress=Math.min(1,(now-started)/duration),eased=1-Math.pow(1-progress,3);
      zoomFactor=from+(1-from)*eased;applyFacingStyle();
      if(progress<1&&state==='recording'){zoomResetFrame=requestAnimationFrame(frame);}
      else{zoomFactor=1;applyFacingStyle();zoomResetFrame=0;stage.classList.remove('is-pinching');}
    }
    zoomResetFrame=requestAnimationFrame(frame);
  }
  function setupPinchZoom(){
    if(!panel)return;var stage=panel.querySelector('.lini-video-stage');if(!stage)return;
    stage.style.touchAction='none';
    stage.addEventListener('touchstart',function(e){
      if(state!=='recording'||e.touches.length!==2)return;
      e.preventDefault();cancelZoomReset();stage.classList.add('is-pinching');
      pinchStartDistance=Math.max(1,touchDistance(e.touches));pinchStartZoom=zoomFactor;
    },{passive:false});
    stage.addEventListener('touchmove',function(e){
      if(state!=='recording'||e.touches.length!==2||!pinchStartDistance)return;
      e.preventDefault();zoomFactor=Math.max(1,Math.min(3,pinchStartZoom*touchDistance(e.touches)/pinchStartDistance));applyFacingStyle();
    },{passive:false});
    function resetPinch(e){
      if(!pinchStartDistance)return;
      pinchStartDistance=0;
      animateZoomReset(stage);
    }
    stage.addEventListener('touchend',resetPinch,{passive:true});stage.addEventListener('touchcancel',resetPinch,{passive:true});
  }
  function waitForVideo(video){
    return new Promise(function(resolve,reject){
      var done=false,timeout=setTimeout(function(){finish(new Error('Камера не передала изображение. Проверь разрешение камеры и попробуй ещё раз.'));},7000);
      function check(){if(video.readyState>=2&&video.videoWidth>0&&video.videoHeight>0)finish();}
      function finish(err){if(done)return;done=true;clearTimeout(timeout);video.removeEventListener('loadeddata',check);video.removeEventListener('playing',check);if(err)reject(err);else resolve();}
      video.addEventListener('loadeddata',check);video.addEventListener('playing',check);check();
    });
  }
  function drawCanvasFrame(){
    if(!ctx||!canvas||!previewVideo)return;
    if(previewVideo.readyState>=2&&previewVideo.videoWidth>0){
      var w=canvas.width,h=canvas.height,side=Math.min(previewVideo.videoWidth,previewVideo.videoHeight)/Math.max(1,zoomFactor);
      var sx=(previewVideo.videoWidth-side)/2,sy=(previewVideo.videoHeight-side)/2;
      ctx.save();ctx.clearRect(0,0,w,h);
      /* Front-camera frames from iOS can arrive mirrored. Unmirror the
         recorded canvas output so sent video circles read naturally. */
      if(facing==='user'){ctx.translate(w,0);ctx.scale(-1,1);}
      ctx.drawImage(previewVideo,sx,sy,side,side,0,0,w,h);ctx.restore();
    }
    drawFrame=requestAnimationFrame(drawCanvasFrame);
  }
  function startCanvasCapture(){
    if(!document.createElement('canvas').captureStream)throw new Error('В этом браузере нет поддержки записи видеопотока.');
    canvas=document.createElement('canvas');canvas.width=640;canvas.height=640;ctx=canvas.getContext('2d',{alpha:false});
    ctx.fillStyle='#080d0e';ctx.fillRect(0,0,720,720);canvasStream=canvas.captureStream(24);
    var tracks=canvasStream.getVideoTracks();if(audioTrack)tracks=tracks.concat([audioTrack]);recordingStream=new MediaStream(tracks);drawCanvasFrame();
  }
  function cameraBaseConstraints(){return {width:{ideal:1280},height:{ideal:1280},frameRate:{ideal:30,max:30}};}
  async function getCameraStream(target,includeAudio){
    var base=cameraBaseConstraints(),audio=includeAudio?{echoCancellation:true,noiseSuppression:true,autoGainControl:true}:false;
    var lastError=null;
    /* Fast path: ask the browser directly for the requested facing mode.
       Device enumeration is slower on mobile and is only needed as fallback. */
    var tries=[
      Object.assign({},base,{facingMode:{exact:target}}),
      Object.assign({},base,{facingMode:{ideal:target}})
    ];
    for(var i=0;i<tries.length;i++){
      try{return await navigator.mediaDevices.getUserMedia({video:tries[i],audio:audio});}
      catch(e){lastError=e;}
    }
    /* Some browsers ignore facingMode. Resolve a physical camera only then. */
    try{
      var devices=(await navigator.mediaDevices.enumerateDevices()).filter(function(d){return d.kind==='videoinput';});
      var terms=target==='environment'?/(back|rear|environment|задн)/i:/(front|user|facetime|передн)/i;
      var device=devices.find(function(d){return d.label&&terms.test(d.label);});
      if(device)return await navigator.mediaDevices.getUserMedia({video:Object.assign({},base,{deviceId:{exact:device.deviceId}}),audio:audio});
    }catch(e){lastError=e;}
    throw lastError||new Error('Не удалось включить камеру.');
  }
  function refreshTorchAvailability(){
    torchSupported=false;torchEnabled=false;var track=cameraStream&&cameraStream.getVideoTracks()[0],caps=null;
    try{caps=track&&track.getCapabilities?track.getCapabilities():null;}catch(e){}
    torchSupported=!!(facing==='environment'&&caps&&caps.torch);
    if(panel){var flash=panel.querySelector('[data-action="flash"]');if(flash){flash.hidden=!torchSupported;flash.classList.remove('is-on');}}
    syncControls();
  }
  async function toggleTorch(){
    if(!torchSupported||!cameraStream)return;
    var track=cameraStream.getVideoTracks()[0],next=!torchEnabled;
    try{await track.applyConstraints({advanced:[{torch:next}]});torchEnabled=next;var btn=panel.querySelector('[data-action="flash"]');if(btn)btn.classList.toggle('is-on',torchEnabled);}
    catch(e){setStatus('Фонарик не поддерживается камерой');}
  }
  async function flipCamera(){
    cancelZoomReset();zoomFactor=1;pinchStartDistance=0;
    var zoomStage=panel&&panel.querySelector('.lini-video-stage');if(zoomStage)zoomStage.classList.remove('is-pinching');
    if(switchingCamera||!cameraStream||!(state==='recording'||state==='paused'))return;
    switchingCamera=true;
    var flipButton=panel&&panel.querySelector('.lini-video-flip');
    if(flipButton)flipButton.disabled=true;
    var next=facing==='user'?'environment':'user',wasPaused=state==='paused',oldFacing=facing,oldTrack=cameraStream.getVideoTracks()[0];
    setStatus('ПЕРЕКЛЮЧАЕМ КАМЕРУ');
    if(panel)panel.classList.add('is-switching-camera');
    if(torchEnabled&&oldTrack){try{await oldTrack.applyConstraints({advanced:[{torch:false}]});}catch(e){}}
    /* iOS Safari can hold the camera hardware exclusively, so release the old
       track before requesting the other lens. Avoid enumerateDevices on the fast path. */
    if(oldTrack)oldTrack.stop();
    try{
      var nextStream=await getCameraStream(next,false);
      cameraStream=nextStream;previewVideo.srcObject=nextStream;
      await previewVideo.play().catch(function(){});
      await waitForVideo(previewVideo);
      facing=next;applyFacingStyle();refreshTorchAvailability();
      if(flipButton)flipButton.classList.toggle('is-flipped',facing==='environment');
      setStatus(wasPaused?'ПАУЗА':'REC');
    }catch(error){
      try{
        var restore=await getCameraStream(oldFacing,false);
        cameraStream=restore;previewVideo.srcObject=restore;
        await previewVideo.play().catch(function(){});
        await waitForVideo(previewVideo);
        facing=oldFacing;applyFacingStyle();refreshTorchAvailability();
      }catch(restoreError){setStatus('КАМЕРА НЕДОСТУПНА');}
      setStatus('НЕ УДАЛОСЬ ПЕРЕКЛЮЧИТЬ КАМЕРУ');
    }finally{
      switchingCamera=false;
      if(flipButton)flipButton.disabled=false;
      if(panel)panel.classList.remove('is-switching-camera');
    }
  }
  function togglePause(){
    if(!recorder)return;
    if(state==='recording'&&recorder.state==='recording'){
      try{recorder.pause();elapsedBeforeSegment+=Date.now()-segmentStartedAt;state='paused';setStatus('ПАУЗА');updateTimer();syncControls();}catch(e){setStatus('Пауза недоступна');}
    }else if(state==='paused'&&recorder.state==='paused'){
      try{recorder.resume();segmentStartedAt=Date.now();state='recording';setStatus('REC');syncControls();}catch(e){setStatus('Не удалось продолжить');}
    }
  }
  function updateTimer(){
    if(!panel)return;var ms=elapsedMs();panel.querySelector('.lini-video-timer').textContent=fmt(ms);setRing(ms/MAX_RECORD_MS);
    if(ms>=MAX_RECORD_MS&&(state==='recording'||state==='paused'))stopRecording();
  }
  function stopCaptureTracks(){
    if(drawFrame){cancelAnimationFrame(drawFrame);drawFrame=0;}
    [cameraStream,recordingStream,canvasStream].forEach(function(media){if(media)media.getTracks().forEach(function(track){try{track.stop();}catch(e){}});});
    cameraStream=null;recordingStream=null;canvasStream=null;audioTrack=null;ctx=null;canvas=null;torchEnabled=false;torchSupported=false;
  }
  function stopRecording(){
    if(!recorder||(recorder.state!=='recording'&&recorder.state!=='paused'))return;
    videoDuration=Math.max(1,Math.round(elapsedMs()/1000));state='stopping';if(timer){clearInterval(timer);timer=null;}
    setStatus('ГОТОВИМ ПРЕДПРОСМОТР');syncControls();try{recorder.stop();}catch(e){cleanup();alert('Не удалось завершить запись.');}
  }
  function setupPreview(){
    stopCaptureTracks();blob=new Blob(chunks,{type:recorder.mimeType||'video/webm'});
    if(!blob.size){cleanup();alert('Видео не записалось. Попробуй ещё раз.');return;}
    if(objectUrl)URL.revokeObjectURL(objectUrl);objectUrl=URL.createObjectURL(blob);
    previewVideo.srcObject=null;previewVideo.src=objectUrl;previewVideo.controls=false;previewVideo.muted=false;previewVideo.loop=false;previewVideo.playsInline=true;previewVideo.style.setProperty('transform','none','important');
    previewVideo.pause();try{previewVideo.currentTime=0;}catch(e){}
    state='preview';panel.dataset.state='preview';setStatus('ПРЕДПРОСМОТР');
    panel.querySelector('.lini-video-timer').textContent='00:00 / '+fmt(videoDuration*1000);setRing(0);syncControls();
  }
  function uploadVideo(file){
    return window.liniUploadCloudinaryMedia(file,'lini-circle.'+(file.type.indexOf('mp4')!==-1?'mp4':'webm'),'video',function(loaded,total){
      if(!panel)return;
      var pct=Math.max(0,Math.min(100,Math.round(loaded/total*100)));
      setStatus('ЗАГРУЗКА '+pct+'%');
      var label=panel.querySelector('.lini-video-timer');if(label)label.textContent=pct+'% отправлено';
      setRing(pct/100);
    },120000);
  }
  async function sendVideo(){
    if(busy||!blob)return;busy=true;state='uploading';setStatus('ПОДГОТОВКА К ОТПРАВКЕ');syncControls();
    var finish=panel&&panel.querySelector('[data-action="finish"]');if(finish)finish.disabled=true;
    try{
      var chatId=window.liniGetActiveChatId&&window.liniAuth&&window.liniAuth.currentUser&&window.liniGetActiveChatId(),user=window.liniAuth&&window.liniAuth.currentUser,db=window.liniDb;
      var chatStateSnapshot=(window.liniGetActiveChatState&&window.liniGetActiveChatState())||{};
      if(!chatId||!user||!db)throw new Error('Открой диалог и войди в аккаунт.');
      if(blob.size>18*1024*1024)throw new Error('Кружок слишком большой. Попробуй записать покороче.');
      var url=await uploadVideo(blob);
      if(!window.liniAuth||!window.liniAuth.currentUser||window.liniAuth.currentUser.uid!==user.uid||window.liniDb!==db)throw new Error('Аккаунт изменился во время загрузки. Кружок не отправлен.');
      setStatus('СОХРАНЯЕМ В ЧАТЕ');
      var label=panel&&panel.querySelector('.lini-video-timer');if(label)label.textContent='Сохранение…';
      var isSaved=window.liniIsSavedChat&&window.liniIsSavedChat(chatId),senderId=user.uid;
      if(isSaved&&window.liniEnsureSavedChat)await window.liniEnsureSavedChat();
      if(!window.liniAuth||!window.liniAuth.currentUser||window.liniAuth.currentUser.uid!==user.uid||window.liniDb!==db)throw new Error('Аккаунт изменился во время загрузки. Кружок не отправлен.');
      var ref=window.liniMessageCollection(chatId).doc(),now=firebase.firestore.FieldValue.serverTimestamp();
      var circlePayload={senderId:senderId,type:'circle',isVideoNote:true,videoUrl:url,duration:videoDuration,mimeType:blob.type||'video/webm',createdAt:now};
      var circleWritePromise=ref.set(circlePayload).then(function(){return {ok:true};},function(error){return {ok:false,error:error};});
      var circleWriteTimer=null,circleWriteResult=await Promise.race([circleWritePromise,new Promise(function(resolve){circleWriteTimer=setTimeout(function(){resolve({pending:true});},8000);})]);
      if(circleWriteTimer)clearTimeout(circleWriteTimer);
      function finishCircleSave(){
        if(!isSaved){
          var chatRef=db.collection('chats').doc(chatId),chatData=chatStateSnapshot;
          var patch={lastMessage:'🎥 Видеокружок',lastSenderId:senderId,lastSenderName:(window.liniCurrentProfileData||{}).displayName||(window.liniCurrentProfileData||{}).username||'Участник',updatedAt:now,lastMessageAt:now};patch['typing.'+senderId]=false;patch['typingAt.'+senderId]=now;
          Object.assign(patch,window.liniBuildUnreadCountsPatch?window.liniBuildUnreadCountsPatch(chatData.participants||[],senderId):{});
          chatRef.update(patch).catch(function(metaError){console.warn('LINI circle preview update failed:',metaError);});
        }
        if(!isSaved&&window.liniNotifyPush&&window.liniAuth&&window.liniAuth.currentUser&&window.liniAuth.currentUser.uid===user.uid)window.liniNotifyPush(ref.id,chatId);
        if(window.liniAuth&&window.liniAuth.currentUser&&window.liniAuth.currentUser.uid===user.uid&&window.liniScheduleMirrorRewardSync)window.liniScheduleMirrorRewardSync();
        if(window.liniAuth&&window.liniAuth.currentUser&&window.liniAuth.currentUser.uid===user.uid&&window.liniLoadMirrorStats)window.liniLoadMirrorStats(true);
      }
      if(circleWriteResult.pending){
        setStatus('ОЖИДАЕТ СЕТЬ');
        circleWritePromise.then(function(result){if(result.ok)finishCircleSave();else console.warn('LINI circle write failed after timeout:',result.error);});
        cleanup();
        return;
      }
      if(!circleWriteResult.ok)throw circleWriteResult.error;
      finishCircleSave();cleanup();
    }catch(e){
      busy=false;if(state!=='idle')state='preview';setStatus('НЕ УДАЛОСЬ ОТПРАВИТЬ');syncControls();if(finish)finish.disabled=false;
      alert('Не удалось отправить кружок: '+e.message);
    }
  }
  function updatePreviewProgress(){
    if(!previewVideo||!panel||state!=='preview')return;var duration=previewVideo.duration||videoDuration||1,current=previewVideo.currentTime||0;
    panel.querySelector('.lini-video-timer').textContent=fmt(current*1000)+' / '+fmt(duration*1000);setRing(current/duration);
  }
  function showPreviewControls(){
    if(!panel||state!=='preview')return;
    panel.classList.remove('preview-controls-hidden');
    if(controlsTimer){clearTimeout(controlsTimer);controlsTimer=null;}
    if(previewVideo&&!previewVideo.paused&&!previewVideo.ended){
      controlsTimer=setTimeout(function(){if(panel&&state==='preview'&&previewVideo&&!previewVideo.paused)panel.classList.add('preview-controls-hidden');},550);
    }
  }
  function togglePlayback(){
    if(!previewVideo||state!=='preview')return;
    showPreviewControls();
    if(previewVideo.paused){if(previewVideo.ended||previewVideo.currentTime>=previewVideo.duration)previewVideo.currentTime=0;previewVideo.play().then(function(){syncControls();showPreviewControls();}).catch(function(){setStatus('Не удалось воспроизвести');});}
    else previewVideo.pause();
  }
  async function start(){
    zoomFactor=1;pinchStartDistance=0;
    if(!navigator.mediaDevices||!navigator.mediaDevices.getUserMedia||!window.MediaRecorder)throw new Error('Запись видео не поддерживается. Открой Lini в Safari.');
    if(!composer)throw new Error('Не найдена строка ввода.');
    var input=document.getElementById('messageInput');if(input)input.blur();
    state='starting';makePanel();composer.classList.add('video-mode');setStatus('ПОДКЛЮЧАЕМ КАМЕРУ');
    cameraStream=await getCameraStream('user',true);facing='user';audioTrack=cameraStream.getAudioTracks()[0]||null;
    previewVideo.srcObject=cameraStream;previewVideo.muted=true;previewVideo.controls=false;previewVideo.playsInline=true;
    applyFacingStyle();await previewVideo.play().catch(function(){});await waitForVideo(previewVideo);
    startCanvasCapture();refreshTorchAvailability();setStatus('КАМЕРА ГОТОВА');
    var mimeTypes=['video/mp4;codecs=avc1.42E01E,mp4a.40.2','video/mp4','video/webm;codecs=vp8,opus','video/webm'];
    var mime=mimeTypes.find(function(type){return MediaRecorder.isTypeSupported&&MediaRecorder.isTypeSupported(type);});
    var options={videoBitsPerSecond:800000,audioBitsPerSecond:48000};if(mime)options.mimeType=mime;
    try{recorder=new MediaRecorder(recordingStream,options);}
    catch(e){recorder=mime?new MediaRecorder(recordingStream,{mimeType:mime}):new MediaRecorder(recordingStream);}
    chunks=[];elapsedBeforeSegment=0;
    recorder.ondataavailable=function(event){if(event.data&&event.data.size)chunks.push(event.data);};
    recorder.onerror=function(){cleanup();alert('Во время записи произошла ошибка.');};
    recorder.onstop=function(){if(timer){clearInterval(timer);timer=null;}if(state==='idle')return;setupPreview();};
    recorder.start(250);segmentStartedAt=Date.now();state='recording';panel.dataset.state='recording';
    button.classList.add('is-recording');button.setAttribute('aria-pressed','true');button.disabled=false;
    setStatus('REC');updateTimer();syncControls();timer=setInterval(updateTimer,100);
  }
  window.liniToggleVideoRecording=async function(){
    if(busy||state!=='idle')return;if(button)button.disabled=true;
    try{await start();}catch(error){cleanup();alert('Не удалось включить камеру: '+error.message);}
    finally{if(button&&state==='idle')button.disabled=false;}
  };
  window.addEventListener('pagehide',cleanup);
})();
