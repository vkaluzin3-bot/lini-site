(function(){
 'use strict';
 function animate(chip){
  if(!chip||!chip.isConnected)return;
  chip.classList.remove('lini-reaction-pop');
  void chip.offsetWidth;
  chip.classList.add('lini-reaction-pop');
  clearTimeout(chip._liniReactionTimer);
  chip._liniReactionTimer=setTimeout(function(){chip.classList.remove('lini-reaction-pop');},1250);
 }
 function burst(origin,emoji){
  if(!origin)return;
  var cx=origin.left+(origin.width||0)/2,cy=origin.top+(origin.height||0)/2;
  var glyphs=['✦','✧','·','♥','✦','✧'];
  glyphs.forEach(function(glyph,index){
   var p=document.createElement('span');
   p.className='lini-reaction-spark';
   p.textContent=glyph;
   p.setAttribute('aria-hidden','true');
   p.style.cssText='position:fixed;left:'+cx+'px;top:'+cy+'px;z-index:1000001;pointer-events:none;color:var(--lime,#d9f36a);font:700 '+(12+(index%3)*4)+'px/1 -apple-system,sans-serif;text-shadow:0 2px 9px rgba(0,0,0,.24);will-change:transform,opacity';
   document.body.appendChild(p);
   var angle=(-Math.PI/2)+(Math.PI*2*index/glyphs.length),distance=34+(index%2)*18;
   var dx=Math.cos(angle)*distance,dy=Math.sin(angle)*distance;
   var anim=p.animate([
    {transform:'translate(-50%,-50%) scale(.2) rotate(0deg)',opacity:0},
    {transform:'translate(calc(-50% + '+(dx*.58)+'px),calc(-50% + '+(dy*.58)+'px)) scale(1.15) rotate(35deg)',opacity:1,offset:.36},
    {transform:'translate(calc(-50% + '+dx+'px),calc(-50% + '+dy+'px)) scale(.25) rotate(85deg)',opacity:0}
   ],{duration:760,delay:index*18,easing:'cubic-bezier(.16,.78,.22,1)',fill:'forwards'});
   anim.onfinish=function(){p.remove();};anim.oncancel=function(){p.remove();};
  });
 }
 function flyToChip(chip,emoji,origin){
  if(!chip||!chip.isConnected){return;}
  if(!origin||!Number.isFinite(origin.left)||!Number.isFinite(origin.top)){
   var bubble=chip.closest('.bubble'),r=bubble&&bubble.getBoundingClientRect();
   if(r)origin={left:r.left+r.width/2-24,top:r.top+r.height/2-24,width:48,height:48};
  }
  if(!origin){animate(chip);return;}
  var target=chip.getBoundingClientRect();
  var sx=origin.left+(origin.width||0)/2,sy=origin.top+(origin.height||0)/2;
  var tx=target.left+target.width/2,ty=target.top+target.height/2;
  burst(origin,emoji);
  var flyer=document.createElement('span');
  flyer.className='lini-reaction-flight';
  flyer.textContent=emoji;
  flyer.setAttribute('aria-hidden','true');
  flyer.style.cssText='position:fixed;left:'+sx+'px;top:'+sy+'px;z-index:1000002;pointer-events:none;width:76px;height:76px;display:grid;place-items:center;font:64px/1 -apple-system,BlinkMacSystemFont,"Apple Color Emoji",sans-serif;filter:drop-shadow(0 8px 14px rgba(0,0,0,.24));will-change:transform,opacity;transform:translate(-50%,-50%) scale(.25);';
  document.body.appendChild(flyer);
  var dx=tx-sx,dy=ty-sy;
  try{
   var motion=flyer.animate([
    {transform:'translate3d(-50%,-50%,0) scale(.25) rotate(-18deg)',opacity:0,offset:0},
    {transform:'translate3d(-50%,-50%,0) scale(2.05) rotate(8deg)',opacity:1,offset:.14},
    {transform:'translate3d(-50%,-50%,0) scale(1.92) rotate(-4deg)',opacity:1,offset:.66},
    {transform:'translate3d(calc(-50% + '+(dx*.62)+'px),calc(-50% + '+(dy*.62-12)+'px),0) scale(1.22) rotate(5deg)',opacity:1,offset:.83},
    {transform:'translate3d(calc(-50% + '+dx+'px),calc(-50% + '+dy+'px),0) scale(.42) rotate(0deg)',opacity:0,offset:1}
   ],{duration:1320,easing:'cubic-bezier(.2,.72,.18,1)',fill:'forwards'});
   motion.onfinish=function(){flyer.remove();animate(chip);};
   motion.oncancel=function(){flyer.remove();};
  }catch(error){flyer.remove();animate(chip);}
 }
 window.liniAnimateReaction=animate;
 window.liniAnimateReactionAfterSave=function(messageId,emoji,origin){
  var box=document.getElementById('messages');
  if(!box||!messageId||!emoji)return;
  var started=false,observer=null,timer=null;
  function findAndPlay(){
   if(started||!box.isConnected)return false;
   var bubbles=box.querySelectorAll('.bubble[data-message-id]');
   for(var i=0;i<bubbles.length;i++){
    if(bubbles[i].dataset.messageId!==messageId)continue;
    var chips=bubbles[i].querySelectorAll('.message-reaction-chip[data-reaction-emoji]');
    for(var j=0;j<chips.length;j++){
     if(chips[j].dataset.reactionEmoji===emoji){
      started=true;
      if(observer)observer.disconnect();
      if(timer)clearTimeout(timer);
      var chip=chips[j];
      requestAnimationFrame(function(){flyToChip(chip,emoji,origin);});
      return true;
     }
    }
   }
   return false;
  }
  if(findAndPlay())return;
  if(window.MutationObserver){
   observer=new MutationObserver(findAndPlay);
   observer.observe(box,{childList:true,subtree:true,attributes:true,attributeFilter:['data-reaction-emoji']});
  }
  timer=setTimeout(function(){if(observer)observer.disconnect();},3500);
  var attempts=0;
  (function poll(){if(findAndPlay()||++attempts>=70)return;requestAnimationFrame(poll);})();
 };
 document.addEventListener('click',function(event){
  var picker=event.target.closest&&event.target.closest('.message-reaction-picker button');
  if(!picker)return;
  picker.classList.remove('lini-picker-tap');
  void picker.offsetWidth;
  picker.classList.add('lini-picker-tap');
  clearTimeout(picker._liniPickerTimer);
  picker._liniPickerTimer=setTimeout(function(){picker.classList.remove('lini-picker-tap');},360);
  if(navigator.vibrate)try{navigator.vibrate(10);}catch(e){}
 },true);
})();