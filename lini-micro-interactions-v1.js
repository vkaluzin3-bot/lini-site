(function(){
 'use strict';
 function animate(chip){
  if(!chip||!chip.isConnected)return;
  chip.classList.remove('lini-reaction-pop');
  void chip.offsetWidth;
  chip.classList.add('lini-reaction-pop');
  clearTimeout(chip._liniReactionTimer);
  chip._liniReactionTimer=setTimeout(function(){chip.classList.remove('lini-reaction-pop');},520);
 }
 function flyToChip(chip,emoji,origin){
  if(!chip||!chip.isConnected||!origin||!Number.isFinite(origin.left)||!Number.isFinite(origin.top)){animate(chip);return;}
  var target=chip.getBoundingClientRect();
  var sx=origin.left+(origin.width||0)/2, sy=origin.top+(origin.height||0)/2;
  var tx=target.left+target.width/2, ty=target.top+target.height/2;
  var flyer=document.createElement('span');
  flyer.className='lini-reaction-flight';
  flyer.textContent=emoji;
  flyer.setAttribute('aria-hidden','true');
  flyer.style.left=sx+'px';flyer.style.top=sy+'px';
  document.body.appendChild(flyer);
  var dx=tx-sx,dy=ty-sy;
  var motion;
  try{
   motion=flyer.animate([
    {transform:'translate3d(-50%,-50%,0) scale(1.18) rotate(-9deg)',opacity:0},
    {transform:'translate3d(calc(-50% + '+(dx*.72)+'px),calc(-50% + '+(dy*.72-10)+'px),0) scale(1.08) rotate(4deg)',opacity:1,offset:.58},
    {transform:'translate3d(calc(-50% + '+dx+'px),calc(-50% + '+dy+'px),0) scale(.48) rotate(0deg)',opacity:0}
   ],{duration:390,easing:'cubic-bezier(.22,.78,.18,1)',fill:'forwards'});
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