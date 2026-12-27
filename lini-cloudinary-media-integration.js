(function(){
  var CLOUD_NAME='owjeof9n';
  var UPLOAD_PRESET='lini_uploads';

  async function decodeImage(file){
    if(typeof createImageBitmap==='function'){
      try{
        var bitmap=await createImageBitmap(file);
        return {image:bitmap,width:bitmap.width,height:bitmap.height,cleanup:function(){try{bitmap.close();}catch(e){}}};
      }catch(e){}
    }
    var objectUrl=URL.createObjectURL(file);
    try{
      var image=await new Promise(function(resolve,reject){
        var element=new Image();
        element.onload=function(){resolve(element);};
        element.onerror=function(){reject(new Error('Браузер не смог прочитать изображение.'));};
        element.src=objectUrl;
      });
      return {image:image,width:image.naturalWidth,height:image.naturalHeight,cleanup:function(){URL.revokeObjectURL(objectUrl);}};
    }catch(error){URL.revokeObjectURL(objectUrl);throw error;}
  }
  async function imageDimensions(file){
    try{var decoded=await decodeImage(file),size={width:decoded.width||1,height:decoded.height||1};decoded.cleanup();return size;}
    catch(e){return {width:1,height:1};}
  }
  async function compressImage(file,maxSide,maxBytes){
    if(file.type==='image/gif'){if(file.size<=8*1024*1024)return file;throw new Error('GIF слишком большой. Максимум 8 МБ.');}
    var decoded;
    try{decoded=await decodeImage(file);}
    catch(error){
      if(file.size<=8*1024*1024)return file;
      throw new Error('Не удалось прочитать фото для сжатия. Выбери изображение до 8 МБ.');
    }
    var source=decoded.image,scale=Math.min(1,maxSide/Math.max(source.width,source.height));
    var canvas=document.createElement('canvas');
    canvas.width=Math.max(1,Math.round(source.width*scale));
    canvas.height=Math.max(1,Math.round(source.height*scale));
    var context=canvas.getContext('2d');
    if(!context){decoded.cleanup();if(file.size<=8*1024*1024)return file;throw new Error('Не удалось подготовить фото к отправке.');}
    context.fillStyle='#fff';context.fillRect(0,0,canvas.width,canvas.height);
    context.drawImage(source,0,0,canvas.width,canvas.height);decoded.cleanup();
    var quality=.86,blob=await new Promise(function(resolve){canvas.toBlob(resolve,'image/jpeg',quality);});
    while(blob&&blob.size>maxBytes&&quality>.48){
      quality-=.1;
      blob=await new Promise(function(resolve){canvas.toBlob(resolve,'image/jpeg',quality);});
    }
    if(!blob||blob.size>maxBytes){
      if(file.size<=8*1024*1024)return file;
      throw new Error('Не удалось уменьшить фото. Выбери другое изображение.');
    }
    return new File([blob],'lini-image.jpg',{type:'image/jpeg'});
  }

  window.liniUploadCloudinaryMedia=function(file,filename,resourceType,onProgress,timeout){
    return new Promise(function(resolve,reject){
      if(!file||typeof file.size!=='number'||!Number.isFinite(file.size)){
        reject(new Error('Не удалось проверить файл перед загрузкой.'));
        return;
      }
      var maxUploadBytes=resourceType==='image'?8*1024*1024:(resourceType==='video'?80*1024*1024:0);
      if(!maxUploadBytes){
        reject(new Error('Этот тип загрузки не поддерживается.'));
        return;
      }
      if(file.size<=0||file.size>maxUploadBytes){
        reject(new Error(resourceType==='image'?'Фото слишком большое. Максимум 8 МБ.':'Видео или аудио слишком большое. Максимум 80 МБ.'));
        return;
      }
      var form=new FormData();
      form.append('file',file,filename||file.name||'lini-media');
      form.append('upload_preset',UPLOAD_PRESET);
      var xhr=new XMLHttpRequest();
      xhr.open('POST','https://api.cloudinary.com/v1_1/'+CLOUD_NAME+'/'+resourceType+'/upload');
      xhr.timeout=timeout||90000;
      xhr.upload.onprogress=function(event){if(onProgress&&event.lengthComputable)onProgress(event.loaded,event.total);};
      xhr.onload=function(){
        var result={};try{result=JSON.parse(xhr.responseText||'{}');}catch(e){}
        if(xhr.status<200||xhr.status>=300){
          reject(new Error(result.error&&result.error.message||('Сервер хранения ответил ошибкой '+xhr.status+'.')));
          return;
        }
        if(!result.secure_url){reject(new Error('Хранилище не вернуло ссылку на файл.'));return;}
        try{
          var uploadedUrl=new URL(result.secure_url);
          if(uploadedUrl.protocol!=='https:'||uploadedUrl.hostname!=='res.cloudinary.com'||uploadedUrl.pathname.indexOf('/'+CLOUD_NAME+'/')!==0){
            reject(new Error('Хранилище вернуло недопустимую ссылку на файл.'));
            return;
          }
        }catch(urlError){
          reject(new Error('Хранилище вернуло некорректную ссылку на файл.'));
          return;
        }
        resolve(result.secure_url);
      };
      xhr.onerror=function(){reject(new Error('Не удалось соединиться с сервером хранения. Проверь интернет и доступ к нему.'));};
      xhr.ontimeout=function(){reject(new Error('Загрузка файла превысила лимит времени. Проверь интернет и попробуй снова.'));};
      xhr.onabort=function(){reject(new Error('Загрузка файла была прервана.'));};
      xhr.send(form);
    });
  };
  async function uploadImage(file){
    return window.liniUploadCloudinaryMedia(file,file.name||'lini-photo.jpg','image',null,90000);
  }

  var LINI_AVATAR_CACHE_NAME='lini-avatar-binary-v1';
  var liniAvatarLoads=Object.create(null);
  window.liniApplyAvatar=function(element,url,onError){
    if(!element||!url)return;
    url=String(url);
    // Keep the currently visible avatar until the replacement has actually loaded.
    if(url.indexOf('res.cloudinary.com/owjeof9n/image/upload/')!==-1){url=url.replace('/image/upload/','/image/upload/w_160,h_160,c_fill,g_face,q_auto,f_auto/');}
    if(typeof onError==='function')element._liniAvatarOnError=onError;else delete element._liniAvatarOnError;
    if(element.dataset.liniAvatarUrl===url&&element.style.backgroundImage)return;
    element.dataset.liniAvatarUrl=url;
    function avatarLoadFailed(){if(element.isConnected&&element.dataset.liniAvatarUrl===url&&typeof element._liniAvatarOnError==='function')element._liniAvatarOnError(url);}
    element.style.backgroundSize='cover';
    element.style.backgroundPosition='center';
    element.style.backgroundRepeat='no-repeat';
    element.style.color='transparent';
    element.textContent='';
    function applyBlob(blob){
      if(!blob||!element.isConnected||element.dataset.liniAvatarUrl!==url)return;
      try{
        var localUrl=URL.createObjectURL(blob),verify=new Image();
        verify.onload=function(){if(!element.isConnected||element.dataset.liniAvatarUrl!==url)return;var old=element.dataset.liniAvatarObjectUrl;element.style.backgroundImage='url("'+localUrl+'")';element.dataset.liniAvatarObjectUrl=localUrl;if(old){try{URL.revokeObjectURL(old);}catch(e){}}};
        verify.onerror=function(){try{URL.revokeObjectURL(localUrl);}catch(e){}avatarLoadFailed();};
        verify.src=localUrl;
      }catch(e){}
    }
    if(!('caches' in window)||typeof fetch!=='function'||!window.URL||!URL.createObjectURL){
      var preload=new Image();
      preload.onload=function(){if(element.isConnected&&element.dataset.liniAvatarUrl===url)element.style.backgroundImage='url("'+url.replace(/"/g,'%22')+'")';};
      preload.onerror=avatarLoadFailed;
      preload.src=url;
      return;
    }
    var load=liniAvatarLoads[url];
    if(!load){
      load=caches.open(LINI_AVATAR_CACHE_NAME).then(async function(cache){
        var cached=await cache.match(url);
        if(cached)return cached.blob();
        var response=await fetch(url,{mode:'cors',credentials:'omit',cache:'force-cache'});
        if(!response.ok||response.type==='opaque')throw new Error('Avatar cache fetch failed');
        await cache.put(url,response.clone());
        return response.blob();
      }).catch(function(){return null;});
      liniAvatarLoads[url]=load;
      load.finally(function(){if(liniAvatarLoads[url]===load)delete liniAvatarLoads[url];});
    }
    load.then(function(blob){
      if(blob){applyBlob(blob);return;}
      var preload=new Image();
      preload.onload=function(){if(element.isConnected&&element.dataset.liniAvatarUrl===url)element.style.backgroundImage='url("'+url.replace(/"/g,'%22')+'")';};
      preload.onerror=avatarLoadFailed;
      preload.src=url;
    });
  };

  window.changeProfileAvatar=async function(picker){
    var file=picker.files&&picker.files[0];if(!file)return;
    var hint=document.getElementById('profileSaveHint');
    try{
      if(!file.type.startsWith('image/'))throw new Error('Выбери изображение.');
      if(hint)hint.textContent='Загружаем фотографию…';
      var cropped=await window.liniCropAvatar(file);if(!cropped)return;var cropBlob=await (await fetch(cropped)).blob();var croppedFile=new File([cropBlob],'lini-avatar.jpg',{type:'image/jpeg'});var small=await compressImage(croppedFile,900,2*1024*1024);
      var url=await uploadImage(small);
      var user=window.liniAuth.currentUser;
      await window.liniDb.collection('users').doc(user.uid).set({
        avatarUrl:url,
        avatarUpdatedAt:firebase.firestore.FieldValue.serverTimestamp()
      },{merge:true});
      await window.liniDb.collection('publicProfiles').doc(user.uid).set({avatarUrl:url,photoUrl:url,updatedAt:firebase.firestore.FieldValue.serverTimestamp()},{merge:true});
      window.liniCurrentProfileData=Object.assign({},window.liniCurrentProfileData||{},{avatarUrl:url,photoUrl:url});
      if(window.liniRefreshMyChatPreviews)await window.liniRefreshMyChatPreviews(window.liniCurrentProfileData);
      var face=document.getElementById('profileAvatar'),header=document.getElementById('headerProfileAvatar');
      window.liniApplyAvatar(face,url);
      window.liniApplyAvatar(header,url);
      try{localStorage.removeItem('lini-profile-avatar');}catch(e){}
      if(hint)hint.textContent='Фотография сохранена и видна другим пользователям.';
    }catch(err){
      if(hint)hint.textContent='Не удалось сохранить фото: '+err.message;
    }finally{picker.value='';}
  };

  window.sendPhoto=async function(picker){
    var files=Array.from(picker.files||[]);
    if(!files.length)return;
    var chatScreen=document.getElementById('chatScreen');
    var chatId=(window.liniGetActiveChatId&&window.liniGetActiveChatId())||window.liniActiveChatId||(chatScreen&&chatScreen.dataset.chatId)||null;
    var input=document.getElementById('messageInput'),preview=null,previewUrls=[],messageId=null;
    var currentUser=window.liniAuth&&window.liniAuth.currentUser,db=window.liniDb;
    var chatStateSnapshot=(window.liniGetActiveChatState&&window.liniGetActiveChatState())||{};
    if(picker.dataset.liniSending==='1')return;
    picker.dataset.liniSending='1';
    try{
      if(!chatId)throw new Error('Сначала открой диалог.');
      if(!currentUser||!db)throw new Error('Сессия LINI устарела. Войди в аккаунт заново.');
      if(typeof window.liniMessageCollection!=='function')throw new Error('Не удалось подключиться к сообщениям чата. Обнови LINI.');
      if(files.length>12)throw new Error('За один раз можно отправить не больше 12 фотографий.');
      if(files.some(function(file){return !file.type||!file.type.startsWith('image/');}))throw new Error('Выбери только изображения.');
      var localImages=[];
      for(var i=0;i<files.length;i++){
        var dimensions=await imageDimensions(files[i]),width=dimensions.width,height=dimensions.height;
        var localUrl=URL.createObjectURL(files[i]);previewUrls.push(localUrl);
        localImages.push({url:localUrl,width:width,height:height,fileName:files[i].name||'photo'});
      }
      preview=document.createElement('div');preview.className='bubble mine photo-message'+(localImages.length>1?' photo-album':'');preview.style.opacity='.78';
      var gallery=document.createElement('div');gallery.className='lini-photo-grid';gallery.dataset.count=String(localImages.length);
      localImages.forEach(function(item,index){
        var cell=document.createElement('div');cell.className='lini-photo-cell';
        var img=document.createElement('img');img.className='lini-message-image';img.dataset.imageWidth=String(item.width);img.dataset.imageHeight=String(item.height);img.src=item.url;img.alt='Отправляем фотографию '+(index+1);cell.appendChild(img);gallery.appendChild(cell);
      });
      preview.appendChild(gallery);
      var status=document.createElement('small');status.textContent=localImages.length>1?'Отправляем '+localImages.length+' фотографии…':'Отправляем…';preview.appendChild(status);
      document.getElementById('messages').appendChild(preview);if(window.liniScrollLatest)window.liniScrollLatest();

      /* Two bounded workers cut album upload time without decoding all
         selected photos at once. Results stay in the user's original order. */
      var uploadedImages=new Array(files.length),nextFileIndex=0,uploadErrors=[];
      async function uploadPhotoWorker(){
        while(true){
          var fileIndex=nextFileIndex++;
          if(fileIndex>=files.length)return;
          try{
            var compressed=await compressImage(files[fileIndex],1400,1500*1024);
            var uploadedUrl=await uploadImage(compressed);
            uploadedImages[fileIndex]={url:uploadedUrl,width:localImages[fileIndex].width,height:localImages[fileIndex].height,fileName:files[fileIndex].name||'photo'};
            if(status)status.textContent=files.length>1?'Загружено '+uploadedImages.filter(Boolean).length+' из '+files.length+'…':'Загружаем фотографию…';
          }catch(uploadError){uploadErrors.push(uploadError);return;}
        }
      }
      var uploadWorkers=[];
      for(var workerIndex=0;workerIndex<Math.min(2,files.length);workerIndex++)uploadWorkers.push(uploadPhotoWorker());
      await Promise.all(uploadWorkers);
      if(uploadErrors.length)throw uploadErrors[0];
      if(!window.liniAuth||!window.liniAuth.currentUser||window.liniAuth.currentUser.uid!==currentUser.uid||window.liniDb!==db)throw new Error('Аккаунт изменился во время загрузки. Фото не отправлено.');

      var isSaved=window.liniIsSavedChat&&window.liniIsSavedChat(chatId),chatRef=isSaved?null:window.liniDb.collection('chats').doc(chatId),senderId=window.liniAuth.currentUser.uid;
      if(isSaved&&window.liniEnsureSavedChat)await window.liniEnsureSavedChat();
      if(!window.liniAuth||!window.liniAuth.currentUser||window.liniAuth.currentUser.uid!==currentUser.uid||window.liniDb!==db)throw new Error('Аккаунт изменился во время загрузки. Фото не отправлено.');
      if(window.liniStopTyping)window.liniStopTyping(chatId,true);
      var messageRef=window.liniMessageCollection(chatId).doc();messageId=messageRef.id;
      preview.dataset.messageId=messageId;preview.dataset.createdAtMs=String(Date.now());
      if(window.liniRegisterPendingMessageBubble)window.liniRegisterPendingMessageBubble(messageId,preview);
      var firstImage=uploadedImages[0],now=firebase.firestore.FieldValue.serverTimestamp();
      var payload={senderId:senderId,type:'image',imageUrl:firstImage.url,fileName:firstImage.fileName,imageWidth:firstImage.width,imageHeight:firstImage.height,createdAt:now};
      if(uploadedImages.length>1)payload.images=uploadedImages;
      var photoChatPatch=null;
      if(!isSaved){
        var chatData=chatStateSnapshot;
        photoChatPatch={lastMessage:uploadedImages.length>1?'📷 '+uploadedImages.length+' фотографии':'📷 Фото',lastSenderId:senderId,lastSenderName:(window.liniCurrentProfileData||{}).displayName||(window.liniCurrentProfileData||{}).username||'Участник',updatedAt:now,lastMessageAt:now};
        photoChatPatch['typing.'+senderId]=false;photoChatPatch['typingAt.'+senderId]=now;
        Object.assign(photoChatPatch,window.liniBuildUnreadCountsPatch?window.liniBuildUnreadCountsPatch(chatData.participants||[],senderId):{});
      }
      function finishPhotoSave(){
        var savedPreviewImages=preview?preview.querySelectorAll('img.lini-message-image'):[];
        uploadedImages.forEach(function(item,index){if(savedPreviewImages[index])savedPreviewImages[index].src=item.url;});
        if(photoChatPatch)chatRef.update(photoChatPatch).catch(function(metaError){console.warn('LINI photo preview update failed after message save:',metaError);});
        if(!isSaved&&window.liniNotifyPush&&window.liniAuth&&window.liniAuth.currentUser&&window.liniAuth.currentUser.uid===currentUser.uid)window.liniNotifyPush(messageRef.id,chatId);
        if(preview&&preview.isConnected){var pendingStatus=preview.querySelector('small');if(pendingStatus)pendingStatus.remove();preview.style.opacity='1';}
      }
      var photoWritePromise=messageRef.set(payload).then(function(){return {ok:true};},function(error){return {ok:false,error:error};});
      var photoWriteTimer=null,photoWriteResult=await Promise.race([photoWritePromise,new Promise(function(resolve){photoWriteTimer=setTimeout(function(){resolve({pending:true});},8000);})]);
      if(photoWriteTimer)clearTimeout(photoWriteTimer);
      if(photoWriteResult.pending){
        var previewImages=preview?preview.querySelectorAll('img.lini-message-image'):[];
        uploadedImages.forEach(function(item,index){if(previewImages[index])previewImages[index].src=item.url;});
        if(status)status.textContent='Фото загружено, ожидает подтверждения сети…';
        photoWritePromise.then(function(result){
          if(result.ok)finishPhotoSave();
          else if(status&&status.isConnected)status.textContent='Не удалось сохранить фотографии';
        });
        return;
      }
      if(!photoWriteResult.ok)throw photoWriteResult.error;
      finishPhotoSave();
      
    }catch(err){
      if(window.liniRecoverAfterSendError)window.liniRecoverAfterSendError(err,'photo-send');
      if(preview)preview.remove();
      if(messageId&&typeof messageBubbleMap!=='undefined')delete messageBubbleMap[messageId];
      alert('Не удалось отправить фото: '+err.message);
    }finally{
      previewUrls.forEach(function(url){try{URL.revokeObjectURL(url);}catch(e){}});
      picker.value='';picker.dataset.liniSending='0';
      if(input)input.focus({preventScroll:true});
    }
  };
})();
