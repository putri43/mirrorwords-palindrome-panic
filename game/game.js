/* MIRRORWORDS — Palindrome Panic. Original word game, written fresh in-session.
   Twist: every letter you place appears MIRRORED live. Build a word that reads
   the same backwards before the mirror cracks. No network, no assets. */
'use strict';

/* ---------- word bank: real palindromes by length ---------- */
const WORDS = {
  3: ['MOM', 'DAD', 'POP', 'WOW', 'EYE', 'GIG', 'NUN', 'BIB', 'DID', 'PEP', 'SIS', 'BOB', 'ANA', 'EVE', 'ADA', 'TOT', 'GAG', 'MAD'],
  4: ['NOON', 'DEED', 'PEEP', 'POOP', 'BOOB', 'TOOT', 'SEES', 'ANNA', 'ABBA', 'OTTO', 'ELLE', 'ARRA'],
  5: ['LEVEL', 'RADAR', 'KAYAK', 'MADAM', 'REFER', 'CIVIC', 'ROTOR', 'TENET', 'SOLOS', 'MINIM', 'SAGAS', 'STATS', 'STETS'],
  7: ['RACECAR', 'ROTATOR', 'REPAPER', 'DEIFIED', 'REVIVER', 'TACOCAT'],
  9: ['MALAYALAM', 'REDIVIDER'],
};
const LEVELS = [3, 3, 4, 4, 5, 5, 7, 7, 9, 9];           /* target length per level */
const TIMES = [30, 28, 26, 24, 22, 20, 18, 16, 15, 15]; /* seconds per round */
const TIPS = [
  'A palindrome reads the same backwards. Place letters, watch the mirror — if both sides match, it holds!',
  'The GOLD tile is the centre letter. Use it in the word and the round scores double.',
  'Stuck? HINT reveals the next letter for 50 points. A streak multiplies every round.',
  'Decoy tiles are letters the word does NOT need. Ignore them — or they will mislead you.',
  'Longer mirrors, less time. Level 9 and 10 are nine letters — MALAYALAM and REDIVIDER wait.',
  'Type letters on your keyboard to place them fast. Backspace undoes, H hints.',
];

/* ---------- tiny utils ---------- */
const $ = (id) => document.getElementById(id);
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const params = new URLSearchParams(location.search);
const seed = parseInt(params.get('seed') || '0', 10) || 0;
const rng = seed ? mulberry32(seed) : Math.random;
function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}
function pick(arr) { return arr[Math.floor(rng() * arr.length)]; }
function reverseStr(s) { return s.split('').reverse().join(''); }

/* ---------- audio: tiny WebAudio blips, no files ---------- */
let audioCtx = null;
function beep(freq, dur, type, vol) {
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    const o = audioCtx.createOscillator(), g = audioCtx.createGain();
    o.type = type || 'sine'; o.frequency.value = freq;
    g.gain.setValueAtTime(vol || 0.06, audioCtx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + dur);
    o.connect(g); g.connect(audioCtx.destination);
    o.start(); o.stop(audioCtx.currentTime + dur);
  } catch (e) { /* audio unavailable: silent */ }
}
const sfx = {
  place: () => beep(620, 0.07, 'triangle', 0.05),
  good: () => { beep(523, 0.1, 'sine', 0.07); setTimeout(() => beep(659, 0.1, 'sine', 0.07), 90); setTimeout(() => beep(784, 0.16, 'sine', 0.07), 180); },
  bad: () => beep(140, 0.3, 'sawtooth', 0.08),
  gold: () => { beep(880, 0.1, 'sine', 0.07); setTimeout(() => beep(1174, 0.18, 'sine', 0.07), 90); },
};

/* ---------- state ---------- */
const S = {
  level: 1, score: 0, hiscore: 0, lives: 3, streak: 0, bestStreak: 0,
  word: '', placed: [], tray: [], goldIdx: -1, goldUsed: false,
  timeLeft: 30, timeMax: 30, timerId: null, playing: false, shotMode: false,
  found: [], attempts: 0, correct: 0, hints: 0, longest: '',
  usedWords: new Set(),
};
try { S.hiscore = parseInt(localStorage.getItem('mirrorwords-hiscore') || '0', 10) || 0; } catch (e) { S.hiscore = 0; }
function saveHiscore() { try { localStorage.setItem('mirrorwords-hiscore', String(S.hiscore)); } catch (e) { /* no storage */ } }

/* ---------- level setup ---------- */
function levelWord(len) {
  const pool = WORDS[len].filter((w) => !S.usedWords.has(w));
  const w = pool.length ? pick(pool) : pick(WORDS[len]);
  S.usedWords.add(w);
  return w;
}
function startLevel(n) {
  const len = LEVELS[n - 1];
  S.level = n;
  S.word = levelWord(len);
  S.placed = [];
  S.goldUsed = false;
  S.timeMax = TIMES[n - 1];
  S.timeLeft = S.timeMax;
  /* gold tile: the centre letter (odd) or left-of-centre (even) */
  const goldPos = Math.floor((len - 1) / 2);
  S.goldIdx = goldPos;
  /* tray: the word's letters shuffled + 2 decoys (letters NOT in the word) */
  const letters = S.word.split('');
  const inWord = new Set(letters);
  const decoys = [];
  while (decoys.length < 2) {
    const c = String.fromCharCode(65 + Math.floor(rng() * 26));
    if (!inWord.has(c) && !decoys.includes(c)) decoys.push(c);
  }
  const tiles = letters.map((ch, i) => ({ ch, gold: i === goldPos, used: false, decoy: false }));
  decoys.forEach((ch) => tiles.push({ ch, gold: false, used: false, decoy: true }));
  S.tray = shuffle(tiles);
  $('targetLen').textContent = 'Build a ' + len + '-letter palindrome';
  $('nextLen').textContent = n < 10 ? LEVELS[n] + ' letters' : 'Final mirror';
  $('nextHint').textContent = n < 10 ? 'centre letter is GOLD — worth ×2' : 'last mirror — make it count';
  $('tipText').textContent = TIPS[(n - 1) % TIPS.length];
  setFeedback('', '');
  render();
}
function startTimer() {
  stopTimer();
  S.timerId = setInterval(() => {
    if (!S.playing || S.shotMode) return;
    S.timeLeft = Math.max(0, S.timeLeft - 0.1);
    renderTimer();
    if (S.timeLeft <= 0) onTimeout();
  }, 100);
}
function stopTimer() { if (S.timerId) { clearInterval(S.timerId); S.timerId = null; } }

/* ---------- play actions ---------- */
function placeTile(i) {
  if (!S.playing) return;
  const t = S.tray[i];
  if (!t || t.used || S.placed.length >= S.word.length) return;
  t.used = true;
  S.placed.push({ ch: t.ch, gold: t.gold, tile: i });
  if (t.gold) S.goldUsed = true;
  sfx.place();
  render();
  if (S.placed.length === S.word.length) checkWord();
}
function undoPlace() {
  if (!S.playing || !S.placed.length) return;
  const last = S.placed.pop();
  S.tray[last.tile].used = false;
  if (last.gold) S.goldUsed = S.placed.some((p) => p.gold);
  render();
}
function clearPlaced() {
  if (!S.playing) return;
  while (S.placed.length) undoPlace();
}
function shuffleTray() {
  if (!S.playing) return;
  const free = S.tray.filter((t) => !t.used);
  const order = shuffle(free.map((t) => t.ch + '|' + (t.gold ? 1 : 0) + '|' + (t.decoy ? 1 : 0)));
  let k = 0;
  S.tray.forEach((t) => {
    if (t.used) return;
    const parts = order[k++].split('|');
    t.ch = parts[0]; t.gold = parts[1] === '1'; t.decoy = parts[2] === '1';
  });
  render();
}
function useHint() {
  if (!S.playing || S.placed.length >= S.word.length) return;
  const next = S.word[S.placed.length];
  const idx = S.tray.findIndex((t) => !t.used && t.ch === next);
  if (idx < 0) return;
  S.score = Math.max(0, S.score - 50);
  S.hints++;
  placeTile(idx);
  setFeedback('HINT: the next letter is ' + next, 'info');
}
function checkWord() {
  const built = S.placed.map((p) => p.ch).join('');
  S.attempts++;
  if (built === reverseStr(built) && built === S.word) {
    onSuccess(built);
  } else if (built === reverseStr(built)) {
    /* a palindrome, but not the target: accept it! any real palindrome counts */
    onSuccess(built);
  } else {
    onCrack(built);
  }
}
function onSuccess(word) {
  S.correct++;
  S.streak++;
  S.bestStreak = Math.max(S.bestStreak, S.streak);
  S.found.push(word);
  if (word.length > S.longest.length) S.longest = word;
  const base = word.length * 100;
  const timeBonus = Math.ceil(S.timeLeft) * 10;
  const mult = 1 + 0.25 * (S.streak - 1);
  let pts = Math.round((base + timeBonus) * mult);
  if (S.goldUsed) { pts *= 2; sfx.gold(); } else { sfx.good(); }
  S.score += pts;
  if (S.score > S.hiscore) { S.hiscore = S.score; saveHiscore(); }
  setFeedback('✦ ' + word + ' · +' + pts.toLocaleString('en-US') + (S.goldUsed ? ' GOLD ×2' : '') + ' · STREAK ×' + mult.toFixed(2), 'good');
  render();
  setTimeout(() => {
    if (S.level >= 10) { endGame(true); return; }
    startLevel(S.level + 1);
  }, 900);
}
function onCrack(built) {
  S.lives--;
  S.streak = 0;
  sfx.bad();
  const board = $('board');
  board.classList.remove('crack');
  void board.offsetWidth;
  board.classList.add('crack');
  setFeedback('✕ ' + built + ' is NOT a palindrome — the mirror CRACKS!', 'bad');
  S.placed.forEach((p) => { S.tray[p.tile].used = false; });
  S.placed = [];
  S.goldUsed = false;
  render();
  if (S.lives <= 0) setTimeout(() => endGame(false), 900);
}
function onTimeout() {
  S.lives--;
  S.streak = 0;
  sfx.bad();
  setFeedback('⏱ TIME UP — the mirror CRACKS!', 'bad');
  S.placed.forEach((p) => { S.tray[p.tile].used = false; });
  S.placed = [];
  S.goldUsed = false;
  render();
  if (S.lives <= 0) setTimeout(() => endGame(false), 900);
  else { S.timeLeft = S.timeMax; }
}
function endGame(won) {
  S.playing = false;
  stopTimer();
  $('endTitle').textContent = won ? 'MIRROR MASTER' : 'THE MIRROR SHATTERED';
  $('endSub').textContent = won ? 'ALL 10 MIRRORS COMPLETE' : 'THE HALL GOES DARK — LEVEL ' + S.level;
  $('endScore').textContent = S.score.toLocaleString('en-US');
  $('endLine').textContent = won
    ? 'You built 10 palindromes without shattering the hall.'
    : 'You found ' + S.found.length + ' palindrome' + (S.found.length === 1 ? '' : 's') + '. The hall remembers every one.';
  $('endGallery').innerHTML = S.found.length
    ? S.found.map((w) => '<span class="chip">' + w + '</span>').join(' ')
    : '<span style="color:#8b7fb8">No palindromes found this run.</span>';
  $('endOverlay').classList.remove('hidden');
}
function setFeedback(text, kind) {
  const f = $('feedback');
  f.textContent = text;
  f.className = kind || '';
}

/* ---------- rendering ---------- */
function render() {
  $('score').textContent = String(S.score).padStart(7, '0');
  $('hiscore').textContent = String(S.hiscore).padStart(7, '0');
  $('level').textContent = S.level + '/10';
  $('streak').textContent = '×' + (1 + 0.25 * Math.max(0, S.streak - 1)).toFixed(2);
  $('lives').textContent = '◆ '.repeat(S.lives).trim() + (S.lives < 3 ? ' ◇'.repeat(3 - S.lives) : '');
  /* mirror line */
  const line = $('mirrorLine');
  line.innerHTML = '';
  for (let i = 0; i < S.word.length; i++) {
    const d = document.createElement('div');
    d.className = 'slot' + (S.placed[i] ? ' filled' : '') + (S.placed[i] && i === S.goldIdx ? ' gold' : '');
    d.textContent = S.placed[i] ? S.placed[i].ch : '';
    d.title = 'slot ' + (i + 1);
    line.appendChild(d);
  }
  /* mirror echo: placed letters reversed */
  const echo = $('mirrorEcho');
  echo.innerHTML = '';
  const rev = S.placed.slice().reverse();
  rev.forEach((p, k) => {
    const d = document.createElement('div');
    d.className = 'echo' + (p.gold ? ' gold' : '');
    d.textContent = p.ch;
    echo.appendChild(d);
  });
  /* tray */
  const tray = $('tray');
  tray.innerHTML = '';
  S.tray.forEach((t, i) => {
    const b = document.createElement('button');
    b.className = 'tile' + (t.used ? ' used' : '') + (t.gold ? ' gold' : '') + (t.decoy ? ' decoy' : '');
    b.textContent = t.ch;
    b.addEventListener('click', () => placeTile(i));
    tray.appendChild(b);
  });
  /* gallery */
  const g = $('gallery');
  g.innerHTML = '';
  if (!S.found.length) {
    const d = document.createElement('div');
    d.className = 'chip empty';
    d.textContent = 'no palindromes yet — build your first!';
    g.appendChild(d);
  } else {
    S.found.forEach((w) => {
      const d = document.createElement('div');
      d.className = 'chip';
      d.textContent = w;
      g.appendChild(d);
    });
  }
  /* stats */
  $('statWords').textContent = S.found.length;
  $('statBest').textContent = S.bestStreak;
  $('statAcc').textContent = S.correct + ' / ' + S.attempts;
  $('statHints').textContent = S.hints;
  $('statLong').textContent = S.longest || '—';
  /* alphabet mirror: highlight the letters of the current word */
  const ar = $('alphaRow');
  if (!ar.children.length) {
    for (let i = 0; i < 26; i++) {
      const d = document.createElement('div');
      d.className = 'alpha';
      d.textContent = String.fromCharCode(65 + i);
      ar.appendChild(d);
    }
  }
  const inWord = new Set(S.word.split(''));
  Array.from(ar.children).forEach((el) => el.classList.toggle('hit', inWord.has(el.textContent)));
  /* mirror power: progress to 10 mirrors */
  $('powerBar').style.width = (S.found.length / 10 * 100) + '%';
  $('powerText').textContent = S.found.length + ' / 10';
  renderTimer();
}
function renderTimer() {
  const pct = Math.max(0, (S.timeLeft / S.timeMax) * 100);
  const bar = $('timerBar');
  bar.style.width = pct + '%';
  bar.classList.toggle('low', S.timeLeft <= 5);
  $('timeText').textContent = Math.ceil(S.timeLeft) + 's';
}

/* ---------- deterministic screenshot staging (?shot=) ---------- */
function stageShot(mode) {
  S.shotMode = true;
  if (mode === 'start') { startLevel(1); return; }
  if (mode === 'mid') {
    S.level = 4; S.score = 12400; S.hiscore = 12400; S.streak = 2; S.bestStreak = 2;
    S.lives = 3; S.word = 'NOON'; S.goldIdx = 1; S.timeMax = 24; S.timeLeft = 18;
    S.found = ['MOM', 'DAD']; S.correct = 2; S.attempts = 2; S.longest = 'DAD';
    S.placed = [{ ch: 'N', gold: false, tile: 0 }, { ch: 'O', gold: false, tile: 1 }];
    S.tray = [
      { ch: 'N', gold: false, used: true, decoy: false },
      { ch: 'O', gold: false, used: true, decoy: false },
      { ch: 'O', gold: true, used: false, decoy: false },
      { ch: 'N', gold: false, used: false, decoy: false },
      { ch: 'X', gold: false, used: false, decoy: true },
      { ch: 'Z', gold: false, used: false, decoy: true },
    ];
    $('targetLen').textContent = 'Build a 4-letter palindrome';
    $('nextLen').textContent = '5 letters';
    setFeedback('✦ DAD · +300 · STREAK ×1.25', 'good');
    render();
    return;
  }
  if (mode === 'late') {
    S.level = 8; S.score = 1186400; S.hiscore = 1186400; S.streak = 5; S.bestStreak = 5;
    S.lives = 3; S.word = 'RACECAR'; S.goldIdx = 3; S.timeMax = 16; S.timeLeft = 8;
    S.found = ['MOM', 'NOON', 'LEVEL', 'RADAR', 'KAYAK', 'MADAM'];
    S.correct = 6; S.attempts = 7; S.longest = 'MADAM'; S.hints = 1;
    S.placed = [
      { ch: 'R', gold: false, tile: 0 }, { ch: 'A', gold: false, tile: 1 },
      { ch: 'C', gold: false, tile: 2 }, { ch: 'E', gold: true, tile: 3 },
      { ch: 'C', gold: false, tile: 4 },
    ];
    S.tray = [
      { ch: 'R', gold: false, used: true, decoy: false },
      { ch: 'A', gold: false, used: true, decoy: false },
      { ch: 'C', gold: false, used: true, decoy: false },
      { ch: 'E', gold: true, used: true, decoy: false },
      { ch: 'C', gold: false, used: true, decoy: false },
      { ch: 'A', gold: false, used: false, decoy: false },
      { ch: 'R', gold: false, used: false, decoy: false },
      { ch: 'Q', gold: false, used: false, decoy: true },
      { ch: 'J', gold: false, used: false, decoy: true },
    ];
    $('targetLen').textContent = 'Build a 7-letter palindrome';
    $('nextLen').textContent = '9 letters';
    $('nextHint').textContent = 'centre letter is GOLD — worth ×2';
    setFeedback('TWO MORE — THE MIRROR IS LISTENING', 'info');
    render();
    return;
  }
  if (mode === 'win') {
    S.level = 10; S.score = 2847500; S.hiscore = 2847500; S.streak = 10; S.bestStreak = 10;
    S.lives = 3; S.word = 'REDIVIDER'; S.goldIdx = 4; S.timeMax = 15; S.timeLeft = 6;
    S.found = ['MOM', 'DAD', 'NOON', 'DEED', 'LEVEL', 'RADAR', 'KAYAK', 'MADAM', 'RACECAR', 'MALAYALAM'];
    S.correct = 10; S.attempts = 10; S.longest = 'MALAYALAM';
    S.placed = [];
    S.tray = [];
    render();
    endGame(true);
    return;
  }
  startLevel(1);
}

/* ---------- wiring ---------- */
$('btnPlay').addEventListener('click', () => {
  $('startOverlay').classList.add('hidden');
  S.playing = true;
  startLevel(1);
  startTimer();
});
$('btnAgain').addEventListener('click', () => {
  $('endOverlay').classList.add('hidden');
  S.score = 0; S.lives = 3; S.streak = 0; S.bestStreak = 0;
  S.found = []; S.attempts = 0; S.correct = 0; S.hints = 0; S.longest = '';
  S.usedWords.clear();
  S.playing = true;
  startLevel(1);
  startTimer();
});
$('btnUndo').addEventListener('click', undoPlace);
$('btnClear').addEventListener('click', clearPlaced);
$('btnShuffle').addEventListener('click', shuffleTray);
$('btnHint').addEventListener('click', useHint);
document.addEventListener('keydown', (e) => {
  if (!S.playing) return;
  const k = e.key.toUpperCase();
  if (k === 'BACKSPACE') { e.preventDefault(); undoPlace(); }
  else if (k === 'H') useHint();
  else if (k === 'ENTER' && S.placed.length === S.word.length) checkWord();
  else if (/^[A-Z]$/.test(k)) {
    const idx = S.tray.findIndex((t) => !t.used && t.ch === k);
    if (idx >= 0) placeTile(idx);
  }
});
/* clicking a filled slot removes that letter */
$('mirrorLine').addEventListener('click', (e) => {
  const slot = e.target.closest('.slot');
  if (!slot || !S.playing) return;
  const idx = Array.from($('mirrorLine').children).indexOf(slot);
  if (idx >= 0 && idx < S.placed.length) {
    const removed = S.placed.splice(idx, 1)[0];
    S.tray[removed.tile].used = false;
    if (removed.gold) S.goldUsed = S.placed.some((p) => p.gold);
    render();
  }
});

/* ---------- boot ---------- */
const shot = params.get('shot');
if (shot) {
  S.playing = true;
  if (shot !== 'start') $('startOverlay').classList.add('hidden');
  stageShot(shot);
} else {
  startLevel(1);
  render();
}

/* ---------- self-test (?selftest=1): plays level 1 by itself and reports ---------- */
if (params.get('selftest') === '1') {
  $('startOverlay').classList.add('hidden');
  S.playing = true;
  startLevel(1);
  startTimer();
  const word = S.word;
  const div = document.createElement('div');
  div.id = 'selftest';
  div.textContent = 'SELFTEST: word=' + word + ' running…';
  document.body.appendChild(div);
  setTimeout(() => {
    /* place the word's letters in order, using the tray */
    for (let k = 0; k < word.length; k++) {
      const idx = S.tray.findIndex((t) => !t.used && t.ch === word[k]);
      if (idx >= 0) placeTile(idx);
    }
    setTimeout(() => {
      div.textContent = 'SELFTEST: level=' + S.level + ' score=' + S.score + ' found=' + S.found.join(',') + ' lives=' + S.lives + ' attempts=' + S.attempts + ' correct=' + S.correct;
      document.title = div.textContent;
    }, 1500);
  }, 300);
}
