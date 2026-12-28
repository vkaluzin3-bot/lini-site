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