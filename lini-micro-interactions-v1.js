(function(){
 'use strict';
 var reduce=window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches;
 function restart(node,className){
  if(!node||reduce)return;
  node.classList.remove(className);
  void node.offsetWidth;
  node.classList.add(className);
  node.addEventListener('animationend',function(e){
   if(e.target===node)node.classList.remove(className);
  },{once:true});
 }
 function animate(chip){
  if(!chip||reduce)return;
  restart(chip,'lini-reaction-pop');
  var bubble=chip.closest&&chip.closest('.bubble');
  if(bubble)restart(bubble,'lini-reaction-wave');
 }
 window.liniAnimateReaction=animate;
 /* Reaction chips are animated by the message action handler only after a new
    reaction is selected. This delegated listener is intentionally picker-only,
    preventing duplicate animations and animations when a reaction is removed. */
 document.addEventListener('click',function(event){
  var picker=event.target.closest&&event.target.closest('.message-reaction-picker button');
  if(!picker)return;
  restart(picker,'lini-picker-tap');
  if(navigator.vibrate)try{navigator.vibrate(10);}catch(e){}
 },true);
})();