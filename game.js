const canvas = document.getElementById('world');
const ctx = canvas.getContext('2d');
const focusInput = document.getElementById('focus');
const focusValue = document.getElementById('focusValue');
const focusMeter = document.getElementById('focusMeter');
const reticle = document.getElementById('reticle');
const syncValue = document.getElementById('syncValue');
const formName = document.getElementById('formName');
const objective = document.getElementById('objective');
const statusText = document.getElementById('status');
const lightValue = document.getElementById('lightValue');
const lightBar = document.querySelector('#lightBar i');
const lightReadout = document.querySelector('.light-readout');
const railValue = document.getElementById('railValue');
const gazeValue = document.getElementById('gazeValue');
const captureStatus = document.getElementById('captureStatus');
const collisionStatus = document.getElementById('collisionStatus');
const stageValue = document.getElementById('stageValue');
const attemptValue = document.getElementById('attemptValue');
const levelName = document.getElementById('levelName');
const railRoute = document.getElementById('railRoute');
const railSafety = document.getElementById('railSafety');
const revealGuide = document.getElementById('revealGuide');
const tutorialCard = document.getElementById('tutorialCard');
const tutorialStep = document.getElementById('tutorialStep');
const tutorialTitle = document.getElementById('tutorialTitle');
const tutorialText = document.getElementById('tutorialText');
const tutorialNext = document.getElementById('tutorialNext');

let w = 0, h = 0, dpr = 1;
let pointer = { x: 0, y: 0 };
let aperture = { x: 0, y: 0 };
let focus = 50;
let keys = {};
let settled = 0;
let solved = false;
const hardMode = new URLSearchParams(location.search).get('level') === 'hard';
let starterMode = !hardMode;
const captureDuration = hardMode ? 1.1 : 1.35;
const maxLightTime = hardMode ? 65 : 90;
let startedAt = performance.now();
let captureHold = 0;
let captureIndex = 0;
let aimSteadyFrames = 0;
let timedOut = false;
let collisionCooldown = 0;
let terminalTriggered = false;
let currentLightRatio = 1;
let collisionFeedbackUntil = 0;

const attemptKey = 'chroma-aperture-attempt';
const outcomeKey = 'chroma-aperture-last-outcome';

function readSession(key) {
  try { return sessionStorage.getItem(key); } catch (_) { return null; }
}

function writeSession(key, value) {
  try { sessionStorage.setItem(key, value); } catch (_) {}
}

const attempt = Math.max(1, Number(readSession(attemptKey)) || 1);
attemptValue.textContent = attempt;

const previousOutcome = readSession(outcomeKey);
const feedbackUntil = previousOutcome ? performance.now() + 4000 : 0;
if (previousOutcome) {
  statusText.textContent = previousOutcome;
  writeSession(outcomeKey, '');
}

function restartAttempt(outcome) {
  if (terminalTriggered) return;
  terminalTriggered = true;
  writeSession(outcomeKey, `${outcome} · NEW ATTEMPT READY`);
  writeSession(attemptKey, String(attempt + 1));
  const level=hardMode?'?level=hard':'';
  const base=location.href.split('?')[0];
  location.replace(`${base}${level}`);
}

const silhouetteTargets = hardMode ? [
  { x:.22,y:.33,focus:18,name:'JUNGLE CAT',kind:'cat' },
  { x:.78,y:.29,focus:42,name:'GLASSWING',kind:'moth' },
  { x:.50,y:.58,focus:68,name:'CANOPY WRAITH',kind:'bird' },
  { x:.69,y:.67,focus:88,name:'SHADOW FOX',kind:'cat' }
] : [
  { x: .27, y: .38, focus: 24, name: 'JUNGLE CAT', kind: 'cat' },
  { x: .73, y: .34, focus: 58, name: 'GLASSWING', kind: 'moth' },
  { x: .53, y: .70, focus: 84, name: 'CANOPY WRAITH', kind: 'bird' }
];
silhouetteTargets.forEach(target => { target.captured = false; });

const canopy = hardMode ? [
  [.18,.22],[.32,.18],[.47,.20],[.62,.17],[.77,.23],[.88,.32],
  [.14,.38],[.29,.36],[.44,.38],[.58,.34],[.72,.40],[.86,.46],
  [.22,.52],[.38,.55],[.54,.50],[.68,.56],[.81,.60],[.50,.68]
] : [
  [.50,.22],[.43,.29],[.57,.29],[.38,.38],[.62,.38],[.31,.47],[.69,.47],
  [.42,.49],[.58,.49],[.50,.58],[.36,.64],[.64,.64]
];

const railNames = hardMode ? ['A','B','C','D','E','F'] : ['A','B','C','D'];
const chargeNames = ['α','β','γ'];
const hardRails = [0,1,2,3,4,5,0,1,2,3,4,5,0,1,2,3,4,5];
const nodes = canopy.map((p,i) => ({
  targetX: p[0], targetY: p[1],
  x: .12 + ((i * 0.173) % .76), y: .16 + ((i * 0.227) % .68),
  vx: 0, vy: 0, targetPhase: (i % 3) / 3, active: false, latched: false,
  charge: i % 3, rail: hardMode ? hardRails[i] : [0,0,0,0,1,1,2,2,2,3,3,3][i]
}));
let railDrag = null;
let railPointer = { x: 0, y: 0 };
let keyboardRailNode = 0;
let gazeThreat = 0;
let predatorOverwhelmed = false;
let tutorialIndex = 0;
let tutorialMoved = false;
let tutorialFocused = false;
let tutorialPigment = false;
let tutorialNodeMoved = false;
const tutorialStages = [
  { title:'Guide the iris', text:'In this quiet opening, move the aperture with the mouse, drag, or arrow keys. Position is the first part of focus.', check:()=>tutorialMoved },
  { title:'Shape the focus', text:'Take your time: move the pigment focus slider away from 50. Iris focus is what makes the silhouette readable.', check:()=>tutorialFocused },
  { title:'Shift pigment', text:'Practice Q/E or the mouse wheel until pigment shifts feel controlled. Pigment shifts refine the focus match.', check:()=>tutorialPigment },
  { title:'Guide an aperture node', text:'Try dragging a charged node onto another rail. Routing must leave enough alignment and avoid matching-charge conflicts.', check:()=>tutorialNodeMoved },
  { title:'Combine the skills', text:'Frame the Jungle Cat, tune pigment focus, and hold steady until capture completes reliably.', check:()=>silhouetteTargets[0].captured }
];
function renderTutorial() {
  const stage=tutorialStages[tutorialIndex];
  tutorialStep.textContent=tutorialIndex+1;
  tutorialTitle.textContent=stage.title;
  tutorialText.textContent=stage.text;
  tutorialNext.textContent=tutorialIndex===tutorialStages.length-1?'Finish capture':'Check step';
}
function advanceTutorial() {
  if (tutorialIndex>=tutorialStages.length) {
    const base=location.href.split('?')[0];
    location.href=`${base}?level=hard`;
    return;
  }
  if (!tutorialStages[tutorialIndex].check()) {
    tutorialText.textContent='Not yet — '+tutorialStages[tutorialIndex].text;
    return;
  }
  tutorialIndex++;
  if (tutorialIndex>=tutorialStages.length) {
    tutorialCard.classList.add('complete');
    tutorialTitle.textContent='Starter complete';
    tutorialText.textContent='You have combined iris position, focus, pigment shifts, and rail routing. The next field adds speed and more nodes.';
    tutorialNext.textContent='Continue to Hard Challenge';
    return;
  }
  renderTutorial();
}
tutorialNext.addEventListener('click',advanceTutorial);
renderTutorial();
const predators = hardMode ? [
  { x:.12,y:.28,phase:0,safeFocus:12 },
  { x:.88,y:.22,phase:1.7,safeFocus:88 },
  { x:.50,y:.16,phase:3.4,safeFocus:50 },
  { x:.14,y:.58,phase:5.1,safeFocus:28 },
  { x:.86,y:.54,phase:6.8,safeFocus:72 }
] : [
  { x:.16, y:.19, phase:0, safeFocus:18 },
  { x:.84, y:.48, phase:3.2, safeFocus:82 },
  { x:.61, y:.18, phase:6.4, safeFocus:52 }
];

function predatorState(predator,time) {
  if (starterMode) return 'hidden';
  const cycle=(time/1000+predator.phase)%10;
  if (cycle >= 7.2) return 'active';
  if (cycle >= 5.4) return 'tracking';
  return 'hidden';
}

function resize() {
  const rect = canvas.getBoundingClientRect();
  dpr = Math.min(window.devicePixelRatio || 1, 2);
  w = rect.width; h = rect.height;
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  ctx.setTransform(dpr,0,0,dpr,0,0);
  if (!aperture.x) {
    aperture.x = w * .5; aperture.y = h * .58;
    pointer.x = aperture.x; pointer.y = aperture.y;
  }
}

function hueFor(f, phase = 0) {
  return (265 + f * 1.05 + phase * 55) % 360;
}

function hsla(h, s, l, a) {
  return `hsla(${h},${s}%,${l}%,${a})`;
}

function drawBackground(time) {
  const gradient = ctx.createRadialGradient(w*.5,h*.52,20,w*.5,h*.52,w*.62);
  const hue = hueFor(focus);
  gradient.addColorStop(0, hsla(hue,65,16,.95));
  gradient.addColorStop(.55, hsla((hue+55)%360,55,8,.96));
  gradient.addColorStop(1,'#040807');
  ctx.fillStyle = gradient;
  ctx.fillRect(0,0,w,h);

  ctx.globalCompositeOperation = 'screen';
  for (let i=0;i<35;i++) {
    const base = (i * 97 + 40) % (w+200) - 100;
    ctx.beginPath();
    ctx.moveTo(base,h+30);
    ctx.bezierCurveTo(base+(i%5-2)*35,h*.72,base+(i%7-3)*55,h*.32,base+(i%9-4)*28,-30);
    ctx.strokeStyle = hsla((hue+i*13)%360,55,38,.16);
    ctx.lineWidth = 8 + (i%5)*3;
    ctx.stroke();
  }
  ctx.globalCompositeOperation = 'source-over';

  // drifting chromatic motes
  ctx.fillStyle = hsla((hue+100)%360,85,62,.22);
  for (let i=0;i<48;i++) {
    const x=(i*83.17%w + Math.sin(time*.0002+i)*18+w)%w;
    const y=(i*47.3%h + Math.cos(time*.00017+i)*12+h)%h;
    ctx.fillRect(x,y,(i%3)+1,(i%3)+1);
  }
}

function drawVines(time) {
  ctx.save();
  ctx.globalCompositeOperation='screen';
  for (let i=0;i<22;i++) {
    const x=(i*73.6%w);
    ctx.beginPath();
    ctx.moveTo(x,h+20);
    for(let y=h+20;y>-20;y-=55) {
      const bend=Math.sin(i*2.1+y*.012+time*.00035)*38;
      ctx.quadraticCurveTo(x+bend,y-28,x-bend*.25,y-55);
    }
    ctx.strokeStyle=hsla((hueFor(focus)+i*9)%360,62,34,.13);
    ctx.lineWidth=2+(i%3);
    ctx.stroke();

    ctx.fillStyle=hsla((hueFor(focus)+i*17)%360,72,48,.09);
    for(let y=h*.16+i*31;y<h;y+=90) {
      const drift=Math.sin(i*2.1+y*.012+time*.00035)*38;
      ctx.beginPath();
      ctx.ellipse(x+drift+(i%2?12:-12),y,5+(i%3),12+(i%4),.55*(i%2?-1:1),0,Math.PI*2);
      ctx.fill();
    }
  }
  ctx.restore();
}

function drawPigmentPatterns(time) {
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  silhouetteTargets.forEach((target,index) => {
    if (target.captured) return;
    const x = target.x * w;
    const y = target.y * h;
    const focusMatch = 1 - Math.min(1, Math.abs(focus - target.focus) / 38);
    const frameMatch = 1 - Math.min(1, Math.hypot(aperture.x-x, aperture.y-y) / 150);
    const cueStrength = .12 + focusMatch * .22 + frameMatch * .12;
    const baseHue = hueFor(target.focus, index * 31);

    ctx.save();
    ctx.translate(x,y);
    ctx.rotate((index-.8)*.18);
    for (let band=0; band<3; band++) {
      const radius = 34 + band*18;
      ctx.beginPath();
      ctx.arc(0,0,radius, -.95+band*.18, 1.35+band*.22);
      ctx.strokeStyle = hsla((baseHue + band*42 + Math.sin(time*.0012+index)*18)%360, 78, band%2 ? 18 : 68, cueStrength*(band%2 ? .65 : 1));
      ctx.lineWidth = band%2 ? 7 : 3;
      ctx.setLineDash([18,12]);
      ctx.lineDashOffset = time*.012*(index%2 ? -1 : 1);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    ctx.restore();
  });
  ctx.restore();
}

function drawPredatorEyes(time) {
  if (starterMode) return;
  predators.forEach((predator,index)=>{
    const state=predatorState(predator,time);
    const alpha=state==='hidden' ? (index%2===0?.045:.09) : state==='tracking'?.58:.92;
    const x=predator.x*w, y=predator.y*h;
    const pupilDx=(aperture.x-x)/Math.max(90,Math.hypot(aperture.x-x,aperture.y-y))*5;
    const pupilDy=(aperture.y-y)/Math.max(90,Math.hypot(aperture.x-x,aperture.y-y))*5;
    ctx.save();
    ctx.translate(x,y);
    ctx.rotate((index-.5)*.12);
    if (state==='hidden') {
      ctx.strokeStyle=`rgba(${70+index*9},${110+index*5},${78+index*3},${.16+index*.012})`;
      ctx.lineWidth=9;
      ctx.beginPath();
      ctx.moveTo(-32,18); ctx.bezierCurveTo(-10,-20,12,22,34,-16);
      ctx.stroke();
      ctx.strokeStyle=`rgba(${90+index*8},${150+index*4},${95+index*3},${.10+index*.008})`;
      ctx.lineWidth=3;
      ctx.beginPath();
      ctx.moveTo(-18,-18); ctx.quadraticCurveTo(-4,-38,12,-16);
      ctx.moveTo(18,-18); ctx.quadraticCurveTo(32,-38,38,-12);
      ctx.stroke();
    }
    ctx.fillStyle=`rgba(32,52,35,${alpha*.48})`;
    ctx.beginPath(); ctx.ellipse(-12,0,21,7,0,0,Math.PI*2); ctx.ellipse(12,0,21,7,0,0,Math.PI*2); ctx.fill();
    ctx.fillStyle=`rgba(228,255,184,${alpha})`;
    [-12,12].forEach((eyeX)=>{
      ctx.beginPath(); ctx.ellipse(eyeX,0,state==='active'?8:6,state==='active'?5:4,0,0,Math.PI*2); ctx.fill();
      ctx.fillStyle=`rgba(82,18,18,${alpha})`;
      ctx.beginPath(); ctx.arc(eyeX+pupilDx,0+pupilDy,state==='active'?3.2:2.2,0,Math.PI*2); ctx.fill();
      ctx.fillStyle=`rgba(228,255,184,${alpha})`;
    });
    if (state==='tracking') {
      ctx.strokeStyle='rgba(255,214,110,.5)';
      ctx.lineWidth=1;
      ctx.setLineDash([3,5]);
      ctx.beginPath(); ctx.arc(0,0,31+Math.sin(time*.006+index)*3,0,Math.PI*2); ctx.stroke();
      ctx.setLineDash([]);
    }
    if(state==='active'){
      ctx.strokeStyle='rgba(255,90,70,.75)'; ctx.lineWidth=1;
      ctx.beginPath(); ctx.arc(0,0,34,0,Math.PI*2); ctx.stroke();
    }
    ctx.restore();
  });
}

function railY(index) {
  return h * (hardMode ? .62 + index * .052 : .69 + index * .065);
}

function railNodes(index) {
  return nodes.map((node,i)=>({ node,i })).filter(item=>item.node.rail===index);
}

function railNodePosition(nodeIndex, railIndex) {
  const railItems = railNodes(railIndex);
  const position = railItems.findIndex(item=>item.i===nodeIndex);
  if (position < 0) return { x: w*.5, y: railY(railIndex) };
  const spread = railItems.length > 1 ? railItems.length : 1;
  return { x: w * (.16 + position * .68/(spread-1 || 1)), y: railY(railIndex) };
}

function forbiddenRailContacts() {
  let conflicts = 0;
  railNames.forEach((_,rail)=>{
    const charges = railNodes(rail).map(item=>item.node.charge);
    conflicts += new Set(charges).size < charges.length ? 1 : 0;
  });
  return conflicts;
}

function railMoveForbidsCharge(nodeIndex, targetRail) {
  const sourceRail=nodes[nodeIndex].rail;
  if (sourceRail===targetRail) return false;
  return railNodes(targetRail).some(item=>item.i!==nodeIndex && item.node.charge===nodes[nodeIndex].charge);
}

function railAtPointer(pointerY) {
  return railNames.findIndex((_,rail)=>Math.abs(railY(rail)-pointerY)<h*.033);
}

function projectedRailNodePositions(nodeIndex, targetRail) {
  const projected = railNodes(targetRail)
    .filter(item=>item.i!==nodeIndex)
    .map(item=>item.i);
  projected.push(nodeIndex);
  projected.sort((a,b)=>a-b);
  const spread = projected.length > 1 ? projected.length : 1;
  return projected.map((index,position)=>({
    index,
    x: w * (.16 + position * .68/(spread-1 || 1)),
    y: railY(targetRail)
  }));
}

function railMoveCausesNodeCollision(nodeIndex, targetRail) {
  if (nodes[nodeIndex].rail===targetRail) return false;
  const projected=projectedRailNodePositions(nodeIndex,targetRail);
  for (let i=0;i<projected.length;i++) {
    for (let j=i+1;j<projected.length;j++) {
      if (Math.hypot(projected[i].x-projected[j].x,projected[i].y-projected[j].y)<30) return true;
    }
  }
  return false;
}

function railMoveBlocked(nodeIndex, targetRail) {
  return railMoveForbidsCharge(nodeIndex,targetRail) ||
    railMoveCausesNodeCollision(nodeIndex,targetRail);
}

function safeAlternateRails(nodeIndex) {
  return railNames.map((_,rail)=>rail).filter(rail=>!railMoveBlocked(nodeIndex,rail));
}

function routeRailForTarget(target) {
  if (!target) return -1;
  return railNames
    .map((_,index)=>({index,distance:Math.abs(railY(index)-target.y*h)}))
    .sort((a,b)=>a.distance-b.distance)[0].index;
}

function railPreviewPosition(nodeIndex) {
  const railItems = railNodes(railDrag?.rail ?? 0);
  const position = railItems.findIndex(item=>item.i===nodeIndex);
  if (position < 0) return railNodePosition(nodeIndex,nodes[nodeIndex].rail);
  return railNodePosition(nodeIndex,nodes[nodeIndex].rail);
}

function drawRailNetwork() {
  const routeTarget=silhouetteTargets[captureIndex];
  let routeRail=routeRailForTarget(routeTarget);
  if (routeTarget) {
    railRoute.textContent=`${routeTarget.name} → rail ${railNames[routeRail]}`;
  } else {
    railRoute.textContent='Network route secured';
  }
  if (railDrag) {
    const hovered=railNames.indexOf(railNames.find((_,i)=>Math.abs(railY(i)-railPointer.y)<h*.033));
    const safeRails=safeAlternateRails(railDrag.index);
    railSafety.textContent=hovered>=0
      ? (railMoveBlocked(railDrag.index,hovered)
        ? `Rail ${railNames[hovered]} unsafe: charge or node collision`
        : `Rail ${railNames[hovered]} safe · alternatives ${safeRails.map(rail=>railNames[rail]).join(' ')}`)
      : `Safe alternatives: ${safeRails.map(rail=>railNames[rail]).join(' ')}`;
  } else {
    railSafety.textContent='Look ahead: identical charges cannot share a rail';
  }

  if (routeTarget && routeRail>=0) {
    ctx.save();
    ctx.beginPath();
    ctx.setLineDash([5,7]);
    ctx.moveTo(routeTarget.x*w, routeTarget.y*h);
    ctx.lineTo(w*.5, railY(routeRail));
    ctx.strokeStyle='rgba(165,255,90,.22)';
    ctx.lineWidth=1;
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  railNames.forEach((name,index)=>{
    const y=railY(index);
    ctx.beginPath(); ctx.moveTo(w*.11,y); ctx.lineTo(w*.89,y);
    ctx.strokeStyle='rgba(194,255,170,.28)'; ctx.lineWidth=2; ctx.stroke();
    ctx.font='9px monospace'; ctx.fillStyle='rgba(194,255,170,.65)';
    ctx.fillText(name,w*.045,y+3);
    if (routeTarget && index===routeRail) {
      ctx.fillStyle='rgba(165,255,90,.95)';
      ctx.fillText('ROUTE',w*.79,y-8);
    }
    if (railDrag) {
      const unsafe=railMoveBlocked(railDrag.index,index);
      ctx.beginPath();
      ctx.arc(w*.93,y,5,0,Math.PI*2);
      ctx.fillStyle=unsafe?'#ff7777':'#a5ff5a';
      ctx.fill();
      ctx.font='7px monospace';
      ctx.fillStyle=unsafe?'#ff7777':'#a5ff5a';
      ctx.fillText(unsafe?'BLOCK':'SAFE',w*.87,y+2);
    }

    railNodes(index).forEach((item)=>{
      if (railDrag && railDrag.index===item.i) return;
      const pos=railNodePosition(item.i,index);
      drawRailNode(item.i,pos.x,pos.y);
    });
  });

  if (railDrag) drawRailNode(railDrag.index,railPointer.x,railPointer.y);
}

function drawRailNode(index,x,y) {
  const node=nodes[index];
  const railHovered=railDrag ? railNames.indexOf(railNames.find((_,i)=>Math.abs(railY(i)-railPointer.y)<h*.033)) : -1;
  const forbidden=railHovered>=0 && railMoveBlocked(index,railHovered);
  ctx.beginPath(); ctx.arc(x,y,12,0,Math.PI*2);
  ctx.fillStyle=forbidden?'#6d2525':['#55b6ff','#e6a8ff','#f2d36f'][node.charge]; ctx.fill();
  ctx.strokeStyle=forbidden?'#ff7777':'rgba(235,255,220,.9)'; ctx.lineWidth=1.5; ctx.stroke();
  ctx.fillStyle='#07110e'; ctx.font='bold 10px monospace'; ctx.textAlign='center';
  ctx.fillText(chargeNames[node.charge],x,y+4); ctx.textAlign='start';
  if (railDrag && railDrag.index===index) {
    const railLabel=railHovered>=0 ? railNames[railHovered] : 'off rail';
    ctx.font='8px monospace';
    ctx.textAlign='center';
    ctx.fillStyle=forbidden?'#ff7777':'#dffff0';
    ctx.fillText(`CHARGE ${chargeNames[node.charge]} · ${railLabel} · ${forbidden?'BLOCKED':'READY'}`,x, y-20);
    ctx.textAlign='start';
  }
}

function drawSilhouette(target, alpha, crispness) {
  const x = target.x * w;
  const y = target.y * h;
  const scale = Math.min(w,h) / 620;
  ctx.save();
  ctx.translate(x,y);
  ctx.scale(scale,scale);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = `rgba(222,255,196,${alpha})`;
  ctx.fillStyle = `rgba(4,10,8,${alpha * .82})`;
  ctx.lineWidth = 2.2 - crispness * .9;
  ctx.shadowColor = crispness > .75 ? '#caff9b' : '#516d58';
  ctx.shadowBlur = 4 + crispness * 7;
  ctx.beginPath();

  if (target.kind === 'cat') {
    ctx.moveTo(-46,18); ctx.quadraticCurveTo(-36,-24,-8,-27);
    ctx.lineTo(-18,-52); ctx.lineTo(5,-35); ctx.lineTo(22,-48);
    ctx.lineTo(22,-20); ctx.quadraticCurveTo(48,-8,43,18);
    ctx.quadraticCurveTo(30,42,-1,34); ctx.quadraticCurveTo(-27,48,-46,18);
    ctx.moveTo(42,17); ctx.quadraticCurveTo(65,5,57,-18);
  } else if (target.kind === 'moth') {
    ctx.moveTo(0,-8);
    ctx.bezierCurveTo(-18,-50,-58,-54,-61,-23); ctx.bezierCurveTo(-55,8,-25,23,0,13);
    ctx.bezierCurveTo(25,23,55,8,61,-23); ctx.bezierCurveTo(58,-54,18,-50,0,-8);
    ctx.moveTo(-2,10); ctx.quadraticCurveTo(-12,43,-24,58);
    ctx.moveTo(2,10); ctx.quadraticCurveTo(12,43,24,58);
  } else {
    ctx.moveTo(-58,18); ctx.quadraticCurveTo(-25,-8,-8,-30);
    ctx.quadraticCurveTo(2,-50,13,-29); ctx.quadraticCurveTo(29,-8,58,18);
    ctx.quadraticCurveTo(29,29,0,17); ctx.quadraticCurveTo(-29,29,-58,18);
    ctx.moveTo(13,-29); ctx.quadraticCurveTo(20,-48,32,-58);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawConcealedOutline(target, time) {
  const x=target.x*w, y=target.y*h;
  const dx=aperture.x-x, dy=aperture.y-y;
  const frameDistance=Math.hypot(dx,dy);
  const focusDistance=Math.abs(focus-target.focus);
  const separation=Math.max(0,1-frameDistance/150)*Math.max(0,1-focusDistance/38);
  if (separation<=.12) return;

  ctx.save();
  ctx.translate(x,y);
  ctx.strokeStyle=`rgba(232,255,196,${.12+separation*.52})`;
  ctx.fillStyle=`rgba(3,8,7,${.05+separation*.2})`;
  ctx.lineWidth=1+separation*1.8;
  ctx.setLineDash([3,5]);
  ctx.lineDashOffset=-time*.018;
  ctx.beginPath();
  ctx.ellipse(0,2,58+Math.sin(time*.002)*3,45, -.12+separation*.08,0,Math.PI*2);
  ctx.fill();
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();
}

function drawCaptureTargets(time) {
  const pulse = .06*Math.sin(time*.002);
  const light = timedOut ? 0 : Math.max(.12, currentLightRatio + pulse);
  silhouetteTargets.forEach((target,index) => {
    if (target.captured) return;
    const current = index === captureIndex;
    const brightMoment=Math.sin(time*.0017+index*1.9)>.68;
    if (current && brightMoment) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(target.x*w,target.y*h,78+14*Math.sin(time*.004),0,Math.PI*2);
      ctx.strokeStyle=`rgba(255,235,150,${.12+currentLightRatio*.18})`;
      ctx.lineWidth=2;
      ctx.setLineDash([4,10]);
      ctx.lineDashOffset=-time*.02;
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }
    const dx = aperture.x - target.x * w;
    const dy = aperture.y - target.y * h;
    const frameDistance = Math.hypot(dx,dy);
    const focusDistance = Math.abs(focus - target.focus);
    const crispness = current ? Math.max(0,1 - frameDistance/120) * Math.max(0,1 - focusDistance/32) : .18;
    if (current) drawConcealedOutline(target,time);
    drawSilhouette(target, (.10 + light * (current ? .58 : .18)) * (1 + Math.sin(time*.003+index)*.04), crispness);
  });
}

function drawHiddenForm() {
  ctx.save();
  ctx.globalCompositeOperation='lighter';
  // Organic canopy / bird-like form assembled from the node constellation.
  const points = nodes.map(n => [n.targetX*w,n.targetY*h]);
  const edges = [[0,1],[0,2],[1,3],[2,4],[3,5],[4,6],[5,7],[6,8],[7,9],[8,9],[7,10],[8,11]];
  let clarity = nodes.reduce((sum,n) => sum + (n.active ? 1 : 0),0)/nodes.length;
  clarity *= solved ? 1 : .65;
  ctx.lineWidth=1.2;
  edges.forEach(([a,b])=>{
    ctx.beginPath(); ctx.moveTo(points[a][0],points[a][1]); ctx.lineTo(points[b][0],points[b][1]);
    ctx.strokeStyle=`rgba(190,255,155,${.03+clarity*.31})`; ctx.stroke();
  });

  points.forEach((p,i)=>{
    ctx.beginPath(); ctx.arc(p[0],p[1],2.5+(clarity*2),0,Math.PI*2);
    ctx.fillStyle=`rgba(205,255,170,${.05+clarity*.5})`; ctx.fill();
  });

  const avgX=points.reduce((s,p)=>s+p[0],0)/points.length;
  const avgY=points.reduce((s,p)=>s+p[1],0)/points.length;
  ctx.beginPath();
  ctx.ellipse(avgX, avgY+h*.03, w*.105, h*.18, 0,0,Math.PI*2);
  ctx.strokeStyle=`rgba(183,255,170,${.035+clarity*.22})`;
  ctx.lineWidth=1;
  ctx.stroke();
  ctx.restore();
}

function drawNodes(time) {
  nodes.forEach((n,i)=>{
    const tx=n.targetX*w, ty=n.targetY*h;
    const dx=aperture.x-tx, dy=aperture.y-ty;
    const distance=Math.hypot(dx,dy);
    const focusMatch=1-Math.min(1,Math.abs((focus/100)-n.targetPhase)/(.22));
    n.active = distance < 115 && focusMatch>.55;
    if (n.active) n.latched = true;
    n.active = n.latched || n.active;
    if(n.active) {
      n.x+=(n.targetX-n.x)*.045; n.y+=(n.targetY-n.y)*.045;
    } else {
      n.x+=((n.targetX-n.x)*.008)+(Math.sin(time*.001+i)*.0006);
      n.y+=((n.targetY-n.y)*.008)+(Math.cos(time*.001+i)*.0006);
    }
    const x=n.targetX*w+(n.x-n.targetX)*w*.28;
    const y=n.targetY*h+(n.y-n.targetY)*h*.28;
    const glow=n.active?18:7;
    ctx.beginPath(); ctx.arc(x,y,glow,0,Math.PI*2);
    ctx.fillStyle=hsla(hueFor(focus,n.targetPhase*360),70,55,n.active?.18:.07); ctx.fill();
    ctx.beginPath(); ctx.arc(x,y,n.active?3.2:2,0,Math.PI*2);
    ctx.fillStyle=n.active?'#cbff93':'#617e67'; ctx.fill();
  });
}

function drawAperture() {
  const radius=52;
  const target=silhouetteTargets[captureIndex];
  if (target && !target.captured) {
    const targetX=target.x*w, targetY=target.y*h;
    ctx.save();
    ctx.beginPath();
    ctx.setLineDash([4,8]);
    ctx.moveTo(aperture.x,aperture.y);
    ctx.lineTo(targetX,targetY);
    ctx.strokeStyle='rgba(165,255,90,.18)';
    ctx.lineWidth=1;
    ctx.stroke();
    ctx.setLineDash([]);
    const frameSize=32;
    ctx.beginPath();
    ctx.moveTo(targetX-frameSize,targetY-frameSize+10); ctx.lineTo(targetX-frameSize,targetY-frameSize); ctx.lineTo(targetX-frameSize+10,targetY-frameSize);
    ctx.moveTo(targetX+frameSize,targetY-frameSize+10); ctx.lineTo(targetX+frameSize,targetY-frameSize); ctx.lineTo(targetX+frameSize-10,targetY-frameSize);
    ctx.moveTo(targetX-frameSize,targetY+frameSize-10); ctx.lineTo(targetX-frameSize,targetY+frameSize); ctx.lineTo(targetX-frameSize+10,targetY+frameSize);
    ctx.moveTo(targetX+frameSize,targetY+frameSize-10); ctx.lineTo(targetX+frameSize,targetY+frameSize); ctx.lineTo(targetX+frameSize-10,targetY+frameSize);
    ctx.strokeStyle='rgba(165,255,90,.38)';
    ctx.lineWidth=1;
    ctx.stroke();
    ctx.restore();
  }
  ctx.save();
  ctx.beginPath(); ctx.arc(aperture.x,aperture.y,radius,0,Math.PI*2);
  ctx.clip();
  ctx.fillStyle=hsla(hueFor(focus),55,55,.09); ctx.fillRect(aperture.x-radius,aperture.y-radius,radius*2,radius*2);
  ctx.restore();
  ctx.beginPath(); ctx.arc(aperture.x,aperture.y,radius,0,Math.PI*2);
  ctx.strokeStyle='rgba(205,255,180,.66)'; ctx.lineWidth=1; ctx.stroke();
  for(let i=0;i<8;i++){
    const a=i*Math.PI/4;
    ctx.beginPath(); ctx.moveTo(aperture.x+Math.cos(a)*(radius-5),aperture.y+Math.sin(a)*(radius-5));
    ctx.lineTo(aperture.x+Math.cos(a)*(radius+5),aperture.y+Math.sin(a)*(radius+5));
    ctx.strokeStyle='rgba(205,255,180,.38)'; ctx.stroke();
  }
  ctx.beginPath(); ctx.arc(aperture.x,aperture.y,3,0,Math.PI*2); ctx.fillStyle='#dcffc9'; ctx.fill();
}

function predatorEscapeStatus(activePredators) {
  const nearest=activePredators
    .map(predator=>({...predator,distance:Math.hypot(aperture.x-predator.x*w,aperture.y-predator.y*h)}))
    .sort((a,b)=>a.distance-b.distance)[0];
  if (!nearest) return 'ACTIVE PREDATOR GAZE';
  const dx=aperture.x-nearest.x*w;
  const dy=aperture.y-nearest.y*h;
  const direction=Math.abs(dx)>=Math.abs(dy)
    ? (dx>=0?'RIGHT':'LEFT')
    : (dy>=0?'DOWN':'UP');
  const focusSafe=Math.abs(focus-nearest.safeFocus)<18;
  return `ACTIVE GAZE — MOVE ${direction} AWAY${focusSafe?'':` · SHIFT PIGMENT TOWARD ${nearest.safeFocus}`}`;
}

function trackingPredators(time) {
  return predators.filter(predator=>predatorState(predator,time)==='tracking');
}

function update(time) {
  focusValue.textContent=focus;
  const activePredators=predators.filter(predator=>predatorState(predator,time)==='active');
  const watchingPredators=trackingPredators(time);
  const speed=activePredators.length?(hardMode?6.8:5.4):3.2;
  const moving=keys.ArrowLeft||keys.ArrowRight||keys.ArrowUp||keys.ArrowDown||keys.a||keys.d||keys.w||keys.s;
  if(moving) tutorialMoved=true;
  if(keys.ArrowLeft||keys.a) aperture.x-=speed;
  if(keys.ArrowRight||keys.d) aperture.x+=speed;
  if(keys.ArrowUp||keys.w) aperture.y-=speed;
  if(keys.ArrowDown||keys.s) aperture.y+=speed;
  aperture.x=Math.max(30,Math.min(w-30,aperture.x));
  aperture.y=Math.max(30,Math.min(h-30,aperture.y));
  reticle.style.left=`${aperture.x}px`; reticle.style.top=`${aperture.y}px`;

  collisionCooldown=Math.max(0,collisionCooldown-1);
  if (collisionCooldown===0) {
    const collision=activePredators.some(predator=>Math.hypot(aperture.x-predator.x*w,aperture.y-predator.y*h)<38);
    if (collision) {
      gazeThreat=Math.min(100,gazeThreat+18);
      collisionCooldown=45;
      collisionFeedbackUntil=performance.now()+2200;
      collisionStatus.textContent='APERTURE CONTACT';
      collisionStatus.className='contact';
      canvas.parentElement.classList.remove('collision-flash');
      void canvas.parentElement.offsetWidth;
      canvas.parentElement.classList.add('collision-flash');
      if (performance.now() >= feedbackUntil) statusText.textContent='CONTACT! PREDATOR COLLISION';
    }
  }
  if (collisionFeedbackUntil && performance.now()>collisionFeedbackUntil) {
    collisionFeedbackUntil=0;
    collisionStatus.textContent='CLEAR';
    collisionStatus.className='clear';
  }

  if (activePredators.length) {
    let exposure=0;
    activePredators.forEach(predator=>{
      const distance=Math.hypot(aperture.x-predator.x*w,aperture.y-predator.y*h);
      const gaze=distance<190 ? 1-distance/190 : 0;
      const focusSafe=Math.abs(focus-predator.safeFocus)<18;
      exposure+=gaze*(focusSafe?.35:1);
    });
    gazeThreat=Math.min(100,gazeThreat+exposure*1.15);
  } else {
    gazeThreat=hardMode
      ? Math.min(100,gazeThreat+.055)
      : Math.max(0,gazeThreat-.38);
  }
  if (gazeThreat>=100) {
    predatorOverwhelmed=true;
    restartAttempt('LOSE — PREDATOR PRESSURE OVERWHELMED THE FIELD');
  }
  gazeValue.textContent=`${Math.round(gazeThreat)}%`;
  gazeValue.style.color=gazeThreat>65?'#ff7777':gazeThreat>35?'#ffd66e':'#a5ff5a';
  if (predatorOverwhelmed) {
    statusText.textContent='GAZE OVERWHELM — RESETTING FIELD';
    gazeThreat=Math.max(0,gazeThreat-1.4);
    if (gazeThreat<=0) predatorOverwhelmed=false;
  } else if (activePredators.length && performance.now() >= feedbackUntil) {
    statusText.textContent=predatorEscapeStatus(activePredators);
  } else if (watchingPredators.length && performance.now() >= feedbackUntil) {
    statusText.textContent=`EYES EMERGING — ${watchingPredators.length} TRACKING · ADJUST POSITION/FOCUS BEFORE THEY ACTIVATE`;
  } else if (hardMode && !activePredators.length && performance.now() >= feedbackUntil) {
    statusText.textContent='CONSTANT PRESSURE — ROUTE NODES AND KEEP THE IRIS MOVING';
  }
  const elapsed=(performance.now()-startedAt)/1000;
  const remaining=Math.max(0,maxLightTime-elapsed);
  currentLightRatio=timedOut?0:Math.max(0,remaining/maxLightTime);
  lightValue.textContent=`${remaining.toFixed(1)}s`;
  lightBar.style.width=`${Math.round(currentLightRatio*100)}%`;
  lightBar.style.background=currentLightRatio>.5?'#a5ff5a':currentLightRatio>.25?'#ffd66e':'#ff7777';
  lightReadout.classList.toggle('urgent',remaining>0&&remaining<=15);

  if (remaining <= 0 && captureIndex < silhouetteTargets.length) {
    timedOut=true;
    lightValue.textContent='0.0s';
    statusText.textContent='LIGHT EXPIRED';
    objective.textContent='Targets lost to fading light';
    restartAttempt('LOSE — FADING LIGHT EXPIRED');
  } else if (!timedOut) {
    const target=silhouetteTargets[captureIndex];
    if (target && !target.captured) {
      const dx=aperture.x-target.x*w, dy=aperture.y-target.y*h;
      const frameDistance=Math.hypot(dx,dy);
      const focusDistance=Math.abs(focus-target.focus);
      const inFrame=frameDistance<(hardMode?58:78);
      const centeredDistance=hardMode?24:28;
      const centered=frameDistance<centeredDistance;
      const focusTolerance=hardMode?14:18;
      const inFocus=focusDistance<focusTolerance;
      const crispness=Math.max(0, 1-frameDistance/(hardMode?58:78)) * Math.max(0, 1-focusDistance/focusTolerance);
      const separated=crispness>.32;
      revealGuide.textContent=hardMode
        ? (separated
          ? `MOVE FAST · STAY SHARP · ${Math.round(crispness*100)}% READABILITY`
          : 'MOVE FAST · ALIGN IRIS AND PIGMENT BEFORE HOLDING')
        : (separated
          ? `SHAPE SEPARATING · ${Math.round(crispness*100)}% READABILITY`
          : 'SEARCH: shift aperture until foliage separates');
      revealGuide.classList.toggle('locked',centered && crispness>.75);
      focusValue.textContent=focus;
      focusMeter.style.width=`${Math.round(crispness*100)}%`;
      focusMeter.style.background=crispness>.75?'#a5ff5a':crispness>.35?'#ffd66e':'#ff7777';
      captureStatus.className='';
      if (centered && inFocus && crispness>.65) {
        captureStatus.textContent=captureHold>0?'HOLDING':'READY';
        captureStatus.classList.add(captureHold>0?'holding':'ready');
      } else {
        captureStatus.textContent=separated?'ALIGN':'SEARCHING';
        captureStatus.classList.add('not-ready');
      }
      if (centered && inFocus && crispness>.65) {
        aimSteadyFrames++;
      } else {
        aimSteadyFrames=0;
      }
      if (centered && inFocus && aimSteadyFrames>=10) {
        captureHold += 1/60;
        if (performance.now() >= feedbackUntil) statusText.textContent=`SHARP ${Math.round(crispness*100)}% — HOLD ${Math.min(100,Math.round(captureHold/captureDuration*100))}%`;
        if (captureHold >= captureDuration) {
          target.captured=true;
          captureIndex++;
          captureHold=0;
          aimSteadyFrames=0;
          if (captureIndex < silhouetteTargets.length) {
            if (performance.now() >= feedbackUntil) statusText.textContent=`CAPTURED ${target.name}`;
            objective.textContent=`Frame ${silhouetteTargets[captureIndex].name}`;
          }
        }
      } else {
        captureHold=Math.max(0,captureHold-.018);
        if (performance.now() >= feedbackUntil) {
          const direction=focus < target.focus ? 'raise' : 'lower';
          if (!centered) {
            const horizontal=dx<0?'RIGHT':'LEFT';
            const vertical=dy<0?'DOWN':'UP';
            statusText.textContent=!activePredators.length && !watchingPredators.length
              ? `MOVE QUICKLY · CENTER PRECISELY — ${Math.abs(dx)>Math.abs(dy)?horizontal:vertical}`
              : `CENTER TARGET — MOVE ${Math.abs(dx)>Math.abs(dy)?horizontal:vertical}`;
          } else {
            statusText.textContent=inFocus
              ? (hardMode
                ? `HOLD SHARP · MOVE NOW, CONFIRM PRECISELY ${Math.max(0,Math.min(100,Math.round(aimSteadyFrames/10*100)))}%`
                : `HOLD STEADY · EDGE STABILITY ${Math.max(0,Math.min(100,Math.round(aimSteadyFrames/10*100)))}%`)
              : `FOCUS ${Math.round(focusDistance)} OFF — ${direction} pigment${hardMode?' · ADJUST QUICKLY':''}`;
          }
        }
      }
    }
  }

  const captured=silhouetteTargets.filter(target=>target.captured).length;
  syncValue.textContent=`${String(Math.round(captured/silhouetteTargets.length*100)).padStart(2,'0')}%`;
  formName.textContent=captured ? `${captured}/${silhouetteTargets.length} CAPTURED` : 'HIDDEN';
  const railConflicts=forbiddenRailContacts();
  railValue.textContent=railConflicts ? `${railConflicts} CONFLICT${railConflicts===1?'':'S'}` : 'CLEAR';
  railValue.style.color=railConflicts?'#ff7777':'#a5ff5a';
  const stage=Math.min(3,1+captured+(railConflicts===0?1:0));
  stageValue.textContent=stage;
  if (captured===silhouetteTargets.length) {
    if (railConflicts===0) {
      formName.textContent=`${silhouetteTargets.length}/${silhouetteTargets.length} SECURED`;
      objective.textContent='Stage cleared — all captures and rails secure';
      statusText.textContent='CAPTURE SEQUENCE COMPLETE · NETWORK SECURE';
      restartAttempt('WIN — SILHOUETTES SECURED');
    } else {
      formName.textContent=`${silhouetteTargets.length}/${silhouetteTargets.length} CAPTURED`;
      objective.textContent='Captures complete — clear rail conflicts to finish';
      statusText.textContent='CAPTURED · NETWORK UNSAFE — SEPARATE MATCHING CHARGES';
    }
  } else if (silhouetteTargets[captureIndex]) {
    objective.textContent=starterMode
      ? `Calm practice — frame ${silhouetteTargets[captureIndex].name}`
      : `Advanced challenge — frame ${silhouetteTargets[captureIndex].name} · speed + precision`;
  }

  if (!activePredators.length && !watchingPredators.length && !predatorOverwhelmed && railConflicts && captured < silhouetteTargets.length && performance.now() >= feedbackUntil) {
    statusText.textContent='RAIL NETWORK CONFLICT — SEPARATE MATCHING CHARGES';
  }
  if (activePredators.length && !predatorOverwhelmed && performance.now() >= feedbackUntil) {
    statusText.textContent=predatorEscapeStatus(activePredators);
  }
}

function loop(time) {
  update(time);
  drawBackground(time);
  drawVines(time);
  drawPigmentPatterns(time);
  drawPredatorEyes(time);
  drawCaptureTargets(time);
  drawHiddenForm();
  drawNodes(time);
  drawAperture();
  drawRailNetwork();
  requestAnimationFrame(loop);
}

canvas.addEventListener('pointermove', e=>{
  const rect=canvas.getBoundingClientRect();
  pointer.x=e.clientX-rect.left; pointer.y=e.clientY-rect.top;
  if (railDrag) {
    railPointer.x=pointer.x;
    railPointer.y=pointer.y;
    railDrag.proposedRail=railAtPointer(pointer.y);
    return;
  }
  if(e.buttons) { aperture.x=pointer.x; aperture.y=pointer.y; tutorialMoved=true; }
});
canvas.addEventListener('pointerdown', e=>{
  const rect=canvas.getBoundingClientRect();
  pointer.x=e.clientX-rect.left;
  pointer.y=e.clientY-rect.top;
  const hit=nodes.findIndex((node,index)=>{
    const pos=railNodePosition(index,node.rail);
    return Math.hypot(pointer.x-pos.x,pointer.y-pos.y)<18;
  });
  if (hit>=0) {
    railDrag={ index:hit, proposedRail:railAtPointer(pointer.y) };
    railPointer={ x:pointer.x,y:pointer.y };
  } else {
    aperture.x=pointer.x;
    aperture.y=pointer.y;
    tutorialMoved=true;
  }
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointerup', ()=>{
  if (!railDrag) return;
  const nodeIndex=railDrag.index;
  const targetRail=railAtPointer(railPointer.y);
  if (targetRail<0) {
    statusText.textContent='MOVE CANCELLED — RETURNED TO THE CURRENT RAIL';
  } else if (railMoveBlocked(nodeIndex,targetRail)) {
    const alternatives=safeAlternateRails(nodeIndex)
      .filter(rail=>!railMoveCausesNodeCollision(nodeIndex,rail))
      .map(rail=>railNames[rail]).join(' ');
    collisionStatus.textContent=railMoveForbidsCharge(nodeIndex,targetRail)?'CHARGE CONFLICT':'NODE SPACING';
    collisionStatus.className='blocked';
    collisionFeedbackUntil=performance.now()+2200;
    statusText.textContent=`MOVE BLOCKED: destination unsafe · safe rails ${alternatives || 'none'}`;
  } else {
    if (nodes[nodeIndex].rail!==targetRail) tutorialNodeMoved=true;
    nodes[nodeIndex].rail=targetRail;
  }
  railDrag=null;
});

window.addEventListener('keydown',e=>{
  const k=e.key.toLowerCase();
  keys[k]=true;
  keys[e.key]=true;
  if(k==='q') { focus=Math.max(0,focus-1); focusInput.value=focus; focusValue.textContent=focus; tutorialPigment=true; }
  if(k==='e') { focus=Math.min(100,focus+1); focusInput.value=focus; focusValue.textContent=focus; tutorialPigment=true; }
  if(e.key==='[' || e.key===']') {
    e.preventDefault();
    keyboardRailNode=(keyboardRailNode+(e.key===']'?1:-1)+nodes.length)%nodes.length;
    statusText.textContent=`NODE ${keyboardRailNode+1}/${nodes.length} SELECTED · CHARGE ${chargeNames[nodes[keyboardRailNode].charge]} · RAIL ${railNames[nodes[keyboardRailNode].rail]}`;
  }
  if(e.key===',' || e.key==='.') {
    e.preventDefault();
    const nodeIndex=keyboardRailNode;
    const direction=e.key==='.'?1:-1;
    const targetRail=Math.max(0,Math.min(railNames.length-1,nodes[nodeIndex].rail+direction));
    if (targetRail===nodes[nodeIndex].rail) {
      statusText.textContent='NODE ALREADY AT THAT RAIL EDGE';
    } else if (railMoveBlocked(nodeIndex,targetRail)) {
      collisionStatus.textContent=railMoveForbidsCharge(nodeIndex,targetRail)?'CHARGE CONFLICT':'NODE SPACING';
      collisionStatus.className='blocked';
      collisionFeedbackUntil=performance.now()+2200;
      statusText.textContent=`KEYBOARD MOVE BLOCKED · TRY A SAFE RAIL`;
    } else {
      nodes[nodeIndex].rail=targetRail;
      tutorialNodeMoved=true;
      statusText.textContent=`NODE ${nodeIndex+1} MOVED TO RAIL ${railNames[targetRail]} · CHARGE ${chargeNames[nodes[nodeIndex].charge]}`;
    }
  }
});
window.addEventListener('keyup',e=>{
  keys[e.key.toLowerCase()]=false;
  keys[e.key]=false;
});
focusInput.addEventListener('input',()=>{ focus=+focusInput.value; focusValue.textContent=focus; tutorialFocused=true; });
canvas.addEventListener('wheel',e=>{
  e.preventDefault();
  focus=Math.max(0,Math.min(100,focus-Math.sign(e.deltaY)));
  focusInput.value=focus;
  focusValue.textContent=focus;
  tutorialPigment=true;
},{passive:false});

window.addEventListener('resize',resize);
document.querySelectorAll('[data-level]').forEach(button=>{
  button.classList.toggle('active',
    (button.dataset.level==='hard' && hardMode) ||
    (button.dataset.level==='starter' && !hardMode));
  button.addEventListener('click',()=>{
    const base=location.href.split('?')[0];
    location.href=`${base}${button.dataset.level==='hard'?'?level=hard':''}`;
  });
});
if (hardMode && tutorialCard) tutorialCard.style.display='none';
if (hardMode) {
  levelName.textContent='LEVEL 2 · ADVANCED';
  document.title='Chroma Aperture — Advanced Multi-node';
  objective.textContent='Advanced multi-node — route safely, move quickly, capture precisely';
  statusText.textContent='CONSTANT PRESSURE — ROUTE NODES AND KEEP THE IRIS MOVING';
}
if (starterMode) {
  levelName.textContent='LEVEL 1 · GUIDED';
  document.title='Chroma Aperture — Guided Starter';
  objective.textContent='Calm practice — learn the aperture and frame the Jungle Cat';
  statusText.textContent='CALM STARTER FIELD — PRACTICE AT YOUR PACE';
}
resize();
requestAnimationFrame(loop);
