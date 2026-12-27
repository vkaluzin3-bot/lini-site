(function(){
  var config={
    apiKey:"AIzaSyBSLzmOF85i4tD0QAvrSX-BcqpgCpEb5lE",
    authDomain:"lini-a1bcf.firebaseapp.com",
    projectId:"lini-a1bcf",
    storageBucket:"lini-a1bcf.firebasestorage.app",
    messagingSenderId:"332555890216",
    appId:"1:332555890216:web:a2fb9d3705cd1c45444f1d"
  };
  var liniPerfStart=(window.performance&&performance.now)?performance.now():Date.now(),liniPerfSamples=[],liniPerfSaveTimer=null,liniPerfStarts=Object.create(null);
  var liniPerfBudgets={'first-chat-list-render':1500,'chat-open-cache-render':1000,'chat-composer-ready':1000,'text-message-optimistic-render':100};
  function flushLiniPerf(){liniPerfSaveTimer=null;try{localStorage.setItem('lini-perf-v1',JSON.stringify(liniPerfSamples.slice(-30)));}catch(e){}}
  window.liniGetPerfSamples=function(){return liniPerfSamples.slice();};
  window.liniPerfMark=function(name){try{var now=(window.performance&&performance.now)?performance.now():Date.now(),key=String(name),elapsed=Math.round(now-liniPerfStart),duration=null;if(key==='chat-open-start'||key==='text-message-send-start')liniPerfStarts[key]=now;if(key==='chat-open-cache-render'||key==='chat-composer-ready')duration=liniPerfStarts['chat-open-start']===undefined?null:Math.round(now-liniPerfStarts['chat-open-start']);if(key==='text-message-optimistic-render')duration=liniPerfStarts['text-message-send-start']===undefined?null:Math.round(now-liniPerfStarts['text-message-send-start']);var sample={name:key,elapsedMs:elapsed,durationMs:duration,at:Date.now()};liniPerfSamples.push(sample);if(liniPerfSamples.length>30)liniPerfSamples.shift();console.info('[LINI PERF]',key,duration===null?elapsed+'ms since launch':duration+'ms action duration');var measured=duration===null?elapsed:duration;if(liniPerfBudgets[key]&&measured>liniPerfBudgets[key])console.warn('[LINI PERF BUDGET]',key,measured+'ms > '+liniPerfBudgets[key]+'ms');if(!liniPerfSaveTimer)liniPerfSaveTimer=setTimeout(flushLiniPerf,300);}catch(e){}};
  function setBootStage(stage){window.liniBootStage=stage;var node=document.getElementById('liniBootStatus');if(node)node.textContent=stage;}
  setBootStage('Подключаем Firebase…');
  function load(src){return new Promise(function(resolve,reject){var x=document.createElement('script'),done=false,timer=setTimeout(function(){if(done)return;done=true;x.onload=x.onerror=null;if(x.parentNode)x.parentNode.removeChild(x);reject(new Error('Firebase load timeout'));},18000);x.async=true;x.crossOrigin='anonymous';x.onload=function(){if(done)return;done=true;clearTimeout(timer);resolve();};x.onerror=function(){if(done)return;done=true;clearTimeout(timer);reject(new Error('Firebase network error'));};x.src=src;document.head.appendChild(x);});}
  var messagingSdkPromise=null;
  function ensureMessagingSdk(){
    if(firebase.messaging)return Promise.resolve();
    if(!messagingSdkPromise){messagingSdkPromise=load('https://www.gstatic.com/firebasejs/13.5.1/firebase-messaging-compat.js').catch(function(err){messagingSdkPromise=null;throw err;});}
    return messagingSdkPromise;
  }
  // Start downloading Firebase while the browser is still parsing the page.
  // Waiting for DOMContentLoaded before requesting these SDKs adds avoidable
  // latency on slow mobile connections.
  var firebaseCoreError=null;
  var firebaseCoreReady=(async function(){
    await load('https://www.gstatic.com/firebasejs/13.5.1/firebase-app-compat.js');
    await Promise.all([
      load('https://www.gstatic.com/firebasejs/13.5.1/firebase-auth-compat.js'),
      load('https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore-compat.js')
    ]);
    if(window.liniPerfMark)window.liniPerfMark('firebase-sdks-ready');
  })().catch(function(error){firebaseCoreError=error;});
  document.addEventListener('lini-core-ready',async function(){
    setBootStage('Подготавливаем вход…');
    var message=document.getElementById('authMessage'),form=document.getElementById('authForm');
    var submit=document.getElementById('authSubmit'),password=document.getElementById('authPassword'),forgotPassword=document.getElementById('authForgotPassword');
    var confirm=document.getElementById('authConfirm'),confirmWrap=document.getElementById('authConfirmWrap'),usernameInput=document.getElementById('authUsername'),usernameWrap=document.getElementById('authUsernameWrap');
    var tabs=document.querySelectorAll('[data-auth-mode]'),mode='signup';
    try{var savedAuthMode=localStorage.getItem('lini_auth_mode_v1');if(savedAuthMode==='login'||savedAuthMode==='signup')mode=savedAuthMode;}catch(e){}
    var authScreen=document.getElementById('authScreen');
    var verifyPanel=document.getElementById('authVerify'), verifyText=document.getElementById('authVerifyText');
    var verifyEmail='';
    function say(t,bad){message.textContent=t||'';message.style.color=bad?'#c65d52':'#84975a';}
    function busy(v){submit.disabled=v;submit.style.opacity=v?'.65':'';}
    function showVerification(email,fromLogin){
      verifyEmail=email||verifyEmail;
      document.querySelector('.auth-intro').style.display='none';
      document.querySelector('.auth-tabs').style.display='none';
      form.style.display='none';document.getElementById('authLegal').style.display='none';
      verifyPanel.style.display='block';
      verifyText.textContent=fromLogin?'Аккаунт найден, но почта ещё не подтверждена. Проверь входящие и папку «Спам». Если письма нет, нажми «Отправить письмо ещё раз», затем открой ссылку и вернись сюда.':'Мы отправили ссылку на '+verifyEmail+'. Открой письмо, нажми «Подтвердить почту», затем вернись сюда и нажми кнопку ниже.';
      say('');
    }
    function returnToLogin(){
      verifyPanel.style.display='none';
      document.querySelector('.auth-intro').style.display='block';
      document.querySelector('.auth-tabs').style.display='flex';
      form.style.display='flex';
      setMode('login');
      authScreen.style.display='flex';authScreen.classList.remove('hidden');
      password.value='';confirm.value='';
      say('Введи почту и пароль от существующего аккаунта.');
    }
    function showApp(){verifyPanel.style.display='none';authScreen.classList.add('hidden');setTimeout(function(){authScreen.style.display='none';},280);}
    function setMode(m){mode=m;try{localStorage.setItem('lini_auth_mode_v1',m);}catch(e){}tabs.forEach(function(t){t.classList.toggle('active',t.dataset.authMode===m);});var up=m==='signup';confirmWrap.style.display=up?'flex':'none';usernameWrap.style.display=up?'flex':'none';usernameInput.required=up;confirm.required=up;password.autocomplete=up?'new-password':'current-password';document.getElementById('authTitle').innerHTML=up?'Связь<br><em>начинается.</em>':'Снова<br><em>привет.</em>';document.getElementById('authCopy').textContent=up?'Твои люди, разговоры и моменты. Всё важное — в одном месте.':'Продолжи разговоры там, где остановился.';submit.innerHTML=up?'Создать аккаунт <span>↗</span>':'Войти в LINI <span>↗</span>';document.getElementById('authLegal').style.display=up?'block':'none';if(forgotPassword)forgotPassword.style.display=up?'none':'inline-flex';say('');}
    tabs.forEach(function(t){t.addEventListener('click',function(){setMode(t.dataset.authMode);});});
    if(forgotPassword)forgotPassword.addEventListener('click',async function(){
      var email=document.getElementById('authEmail').value.trim().toLowerCase();
      if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)){say('Сначала введи корректную электронную почту.',true);return;}
      forgotPassword.disabled=true;
      try{
        await liniAuth.sendPasswordResetEmail(email);
        say('Если аккаунт с этой почтой существует, письмо для восстановления уже отправлено. Проверь входящие и спам.');
      }catch(error){
        console.error('LINI password recovery failed:',error);
        say(error&&error.code==='auth/invalid-email'?'Проверь адрес электронной почты.':'Не удалось отправить письмо. Проверь подключение и попробуй позже.',true);
      }finally{forgotPassword.disabled=false;}
    });
    setMode(mode);
    window.liniChangePassword=async function(){
      var user=liniAuth&&liniAuth.currentUser;
      if(!user||!user.email){alert('Сначала войди в аккаунт LINI.');return;}
      var overlay=document.createElement('div');overlay.className='lini-dialog-backdrop';overlay.setAttribute('role','presentation');
      var panel=document.createElement('section');panel.className='lini-dialog';panel.setAttribute('role','dialog');panel.setAttribute('aria-modal','true');panel.setAttribute('aria-label','Изменение пароля');
      panel.style.cssText='width:min(420px,calc(100vw - 36px));padding:22px;box-sizing:border-box;';
      var title=document.createElement('h2');title.textContent='Изменить пароль';title.style.cssText='margin:0 0 8px;font-size:20px;';
      var note=document.createElement('p');note.textContent='Подтверди текущий пароль и задай новый не короче 8 символов.';note.style.cssText='margin:0 0 16px;color:var(--muted);font-size:12px;line-height:1.5;';
      var form=document.createElement('form');form.style.cssText='display:grid;gap:10px;';
      function field(label,autocomplete,placeholder){
        var input=document.createElement('input');input.type='password';input.autocomplete=autocomplete;input.placeholder=placeholder;input.required=true;input.setAttribute('aria-label',label);
        input.style.cssText='width:100%;box-sizing:border-box;border:1px solid var(--line);border-radius:13px;background:var(--field);color:var(--ink);padding:14px;font:inherit;';
        return input;
      }
      var current=field('Текущий пароль','current-password','Текущий пароль');
      var next=field('Новый пароль','new-password','Новый пароль');
      var confirmNext=field('Повтори новый пароль','new-password','Повтори новый пароль');
      var status=document.createElement('p');status.setAttribute('aria-live','polite');status.style.cssText='min-height:18px;margin:0;color:var(--muted);font-size:11px;';
      var actions=document.createElement('div');actions.style.cssText='display:flex;gap:8px;justify-content:flex-end;margin-top:4px;';
      var cancel=document.createElement('button');cancel.type='button';cancel.className='settings-logout';cancel.textContent='Отмена';
      var save=document.createElement('button');save.type='submit';save.className='settings-logout';save.textContent='Сохранить';
      actions.append(cancel,save);form.append(current,next,confirmNext,status,actions);panel.append(title,note,form);overlay.appendChild(panel);document.body.appendChild(overlay);
      function close(){overlay.remove();}
      cancel.addEventListener('click',close);
      overlay.addEventListener('click',function(event){if(event.target===overlay)close();});
      form.addEventListener('submit',async function(event){
        event.preventDefault();
        if(next.value.length<8){status.textContent='Новый пароль должен содержать минимум 8 символов.';return;}
        if(next.value!==confirmNext.value){status.textContent='Новые пароли не совпадают.';return;}
        save.disabled=true;cancel.disabled=true;status.textContent='Подтверждаем аккаунт…';
        try{
          var credential=firebase.auth.EmailAuthProvider.credential(user.email,current.value);
          await user.reauthenticateWithCredential(credential);
          status.textContent='Сохраняем новый пароль…';
          await user.updatePassword(next.value);
          close();alert('Пароль LINI успешно изменён.');
        }catch(error){
          console.error('LINI password change failed:',error);
          status.textContent=error&&error.code==='auth/wrong-password'?'Текущий пароль неверный.':error&&error.code==='auth/too-many-requests'?'Слишком много попыток. Подожди и повтори.':'Не удалось изменить пароль. Проверь текущий пароль и подключение.';
          save.disabled=false;cancel.disabled=false;
        }
      });
      current.focus();
    };
    window.liniLogout=async function(){
      if(!window.liniAuth){say('Сервис входа ещё загружается.',true);return;}
      if(!window.confirm('Выйти из аккаунта LINI на этом устройстве?'))return;
      var accountUid=window.liniAuth.currentUser&&window.liniAuth.currentUser.uid||'';
      try{
        if(window.liniSetPresenceOffline){try{await window.liniSetPresenceOffline();}catch(e){}}
        await window.liniAuth.signOut();
        /* Explicit sign-out must not restore private conversations from this device on the next launch. */
        try{
          if(localStorage.getItem('lini-last-account-uid-v1')===accountUid)localStorage.removeItem('lini-last-account-uid-v1');
          for(var cacheIndex=localStorage.length-1;cacheIndex>=0;cacheIndex--){
            var cacheKey=localStorage.key(cacheIndex)||'';
            if(cacheKey.indexOf('lini-local-state-v1:')===0||
               cacheKey.indexOf('lini-message-cache-v1:')===0||
               cacheKey.indexOf('lini-receipt-cache-v1:')===0||
               cacheKey.indexOf('lini-profile-cache-v1:')===0){
              localStorage.removeItem(cacheKey);
            }
          }
        }catch(cacheError){console.warn('LINI local sign-out cleanup:',cacheError);}
        window.liniCurrentProfileData=null;
        password.value='';confirm.value='';setMode('login');
        verifyPanel.style.display='none';authScreen.style.display='flex';authScreen.classList.remove('hidden');
      }catch(err){alert('Не удалось выйти: '+(err.message||'ошибка авторизации'));}
    };
    document.getElementById('authEye').addEventListener('click',function(){password.type=password.type==='password'?'text':'password';});
    // Render the last locally saved chat list immediately, without waiting for Firebase.
    // The auth listener below still restores the real session and switches to live data.
    var earlyOfflineBootShown=false;
    try{
      if(window.liniStartOfflineCache&&window.liniStartOfflineCache()){
        earlyOfflineBootShown=true;
        window.__liniFinishBoot();
        authScreen.classList.add('hidden');
        authScreen.style.display='none';
      }
    }catch(offlineBootError){console.warn('LINI early cached startup:',offlineBootError);}
    try{
      await firebaseCoreReady;
      if(firebaseCoreError)throw firebaseCoreError;
      setBootStage('Firebase загружен. Проверяем авторизацию…');
      if(!firebase.apps.length)firebase.initializeApp(config);
      window.liniAuth=firebase.auth();window.liniDb=firebase.firestore();
      // Let Firestore detect restrictive mobile networks and select long polling only when needed.
      // Forcing long polling for every connection adds avoidable overhead on normal networks.
      try{window.liniDb.settings({experimentalAutoDetectLongPolling:true});}catch(firestoreSettingsError){console.warn('LINI Firestore transport settings:',firestoreSettingsError);}
      // Enable Firestore's IndexedDB cache without awaiting it on the first-message path.
      // Multi-tab synchronization avoids the single-tab persistence failure where supported.
      // The app's account-scoped local cache still paints immediately while this initializes.
      window.liniFirestoreReady=window.liniDb.enablePersistence({synchronizeTabs:true}).then(function(){
        console.info('LINI Firestore IndexedDB persistence enabled.');return true;
      }).catch(function(error){
        console.warn('LINI Firestore persistence unavailable; using account-scoped app cache:',error&&error.code||error);
        return false;
      });
      window.liniServerTimestamp=firebase.firestore.FieldValue.serverTimestamp;
      window.liniShowApp=showApp;
      window.liniSetAuthMessage=say;
      var liniPushSetupInFlight=false,liniPushSilentRetryCount=0,liniPushRetryTimer=null;
      window.liniEnablePush=async function(silent){
        if(liniPushSetupInFlight)return;
        liniPushSetupInFlight=true;
        var status=document.getElementById('liniPushStatus'),button=document.getElementById('liniEnablePushBtn');
        function setStatus(t,bad){if(status){status.textContent=t;status.style.color=bad?'#d36b62':'';}}
        try{
          if(!window.liniAuth||!window.liniAuth.currentUser)return;
          if(!('serviceWorker' in navigator)||!('Notification' in window)||!window.isSecureContext){if(!silent)setStatus('Этот браузер не поддерживает уведомления.',true);return;}
          var permission=Notification.permission;
          if(permission!=='granted'){
            if(silent)return;
            // Системный запрос должен быть вызван сразу из нажатия пользователя, до любых await.
            permission=await Notification.requestPermission();
          }
          if(permission!=='granted'){setStatus('Разрешение не выдано. Его можно включить в настройках iPhone.',true);return;}
          var intro=document.getElementById('liniPushIntro');if(intro)intro.style.display='none';
          await ensureMessagingSdk();
          if(!firebase.messaging||!firebase.messaging.isSupported||!(await firebase.messaging.isSupported())){if(!silent)setStatus('Уведомления не поддерживаются этим браузером. На iPhone сначала добавь LINI на экран «Домой».',true);return;}
          if(button){button.disabled=true;button.textContent='Подключаем…';}
          var registration=await navigator.serviceWorker.register('./firebase-messaging-sw.js',{scope:'./'});
          await navigator.serviceWorker.ready;
          var messaging=firebase.messaging();
          var token=await messaging.getToken({vapidKey:"BPd9foF6r8b4l0JqWm5REz2idT7VyS35YbdbFT89xqT96n6cLNrAvzc343gVH4ej6jT33fEu499CN0kjR0cQFow",serviceWorkerRegistration:registration});
          if(!token)throw new Error('Firebase не выдал токен устройства.');
          if(!window.liniDb)throw new Error('База данных LINI ещё не готова.');
          var userRef=window.liniDb.collection('users').doc(window.liniAuth.currentUser.uid);
          var privateRef=userRef.collection('private').doc('security');
          // One write, no serial read-before-write. arrayUnion preserves every other
          // device and also repairs a missing/stale registration after a reconnect.
          await privateRef.set({
            pushTokens:firebase.firestore.FieldValue.arrayUnion(token),
            pushEnabled:true,
            pushUpdatedAt:firebase.firestore.FieldValue.serverTimestamp()
          },{merge:true});
          liniPushSilentRetryCount=0;
          if(liniPushRetryTimer){clearTimeout(liniPushRetryTimer);liniPushRetryTimer=null;}
          window.liniPushToken=token;
          var tokenWrap=document.getElementById('liniPushTokenWrap');
          if(tokenWrap)tokenWrap.style.display='none';
          setStatus('Уведомления включены. LINI будет обновлять регистрацию автоматически, повторно разрешать её не нужно.');
          if(button){button.textContent='Уведомления включены';button.style.display='none';}
        }catch(err){
          console.error('LINI push setup:',err);
          setStatus('Не удалось подключить уведомления: '+(err&&err.message?err.message:'ошибка'),true);
          if(button){button.textContent='Повторить подключение';button.style.display='';}
          // Permission is already granted, so retry token registration silently.
          // This recovers from temporary mobile-network or Firestore failures.
          if(silent&&('Notification' in window)&&Notification.permission==='granted'&&navigator.onLine&&liniPushSilentRetryCount<2){
            liniPushSilentRetryCount++;
            if(liniPushRetryTimer)clearTimeout(liniPushRetryTimer);
            liniPushRetryTimer=setTimeout(function(){liniPushRetryTimer=null;if(window.liniEnablePush)window.liniEnablePush(true);},15000*liniPushSilentRetryCount);
          }
        }finally{
          if(button)button.disabled=false;
          liniPushSetupInFlight=false;
        }
      };
      window.addEventListener('online',function(){
        if(!window.liniAuth||!window.liniAuth.currentUser||!('Notification' in window)||Notification.permission!=='granted')return;
        if(liniPushRetryTimer)clearTimeout(liniPushRetryTimer);
        liniPushRetryTimer=setTimeout(function(){liniPushRetryTimer=null;if(window.liniEnablePush)window.liniEnablePush(true);},2500);
      });
      window.liniShowPushOnboarding=function(user){
        if(!user||!user.uid||!('Notification' in window))return;
        if(Notification.permission==='granted'){/* Push token refresh is background maintenance; keep it off the critical first-load network path. */setTimeout(function(){if(document.visibilityState==='visible'&&navigator.onLine)window.liniEnablePush(true);},12000);return;}
        if(Notification.permission==='denied')return;
        var key='lini_push_prompt_v1_'+user.uid;
        try{if(localStorage.getItem(key)==='done')return;}catch(e){}
        if(document.getElementById('liniPushWelcome'))return;
        var overlay=document.createElement('div');
        overlay.id='liniPushWelcome';
        overlay.style.cssText='position:fixed;inset:0;z-index:100000;background:rgba(5,10,10,.68);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);display:flex;align-items:center;justify-content:center;padding:22px;box-sizing:border-box;';
        var card=document.createElement('div');
        card.style.cssText='width:100%;max-width:370px;background:var(--surface);color:var(--ink);border:1px solid var(--line);border-radius:24px;padding:24px;box-sizing:border-box;box-shadow:0 24px 70px rgba(0,0,0,.28);font-family:Manrope,system-ui,sans-serif;';
        var kicker=document.createElement('div');kicker.textContent='УВЕДОМЛЕНИЯ';kicker.style.cssText='font-size:9px;letter-spacing:2px;font-weight:800;color:var(--muted);margin-bottom:12px;';
        var title=document.createElement('div');title.textContent='Не пропускай сообщения';title.style.cssText='font:700 23px/1.12 Manrope,sans-serif;letter-spacing:-.7px;margin-bottom:11px;';
        var copy=document.createElement('p');copy.textContent='Включи уведомления, чтобы видеть новые сообщения, даже когда LINI закрыт. Разрешение понадобится только один раз.';copy.style.cssText='font-size:12px;line-height:1.6;color:var(--muted);margin:0 0 21px;';
        var allow=document.createElement('button');allow.type='button';allow.textContent='Включить уведомления';allow.style.cssText='width:100%;min-height:50px;border:0;border-radius:15px;padding:14px 16px;background:#c9e77a;color:#172017;font:750 13px Manrope,sans-serif;';
        var later=document.createElement('button');later.type='button';later.textContent='Не сейчас';later.style.cssText='width:100%;min-height:42px;border:0;background:transparent;color:var(--muted);padding:10px 8px 0;font:600 12px Manrope,sans-serif;';
        card.appendChild(kicker);card.appendChild(title);card.appendChild(copy);card.appendChild(allow);card.appendChild(later);overlay.appendChild(card);document.body.appendChild(overlay);
        function close(){try{localStorage.setItem(key,'done');}catch(e){}overlay.remove();}
        allow.addEventListener('click',function(){close();window.liniEnablePush(false);});
        later.addEventListener('click',close);
      };
      document.addEventListener('click',function(e){
        if(e.target&&e.target.id==='liniCopyPushTokenBtn'){
          var box=document.getElementById('liniPushToken');if(!box||!box.value)return;
          if(navigator.clipboard&&navigator.clipboard.writeText){navigator.clipboard.writeText(box.value).then(function(){var b=e.target;b.textContent='Скопировано';setTimeout(function(){b.textContent='Скопировать токен';},1800);}).catch(function(){box.select();document.execCommand('copy');});}
          else{box.select();document.execCommand('copy');e.target.textContent='Скопировано';}
        }
      });
    }catch(e){window.__liniFinishBoot();authScreen.style.display='flex';authScreen.classList.remove('hidden');say('Не удалось подключиться к сервисам LINI. Проверь интернет и нажми «Повторить загрузку».',true);submit.disabled=false;submit.innerHTML='Повторить загрузку <span>↻</span>';form.addEventListener('submit',function(retryEvent){retryEvent.preventDefault();window.location.reload();},{once:true});return;}
    form.addEventListener('submit',async function(e){
      e.preventDefault();var email=document.getElementById('authEmail').value.trim().toLowerCase();
      var pass=password.value,username=usernameInput.value.trim().replace(/^@/,''); if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)){say('Проверь адрес электронной почты.',true);return;}
      if(mode==='signup'&&!/^[a-zA-Zа-яА-ЯёЁ0-9_]{3,20}$/.test(username)){say('Никнейм: 3–20 символов, буквы, цифры или _.',true);return;}
      if(pass.length<8){say('Пароль должен содержать минимум 8 символов.',true);return;}
      if(mode==='signup'&&pass!==confirm.value){say('Пароли не совпадают.',true);return;}
      busy(true);submit.textContent='Подожди…';
      try{
        // Set LOCAL persistence for explicit sign-in/registration, not on every app launch.
        try{await liniAuth.setPersistence(firebase.auth.Auth.Persistence.LOCAL);}catch(persistenceError){console.warn('Auth persistence setup unavailable; continuing with browser default:',persistenceError);}
        if(mode==='signup'){
          var usernameLower=username.toLowerCase();
          var cred=await liniAuth.createUserWithEmailAndPassword(email,pass);
          var taken=await liniDb.collection('publicProfiles').where('usernameLower','==',usernameLower).limit(1).get();
          if(!taken.empty){
            await cred.user.delete();
            await liniAuth.signOut();
            say('Этот никнейм уже занят. Выбери другой.',true);
            return;
          }
          var displayName=username;
          await liniDb.collection('users').doc(cred.user.uid).set({uid:cred.user.uid,email:email,displayName:displayName,username:username,usernameLower:usernameLower,createdAt:liniServerTimestamp()});
          await cred.user.sendEmailVerification();
          showVerification(email);
          return;
        }else{
          var login=await liniAuth.signInWithEmailAndPassword(email,pass);
          if(!login.user.emailVerified){
            showVerification(email,true);
            return;
          }
          say('Вход выполнен.');showApp();if(window.liniStartBackend)window.liniStartBackend(login.user);
        }
      }catch(err){var m=err&&err.code||'';if(m==='auth/email-already-in-use')say('Аккаунт с этой почтой уже существует. Войди.',true);else if(m==='auth/invalid-credential'||m==='auth/wrong-password'||m==='auth/user-not-found')say('Неверная почта или пароль.',true);else if(m==='auth/weak-password')say('Пароль слишком простой.',true);else if(m==='auth/too-many-requests')say('Слишком много попыток. Попробуй позже.',true);else say(err.message||'Ошибка Firebase. Проверь настройки проекта.',true);
      }finally{busy(false);submit.innerHTML=mode==='signup'?'Создать аккаунт <span>↗</span>':'Войти в LINI <span>↗</span>';}
    });
    document.getElementById('authCheckVerified').addEventListener('click',async function(){
      var user=liniAuth.currentUser;
      if(!user){say('Сессия не найдена. Войди в аккаунт ещё раз.',true);return;}
      try{await user.reload();user=liniAuth.currentUser;
        if(user&&user.emailVerified){say('Почта подтверждена. Добро пожаловать!');showApp();if(window.liniStartBackend)window.liniStartBackend(user);}
        else say('Пока подтверждение не найдено. Открой ссылку из письма и попробуй ещё раз.',true);
      }catch(err){say('Не удалось проверить почту. Обнови страницу и попробуй снова.',true);}
    });
    document.getElementById('authBackToLogin').addEventListener('click',async function(){
      try{if(liniAuth.currentUser)await liniAuth.signOut();}catch(e){}
      returnToLogin();
    });
    document.getElementById('authResendVerification').addEventListener('click',async function(){
      var user=liniAuth.currentUser;if(!user){say('Сначала войди в аккаунт.',true);return;}
      try{await user.sendEmailVerification();say('Письмо отправлено повторно. Проверь входящие и спам.');}
      catch(err){say(err&&err.code==='auth/too-many-requests'?'Письмо уже отправлялось недавно. Подожди немного.':'Не удалось отправить письмо. Попробуй позже.',true);}
    });
    async function autoCheckVerification(){
      if(document.hidden||verifyPanel.style.display==='none')return;
      var user=liniAuth.currentUser;if(!user)return;
      try{await user.reload();user=liniAuth.currentUser;
        if(user&&user.emailVerified){showApp();if(window.liniStartBackend)window.liniStartBackend(user);}
      }catch(e){}
    }
    window.addEventListener('focus',autoCheckVerification);
    document.addEventListener('visibilitychange',autoCheckVerification);
    var authStateReceived=false;
    var authRestoreFallbackTimer=null;
    setBootStage('Восстанавливаем сессию…');
    authRestoreFallbackTimer=setTimeout(function(){
      if(authStateReceived)return;
      /* Use cached read-only mode only when the browser actually reports offline.
         A slow online session restore must not flash a false "no connection" state. */
      if(!navigator.onLine&&window.liniStartOfflineCache&&window.liniStartOfflineCache()){
        window.__liniFinishBoot();
        showApp();
        return;
      }
      if(!navigator.onLine){
        window.__liniFinishBoot();
        authScreen.style.display='flex';
        authScreen.classList.remove('hidden');
        setMode('login');
        say('Нет подключения к интернету. Проверь сеть и повтори вход.',true);
      }
    },10000);
    liniAuth.onAuthStateChanged(async function(user){
      authStateReceived=true;
      if(window.liniPerfMark)window.liniPerfMark(user&&user.emailVerified?'auth-restored':'auth-no-active-user');
      if(authRestoreFallbackTimer)clearTimeout(authRestoreFallbackTimer);
      if(window.__liniBootFallback)clearTimeout(window.__liniBootFallback);
      window.liniOfflineMode=false;var offlineBanner=document.getElementById('liniOfflineBanner');if(offlineBanner)offlineBanner.remove();
      window.__liniFinishBoot();
      if(user&&user.emailVerified){authScreen.style.display='flex';showApp();if(window.liniStartBackend)window.liniStartBackend(user);if(window.liniShowPushOnboarding)window.liniShowPushOnboarding(user);}
      else if(user&&!user.emailVerified){if(window.liniStopBackend)window.liniStopBackend();authScreen.style.display='flex';authScreen.classList.remove('hidden');showVerification(user.email);}
      else{if(window.liniStopBackendPresence)window.liniStopBackendPresence();if(window.liniStopBackend)window.liniStopBackend();authScreen.style.display='flex';authScreen.classList.remove('hidden');}
    });

  });
})();
