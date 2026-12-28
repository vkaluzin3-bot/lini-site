(function(){
 'use strict';
 var reduce=window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches;
 function animate(chip){
  if(!chip||!chip.isConnected)return;
  /* Class-based motion is deliberate: older LINI styles set transform:none!important,
     which suppresses transform animations created through the Web Animations API. */
  chip.classList.remove('lini-reaction-pop');
  var bubble=chip.closest&&chip.closest('.bubble');
  if(bubble)bubble.classList.remove('lini-reaction-wave');
  void chip.offsetWidth;
  chip.classList.add('lini-reaction-pop');
  if(bubble){
   void bubble.offsetWidth;
   bubble.classList.add('lini-reaction-wave');
  }
  clearTimeout(chip._liniReactionTimer);
  chip._liniReactionTimer=setTimeout(function(){chip.classList.remove('lini-reaction-pop');},720);
  if(bubble){
   clearTimeout(bubble._liniReactionTimer);
   bubble._liniReactionTimer=setTimeout(function(){bubble.classList.remove('lini-reaction-wave');},520);
  }
 }
 window.liniAnimateReaction=animate;
 /* Wait for Firestore's message listener to paint the committed reaction.
    The picker and quick-heart paths do not click an existing chip, so they
    must explicitly request the animation after the write succeeds. */
 window.liniAnimateReactionAfterSave=function(messageId,emoji){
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
      requestAnimationFrame(function(){animate(chips[j]);});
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
  /* Also cover an update that lands without a child-list mutation. */
  var attempts=0;
  (function poll(){
   if(findAndPlay()||++attempts>=70)return;
   requestAnimationFrame(poll);
  })();
 };
 document.addEventListener('click',function(event){
  var picker=event.target.closest&&event.target.closest('.message-reaction-picker button');
  if(!picker)return;
  play(picker,[
   {transform:'scale(.88)'},
   {transform:'translateY(-4px) scale(1.08)',offset:.55},
   {transform:'translateY(0) scale(1)'}
  ],{duration:230,easing:'cubic-bezier(.22,1.35,.45,1)',fill:'none'});
  if(navigator.vibrate)try{navigator.vibrate(10);}catch(e){}
 },true);
})();