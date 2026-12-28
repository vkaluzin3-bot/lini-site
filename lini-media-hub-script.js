(function(){
  var overlay=null,content=null,tabs=null,currentType='photos',mediaItems=[],mediaCursor=null,mediaHasMore=false,mediaLoading=false,mediaLoadGeneration=0,mediaChatId=null;
  var labels={photos:'Фото',videos:'Видео',circles:'Кружки',audio:'Голосовые',files:'Файлы',links:'Ссылки'};
  function applyLiniTheme(target){
    var root=document.querySelector('.app')||document.body,cs=getComputedStyle(root);
    ['--paper','--ink','--muted','--line','--lime','--surface','--field','--sheet','--navbg'].forEach(function(key){var value=cs.getPropertyValue(key);if(value)target.style.setProperty(key,value.trim());});
    target.style.colorScheme=cs.colorScheme||'light';
  }
  function mediaUrl(m){return m.imageUrl||m.videoUrl||m.audioUrl||'';}
  function closePreview(){var p=document.querySelector('.lini-media-preview');if(p){var v=p.querySelector('video');if(v)v.pause();p.remove();}}
  function openPreview(item,photoIndex,photoDirection){
    closePreview();
    if((item.kind==='photo'||item.kind==='photos')&&typeof window.liniOpenPhotoViewer==='function'){
      var photoList=mediaItems.filter(function(x){return x.kind==='photos'||x.kind==='photo';});var photoPos=typeof photoIndex==='number'?photoIndex:Math.max(0,photoList.indexOf(item));window.liniOpenPhotoViewer(item.url,'Фотография',photoList.map(function(x){return x.url;}),photoPos);
      return;
    }
    var p=document.createElement('div');p.className='lini-media-preview'+(['video','videos','circles'].indexOf(item.kind)>=0?' is-compact':'');applyLiniTheme(p);p.style.setProperty('--lini-media-accent',getComputedStyle(document.querySelector('.app')||document.body).getPropertyValue('--lime').trim()||'#d9f36a');
    var close=document.createElement('button');close.type='button';close.className='lini-video-preview-close';close.textContent='×';close.setAttribute('aria-label','Закрыть');close.onclick=closePreview;p.appendChild(close);
    var node;
    if(item.kind==='photo'||item.kind==='photos'){
      var photoList=mediaItems.filter(function(x){return x.kind==='photos'||x.kind==='photo';});
      var photoPos=typeof photoIndex==='number'?photoIndex:Math.max(0,photoList.indexOf(item));
      var photoStage=document.createElement('div');photoStage.className='lini-photo-stage';p.appendChild(photoStage);
      var photoCard=document.createElement('div');photoCard.className='lini-media-gallery-card';photoStage.appendChild(photoCard);
      node=document.createElement('img');node.className='lini-media-viewer-image';node.src=item.url;node.alt='Фотография';node.draggable=false;photoCard.appendChild(node);
      var photoGlare=document.createElement('div');photoGlare.className='lini-media-gallery-glare';photoGlare.setAttribute('aria-hidden','true');photoCard.appendChild(photoGlare);
      var photoTilt={x:0,y:0,targetX:0,targetY:0,gx:50,gy:36,targetGx:50,targetGy:36,dragging:false,raf:0};
      var reducedPhotoMotion=!!(window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches);
      function queuePhotoTilt(){if(!photoTilt.raf&&!reducedPhotoMotion)photoTilt.raf=requestAnimationFrame(renderPhotoTilt);}
      function renderPhotoTilt(){photoTilt.raf=0;photoTilt.x+=(photoTilt.targetX-photoTilt.x)*.18;photoTilt.y+=(photoTilt.targetY-photoTilt.y)*.18;photoTilt.gx+=(photoTilt.targetGx-photoTilt.gx)*.18;photoTilt.gy+=(photoTilt.targetGy-photoTilt.gy)*.18;var settled=Math.abs(photoTilt.targetX-photoTilt.x)<.035&&Math.abs(photoTilt.targetY-photoTilt.y)<.035&&Math.abs(photoTilt.targetGx-photoTilt.gx)<.2&&Math.abs(photoTilt.targetGy-photoTilt.gy)<.2;if(settled&&!photoTilt.dragging){photoTilt.x=photoTilt.y=photoTilt.targetX=photoTilt.targetY=0;photoTilt.gx=photoTilt.targetGx=50;photoTilt.gy=photoTilt.targetGy=36;photoCard.style.transform='';photoGlare.style.transform='';return;}photoCard.style.transform='rotateX('+photoTilt.x.toFixed(2)+'deg) rotateY('+photoTilt.y.toFixed(2)+'deg)';var gx=(photoTilt.gx-50)*photoCard.offsetWidth/100*.58,gy=(photoTilt.gy-50)*photoCard.offsetHeight/100*.58;photoGlare.style.transform='translate3d('+gx.toFixed(1)+'px,'+gy.toFixed(1)+'px,0)';if(!settled)photoTilt.raf=requestAnimationFrame(renderPhotoTilt);}
      function setPhotoTilt(x,y){if(reducedPhotoMotion)return;var rect=photoCard.getBoundingClientRect();photoTilt.dragging=true;photoTilt.targetY=Math.max(-16,Math.min(16,(x-photoGesture.startX)/Math.max(1,rect.width)*32));photoTilt.targetX=Math.max(-16,Math.min(16,-(y-photoGesture.startY)/Math.max(1,rect.height)*32));photoTilt.targetGx=Math.max(0,Math.min(100,(x-rect.left)/Math.max(1,rect.width)*100));photoTilt.targetGy=Math.max(0,Math.min(100,(y-rect.top)/Math.max(1,rect.height)*100));queuePhotoTilt();}
      function resetPhotoTilt(){photoTilt.dragging=false;photoTilt.targetX=photoTilt.targetY=0;photoTilt.targetGx=50;photoTilt.targetGy=36;queuePhotoTilt();}
      var photoCounter=document.createElement('div');photoCounter.className='lini-media-photo-counter';p.appendChild(photoCounter);
      function updatePhotoCounter(){photoCounter.textContent=(photoPos+1)+' / '+photoList.length;}
      var photoChanging=false;
      function changePhoto(next,direction){
        if(photoChanging||next<0||next>=photoList.length)return;
        var nextItem=photoList[next],preload=new Image();
        photoChanging=true;
        preload.onload=function(){
          if(!photoChanging)return;
          node.style.opacity='0';
          var previousSrc=node.src;
          node.onload=function(){
            node.style.opacity='1';
            node.onload=null;
            photoPos=next;updatePhotoCounter();
            setTimeout(function(){photoChanging=false;},240);
          };
          node.onerror=function(){node.style.opacity='1';node.src=previousSrc;node.onload=null;node.onerror=null;photoChanging=false;};
          node.src=preload.src;
        };
        preload.onerror=function(){photoChanging=false;};
        preload.src=nextItem.url;
        if(preload.complete&&preload.naturalWidth>0)preload.onload();
      }
      var photoGesture={startX:0,startY:0,lastX:0,lastY:0,scale:1,tx:0,ty:0,dismissY:0,pinchStart:0,pinchScale:1,panning:false,dismissing:false};
      function photoDistance(a,b){var x=b.clientX-a.clientX,y=b.clientY-a.clientY;return Math.sqrt(x*x+y*y);}
      function paintPhotoTransform(animate){node.style.transition=animate?'transform .22s ease, opacity .22s ease':'none';node.style.transform='translate3d('+photoGesture.tx+'px,'+(photoGesture.ty+photoGesture.dismissY)+'px,0) scale('+photoGesture.scale+')';}
      function resetPhotoZoom(){photoGesture.scale=1;photoGesture.tx=0;photoGesture.ty=0;photoGesture.dismissY=0;photoGesture.panning=false;photoGesture.dismissing=false;paintPhotoTransform(true);}
      photoStage.addEventListener('touchstart',function(e){
        if(photoChanging)return;
        if(e.touches.length===2){
          resetPhotoTilt();photoGesture.pinchStart=photoDistance(e.touches[0],e.touches[1]);
          photoGesture.pinchScale=photoGesture.scale;
          photoGesture.panning=false;
          photoGesture.startX=null;
          if(e.cancelable)e.preventDefault();
        }else if(e.touches.length===1){
          photoGesture.startX=e.touches[0].clientX;photoGesture.startY=e.touches[0].clientY;
          photoGesture.lastX=photoGesture.startX;photoGesture.lastY=photoGesture.startY;
          photoGesture.panning=photoGesture.scale>1.01;
        }
      },{passive:false});
      photoStage.addEventListener('touchmove',function(e){
        if(photoChanging)return;
        if(e.touches.length===2){
          if(e.cancelable)e.preventDefault();
          var distance=photoDistance(e.touches[0],e.touches[1]);
          photoGesture.scale=Math.max(1,Math.min(4,photoGesture.pinchScale*(distance/Math.max(1,photoGesture.pinchStart))));
          if(photoGesture.scale===1){photoGesture.tx=0;photoGesture.ty=0;}
          paintPhotoTransform(false);
        }else if(e.touches.length===1&&photoGesture.scale<=1.01&&!photoGesture.panning){
          var t=e.touches[0],dx=t.clientX-photoGesture.startX,dy=t.clientY-photoGesture.startY;
          if(dy>8&&dy>Math.abs(dx)*1.12){
            if(e.cancelable)e.preventDefault();
            photoGesture.dismissing=true;photoGesture.dismissY=dy;resetPhotoTilt();
            paintPhotoTransform(false);
            p.style.background='rgba(0,0,0,'+Math.max(.12,.96-dy/520)+')';
          }else if(Math.hypot(dx,dy)>6&&!reducedPhotoMotion){
            if(e.cancelable)e.preventDefault();
            setPhotoTilt(t.clientX,t.clientY);
          }
          photoGesture.lastX=t.clientX;photoGesture.lastY=t.clientY;
        }else if(e.touches.length===1&&photoGesture.panning&&photoGesture.scale>1.01){
          if(e.cancelable)e.preventDefault();
          var t=e.touches[0],dx=t.clientX-photoGesture.lastX,dy=t.clientY-photoGesture.lastY;
          var rect=photoStage.getBoundingClientRect(),limitX=(rect.width*(photoGesture.scale-1))/2,limitY=(rect.height*(photoGesture.scale-1))/2;
          photoGesture.tx=Math.max(-limitX,Math.min(limitX,photoGesture.tx+dx));
          photoGesture.ty=Math.max(-limitY,Math.min(limitY,photoGesture.ty+dy));
          photoGesture.lastX=t.clientX;photoGesture.lastY=t.clientY;paintPhotoTransform(false);
        }
      },{passive:false});
      photoStage.addEventListener('touchend',function(e){
        if(photoChanging)return;
        if(e.touches.length===0){
          if(photoGesture.dismissing){
            var dismissDistance=photoGesture.dismissY;
            photoGesture.startX=null;photoGesture.panning=false;
            if(dismissDistance>115){
              photoStage.style.transition='transform .24s ease, opacity .24s ease';
              photoStage.style.transform='translate3d(0,110vh,0) scale(.92)';
              photoStage.style.opacity='0';
              p.style.transition='background .24s ease';p.style.background='rgba(0,0,0,0)';
              setTimeout(closePreview,220);
              photoGesture.dismissing=false;
              return;
            }
            photoGesture.dismissY=0;photoGesture.dismissing=false;paintPhotoTransform(true);p.style.transition='background .22s ease';p.style.background='rgba(0,0,0,.96)';
          }else if(photoGesture.scale<=1.01&&photoGesture.startX!==null){
            var t=e.changedTouches[0],dx=t.clientX-photoGesture.startX,dy=t.clientY-photoGesture.startY;
            if(Math.abs(dx)>42&&Math.abs(dx)>Math.abs(dy)*1.15)changePhoto(photoPos+(dx<0?1:-1),dx<0?1:-1);
          }
          resetPhotoTilt();photoGesture.startX=null;photoGesture.panning=false;
          if(photoGesture.scale<1){resetPhotoZoom();}
        }else if(e.touches.length===1){
          photoGesture.pinchStart=0;
          photoGesture.startX=null;
          photoGesture.lastX=e.touches[0].clientX;photoGesture.lastY=e.touches[0].clientY;
          photoGesture.panning=photoGesture.scale>1.01;
        }
      },{passive:true});
      photoStage.addEventListener('touchcancel',function(){
        photoGesture.startX=null;photoGesture.panning=false;resetPhotoTilt();
        if(photoGesture.dismissing){photoGesture.dismissY=0;photoGesture.dismissing=false;paintPhotoTransform(true);p.style.transition='background .22s ease';}
      },{passive:true});
      updatePhotoCounter();
    }
    else if(item.kind==='audio'){node=document.createElement('audio');node.controls=true;node.autoplay=true;node.src=item.url;node.style.width='100%';p.appendChild(node);}
    else{
      var stage=document.createElement('div');stage.className='lini-video-preview-stage';
      var videoFrame=document.createElement('div');videoFrame.className='lini-video-preview-frame';
      node=document.createElement('video');node.className='lini-video-preview-player';node.src=item.url;node.playsInline=true;node.setAttribute('webkit-playsinline','true');node.preload='metadata';
      var centerPlay=document.createElement('button');centerPlay.type='button';centerPlay.className='lini-video-preview-center-play';centerPlay.setAttribute('aria-label','Воспроизвести видео');centerPlay.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l11-6.5z"/></svg>';
      var top=document.createElement('div');top.className='lini-video-preview-topline';var title=document.createElement('span');title.textContent=item.name||'Видео';
      var expand=document.createElement('button');expand.type='button';expand.className='lini-video-preview-expand';expand.setAttribute('aria-label','На весь экран');expand.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 4H4v4M16 4h4v4M20 16v4h-4M4 16v4h4"/></svg>';top.append(title,expand);
      var controls=document.createElement('div');controls.className='lini-video-preview-controls';
      var play=document.createElement('button');play.type='button';play.className='lini-video-preview-play';play.setAttribute('aria-label','Воспроизвести');play.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l11-6.5z"/></svg>';
      var current=document.createElement('span');current.className='lini-video-preview-time';current.textContent='0:00';
      var seek=document.createElement('div');seek.className='lini-video-preview-seekbar';seek.setAttribute('role','slider');seek.setAttribute('aria-label','Перемотка видео');seek.setAttribute('aria-valuemin','0');seek.setAttribute('aria-valuemax','100');
      var seekFill=document.createElement('i');seekFill.className='lini-video-preview-seekfill';seek.appendChild(seekFill);
      var total=document.createElement('span');total.className='lini-video-preview-time';total.textContent='0:00';
      function stamp(v){v=Math.max(0,Math.floor(Number(v)||0));return Math.floor(v/60)+':'+String(v%60).padStart(2,'0');}
      function syncPlay(){var paused=node.paused;play.innerHTML=paused?'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l11-6.5z"/></svg>':'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5h4v14H7zm6 0h4v14h-4z"/></svg>';play.setAttribute('aria-label',paused?'Воспроизвести':'Пауза');centerPlay.classList.toggle('is-hidden',!paused);}
      function togglePlay(){if(node.paused)node.play().catch(function(){});else node.pause();}
      var seeking=false,pendingSeekRatio=null;
      function seekRatioAt(clientX){var rect=seek.getBoundingClientRect();return Math.max(0,Math.min(1,(clientX-rect.left)/Math.max(1,rect.width)));}
      function previewSeek(clientX){
        if(!Number.isFinite(node.duration)||node.duration<=0)return;
        pendingSeekRatio=seekRatioAt(clientX);
        seekFill.style.width=(pendingSeekRatio*100)+'%';
        current.textContent=stamp(pendingSeekRatio*node.duration);
        seek.setAttribute('aria-valuenow',String(Math.round(pendingSeekRatio*100)));
      }
      function finishSeek(commit){
        if(!seeking)return;
        seeking=false;
        if(commit&&pendingSeekRatio!==null&&Number.isFinite(node.duration)&&node.duration>0){
          node.currentTime=pendingSeekRatio*node.duration;
        }
        pendingSeekRatio=null;
      }
      seek.addEventListener('pointerdown',function(e){
        if(!Number.isFinite(node.duration)||node.duration<=0)return;
        seeking=true;try{seek.setPointerCapture(e.pointerId);}catch(err){}
        previewSeek(e.clientX);if(e.cancelable)e.preventDefault();e.stopPropagation();
      });
      seek.addEventListener('pointermove',function(e){if(seeking)previewSeek(e.clientX);});
      seek.addEventListener('pointerup',function(){finishSeek(true);});
      seek.addEventListener('pointercancel',function(){finishSeek(false);});
      seek.addEventListener('lostpointercapture',function(){finishSeek(true);});
      play.onclick=togglePlay;centerPlay.onclick=togglePlay;node.addEventListener('click',togglePlay);
      var progressFrame=0,lastDisplayedTime=-1;
      function paintProgress(){
        if(seeking||!Number.isFinite(node.duration)||node.duration<=0)return;
        var progress=Math.max(0,Math.min(1,node.currentTime/node.duration));
        seekFill.style.width=(progress*100)+'%';
        seek.setAttribute('aria-valuenow',String(Math.round(progress*100)));
        var shownTime=Math.floor(node.currentTime);
        if(shownTime!==lastDisplayedTime){current.textContent=stamp(shownTime);lastDisplayedTime=shownTime;}
      }
      function animateProgress(){
        if(node.paused||node.ended){progressFrame=0;return;}
        paintProgress();
        progressFrame=requestAnimationFrame(animateProgress);
      }
      function startProgressAnimation(){
        if(progressFrame)return;
        progressFrame=requestAnimationFrame(animateProgress);
      }
      function stopProgressAnimation(){
        if(progressFrame){cancelAnimationFrame(progressFrame);progressFrame=0;}
        paintProgress();
      }
      node.addEventListener('play',function(){syncPlay();startProgressAnimation();});
      node.addEventListener('pause',function(){syncPlay();stopProgressAnimation();});
      node.addEventListener('ended',function(){syncPlay();stopProgressAnimation();});
      function fitVideoFrame(){
        if(!node.videoWidth||!node.videoHeight)return;
        var ratio=node.videoWidth/node.videoHeight,full=p.classList.contains('is-fullscreen');
        var stageRect=stage.getBoundingClientRect();
        var maxW=full?Math.max(180,Math.min(window.innerWidth-24,stageRect.width-24)):Math.min(window.innerWidth*.88,430,Math.max(180,stageRect.width-18));
        var maxH=full?Math.max(180,window.innerHeight-170):Math.min(window.innerHeight*.62,620);
        var width=maxW,height=width/ratio;
        if(height>maxH){height=maxH;width=height*ratio;}
        videoFrame.style.setProperty('width',Math.round(width)+'px','important');
        videoFrame.style.setProperty('height',Math.round(height)+'px','important');
        videoFrame.style.setProperty('aspect-ratio',node.videoWidth+' / '+node.videoHeight,'important');
        videoFrame.style.setProperty('box-sizing','border-box','important');
        videoFrame.dataset.videoRatio=String(ratio);
      }
      node.addEventListener('loadedmetadata',function(){total.textContent=stamp(node.duration);fitVideoFrame();paintProgress();});
      window.addEventListener('resize',fitVideoFrame,{passive:true});
      node.addEventListener('timeupdate',function(){if(!seeking&&!progressFrame)paintProgress();});
      node.addEventListener('seeked',function(){if(!seeking){lastDisplayedTime=-1;paintProgress();}});
      expand.onclick=function(e){e.stopPropagation();var full=p.classList.toggle('is-fullscreen');expand.setAttribute('aria-label',full?'Обычный размер':'На весь экран');expand.innerHTML=full?'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4"/></svg>':'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 4H4v4M16 4h4v4M20 16v4h-4M4 16v4h4"/></svg>';requestAnimationFrame(fitVideoFrame);};
      controls.append(play,current,seek,total);
      videoFrame.append(node,centerPlay);stage.append(videoFrame,top,controls);p.appendChild(stage);syncPlay();
      var swipe={active:false,x:0,y:0,lastX:0,lastY:0,lastAt:0,vx:0,vy:0};
      p.addEventListener('touchstart',function(e){
        if(e.touches.length!==1||!e.target.closest('.lini-video-preview-frame'))return;
        var t=e.touches[0];swipe={active:true,x:t.clientX,y:t.clientY,lastX:t.clientX,lastY:t.clientY,lastAt:Date.now(),vx:0,vy:0};
        p.classList.add('is-dragging');
      },{passive:true});
      p.addEventListener('touchmove',function(e){
        if(!swipe.active||e.touches.length!==1)return;
        var t=e.touches[0],dx=t.clientX-swipe.x,dy=t.clientY-swipe.y,now=Date.now(),dt=Math.max(1,now-swipe.lastAt);
        swipe.vx=(t.clientX-swipe.lastX)/dt;swipe.vy=(t.clientY-swipe.lastY)/dt;swipe.lastX=t.clientX;swipe.lastY=t.clientY;swipe.lastAt=now;
        if(Math.abs(dy)>Math.abs(dx)*.8&&dy>0){
          if(e.cancelable)e.preventDefault();
          var distance=Math.hypot(dx,dy),scale=Math.max(.84,1-distance/(p.classList.contains('is-fullscreen')?3600:5200));
          stage.style.transform='translate3d('+dx+'px,'+dy+'px,0) scale('+scale+')';
          var baseAlpha=p.classList.contains('is-fullscreen')?0.97:0.76;p.style.background='rgba(0,0,0,'+Math.max(.08,baseAlpha-distance/760)+')';
        }
      },{passive:false});
      function finishVideoSwipe(){
        if(!swipe.active)return;
        var dx=swipe.lastX-swipe.x,dy=Math.max(0,swipe.lastY-swipe.y),distance=Math.hypot(dx,dy),speed=Math.hypot(swipe.vx||0,Math.max(0,swipe.vy||0));
        var dismiss=dy>118||Math.abs(dx)>155||(speed>.68&&distance>52);
        swipe.active=false;p.classList.remove('is-dragging');
        if(dismiss){
          var len=Math.max(1,distance),exit=Math.max(window.innerWidth,window.innerHeight)+180;
          stage.style.transition='transform .34s cubic-bezier(.22,.75,.2,1)';
          stage.style.transform='translate3d('+(dx/len*exit)+'px,'+(Math.max(dy,24)/len*exit)+'px,0) scale(.88)';
          p.style.transition='opacity .34s cubic-bezier(.22,.75,.2,1)';p.style.opacity='0';
          setTimeout(closePreview,340);
        }else{
          stage.style.transition='transform .38s cubic-bezier(.2,.8,0,1)';
          stage.style.transform='translate3d(0,0,0) scale(1)';
          p.style.transition='background .38s ease';p.style.background='';
        }
      }
      p.addEventListener('touchend',finishVideoSwipe,{passive:true});
      p.addEventListener('touchcancel',finishVideoSwipe,{passive:true});
    }
    p.addEventListener('click',function(e){if(e.target===p)closePreview();});document.body.appendChild(p);
  }
  window.liniOpenVideoPreview=function(url,name){if(url)openPreview({kind:'video',url:url,name:name||'Видео'});};
  function showTab(type){
    currentType=type;content.innerHTML='';
    tabs.querySelectorAll('button').forEach(function(b){b.classList.toggle('active',b.dataset.type===type);});
    var list=mediaItems.filter(function(item){return item.kind===type;});
    if(!list.length){var empty=document.createElement('div');empty.className='lini-media-empty';empty.textContent=type==='files'?'Файлы появятся здесь, когда в LINI появится отправка документов.':'В этом разделе пока нет вложений.';content.appendChild(empty);}
    else if(type==='photos'||type==='videos'||type==='circles'){
      var grid=document.createElement('div');grid.className='lini-media-grid';
      list.forEach(function(item){var button=document.createElement('button');button.type='button';button.className='lini-media-tile'+(type!=='photos'?' video':'');var img=document.createElement('img');img.loading='lazy';img.src=item.thumb||item.url;img.alt=type==='photos'?'Фотография':'Видео';button.appendChild(img);button.addEventListener('click',function(){openPreview(item);});grid.appendChild(button);});
      content.appendChild(grid);
    }else{
      list.forEach(function(item){
        if(type==='audio'){
          var row=document.createElement('div');row.className='lini-media-row';var main=document.createElement('div');main.className='lini-media-row-main';var title=document.createElement('b');title.textContent='Голосовое сообщение';var audio=document.createElement('audio');audio.controls=true;audio.preload='none';audio.src=item.url;main.append(title,audio);row.appendChild(main);content.appendChild(row);
        }else if(type==='links'){
          var a=document.createElement('a');a.className='lini-media-link';a.href=item.url;a.target='_blank';a.rel='noopener noreferrer';a.textContent=item.url;content.appendChild(a);
        }
      });
    }
    if(mediaHasMore){
      var more=document.createElement('button');more.type='button';more.className='lini-media-tab';more.style.cssText='display:block;width:100%;margin:14px 0;padding:13px;border-radius:14px;';
      more.textContent=mediaLoading?'Загружаем…':'Загрузить ещё';more.disabled=mediaLoading;
      more.addEventListener('click',function(){loadMediaPage(mediaChatId,mediaLoadGeneration);});
      content.appendChild(more);
    }
  }
  function ensureOverlay(){
    if(overlay)return;
    overlay=document.createElement('div');overlay.className='lini-media-backdrop';overlay.innerHTML='<section class="lini-media-panel" role="dialog" aria-modal="true" aria-label="Медиа и файлы"><div class="lini-media-grabber"></div><header class="lini-media-head"><div><div class="lini-media-title">Медиа и файлы</div><div class="lini-media-subtitle">Все вложения этого чата</div></div><button class="lini-media-close" type="button" aria-label="Закрыть">×</button></header><nav class="lini-media-tabs"></nav><div class="lini-media-content"></div></section>';
    var mediaPanel=overlay.querySelector('.lini-media-panel');applyLiniTheme(mediaPanel);
    tabs=overlay.querySelector('.lini-media-tabs');content=overlay.querySelector('.lini-media-content');
    Object.keys(labels).forEach(function(type){var b=document.createElement('button');b.type='button';b.className='lini-media-tab';b.dataset.type=type;b.textContent=labels[type];b.addEventListener('click',function(){showTab(type);});tabs.appendChild(b);});
    overlay.querySelector('.lini-media-close').addEventListener('click',closeOverlay);
    overlay.addEventListener('click',function(e){if(e.target===overlay)closeOverlay();});
    var mediaStartY=0,mediaStartX=0,mediaDragging=false,mediaSwipeArmed=false;
    function startPanelSwipe(e){
      if(e.touches.length!==1)return;
      mediaStartY=e.touches[0].clientY;mediaStartX=e.touches[0].clientX;mediaDragging=true;mediaSwipeArmed=false;
    }
    function movePanelSwipe(e){
      if(!mediaDragging||e.touches.length!==1)return;
      var dy=e.touches[0].clientY-mediaStartY,dx=e.touches[0].clientX-mediaStartX;
      if(Math.abs(dx)>Math.abs(dy)||dy<7)return;
      if(!mediaSwipeArmed&&dy>12){mediaSwipeArmed=true;mediaPanel.style.transition='none';}
      if(mediaSwipeArmed){if(e.cancelable)e.preventDefault();mediaPanel.style.transform='translate3d(0,'+Math.min(360,dy)+'px,0)';overlay.style.backgroundColor='rgba(8,12,9,'+Math.max(.06,.48-dy/700)+')';}
    }
    function finishMediaPanelSwipe(e){
      if(!mediaDragging)return;var dy=e&&e.changedTouches&&e.changedTouches[0]?e.changedTouches[0].clientY-mediaStartY:0;
      mediaDragging=false;mediaPanel.style.transition='transform .28s cubic-bezier(.22,.75,.25,1)';
      if(mediaSwipeArmed&&dy>105){closeOverlay();return;}
      mediaPanel.style.transform='translate3d(0,0,0)';overlay.style.backgroundColor='';
    }
    var swipeZones=[overlay.querySelector('.lini-media-grabber'),overlay.querySelector('.lini-media-head')];
    swipeZones.forEach(function(zone){zone.addEventListener('touchstart',startPanelSwipe,{passive:true});zone.addEventListener('touchmove',movePanelSwipe,{passive:false});zone.addEventListener('touchend',finishMediaPanelSwipe,{passive:true});zone.addEventListener('touchcancel',finishMediaPanelSwipe,{passive:true});});
    document.body.appendChild(overlay);
  }
  function closeOverlay(){if(!overlay)return;closePreview();overlay.classList.remove('is-open');setTimeout(function(){if(overlay&&!overlay.classList.contains('is-open'))overlay.remove();overlay=null;},230);}
  function addItem(kind,url,doc,extra){
    if(!url)return;mediaItems.push(Object.assign({kind:kind,url:url,docId:doc.id,createdAt:doc.data().createdAt},extra||{}));
  }
  async function loadMediaPage(chatId,generation){
    if(!chatId||mediaLoading||generation!==mediaLoadGeneration)return;
    var collection=window.liniMessageCollection;
    if(typeof collection!=='function')return;
    mediaLoading=true;showTab(currentType);
    try{
      var query=collection(chatId).orderBy('createdAt','desc').limit(100);
      if(mediaCursor)query=query.startAfter(mediaCursor);
      var snapshot=await query.get();
      if(generation!==mediaLoadGeneration||chatId!==mediaChatId)return;
      snapshot.forEach(function(doc){
        var m=doc.data()||{};
        if(m.type==='image'){
          var photos=Array.isArray(m.images)&&m.images.length?m.images:[{url:m.imageUrl}];
          photos.forEach(function(photo){if(photo&&photo.url)addItem('photos',photo.url,doc);});
        }else if(m.type==='video_file'&&m.videoUrl){
          var thumb=m.videoUrl.indexOf('/video/upload/')!==-1?m.videoUrl.replace('/video/upload/','/video/upload/so_0,w_420,h_420,c_fill,f_jpg/').replace(/\.(mp4|webm|mov)(\?|$)/i,'.jpg$2'):m.videoUrl;
          addItem('videos',m.videoUrl,doc,{thumb:thumb});
        }else if((m.type==='circle'||m.type==='video')&&m.videoUrl){
          var circleThumb=m.videoUrl.indexOf('/video/upload/')!==-1?m.videoUrl.replace('/video/upload/','/video/upload/so_0,w_420,h_420,c_fill,f_jpg/').replace(/\.(mp4|webm|mov)(\?|$)/i,'.jpg$2'):m.videoUrl;
          addItem('circles',m.videoUrl,doc,{thumb:circleThumb});
        }else if(m.type==='audio'&&m.audioUrl)addItem('audio',m.audioUrl,doc);
        if(m.text){var matches=m.text.match(/https?:\/\/[^\s<>()]+/g)||[];matches.forEach(function(url){addItem('links',url,doc);});}
      });
      if(snapshot.docs.length)mediaCursor=snapshot.docs[snapshot.docs.length-1];
      mediaHasMore=snapshot.docs.length===100;
    }catch(error){
      if(generation===mediaLoadGeneration){content.innerHTML='';var note=document.createElement('div');note.className='lini-media-empty';note.textContent='Не удалось загрузить вложения: '+error.message;content.appendChild(note);}
    }finally{
      if(generation===mediaLoadGeneration){mediaLoading=false;showTab(currentType);}
    }
  }
  window.liniShowChatMedia=async function(){
    var chatId=window.liniGetActiveChatId&&window.liniGetActiveChatId(),collection=window.liniMessageCollection;
    if(!chatId||typeof collection!=='function')return;
    mediaLoadGeneration++;mediaChatId=chatId;mediaCursor=null;mediaHasMore=true;mediaLoading=false;mediaItems=[];
    ensureOverlay();overlay.classList.add('is-open');content.innerHTML='<div class="lini-media-empty">Загружаем вложения…</div>';
    await loadMediaPage(chatId,mediaLoadGeneration);
  };
  window.liniShowChatOptions=function(){
    var old=document.getElementById('liniChatOptions');if(old)old.remove();
    var group=!!(window.liniActiveChatIsGroup&&window.liniActiveChatIsGroup());
    var back=document.createElement('div');back.id='liniChatOptions';back.className='lini-media-backdrop';back.style.zIndex='185';back.style.alignItems='flex-end';
    var panel=document.createElement('section');panel.className='lini-media-panel';applyLiniTheme(panel);panel.style.height='auto';panel.style.maxHeight='60dvh';panel.style.paddingBottom='calc(18px + env(safe-area-inset-bottom))';
    var title=document.createElement('div');title.className='lini-media-title';title.textContent='Настройки чата';panel.append(title);
    function option(label,action){var b=document.createElement('button');b.type='button';b.className='lini-media-tab';b.style.width='100%';b.style.textAlign='left';b.style.marginTop='9px';b.style.padding='14px';b.textContent=label;b.onclick=function(){back.remove();action();};panel.appendChild(b);}
    option('Медиа и файлы',function(){window.liniShowChatMedia();});
    if(group)option('Настройки группы',function(){window.liniOpenGroupSettings&&window.liniOpenGroupSettings();});
    else option('Профиль собеседника',function(){window.liniShowCurrentPersonProfile&&window.liniShowCurrentPersonProfile();});
    var close=document.createElement('button');close.type='button';close.className='lini-media-tab';close.style.cssText='display:block;width:100%;margin-top:12px;padding:13px 14px;border-radius:16px;font-size:12px;font-weight:650;background:var(--surface);color:var(--ink);border:1px solid var(--line);';close.textContent='Закрыть';close.onclick=closeOptions;panel.appendChild(close);
    function closeOptions(){if(back.dataset.closing==='1')return;back.dataset.closing='1';panel.style.transition='transform .24s cubic-bezier(.22,.75,.25,1)';panel.style.transform='translate3d(0,105%,0)';back.style.opacity='0';setTimeout(function(){back.remove();},250);}
    back.appendChild(panel);back.addEventListener('click',function(e){if(e.target===back)closeOptions();});document.body.appendChild(back);requestAnimationFrame(function(){back.classList.add('is-open');});
    panel.addEventListener('touchstart',function(e){if(e.touches.length!==1)return;panel._swipeY=e.touches[0].clientY;panel._swipeX=e.touches[0].clientX;panel.style.transition='none';},{passive:true});
    panel.addEventListener('touchmove',function(e){if(panel._swipeY==null||e.touches.length!==1)return;var dy=e.touches[0].clientY-panel._swipeY,dx=e.touches[0].clientX-panel._swipeX;if(dy>8&&Math.abs(dy)>Math.abs(dx)){panel.style.transform='translate3d(0,'+Math.min(260,dy)+'px,0)';if(e.cancelable)e.preventDefault();}},{passive:false});
    panel.addEventListener('touchend',function(e){if(panel._swipeY==null)return;var dy=e.changedTouches[0].clientY-panel._swipeY;panel._swipeY=null;if(dy>85){closeOptions();return;}panel.style.transition='transform .24s cubic-bezier(.22,.75,.25,1)';panel.style.transform='translate3d(0,0,0)';},{passive:true});
  };
})();
