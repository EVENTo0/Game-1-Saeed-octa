import { ITEMS, itemById, TIERS } from './meta/wardrobe.js';
import { buildWardrobe } from './ui/wardrobeScreen.js';
import { rankOf } from './meta/rank.js';
import { LEVELS } from './core/levels.js';
import {bindPerformancePanel} from './ui/performance.js';
import {SessionPerformance} from './meta/frameMeter.js';
import { Teaser,beats,duration } from './ui/teaser.js';
import { Showcase } from './ui/showcase.js';
import { Season,tasks,dyes } from './meta/season.js';
import { Rally } from './rally/rally.js';
import { Game, MatchState } from './core/game.js';
import { HUD, Screens } from './ui/hud.js';
import { I18n } from './ui/i18n.js';
import { AudioSystem } from './audio/audio.js';
import { Music } from './audio/music.js';
import { POWER_IDS } from './octa/powers.js';
import { InputManager } from './ui/input.js';
import { TouchControls, isTouchDevice } from './ui/touchControls.js';
import { setHaptics } from './ui/haptics.js';
import { Profile, SKINS } from './meta/progression.js';
import { challengeView, dayIndex } from './meta/challenges.js';
import { CONFIG } from './core/config.js';
import { CrashGuard } from './core/crashGuard.js';
import { Settings, shouldRender } from './ui/settings.js';
import { buildSettingsScreen } from './ui/settingsScreen.js';
import { LayoutEditor, applyLayout } from './ui/layoutEditor.js';

const $ = (id) => document.getElementById(id);
const fmtTime = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

const i18n = new I18n();
i18n.apply();

const audio = new AudioSystem();
const music = new Music(audio);
const hud = new HUD(i18n);
const screens = new Screens();
const canvas = $('game-canvas');

const settings = new Settings(safeStorage());
const prefs = settings.data;          // read-only view; write through settings.set()
const touchMode = isTouchDevice();
// If the last session was cut off mid-match (a phone killing the tab for
// memory), come back in performance mode instead of crashing again.
const guard = new CrashGuard(safeStorage());
const recoveredFromCrash = guard.consumeCrash() && prefs.quality !== 'low';
if (recoveredFromCrash) settings.set('quality', 'low');
const game = new Game(canvas, { audio, hud, i18n, quality: prefs.quality, mobile: touchMode });
const input = new InputManager();
input.sensitivity = prefs.sensitivity;
input.attachKeyboard(window, canvas);
const touch = new TouchControls($('hud'), input).attach();

function safeStorage() {
  try { const k = '__probe'; localStorage.setItem(k, '1'); localStorage.removeItem(k); return localStorage; }
  catch { return null; }
}
const profile = new Profile(safeStorage());
const skinById = (id) => SKINS.find((k) => k.id === id) ?? ITEMS.find((k) => k.slot === 'skin' && k.id === id) ?? SKINS[0];
game.setLook(profile.wardrobe.look());
if (profile.data.skin !== 'classic') game.setSkin(skinById(profile.data.skin));
// Adapt to frame time on each device.
game.dynamicResolution = true;

input.mouseEnabled = !touchMode;
// Aim assist exists to make up for a thumb on glass; a mouse does not need it.
game.aimAssistEnabled = touchMode && prefs.assist !== false;
setHaptics(prefs.haptics !== false);
hud.setTouch(touchMode);
touch.setEnabled(false);


// ------------------------------------------------------------------ flow
let uiState='splash';
const season=new Season(safeStorage());
const stage=new Showcase();
stage.setLook(profile.wardrobe.look());
const meter = new SessionPerformance();
bindPerformancePanel(meter, i18n);
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
game.reducedMotion = reduced.matches;
reduced.addEventListener('change', e => { game.reducedMotion = e.matches; });
const tr=(a,b)=>i18n.rtl?a:b;
const paint=()=>game.octa.materials[0].color.setHex(dyes[season.dye][1]);
paint();
let signalRun=false;
let film,filmFrom,filmNote;
function startFilm(e){
  e.stopPropagation();if(!['menu','splash'].includes(uiState))return;
  audio.unlock();filmFrom=uiState;uiState='film';film=new Teaser(stage);filmNote=-1;
  screens.hideAll();$('film33').classList.remove('hidden');
}
function endFilm(){
  if(uiState!=='film')return;
  film.dispose();film=null;$('film33').classList.add('hidden');
  uiState=filmFrom;screens.show(filmFrom);guardInput($(filmFrom));
}
function advanceFilm(dt){
  if(document.hidden)return;
  film.elapsed+=dt;
  if(film.elapsed>=duration){endFilm();return}
  const id=film.draw(game.renderer,film.elapsed,skinById(profile.data.skin),dyes[season.dye][1],i18n.rtl);
  const card=$('filmTitles');
  if(card.dataset.id!==String(id)){
    const [,a,b,c,d]=beats[id];card.dataset.id=String(id);
    card.querySelector('strong').textContent=tr(a,b);card.querySelector('span').textContent=tr(c,d);
    card.classList.toggle('wide',id===0||id===4);
    if(!matchMedia('(prefers-reduced-motion: reduce)').matches)card.animate([{opacity:0,transform:'translateY(12px)'},{opacity:1,transform:'translateY(0)'}],{duration:310});
  }
  const note=Math.floor(film.elapsed*4);
  if(note!==filmNote){filmNote=note;audio._blip([196,294,392,440,466,440,294,220][note%8],.21,'triangle',.13)}
  $('filmProgress').style.transform='scaleX('+film.elapsed/duration+')';
}
$('trailer33').onclick=startFilm;$('lobby-film').onclick=startFilm;$('stopFilm').onclick=endFilm;
function stamp(id){
  if(!season.award(id))return false;
  audio.pickup();
  if(uiState==='playing'){
    const node=$('call33'),title=tasks.find(t=>t[0]===id);
    node.textContent='◆ '+title[i18n.rtl?1:2]+' · '+season.count+'/6';
    node.hidden=false;clearTimeout(node.timer);node.timer=setTimeout(()=>node.hidden=true,2250);
  }
  return true;
}
game.events.on('signal:done',()=>{if(!stamp('signal'))hud.toast(tr('اكتملت الإشارات','Signal restored'))});
game.events.on('quest:done',()=>stamp('coffee'));
$('spin').ariaLabel=tr('تدوير سعيد','Rotate Saeed');
$('spin').onclick=()=>{stage.spin=2*Math.PI;audio.pickup()};
let trySkin = null;
const wardrobe = buildWardrobe({
  profile, i18n, audio,
  onLook(item) {
    const look = profile.wardrobe.look(item && item.slot !== 'skin' ? { [item.slot]: item.id } : {});
    trySkin = item?.slot === 'skin' ? item.id : null;
    stage.setLook(look, item?.slot === 'pose' ? look.pose : null);
    game.setLook(profile.wardrobe.look());
    if ((game.skin?.id ?? 'classic') !== profile.data.skin) game.setSkin(skinById(profile.data.skin));
  },
  onDone: () => goMenu(),
});
$('btn-wardrobe').onclick = () => { if (uiState !== 'menu') return; uiState = 'wardrobe'; screens.show('wardrobe'); wardrobe.open(); };
function showBook(){
  uiState='season';screens.show('season');
  $('progress33').textContent=season.count+' / 6';
  $('ribbon33').textContent=season.count===6?tr('عاد النور إلى الحصن. بانتظارك لون الياقوت لأوكتا.','The fort is lit. Ruby OCTA is yours.'):tr('اجمع الأختام بأي ترتيب. كل ختمين يفتحان لونًا لأوكتا.','Earn stamps in any order. Two stamps unlock a colour.');
  $('tasks33').replaceChildren(...tasks.map(([id,ar,en,detail,desc],i)=>{
    const button=document.createElement('button');
    button.id='task-'+id;button.className=season.completed.has(id)?'earned':'';
    const num=document.createElement('b'),title=document.createElement('strong'),small=document.createElement('small');
    num.textContent=button.className?'✓':'0'+(i+1);
    title.textContent=tr(ar,en);small.textContent=tr(detail,desc);
    button.append(num,title,small);
    button.onclick=()=>{
      if(i>=2&&i<=4){rally.index=i-2;openRace();return}
      signalRun=id==='signal';
      chooseDrop(id==='coffee'?game.map.spawns.coffeeDrop:null,id==='coffee');
      startMatch();
    };
    return button;
  }));
  $('dyes33').replaceChildren(...dyes.map(([min,color,ar,en],i)=>{
    const b=document.createElement('button');b.id='dye-'+i;
    b.textContent=tr(ar,en)+(min>season.count?' · '+min:'');b.style.setProperty('--dye',hex(color));
    b.disabled=min>season.count;b.setAttribute('aria-pressed',String(i===season.dye));
    b.onclick=()=>{if(season.wear(i)){paint();audio.pickup();showBook()}};
    return b;
  }));
  $('tip33').textContent=season.saved?tr('تُحفظ الأختام في هذا المتصفح. الألوان للزينة فقط.','Stamps saved in this browser. Colours are cosmetic.'):tr('الحفظ متعذّر. التقدّم لهذه الجلسة فقط.','Storage unavailable. Session progress only.');
}
$('btn-season').onclick=showBook;$('home33').onclick=()=>goMenu();

function goSplash() { uiState = 'splash'; screens.show('splash'); hud.show(false); setPlaying(false); }
function goMenu() {
  game.tape.reset(); replayTag(false);
  if (game.map.id !== prefs.map) { game.loadMap(prefs.map); dropPoint = null; coffee = false; }
  guard.markClean();
  uiState = 'menu';
  signalRun=false;
  $('call33').hidden=true;
  if(game.crystals)for(const obj of game.crystals)obj.visible=false;
  game.state = MatchState.IDLE;
  game.player.reset();
  game.player.pos.x = game.map.spawns.showcase.x;
  game.player.pos.z = game.map.spawns.showcase.z;
  game.octa.root.position.set(game.player.pos.x - .74, game.player.pos.y + 1.45, game.player.pos.z + .7);
  screens.show('menu');
  hud.show(false);
  setPlaying(false);
  syncLangButtons();
  game.planRoute(dropPoint);
  game.cinematic = null;
  game.timeScale = 1;          // the defeat slow-motion ends with the round
  canvas.classList.remove('desat');
  renderLobby();
  guardInput($('menu'));
}

// ------------------------------------------------------------------ story
// Five short panels over live camera shots of the island. Shown once after the
// splash, and any time from the lobby.
const STORY_PANELS = 5;
const story = {
  i: 0, timer: 0,
  open() {
    uiState = 'story';
    game.loadMap('desert');               // the story is told on the big island
    const spot = game.map.spawns.showcase;
    Object.assign(game.player.pos, {x: spot.x, y: 0, z: spot.z});
    game.octa.root.position.set(spot.x - .74, 1.45, spot.z + .7);
    screens.show('story');
    hud.show(false);
    const dots = $('story-dots');
    dots.replaceChildren(...Array.from({ length: STORY_PANELS }, () => document.createElement('i')));
    this.show(0);
    guardInput($('story'), 300);
  },
  show(i) {
    this.i = i;
    $('story-heading').textContent = i18n.t('storyHeading' + (i+1));
    $('story-back').classList.toggle('hidden', i === 0);
    game.storyShot(i);
    $('story-night').classList.toggle('hidden',i!==4);
    $('speaker33').textContent=tr(['الواحة','فوق الجزيرة','أوكتا','عم منصور','سعيد'][i],['OASIS','IN FLIGHT','OCTA','MANSOUR','SAEED'][i])+'   /   0'+(i+1);
    audio._blip([261,329,392,440,523][i],.16,'sine',.08);
    const txt = $('story-text');
    txt.classList.remove('in'); void txt.offsetWidth; txt.classList.add('in');
    txt.textContent = i18n.t(`story${i + 1}`);
    [...$('story-dots').children].forEach((d, k) => d.classList.toggle('on', k <= i));
    $('story-next').textContent = i18n.t(i === STORY_PANELS - 1 ? 'storyPlay' : 'next');
  },
  next() { if (this.i < STORY_PANELS - 1) this.show(this.i + 1); else this.finish(true); },
  finish(play = false) {
    if (uiState !== 'story') return;
    game.cinematic = null;
    if (game.atmosphere !== 'dusk') game.setAtmosphere('dusk');
    profile.data.storySeen = true;
    profile.save();
    if (play) { settings.set('map', 'desert'); chooseDrop(game.map.spawns.coffeeDrop,true); startMatch(); }
    else goMenu();
  },
};
$('story-back').addEventListener('click', () => { if(story.i>0) story.show(story.i-1); });
$('story-next').addEventListener('click', () => story.next());
$('story-night').onclick=()=>{
  if(uiState!=='story'||story.i!==4)return;
  game.cinematic=null;profile.data.storySeen=true;profile.save();
  rally.index=2;openRace();
};
$('story-skip').addEventListener('click', () => story.finish());
$('btn-story').addEventListener('click', () => story.open());

function celebrate() {
  const box = $('confetti');
  const colors = ['#5b7cff', '#ffcf7a', '#3ff0dc', '#ff7a8a', '#ffffff'];
  const frag = document.createDocumentFragment();
  for (let i = 0; i < 90; i++) {
    const d = document.createElement('i');
    d.style.left = `${Math.random() * 100}%`;
    d.style.background = colors[i % colors.length];
    d.style.animationDelay = `${Math.random() * 0.8}s`;
    d.style.animationDuration = `${2.2 + Math.random() * 1.6}s`;
    d.style.setProperty('--dx', `${(Math.random() - 0.5) * 160}px`);
    d.style.setProperty('--rot', `${(Math.random() - 0.5) * 1440}deg`);
    frag.appendChild(d);
  }
  box.replaceChildren(frag);
  setTimeout(() => box.replaceChildren(), 4600);
}

// ------------------------------------------------------------------ lobby
const lang = () => i18n.lang;
const skinName = (k) => (lang() === 'ar' ? k.nameAr : k.nameEn);
const hex = (n) => `#${n.toString(16).padStart(6, '0')}`;

function renderLobby() {
  $('seal-count').textContent='◆ '+season.count+'/6';
  const pr = profile.progress;
  $('lv-num').textContent = String(pr.level);
  $('lv-fill').style.width = `${(pr.into / pr.need) * 100}%`;
  $('lv-xp').textContent = `${pr.into} / ${pr.need} XP`;
  const d = profile.data;
  $('lv-record').textContent = d.matches
    ? `${i18n.t('record')} #${d.bestPlacement || '-'} · ${d.wins} ${i18n.t('wins')}`
    : '';
  const rk = rankOf(d.rank ?? 0);
  $('lv-rank').textContent = `◆ ${i18n.t(`rank_${rk.id}`)} · ${d.rank ?? 0}`;
  $('lv-rank').style.color = rk.color;
  $('app-version').textContent = `v${__APP_VERSION__}`;
  $('path-tier').textContent = `${profile.wardrobe.tier}/${TIERS}`;
  renderMode();
  if (recoveredFromCrash) {
    $('safe-note').textContent = i18n.t('safeMode');
    $('safe-note').classList.remove('hidden');
  }

  const list = $('skin-list');
  list.replaceChildren();
  for (const k of SKINS) {
    const b = document.createElement('button');
    const unlocked = profile.isUnlocked(k.id);
    b.className = `skin${k.id === d.skin ? ' on' : ''}${unlocked ? '' : ' locked'}`;
    b.style.setProperty('--sw', `linear-gradient(135deg, ${hex(k.primary)} 0 45%, ${hex(k.accent)} 45% 75%, ${hex(k.gold)} 75%)`);
    b.dataset.lv = `Lv ${k.level}`;
    b.title = unlocked ? skinName(k) : `${skinName(k)} — ${i18n.t('locked')} ${k.level}`;
    b.setAttribute('aria-label', b.title);
    b.addEventListener('click', () => {
      if (!profile.setSkin(k.id)) { hud.toast(`${i18n.t('locked')} ${k.level}`); return; }
      game.setSkin(k);
      renderLobby();
    });
    list.appendChild(b);
  }
  renderChallenges();
  drawDropMap();
}

// Match type and OCTA's power are remembered between sessions.
function renderMode() {
  const clash = prefs.mode === 'clash', control = prefs.mode === 'control';
  for (const b of $('map-pick').children) b.setAttribute('aria-pressed', String(b.dataset.map === prefs.map));
  $('map-pick').hidden = prefs.mode === 'range';
  $('control-card').hidden = !control;
  for (const b of $('mode-pick').children) b.setAttribute('aria-pressed', String(b.dataset.mode === prefs.mode));
  $('mode-sub').textContent = i18n.t({ clash: 'modeClashSub', duo: 'modeDuoSub', squad: 'modeSquadSub', range: 'modeRangeSub', control: 'modeControlSub' }[prefs.mode] ?? (prefs.map === 'isle' ? 'modeSoloIsle' : 'modeSolo'));
  $('clash-card').hidden = !clash;
  $('squad-card').hidden = prefs.mode !== 'squad';
  $('duo-card').hidden = prefs.mode !== 'duo';
  $('drop-card').hidden = clash || control || prefs.mode === 'range';
  $('range-card').hidden = prefs.mode !== 'range';
  for (const b of document.querySelectorAll('#power-pick [data-power]')) {
    b.setAttribute('aria-pressed', String(b.dataset.power === prefs.power));
    b.setAttribute('aria-label', i18n.t(`pw_${b.dataset.power}`));
  }
  $('power-note').replaceChildren(Object.assign(document.createElement('b'), { textContent: i18n.t(`pw_${prefs.power}`) }), ` · ${i18n.t(`pw_${prefs.power}_d`)}`);
}
$('mode-pick').addEventListener('click', (e) => {
  const m = e.target.closest('[data-mode]')?.dataset.mode;
  if (!m) return;
  settings.set('mode', m);
  if (m === 'clash' || m === 'control' || m === 'range') chooseDrop(null);
  audio.pickup(); renderMode();
});
/** The island in memory follows the picker, so the drop map is always the real one. */
function useMap(id) {
  if (!game.loadMap(id)) return;
  chooseDrop(null);
  game.planRoute(null);
  drawDropMap();
}
$('map-pick').addEventListener('click', (e) => {
  const id = e.target.closest('[data-map]')?.dataset.map;
  if (!id || id === prefs.map) return;
  settings.set('map', id); audio.pickup(); renderMode();
  setTimeout(() => { if (uiState === 'menu') useMap(prefs.map); }, 40);          // let the button light up first
});
$('power-pick').addEventListener('click', (e) => {
  const id = e.target.closest('[data-power]')?.dataset.power;
  if (!POWER_IDS.includes(id)) return;
  settings.set('power', id);
  stage.spin = 1.6;
  audio.pickup(); renderMode();
});

function renderChallenges() {
  const box = $('challenge-list');
  const rows = challengeView(profile.data.challenges, dayIndex());
  box.replaceChildren(...rows.map((c) => {
    const r = document.createElement('div');
    r.className = `ch-row${c.done ? ' done' : ''}`;
    const a = document.createElement('span'); a.textContent = i18n.t(`ch_${c.id}`);
    const b = document.createElement('b'); b.textContent = c.done ? `✓ +${c.xp} XP` : `${c.progress}/${c.goal} · +${c.xp}`;
    const bar = document.createElement('div'); bar.className = 'ch-bar';
    const fill = document.createElement('i'); fill.style.width = `${(c.progress / c.goal) * 100}%`;
    bar.append(fill); r.append(a, b, bar);
    return r;
  }));
}

// Drop zone: null = auto (a random spot inside the first zone)
let dropPoint = null, coffee = false;
function chooseDrop(point, isCoffee=false, routeThrough=true) {
  dropPoint = point;
  coffee = isCoffee;
  if(routeThrough) game.planRoute(point);
  drawDropMap();
}
$('drop-coffee').onclick = () => chooseDrop(game.map.spawns.coffeeDrop,true);
$('drop-auto').onclick = () => chooseDrop(null);
const dropCanvas = $('drop-map');
let MAP_HALF = game.map.half ?? 110;

function drawDropMap() {
  MAP_HALF = game.map.half ?? 110;
  const ctx = dropCanvas.getContext('2d');
  const W = dropCanvas.width;
  const k = W / (MAP_HALF * 2);
  const px = (x) => (x + MAP_HALF) * k;
  const pz = (z) => (z + MAP_HALF) * k;
  ctx.fillStyle = game.map.island ? '#1f6f8f' : '#b89668'; ctx.fillRect(0, 0, W, W);
  if (game.map.island) { const m = 13 * k; ctx.fillStyle = '#b89668'; ctx.fillRect(m, m, W - 2 * m, W - 2 * m); }
  const o = game.map.oasis;
  ctx.fillStyle = '#3f9fb0';
  ctx.beginPath(); ctx.arc(px(o.x), pz(o.z), o.r * k, 0, Math.PI * 2); ctx.fill();
  for (const c of game.map.colliders) {
    if (c.tag === 'bounds') continue;
    ctx.fillStyle = c.top > 2.5 ? '#5a4330' : '#8d7150';
    ctx.fillRect(px(c.x - c.hw), pz(c.z - c.hd), Math.max(1, c.hw * 2 * k), Math.max(1, c.hd * 2 * k));
  }
  ctx.fillStyle = '#9a8566';
  for (const p of game.map.props) {
    if (p.kind !== 'road') continue;
    ctx.save(); ctx.strokeStyle = '#a08a68'; ctx.lineWidth = Math.max(1, 6 * k);
    ctx.beginPath(); ctx.moveTo(px(p.x1), pz(p.z1)); ctx.lineTo(px(p.x2), pz(p.z2)); ctx.stroke(); ctx.restore();
  }
  // flight path with the plane's direction
  const r = game.route;
  if (r) {
    ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.lineWidth = 1.5; ctx.setLineDash([5, 4]);
    ctx.beginPath(); ctx.moveTo(px(r.from.x), pz(r.from.z)); ctx.lineTo(px(r.to.x), pz(r.to.z)); ctx.stroke();
    ctx.setLineDash([]);
    const hx = px(r.to.x - r.dir.x * 90), hz = pz(r.to.z - r.dir.z * 90), a = Math.atan2(r.dir.z, r.dir.x);
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.moveTo(hx + Math.cos(a) * 7, hz + Math.sin(a) * 7);
    ctx.lineTo(hx + Math.cos(a + 2.5) * 6, hz + Math.sin(a + 2.5) * 6);
    ctx.lineTo(hx + Math.cos(a - 2.5) * 6, hz + Math.sin(a - 2.5) * 6); ctx.fill();
  }
  // location names
  ctx.font = `600 ${Math.max(8, Math.round(W / 26))}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  for (const p of game.map.pois ?? []) {
    const label = lang() === 'ar' ? p.nameAr : p.nameEn;
    ctx.fillStyle = 'rgba(20,14,38,.75)';
    const tw = ctx.measureText(label).width + 6;
    ctx.fillRect(px(p.x) - tw / 2, pz(p.z) - 7, tw, 13);
    ctx.fillStyle = '#f0d488';
    ctx.fillText(label, px(p.x), pz(p.z) + 3);
  }
  if (dropPoint) {
    const x = px(dropPoint.x), y = pz(dropPoint.z);
    ctx.fillStyle = '#e8bd47'; ctx.strokeStyle = '#150f28'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(x, y, 9, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x - 4, y); ctx.lineTo(x + 4, y); ctx.moveTo(x, y - 4); ctx.lineTo(x, y + 4); ctx.stroke();
  }
  $('drop-note').textContent = i18n.t(coffee ? 'coffeeRouteHint' : dropPoint ? 'dropChosen' : 'dropHint');
  $('drop-coffee').setAttribute('aria-pressed', String(coffee));
  $('drop-auto').disabled = !dropPoint;
}
dropCanvas.addEventListener('pointerdown', (e) => {
  const r = dropCanvas.getBoundingClientRect();
  const fx = (e.clientX - r.left) / r.width, fz = (e.clientY - r.top) / r.height;
  const lim = MAP_HALF - 22;
  const x = Math.max(-lim, Math.min(lim, fx * MAP_HALF * 2 - MAP_HALF));
  const z = Math.max(-lim, Math.min(lim, fz * MAP_HALF * 2 - MAP_HALF));
  chooseDrop({x,z});
});



/** Swallow stray taps for a moment after a screen appears under the finger. */
function guardInput(el, ms = 300) {
  if (!el) return;
  el.classList.add('no-input');
  clearTimeout(el._guard);
  el._guard = setTimeout(() => el.classList.remove('no-input'), ms);
}
function goSettings() {
  settingsFrom = uiState === 'paused' ? 'paused' : 'menu';
  uiState = 'settings';
  settingsUI.render();
  const e = guard.lastError();
  $('diag').textContent = `v${__APP_VERSION__}` + (e ? ` · ${i18n.t('lastError')}: ${e.msg.split('\n')[0].slice(0, 90)}` : '');
  screens.show('settings');
}

function setPlaying(on) {
  input.enabled = on;
  touch.setEnabled(on && touchMode);
  if (!on) input.reset();
}

function startMatch() {
  guard.markRunning();
  audio.unlock();
  screens.hideAll();
  hud.show(true);
  hud.showMansour(false);
  hud.clearFeedback();
  uiState = 'playing';
  canvas.classList.remove('desat');
  $('confetti').replaceChildren();
  // story errands always run on the full island
  const mode = signalRun || (coffee && ['clash', 'control'].includes(prefs.mode)) ? 'fall' : prefs.mode;
  const power = prefs.power;
  game.startMatch(signalRun?{drop:{x:-158,z:-166},ground:true,signal:true,coffee:true,power}:{ drop: dropPoint, route: game.route, coffee, mode, power, map: prefs.map });
  if (mode === 'control') hud.titleCard(i18n.t('modeControl'), i18n.t('modeControlSub'));
  if (mode === 'range') hud.titleCard(i18n.t('rangeTitle'), i18n.t('modeRangeSub'));
  if (mode === 'clash') hud.titleCard(i18n.t('clashTitle'), i18n.t('modeClashSub'));
  coach.start();
  setPlaying(true);
  if (!touchMode) canvas.requestPointerLock?.();
}

function pauseMatch() {
  if (!game.pause()) return;
  uiState = 'paused';
  screens.show('pause');
  setPlaying(false);
  document.exitPointerLock?.();
}
function resumeMatch() {
  if (!game.resume()) return;
  uiState = 'playing';
  screens.hideAll();
  hud.show(true);
  setPlaying(true);
  if (!touchMode) canvas.requestPointerLock?.();
}

// ------------------------------------------------------------------ results
function renderResults(prefix, sum) {
  const clash = sum.mode === 'clash' || sum.mode === 'control';
  if(!clash && sum.placement>0 && sum.placement<=3)stamp('survivor');
  $('call33').hidden=true;
  const t = (k) => i18n.t(k);
  const res = profile.recordMatch({ ...sum, level: prefs.level });
  $(`${prefix}-place`).innerHTML = `#${sum.placement}<small> / ${CONFIG.bots.count + 1}</small>`;
  const stats = [
    ['kills', String(sum.kills)],
    ['damage', String(Math.round(sum.damage))],
    ['accuracy', `${Math.round(sum.accuracy * 100)}%`],
    clash ? ['deaths', String(sum.deaths)] : ['survived', fmtTime(sum.time)],
  ];
  const sb = $(`${prefix}-stats`);
  sb.replaceChildren(...stats.map(([k, v]) => {
    const d = document.createElement('div'); d.className = 'stat';
    const b = document.createElement('b'); b.textContent = v;
    const sm = document.createElement('small'); sm.textContent = t(k);
    d.append(b, sm); return d;
  }));
  const xb = $(`${prefix}-xp`);
  const rows = res.reward.items.map((i) => [i.challenge ? `${t(i.key)}: ${t(`ch_${i.challenge}`)}` : t(i.key), `+${i.xp}`, i.challenge ? 'challenge' : '']);
  rows.push([t('xpTotal'), `+${res.reward.total} XP`, 'total']);
  xb.replaceChildren(...rows.map(([a, b, cls]) => {
    const r = document.createElement('div'); r.className = `xp-row ${cls}`;
    const sa = document.createElement('span'); sa.textContent = a;
    const bb = document.createElement('b'); bb.textContent = b;
    r.append(sa, bb); return r;
  }));
  const lvl = document.createElement('div'); lvl.className = 'xp-level';
  const lab = document.createElement('span'); lab.textContent = `${t('level')} ${res.after.level}`;
  const bar = document.createElement('div'); bar.className = 'level-bar';
  const fill = document.createElement('div'); fill.className = 'xp-fill';
  bar.append(fill); lvl.append(lab, bar); xb.append(lvl);
  const rr = document.createElement('div'); rr.className = 'rank-row'; rr.style.color = res.rank.rank.color;
  rr.textContent = `◆ ${t(`rank_${res.rank.rank.id}`)} · ${res.rank.points} (${res.rank.delta >= 0 ? '+' : ''}${res.rank.delta})${res.rank.promoted ? ` · ${t('promoted')}` : ''}`;
  xb.append(rr);
  const pr = document.createElement('div'); pr.className = 'path-row';
  pr.textContent = `${t('path')}: ${t('atTier')} ${res.path.tier}${res.path.tier > res.path.from ? ` ★ ${t('tierUp')}` : ''} · +${res.path.pearls} ◉${res.path.items.length ? ` · ${res.path.items.map((id) => wardrobe.name(itemById(id))).join('، ')}` : ''}`;
  xb.append(pr);
  const seals=document.createElement('small');seals.className='result33';seals.textContent=tr('أختام الموسم','Season stamps')+' ◆ '+season.count+'/6';xb.append(seals);
  const startPct = res.leveledUp ? 0 : (res.before.into / res.before.need) * 100;
  fill.style.width = `${startPct}%`;
  requestAnimationFrame(() => requestAnimationFrame(() => {
    fill.style.width = `${(res.after.into / res.after.need) * 100}%`;
  }));
  if (res.leveledUp) {
    const n = document.createElement('div'); n.className = 'xp-news';
    n.textContent = `${t('levelUp')} ${res.after.level}`
      + (res.newSkins.length ? ` · ${t('unlocked')}: ${res.newSkins.map(skinName).join('، ')}` : '');
    xb.append(n);
  }
  if (prefix === 'lose') $('lose-by').textContent = clash ? `${t('clashPlace')} #${sum.placement}` : `${t('eliminatedBy')}: ${sum.killer}`;
}

game.events.on('player:landed', ({ location }) => {
  const poi = game.map.pois.find((p) => p.id === location);
  const name = poi ? (lang() === 'ar' ? poi.nameAr : poi.nameEn) : i18n.t('landed');
  hud.titleCard(`${i18n.t('roundNo')} ${profile.data.matches + 1}`, name);
});

let showWin = null, afterReplay = null;
const replayTag = (on) => { $('replay-tag').classList.toggle('hidden', !on); $('hud').classList.toggle('replaying', on); };
game.events.on('replay:start', () => replayTag(true));
game.events.on('replay:end', () => { replayTag(false); if (showWin && afterReplay) { clearTimeout(showWin); showWin = setTimeout(afterReplay, 1500); } });
$('replay-skip').addEventListener('click', () => game.tape.stop());
game.events.on('match:win', (sum) => {
  coach.stop();
  celebrate();
  renderResults('win', sum);
  // let the victory animation play for a beat before the screen lands
  const show = () => {
    clearTimeout(showWin); showWin = null;
    if (game.state !== MatchState.WON || uiState !== 'playing') return;
    uiState = 'won';
    screens.show('victory');
    guardInput($('victory'), 500);
    setPlaying(false);
    document.exitPointerLock?.();
  };
  clearTimeout(showWin); afterReplay = show;
  // the orbit and confetti get their moment first; with a replay, after it. Never longer than ten seconds.
  showWin = setTimeout(show, game.tape.ready ? 10000 : 3200);
});
game.events.on('match:lose', (sum) => {
  coach.stop();
  if (!['clash', 'control'].includes(sum.mode)) canvas.classList.add('desat');
  renderResults('lose', sum);
  setTimeout(() => {
    if (game.state !== MatchState.LOST) return;
    uiState = 'lost';
    screens.show('defeat');
    guardInput($('defeat'), 500);
    setPlaying(false);
    document.exitPointerLock?.();
  }, 1600);
});

// ------------------------------------------------------------------ buttons
// 'click' (not 'pointerdown'): dismissing on pointerdown lets the follow-up
// click fall through onto whichever menu button is now under the finger.
// First launch always offers the story. Returning players see the lobby.
$('splash').addEventListener('click', () => {
  audio.unlock();
  if (!profile.data.storySeen) story.open(); else goMenu();
});
$('btn-play').addEventListener('click', startMatch);
// the pickup pill is tappable; a mouse click does the same as E (touch is handled by TouchControls)
$('pickup-prompt').addEventListener('click', () => { if (!touchMode) input.state.interact = true; });
$('btn-settings').addEventListener('click', goSettings);
$('btn-settings-back').addEventListener('click', () => {
  if (settingsFrom === 'paused') { uiState = 'paused'; screens.show('pause'); guardInput($('pause')); } else goMenu();
});
$('btn-pause-settings').addEventListener('click', goSettings);
$('btn-pause').addEventListener('click', () => { pauseMatch(); guardInput($('pause')); });
$('btn-resume').addEventListener('click', resumeMatch);
$('btn-restart').addEventListener('click', startMatch);
$('btn-quit').addEventListener('click', goMenu);
$('btn-play-again').addEventListener('click', startMatch);
$('btn-win-menu').addEventListener('click', goMenu);
$('btn-retry').addEventListener('click', startMatch);
$('btn-lose-menu').addEventListener('click', goMenu);

// med-kit button is inside the HUD, wired through the same input state
$('btn-heal').addEventListener('click', () => { input.state.use = true; });
// plane jump / open canopy: one big button, works for touch and mouse
$('btn-eject').addEventListener('click', () => { input.state.jump = true; });

// language
function syncLangButtons() {
  $('lang-ar').classList.toggle('active', i18n.lang === 'ar');
  $('lang-en').classList.toggle('active', i18n.lang === 'en');
}
$('lang-ar').addEventListener('click', () => { i18n.set('ar'); syncLangButtons(); renderLobby(); });
$('lang-en').addEventListener('click', () => { i18n.set('en'); syncLangButtons(); renderLobby(); });
syncLangButtons();

// ------------------------------------------------------------------ settings
let settingsFrom = 'menu';
let fpsShown = 0;
const docStyle = document.documentElement.style;
/** One place that turns a stored preference into live behaviour. */
function applySetting(k, v) {
  switch (k) {
    case 'quality': game.setQuality(v); break;
    case 'brightness': game.setBrightness?.(v); break;
    case 'showFps': hud.setFps(fpsShown, v); break;
    case 'camera': game.setCameraMode?.(v); break;
    case 'sensitivity': input.sensitivity = v; break;
    case 'assist': game.aimAssistEnabled = touchMode && v; break;
    case 'autoPickup': game.autoPickup = v; break;
    case 'leftFire': $('hud').classList.toggle('no-left-fire', !v); break;
    case 'haptics': setHaptics(v); break;
    case 'buttonSize': docStyle.setProperty('--btn-k', String(v)); break;
    case 'buttonOpacity': docStyle.setProperty('--btn-op', String(v)); break;
    case 'hudScale': docStyle.setProperty('--hud-k', String(v)); break;
    case 'damageNumbers': hud.showDamageNumbers = v; break;
    case 'layout': applyLayout(v); break;
    case 'volume': audio.setVolume(v); break;
    case 'music': music.setVolume(v); break;
    case 'sky': game.weather = v; break;
    case 'replays': game.tape.enabled = v; break;
    case 'autoSmooth': game.autoSmooth = v; break;
    case 'level': game.level = LEVELS[v]; break;
    default: break;
  }
}
for (const k of Object.keys(prefs)) applySetting(k, prefs[k]);
settings.onChange(applySetting);

const editor = new LayoutEditor(settings, i18n, {
  onClose: () => {
    hud.show(false);
    hud.setTouch(touchMode);
    uiState = 'settings';
    screens.show('settings');
    settingsUI.render();
  },
});
const settingsUI = buildSettingsScreen($('settings'), settings, i18n, {
  onAction: (id) => {
    if (id === 'btn-layout') {
      uiState = 'layout';
      screens.hideAll();
      hud.show(true);
      editor.open();
    } else if (id === 'btn-layout-reset') {
      settings.resetLayout();
      hud.toast(i18n.t('layoutReset'));
    } else if (id === 'btn-reset-all') {
      settings.resetAll();
      settingsUI.render();
    }
  },
  onLang: (code) => { i18n.set(code); syncLangButtons(); renderLobby(); },
});

// keyboard shortcuts that live outside gameplay
window.addEventListener('keydown', (e) => {
  if (e.code === 'Escape') {
    if (uiState === 'playing') pauseMatch();
    else if (uiState === 'paused') resumeMatch();
    else if (uiState === 'story') story.finish();
    else if(uiState==='season')goMenu();
    else if(uiState==='film')endFilm();
  }
  if (e.code === 'KeyP') settings.set('showFps', !settings.get('showFps'));
});
document.addEventListener('pointerlockchange', () => {
  if (uiState === 'playing' && !touchMode && !document.pointerLockElement) pauseMatch();
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { meter.frame(null, performance.now()); guard.markClean(); if (uiState === 'playing') pauseMatch(); }
  else if (uiState === 'playing' || uiState === 'paused') guard.markRunning();
});
window.addEventListener('pagehide', () => guard.markClean());

// GPU context lost (memory pressure, backgrounding): pause, tell the player,
// carry on once three.js has restored it.
game.events.on('gl:lost', () => {
  if (uiState === 'playing') pauseMatch();
  hud.toast(i18n.t('glLost'), 'bad');
});
game.events.on('gl:restored', () => hud.toast(i18n.t('glRestored'), 'kill'));

// Remember the last script error for diagnosis, and say so once.
let errorShown = false;
const onError = (msg) => {
  guard.recordError(msg, __APP_VERSION__);
  if (!errorShown) { errorShown = true; hud.toast(i18n.t('errorToast'), 'bad'); }
};
window.addEventListener('error', (e) => onError(e.message || String(e.error)));
window.addEventListener('unhandledrejection', (e) => onError(String(e.reason)));

// ------------------------------------------------------------------ resize
function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  game.resize(w, h);
  if (uiState === "rally") rally.dirty=true;
  const portraitPhone = touchMode && h > w && Math.min(w, h) < 520;
  $('rotate-hint').classList.toggle('hidden', !portraitPhone);
}
window.addEventListener('resize', resize);
window.addEventListener('orientationchange', () => setTimeout(resize, 120));
resize();

// ------------------------------------------------------------------ first-match coaching
// Teaches by doing: each line waits until the player has actually done it.
const coach = {
  stage: null,
  start() {
    this.stage = profile.data.tutorialDone ? null : 'steer';
    this.mark = null;
    this.yaw0 = game.player.yaw;
    this.timer = 0;
  },
  stop() { this.stage = null; hud.hint(''); },
  key(k) { return i18n.t(touchMode ? k : `${k}Kb`); },
  update(dt) {
    if (!this.stage || uiState !== 'playing') return;
    const p = game.player;
    this.timer += dt;
    if (this.stage === 'steer') {
      hud.hint(p.inPlane ? this.key('planeHint') : this.key('hintSteer'));
      if (!p.dropping && !p.inPlane) { this.stage = 'move'; this.mark = { ...p.pos }; this.timer = 0; }
    } else if (this.stage === 'move') {
      hud.hint(this.key('hintMove'));
      if (Math.hypot(p.pos.x - this.mark.x, p.pos.z - this.mark.z) > 3) { this.stage = 'look'; this.yaw0 = p.yaw; }
    } else if (this.stage === 'look') {
      hud.hint(this.key('hintLook'));
      if (Math.abs(p.yaw - this.yaw0) > 0.6) { this.stage = 'fire'; this.shots0 = game.stats.shots; }
    } else if (this.stage === 'fire') {
      hud.hint(this.key('hintFire'));
      if (game.stats.shots > this.shots0) { hud.hint(''); profile.completeTutorial(); this.stage = 'slide'; this.slid = false; this.timer = 0; }
    } else if (this.stage === 'slide') {
      hud.hint(this.key('hintSlide'));
      this.timer += dt;
      if (this.slid || this.timer > 40) this.stage = 'power';
    } else if (this.stage === 'power') {
      // the last lesson waits until OCTA has actually charged
      hud.hint(game.octaRun.power.ready ? this.key('hintPower') : '');
      if (game.octaRun.power.uses > 0) this.stop();
    }
  },
};

for (const ev of ['player:slide', 'player:climb']) game.events.on(ev, () => { coach.slid = true; });

// ------------------------------------------------------------------ loop
let last = performance.now();
let fpsAcc = 0, fpsFrames = 0, fps = 0;
let lastHeat = 0, hotUntil = 0;

function frame(now) {
  requestAnimationFrame(frame);
  if (!shouldRender(now, last, prefs.fpsCap)) return;     // frame-rate cap (30 / 60 / max)
  const driving = uiState === 'rally' && rally.phase === 'drive' && rally.countdown <= 0;
  const activeMode = uiState === 'playing' ? 'match' : driving ? 'race' : null;
  meter.frame(document.hidden || game.contextLost ? null : activeMode, now);
  const elapsed = (now - last) / 1000;
  let dt = elapsed;
  last = now;
  dt = Math.min(dt, uiState === 'rally' ? 0.25 : 0.1);              // tab-switch guard
  if (dt <= 0) return;

  // One bad frame must not end the session: record it and keep running.
  try {
    // the score follows the fight: percussion while shots are flying, strings otherwise
    const heat = game.stats.shots + game.stats.damage - game.player.health.value;
    if (heat !== lastHeat) { lastHeat = heat; hotUntil = now + 9000; }
    music.set(['menu', 'splash', 'season', 'wardrobe', 'story', 'settings'].includes(uiState) ? 'lobby'
      : uiState === 'playing' ? (now < hotUntil || game.octaRun.clash ? 'fight' : 'calm')
        : driving ? 'fight' : null);
    if (!document.hidden) music.update();
    if(uiState==='film'){advanceFilm(dt);return}
    if (uiState === 'rally') { rally.frame(dt); return; }
    if(['splash','menu','season','wardrobe'].includes(uiState)){
      stage.side = uiState === 'wardrobe';
      if(!game.contextLost)stage.draw(game.renderer,dt,skinById((uiState==='wardrobe'&&trySkin)||profile.data.skin),dyes[season.dye][1],uiState==='splash',i18n.rtl);
      return;
    }
    const cmd = input.consume();
    game.update(dt * game.timeScale, cmd);
    coach.update(dt);

    // look speed: base sensitivity, then the ADS and scope multipliers from Settings
    const pl = game.player;
    input.lookScale = game.lookScale() * (pl.scopeFov ? prefs.scopeSensitivity : pl.aiming ? prefs.adsSensitivity : 1);
    // a 30 fps cap is a choice, not a slow phone: judge resolution against the cap
    const cap = prefs.fpsCap;
    if (uiState === 'playing') game.adaptResolution(cap && cap < 60 ? (fps || 60) * (60 / cap) : (fps || 60), dt);
    if (uiState === 'playing' || uiState === 'won' || uiState === 'lost') hud.update(game);
    game.render();
  } catch (err) {
    onError(err?.stack || String(err));
  }

  fpsAcc += elapsed; fpsFrames++;
  if (fpsAcc >= 0.5) {
    fps = Math.round(fpsFrames / fpsAcc);
    fpsAcc = 0; fpsFrames = 0;
    fpsShown = fps;
    hud.setFps(fps, prefs.showFps);
  }
}
const rally = new Rally(game, i18n, audio, safeStorage(), () => goMenu());
rally.onFinish=stamp;
$('btn-rally').onclick=()=>{if(uiState==='menu')openRace()};
function openRace(){
  screens.hideAll();
  setPlaying(false);
  uiState = 'rally';
  rally.open();
};
requestAnimationFrame(frame);

goSplash();

// Expose for the smoke test / debugging — not used by gameplay.
globalThis.OCTAFALL = { music, game, input, hud, i18n, profile, settings, editor, startMatch, goMenu, pauseMatch, resumeMatch, setDrop: (p, { routeThrough = true } = {}) => {
    chooseDrop(p,false,routeThrough);
  } };
