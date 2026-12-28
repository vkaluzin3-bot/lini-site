(function(){
 'use strict';
 var reduceMotion=window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches;
 function haptic(){if(navigator.vibrate)try{navigator.vibrate(10);}catch(e){}}
 function themeColor(){
  var app=document.querySelector('.app');
  var source=app||document.body;
  var value=getComputedStyle(source).getPropertyValue('--lime').trim();
  return value||'#d9f36a';
 }
 function popBubble(chip){
  var bubble=chip.closest('.bubble');
  if(!bubble||!bubble.animate||reduceMotion)return;
  try{
   bubble.animate([
    {scale:'1 1'},
    {scale:'1.03 .97',offset:.42},
    {scale:'.995 1.008',offset:.72},
    {scale:'1 1'}
   ],{duration:145,easing:'cubic-bezier(.2,.8,.25,1)'});
  }catch(e){}
 }
 function ring(chip){
  if(!chip||!chip.isConnected||reduceMotion)return;
  var rect=chip.getBoundingClientRect();
  var color=themeColor();
  var node=document.createElement('i');
  node.className='lini-reaction-ring';
  node.setAttribute('aria-hidden','true');
  node.style.cssText='position:fixed;left:'+(rect.left+rect.width/2)+'px;top:'+(rect.top+rect.height/2)+'px;width:18px;height:18px;border:1.5px solid '+color+';border-radius:50%;pointer-events:none;z-index:1000001;transform:translate(-50%,-50%);box-shadow:0 0 7px '+color+'55;';
  document.body.appendChild(node);
  try{
   var animation=node.animate([
    {transform:'translate(-50%,-50%) scale(.45)',opacity:.72},
    {transform:'translate(-50%,-50%) scale(2.15)',opacity:0}
   ],{duration:230,easing:'cubic-bezier(.16,.8,.25,1)'});
   animation.onfinish=function(){node.remove();};
   animation.oncancel=function(){node.remove();};
  }catch(e){node.remove();}
 }
 function animate(chip){
  if(!chip||!chip.isConnected)return;
  if(!reduceMotion){
   var emoji=chip.querySelector('.lini-reaction-emoji');
   try{
    if(emoji)emoji.animate([
     {transform:'scale(.4)',opacity:.35,offset:0},
     {transform:'scale(1.25)',opacity:1,offset:.58},
     {transform:'scale(1)',opacity:1}
    ],{duration:280,easing:'cubic-bezier(.34,1.56,.64,1)'});
    chip.animate([
     {scale:'.78',opacity:.55},
     {scale:'1.12',opacity:1,offset:.62},
     {scale:'.97',opacity:1,offset:.82},
     {scale:'1',opacity:1}
    ],{duration:270,easing:'cubic-bezier(.34,1.56,.64,1)'});
   }catch(e){}
   popBubble(chip);
   ring(chip);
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
    {transform:'translateY(5px) scale(.86)',opacity:0},
    {transform:'translateY(-1px) scale(1.05)',opacity:1,offset:.72},
    {transform:'translateY(0) scale(1)',opacity:1}
   ],{duration:180,delay:index*18,easing:'cubic-bezier(.34,1.56,.64,1)'});
   }catch(e){}
  });
 }
 function scanPickers(){document.querySelectorAll('.message-reaction-picker').forEach(animatePicker);}
 if(window.MutationObserver){var pickerObserver=new MutationObserver(scanPickers);pickerObserver.observe(document.body,{childList:true,subtree:true});}
 document.addEventListener('click',function(event){
  var picker=event.target.closest&&event.target.closest('.message-reaction-picker button[data-reaction]');
  if(!picker)return;
  haptic();
  if(reduceMotion)return;
  try{picker.animate([{transform:'translateY(0) scale(1)'},{transform:'translateY(-3px) scale(1.12)'},{transform:'translateY(0) scale(1)'}],{duration:150,easing:'cubic-bezier(.34,1.56,.64,1)'});}catch(e){}
 },true);
 scanPickers();
})();