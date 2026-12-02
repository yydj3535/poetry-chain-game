/* 诗词接龙 · 纯前端小游戏
 * 玩法：系统从上一句诗里挑一个接头字（优先用尾字），玩家接一句含有这个字的诗，答对 +10 分。
 * 词库：poems.js 中的真实古诗名句，含作者与出处。
 * 无需联网，最高分保存在本机 localStorage。
 */

const byText = new Map();
for (const it of POEMS) byText.set(it.t, it);

const BEST_KEY = "poetryChainBest";
const TIME_LIMIT = 60;
const SCORE_PER_RIGHT = 10;
const DEAD_END_BONUS = 50;

const $ = (id) => document.getElementById(id);

const state = {
  mode: null,          // "timed" | "free"
  started: false,
  current: null,       // 当前诗句对象
  needChar: "",        // 当前接头字（取自上一句，优先为尾字）
  used: new Set(),     // 本局已用诗句
  chain: [],           // 接龙记录（含开局诗句）
  score: 0,
  streak: 0,
  bestStreak: 0,
  timeLeft: TIME_LIMIT,
  timerId: null,
};

function getBest() {
  try { return parseInt(localStorage.getItem(BEST_KEY) || "0", 10) || 0; }
  catch (e) { return 0; }
}
function saveBest(v) {
  try { localStorage.setItem(BEST_KEY, String(v)); } catch (e) { /* 忽略 */ }
}

function randomItem(arr) { return arr[Math.floor(Math.random() * arr.length)]; }

/* 未用过的、含有某字的诗句 */
function candidatesFor(ch) {
  return POEMS.filter((it) => !state.used.has(it.t) && it.t.includes(ch));
}

/* 从一句诗里挑接头字：优先用尾字（须至少 2 个可接），否则挑句中可接最多的字；
 * 若句中每个字都无可接诗句，返回 null（死胡同）。 */
function pickNextChar(line) {
  const chars = [...new Set(line.t.split(""))];
  const last = line.t[line.t.length - 1];
  const lastCount = candidatesFor(last).length;
  if (lastCount >= 2) return last;
  let best = null, bestCount = 0;
  for (let i = chars.length - 1; i >= 0; i--) {
    const c = candidatesFor(chars[i]).length;
    if (c > bestCount) { bestCount = c; best = chars[i]; }
  }
  return bestCount > 0 ? best : null;
}

/* 选开局诗句：须能挑出接头字 */
function pickStarter() {
  const good = POEMS.filter((it) => pickNextChar(it) !== null);
  return randomItem(good.length ? good : POEMS);
}

function renderCurrent() {
  $("currentWord").textContent = state.current.t;
  $("currentPinyin").textContent = state.current.a + " · 《" + state.current.n + "》";
  $("currentMeaning").textContent = "共 " + POEMS.length + " 句名句 · 接龙须用库中诗句";
  $("needChar").textContent = state.needChar;
}

function renderStats() {
  $("score").textContent = state.score;
  $("streak").textContent = state.streak;
  $("best").textContent = Math.max(getBest(), state.score);
  const t = $("timer");
  t.textContent = state.mode === "timed" ? state.timeLeft + "s" : "∞";
  t.classList.toggle("low", state.mode === "timed" && state.timeLeft <= 10);
}

function renderChain() {
  $("chainCount").textContent = state.chain.length - 1;
  $("chainList").innerHTML = state.chain
    .map((w) => `<span class="chain-chip">${w}</span>`)
    .join("");
}

function feedback(msg, kind) {
  const el = $("feedback");
  el.textContent = msg;
  el.className = "feedback " + (kind || "");
}

function startGame(mode) {
  stopTimer();
  state.mode = mode;
  state.started = true;
  state.score = 0;
  state.streak = 0;
  state.bestStreak = 0;
  state.timeLeft = TIME_LIMIT;
  state.used = new Set();
  state.chain = [];
  state.current = pickStarter();
  state.used.add(state.current.t);
  state.chain.push(state.current.t);
  state.needChar = pickNextChar(state.current) || state.current.t[state.current.t.length - 1];

  $("modePanel").hidden = true;
  $("statsPanel").hidden = false;
  $("gamePanel").hidden = false;
  $("gameOver").hidden = true;
  $("timerStat").style.display = mode === "timed" ? "" : "none";
  $("answer").value = "";
  feedback("", "");
  renderCurrent();
  renderStats();
  renderChain();
  $("answer").focus();

  if (mode === "timed") {
    state.timerId = setInterval(() => {
      state.timeLeft -= 1;
      renderStats();
      if (state.timeLeft <= 0) endGame("time");
    }, 1000);
  }
}

function stopTimer() {
  if (state.timerId) { clearInterval(state.timerId); state.timerId = null; }
}

function cleanInput(s) {
  return s.replace(/[\s，。、；：！？,.!?;:'"“”‘’（）()]/g, "");
}

function submit() {
  if (!state.started) return;
  const raw = cleanInput($("answer").value);
  const need = state.needChar;

  if (raw.length < 3) { feedback("请输入一句完整诗句", "err"); return; }
  if (!raw.includes(need)) { feedback(`所接的诗句须含有「${need}」字`, "err"); return; }
  if (state.used.has(raw)) { feedback("这句本局已经用过啦，换一句", "err"); return; }
  const hit = byText.get(raw);
  if (!hit) { feedback("诗句库里没有这句，换一句试试（可点提示）", "err"); return; }

  // 答对
  state.used.add(hit.t);
  state.chain.push(hit.t);
  state.current = hit;
  state.score += SCORE_PER_RIGHT;
  state.streak += 1;
  state.bestStreak = Math.max(state.bestStreak, state.streak);
  $("answer").value = "";
  renderStats();
  renderChain();
  feedback(`✔ ${hit.t}（${hit.a}《${hit.n}》），+${SCORE_PER_RIGHT} 分`, "ok");
  $("answer").focus();

  // 挑下一个接头字；挑不出 → 死胡同，本轮获胜
  const next = pickNextChar(state.current);
  if (next === null) {
    state.score += DEAD_END_BONUS;
    renderStats();
    setTimeout(() => endGame("deadend"), 600);
    return;
  }
  state.needChar = next;
  renderCurrent();
}

function showHint() {
  if (!state.started) return;
  const list = candidatesFor(state.needChar);
  if (list.length === 0) { feedback("这个字后面没有诗句可接了", "hint"); return; }
  const it = randomItem(list);
  feedback(`💡 提示：可以接「${it.t}」（${it.a}《${it.n}》）`, "hint");
  $("answer").focus();
}

function endGame(reason) {
  if (!state.started) return;
  state.started = false;
  stopTimer();
  const prevBest = getBest();
  const isNewBest = state.score > prevBest;
  if (isNewBest) saveBest(state.score);

  const answered = state.chain.length - 1;
  $("overTitle").textContent = reason === "deadend" ? "🎉 接龙成功！" : (reason === "time" ? "⏱ 时间到！" : "本局结束");
  $("finalScore").textContent = state.score;
  $("finalDetail").textContent = `共接龙 ${answered} 句诗 · 最高连胜 ${state.bestStreak}`;
  $("finalBest").textContent = isNewBest
    ? `🏆 新纪录！超过了之前的最高分 ${prevBest} 分`
    : `历史最高分：${Math.max(prevBest, state.score)} 分`;
  if (reason === "deadend") {
    $("finalDetail").textContent += ` · 无路可接，奖励 +${DEAD_END_BONUS} 分`;
  }
  $("gameOver").hidden = false;
}

function backHome() {
  stopTimer();
  state.started = false;
  $("gameOver").hidden = true;
  $("gamePanel").hidden = true;
  $("statsPanel").hidden = true;
  $("modePanel").hidden = false;
}

/* ---- 事件绑定 ---- */
document.querySelectorAll(".mode-btn").forEach((btn) => {
  btn.addEventListener("click", () => startGame(btn.dataset.mode));
});
$("submitBtn").addEventListener("click", submit);
$("answer").addEventListener("keydown", (e) => { if (e.key === "Enter") submit(); });
$("hintBtn").addEventListener("click", showHint);
$("changeBtn").addEventListener("click", () => {
  if (state.started) startGame(state.mode);
});
$("endBtn").addEventListener("click", () => endGame("manual"));
$("restartBtn").addEventListener("click", () => startGame(state.mode || "timed"));
$("backBtn").addEventListener("click", backHome);

/* 首页最高分展示 */
$("best").textContent = getBest();
