const canvas = document.getElementById('world');
const ctx = canvas.getContext('2d');
const focusInput = document.getElementById('focus');
const reticle = document.getElementById('reticle');
const syncValue = document.getElementById('syncValue');
const formName = document.getElementById('formName');
const objective = document.getElementById('objective');
const statusText = document.getElementById('status');

let w = 0, h = 0, dpr = 1;
let pointer = { x: 0, y: 0 };
let aperture = { x: 0, y: 0 };
let focus = 50;
let keys = {};
let settled = 0;
let solved = false;

const canopy = [
  [.50,.22],[.43,.29],[.57,.29],[.38,.38],[.62,.38],[.31,.47],[.69,.47],
  [.42,.49],[.58,.49],[.50,.58],[.36,.64],[.64,.64],[.50,.72]
];

const nodes = canopy.map((p,i) => ({
  targetX: p[0], targetY: p[1],
  x: .12 + ((i * 0.173) % .76), y: .16 + ((i * 0.227) % .68),
  vx: 0, vy: 0, targetPhase: (i % 3) / 3, active: false, latched: false
}));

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
  }
  ctx.restore();
}

function drawHiddenForm() {
  ctx.save();
  ctx.globalCompositeOperation='lighter';
  // Organic canopy / bird-like form assembled from the node constellation.
  const points = nodes.map(n => [n.targetX*w,n.targetY*h]);
  const edges = [[0,1],[0,2],[1,3],[2,4],[3,5],[4,6],[5,7],[6,8],[7,9],[8,9],[7,10],[8,11],[9,12],[10,12],[11,12]];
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

function update() {
  const speed=3.2;
  if(keys.ArrowLeft||keys.a) aperture.x-=speed;
  if(keys.ArrowRight||keys.d) aperture.x+=speed;
  if(keys.ArrowUp||keys.w) aperture.y-=speed;
  if(keys.ArrowDown||keys.s) aperture.y+=speed;
  aperture.x=Math.max(30,Math.min(w-30,aperture.x));
  aperture.y=Math.max(30,Math.min(h-30,aperture.y));
  reticle.style.left=`${aperture.x}px`; reticle.style.top=`${aperture.y}px`;
  const active=nodes.filter(n=>n.latched).length;
  settled=active/nodes.length;
  const pct=Math.round(settled*100);
  syncValue.textContent=`${String(pct).padStart(2,'0')}%`;
  if(pct>=92&&!solved) {
    solved=true;
    formName.textContent='CANOPY WRAITH';
    objective.textContent='Chromatic form revealed';
    statusText.textContent='FIELD SYNCHRONIZED';
  }
}

function loop(time) {
  update();
  drawBackground(time);
  drawVines(time);
  drawHiddenForm();
  drawNodes(time);
  drawAperture();
  requestAnimationFrame(loop);
}

canvas.addEventListener('pointermove', e=>{
  const rect=canvas.getBoundingClientRect();
  pointer.x=e.clientX-rect.left; pointer.y=e.clientY-rect.top;
  if(e.buttons) { aperture.x=pointer.x; aperture.y=pointer.y; }
});
canvas.addEventListener('pointerdown', e=>{
  const rect=canvas.getBoundingClientRect();
  aperture.x=e.clientX-rect.left; aperture.y=e.clientY-rect.top;
  canvas.setPointerCapture(e.pointerId);
});

window.addEventListener('keydown',e=>{
  const k=e.key.toLowerCase();
  keys[k]=true;
  keys[e.key]=true;
  if(k==='q') { focus=Math.max(0,focus-3); focusInput.value=focus; }
  if(k==='e') { focus=Math.min(100,focus+3); focusInput.value=focus; }
});
window.addEventListener('keyup',e=>{
  keys[e.key.toLowerCase()]=false;
  keys[e.key]=false;
});
focusInput.addEventListener('input',()=>{ focus=+focusInput.value; });
canvas.addEventListener('wheel',e=>{
  e.preventDefault();
  focus=Math.max(0,Math.min(100,focus-Math.sign(e.deltaY)*3));
  focusInput.value=focus;
},{passive:false});

window.addEventListener('resize',resize);
resize();
requestAnimationFrame(loop);
