(function(){
 var running=false,lastLoaded=0,allRows=[];
 function setText(id,value){var node=document.getElementById(id);if(node)node.textContent=value;}
 function format(n){return Number(n||0).toLocaleString('ru-RU');}
 function getDate(m){var v=m&&m.createdAt;return v&&v.toDate?v.toDate():v instanceof Date?v:null;}
 function typeOf(m){
  var t=String(m&&m.type||'').toLowerCase();
  if(['voice','audio','voicemessage','voice_message'].indexOf(t)>=0||m.audioUrl||m.voiceUrl)return 'voice';
  if(['videonote','circle','video_note'].indexOf(t)>=0||m.videoNoteUrl||m.isVideoNote===true||m.videoNote===true||m.kind==='circle')return 'circle';
  if(t==='video'||m.videoUrl)return 'video';
  if(t==='image'||m.imageUrl||Array.isArray(m.images)&&m.images.length)return 'photo';
  return 'other';
 }
 function paintFavoriteWords(rows){
  var host=document.getElementById('mirrorFavoriteWords');if(!host)return;
  var stop=('это этот эта эти тот та те тут там где куда откуда когда тогда если чтобы чтоб что как так же ли бы в во на над под за из от до по о об с со к ко у для при без не ни но а и или да ну вот уже еще ещё очень просто тоже только такой такая такие такой-то которая который которые меня мне мной мною тебя тебе тобой его ее её ей им мы вы они он она оно их наш наша наше наши ваша ваш ваше ваши мой моя мое моё мои твой твоя твое твоё твои свой своя свое своё свои себя кто кого кому чему чего чем чей чья чье чьи потому поэтому пока хотя даже ведь можно нужно надо был была были было быть есть нет все всё весь вся всея раз раза здесь туда сюда этот-то сама сами сам само сама собой собой себе себе-то мне-то тебе-то').split(/\s+/);
  var ignored=new Set(stop),counts=Object.create(null);
  (rows||[]).forEach(function(m){
   if(!m||typeof m!=='object')return;
   var type=String(m.type||'text').toLowerCase();
   if(type!=='text'&&type!=='message')return;
   if(m.deleted===true||m.isDeleted===true||m.system===true||m.isSystem===true)return;
   var value=typeof m.text==='string'?m.text:'';
   if(!value||value==='__LINI_DELETED_FOR_EVERYONE__'||/^\\s*(deleted|message deleted|сообщение удалено)\\s*$/i.test(value))return;
   var words=value.toLocaleLowerCase('ru-RU').match(/[а-яё]{3,}/g)||[];
   words.forEach(function(word){
    if(ignored.has(word)||word.length<3)return;
    counts[word]=(counts[word]||0)+1;
   });
  });
  var ranked=Object.keys(counts).map(function(word){return {word:word,count:counts[word]};}).sort(function(a,b){return b.count-a.count||a.word.localeCompare(b.word,'ru');}).slice(0,5);
  host.innerHTML='';
  if(!ranked.length){var empty=document.createElement('div');empty.className='mirror-words-empty';empty.textContent='Пока недостаточно сообщений, чтобы выделить любимые слова.';host.appendChild(empty);return;}
  var max=ranked[0].count;
  ranked.forEach(function(item,index){
   var row=document.createElement('div');row.className='mirror-word-row';
   var top=document.createElement('div');top.className='mirror-word-top';
   var rank=document.createElement('span');rank.className='mirror-word-rank';rank.textContent=String(index+1).padStart(2,'0');
   var word=document.createElement('strong');word.textContent=item.word;
   var count=document.createElement('small');count.textContent=format(item.count)+' раз';
   top.append(rank,word,count);
   var track=document.createElement('div');track.className='mirror-word-track';
   var fill=document.createElement('i');fill.style.width=Math.max(8,Math.round(item.count/max*100))+'%';track.appendChild(fill);
   row.append(top,track);host.appendChild(row);
  });
 }
 function paintWeek(days){
  var host=document.getElementById('mirrorWeek');if(!host)return;
  var max=Math.max(1,...days.map(function(x){return x.count;}));host.innerHTML='';
  days.forEach(function(day){
   var item=document.createElement('div');item.className='mirror-day';
   var bar=document.createElement('div');bar.className='mirror-day-bar';
   var fill=document.createElement('i');fill.style.height=Math.max(4,Math.round(day.count/max*100))+'%';bar.appendChild(fill);
   var label=document.createElement('b');label.textContent=day.label;
   var count=document.createElement('small');count.textContent=format(day.count);
   item.append(bar,label,count);host.appendChild(item);
  });
  var heatmap=document.getElementById('mirrorWeekHeatmap');
  if(!heatmap){heatmap=document.createElement('div');heatmap.id='mirrorWeekHeatmap';heatmap.className='mirror-week-heatmap';heatmap.setAttribute('aria-label','Тепловая карта активности за неделю');host.parentNode.appendChild(heatmap);}
  heatmap.innerHTML='';
  days.forEach(function(day){
   var cell=document.createElement('div');cell.className='mirror-heat-cell';
   var count=Number(day.count)||0,level=count===0?0:Math.min(4,Math.max(1,Math.ceil(count/max*4)));
   cell.style.setProperty('--activity-level',String(level));
   cell.title=day.label+': '+format(count)+' сообщений';
   cell.setAttribute('aria-label',day.label+': '+format(count)+' сообщений');
   var label=document.createElement('span');label.textContent=day.label;
   var dot=document.createElement('i');dot.setAttribute('aria-hidden','true');
   cell.append(dot,label);heatmap.appendChild(cell);
  });
 }
 function paintWeeklyShareCard(days,rows,userId,weekStart,now){
  var sent=0,all=0,active=0;
  (days||[]).forEach(function(day){all+=Number(day.count)||0;if(day.count>0)active++;});
  (rows||[]).forEach(function(row){var date=getDate(row.m);if(date&&date>=weekStart&&row.m&&row.m.senderId===userId)sent++;});
  setText('mirrorWeeklySent',format(sent));
  setText('mirrorWeeklyActive',active+' активных '+(active===1?'день':active<5?'дня':'дней'));
  setText('mirrorWeeklyAll',format(all)+' всего сообщений');
  var range=document.getElementById('mirrorWeeklyRange');
  if(range)range.textContent=weekStart.toLocaleDateString('ru-RU',{day:'numeric',month:'short'})+' — '+now.toLocaleDateString('ru-RU',{day:'numeric',month:'short'});
  var bars=document.getElementById('mirrorWeeklyBars');
  if(bars){
   bars.innerHTML='';
   var max=Math.max(1,...days.map(function(day){return Number(day.count)||0;}));
   days.forEach(function(day){
    var column=document.createElement('span');
    column.style.height=Math.max(5,Math.round((Number(day.count)||0)/max*100))+'%';
    column.title=day.label+': '+format(day.count);
    column.setAttribute('aria-label',day.label+': '+format(day.count)+' сообщений');
    bars.appendChild(column);
   });
  }
  var button=document.getElementById('mirrorWeeklyShare');
  if(button){button.disabled=false;button.onclick=function(){shareWeeklyCard(days,{sent:sent,total:all,active:active,range:range?range.textContent:''});};}
 }
 function shareWeeklyCard(days,stats){
  var canvas=document.createElement('canvas');canvas.width=1080;canvas.height=1350;
  var ctx=canvas.getContext('2d');if(!ctx)return;
  var gradient=ctx.createLinearGradient(0,0,1080,1350);
  gradient.addColorStop(0,'#1b2a22');gradient.addColorStop(1,'#0d1310');
  ctx.fillStyle=gradient;ctx.fillRect(0,0,1080,1350);
  function rounded(x,y,w,h,r,fill){ctx.beginPath();ctx.moveTo(x+r,y);ctx.arcTo(x+w,y,x+w,y+h,r);ctx.arcTo(x+w,y+h,x,y+h,r);ctx.arcTo(x,y+h,x,y,r);ctx.arcTo(x,y,x+w,y,r);ctx.closePath();ctx.fillStyle=fill;ctx.fill();}
  rounded(62,62,956,1226,48,'rgba(255,255,255,.035)');
  ctx.fillStyle='#d9f36a';ctx.font='700 36px -apple-system,BlinkMacSystemFont,sans-serif';ctx.fillText('lini.',100,150);
  ctx.fillStyle='rgba(236,243,235,.58)';ctx.font='600 22px -apple-system,BlinkMacSystemFont,sans-serif';ctx.textAlign='right';ctx.fillText('MIRROR / WEEKLY',980,148);ctx.textAlign='left';
  ctx.fillStyle='#f0f3ed';ctx.font='800 78px -apple-system,BlinkMacSystemFont,sans-serif';ctx.fillText('ТВОЯ НЕДЕЛЯ',100,305);
  ctx.fillStyle='rgba(236,243,235,.58)';ctx.font='500 25px -apple-system,BlinkMacSystemFont,sans-serif';ctx.fillText(stats.range||'Последние 7 дней',102,355);
  ctx.fillStyle='#d9f36a';ctx.font='800 190px -apple-system,BlinkMacSystemFont,sans-serif';ctx.fillText(String(stats.sent),95,590);
  ctx.fillStyle='rgba(236,243,235,.75)';ctx.font='600 34px -apple-system,BlinkMacSystemFont,sans-serif';ctx.fillText('сообщений отправлено тобой',104,650);
  var max=Math.max(1,...days.map(function(day){return Number(day.count)||0;}));
  var baseY=1035,barW=78,gap=52,startX=112;
  days.forEach(function(day,index){
   var amount=Number(day.count)||0,height=Math.max(14,amount/max*290),x=startX+index*(barW+gap);
   rounded(x,baseY-height,barW,height,22,'rgba(217,243,106,'+(amount?'.88':'.15')+')');
   ctx.fillStyle='rgba(236,243,235,.72)';ctx.font='600 23px -apple-system,BlinkMacSystemFont,sans-serif';ctx.textAlign='center';ctx.fillText(day.label,x+barW/2,1085);
  });
  ctx.textAlign='left';
  ctx.fillStyle='#f0f3ed';ctx.font='700 32px -apple-system,BlinkMacSystemFont,sans-serif';ctx.fillText(stats.active+' активных дней',105,1174);
  ctx.fillStyle='rgba(236,243,235,.56)';ctx.font='500 24px -apple-system,BlinkMacSystemFont,sans-serif';ctx.fillText(format(stats.total)+' сообщений в твоих чатах',105,1220);
  ctx.fillStyle='rgba(236,243,235,.36)';ctx.font='500 20px -apple-system,BlinkMacSystemFont,sans-serif';ctx.fillText('Моменты остаются здесь.',105,1280);
  canvas.toBlob(async function(blob){
   if(!blob)return;
   try{
    var file=new File([blob],'lini-week.png',{type:'image/png'});
    if(navigator.share&&(!navigator.canShare||navigator.canShare({files:[file]}))){await navigator.share({files:[file],title:'Моя неделя в LINI',text:'Моя неделя в LINI MIRROR'});return;}
   }catch(error){if(error&&error.name==='AbortError')return;console.warn('LINI weekly share:',error);}
   try{
    var url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download='lini-week.png';document.body.appendChild(link);link.click();link.remove();
    setTimeout(function(){URL.revokeObjectURL(url);},1500);
   }catch(error){console.warn('LINI weekly card export:',error);}
  },'image/png');
 }
 var awards=[
  {id:'first',cat:'Общение',icon:'✉',name:'Первое слово',desc:'Отправь своё первое сообщение.',metric:'sent',goal:1,rarity:1},
  {id:'100',cat:'Общение',icon:'💬',name:'Есть о чём сказать',desc:'Отправь 2 500 сообщений.',metric:'sent',goal:2500,rarity:1},
  {id:'500',cat:'Общение',icon:'✧',name:'Разговор разогнался',desc:'Отправь 75 000 сообщений.',metric:'sent',goal:75000,rarity:2},
  {id:'1000',cat:'Общение',icon:'✦',name:'Говорун',desc:'Отправь 25 000 сообщений.',metric:'sent',goal:25000,rarity:3},
  {id:'10000',cat:'Общение',icon:'♛',name:'Легенда переписки',desc:'Отправь 250 000 сообщений.',metric:'sent',goal:250000,rarity:4},
  {id:'days7',cat:'Активность',icon:'☀',name:'Вошло в привычку',desc:'Будь активен в 60 разных дней.',metric:'activeDays',goal:60,rarity:1},
  {id:'days30',cat:'Активность',icon:'◷',name:'Постоянство',desc:'Будь активен в 240 разных дней.',metric:'activeDays',goal:240,rarity:2},
  {id:'days100',cat:'Активность',icon:'✧',name:'Своя атмосфера',desc:'Будь активен в 730 разных дней.',metric:'activeDays',goal:730,rarity:3},
  {id:'streak3',cat:'Активность',icon:'🔥',name:'На связи',desc:'Будь активен 30 дней подряд.',metric:'bestStreak',goal:30,rarity:1},
  {id:'streak7',cat:'Активность',icon:'🔥',name:'Проверено временем',desc:'Будь активен 90 дней подряд.',metric:'bestStreak',goal:90,rarity:3},
  {id:'streak30',cat:'Активность',icon:'♨',name:'Железная привычка',desc:'Будь активен 240 дней подряд.',metric:'bestStreak',goal:240,rarity:4},
  {id:'early',cat:'Активность',icon:'🌅',name:'Ранняя пташка',desc:'Отправь 1 000 сообщений с 05:00 до 08:00.',metric:'early',goal:1000,rarity:2},
  {id:'night',cat:'Активность',icon:'☾',name:'Ночная сова',desc:'Отправь 1 000 сообщений с 00:00 до 05:00.',metric:'night',goal:1000,rarity:2},
  {id:'photo1',cat:'Медиа',icon:'▧',name:'Первый кадр',desc:'Отправь 50 фотографий.',metric:'photos',goal:50,rarity:1},
  {id:'photo10',cat:'Медиа',icon:'▤',name:'Своя фотоколлекция',desc:'Отправь 500 фотографий.',metric:'photos',goal:500,rarity:2},
  {id:'photo100',cat:'Медиа',icon:'▣',name:'Фотограф',desc:'Отправь 5 000 фотографий.',metric:'photos',goal:5000,rarity:3},
  {id:'video1',cat:'Медиа',icon:'▶',name:'Мотор, снято!',desc:'Отправь 50 видео.',metric:'videos',goal:50,rarity:1},
  {id:'video25',cat:'Медиа',icon:'▣',name:'Кинооператор',desc:'Отправь 1 500 видео.',metric:'videos',goal:1500,rarity:3},
  {id:'circle1',cat:'Медиа',icon:'◉',name:'Кружочек',desc:'Отправь 50 видеосообщений.',metric:'circles',goal:50,rarity:1},
  {id:'circle25',cat:'Медиа',icon:'◎',name:'Видеодневник',desc:'Отправь 1 000 видеосообщений.',metric:'circles',goal:1000,rarity:3},
  {id:'voice1',cat:'Голос',icon:'♫',name:'Первый голос',desc:'Отправь 50 голосовых сообщений.',metric:'voices',goal:50,rarity:1},
  {id:'voice50',cat:'Голос',icon:'〰',name:'Радиоведущий',desc:'Отправь 1 500 голосовых сообщений.',metric:'voices',goal:1500,rarity:3},
  {id:'media1000',cat:'Медиа',icon:'✺',name:'Архивариус',desc:'Отправь 50 000 фото, видео и голосовых.',metric:'media',goal:50000,rarity:4}
 ];
 function awardIconSvg(id){
  var shapes={
   first:'<path d="M5 7.5h14v9H11l-4 3v-3H5z"/><path d="M8 11h8"/>',
   '100':'<path d="M4.5 6.5h15v10h-8l-4.5 3v-3h-2.5z"/><path d="M8 10h8m-8 3h5"/>',
   '500':'<path d="M3.5 7h12v8h-7l-3.5 2.5V15h-1.5z"/><path d="M9 10h3"/><path d="M14 11h6v7h-3l-2 2v-2"/>',
   '1000':'<path d="M12 3.5l2.4 5 5.5.8-4 3.9.9 5.5-4.8-2.6-4.8 2.6.9-5.5-4-3.9 5.5-.8z"/>',
   '10000':'<path d="M4 8l4 3 4-6 4 6 4-3-2 10H6z"/><path d="M7 21h10"/>',
   days7:'<circle cx="12" cy="12" r="7"/><path d="M12 5V2m0 20v-3M5 12H2m20 0h-3"/>',
   days30:'<circle cx="12" cy="12" r="8"/><path d="M12 7v5l3 2"/>',
   days100:'<circle cx="12" cy="12" r="8"/><path d="M7 13l3 3 7-8"/>',
   streak3:'<path d="M13 3c1 4-2 5-1 8 1-1 2-2 2-3 4 3 5 7 2 11-3 4-10 2-10-3 0-3 2-5 4-7 0 3 1 4 2 4 2-3 0-6 1-10z"/>',
   streak7:'<path d="M12 3c3 4-1 5 2 8 1-1 2-2 2-3 4 4 4 9 0 12-4 3-10 0-10-5 0-3 2-5 4-7 0 3 1 4 2 4"/>',
   streak30:'<path d="M12 3c2 3 0 5 2 7 1-1 2-2 2-3 4 4 4 9 0 12-4 3-10 0-10-5 0-3 2-5 4-7"/><path d="M12 13c2 2 2 5 0 6-2-1-2-4 0-6z"/>',
   early:'<path d="M4 16a8 8 0 0 1 16 0"/><path d="M12 3v3m-8 1 2 2m12-2-2 2M3 19h18"/>',
   night:'<path d="M19 15A8 8 0 0 1 9 5a8 8 0 1 0 10 10z"/><path d="M17 4v3m-1.5-1.5h3"/>',
   photo1:'<rect x="4" y="5" width="16" height="14" rx="2"/><circle cx="9" cy="10" r="1.5"/><path d="m5 17 5-5 3 3 2-2 4 4"/>',
   photo10:'<rect x="6" y="4" width="14" height="15" rx="2"/><path d="M4 8v12h12"/><circle cx="11" cy="9" r="1.5"/><path d="m7 16 4-4 3 3 2-2"/>',
   photo100:'<rect x="3.5" y="5" width="17" height="14" rx="2"/><path d="m5 17 5-5 3 3 2-2 4 4"/><circle cx="9" cy="9" r="1.4"/>',
   video1:'<rect x="4" y="5" width="16" height="14" rx="3"/><path d="m10 9 5 3-5 3z"/>',
   video25:'<rect x="4" y="5" width="16" height="14" rx="2"/><path d="m10 9 5 3-5 3zM2 8v8m20-8v8"/>',
   circle1:'<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/><path d="M12 2v2m10 8h-2"/>',
   circle25:'<circle cx="12" cy="12" r="8"/><path d="M12 4a8 8 0 0 1 8 8M12 8a4 4 0 0 1 4 4"/>',
   voice1:'<path d="M4 12h2l2-5 3 10 3-13 3 16 2-8h1"/>',
   voice50:'<path d="M3 12h3l2-4 3 8 3-12 3 16 2-8h2"/>',
   media1000:'<path d="M5 4h14v16H5z"/><path d="M8 8h8M8 12h8M8 16h5"/><path d="M3 7V2h5m8 0h5v5"/>'
  };
  return '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">'+(shapes[id]||'<path d="M12 3l2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5z"/>')+'</svg>';
 }
 var rarityNames=['','Обычная','Редкая','Эпическая','Легендарная'];
 function rewardFor(a){
  var kind=a.rarity===1?'Значок профиля':a.rarity===2?'Цвет имени':a.rarity===3?'Рамка аватара':'Эффект профиля';
  var title=a.rarity===4?'Титул · '+a.name:a.name;
  return {id:a.id,name:a.name,kind:kind,title:title,rarity:a.rarity,icon:a.icon};
 }
 function rewardCard(reward){
  var card=document.createElement('div');card.className='lini-reward-chip rarity-'+Number(reward.rarity||1);
  var icon=document.createElement('span');icon.className='lini-reward-icon';icon.innerHTML=awardIconSvg(reward.id);
  var copy=document.createElement('span');copy.className='lini-reward-copy';
  var title=document.createElement('b');title.textContent=reward.title||reward.name||'Награда';
  var kind=document.createElement('small');kind.textContent=reward.kind||'Предмет профиля';
  copy.append(title,kind);card.append(icon,copy);return card;
 }
 var rewardSyncTimer=null;
 window.liniScheduleMirrorRewardSync=function(){
  if(rewardSyncTimer)clearTimeout(rewardSyncTimer);
  rewardSyncTimer=setTimeout(function(){rewardSyncTimer=null;if(window.liniLoadMirrorStats)window.liniLoadMirrorStats(true);},1200);
 };
 window.liniShowMirrorRewardNotice=function(names){
  var old=document.getElementById('liniMirrorRewardToast');if(old)old.remove();
  var toast=document.createElement('div');toast.id='liniMirrorRewardToast';toast.className='lini-mirror-reward-toast';
  var title=document.createElement('b');title.textContent='Новая награда профиля';
  var detail=document.createElement('span');detail.textContent=names.join(' · ');
  toast.append(title,detail);document.body.appendChild(toast);
  setTimeout(function(){toast.classList.add('is-visible');},20);
  setTimeout(function(){toast.classList.remove('is-visible');setTimeout(function(){toast.remove();},250);},4200);
 };
 window.liniApplyFeaturedRewardStyle=function(root,data){
  var reward=data&&data.mirrorFeaturedReward;if(!root)return;
  var avatar=root.querySelector('.profile-avatar, .lini-person-head .avatar');
  var name=root.querySelector('#profileNameInput, .lini-person-name');
  var wrap=root.querySelector('.profile-avatar-wrap');
  if(avatar){avatar.style.border='';avatar.style.boxShadow='';avatar.removeAttribute('data-lini-reward');}
  if(name){name.style.color='';name.style.textShadow='';}
  if(wrap){wrap.removeAttribute('data-lini-reward');var oldMark=wrap.querySelector('.lini-profile-reward-mark');if(oldMark)oldMark.remove();}
  if(!reward)return;
  var rarity=Number(reward.rarity||1);
  if(rarity===1&&wrap){var mark=document.createElement('span');mark.className='lini-profile-reward-mark';mark.innerHTML=awardIconSvg(reward.id);wrap.appendChild(mark);}
  if(rarity===2&&name)name.style.color='#579bd5';
  if(rarity===3&&avatar){avatar.style.border='3px solid #a78be2';avatar.style.boxShadow='0 0 0 4px #a78be233,0 0 18px #a78be244';}
  if(rarity===4&&avatar){avatar.style.border='3px solid #d6ad45';avatar.style.boxShadow='0 0 0 4px #d6ad4533,0 0 24px #d6ad4566';}
  if(rarity===4&&name){name.style.color='#d6ad45';name.style.textShadow='0 0 12px #d6ad4544';}
 };
 window.liniApplyPublicRewardStyle=function(dialog,data){window.liniApplyFeaturedRewardStyle(dialog,data);};
 window.liniApplyCompactRewardStyle=function(avatar,reward,name){if(!avatar)return;avatar.style.border='';avatar.style.boxShadow='';if(name){name.style.color='';name.style.textShadow='';}if(!reward)return;var rarity=Number(reward.rarity||1);if(rarity===2&&name)name.style.color='#579bd5';if(rarity===3){avatar.style.border='2px solid #a78be2';avatar.style.boxShadow='0 0 0 3px #a78be233,0 0 13px #a78be244';}if(rarity===4){avatar.style.border='2px solid #d6ad45';avatar.style.boxShadow='0 0 0 3px #d6ad4533,0 0 16px #d6ad4566';if(name){name.style.color='#d6ad45';name.style.textShadow='0 0 10px #d6ad4544';}}};
 window.liniRenderProfileRewards=function(data){
  window.liniApplyFeaturedRewardStyle(document.getElementById('profile'),data);
  var ids=Array.isArray(data&&data.mirrorUnlockedAwards)?data.mirrorUnlockedAwards:[];
  var count=document.getElementById('liniProfileRewardsCount');if(count)count.textContent=ids.length;
};
 window.liniOpenRewardsSheet=function(data,title){
  var old=document.getElementById('liniRewardsSheet');if(old)old.remove();
  data=data||{};var ids=Array.isArray(data.mirrorUnlockedAwards)?data.mirrorUnlockedAwards:[];
  var featuredId=data.mirrorFeaturedReward&&data.mirrorFeaturedReward.id;
  var unlocked=awards.filter(function(a){return ids.indexOf(a.id)>=0&&a.id!==featuredId;}).reverse();
  var overlay=document.createElement('div');overlay.className='lini-rewards-sheet-backdrop';overlay.id='liniRewardsSheet';
  /* The sheet is mounted on body, so copy the active app theme tokens onto it. */
  var themeRoot=document.querySelector('.app');if(themeRoot){var themeStyle=getComputedStyle(themeRoot);['--paper','--ink','--muted','--line','--lime','--surface','--sheet'].forEach(function(token){var value=themeStyle.getPropertyValue(token);if(value)overlay.style.setProperty(token,value.trim());});}
  var panel=document.createElement('section');panel.className='lini-rewards-sheet';panel.setAttribute('role','dialog');panel.setAttribute('aria-modal','true');panel.setAttribute('aria-label',title||'Награды');
  var handle=document.createElement('div');handle.className='lini-rewards-sheet-handle';handle.setAttribute('aria-label','Потяните вниз, чтобы закрыть');
  var top=document.createElement('div');top.className='lini-rewards-sheet-top';var heading=document.createElement('div');var kicker=document.createElement('div');kicker.className='lini-rewards-kicker';kicker.textContent='LINI MIRROR';var h=document.createElement('h2');h.textContent=title||'Награды';var sub=document.createElement('p');sub.textContent=ids.length+' открыто · '+awards.length+' всего';heading.append(kicker,h,sub);var close=document.createElement('button');close.type='button';close.className='lini-rewards-sheet-close';close.textContent='×';close.setAttribute('aria-label','Закрыть');top.append(heading,close);
  var body=document.createElement('div');body.className='lini-rewards-sheet-body';
  if(data.mirrorFeaturedReward){var featuredLabel=document.createElement('div');featuredLabel.className='lini-rewards-featured-label';featuredLabel.textContent='Сейчас на профиле';body.append(featuredLabel,rewardCard(data.mirrorFeaturedReward));}
  if(unlocked.length){var list=document.createElement('div');list.className='lini-rewards-grid';unlocked.forEach(function(a){list.appendChild(rewardCard(rewardFor(a)));});body.appendChild(list);}else{var empty=document.createElement('div');empty.className='lini-rewards-empty';empty.textContent='Пока нет открытых достижений. Они появятся здесь по мере выполнения.';body.appendChild(empty);}
  panel.append(handle,top,body);overlay.appendChild(panel);document.body.appendChild(overlay);
  function closeSheet(){panel.style.transform='translate3d(0,105%,0)';overlay.style.opacity='0';setTimeout(function(){overlay.remove();},190);}
  close.addEventListener('click',closeSheet);overlay.addEventListener('click',function(e){if(e.target===overlay)closeSheet();});
  var startY=0,lastY=0,dragging=false,pointer=null;
  handle.style.touchAction='none';handle.addEventListener('pointerdown',function(e){if(e.pointerType==='mouse'&&e.button!==0)return;dragging=true;pointer=e.pointerId;startY=lastY=e.clientY;panel.style.transition='none';try{handle.setPointerCapture(pointer);}catch(err){}e.preventDefault();});
  handle.addEventListener('pointermove',function(e){if(!dragging||e.pointerId!==pointer)return;lastY=e.clientY;var dy=Math.max(0,lastY-startY);panel.style.transform='translate3d(0,'+dy+'px,0)';e.preventDefault();});
  function endDrag(e){if(!dragging||e.pointerId!==pointer)return;dragging=false;pointer=null;var dy=lastY-startY;panel.style.transition='transform .22s ease';if(dy>85){closeSheet();}else{panel.style.transform='';setTimeout(function(){panel.style.transition='';},230);}}
  handle.addEventListener('pointerup',endDrag);handle.addEventListener('pointercancel',endDrag);
 };
 window.liniBuildPublicRewards=function(data){
  var ids=Array.isArray(data&&data.mirrorUnlockedAwards)?data.mirrorUnlockedAwards:[];
  var unlocked=awards.filter(function(a){return ids.indexOf(a.id)>=0;});
  if(!unlocked.length)return '<div class="lini-rewards-empty">Пока нет открытых наград.</div>';
  var featured=data.mirrorFeaturedReward,wrap=document.createElement('div');wrap.className='lini-public-rewards';
  if(featured)wrap.appendChild(rewardCard(featured));
  unlocked.filter(function(a){return !featured||a.id!==featured.id;}).slice(-4).reverse().forEach(function(a){wrap.appendChild(rewardCard(rewardFor(a)));});
  return wrap.outerHTML;
 };
 async function syncUnlockedRewards(stats){
  var firebase=window.firebase,auth=firebase&&firebase.auth&&firebase.auth(),db=firebase&&firebase.firestore&&firebase.firestore(),user=auth&&auth.currentUser;
  if(!user||!db)return;
  var giftAccount=String(user.email||'').trim().toLowerCase()==='doto30765@gmail.com';
  var earned=giftAccount?awards.slice():awards.filter(function(a){return Number(stats[a.metric]||0)>=a.goal;});
  var ref=db.collection('users').doc(user.uid);
  try{
   var result=await db.runTransaction(async function(tx){
    var snap=await tx.get(ref),data=snap.exists?snap.data()||{}:{};
    var existing=Array.isArray(data.mirrorUnlockedAwards)?data.mirrorUnlockedAwards:[];
    var fresh=earned.filter(function(a){return existing.indexOf(a.id)<0;});
    var ids=existing.concat(fresh.map(function(a){return a.id;}));
    var best=null;
    ids.forEach(function(id){
     var award=awards.find(function(a){return a.id===id;});
     if(award&&(!best||Number(award.rarity||1)>=Number(best.rarity||1)))best=award;
    });
    var featured=best?rewardFor(best):null;
    var oldFeatured=data.mirrorFeaturedReward||null;
    if(fresh.length||JSON.stringify(oldFeatured)!==JSON.stringify(featured)){
     tx.set(ref,{mirrorUnlockedAwards:ids,mirrorFeaturedReward:featured,mirrorRewardsUpdatedAt:firebase.firestore.FieldValue.serverTimestamp()},{merge:true});
    }
    return {ids:ids,featured:featured,fresh:fresh};
   });
   window.liniCurrentProfileData=Object.assign({},window.liniCurrentProfileData||{},{mirrorUnlockedAwards:result.ids,mirrorFeaturedReward:result.featured});
   window.liniRenderProfileRewards(window.liniCurrentProfileData);
   if(result.fresh.length&&window.liniShowMirrorRewardNotice){
    window.liniShowMirrorRewardNotice(result.fresh.map(function(a){return a.name;}));
   }
  }catch(error){console.warn('LINI MIRROR reward sync:',error);}
 }
 function paintAwards(stats){
  window.liniMirrorAwardStats=stats||{};
  stats=stats||{};
  var host=document.getElementById('mirrorAwards');if(!host)return;
  var filter=document.querySelector('[data-mirror-award-filter].active'),category=filter?filter.getAttribute('data-mirror-award-filter'):'Все';
  var list=awards.filter(function(a){var unlocked=Number(stats[a.metric]||0)>=a.goal;return category==='Все'||(category==='Полученные'?unlocked:a.cat===category);});host.innerHTML='';
  list.forEach(function(a){
   var value=Number(stats[a.metric]||0),unlocked=value>=a.goal,progress=Math.min(100,Math.round(value/a.goal*100));
   var card=document.createElement('article');card.className='mirror-award'+(unlocked?' is-unlocked':' is-locked')+' rarity-'+a.rarity;
   var icon=document.createElement('div');icon.className='mirror-award-icon';icon.innerHTML=unlocked?awardIconSvg(a.id):'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 10V7a5 5 0 0 1 10 0v3m-12 0h14v11H5z"/></svg>'; 
   var body=document.createElement('div');body.className='mirror-award-body';
   var top=document.createElement('div');top.className='mirror-award-top';
   var name=document.createElement('strong');name.textContent=a.name;
   var rarity=document.createElement('span');rarity.textContent=rarityNames[a.rarity];
   top.append(name,rarity);
   var desc=document.createElement('small');desc.textContent=unlocked?'Получено · Условие выполнено':a.desc;
   var track=document.createElement('div');track.className='mirror-award-track';
   var fill=document.createElement('i');fill.style.width=progress+'%';track.appendChild(fill);
   var count=document.createElement('div');count.className='mirror-award-progress';count.textContent=format(Math.min(value,a.goal))+' / '+format(a.goal);
   body.append(top,desc,track,count);card.append(icon,body);host.appendChild(card);
  });
  setText('mirrorAwardsCount',format(awards.filter(function(a){return Number(stats[a.metric]||0)>=a.goal;}).length)+' / '+format(awards.length)+' открыто');
  setText('mirrorAwardsButtonCount',document.getElementById('mirrorAwardsCount')?document.getElementById('mirrorAwardsCount').textContent.replace(' открыто',''):'0 / 23');
 }
 window.liniLoadMirrorStats=async function(force){
  if(running||(!force&&Date.now()-lastLoaded<60000))return;
  var firebase=window.firebase,auth=firebase&&firebase.auth&&firebase.auth(),db=firebase&&firebase.firestore&&firebase.firestore(),user=auth&&auth.currentUser;
  if(!user||!db){setText('mirrorMessages','—');setText('mirrorMessagesSub','Войди в аккаунт, чтобы увидеть статистику');return;}
  running=true;setText('mirrorMessagesSub','Собираем итоги…');
  try{
   var now=new Date(),monthStart=new Date(now.getTime()-30*86400000),weekStart=new Date(now);weekStart.setHours(0,0,0,0);weekStart.setDate(weekStart.getDate()-6);
   var chatsSnap=await db.collection('chats').where('participants','array-contains',user.uid).get();
   var chatStats=await Promise.all(chatsSnap.docs.map(async function(chatDoc){
    try{var snap=await chatDoc.ref.collection('messages').get();return {id:chatDoc.id,chat:chatDoc.data()||{},rows:snap.docs.map(function(d){return d.data()||{};})};}
    catch(e){console.warn('Mirror chat stats skipped:',chatDoc.id,e);return {id:chatDoc.id,chat:chatDoc.data()||{},rows:[],error:true};}
   }));
   var all=[],recent=[],top=null,errors=false;
   chatStats.forEach(function(c){
    if(c.error)errors=true;
    var recentRows=[];
    c.rows.forEach(function(m){var row={m:m,chat:c};all.push(row);var ts=getDate(m);if(ts&&ts>=monthStart){recent.push(row);recentRows.push(row);}});
    if(!top||recentRows.length>top.rows.length)top={id:c.id,chat:c.chat,rows:recentRows};
   });
   var sent=0,received=0,media=0,photos=0,videos=0,voices=0,circles=0,early=0,night=0,active=Object.create(null),daily=Object.create(null),week=Array.from({length:7},function(_,i){var d=new Date(weekStart);d.setDate(d.getDate()+i);return {date:d,count:0,label:['Вс','Пн','Вт','Ср','Чт','Пт','Сб'][d.getDay()]};});
   all.forEach(function(row){
    var m=row.m,ts=getDate(m),mine=m.senderId===user.uid,kind=typeOf(m);
    if(mine)sent++;else received++;
    if(mine){
     if(kind==='photo')photos++;
     if(kind==='video')videos++;
     if(kind==='voice')voices++;
     if(kind==='circle')circles++;
     if(['photo','video','voice','circle'].indexOf(kind)>=0)media++;
     if(ts){var hour=ts.getHours();if(hour>=5&&hour<8)early++;if(hour<5)night++;}
    }
    if(ts){var key=ts.getFullYear()+'-'+ts.getMonth()+'-'+ts.getDate();active[key]=true;daily[key]=(daily[key]||0)+1;
     if(ts>=weekStart){var dayIndex=Math.floor((new Date(ts.getFullYear(),ts.getMonth(),ts.getDate())-weekStart)/86400000);if(week[dayIndex])week[dayIndex].count++;}
    }
   });
   var dates=Object.keys(daily).sort(),bestCount=0,bestDate=null,bestStreak=0,run=0,prev=null;
   dates.forEach(function(key){var parts=key.split('-').map(Number),d=new Date(parts[0],parts[1],parts[2]);if(daily[key]>bestCount){bestCount=daily[key];bestDate=d;}if(prev){var gap=(d-prev)/86400000;if(gap===1)run++;else run=1;}else run=1;if(run>bestStreak)bestStreak=run;prev=d;});
   var streak=0,checkDate=new Date(now);checkDate.setHours(0,0,0,0);
   for(var back=0;back<3650;back++){var ck=checkDate.getFullYear()+'-'+checkDate.getMonth()+'-'+checkDate.getDate();if(daily[ck])streak++;else if(back===0){}else break;checkDate.setDate(checkDate.getDate()-1);}
   var stats={sent:sent,activeDays:dates.length,bestStreak:bestStreak,early:early,night:night,photos:photos,videos:videos,voices:voices,circles:circles,media:media,dates:{}};
   /* One-account founder gift: unlock the complete collection for this LINI account only. */
   var isLegendaryGiftAccount=String(user.email||'').trim().toLowerCase()==='doto30765@gmail.com';
   if(isLegendaryGiftAccount){awards.forEach(function(a){stats[a.metric]=Math.max(Number(stats[a.metric]||0),a.goal);});}
   setText('mirrorMessages',format(recent.length));setText('mirrorSent',format(recent.filter(function(x){return x.m.senderId===user.uid;}).length));setText('mirrorReceived',format(recent.filter(function(x){return x.m.senderId!==user.uid;}).length));
   setText('mirrorMedia',format(recent.filter(function(x){return ['photo','video','voice','circle'].indexOf(typeOf(x.m))>=0;}).length));
   setText('mirrorDays',format(Object.keys((function(){var o={};recent.forEach(function(x){var d=getDate(x.m);if(d)o[d.getFullYear()+'-'+d.getMonth()+'-'+d.getDate()]=1;});return o;})()).length));
   setText('mirrorMessagesSub',errors?'Часть диалогов недоступна для подсчёта':'За последние 30 дней');
   setText('mirrorPeriodLabel',now.toLocaleDateString('ru-RU',{day:'numeric',month:'long'}));paintWeek(week);paintWeeklyShareCard(week,all,user.uid,weekStart,now);
   setText('mirrorStreak',format(streak));setText('mirrorBestDay',bestDate?bestDate.toLocaleDateString('ru-RU',{day:'numeric',month:'short'}):'—');setText('mirrorBestDayCount',bestDate?format(bestCount)+' сообщений':'За всё время данных нет');
   paintAwards(stats);
   paintFavoriteWords(all.filter(function(row){return row.m&&row.m.senderId===user.uid;}).map(function(row){return row.m;}));
   syncUnlockedRewards(stats);
   if(top&&top.rows.length){
    var participants=top.chat.participants||[],other=participants.find(function(id){return id!==user.uid;});
    if(top.chat.isGroup){setText('mirrorTopName',top.chat.name||'Группа');setText('mirrorTopAvatar','✦');}
    else if(other){try{var p=await db.collection('publicProfiles').doc(other).get(),d=p.exists?p.data()||{}:{};setText('mirrorTopName',d.displayName||d.username||'Пользователь');var av=document.getElementById('mirrorTopAvatar');if(av&&d.avatarUrl){av.textContent='';av.style.backgroundImage='url("'+String(d.avatarUrl).replace(/"/g,'%22')+'")';av.style.backgroundSize='cover';}}catch(e){setText('mirrorTopName','Личный диалог');}}
    setText('mirrorTopCount',format(top.rows.length)+' сообщений за месяц');
   }else{setText('mirrorTopName','Пока нет данных');setText('mirrorTopCount','Здесь появится твой самый активный диалог');}
   lastLoaded=Date.now();
  }catch(e){console.error('LINI MIRROR stats:',e);setText('mirrorMessagesSub','Не удалось загрузить статистику. Попробуй обновить.');}
  finally{running=false;}
 };
 document.querySelectorAll('[data-mirror-award-filter]').forEach(function(btn){btn.addEventListener('click',function(){document.querySelectorAll('[data-mirror-award-filter]').forEach(function(x){x.classList.toggle('active',x===btn);});paintAwards(window.liniMirrorAwardStats||{});});});
 var achievementsPanel=document.getElementById('mirrorAchievementsPanel');
 var achievementsOpen=document.getElementById('mirrorAchievementsOpen');
 /* Keep the fullscreen collection outside the clipped .app container. */
 if(achievementsPanel&&achievementsPanel.parentNode!==document.body)document.body.appendChild(achievementsPanel);
 function syncAchievementsTheme(){
  var app=document.querySelector('.app');if(!app||!achievementsPanel)return;
  var cs=getComputedStyle(app);
  ['--paper','--ink','--muted','--line','--lime','--surface','--sheet'].forEach(function(key){
   var value=cs.getPropertyValue(key);if(value)achievementsPanel.style.setProperty(key,value);
  });
 }
 function closeMirrorAchievements(){if(!achievementsPanel||achievementsPanel.hidden)return;achievementsPanel.hidden=true;document.documentElement.style.overflow='';document.body.style.overflow='';}
 if(achievementsOpen&&achievementsPanel){
  achievementsOpen.addEventListener('click',function(){syncAchievementsTheme();achievementsPanel.hidden=false;document.documentElement.style.overflow='hidden';document.body.style.overflow='hidden';});
  achievementsPanel.querySelectorAll('[data-mirror-achievements-close]').forEach(function(node){node.addEventListener('click',closeMirrorAchievements);});
  var awardsContent=achievementsPanel.querySelector('.mirror-achievements-content');
  achievementsPanel.addEventListener('touchmove',function(event){if(!awardsContent||!awardsContent.contains(event.target))event.preventDefault();},{passive:false});
  document.addEventListener('keydown',function(event){if(event.key==='Escape')closeMirrorAchievements();});
  var sheet=achievementsPanel.querySelector('.mirror-achievements-sheet'),startY=0;
  var head=achievementsPanel.querySelector('.mirror-achievements-sheet-head');
  if(head){head.addEventListener('touchstart',function(event){startY=event.touches[0].clientY;},{passive:true});head.addEventListener('touchend',function(event){var delta=event.changedTouches[0].clientY-startY;if(delta>90)closeMirrorAchievements();},{passive:true});}
 }
 /* Grant the complete legendary collection as soon as the designated account signs in.
    This is independent of opening the MIRROR tab or sending a message. */
 var giftAuth=window.firebase&&window.firebase.auth&&window.firebase.auth();
 if(giftAuth){
  giftAuth.onAuthStateChanged(function(user){
   if(user&&String(user.email||'').trim().toLowerCase()==='doto30765@gmail.com'){
    setTimeout(function(){syncUnlockedRewards({});},900);
   }
  });
 }
 window.liniMirrorAwardStats={};
 var originalPaint=paintAwards;
 window.liniPaintMirrorAwards=function(stats){window.liniMirrorAwardStats=stats;originalPaint(stats);};
 var oldLoad=window.liniLoadMirrorStats;document.querySelectorAll('.navitem').forEach(function(btn){if(btn.getAttribute('onclick')&&btn.getAttribute('onclick').indexOf("showScreen('mirror'")>=0)btn.addEventListener('click',function(){setTimeout(function(){window.liniLoadMirrorStats(false);},80);});});
 /* Lightweight pointer-driven 3D tilt for the live weekly card. No canvas/WebGL
    and no network work: only transforms and a local glare overlay. */
 (function initWeeklyCardTilt(){
  var card=document.getElementById('mirrorWeeklyCard');
  if(!card||card.dataset.liniTiltReady==='1')return;
  card.dataset.liniTiltReady='1';
  if(window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches)return;
  var section=card.parentElement;
  if(section){section.classList.add('lini-weekly-card-stage');}
  var glare=document.createElement('span');
  glare.className='lini-weekly-card-glare';
  glare.setAttribute('aria-hidden','true');
  card.appendChild(glare);
  var currentX=0,currentY=0,targetX=0,targetY=0,raf=0,active=false;
  function paint(){
   raf=0;
   currentX+=(targetX-currentX)*.16;
   currentY+=(targetY-currentY)*.16;
   card.style.transform='scale(.92) rotateX('+currentX.toFixed(2)+'deg) rotateY('+currentY.toFixed(2)+'deg)';
   glare.style.setProperty('--glare-x',(50+currentY*2.4)+'%');
   glare.style.setProperty('--glare-y',(50-currentX*2.4)+'%');
   if(Math.abs(targetX-currentX)>.08||Math.abs(targetY-currentY)>.08){raf=requestAnimationFrame(paint);}
   else if(!active){card.style.transform='';}
  }
  function schedule(){if(!raf)raf=requestAnimationFrame(paint);}
  function move(e){
   if(!active)return;
   var r=card.getBoundingClientRect();
   var nx=Math.max(-1,Math.min(1,(e.clientX-r.left)/Math.max(1,r.width)*2-1));
   var ny=Math.max(-1,Math.min(1,(e.clientY-r.top)/Math.max(1,r.height)*2-1));
   targetY=nx*15;targetX=-ny*13;schedule();
  }
  function reset(){
   active=false;targetX=0;targetY=0;schedule();
   card.classList.remove('is-tilting');
  }
  card.addEventListener('pointerdown',function(e){
   if(e.pointerType==='mouse'&&e.button!==0)return;
   active=true;card.classList.add('is-tilting');move(e);
  },{passive:true});
  card.addEventListener('pointermove',move,{passive:true});
  card.addEventListener('pointerup',reset,{passive:true});
  card.addEventListener('pointercancel',reset,{passive:true});
  card.addEventListener('pointerleave',reset,{passive:true});
  card.addEventListener('lostpointercapture',reset,{passive:true});
 })();

})();
