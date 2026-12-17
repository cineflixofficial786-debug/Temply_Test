
(()=>{
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const stage = document.querySelector('.apps .stage');
  if(!stage) return;
  const phone = stage.querySelector('.phone2');
  const screen = phone?.querySelector('.screen');
  const status = phone?.querySelector('.phone-status');
  const bottomIcons = phone ? [...phone.querySelectorAll('.phone-bottom i')] : [];
  const inboxCount = phone?.querySelector('.phone-inbox span');
  const timerText = phone?.querySelector('.phone-timer span:first-child');
  const progressBar = phone?.querySelector('.phone-progress');
  const progressFill = phone?.querySelector('.phone-progress i');
  const copyButton = phone?.querySelector('.phone-copy');
  const mailCards = phone ? [...phone.querySelectorAll('.phone-mail')] : [];
  const note1 = stage.querySelector('.floating-note.fn1');
  const note2 = stage.querySelector('.floating-note.fn2');
  if(!phone || mailCards.length < 2 || !note1 || !note2) return;

  phone.classList.add('is-live');
  progressBar?.classList.add('live-progress');
  copyButton?.classList.add('live-copy');

  if(status && !status.querySelector('.mail-signal')){
    const wrap = document.createElement('span');
    wrap.className = 'mail-signal';
    wrap.setAttribute('aria-hidden','true');
    wrap.innerHTML = '<i></i><i></i><i></i>';
    status.lastElementChild?.prepend(wrap);
  }
  const signal = status?.querySelector('.mail-signal');

  const [cardA, cardB] = mailCards;
  const waitingMail = {
    avatar:'·', avatarClass:'avatar-wait', type:'waiting',
    meta:'Waiting for mail', title:'No messages yet', body:'Open a signup flow to receive a code.'
  };
  const codeMail = {
    avatar:'N', avatarClass:'avatar-accent', type:'code',
    meta:'Northwind Cloud · now', title:'Verification code', code:'482 913', pill:'Tap to copy'
  };
  const orderMail = {
    avatar:'S', avatarClass:'avatar-accent', type:'attachment',
    meta:'Storefront · now', title:'Order confirmation', attachment:'receipt.pdf', pill:'PDF attached'
  };

  function pluralize(n){ return `${n} message${n===1?'':'s'}`; }
  function setCount(n){ if(inboxCount) inboxCount.textContent = pluralize(n); }
  function setTimer(text){ if(timerText) timerText.textContent = text; }
  function setProgress(p){ if(progressFill) progressFill.style.width = p + '%'; }
  function refreshIcons(){ if(window.lucide) lucide.createIcons(); }
  function activeBottom(index){ bottomIcons.forEach((icon,i)=>icon.classList.toggle('active', i===index)); }

  function applyMail(card,data){
    const avatar = card.querySelector('.avatar');
    const body = card.querySelector('div:last-child') || card.children[1];
    card.classList.remove('temply-code','temply-attachment','temply-highlight');
    avatar.textContent = data.avatar;
    avatar.className = 'avatar ' + (data.avatarClass || 'avatar-accent');
    if(data.type === 'code'){
      card.classList.add('temply-code');
      body.innerHTML = `<small>${data.meta}</small><strong>${data.title}</strong><code>${data.code}</code>${data.pill ? `<span class="mail-pill"><i aria-hidden="true" data-lucide="copy"></i>${data.pill}</span>`:''}`;
    } else if(data.type === 'attachment'){
      card.classList.add('temply-attachment');
      body.innerHTML = `<small>${data.meta}</small><strong>${data.title}</strong><small><i aria-hidden="true" data-lucide="paperclip"></i> ${data.attachment}</small>${data.pill ? `<span class="mail-pill"><i aria-hidden="true" data-lucide="check-circle-2"></i>${data.pill}</span>`:''}`;
    } else {
      body.innerHTML = `<small>${data.meta}</small><strong>${data.title}</strong><small>${data.body}</small>`;
    }
    refreshIcons();
  }

  function hideCard(card){
    card.classList.add('temply-hidden');
    card.setAttribute('aria-hidden','true');
  }
  function showCard(card, highlight=false){
    card.classList.remove('temply-hidden');
    card.removeAttribute('aria-hidden');
    card.classList.remove('temply-enter');
    void card.offsetWidth;
    if(!reduced) card.classList.add('temply-enter');
    card.classList.toggle('temply-highlight', !!highlight);
  }
  function popNote(node, icon, title, meta){
    node.innerHTML = `<i aria-hidden="true" data-lucide="${icon}"></i><div><b>${title}</b><small>${meta}</small></div>`;
    node.classList.add('note-live');
    node.classList.remove('note-pop');
    void node.offsetWidth;
    if(!reduced) node.classList.add('note-pop');
    refreshIcons();
  }
  function hideNotes(){ [note1,note2].forEach(n=>n.classList.remove('note-live','note-pop')); }

  let timers = [];
  let visible = false;
  let cycleActive = false;

  function clearTimers(){ timers.forEach(t=>clearTimeout(t)); timers = []; }

  function resetDemo(){
    clearTimers();
    cycleActive = false;
    hideNotes();
    phone.classList.remove('has-unread');
    signal?.classList.remove('active');
    activeBottom(0);
    setCount(0);
    setTimer('◷ 29:42 remaining');
    setProgress(76);
    applyMail(cardA, waitingMail);
    applyMail(cardB, orderMail);
    showCard(cardA,false);
    hideCard(cardB);
  }

  function playSequence(){
    resetDemo();
    cycleActive = true;

    timers.push(setTimeout(()=>{
      signal?.classList.add('active');
      phone.classList.add('has-unread');
      popNote(note1,'bell','New email','Northwind Cloud · now');
      applyMail(cardA, codeMail);
      showCard(cardA,true);
      setCount(1);
      setTimer('◷ 29:41 remaining');
      setProgress(74);
      activeBottom(0);
    }, reduced ? 50 : 900));

    timers.push(setTimeout(()=>{
      popNote(note2,'check-circle-2','Code ready','482 913 · tap to copy');
      copyButton?.classList.add('temply-highlight');
      cardA.classList.add('temply-highlight');
      activeBottom(1);
    }, reduced ? 100 : 2800));

    timers.push(setTimeout(()=>{
      copyButton?.classList.remove('temply-highlight');
      signal?.classList.remove('active');
      phone.classList.remove('has-unread');
      popNote(note1,'paperclip','Attachment received','Storefront · receipt.pdf');
      applyMail(cardB, orderMail);
      showCard(cardB,false);
      setCount(2);
      setTimer('◷ 29:38 remaining');
      setProgress(69);
      activeBottom(0);
    }, reduced ? 160 : 5200));

    timers.push(setTimeout(()=>{
      cardA.classList.remove('temply-highlight');
      popNote(note2,'inbox','Inbox updated','Fresh demo activity');
      activeBottom(2);
    }, reduced ? 220 : 7600));

    timers.push(setTimeout(()=>{
      hideNotes();
      cardA.classList.remove('temply-highlight');
      cardB.classList.remove('temply-highlight');
      activeBottom(0);
      if(visible) playSequence();
    }, reduced ? 3200 : 10800));
  }

  const io = 'IntersectionObserver' in window ? new IntersectionObserver(entries=>{
    const entry = entries[0];
    visible = !!entry?.isIntersecting;
    if(visible && !cycleActive) playSequence();
    if(!visible){ clearTimers(); cycleActive = false; hideNotes(); signal?.classList.remove('active'); }
  }, {threshold:.38}) : null;

  resetDemo();
  if(io) io.observe(stage);
  else { visible = true; playSequence(); }
})();
