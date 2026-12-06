/* Alex meeting-room slice: voice-reactive orb (canvas blob), live captions, notes, demo panel.
   The "voice" is simulated with a speech-like envelope; in production drive `amp` from an
   AnalyserNode on the agent's audio track. Static under prefers-reduced-motion. */
(function () {
  const rm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const SCRIPT = [
    { who: 'Alex', t: "Hi, I'm Alex, Valetrace's virtual employee for client meetings. I'm an AI. What would you like our team to build?" },
    { who: 'You', t: 'An AI assistant that answers our customer emails and drafts refunds.', note: 'Goal: AI email assistant with refund drafts', demo: 1 },
    { who: 'Alex', t: 'Good fit, our engineers build features like that. It would read each email, look up the order, draft a reply and wait for a person to approve refunds.', note: 'Human approval before any refund', demo: 2 },
    { who: 'You', t: 'We use Shopify and Gmail. Budget is around three thousand dollars.', note: 'Stack: Shopify + Gmail · budget ≈ $3,000', demo: 3 },
    { who: 'Alex', t: 'That fits our AI features range, from $800. I will hand my notes to our engineering team, and they reply within one business day.', note: 'Next: notes → our team writes the Blueprint', demo: 4 },
  ];
  const noise = (t) => Math.sin(t * 1.7) * 0.5 + Math.sin(t * 3.1 + 1.3) * 0.3 + Math.sin(t * 7.3 + 0.7) * 0.2;

  function orb(cv, root) {
    const ctx = cv.getContext('2d');
    const cs = getComputedStyle(root);
    const c1 = cs.getPropertyValue('--orb1').trim() || '#ff7a3d', c2 = cs.getPropertyValue('--orb2').trim() || '#ffd3b0', glow = cs.getPropertyValue('--orbglow').trim() || 'rgba(255,120,60,.45)';
    let W, H, dpr, lastT = 0, lastA = 0.25, drawFn;
    const size = () => { dpr = Math.min(2, devicePixelRatio || 1); W = cv.clientWidth; H = cv.clientHeight; cv.width = W * dpr; cv.height = H * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0); if (drawFn) drawFn(lastT, lastA); };
    size(); addEventListener('resize', size);
    return (drawFn = (t, amp) => { lastT = t; lastA = amp;
      ctx.clearRect(0, 0, W, H);
      const cx = W / 2, cy = H / 2, R = Math.min(W, H) * 0.28;
      for (let ring = 3; ring >= 1; ring--) { // halo rings
        ctx.beginPath(); ctx.arc(cx, cy, R * (1 + ring * 0.22 + amp * 0.25 * ring), 0, Math.PI * 2);
        ctx.strokeStyle = glow.replace(/[\d.]+\)$/, (0.18 / ring).toFixed(3) + ')'); ctx.lineWidth = 1; ctx.stroke();
      }
      const g = ctx.createRadialGradient(cx - R * 0.35, cy - R * 0.4, R * 0.1, cx, cy, R * 1.25);
      g.addColorStop(0, c2); g.addColorStop(0.55, c1); g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.save(); ctx.shadowColor = glow; ctx.shadowBlur = 40 + amp * 60;
      ctx.beginPath();
      const N = 96;
      for (let i = 0; i <= N; i++) {
        const a = (i / N) * Math.PI * 2;
        const d = 1 + amp * 0.16 * Math.sin(a * 3 + t * 2.2) + amp * 0.09 * Math.sin(a * 5 - t * 3.4) + 0.02 * Math.sin(a * 2 + t);
        const x = cx + Math.cos(a) * R * d, y = cy + Math.sin(a) * R * d;
        i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
      }
      ctx.fillStyle = g; ctx.fill(); ctx.restore();
    });
  }

  document.querySelectorAll('.alex').forEach((root) => {
    const cv = root.querySelector('.alex-orb canvas');
    const cap = root.querySelector('.alex-cap');
    const notes = root.querySelector('.alex-notes');
    const timer = root.querySelector('.alex-timer');
    const demo = root.querySelectorAll('[data-demo]');
    const bars = root.querySelectorAll('.alex-bars i');
    const draw = cv ? orb(cv, root) : null;
    if (rm) {
      if (draw) draw(0, 0.25);
      if (cap) cap.innerHTML = SCRIPT.slice(-2).map((l) => `<p class="${l.who === 'Alex' ? 'a' : 'u'}"><b>${l.who}</b> ${l.t}</p>`).join('');
      if (notes) notes.innerHTML = SCRIPT.filter((l) => l.note).map((l) => `<li>${l.note}</li>`).join('');
      demo.forEach((d) => d.classList.add('on'));
      return;
    }
    let line = 0, word = 0, speaking = false, who = 'Alex', amp = 0, target = 0, last = 0, started = false, t0 = 0, sec = 0;
    const words = () => SCRIPT[line].t.split(' ');
    function step() {
      const L = SCRIPT[line]; const w = words();
      if (word === 0) {
        who = L.who; root.classList.toggle('user-speaking', who === 'You'); root.classList.toggle('agent-speaking', who === 'Alex');
        if (cap) { const p = document.createElement('p'); p.className = who === 'Alex' ? 'a' : 'u'; p.innerHTML = `<b>${who}</b> <span></span>`; cap.appendChild(p); while (cap.children.length > 3) cap.firstElementChild.remove(); }
      }
      speaking = true;
      const span = cap && cap.lastElementChild.querySelector('span');
      if (span) span.textContent = w.slice(0, word + 1).join(' ');
      word++;
      if (word >= w.length) {
        speaking = false; word = 0;
        if (L.note && notes) { const li = document.createElement('li'); li.textContent = L.note; li.className = 'new'; notes.appendChild(li); setTimeout(() => li.classList.remove('new'), 900); }
        if (L.demo) demo.forEach((d) => d.classList.toggle('on', +d.dataset.demo <= L.demo));
        line = (line + 1) % SCRIPT.length;
        if (line === 0) setTimeout(() => { if (notes) notes.innerHTML = ''; demo.forEach((d) => d.classList.remove('on')); if (cap) cap.innerHTML = ''; tick(); }, 2600);
        else setTimeout(tick, 900);
        return;
      }
      setTimeout(step, 150 + Math.random() * 120);
    }
    const tick = () => step();
    function frame(now) {
      const t = now / 1000;
      target = speaking ? (who === 'Alex' ? 0.55 + 0.45 * Math.abs(noise(t * 2.3)) : 0.18 + 0.12 * Math.abs(noise(t * 3))) : 0.06;
      amp += (target - amp) * 0.18;
      root.style.setProperty('--amp', amp.toFixed(3));
      if (draw) draw(t, who === 'Alex' ? amp : amp * 0.4);
      bars.forEach((b, i) => { const v = speaking ? Math.abs(noise(t * 6 + i * 0.7)) * (who === 'You' ? 1 : 0.5) : 0.05; b.style.transform = `scaleY(${(0.12 + v).toFixed(2)})`; });
      if (timer && now - last > 1000) { last = now; timer.textContent = `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`; sec++; }
      requestAnimationFrame(frame);
    }
    new IntersectionObserver(([e]) => { if (e.isIntersecting && !started) { started = true; setTimeout(tick, 500); } }, { threshold: 0.25 }).observe(root);
    requestAnimationFrame(frame);
  });
})();
