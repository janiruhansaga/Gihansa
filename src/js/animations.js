/**
 * Coherent GSAP 3 Cinematic Choreography across Scenes 01–07
 * - Smooth cinematic easing, consistent timing, no harsh bounces
 * - Respects prefers-reduced-motion
 * - Cleanly cancels running timelines & typewriters on scene transitions
 */
window.SceneAnimations = (() => {
  const prefersReduced = () =>
    window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  let activeTimers = [];
  let activeTimeline = null;

  function clearActiveWork() {
    activeTimers.forEach((id) => clearTimeout(id));
    activeTimers = [];
    if (activeTimeline && typeof activeTimeline.kill === 'function') {
      activeTimeline.kill();
      activeTimeline = null;
    }
  }

  function schedule(fn, ms) {
    const id = setTimeout(fn, ms);
    activeTimers.push(id);
    return id;
  }

  /**
   * Smooth typewriter animation with blinking gold cursor
   * Resolves cleanly when finished or when skipped.
   */
  function typeWriter(el, text, charDelayMs = 46, onComplete = null) {
    if (!el) {
      if (onComplete) onComplete();
      return { skip: () => {} };
    }

    if (prefersReduced()) {
      el.textContent = text;
      if (onComplete) onComplete();
      return { skip: () => {} };
    }

    el.textContent = '';
    const textNode = document.createTextNode('');
    const cursor = document.createElement('span');
    cursor.className = 'type-cursor';
    cursor.setAttribute('aria-hidden', 'true');
    el.appendChild(textNode);
    el.appendChild(cursor);

    let index = 0;
    let finished = false;
    let timerId = null;

    const finish = () => {
      if (finished) return;
      finished = true;
      if (timerId) clearTimeout(timerId);
      textNode.nodeValue = text;
      if (cursor.parentNode) cursor.parentNode.removeChild(cursor);
      if (onComplete) onComplete();
    };

    const step = () => {
      if (finished) return;
      if (index < text.length) {
        const ch = text[index];
        textNode.nodeValue += ch;
        index += 1;

        // Slight natural breathing pause at punctuation & line breaks
        let delay = charDelayMs;
        if (ch === '\n') delay = charDelayMs * 5.2;
        else if (ch === '.' || ch === ',' || ch === '!') delay = charDelayMs * 3.1;

        timerId = schedule(step, delay);
      } else {
        schedule(finish, 260);
      }
    };

    timerId = schedule(step, 120);
    return { skip: finish };
  }

  /**
   * Smooth helper wrapper around GSAP (with clean CSS fallback if GSAP unavailable)
   */
  function animateTo(targets, props) {
    const hasGsap = typeof window.gsap !== 'undefined';
    const dur = prefersReduced() ? 0.01 : (props.duration ?? 0.9);
    if (hasGsap) {
      return window.gsap.to(targets, { ease: 'power3.out', ...props, duration: dur });
    }
    const list = targets instanceof NodeList || Array.isArray(targets) ? targets : [targets];
    list.forEach((el) => {
      if (!el) return;
      if (props.opacity !== undefined) el.style.opacity = String(props.opacity);
      if (props.y !== undefined) el.style.transform = `translateY(${props.y}px)`;
      if (props.scale !== undefined) el.style.transform = `scale(${props.scale})`;
      if (props.onComplete) props.onComplete();
    });
    return null;
  }

  function setImmediate(targets, props) {
    if (typeof window.gsap !== 'undefined') {
      window.gsap.set(targets, props);
      return;
    }
    const list = targets instanceof NodeList || Array.isArray(targets) ? targets : [targets];
    list.forEach((el) => {
      if (!el) return;
      if (props.opacity !== undefined) el.style.opacity = String(props.opacity);
      if (props.y !== undefined) el.style.transform = `translateY(${props.y}px)`;
      if (props.scale !== undefined) el.style.transform = `scale(${props.scale})`;
    });
  }

  function transitionScenes(fromEl, toEl, onEntered) {
    clearActiveWork();

    const showTarget = () => {
      if (fromEl && fromEl !== toEl) {
        fromEl.classList.remove('is-active');
        fromEl.setAttribute('aria-hidden', 'true');
      }
      toEl.scrollTop = 0;
      toEl.classList.add('is-active');
      toEl.setAttribute('aria-hidden', 'false');

      setImmediate(toEl, { opacity: 0 });
      animateTo(toEl, {
        opacity: 1,
        duration: 0.85,
        ease: 'power2.out',
        onComplete: () => {
          if (typeof onEntered === 'function') onEntered();
        },
      });
    };

    if (fromEl && fromEl !== toEl) {
      animateTo(fromEl, {
        opacity: 0,
        duration: 0.55,
        ease: 'power2.in',
        onComplete: showTarget,
      });
    } else {
      showTarget();
    }
  }

  /* ------------------------------------------------------------------------
     Per-Scene Entrance Choreography
     ------------------------------------------------------------------------ */
  function playScene01(config) {
    const loader = document.getElementById('intro-loader');
    const line1 = document.getElementById('intro-line-1');
    const line2 = document.getElementById('intro-line-2');
    const title = document.getElementById('intro-title');
    const btn = document.getElementById('open-surprise-btn');

    line1.textContent = '';
    line2.textContent = '';
    btn.classList.remove('is-ready');
    setImmediate([title, btn], { opacity: 0, y: 18 });
    setImmediate(loader, { opacity: 1, scale: 1 });

    schedule(() => {
      animateTo(loader, { opacity: 0, scale: 0.9, duration: 0.6 });
      typeWriter(line1, config.intro.line1, 62, () => {
        schedule(() => {
          typeWriter(line2, config.intro.line2, 46, () => {
            schedule(() => {
              animateTo(title, { opacity: 1, y: 0, duration: 1.15, ease: 'power3.out' });
              schedule(() => {
                btn.classList.add('is-ready');
                animateTo(btn, { opacity: 1, y: 0, duration: 0.95, ease: 'power3.out' });
              }, prefersReduced() ? 20 : 520);
            }, prefersReduced() ? 20 : 480);
          });
        }, prefersReduced() ? 20 : 380);
      });
    }, prefersReduced() ? 40 : 850);
  }

  function playScene02() {
    const scene = document.getElementById('scene-02');
    const line1 = document.getElementById('heart-line-1');
    const line2 = document.getElementById('heart-line-2');
    const btn = document.getElementById('scene-02-next');

    scene.classList.remove('is-zooming');
    btn.classList.remove('is-ready');
    setImmediate([line1, line2, btn], { opacity: 0, y: 20 });

    requestAnimationFrame(() => scene.classList.add('is-zooming'));

    schedule(() => {
      animateTo(line1, { opacity: 1, y: 0, duration: 1.05 });
      schedule(() => {
        animateTo(line2, { opacity: 1, y: 0, duration: 1.15 });
        schedule(() => {
          btn.classList.add('is-ready');
          animateTo(btn, { opacity: 1, y: 0, duration: 0.85 });
        }, prefersReduced() ? 20 : 900);
      }, prefersReduced() ? 20 : 1200);
    }, prefersReduced() ? 20 : 950);
  }

  function playScene03() {
    const frame = document.getElementById('photo-frame-1');
    const caption = document.getElementById('photo-caption-1');
    const btn = document.getElementById('scene-03-next');

    btn.classList.remove('is-ready');
    setImmediate(frame, { opacity: 0, scale: 0.94, y: 18 });
    setImmediate([caption, btn], { opacity: 0, y: 16 });

    animateTo(frame, { opacity: 1, scale: 1, y: 0, duration: 1.25 });
    schedule(() => {
      animateTo(caption, { opacity: 1, y: 0, duration: 0.95 });
      schedule(() => {
        btn.classList.add('is-ready');
        animateTo(btn, { opacity: 1, y: 0, duration: 0.85 });
      }, prefersReduced() ? 20 : 650);
    }, prefersReduced() ? 20 : 700);
  }

  function playScene04(config) {
    const panel = document.getElementById('letter-panel');
    const textEl = document.getElementById('letter-text');
    const skipBtn = document.getElementById('letter-skip-btn');
    const nextBtn = document.getElementById('scene-04-next');

    nextBtn.classList.remove('is-ready');
    textEl.textContent = '';
    setImmediate(panel, { opacity: 0, y: 24 });
    setImmediate(nextBtn, { opacity: 0, y: 14 });
    skipBtn.hidden = prefersReduced();

    let writerHandle = null;

    const revealContinue = () => {
      skipBtn.hidden = true;
      nextBtn.classList.add('is-ready');
      animateTo(nextBtn, { opacity: 1, y: 0, duration: 0.85 });
    };

    const onSkip = () => {
      if (writerHandle) writerHandle.skip();
    };
    skipBtn.onclick = onSkip;

    animateTo(panel, { opacity: 1, y: 0, duration: 1.05 });
    schedule(() => {
      writerHandle = typeWriter(textEl, config.letter.content, 28, revealContinue);
    }, prefersReduced() ? 20 : 520);
  }

  function playScene05() {
    const frame = document.getElementById('photo-frame-2');
    const caption = document.getElementById('photo-caption-2');
    const btn = document.getElementById('scene-05-next');

    btn.classList.remove('is-ready');
    setImmediate(frame, { opacity: 0, scale: 0.95, y: 24 });
    setImmediate([caption, btn], { opacity: 0, y: 14 });

    animateTo(frame, { opacity: 1, scale: 1, y: 0, duration: 1.25 });
    schedule(() => {
      animateTo(caption, { opacity: 1, y: 0, duration: 0.95 });
      schedule(() => {
        btn.classList.add('is-ready');
        animateTo(btn, { opacity: 1, y: 0, duration: 0.85 });
      }, prefersReduced() ? 20 : 650);
    }, prefersReduced() ? 20 : 620);
  }

  function playScene06() {
    const goodbye = document.getElementById('ny-goodbye');
    const hello = document.getElementById('ny-hello');
    const cdBox = document.getElementById('countdown-box');
    const hint = document.getElementById('ny-tap-hint');
    const btn = document.getElementById('scene-06-next');

    btn.classList.remove('is-ready');
    setImmediate(goodbye, { opacity: 0, y: 16 });
    setImmediate(hello, { opacity: 0, scale: 0.86, y: 18 });
    setImmediate([cdBox, hint, btn], { opacity: 0, y: 14 });

    animateTo(goodbye, { opacity: 1, y: 0, duration: 0.95 });
    schedule(() => {
      animateTo(hello, { opacity: 1, scale: 1, y: 0, duration: 1.2, ease: 'power3.out' });
      schedule(() => {
        animateTo(cdBox, { opacity: 1, y: 0, duration: 0.9 });
        animateTo(hint, { opacity: 1, y: 0, duration: 0.9 });
        schedule(() => {
          btn.classList.add('is-ready');
          animateTo(btn, { opacity: 1, y: 0, duration: 0.85 });
        }, prefersReduced() ? 20 : 750);
      }, prefersReduced() ? 20 : 650);
    }, prefersReduced() ? 20 : 900);
  }

  function playScene07() {
    const heading = document.getElementById('finale-heading');
    const lines = document.querySelectorAll('#finale-lines .finale-line');
    const divider = document.getElementById('finale-divider');
    const heart = document.getElementById('finale-heart-wrap');
    const footer = document.getElementById('finale-footer-note');
    const replay = document.getElementById('replay-btn');

    setImmediate([heading, ...lines, divider, heart, footer, replay], { opacity: 0, y: 18 });

    animateTo(heading, { opacity: 1, y: 0, duration: 1.2 });

    lines.forEach((line, idx) => {
      schedule(() => {
        animateTo(line, { opacity: 1, y: 0, duration: 1.05 });
      }, prefersReduced() ? 20 : 750 + idx * 780);
    });

    const afterLines = prefersReduced() ? 40 : 750 + lines.length * 780 + 350;
    schedule(() => {
      animateTo(divider, { opacity: 1, y: 0, duration: 0.9 });
      animateTo(heart, { opacity: 1, y: 0, duration: 1.0 });
      animateTo(footer, { opacity: 1, y: 0, duration: 1.0 });
      schedule(() => {
        animateTo(replay, { opacity: 1, y: 0, duration: 0.85 });
      }, prefersReduced() ? 20 : 600);
    }, afterLines);
  }

  return {
    clearActiveWork,
    transitionScenes,
    playScene01,
    playScene02,
    playScene03,
    playScene04,
    playScene05,
    playScene06,
    playScene07,
  };
})();
