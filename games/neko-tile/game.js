"use strict";
const $ = id => document.getElementById(id);
const board = $("board");
const paint = ["#ffda32","#26b2ef","#ee5753","#26a592","#626bc0","#ff9612","#a64bb5","#9bcc62","#fa92bb"];
const names = ["黄","水色","赤","青緑","藍","オレンジ","紫","黄緑","ピンク"];
const modes = [
  ["かんたん",5,5,"1マスだけの色から始めよう。"],
  ["ふつう",7,7,"行・列・色を見比べて、置けない場所を絞ろう。"],
  ["むずかしい",9,8,"2匹の色が1つ。行や色を何度も見直そう。"],
  ["背理法",9,7,"2匹の色が2つ。仮置きして矛盾を探そう。"],
  ["激ムズ",9,9,"混合Hall必須。行・列・色に加え、2×2にも最大1匹しか入れないことを使おう。"]
];
const labelFor = level => modes[level]?.[0] ?? "カスタム";
const maxLives = 3;
let hints = 0, lives = maxLives;
const instructions = "タップで ×　ダブルタップで猫\n空きマスからなぞって ×、× からなぞって消す";
let p, state, historyStack, trial, won, drag, tap, busy;
let selection;

document.querySelectorAll("i").forEach((icon,k) => {
  for (let i=0; i<9; i++) {
    const b = document.createElement("b");
    if (i===4 || (k===0 && [0,1,3].includes(i))) b.className="on";
    else if (k===2 || (k===1 && [1,3,5,7].includes(i))) b.className="off";
    icon.append(b);
  }
});

// Pretested seeds indexed by size and number of two-cat regions.
const reserves = [
  [[1,3,5,9,10],[1,12,20,23,24],[12,23,24,25,35]],
  [[2,8,16,20,22],[2,16,20,24,49],[24,54,108,155,175]],
  [[74, 151, 188, 221, 279, 419, 427, 503, 511, 535],[11,31,39,45,59],[31,90,92,100,121]],
  [[34,39,89,92,93],[34,39,89,106,137],[89,152,272,287,291]],
  [[4,12,93,136,137],[2550, 3302, 5354, 11739, 13335, 14465, 15672, 18710, 26994, 34826, 40003, 44753, 46227, 47261, 53313, 53608, 62022, 63279, 64077, 64392, 64585, 68105, 72515, 76405, 77226, 83708, 90027, 90483, 90947, 91311, 94586, 95747, 96553, 98579, 98929, 99106, 100126, 100852, 102404, 105394, 105407, 105545, 107136, 110858, 111148, 113070, 113576, 113646, 115819, 125510, 126059, 131757, 132842, 135337, 143230, 146318],
   [3302, 11739, 54410, 61213, 90483, 96553, 105394, 179479, 181768, 182533, 211686, 219479, 224242, 250109, 250451, 253032, 259167, 264118, 265295, 286085, 297746, 306342, 318895, 339391, 347413, 372561, 404721, 406582, 407610, 426564]],
];
// Shuffle the scarce advanced boards without replacement, then verify each
// selected layout again before showing it. Keep separate decks across levels.
const decks = new Map();
function draw(c, seeds) {
  if (!decks.get(c)?.length) decks.set(c,seeds.slice());
  const deck = decks.get(c);
  return deck.splice(Math.floor(Math.random()*deck.length),1)[0];
}

// Sample a monotonic clock so delayed callbacks cannot lose seconds.
let timerId = null, startedAt = 0;
function startTimer() {
  if (timerId!==null) return;
  startedAt = performance.now();
  function tick() {
    const ms = performance.now()-startedAt;
    $("timer").textContent = Math.floor(ms/1000)+"秒";
    timerId = setTimeout(tick,Math.ceil(1000-ms%1000));
  }
  timerId = setTimeout(tick,1000);
}

function stopTimer() {
  if (timerId===null) return;
  clearTimeout(timerId);
  timerId = null;
  const elapsed = performance.now()-startedAt;
  $("timer").textContent = (elapsed/1000).toFixed(1)+"秒";
}

function generate(level,n,c) {
  stopTimer();
  const g = puzzle.geometry(n);
  busy = true;
  tap = drag = null;
  $("message").textContent = "推理だけで解けるか確認中…";
  document.querySelectorAll("main button").forEach(b => b.disabled=true);
  let tries = 0;
  // The 7-colour course requires contradiction. Custom uses direct steps.
  const backup = level===4 ? hallBoards :
    level<0 && n===9 && c===7 ? [332,399,519,1252,1354] : reserves[n-5][n-c];
  const offset = Math.floor(Math.random()*backup.length);
  function batch() {
    const end = performance.now()+12;
    do {
      let candidate;
      if (level===4) {
        const layout = draw("hall",backup);
        candidate = puzzle.prepare(g,Array.from(layout,Number),Array(n).fill(1));
      } else {
        let seed = level>=2 ? draw(c,backup) : backup[(offset+tries)%backup.length];
        candidate = level<2 && tries<500 ? puzzle.build(g,c) :
          puzzle.build(g,c,()=> (seed=seed*16807%2147483647)/2147483647);
      }
      tries++;
      if (!candidate || !puzzle.prove(candidate,level===4 ? "hall" : level===3)) continue;
      if (level===4 && !candidate.mixed) continue;
      if (level===0 && candidate.hard) continue;
      if (level===1 && (candidate.hard<3 ||
          candidate.groups.filter(group => group.members.length===1).length>1)) continue;
      if (level===2 && (candidate.phases<2 || candidate.hard<7)) continue;
      if (level===3 && candidate.chains<3) continue;
      if (p && n===p.n && candidate.colors.every((v,i)=>p.colors[i]===v)) continue;
      p = candidate;
      p.level = level;
      busy = false;
      document.querySelectorAll("main button").forEach(b => b.disabled=false);
      $("size").textContent = labelFor(level)+"\n"+n+"×"+n+"・"+c+"色";
      reset();
      return;
    } while (performance.now()<end);
    setTimeout(batch,0);
  }
  batch();
}

function reset() {
  stopTimer();
  $("finishTime").textContent = "";
  $("timer").textContent = "0秒";
  lives = maxLives;
  hints = 0;
  // Recreate tiles on retries too, so pressed, disabled and painted states
  // from the previous attempt cannot carry over to the same layout.
  board.style.setProperty("--n",p.n);
  board.replaceChildren(...p.colors.map(k => {
    const b = document.createElement("button");
    b.className="cell";
    b.style.setProperty("--color",paint[k]);
    return b;
  }));
  state = p.cells.map(()=>0);
  historyStack = [];
  trial = tap = drag = null;
  render();
}

// On touch screens the click following board pointerup may land on a
// newly opened dialog. Only accept pointer clicks begun inside that dialog.
function showResult(dialog) {
  let armed = false;
  dialog.onpointerdown = () => { armed = true; };
  function guard(e) {
    if (e.detail && !armed) {
      e.preventDefault();
      e.stopPropagation();
    }
  }
  dialog.addEventListener("click",guard,true);
  dialog.addEventListener("close",()=>dialog.removeEventListener("click",guard,true),{once:true});
  dialog.showModal();
}

function render(message, focus) {
  $("hearts").textContent = "♥".repeat(lives)+"♡".repeat(maxLives-lives);
  $("hearts").setAttribute("aria-label","残り"+lives+"つ");
  $("health").classList.remove("hit");
  board.classList.remove("shake");
  board.querySelectorAll(".frame").forEach(el=>el.remove());
  const remaining = p.need.slice();
  let total = p.n;
  for (const i of p.cells) {
    const b = board.children[i];
    const value = state[i];
    if (value===2) {
      remaining[p.colors[i]]--;
      total--;
      if (!b.firstChild) b.innerHTML='<svg aria-hidden="true"><use href="#cat"/></svg>';
    } else b.replaceChildren();
    b.classList.remove("miss");
    b.classList.toggle("cross",value===1);
    b.classList.toggle("dot",!!trial && trial.base[i]!==value);
    b.classList.toggle("focus",i===focus);
    b.setAttribute("aria-label",locationName(i)+" "+names[p.colors[i]]+" "+["空き","×","猫"][value]);
  }
  const wasWon = won;
  won = !trial && p.cells.every(i => (state[i]===2)===(p.answer[i]===2));
  if (won && !wasWon) {
    stopTimer();
    $("finishTime").textContent = $("timer").textContent;
    const label = labelFor(p.level);
    $("found").textContent = p.n+"匹の猫をみんな見つけたよ！";
    $("result").textContent = label+"　"+p.n+"×"+p.n+"　"+(hints ? "ヒント "+hints+"回" : "ノーヒント！");
    showResult($("clear"));
  }
  $("left").textContent = won ? "全員発見！" : "あと "+total+" 匹";
  $("counts").replaceChildren(...remaining.map((v,k)=>{
    const s = document.createElement("span");
    const tile = document.createElement("b");
    tile.style.setProperty("--color",paint[k]);
    s.append(tile,v===0?"✓":String(v));
    s.setAttribute("aria-label",names[k]+" 残り"+v+"匹");
    return s;
  }));
  $("undo").disabled = won || !lives || historyStack.length===(trial?.depth??0);
  $("choices").hidden = !trial;
  $("trial").setAttribute("aria-pressed",!!trial);
  $("trial").disabled = !lives || won || !!trial;
  $("hint").disabled = !lives || won;
  const invalid = p.cells.some(i => state[i]===2 &&
    (remaining[p.colors[i]]<0 || p.cells.some(j => j!==i && state[j]===2 && p.conflict[i][j])));
  $("message").textContent = won ? "おみごと！ "+p.n+"匹みんな見つけたよ！" :
    message || (invalid ? "猫の位置がルールに合いません。行・列・色・隣接を確認しよう。" :
    trial ? "仮置き中　「採用する」で猫の位置を判定します" : instructions);
}

function locationName(i) {
  return (p.row(i)+1)+"行"+(p.col(i)+1)+"列";
}
function explainCover(slots,i,mixed) {
  function name(slot) {
    if (slot.label==="枠") return locationName(slot.k)+"からの2×2";
    return slot.label==="色" ? names[slot.k] : (slot.k+1)+slot.label+"目";
  }
  for (const slot of slots) {
    if (slot.label!=="枠") continue;
    const frame = document.createElement("span");
    frame.className="frame";
    frame.style.gridArea=(p.row(slot.k)+1)+" / "+(p.col(slot.k)+1)+" / span 2 / span 2";
    board.append(frame);
  }
  const overlap = slots.filter(s=>s.free.includes(i)).map(name);
  $("message").textContent = (mixed?"混合Hall":"Hall")+"　"+locationName(i)+"に×。\n"+
    slots.map(name).join("・")+"の"+slots.length+"枠で、残り"+slots.length+"匹の全候補を覆えます。"+
    "各枠に1匹ずつ必要なので、"+overlap.join("と")+"の重なりには置けません。";
}

function hint() {
  startTimer();
  hints++;
  const wrong = p.cells.find(i => state[i] && state[i]!==p.answer[i]);
  if (wrong!==undefined) {
    render(locationName(wrong)+"の"+(state[wrong]===1?"×":"猫")+"を外そう。\nこのままでは全員を置けません。",wrong);
    return;
  }
  const {i,value,source,group,advanced,chain,clash,slots,mixed} = puzzle.step(p,state);
  if (slots) {
    render("",i);
    explainCover(slots,i,mixed);
    return;
  }
  let reason;
  if (chain) {
    const where = group ? (group.label==="色" ? names[group.k]+"のエリア" :
      (group.k+1)+group.label+"目") : locationName(clash)+"の周り";
    reason = "ここに猫を仮置きして候補を絞ると、"+where+"で矛盾します。";
  } else if (source!==undefined) {
    const why = p.row(i)===p.row(source) ? "同じ行です" :
      p.col(i)===p.col(source) ? "同じ列です" :
      Math.abs(p.row(i)-p.row(source))===1 && Math.abs(p.col(i)-p.col(source))===1 ?
        "斜めに隣り合います" : "同じ色で、置けるのは1匹です";
    reason = locationName(source)+"の猫と"+why+"。";
  }
  else {
    const label = group.label==="色" ? names[group.k]+"のエリア" : (group.k+1)+group.label+"目";
    reason = advanced ? "ここに猫を置くと、"+label+"に必要な場所が足りません。" :
      label+(value===2?"で残りの候補がすべて必要です。":"はもう必要な数がそろっています。");
  }
  render(locationName(i)+"に"+(value===2?"猫を置こう":"×を付けよう")+"。\n"+reason,i);
}

function save() {
  startTimer();
  historyStack.push(state.slice());
  if (historyStack.length>(trial?.depth??0)+300) historyStack.splice(trial?.depth??0,1);
}
function miss(i, fromTrial = false) {
  lives--;
  tap = null;
  const reason = locationName(i)+"に猫はいません。";
  render(reason+" ライフ −1"+(fromTrial ? "\n仮置き前に戻しました。" : ""));
  // Restart the animation even for a repeated miss on the same square.
  void board.offsetWidth;
  board.children[i].classList.add("miss");
  board.classList.add("shake");
  $("health").classList.add("hit");
  if (!lives) {
    stopTimer();
    $("lastMiss").textContent = reason+" ライフ3つで再挑戦できます。";
    showResult($("lost"));
  }
}

function locked(i) {
  return state[i]===2 && (!trial || trial.base[i]===2);
}

// Keep discoveries and their automatic marks in every undo snapshot.
// Manual marks made before finding a cat can still be undone.
function confirmCats(cats) {
  if (!cats.length) return;
  const marks = new Set();
  if ($("auto").checked) {
    for (const i of cats) {
      const color = p.colors[i];
      const found = p.cells.filter(j => p.colors[j]===color && state[j]===2).length;
      for (const j of p.cells) {
        const dx = Math.abs(p.col(i)-p.col(j));
        const dy = Math.abs(p.row(i)-p.row(j));
        const sameColor = found===p.need[color] && p.colors[j]===color;
        if (!dx || !dy || (dx===1 && dy===1) || sameColor) marks.add(j);
      }
    }
  }
  for (const snapshot of [...historyStack,state]) {
    for (const i of cats) snapshot[i]=2;
    for (const j of marks) if (!snapshot[j]) snapshot[j]=1;
  }
  historyStack = historyStack.filter((snapshot,k)=>{
    const next = historyStack[k+1] ?? state;
    return snapshot.some((v,i)=>v!==next[i]);
  });
}

// A double tap shares the snapshot taken on its first tap.
function placeCat(i) {
  tap = null;
  if (!trial && p.answer[i]!==2) {
    state = historyStack.pop();
    miss(i);
    return;
  }
  state[i]=2;
  if (!trial) confirmCats([i]);
  render();
}

function single(i) {
  if (won || busy || !lives || locked(i)) {
    tap=null;
    return;
  }
  const now = performance.now();
  if (tap && tap.i===i && now-tap.time<360) {
    return placeCat(i);
  } else {
    save();
    state[i] = state[i]===0 ? 1 : 0;
    tap = {i,time:now};
  }
  render();
}

// Keep the original stroke mode even when the finger reverses course.
function hit(x,y) {
  const r = board.getBoundingClientRect();
  const c = Math.floor((x-r.left)/r.width*p.n);
  const row = Math.floor((y-r.top)/r.height*p.n);
  return c<0 || row<0 || c>=p.n || row>=p.n ? -1 : row*p.n+c;
}
board.onpointerdown = e => {
  if (busy || won || !lives || drag || e.button!==0 || !e.isPrimary) return;
  e.preventDefault();
  const i = hit(e.clientX,e.clientY);
  if (i<0) return;
  board.setPointerCapture(e.pointerId);
  drag = {id:e.pointerId,i,x:e.clientX,y:e.clientY,value:state[i]===1?0:1};
};
function stroke(e) {
  if (drag?.id!==e.pointerId) return;
  const d = drag;
  const x = e.clientX, y = e.clientY;
  const steps = Math.max(1,Math.ceil(Math.hypot(x-d.x,y-d.y)/6));
  let changed = false;
  for (let k=0; k<=steps; k++) {
    const i = hit(d.x+(x-d.x)*k/steps,d.y+(y-d.y)*k/steps);
    if (i<0) continue;
    if (!d.moving && i!==d.i) {
      d.moving = true;
      tap = null;
      save();
      if (state[d.i]!==2) state[d.i]=d.value;
      changed=true;
    }
    if (d.moving && state[i]!==2 && state[i]!==d.value) {
      state[i]=d.value;
      changed=true;
    }
  }
  d.x=x;
  d.y=y;
  if (changed) render();
}
board.onpointermove = stroke;
board.onpointerup = e => {
  if (drag?.id!==e.pointerId) return;
  stroke(e);
  if (!drag.moving && hit(e.clientX,e.clientY)===drag.i) single(drag.i);
  drag=null;
};
board.onlostpointercapture = board.onpointercancel = e => {
  if (drag?.id===e.pointerId) drag=null;
};
board.oncontextmenu = e => e.preventDefault();
board.onkeydown = e => {
  if (e.key!=="Backspace" && e.key!=="Delete") return;
  e.preventDefault();
  const i = Array.prototype.indexOf.call(board.children,e.target);
  if (busy || won || !lives || !state[i] || locked(i)) return;
  tap=null;
  save();
  state[i]=0;
  render();
};
board.onclick = e => {
  const i = Array.prototype.indexOf.call(board.children,e.target);
  if (e.detail===0 && i>=0 && !locked(i) && !e.pointerType && !busy && !won && lives) {
    tap=null;
    save();
    if (state[i]===1) return placeCat(i);
    state[i]=state[i]===2 ? 0 : 1;
    render();
  }
};
document.addEventListener("keydown",()=>{ tap=null; drag=null; },true);
document.addEventListener("pointerdown",e=>{
  if (!board.contains(e.target)) tap=null;
  if (drag && e.pointerId!==drag.id) drag=null;
},true);
$("undo").onclick = () => {
  tap=null;
  state = historyStack.pop();
  render();
};
$("hint").onclick = hint;
$("trial").onclick = () => {
  trial={base:state.slice(),depth:historyStack.length};
  render();
};
$("cancel").onclick = () => {
  state=trial.base;
  historyStack.length=trial.depth;
  trial=null;
  render();
};
$("keep").onclick = () => {
  const proposed = state;
  const {base,depth} = trial;
  const wrong = p.cells.find(i=>proposed[i]===2 && p.answer[i]!==2);
  // Never expose unchecked trial snapshots through Undo after adoption.
  state=base;
  historyStack.length=depth;
  trial=null;
  if (wrong!==undefined) return miss(wrong,true);
  if (p.cells.some(i=>proposed[i]!==base[i])) {
    save();
    state=proposed;
    confirmCats(p.cells.filter(i=>state[i]===2 && base[i]!==2));
  }
  render();
};
$("help").onclick = () => $("info").showModal();
function confirmChange(title,action) {
  if (!lives || won || !state.some(Boolean)) return action();
  $("question").textContent=title;
  $("yes").onclick=()=>{
    $("confirm").close();
    action();
  };
  $("confirm").showModal();
}
$("retry").onclick = () => {
  $("lost").close();
  reset();
};
$("another").onclick = () => {
  $("lost").close();
  generate(p.level,p.n,p.need.length);
};
$("again").onclick = () => {
  $("clear").close();
  generate(p.level,p.n,p.need.length);
};
$("next").onclick = () => confirmChange("同じ設定で新しい問題へ？",()=>generate(p.level,p.n,p.need.length));
$("reset").onclick = () => confirmChange("最初からやり直す？",reset);

function options(id,values,selected,unit,choose) {
  $(id).replaceChildren(...values.map(v=>{
    const b=document.createElement("button");
    b.textContent=v+unit;
    b.setAttribute("aria-pressed",v===selected);
    b.onclick=()=>choose(v);
    return b;
  }));
}
function settings(level,n,c) {
  selection = [level,n,c];
  [...$("levels").children].forEach((b,i)=>{
    b.setAttribute("aria-pressed",i===(level<0 ? modes.length : level));
  });
  $("strategy").textContent = modes[level]?.[3] ?? "難易度は指定せず、盤面と色数を選びます。";
  $("custom").hidden = level>=0;
  if (level<0) {
    options("sizes",[5,6,7,8,9],n,"",v=>settings(-1,v,Math.max(v-2,Math.min(v,c))));
    options("palette",[n-2,n-1,n],c,"色",v=>settings(-1,n,v));
    $("details").textContent=n+"×"+n+"・"+n+"匹。"+(c===n?"各色に1匹ずつ。":(n-c)+"色に2匹、残りは1匹ずつ。");
  }
}
for (const [i,[name,n,c]] of modes.entries()) {
  const button=document.createElement("button");
  button.textContent=name;
  const detail=document.createElement("small");
  detail.textContent=n+"×"+n+"・"+c+"色";
  button.append(detail);
  button.onclick=()=>settings(i,n,c);
  $("levels").append(button);
}
const customButton=document.createElement("button");
customButton.textContent="カスタム";
customButton.onclick=()=>settings(-1,selection[1],selection[2]);
$("levels").append(customButton);
$("settings").onclick=()=>{
  settings(p.level,p.n,p.need.length);
  $("setup").showModal();
};
$("start").onclick=()=>{
  $("setup").close();
  confirmChange("新しい問題を始める？",()=>generate(...selection));
};
if (location.hash==="#hall") generate(4,9,9);
else generate(1,7,7);
