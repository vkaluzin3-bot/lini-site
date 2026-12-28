(function(){
 'use strict';
 var reduceMotion=window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches;
 function haptic(){if(navigator.vibrate)try{navigator.vibrate(10);}catch(e){}}
 function animate(chip){
  if(!chip||!chip.isConnected)return;
  if(!reduceMotion){
   var emoji=chip.querySelector('.lini-reaction-emoji');
   try{
    chip.animate([
     {transform:'translateY(3px) scale(.65)',opacity:0},
     {transform:'translateY(0) scale(1.03)',opacity:1,offset:.72},
     {transform:'translateY(0) scale(1)',opacity:1}
    ],{duration:180,easing:'cubic-bezier(.22,1,.36,1)'});
    if(emoji)emoji.animate([
     {transform:'translateY(2px) scale(.72)',opacity:0},
     {transform:'translateY(0) scale(1)',opacity:1}
    ],{duration:150,easing:'cubic-bezier(.22,1,.36,1)'});
    var count=chip.querySelector('.lini-reaction-count');
    if(count)count.animate([
     {transform:'translateY(3px)',opacity:0},
     {transform:'translateY(0)',opacity:1}
    ],{duration:110,easing:'cubic-bezier(.22,1,.36,1)'});
   }catch(e){}
  }
  haptic();
 }
 window.liniAnimateReaction=animate;
 window.liniAnimateReactionAfterSave=function(messageId,emoji){
  var box=document.getElementById('messages');if(!box||!messageId||!emoji)return;
  var done=false,observer=null,timer=null;
  function findAndPlay(){
   if(done||!box.isConnected)return false;
   var bubbles=box.querySelectorAll('.bubble[data-message-id]');
   for(var i=0;i<bubbles.length;i++){
    if(bubbles[i].dataset.messageId!==messageId)continue;
    var chips=bubbles[i].querySelectorAll('.message-reaction-chip[data-reaction-emoji]');
    for(var j=0;j<chips.length;j++)if(chips[j].dataset.reactionEmoji===emoji){
     done=true;
     if(observer)observer.disconnect();
     if(timer)clearTimeout(timer);
     var target=chips[j];
     requestAnimationFrame(function(){animate(target);});
     return true;
    }
   }
   return false;
  }
  if(findAndPlay())return;
  if(window.MutationObserver){observer=new MutationObserver(findAndPlay);observer.observe(box,{childList:true,subtree:true,attributes:true,attributeFilter:['data-reaction-emoji']});}
  timer=setTimeout(function(){if(observer)observer.disconnect();},1400);
  var attempts=0;(function poll(){if(findAndPlay()||++attempts>=40)return;requestAnimationFrame(poll);})();
 };
 function animatePicker(picker){
  if(!picker||picker.dataset.liniStaggered==='1')return;
  picker.dataset.liniStaggered='1';
  var buttons=picker.querySelectorAll('button[data-reaction]');
  Array.prototype.forEach.call(buttons,function(button,index){
   if(reduceMotion)return;
   try{button.animate([
    {transform:'translateY(4px) scale(.94)',opacity:0},
    {transform:'translateY(0) scale(1)',opacity:1}
   ],{duration:160,delay:index*14,easing:'cubic-bezier(.22,1,.36,1)'});
   }catch(e){}
  });
 }
 function scanPickers(){document.querySelectorAll('.message-reaction-picker').forEach(animatePicker);}
 if(window.MutationObserver){var pickerObserver=new MutationObserver(scanPickers);pickerObserver.observe(document.body,{childList:true,subtree:true});}
 document.addEventListener('click',function(event){
  var picker=event.target.closest&&event.target.closest('.message-reaction-picker button[data-reaction]');
  if(!picker)return;
  haptic();
 },true);
 scanPickers();
})();