
(()=>{
const section=document.querySelector('#steps'), card=section.querySelector('.how-card'), panels=[...card.querySelectorAll('.st')], text=section.querySelector('.how-text');
const reduce=matchMedia('(prefers-reduced-motion: reduce)'); let timers=[], animations=[], last=-1, visible=false;
const video=document.querySelector('#product-film video');

function cancel(){timers.forEach(clearTimeout);timers=[];animations.forEach(a=>a.cancel());animations=[];panels.forEach(p=>p.querySelectorAll('.demo-pressed').forEach(x=>x.classList.remove('demo-pressed')));}
function later(ms,fn){timers.push(setTimeout(fn,ms));}
function anim(el,frames,opts){if(!el||reduce.matches)return;animations.push(el.animate(frames,{duration:450,easing:'cubic-bezier(.2,.8,.2,1)',fill:'both',...opts}));}
function reveal(el,delay=0){anim(el,[{opacity:0,translate:'0 14px',scale:.94},{opacity:1,translate:'0 -2px',scale:1.02,offset:.8},{opacity:1,translate:'0 0',scale:1}],{delay});}
function hidden(el,delay){anim(el,[{opacity:0},{opacity:0}],{duration:delay});}
function reset(){panels[0].querySelector('code').textContent='quiet482@temply.example';panels[0].querySelector('.step-generate span').textContent='New address';panels[1].querySelector('.step-copy-action span').textContent='Address copied ✓';panels[1].querySelector('.paste code').textContent='quiet482@temply.example';panels[2].querySelector('.receive-count').textContent='INBOX · 1 MESSAGE';panels[2].querySelector('.step-code-action span').textContent='Copy code';}
function press(el,at,fn){if(!el)return; const cursor=document.createElementNS('http://www.w3.org/2000/svg','svg');cursor.setAttribute('viewBox','0 0 24 24');cursor.setAttribute('class','step-cursor');cursor.setAttribute('aria-hidden','true');cursor.innerHTML='<path d="M5 3l14 10-7 1-3 7z" fill="white" stroke="#1C1A3B" stroke-width="1.8" stroke-linejoin="round"/>';el.append(cursor);anim(cursor,[{opacity:0,transform:'translate(24px,18px)'},{opacity:1,transform:'translate(0,0)',offset:.7},{opacity:1,transform:'scale(.8)'}],{delay:at-320,duration:420});later(at,()=>{el.classList.add('demo-pressed');fn?.();});later(at+180,()=>el.classList.remove('demo-pressed'));anim(cursor,[{opacity:1},{opacity:0}],{delay:at+500,duration:200});}
function play(i){cancel();section.querySelectorAll('.step-cursor').forEach(c=>c.remove());reset();last=i;if(!visible||reduce.matches)return;const p=panels[i];reveal(text,30);reveal(p.querySelector('.mini-label'),80);reveal(p.querySelector('h3'),130);
if(i===0){const obj=p.querySelector('.step-object'), code=obj.querySelector('code'), action=p.querySelector('.step-generate');reveal(obj,200);code.textContent='Generating address…';press(action,800,()=>{code.textContent='quiet482@temply.example';action.querySelector('span').textContent='Address ready ✓';reveal(code);});[...p.querySelectorAll('.step-sticker')].forEach((el,k)=>reveal(el,1150+k*220));later(1900,()=>action.querySelector('span').textContent='New address');}
if(i===1){const objs=p.querySelectorAll('.step-object'), action=p.querySelector('.step-copy-action'), paste=p.querySelector('.paste code');action.querySelector('span').textContent='Copy address';paste.textContent='';reveal(objs[0],180);reveal(p.querySelector('.step-arrow'),1050);reveal(objs[1],1170);press(action,800,()=>{action.querySelector('span').textContent='✓ Address copied';});later(1500,()=>{paste.textContent='quiet482@temply.example';reveal(paste);});reveal(p.querySelector('.step-sticker'),1780);}
if(i===2){const obj=p.querySelector('.receive-object'), msg=p.querySelector('.mini-message'), code=p.querySelector('.step-code'), action=p.querySelector('.step-code-action');p.querySelector('.receive-count').textContent='INBOX · WAITING';reveal(obj,180);reveal(msg,850);reveal(code,1150);reveal(action,1250);later(850,()=>p.querySelector('.receive-count').textContent='INBOX · 1 NEW MESSAGE');press(action,1900,()=>action.querySelector('span').textContent='✓ Code copied');[...p.querySelectorAll('.step-sticker')].forEach((el,k)=>reveal(el,1350+k*220));}
}
const current=()=>panels.findIndex(p=>p.classList.contains('on'));
new MutationObserver(()=>{const i=current();if(i>=0&&i!==last)play(i);}).observe(card,{subtree:true,attributes:true,attributeFilter:['class']});
if('IntersectionObserver' in window){new IntersectionObserver(es=>{visible=es[0].isIntersecting;if(visible)play(Math.max(0,current()));else{cancel();reset();last=-1;}},{threshold:.15}).observe(card);}else{visible=true;play(Math.max(0,current()));}
reduce.addEventListener('change',()=>play(Math.max(0,current())));
})();
