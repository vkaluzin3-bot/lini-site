(function(){
 'use strict';
 var reduce=window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches;
 function play(node,keyframes,options){
  if(!node||typeof node.animate!=='function'||reduce)return;
  try{node.animate(keyframes,options);}
  catch(e){node.classList.add('lini-reaction-pop');}
 }
 function animate(chip){
  if(!chip||reduce)return;
  /* Web Animations API is used deliberately: it is not cancelled when Firestore
     replaces the message row, because the handler calls this on the fresh chip. */
  play(chip,[
   {transform:'translateY(7px) scale(.62)',opacity:0,boxShadow:'0 0 0 0 rgba(150,180,120,0)'},
   {transform:'translateY(-2px) scale(1.14)',opacity:1,boxShadow:'0 0 0 7px rgba(150,180,120,.20)',offset:.68},
   {transform:'translateY(0) scale(1)',opacity:1,boxShadow:'0 0 0 0 rgba(150,180,120,0)'}
  ],{duration:360,easing:'cubic-bezier(.2,.8,.2,1)',fill:'none'});
  var emoji=chip.querySelector('.lini-reaction-emoji');
  play(emoji,[
   {transform:'scale(.35) rotate(-18deg)',filter:'brightness(1.4)'},
   {transform:'scale(1.32) rotate(7deg)',filter:'brightness(1.2)',offset:.62},
   {transform:'scale(1) rotate(0)',filter:'brightness(1)'}
  ],{duration:360,easing:'cubic-bezier(.22,1.35,.45,1)',fill:'none'});
  var bubble=chip.closest&&chip.closest('.bubble');
  if(bubble)play(bubble,[
   {boxShadow:'0 0 0 0 rgba(150,180,120,0)'},
   {boxShadow:'0 0 0 5px rgba(150,180,120,.12)',offset:.45},
   {boxShadow:'0 0 0 0 rgba(150,180,120,0)'}
  ],{duration:300,easing:'ease-out',fill:'none'});
 }
 window.liniAnimateReaction=animate;
 /* Wait for Firestore's message listener to paint the committed reaction.
    The picker and quick-heart paths do not click an existing chip, so they
    must explicitly request the animation after the write succeeds. */
 window.liniAnimateReactionAfterSave=function(messageId,emoji){
  var box=document.getElementById('messages');
  if(!box||!messageId||!emoji||reduce)return;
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