(function(){
 'use strict';
 var reduce=window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches;
 function animateChip(node){
  if(!node||node.nodeType!==1||!node.classList.contains('message-reaction-chip')||reduce)return;
  node.classList.remove('lini-reaction-pop');
  void node.offsetWidth;
  node.classList.add('lini-reaction-pop');
  node.addEventListener('animationend',function(){node.classList.remove('lini-reaction-pop');},{once:true});
  var bubble=node.closest&&node.closest('.bubble');
  if(bubble){
   bubble.classList.remove('lini-reaction-wave');
   void bubble.offsetWidth;
   bubble.classList.add('lini-reaction-wave');
   bubble.addEventListener('animationend',function(){bubble.classList.remove('lini-reaction-wave');},{once:true});
  }
 }
 function scan(node){
  if(!node||node.nodeType!==1)return;
  if(node.matches&&node.matches('.message-reaction-chip'))animateChip(node);
  if(node.querySelectorAll)node.querySelectorAll('.message-reaction-chip').forEach(animateChip);
 }
 function boot(){
  var messages=document.getElementById('messages');
  if(messages&&!messages.dataset.liniReactionMotion){
   messages.dataset.liniReactionMotion='1';
   new MutationObserver(function(records){
    records.forEach(function(record){record.addedNodes.forEach(scan);});
   }).observe(messages,{childList:true,subtree:true});
  }
  if(!document.documentElement.dataset.liniReactionHaptics){
   document.documentElement.dataset.liniReactionHaptics='1';
   document.addEventListener('click',function(event){
    var chip=event.target.closest&&event.target.closest('.message-reaction-chip,.message-reaction-picker [data-reaction]');
    if(chip&&navigator.vibrate)try{navigator.vibrate(7);}catch(e){}
   },true);
  }
  if(!reduce&&!document.documentElement.dataset.liniVideoTilt){
   document.documentElement.dataset.liniVideoTilt='1';
   var active=null,raf=0,tx=0,ty=0,cx=0,cy=0;
   function frame(){
    raf=0;cx+=(tx-cx)*.2;cy+=(ty-cy)*.2;
    if(active)active.style.transform='perspective(700px) rotateX('+cx.toFixed(2)+'deg) rotateY('+cy.toFixed(2)+'deg) translateZ(0)';
    if(Math.abs(tx-cx)>.08||Math.abs(ty-cy)>.08)raf=requestAnimationFrame(frame);
    else if(!active&&raf===0)return;
   }
   function schedule(){if(!raf)raf=requestAnimationFrame(frame);}
   document.addEventListener('pointermove',function(e){
    if(e.pointerType!=='mouse'||!active)return;
    var r=active.getBoundingClientRect();
    tx=-Math.max(-1,Math.min(1,(e.clientY-r.top)/Math.max(1,r.height)*2-1))*5;
    ty=Math.max(-1,Math.min(1,(e.clientX-r.left)/Math.max(1,r.width)*2-1))*6;
    schedule();
   },{passive:true});
   document.addEventListener('pointerover',function(e){
    if(e.pointerType!=='mouse')return;
    var bubble=e.target.closest&&e.target.closest('#messages .bubble.video-message');
    if(!bubble)return;
    var playingVideo=bubble.querySelector('video');
    if(playingVideo&&!playingVideo.paused)return;
    active=bubble;active.classList.add('lini-video-tilt-active');
   },{passive:true});
   function reset(e){
    if(!active)return;
    if(e&&e.relatedTarget&&active.contains(e.relatedTarget))return;
    var old=active;active=null;tx=0;ty=0;cx=0;cy=0;
    old.style.transform='';old.classList.remove('lini-video-tilt-active');
    if(raf){cancelAnimationFrame(raf);raf=0;}
   }
   document.addEventListener('pointerout',reset,{passive:true});
   document.addEventListener('pointerdown',function(e){
    if(e.pointerType!=='mouse'&&active)reset();
   },{passive:true});
  }
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});else boot();
})();
