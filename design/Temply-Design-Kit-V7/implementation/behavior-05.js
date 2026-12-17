
const $ = (query) => document.querySelector(query);
const all = (query) => [...document.querySelectorAll(query)];
const motion = matchMedia("(prefers-reduced-motion: no-preference)");
const desktop = matchMedia("(min-width: 901px)");

const flow = $(".mail-flow");
const flowSvg = $(".flow-art");
const compactFlow = matchMedia("(max-width: 600px)");
const streams = all(".flow-art text").map(text => {
  const [first, second] = text.querySelectorAll("textPath");
  second.textContent = first.textContent;
  return {first, second, width: 1};
});
const events = [
  ["482913", "Code ready"], ["Northwind Cloud", "Message received"], ["Sample address", "Address copied"]
];
let flowFrame = 0, flowTime = 0, flowLast = null, flowCycle = -1, flowVisible = true;

function flowLayout() {
  const mobile = compactFlow.matches;
  const width = mobile ? 420 : 1440, height = mobile ? 174 : 250;
  flowSvg.setAttribute("viewBox", `0 0 ${width} ${height}`);
  $("#flow-in").setAttribute("d", mobile ?
    "M-30 86 C31 120 102 97 91 59 C78 20 28 42 43 86 C66 155 132 156 210 116" :
    "M-50 132 C85 169 270 125 232 64 C199 3 112 44 141 112 C193 230 461 219 720 159");
  $("#flow-out").setAttribute("d", mobile ? "M186 120 C278 115 347 103 453 66" :
    "M675 165 C925 158 1150 143 1490 54");
  const left = $("#flow-left rect"), right = $("#flow-right rect");
  for (const rect of [left, right]) {
    rect.setAttribute("width", width / 2);
    rect.setAttribute("height", height);
  }
  right.setAttribute("x", width / 2);
  const scale = Math.min(flow.clientWidth / width, flow.clientHeight / height);
  const hubY = mobile ? 118 : 161;
  flow.style.setProperty("--hub-top", `${flow.clientHeight / 2 + (hubY - height / 2) * scale}px`);
  streams.forEach(({first, second}, index) => {
    const stream = streams[index];
    const original = first.textContent;
    const base = stream.base ?? original;
    stream.base = base;
    first.textContent = base;
    for (let i = 0; i < 3 && (first.getComputedTextLength?.() ?? first.textContent.length * 10) < width * 1.18; i++) {
      first.textContent += base;
    }
    second.textContent = first.textContent;
    stream.width = Math.max(1, (first.getComputedTextLength?.() ?? first.textContent.length * 10)) + 20;
  });
  placeFlowText();
}

function placeFlowText() {
  streams.forEach(({first, second, width}, index) => {
    const shift = (flowTime * (compactFlow.matches ? .043 : .075) + width * (index ? .36 : .62)) % width;
    first.setAttribute("startOffset", shift - width);
    second.setAttribute("startOffset", shift);
  });
}

function tickFlow(now) {
  if (flowLast !== null) flowTime += Math.min(48, now - flowLast);
  flowLast = now;
  placeFlowText();
  const cycle = Math.floor(flowTime / 4800);
  if (cycle !== flowCycle) {
    flowCycle = cycle;
    const event = $(".flow-event");
    const [word, badge] = events[cycle % events.length];
    $(".flow-word").textContent = word;
    $(".flow-badge").textContent = badge;
    const replacement = event.cloneNode(true);
    event.replaceWith(replacement);
  }
  flowFrame = requestAnimationFrame(tickFlow);
}

function syncFlow() {
  flow.classList.toggle("flow-paused", !flowVisible || document.hidden);
  if (motion.matches && flowVisible && !document.hidden) {
    flow.classList.add("flow-playing");
    if (!flowFrame) flowFrame = requestAnimationFrame(tickFlow);
  } else {
    cancelAnimationFrame(flowFrame);
    flowFrame = 0;
    flowLast = null;
    if (!motion.matches) {
      flow.classList.remove("flow-playing");
      $(".flow-badge").textContent = "Code ready";
    }
  }
}
flowLayout();
syncFlow();
addEventListener("resize", flowLayout, {passive:true});
motion.addEventListener("change", syncFlow);
document.addEventListener("visibilitychange", syncFlow);
if ("IntersectionObserver" in window) {
  const watcher = new IntersectionObserver(([entry]) => { flowVisible = entry.isIntersecting; syncFlow(); });
  watcher.observe(flow);
}

if (motion.matches && "IntersectionObserver" in window) {
  const observer = new IntersectionObserver(entries => entries.forEach(({target, isIntersecting}) => {
    if (isIntersecting) { target.classList.add("shown"); observer.unobserve(target); }
  }), {threshold: .06});
  all(".reveal").forEach(element => observer.observe(element));
  document.documentElement.classList.add("motion");
  try {
    if (!localStorage.getItem("temply-intro")) {
      localStorage.setItem("temply-intro", "1");
      const intro = document.createElement("div");
      intro.className = "intro-mark";
      intro.setAttribute("aria-hidden", "true");
      intro.append($(".logo img").cloneNode());
      document.body.append(intro);
      setTimeout(() => intro.remove(), 820);
    }
  } catch {}
}
$(".top .x").onclick = () => { $(".top").remove(); $("nav a").focus(); };
$("#load").onclick = event => {
  const mail = $("#sample-mail");
  mail.hidden = !mail.hidden;
  $("#empty").hidden = !mail.hidden;
  event.currentTarget.textContent = mail.hidden ? "Load sample" : "Reset demo";
  event.currentTarget.setAttribute("aria-expanded", String(!mail.hidden));
  $("#demo-status").textContent = mail.hidden ? "Demo reset." : "Sample message loaded.";
};
all("[data-copy]").forEach(button => button.onclick = async () => {
  try {
    await navigator.clipboard.writeText(button.dataset.copy);
    $("#demo-status").textContent = button.dataset.copy === "482913" ? "Verification code copied." : "Address copied.";
  } catch { $("#demo-status").textContent = "Select and copy the text manually."; }
});
const steps = [
  ["Generate an address","Temply creates a sample address as soon as you open the inbox."],
  ["Copy the address","Copy the sample address to try the clipboard workflow."],
  ["Receive a sample message","Refresh the simulated inbox and open a message to read it."]
];
const stepButtons = all(".how-nav button"), stepPanels = all(".how-card .st");
let activeStep = -1;
function setStep(index) {
  if (activeStep === index) return;
  activeStep = index;
  stepButtons.forEach((button,i) => {
    button.setAttribute("aria-pressed", String(i === index));
    button.parentElement.classList.toggle("on", i === index);
    stepPanels[i].classList.toggle("on", i === index);
    stepPanels[i].setAttribute("aria-hidden", String(i !== index));
  });
  [$("#step-title").textContent, $("#step-copy").textContent] = steps[index];
}
stepButtons.forEach((button,index) => button.onclick = () => {
  setStep(index);
  if (motion.matches) {
    const section = $("#steps");
    scrollTo({top:scrollY + section.getBoundingClientRect().top + (section.offsetHeight - section.querySelector(".how-pin").offsetHeight) * ((index + .5) / steps.length), behavior:"instant"});
  }
});
setStep(0);
const features = all(".easy-list .ef"), featurePanels = all(".easy-demo .dm");
function setFeature(index) {
  features.forEach((feature,i) => {
    feature.classList.toggle("on", i === index);
    feature.setAttribute("aria-pressed", String(i === index));
    featurePanels[i].classList.toggle("on", i === index);
    featurePanels[i].setAttribute("aria-hidden", String(i !== index));
  });
}
features.forEach((feature,i) => feature.onclick = () => setFeature(i));
setFeature(0);
const audiences = [
 ["Keep a one-off message separate","Explore a short-lived inbox for a task you can finish in one session."],
 ["Test your signup flow","Simulate a welcome email, verification code, or confirmation message."],
 ["Try a disposable address","Some services restrict disposable domains, so check before using one."]
];
const audienceButtons = all("#audience button");
function setAudience(index) {
  audienceButtons.forEach((button,i) => {
    button.classList.toggle("on",i === index);
    button.setAttribute("aria-pressed",String(i === index));
  });
  [$("#audience-title").textContent,$("#audience-copy").textContent] = audiences[index];
}
audienceButtons.forEach((button,i) => button.onclick = () => setAudience(i));
setAudience(0);
const deck = all(".deck .vc");
let card = 0;
$("#next-card").onclick = () => {
  card = (card + 1) % deck.length;
  deck.forEach((node,index) => {
    const position = (index - card + deck.length) % deck.length;
    node.hidden = position === 3;
    node.classList.remove("p0","p1","p2");
    node.classList.add("p" + Math.min(position,2));
    node.setAttribute("aria-hidden", String(position !== 0));
  });
};
const questions = all(".faq-q details");
questions.forEach(question => question.querySelector("summary").addEventListener("click", event => {
  event.preventDefault();
  const opening = !question.open;
  if (desktop.matches && !opening) return;
  questions.forEach(other => { other.open = opening && other === question; });
  if (opening) $("#answer").textContent = question.querySelector("p").textContent;
}));
const pills = all("nav .seg, nav .links").map(group => {
  const pill = document.createElement("span");
  pill.className = "pill";
  pill.setAttribute("aria-hidden","true");
  group.prepend(pill);
  return pill;
});
document.documentElement.classList.add("enhanced");
const nav = $("nav"), navigation = all("nav .links a,nav .seg a");
let previousY = scrollY, queued = false;
function scrollUpdate() {
  queued = false;
  const y = scrollY, stepsRect = $("#steps").getBoundingClientRect();
  if (motion.matches && stepsRect.top <= 0 && stepsRect.bottom >= innerHeight) {
    setStep(Math.min(2, Math.floor(-stepsRect.top / Math.max(1,stepsRect.height - $("#steps .how-pin").offsetHeight) * 3)));
  }
  if (motion.matches && y > 180 && Math.abs(y - previousY) > 3) nav.classList.toggle("away", y > previousY);
  if (y <= 180 || !motion.matches) nav.classList.remove("away");
  previousY = y;
  const current = navigation.filter(link => $(link.hash).getBoundingClientRect().top <= 140).sort((a,b) => $(b.hash).getBoundingClientRect().top - $(a.hash).getBoundingClientRect().top)[0];
  pills.forEach(pill => {
    const active = current?.parentElement === pill.parentElement;
    pill.style.opacity = active ? "1" : "0";
    if (active) {
      pill.style.width = current.offsetWidth + "px";
      pill.style.translate = current.offsetLeft + "px 0";
    }
  });
  if (motion.matches) {
    const feature = features.map((node,index) => ({index, distance:Math.abs(node.getBoundingClientRect().top - innerHeight * .55)}))
      .sort((a,b) => a.distance-b.distance)[0];
    const section = $("#easy").getBoundingClientRect();
    if (section.top < 0 && section.bottom > innerHeight * .35) setFeature(feature.index);
  }
  navigation.forEach(link => {
    if (link === current) link.setAttribute("aria-current","location"); else link.removeAttribute("aria-current");
  });
}
addEventListener("scroll", () => { if (!queued) { queued = true; requestAnimationFrame(scrollUpdate); } }, {passive:true});
scrollUpdate();
addEventListener("resize", scrollUpdate, {passive:true});
if (false) {
  all(".hero .btn,.final2 .btn").forEach(button => {
    button.addEventListener("pointermove", event => {
      const rect = button.getBoundingClientRect();
      button.style.translate = (event.clientX - rect.left - rect.width / 2) * .12 + "px " +
        (event.clientY - rect.top - rect.height / 2) * .18 + "px";
    });
    button.addEventListener("pointerleave", () => { button.style.translate = ""; });
  });
}
all('a[href^="#"]').filter(link => link.hash.length > 1).forEach(link => link.addEventListener("click", () => {
  if (!motion.matches) return;
  const target = $(link.hash);
  target.classList.remove("section-flash");
  requestAnimationFrame(() => target.classList.add("section-flash"));
}));
