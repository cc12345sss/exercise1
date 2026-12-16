'use strict';
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const overlay = document.getElementById('overlay');
const overlayTitle = document.getElementById('overlay-title');
const overlayText = document.getElementById('overlay-text');
const startButton = document.getElementById('start');
const pauseButton = document.getElementById('pause');
const restartButton = document.getElementById('restart');
const muteButton = document.getElementById('mute');
const statusLabel = document.getElementById('status');
const scoreLabel = document.getElementById('score');
const healthLabel = document.getElementById('health');
const W = canvas.width, H = canvas.height;
const keys = new Set();
const stars = Array.from({length:110}, () => ({x:Math.random()*W,y:Math.random()*H,r:.5+Math.random()*1.5,s:8+Math.random()*25}));
const MAX_HEALTH = 3;
const INVULNERABLE_SECONDS = 1.5;
let player, bullets, enemies, particles, score, spawnTimer, fireTimer, elapsed;
let running = false, paused = false, lastTime = 0, starTime = 0;
let muted = false, audioContext = null;

function updateHud() {
  scoreLabel.textContent = `Score: ${score}`;
  healthLabel.setAttribute('aria-label', `Health: ${player.health} of ${MAX_HEALTH}`);
  healthLabel.innerHTML = `Health: <span class="hearts" aria-hidden="true">${'♥ '.repeat(player.health)}${'♡ '.repeat(MAX_HEALTH-player.health)}</span>`;
}
function reset() {
  player = {x:W/2,y:H-55,w:46,h:46,speed:360,health:MAX_HEALTH,invulnerable:0};
  bullets=[]; enemies=[]; particles=[]; score=0; spawnTimer=.7; fireTimer=0; elapsed=0;
  updateHud();
}
function showOverlay(title,text,button) {
  overlayTitle.textContent=title;
  overlayText.textContent=text;
  startButton.textContent=button;
  overlay.classList.remove('hidden');
}
function prepareAudio() {
  if(muted) return;
  try {
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    if(!AudioCtor) return;
    if(!audioContext) audioContext = new AudioCtor();
    if(audioContext.state === 'suspended') audioContext.resume().catch(()=>{});
  } catch (_) { /* Gameplay remains available if audio is blocked. */ }
}
function sound(kind) {
  if(muted || !audioContext || audioContext.state !== 'running') return;
  try {
    const now=audioContext.currentTime;
    const osc=audioContext.createOscillator();
    const gain=audioContext.createGain();
    osc.connect(gain);gain.connect(audioContext.destination);
    const shoot=kind==='shoot';
    osc.type=shoot?'square':'sawtooth';
    osc.frequency.setValueAtTime(shoot?740:190,now);
    osc.frequency.exponentialRampToValueAtTime(shoot?300:48,now+(shoot?.085:.23));
    gain.gain.setValueAtTime(shoot?.035:.085,now);
    gain.gain.exponentialRampToValueAtTime(.001,now+(shoot?.09:.25));
    osc.start(now);osc.stop(now+(shoot?.10:.26));
  } catch (_) { /* Ignore audio errors; never interrupt the game. */ }
}
function start() {
  prepareAudio();reset();keys.clear();running=true;paused=false;
  overlay.classList.add('hidden');statusLabel.textContent='Playing';
  pauseButton.disabled=false;pauseButton.textContent='Pause';
  lastTime=performance.now();
}
function togglePause() {
  if(!running)return;
  paused=!paused;keys.clear();
  statusLabel.textContent=paused?'Paused':'Playing';
  pauseButton.textContent=paused?'Resume':'Pause';
  if(paused)showOverlay('Paused','Press P or Resume to continue. Restart begins a new game.','Resume Game');
  else {overlay.classList.add('hidden');lastTime=performance.now();prepareAudio();}
}
function endGame() {
  running=false;paused=false;keys.clear();
  statusLabel.textContent='Game over';pauseButton.disabled=true;pauseButton.textContent='Pause';
  showOverlay('Game Over',`Final score: ${score}. Ready to try again?`,'Play Again');
}
startButton.addEventListener('click',()=>{if(running&&paused)togglePause();else start();});
pauseButton.addEventListener('click',()=>{prepareAudio();togglePause();});
restartButton.addEventListener('click',start);
muteButton.addEventListener('click',()=>{
  muted=!muted;
  muteButton.textContent=muted?'Sound: Off':'Sound: On';
  muteButton.setAttribute('aria-pressed',String(muted));
  if(!muted)prepareAudio();
});
window.addEventListener('keydown',e=>{
  const key=e.key.toLowerCase();
  if(['arrowleft','arrowright',' ','a','d','p'].includes(key))e.preventDefault();
  if(key==='p'&&!e.repeat){prepareAudio();togglePause();return;}
  keys.add(key);
});
window.addEventListener('keyup',e=>keys.delete(e.key.toLowerCase()));
window.addEventListener('blur',()=>{keys.clear();if(running&&!paused)togglePause();});
function shoot(){
  bullets.push({x:player.x,y:player.y-27,previousY:player.y-27,w:5,h:18,speed:580});
  sound('shoot');
}
function spawnEnemy(){
  const w=38+Math.random()*18;
  const speedMultiplier=Math.min(2.3,1+elapsed/85);
  enemies.push({x:w/2+6+Math.random()*(W-w-12),y:-35,w,h:35,speed:(65+Math.random()*45)*speedMultiplier});
}
function collides(a,b){
  return Math.abs(a.x-b.x)<(a.w+b.w)/2 && Math.abs(a.y-b.y)<(a.h+b.h)/2;
}
// Swept vertical collision avoids a fast projectile skipping through an enemy between frames.
function bulletHitsEnemy(b,e){
  const leftOverlap=Math.abs(b.x-e.x)<(b.w+e.w)/2;
  const bulletTop=Math.min(b.y,b.previousY)-b.h/2;
  const bulletBottom=Math.max(b.y,b.previousY)+b.h/2;
  return leftOverlap && bulletTop<e.y+e.h/2 && bulletBottom>e.y-e.h/2;
}
function explode(x,y,color,count=14){
  for(let i=0;i<count;i++){
    const angle=Math.random()*Math.PI*2,speed=55+Math.random()*155,life=.3+Math.random()*.35;
    particles.push({x,y,vx:Math.cos(angle)*speed,vy:Math.sin(angle)*speed,life,maxLife:life,r:1.5+Math.random()*3,color});
  }
}
function update(dt){
  elapsed+=dt;
  const direction=(keys.has('arrowright')||keys.has('d')?1:0)-(keys.has('arrowleft')||keys.has('a')?1:0);
  player.x=Math.max(player.w/2+6,Math.min(W-player.w/2-6,player.x+direction*player.speed*dt));
  player.invulnerable=Math.max(0,player.invulnerable-dt);
  fireTimer-=dt;
  if(keys.has(' ')&&fireTimer<=0){shoot();fireTimer=.19;}
  spawnTimer-=dt;
  if(spawnTimer<=0){spawnEnemy();spawnTimer=Math.max(.38,1.15-elapsed/120)+Math.random()*.25;}
  for(const b of bullets){b.previousY=b.y;b.y-=b.speed*dt;}
  for(const e of enemies)e.y+=e.speed*dt;
  for(let i=bullets.length-1;i>=0;i--){
    const b=bullets[i];
    if(b.y< -20){bullets.splice(i,1);continue;}
    for(let j=enemies.length-1;j>=0;j--){
      if(bulletHitsEnemy(b,enemies[j])){
        explode(enemies[j].x,enemies[j].y,'#ff799c');
        bullets.splice(i,1);enemies.splice(j,1);score+=10;updateHud();sound('explosion');break;
      }
    }
  }
  for(let i=enemies.length-1;i>=0;i--){
    const e=enemies[i];
    if(e.y>H+e.h/2){enemies.splice(i,1);continue;}
    if(player.invulnerable<=0 && collides(player,e)){
      enemies.splice(i,1);explode(e.x,e.y,'#ff799c',18);
      explode(player.x,player.y,'#6ee7ff',12);
      player.health--;player.invulnerable=INVULNERABLE_SECONDS;
      updateHud();sound('explosion');
      if(player.health<=0){endGame();break;}
    }
  }
  for(let i=particles.length-1;i>=0;i--){
    const p=particles[i];p.x+=p.vx*dt;p.y+=p.vy*dt;p.life-=dt;
    if(p.life<=0)particles.splice(i,1);
  }
}
function drawShip(x,y,w,h,enemy=false){
  ctx.save();ctx.translate(x,y);
  if(enemy){
    ctx.fillStyle='#f56b8e';ctx.strokeStyle='#ffb3c6';ctx.lineWidth=2;
    ctx.beginPath();ctx.moveTo(0,h*.48);ctx.lineTo(-w*.48,-h*.3);ctx.lineTo(-w*.17,-h*.14);ctx.lineTo(0,-h*.48);ctx.lineTo(w*.17,-h*.14);ctx.lineTo(w*.48,-h*.3);ctx.closePath();ctx.fill();ctx.stroke();
    ctx.fillStyle='#5d173a';ctx.fillRect(-6,-7,12,11);
  }else{
    ctx.fillStyle=player.invulnerable>0?'#a9f5ff':'#42c9f5';ctx.strokeStyle='#b6f5ff';ctx.lineWidth=2;
    ctx.beginPath();ctx.moveTo(0,-h*.5);ctx.lineTo(w*.22,-h*.08);ctx.lineTo(w*.48,h*.4);ctx.lineTo(w*.12,h*.28);ctx.lineTo(0,h*.4);ctx.lineTo(-w*.12,h*.28);ctx.lineTo(-w*.48,h*.4);ctx.lineTo(-w*.22,-h*.08);ctx.closePath();ctx.fill();ctx.stroke();
    ctx.fillStyle='#15365c';ctx.beginPath();ctx.ellipse(0,-5,6,12,0,0,Math.PI*2);ctx.fill();
    ctx.fillStyle='#ffcf65';ctx.fillRect(-11,h*.39,7,8);ctx.fillRect(4,h*.39,7,8);
  }
  ctx.restore();
}
function draw(){
  ctx.fillStyle='#050b1d';ctx.fillRect(0,0,W,H);
  for(const s of stars){
    const y=(s.y+starTime*s.s)%H;
    ctx.globalAlpha=.35+s.r*.25;ctx.fillStyle='#d9ecff';
    ctx.beginPath();ctx.arc(s.x,y,s.r,0,Math.PI*2);ctx.fill();
  }
  ctx.globalAlpha=1;
  for(const b of bullets){ctx.fillStyle='#fff5a3';ctx.shadowColor='#ffde4f';ctx.shadowBlur=13;ctx.fillRect(b.x-b.w/2,b.y-b.h/2,b.w,b.h);ctx.shadowBlur=0;}
  for(const e of enemies)drawShip(e.x,e.y,e.w,e.h,true);
  for(const p of particles){ctx.globalAlpha=Math.max(0,p.life/p.maxLife);ctx.fillStyle=p.color;ctx.beginPath();ctx.arc(p.x,p.y,p.r,0,Math.PI*2);ctx.fill();}
  ctx.globalAlpha=1;
  if(player){
    if(player.invulnerable<=0 || Math.floor(player.invulnerable*10)%2===0)drawShip(player.x,player.y,player.w,player.h);
    if(player.invulnerable>0){ctx.strokeStyle='rgba(105,226,255,.5)';ctx.lineWidth=2;ctx.beginPath();ctx.arc(player.x,player.y,35,0,Math.PI*2);ctx.stroke();}
  }
}
function frame(now){
  const dt=Math.max(0,Math.min((now-lastTime)/1000,.05));lastTime=now;
  if(!paused)starTime+=dt;
  if(running&&!paused)update(dt);
  draw();requestAnimationFrame(frame);
}
reset();requestAnimationFrame(frame);
