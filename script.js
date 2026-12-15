/* ---------- Helpers ---------- */
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch {} }
};

/* ---------- Theme ---------- */
const root = document.documentElement;
const themeBtn = $('#themeToggle');
const savedTheme = store.get('theme') ||
  (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
applyTheme(savedTheme);
function applyTheme(t) {
  root.setAttribute('data-theme', t);
  themeBtn.textContent = t === 'dark' ? '☀️' : '🌙';
  store.set('theme', t);
}
themeBtn.addEventListener('click', () =>
  applyTheme(root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark'));

/* ---------- Scroll: progress bar, back-to-top, active nav ---------- */
const bar = $('#progress');
const toTop = $('#toTop');
const navLinks = $$('#nav a');
const sections = navLinks.map(a => $(a.getAttribute('href'))).filter(Boolean);

function onScroll() {
  const h = document.documentElement;
  const pct = (h.scrollTop / (h.scrollHeight - h.clientHeight)) * 100;
  bar.style.width = pct + '%';
  toTop.classList.toggle('show', h.scrollTop > 600);
  let current = null;
  sections.forEach(sec => { if (sec.getBoundingClientRect().top < 140) current = sec.id; });
  navLinks.forEach(a => a.classList.toggle('active', a.getAttribute('href') === '#' + current));
}
addEventListener('scroll', onScroll, { passive: true });
onScroll();
toTop.addEventListener('click', () => scrollTo({ top: 0, behavior: 'smooth' }));

/* ---------- Commitment checklist (remembers progress) ---------- */
const boxes = $$('#checklist input');
const saved = JSON.parse(store.get('commitments') || '[]');
boxes.forEach((b, i) => { b.checked = !!saved[i]; b.addEventListener('change', updateMeter); });
function updateMeter() {
  const done = boxes.filter(b => b.checked).length;
  $('#meterFill').style.width = (done / boxes.length) * 100 + '%';
  $('#meterLabel').textContent = done === boxes.length
    ? 'All 7 made. The door is open. Walk through it. 🚪'
    : `${done} of ${boxes.length} commitments made`;
  store.set('commitments', JSON.stringify(boxes.map(b => b.checked)));
}
updateMeter();

/* ---------- Quiz data ---------- */
// Quiz 1: "Which one are you?" Each option adds a point to Rohan (r) or Karthik (k)
const whoQuiz = [
  { q: 'You are selected for a great opportunity. Your first thought is…',
    o: [['I knew I would get it.', 'r'], ['Now I have to deserve it.', 'k']] },
  { q: 'A busy mentor offers you one hour. You…',
    o: [['Say yes, then see how the week goes.', 'r'], ['Prepare questions and send them in advance.', 'k']] },
  { q: 'You hit a serious setback. You think…',
    o: [['This is unfair. Maybe it is not for me.', 'r'], ['What is this teaching me?', 'k']] },
  { q: 'A peer your age succeeds big. You…',
    o: [['Assume luck or connections helped.', 'r'], ['Study what they did differently.', 'k']] },
  { q: 'You get a free evening. You treat it as…',
    o: [['A reward for getting through the week.', 'r'], ['An investment in the person I want to become.', 'k']] },
  { q: 'You want to start something new. You…',
    o: [['Wait until I feel fully ready.', 'r'], ['Start at 60% certainty and learn on the way.', 'k']] },
  { q: 'Someone gives you a free course. You…',
    o: [['Save it for later.', 'r'], ['Finish it within the week.', 'k']] },
  { q: 'Someone gives you critical feedback. You…',
    o: [['Explain why they are not entirely right.', 'r'], ['Note it as information and adjust.', 'k']] }
];

// Quiz 2: knowledge check. Last item in each option array: index of the correct one
const knowQuiz = [
  { q: 'According to the book, what is the real difference between Rohan and Karthik?',
    o: ['Talent', 'Luck', 'What each one thinks when the door opens', 'Family background'], a: 2,
    e: 'They get the same doors. The difference is the thought behind the first step.' },
  { q: 'Rohan\'s belief "I deserve this" confuses which two things?',
    o: ['Receiving and earning', 'Winning and losing', 'Speed and quality', 'Pride and humility'], a: 0,
    e: 'A seat in a good college is only the starting line, not the finish.' },
  { q: 'Where does Karthik focus his energy?',
    o: ['On talent', 'On timing', 'On luck', 'On effort, the one thing he fully owns'], a: 3,
    e: 'Talent, luck and timing are outside his control. Effort is not.' },
  { q: 'Which question captures Karthik\'s motivation?',
    o: ['"What do I get?"', '"What do I owe?"', '"Who is watching?"', '"What is easiest?"'], a: 1,
    e: 'Rohan is driven by reward. Karthik is driven by responsibility.' },
  { q: 'According to the book, which usually comes first?',
    o: ['Motivation, then effort', 'Effort, then motivation', 'Luck, then effort', 'Talent, then motivation'], a: 1,
    e: 'Motivation follows effort more often than it precedes it.' }
];

const whoResults = [
  { max: 2, emoji: '🛋️', title: 'The Cushion', text: 'You lean toward Rohan. Good news: noticing it is the first shift. Pick one opportunity in your life today and take one action within 48 hours.' },
  { max: 5, emoji: '⚖️', title: 'On the Edge', text: 'You switch between both mindsets depending on the day. That means the Karthik in you already exists. Make it your default by practising the seven shifts.' },
  { max: 8, emoji: '🔥', title: 'The Call to Action', text: 'You think like Karthik. Your next step is to pull someone else through the door: mentor, share, or pay it forward.' }
];

/* ---------- Quiz engine ---------- */
const box = $('#quizBox');
let mode = 'who';

$$('.tab').forEach(t => t.addEventListener('click', () => {
  $$('.tab').forEach(x => x.classList.remove('active'));
  t.classList.add('active');
  mode = t.dataset.tab;
  mode === 'who' ? startWho() : startKnow();
}));

function frame(i, total, body) {
  box.innerHTML = `
    <div class="q-meta"><span>Question ${i + 1} of ${total}</span></div>
    <div class="q-bar"><div style="width:${(i / total) * 100}%"></div></div>
    ${body}`;
}

/* Quiz 1 */
function startWho() {
  let i = 0, r = 0, k = 0;
  render();
  function render() {
    const item = whoQuiz[i];
    frame(i, whoQuiz.length, `
      <h3 class="q-text">${item.q}</h3>
      ${item.o.map((o, n) => `<button class="opt" data-n="${n}">${o[0]}</button>`).join('')}`);
    $$('.opt', box).forEach(b => b.addEventListener('click', () => {
      item.o[b.dataset.n][1] === 'r' ? r++ : k++;
      ++i < whoQuiz.length ? render() : finish();
    }));
  }
  function finish() {
    const res = whoResults.find(x => k <= x.max) || whoResults[2];
    const total = whoQuiz.length;
    box.innerHTML = `
      <div class="result">
        <div class="emoji">${res.emoji}</div>
        <p class="hint">Your result</p>
        <h3>${res.title}</h3>
        <p>${res.text}</p>
        <div class="score-bars">
          <div class="bar-row">Rohan mindset: ${r}/${total}<div class="track"><div class="fill r" data-w="${(r / total) * 100}"></div></div></div>
          <div class="bar-row">Karthik mindset: ${k}/${total}<div class="track"><div class="fill k" data-w="${(k / total) * 100}"></div></div></div>
        </div>
        <div class="row">
          <button class="btn" id="again">Retake</button>
          <button class="btn ghost" id="shareRes">Share my result</button>
        </div>
        <p class="hint" id="resMsg"></p>
      </div>`;
    requestAnimationFrame(() => $$('.fill', box).forEach(f => f.style.width = f.dataset.w + '%'));
    $('#again').onclick = startWho;
    $('#shareRes').onclick = () =>
      share(`I got "${res.title}" on the Opportunities quiz (${k}/${total} Karthik). Which one are you?`, '#resMsg');
  }
}

/* Quiz 2 */
function startKnow() {
  let i = 0, score = 0;
  render();
  function render() {
    const item = knowQuiz[i];
    frame(i, knowQuiz.length, `
      <h3 class="q-text">${item.q}</h3>
      ${item.o.map((o, n) => `<button class="opt" data-n="${n}">${o}</button>`).join('')}
      <div id="fb"></div>`);
    $$('.opt', box).forEach(b => b.addEventListener('click', () => {
      const pick = +b.dataset.n;
      $$('.opt', box).forEach((x, n) => {
        x.disabled = true;
        if (n === item.a) x.classList.add('correct');
      });
      if (pick === item.a) score++; else b.classList.add('wrong');
      $('#fb').innerHTML = `
        <div class="explain"><strong>${pick === item.a ? 'Correct.' : 'Not quite.'}</strong> ${item.e}</div>
        <div class="next-row"><button class="btn" id="next">${i + 1 < knowQuiz.length ? 'Next →' : 'See score'}</button></div>`;
      $('#next').onclick = () => ++i < knowQuiz.length ? render() : finish();
    }));
  }
  function finish() {
    const total = knowQuiz.length;
    const msg = score === total ? 'Perfect. You have the mindset down.'
      : score >= 3 ? 'Solid. Re-read the parts you missed.'
      : 'Worth a second read. The ideas will click.';
    box.innerHTML = `
      <div class="result">
        <div class="emoji">${score === total ? '🏆' : '📘'}</div>
        <h3>${score} / ${total}</h3>
        <p>${msg}</p>
        <div class="row">
          <button class="btn" id="again">Try again</button>
          <button class="btn ghost" id="shareRes">Share score</button>
        </div>
        <p class="hint" id="resMsg"></p>
      </div>`;
    $('#again').onclick = startKnow;
    $('#shareRes').onclick = () =>
      share(`I scored ${score}/${total} on the Opportunities quiz. Can you beat it?`, '#resMsg');
  }
}

/* ---------- Sharing ---------- */
async function share(text, msgSel) {
  const data = { title: document.title, text, url: location.href.split('#')[0] };
  const msg = $(msgSel);
  try {
    if (navigator.share) { await navigator.share(data); return; }
    await navigator.clipboard.writeText(`${text} ${data.url}`);
    msg.textContent = 'Copied to clipboard. Paste it anywhere.';
  } catch {
    msg.textContent = 'Copy this link to share: ' + data.url;
  }
}
$('#shareBtn').addEventListener('click', () =>
  share('Same door, opposite mindsets. A short book on opportunities.', '#shareMsg'));

/* ---------- Init ---------- */
startWho();
$('#year').textContent = new Date().getFullYear();
