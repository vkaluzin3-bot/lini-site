(function(){
 'use strict';
 var reduceMotion=window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches;
 function haptic(){if(navigator.vibrate)try{navigator.vibrate(10);}catch(e){}}
 function themeColor(){
  var root=getComputedStyle(document.documentElement);
  var body=getComputedStyle(document.body);
  return root.getPropertyValue('--lime').trim()||body.getPropertyValue('--lime').trim()||'#d9f36a';
 }
 function popBubble(chip){
  var bubble=chip.closest('.bubble');
  if(!bubble||!bubble.animate||reduceMotion)return;
  try{bubble.animate([
   {transform:'scale(1,1)'},
   {transform:'scale(1.03,.97)',offset:.42},
   {transform:'scale(.995,1.008)',offset:.72},
   {transform:'scale(1,1)'}
  ],{duration:145,easing:'cubic-bezier(.2,.8,.25,1)'});
  }catch(e){}
 }
 function ringAndSparks(chip){
  if(!chip||!chip.isConnected||reduceMotion)return;
  var r=chip.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2,color=themeColor();
  var ring=document.createElement('i');
  ring.setAttribute('aria-hidden','true');
  ring.style.cssText='position:fixed;left:'+x+'px;top:'+y+'px;width:18px;height:18px;border:1.5px solid '+color+';border-radius:50%;pointer-events:none;z-index:1000001;transform:translate(-50%,-50%);box-shadow:0 0 8px '+color+'66;';
  document.body.appendChild(ring);
  var ra=ring.animate([{transform:'translate(-50%,-50%) scale(.35)',opacity:.85},{transform:'translate(-50%,-50%) scale(2.5)',opacity:0}],{duration:250,easing:'cubic-bezier(.16,.8,.25,1)'});
  ra.onfinish=function(){ring.remove();};ra.oncancel=function(){ring.remove();};
  for(var i=0;i<6;i++){
   var dot=document.createElement('i'),angle=(Math.PI*2*i/6)-Math.PI/2,dist=12+(i%2)*7,dx=Math.cos(angle)*dist,dy=Math.sin(angle)*dist;
   dot.setAttribute('aria-hidden','true');
   dot.style.cssText='position:fixed;left:'+x+'px;top:'+y+'px;width:4px;height:4px;border-radius:50%;background:'+color+';box-shadow:0 0 6px '+color+';pointer-events:none;z-index:1000002;';
   document.body.appendChild(dot);
   var da=dot.animate([{transform:'translate(-50%,-50%) scale(.3)',opacity:0},{transform:'translate(calc(-50% + '+dx+'px),calc(-50% + '+dy+'px)) scale(1)',opacity:1,offset:.35},{transform:'translate(calc(-50% + '+(dx*1.25)+'px),calc(-50% + '+(dy*1.25)+'px)) scale(.2)',opacity:0}],{duration:250,delay:i*8,easing:'cubic-bezier(.16,.8,.25,1)'});
   da.onfinish=function(){dot.remove();};da.oncancel=function(){dot.remove();};
  }
 }
 function animate(chip){
  if(!chip||!chip.isConnected)return;
  clearTimeout(chip._liniReactionTimer);
  chip.classList.remove('lini-reaction-pop');
  void chip.offsetWidth;
  chip.classList.add('lini-reaction-pop');
  if(!reduceMotion){
   var emoji=chip.querySelector('.lini-reaction-emoji');
   try{
    if(emoji)emoji.animate([
     {transform:'scale(0) rotate(-8deg)',opacity:0,offset:0},
     {transform:'scale(1.3) rotate(3deg)',opacity:1,offset:.48},
     {transform:'scale(.95) rotate(-1deg)',opacity:1,offset:.76},
     {transform:'scale(1) rotate(0)',opacity:1}
    ],{duration:260,easing:'cubic-bezier(.34,1.56,.64,1)'});
    chip.animate([
     {translate:'0 6px',scale:.6,opacity:.35},
     {translate:'0 -1px',scale:1.08,opacity:1,offset:.62},
     {translate:'0 0',scale:.96,opacity:1,offset:.82},
     {translate:'0 0',scale:1,opacity:1}
    ],{duration:250,easing:'cubic-bezier(.34,1.56,.64,1)'});
    var count=chip.querySelector('.lini-reaction-count');
    if(count)count.animate([
     {transform:'translateY(5px) scale(.7)',opacity:0},
     {transform:'translateY(-1px) scale(1.08)',opacity:1,offset:.68},
     {transform:'translateY(0) scale(1)',opacity:1}
    ],{duration:230,easing:'cubic-bezier(.34,1.56,.64,1)'});
   }catch(e){}
   popBubble(chip);
   ringAndSparks(chip);
  }
  haptic();
  chip._liniReactionTimer=setTimeout(function(){chip.classList.remove('lini-reaction-pop');},360);
 }
 function flyToChip(chip,emoji,origin){
  if(!chip||!chip.isConnected)return;
  if(!origin||!Number.isFinite(origin.left)||!Number.isFinite(origin.top)){animate(chip);return;}
  var target=chip.getBoundingClientRect(),sx=origin.left+(origin.width||0)/2,sy=origin.top+(origin.height||0)/2;
  var tx=target.left+target.width/2,ty=target.top+target.height/2,dx=tx-sx,dy=ty-sy;
  if(reduceMotion){animate(chip);return;}
  var flyer=document.createElement('span');
  flyer.textContent=emoji;flyer.setAttribute('aria-hidden','true');
  flyer.style.cssText='position:fixed;left:'+sx+'px;top:'+sy+'px;width:36px;height:36px;display:grid;place-items:center;z-index:1000003;pointer-events:none;font:26px/1 -apple-system,BlinkMacSystemFont,"Apple Color Emoji",sans-serif;transform:translate(-50%,-50%);filter:drop-shadow(0 3px 6px rgba(0,0,0,.2));';
  document.body.appendChild(flyer);
  try{
   var motion=flyer.animate([
    {transform:'translate(-50%,-50%) scale(.55) rotate(-8deg)',opacity:0,offset:0},
    {transform:'translate(calc(-50% + '+(dx*.72)+'px),calc(-50% + '+(dy*.72)+'px)) scale(1.18) rotate(3deg)',opacity:1,offset:.72},
    {transform:'translate(calc(-50% + '+dx+'px),calc(-50% + '+dy+'px)) scale(.8) rotate(0)',opacity:0}
   ],{duration:250,easing:'cubic-bezier(.34,1.56,.64,1)'});
   motion.onfinish=function(){flyer.remove();animate(chip);};
   motion.oncancel=function(){flyer.remove();};
  }catch(e){flyer.remove();animate(chip);}
 }
 window.liniAnimateReaction=animate;
 window.liniAnimateReactionAfterSave=function(messageId,emoji,origin){
  var box=document.getElementById('messages');if(!box||!messageId||!emoji)return;
  var done=false,observer=null,timer=null;
  function findAndPlay(){
   if(done||!box.isConnected)return false;
   var bubbles=box.querySelectorAll('.bubble[data-message-id]');
   for(var i=0;i<bubbles.length;i++){
    if(bubbles[i].dataset.messageId!==messageId)continue;
    var chips=bubbles[i].querySelectorAll('.message-reaction-chip[data-reaction-emoji]');
    for(var j=0;j<chips.length;j++)if(chips[j].dataset.reactionEmoji===emoji){
     done=true;if(observer)observer.disconnect();if(timer)clearTimeout(timer);
     requestAnimationFrame(function(){flyToChip(chips[j],emoji,origin);});
     return true;
    }
   }
   return false;
  }
  if(findAndPlay())return;
  if(window.MutationObserver){observer=new MutationObserver(findAndPlay);observer.observe(box,{childList:true,subtree:true,attributes:true,attributeFilter:['data-reaction-emoji']});}
  timer=setTimeout(function(){if(observer)observer.disconnect();},1800);
  var attempts=0;(function poll(){if(findAndPlay()||++attempts>=45)return;requestAnimationFrame(poll);})();
 };
 function animatePicker(picker){
  if(!picker||picker.dataset.liniStaggered==='1')return;
  picker.dataset.liniStaggered='1';
  var buttons=picker.querySelectorAll('button[data-reaction]');
  Array.prototype.forEach.call(buttons,function(button,index){
   if(reduceMotion)return;
   try{button.animate([
    {transform:'translateY(7px) scale(.82)',opacity:0},
    {transform:'translateY(-1px) scale(1.06)',opacity:1,offset:.72},
    {transform:'translateY(0) scale(1)',opacity:1}
   ],{duration:190,delay:index*20,easing:'cubic-bezier(.34,1.56,.64,1)'});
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
  try{picker.animate([{transform:'translateY(0) scale(1)'},{transform:'translateY(-4px) scale(1.14)'},{transform:'translateY(0) scale(1)'}],{duration:160,easing:'cubic-bezier(.34,1.56,.64,1)'});}catch(e){}
 },true);
 scanPickers();
})();