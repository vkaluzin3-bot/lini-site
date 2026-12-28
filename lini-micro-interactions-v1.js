(function(){
 'use strict';
 var reduce=window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches;
 function animate(node){
  if(!node||reduce)return;
  node.classList.remove('lini-reaction-pop');
  void node.offsetWidth;
  node.classList.add('lini-reaction-pop');
  node.addEventListener('animationend',function(e){
   if(e.target===node)node.classList.remove('lini-reaction-pop');
  },{once:true});
  var bubble=node.closest&&node.closest('.bubble');
  if(bubble){
   bubble.classList.remove('lini-reaction-wave');
   void bubble.offsetWidth;
   bubble.classList.add('lini-reaction-wave');
   bubble.addEventListener('animationend',function(e){
    if(e.target===bubble)bubble.classList.remove('lini-reaction-wave');
   },{once:true});
  }
 }
 window.liniAnimateReaction=animate;
 document.addEventListener('click',function(event){
  var chip=event.target.closest&&event.target.closest('.message-reaction-chip');
  if(chip)animate(chip);
  var picker=event.target.closest&&event.target.closest('.message-reaction-picker button');
  if(picker&&!reduce){
   picker.classList.remove('lini-picker-tap');void picker.offsetWidth;picker.classList.add('lini-picker-tap');
   picker.addEventListener('animationend',function(){picker.classList.remove('lini-picker-tap');},{once:true});
  }
  if((chip||picker)&&navigator.vibrate)try{navigator.vibrate(5);}catch(e){}
 },true);
})();