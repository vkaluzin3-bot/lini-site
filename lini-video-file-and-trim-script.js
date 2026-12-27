window.sendMedia=function(picker){
  var files=Array.from(picker.files||[]);
  if(!files.length)return;
  var videos=files.filter(function(f){return f.type&&f.type.indexOf('video/')===0;});
  var images=files.filter(function(f){return f.type&&f.type.indexOf('image/')===0;});
  if(videos.length&&images.length){alert('Отправляй фото и видео отдельно.');picker.value='';return;}
  if(videos.length){if(videos.length>1){alert('Пока можно отправить одно видео за раз.');picker.value='';return;}window.liniOpenVideoTrim&&window.liniOpenVideoTrim(videos[0],picker);return;}
  if(images.length){window.sendPhoto(picker);return;}
  alert('Выбери фото или видео.');picker.value='';
};

function liniFormatVideoTime(value){var n=Math.max(0,Math.floor(Number(value)||0));return Math.floor(n/60)+':'+String(n%60).padStart(2,'0');}
function liniTrimVideoUrl(url,start,end){
  if(!url||!(end>start)||url.indexOf('/video/upload/')<0)return url;
  var parts=url.split('/video/upload/');
  var rest=parts.slice(1).join('/video/upload/');
  rest=rest.replace(/^\/+/, '');
  var cleanStart=Math.max(0,Number(start)||0),cleanEnd=Math.max(cleanStart+.1,Number(end)||0);
  var transform='so_'+cleanStart.toFixed(1)+',eo_'+cleanEnd.toFixed(1);
  var path=rest.split('/');
  path.unshift(transform);
  var result=parts[0]+'/video/upload/'+path.join('/');
  result=result.replace(/\.(mov|webm|m4v)(\?.*)?$/i,'.mp4$2');
  return result;
}
window.liniOpenVideoTrim=function(file,picker){
  var localUrl=URL.createObjectURL(file),back=document.createElement('div'),panel=document.createElement('section'),video=document.createElement('video');
  back.className='lini-video-trim-backdrop';panel.className='lini-video-trim-panel';
  var appRoot=document.querySelector('.app')||document.body,themeStyle=getComputedStyle(appRoot);
  ['--paper','--ink','--muted','--line','--surface','--field','--lime'].forEach(function(key){var value=themeStyle.getPropertyValue(key);if(value)panel.style.setProperty(key,value.trim());});
  panel.innerHTML='<div class="lini-video-trim-grabber" aria-label="Потяни вниз, чтобы закрыть"></div><header class="lini-video-trim-head"><div><div class="lini-video-trim-title">Обрезка видео</div><div class="lini-video-trim-sub">Выбери нужный фрагмент</div></div><button type="button" class="lini-video-trim-close" aria-label="Закрыть">×</button></header>';
  video.className='lini-video-trim-preview';video.src=localUrl;video.controls=false;video.playsInline=true;video.preload='metadata';video.muted=true;panel.appendChild(video);
  var previewControls=document.createElement('div');previewControls.className='lini-video-trim-player-controls';
  var previewPlay=document.createElement('button');previewPlay.type='button';previewPlay.className='lini-video-trim-player-play';previewPlay.setAttribute('aria-label','Воспроизвести');previewPlay.innerHTML='<svg viewBox="0 0 24 24"><path d="M8 5.5v13l11-6.5z"/></svg>';
  var previewCurrent=document.createElement('span');previewCurrent.className='lini-video-trim-player-time';previewCurrent.textContent='0:00';
  var previewSeek=document.createElement('div');previewSeek.className='lini-video-trim-player-seek';previewSeek.setAttribute('role','slider');previewSeek.setAttribute('aria-label','Перемотка предпросмотра');previewSeek.setAttribute('aria-valuemin','0');previewSeek.setAttribute('aria-valuemax','100');
  var previewFill=document.createElement('i');previewFill.className='lini-video-trim-player-fill';previewSeek.appendChild(previewFill);
  var previewTotal=document.createElement('span');previewTotal.className='lini-video-trim-player-time';previewTotal.textContent='0:00';
  previewControls.append(previewPlay,previewCurrent,previewSeek,previewTotal);panel.appendChild(previewControls);
  function syncPreviewControls(){var paused=video.paused;previewPlay.innerHTML=paused?'<svg viewBox="0 0 24 24"><path d="M8 5.5v13l11-6.5z"/></svg>':'<svg viewBox="0 0 24 24"><path d="M7 5h4v14H7zm6 0h4v14h-4z"/></svg>';previewPlay.setAttribute('aria-label',paused?'Воспроизвести':'Пауза');}
  previewPlay.addEventListener('click',function(){if(video.paused)video.play().catch(function(){});else video.pause();});
  video.addEventListener('click',function(){if(video.paused)video.play().catch(function(){});else video.pause();});
  video.addEventListener('play',syncPreviewControls);video.addEventListener('pause',syncPreviewControls);video.addEventListener('ended',syncPreviewControls);
  var previewSeeking=false,previewRatio=null;
  function paintPreview(){if(!Number.isFinite(video.duration)||video.duration<=0)return;var ratio=previewRatio===null?video.currentTime/video.duration:previewRatio;previewFill.style.width=(Math.max(0,Math.min(1,ratio))*100)+'%';previewCurrent.textContent=liniFormatVideoTime(ratio*video.duration);previewSeek.setAttribute('aria-valuenow',String(Math.round(ratio*100)));}
  function previewSeekAt(x){var rect=previewSeek.getBoundingClientRect();previewRatio=Math.max(0,Math.min(1,(x-rect.left)/Math.max(1,rect.width)));paintPreview();}
  previewSeek.addEventListener('pointerdown',function(e){if(!Number.isFinite(video.duration)||!video.duration)return;previewSeeking=true;try{previewSeek.setPointerCapture(e.pointerId);}catch(err){}previewSeekAt(e.clientX);e.preventDefault();e.stopPropagation();});
  previewSeek.addEventListener('pointermove',function(e){if(previewSeeking)previewSeekAt(e.clientX);});
  function finishPreviewSeek(){if(!previewSeeking)return;previewSeeking=false;if(previewRatio!==null&&Number.isFinite(video.duration))video.currentTime=previewRatio*video.duration;previewRatio=null;}
  previewSeek.addEventListener('pointerup',finishPreviewSeek);previewSeek.addEventListener('pointercancel',finishPreviewSeek);
  video.addEventListener('loadedmetadata',function(){previewTotal.textContent=liniFormatVideoTime(video.duration);paintPreview();});
  video.addEventListener('timeupdate',function(){if(!previewSeeking)paintPreview();});
  var duration=0,start=0,end=0,canTrim=false,range=document.createElement('div');range.className='lini-video-trim-range';
  var caption=document.createElement('div');caption.className='lini-video-trim-label';caption.textContent='Фрагмент видео';
  var timeline=document.createElement('div');timeline.className='lini-video-trim-timeline';timeline.setAttribute('role','group');timeline.setAttribute('aria-label','Выбор начала и конца видео');
  var selected=document.createElement('div');selected.className='lini-video-trim-selected';
  var left=document.createElement('button'),right=document.createElement('button');left.type=right.type='button';left.className='lini-video-trim-handle is-start';right.className='lini-video-trim-handle is-end';left.setAttribute('aria-label','Начало фрагмента');right.setAttribute('aria-label','Конец фрагмента');
  var playhead=document.createElement('i');playhead.className='lini-video-trim-playhead';timeline.append(selected,left,right,playhead);
  var info=document.createElement('div');info.className='lini-video-trim-times';
  var infoStart=document.createElement('span'),infoEnd=document.createElement('span'),infoDuration=document.createElement('b');info.append(infoStart,infoDuration,infoEnd);
  range.append(caption,timeline,info);panel.appendChild(range);
  var hint=document.createElement('div');hint.className='lini-video-trim-hint';hint.textContent='Перетаскивай края рамки, чтобы выбрать начало и конец. Исходное видео в галерее не изменится.';panel.appendChild(hint);
  var actions=document.createElement('div');actions.className='lini-video-trim-actions';
  var cancel=document.createElement('button');cancel.type='button';cancel.className='lini-video-trim-cancel';cancel.textContent='Отмена';
  var send=document.createElement('button');send.type='button';send.className='lini-video-trim-send';send.textContent='Отправить видео';actions.append(cancel,send);panel.appendChild(actions);back.appendChild(panel);
  function close(){if(back.dataset.closing==='1')return;back.dataset.closing='1';panel.style.transition='transform .26s cubic-bezier(.22,.75,.25,1),opacity .26s ease';panel.style.transform='translate3d(0,105%,0)';back.style.opacity='0';setTimeout(function(){if(video){video.pause();video.removeAttribute('src');video.load();}back.remove();try{URL.revokeObjectURL(localUrl);}catch(e){}},270);}
  function paint(){
    if(!duration)return;
    var l=Math.max(0,Math.min(100,start/duration*100)),r=Math.max(l,Math.min(100,end/duration*100));
    selected.style.left=l+'%';selected.style.width=(r-l)+'%';left.style.left=l+'%';right.style.left=r+'%';
    infoStart.textContent=liniFormatVideoTime(start);infoEnd.textContent=liniFormatVideoTime(end);infoDuration.textContent='Выбрано · '+liniFormatVideoTime(end-start);
    playhead.style.left=Math.max(0,Math.min(100,(video.currentTime||0)/duration*100))+'%';
  }
  function setTime(which,x){
    var rect=timeline.getBoundingClientRect(),ratio=Math.max(0,Math.min(1,(x-rect.left)/Math.max(1,rect.width))),t=ratio*duration;
    if(which==='start')start=Math.max(0,Math.min(t,end-.2));else end=Math.min(duration,Math.max(t,start+.2));
    paint();try{video.currentTime=which==='start'?start:end;}catch(e){}
  }
  function bindHandle(handle,which){
    handle.addEventListener('pointerdown',function(e){if(!canTrim)return;e.preventDefault();e.stopPropagation();try{handle.setPointerCapture(e.pointerId);}catch(err){}
      function move(ev){setTime(which,ev.clientX);}
      function up(){handle.removeEventListener('pointermove',move);handle.removeEventListener('pointerup',up);handle.removeEventListener('pointercancel',up);}
      handle.addEventListener('pointermove',move);handle.addEventListener('pointerup',up);handle.addEventListener('pointercancel',up);
    });
  }
  bindHandle(left,'start');bindHandle(right,'end');
  timeline.addEventListener('pointerdown',function(e){if(e.target===left||e.target===right||!canTrim)return;var rect=timeline.getBoundingClientRect(),t=(e.clientX-rect.left)/Math.max(1,rect.width)*duration;setTime(Math.abs(t-start)<=Math.abs(t-end)?'start':'end',e.clientX);});
  video.addEventListener('loadedmetadata',function(){
    duration=Number.isFinite(video.duration)?video.duration:0;canTrim=duration>0&&duration<=3600;
    if(!canTrim){hint.textContent='Не удалось определить длительность. Видео отправится целиком.';duration=Math.max(.2,duration||1);}
    start=0;end=duration;paint();if(canTrim)send.textContent='Отправить · '+liniFormatVideoTime(duration);
    else{left.disabled=true;right.disabled=true;timeline.classList.add('is-disabled');}
  },{once:true});
  video.addEventListener('timeupdate',paint);
  function submit(){var selectedTrim=canTrim?{start:Math.round(start*10)/10,end:Math.round(end*10)/10,duration:Math.round((end-start)*10)/10}:null;close();window.liniAttachVideoFile(file,picker,selectedTrim);}
  send.addEventListener('click',submit);cancel.addEventListener('click',close);panel.querySelector('.lini-video-trim-close').addEventListener('click',close);back.addEventListener('click',function(e){if(e.target===back)close();});
  var swipeZone=panel.querySelector('.lini-video-trim-grabber'),swipeHead=panel.querySelector('.lini-video-trim-head'),touchY=0,touchX=0,dragging=false,dragPointer=null;
  function beginPanelSwipe(e){if(e.button!==undefined&&e.button!==0)return;if(e.target.closest('button'))return;touchY=e.clientY;touchX=e.clientX;dragging=true;dragPointer=e.pointerId;panel.style.transition='none';try{e.currentTarget.setPointerCapture(e.pointerId);}catch(err){}}
  function movePanelSwipe(e){if(!dragging||e.pointerId!==dragPointer)return;var dy=e.clientY-touchY,dx=e.clientX-touchX;if(dy>0&&Math.abs(dy)>Math.abs(dx)){panel.style.transform='translate3d(0,'+Math.min(320,dy)+'px,0)';back.style.opacity=String(Math.max(.2,1-dy/420));}}
  function finishPanelSwipe(e){if(!dragging||e.pointerId!==dragPointer)return;dragging=false;var dy=e.clientY-touchY;panel.style.transition='transform .28s cubic-bezier(.22,.75,.25,1),opacity .28s ease';if(dy>105){close();return;}panel.style.transform='translate3d(0,0,0)';back.style.opacity='1';}
  [swipeZone,swipeHead].forEach(function(zone){zone.style.touchAction='pan-y';zone.addEventListener('pointerdown',beginPanelSwipe);zone.addEventListener('pointermove',movePanelSwipe);zone.addEventListener('pointerup',finishPanelSwipe);zone.addEventListener('pointercancel',finishPanelSwipe);});
  document.body.appendChild(back);requestAnimationFrame(function(){back.classList.add('is-open');});
};
window.liniPendingVideoFile=null;
window.liniAttachVideoFile=function(file,picker,trim){
  if(!file)return;
  if(window.liniPendingVideoFile&&window.liniPendingVideoFile.url)URL.revokeObjectURL(window.liniPendingVideoFile.url);
  var url=URL.createObjectURL(file);
  window.liniPendingVideoFile={file:file,trim:trim||null,url:url};
  var composer=document.querySelector('#chatScreen .composer'),input=document.getElementById('messageInput');
  if(!composer||!input)return;
  var bar=document.getElementById('liniPendingVideoBar');
  if(!bar){
    bar=document.createElement('div');bar.id='liniPendingVideoBar';bar.className='lini-pending-video-bar';
    var thumb=document.createElement('video');thumb.className='lini-pending-video-thumb';thumb.muted=true;thumb.playsInline=true;thumb.preload='metadata';
    var details=document.createElement('div');details.className='lini-pending-video-details';
    var title=document.createElement('b');title.textContent='Видео прикреплено';
    var hint=document.createElement('span');hint.textContent='Добавь подпись в поле сообщения';
    details.append(title,hint);
    var remove=document.createElement('button');remove.type='button';remove.className='lini-pending-video-remove';remove.setAttribute('aria-label','Убрать видео');remove.textContent='×';
    bar.append(thumb,details,remove);composer.insertBefore(bar,composer.firstChild);
    remove.addEventListener('click',function(){window.liniClearPendingVideo();});
  }
  bar.querySelector('video').src=url;
  if(picker)picker.value='';
  if(window.liniSyncComposer)window.liniSyncComposer();
};
window.liniClearPendingVideo=function(){
  var pending=window.liniPendingVideoFile;
  if(pending&&pending.url)try{URL.revokeObjectURL(pending.url);}catch(e){}
  window.liniPendingVideoFile=null;
  var bar=document.getElementById('liniPendingVideoBar');if(bar)bar.remove();
  if(window.liniSyncComposer)window.liniSyncComposer();
};
window.liniSendVideoFile=async function(file,trim,caption){
  var chatId=window.liniGetActiveChatId&&window.liniGetActiveChatId(),user=window.liniAuth&&window.liniAuth.currentUser,db=window.liniDb;
  var chatStateSnapshot=(window.liniGetActiveChatState&&window.liniGetActiveChatState())||{};
  if(!file||!chatId||!user||!db)throw new Error('Открой диалог и войди в аккаунт.');
  if(file.size>80*1024*1024)throw new Error('Видео слишком большое. Максимальный размер 80 МБ.');
  var duration=trim&&trim.duration?trim.duration:0,uploadStarted=Date.now();
  if(!duration)duration=await new Promise(function(resolve){var v=document.createElement('video'),u=URL.createObjectURL(file),done=false;function finish(n){if(done)return;done=true;URL.revokeObjectURL(u);resolve(n||0);}v.preload='metadata';v.onloadedmetadata=function(){finish(Number.isFinite(v.duration)?v.duration:0);};v.onerror=function(){finish(0);};v.src=u;setTimeout(function(){finish(0);},3500);});
  if(typeof window.liniUploadCloudinaryMedia!=='function')throw new Error('Сервис отправки медиа пока недоступен.');
  var uploadedUrl=await window.liniUploadCloudinaryMedia(file,file.name||'lini-video.mp4','video',function(loaded,total){
    var pct=Math.max(0,Math.min(100,Math.round(loaded/total*100)));
    var bar=document.getElementById('liniPendingVideoBar');if(bar){var hint=bar.querySelector('span');if(hint)hint.textContent='Загрузка видео · '+pct+'%';}
  },600000);
  var url=trim&&trim.end>trim.start?liniTrimVideoUrl(uploadedUrl,trim.start,trim.end):uploadedUrl;
  if(!window.liniAuth||!window.liniAuth.currentUser||window.liniAuth.currentUser.uid!==user.uid||window.liniDb!==db)throw new Error('Аккаунт изменился во время загрузки. Видео не отправлено.');
  var isSaved=window.liniIsSavedChat&&window.liniIsSavedChat(chatId),senderId=user.uid;
  if(isSaved&&window.liniEnsureSavedChat)await window.liniEnsureSavedChat();
  if(!window.liniAuth||!window.liniAuth.currentUser||window.liniAuth.currentUser.uid!==user.uid||window.liniDb!==db)throw new Error('Аккаунт изменился во время загрузки. Видео не отправлено.');
  if(window.liniStopTyping)window.liniStopTyping(chatId,true);
  var ref=window.liniMessageCollection(chatId).doc(),now=firebase.firestore.FieldValue.serverTimestamp();
  var payload={senderId:senderId,type:'video_file',videoUrl:url,originalVideoUrl:uploadedUrl,trimStart:trim?trim.start:0,trimEnd:trim?trim.end:null,fileName:file.name||'Видео',fileSize:file.size,duration:duration,mimeType:file.type||'video/mp4',createdAt:now};
  if(caption)payload.text=caption;
  // Persist the video message independently from its chat-list preview.
  var writeOutcomePromise=ref.set(payload).then(function(){return {ok:true};},function(error){return {ok:false,error:error};});
  var writeTimer=null,writeOutcome=await Promise.race([writeOutcomePromise,new Promise(function(resolve){writeTimer=setTimeout(function(){resolve({pending:true});},8000);})]);
  if(writeTimer)clearTimeout(writeTimer);
  function finishVideoFileSave(){
    if(!isSaved){
      var chatRef=db.collection('chats').doc(chatId),chatData=chatStateSnapshot;
      var patch={lastMessage:caption||'🎬 Видео',lastSenderId:senderId,lastSenderName:(window.liniCurrentProfileData||{}).displayName||(window.liniCurrentProfileData||{}).username||'Участник',updatedAt:now,lastMessageAt:now};
      patch['typing.'+senderId]=false;patch['typingAt.'+senderId]=now;
      Object.assign(patch,window.liniBuildUnreadCountsPatch?window.liniBuildUnreadCountsPatch(chatData.participants||[],senderId):{});
      chatRef.update(patch).catch(function(metaError){console.warn('LINI video preview update failed after message save:',metaError);});
    }
    if(!isSaved&&window.liniNotifyPush&&window.liniAuth&&window.liniAuth.currentUser&&window.liniAuth.currentUser.uid===user.uid)window.liniNotifyPush(ref.id,chatId);
    if(window.liniAuth&&window.liniAuth.currentUser&&window.liniAuth.currentUser.uid===user.uid&&window.liniScheduleMirrorRewardSync)window.liniScheduleMirrorRewardSync();
  }
  if(writeOutcome.pending){
    writeOutcomePromise.then(function(result){if(result.ok)finishVideoFileSave();else console.warn('LINI video message write failed after timeout:',result.error);});
    return;
  }
  if(!writeOutcome.ok)throw writeOutcome.error;
  finishVideoFileSave();
};
