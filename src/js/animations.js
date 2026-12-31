/**
 * Coherent GSAP 3 Cinematic Text & Scene Choreography across Scenes 01–07
 * - Every heading, subtitle, caption, label, and message has bespoke text motion:
 *   * Smooth typewriter with blinking gold cursor & natural punctuation cadence
 *   * Split-word cinematic blur-to-sharp floating rise (preserves word wrapping!)
 *   * Split-character luminous burst & letter-spacing settle
 *   * Soft golden glow shimmer after reveal
 * - Cleanly caches original text/HTML so Replay works flawlessly with zero duplicate spans
 * - Respects prefers-reduced-motion
 */
window.SceneAnimations = (() => {
  const prefersReduced = () =>
    window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  let activeTimers = [];
  let activeTweens = [];

  function clearActiveWork() {
    activeTimers.forEach((id) => clearTimeout(id));
    activeTimers = [];
    activeTweens.forEach((tw) => {
      if (tw && typeof tw.kill === 'function') tw.kill();
    });
    activeTweens = [];
  }

  function schedule(fn, ms) {
    const id = setTimeout(fn, ms);
    activeTimers.push(id);
    return id;
  }

  function trackTween(tw) {
    if (tw) activeTweens.push(tw);
    return tw;
  }

  /**
   * Preserves original text of an element on first use so replays never nest spans.
   */
  function getOriginalText(el) {
    if (!el.dataset.origText) {
      el.dataset.origText = el.textContent.trim();
    }
    return el.dataset.origText;
  }

  /**
   * Splits an element's text into word spans (preserving spaces & heart accents)
   * so lines wrap naturally on mobile & desktop without mid-word breaks.
   */
  function splitIntoWords(el, textOverride = null) {
    const raw = textOverride !== null ? textOverride : getOriginalText(el);
    el.innerHTML = '';
    const tokens = raw.split(/(\s+)/);
    const wordSpans = [];

    tokens.forEach((tok) => {
      if (!tok) return;
      if (/^\s+$/.test(tok)) {
        el.appendChild(document.createTextNode(tok));
      } else {
        const span = document.createElement('span');
        span.className = 'anim-word';
        if (tok === '❤️' || tok === '♥') {
          span.classList.add('heart-accent');
        }
        span.textContent = tok;
        el.appendChild(span);
        wordSpans.push(span);
      }
    });

    return wordSpans;
  }

  /**
   * Splits an element's text into word-wrapped character spans so characters animate
   * individually while words NEVER break awkwardly across lines.
   */
  function splitIntoChars(el, textOverride = null) {
    const raw = textOverride !== null ? textOverride : getOriginalText(el);
    el.innerHTML = '';
    const tokens = raw.split(/(\s+)/);
    const charSpans = [];

    tokens.forEach((tok) => {
      if (!tok) return;
      if (/^\s+$/.test(tok)) {
        el.appendChild(document.createTextNode(tok));
      } else {
        const wordWrap = document.createElement('span');
        wordWrap.className = 'anim-word-wrap';
        // Handle emoji/surrogate pairs cleanly (e.g. ❤️)
        const graphemes = Array.from(tok);
        if (tok === '❤️' || tok === '♥') {
          const span = document.createElement('span');
          span.className = 'anim-char heart-accent';
          span.textContent = tok;
          wordWrap.appendChild(span);
          charSpans.push(span);
        } else {
          graphemes.forEach((ch) => {
            if (ch === '\uFE0F') return; // skip variation selector orphan
            const span = document.createElement('span');
            span.className = 'anim-char';
            span.textContent = ch === '❤' ? '❤️' : ch;
            if (ch === '❤' || ch === '♥') span.classList.add('heart-accent');
            wordWrap.appendChild(span);
            charSpans.push(span);
          });
        }
        el.appendChild(wordWrap);
      }
    });

    return charSpans;
  }

  /**
   * Smooth typewriter animation with blinking gold cursor & auto-scroll support
   */
  function typeWriter(el, text, charDelayMs = 46, onComplete = null, autoScroll = false) {
    if (!el) {
      if (onComplete) onComplete();
      return { skip: () => {} };
    }

    if (prefersReduced()) {
      el.textContent = text;
      if (onComplete) onComplete();
      return { skip: () => {} };
    }

    el.style.opacity = '1';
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
      if (autoScroll) el.scrollTop = el.scrollHeight;
      if (onComplete) onComplete();
    };

    const step = () => {
      if (finished) return;
      if (index < text.length) {
        const ch = text[index];
        textNode.nodeValue += ch;
        index += 1;
        if (autoScroll) el.scrollTop = el.scrollHeight;

        let delay = charDelayMs;
        if (ch === '\n') delay = charDelayMs * 4.8;
        else if (ch === '.' || ch === ',' || ch === '!') delay = charDelayMs * 2.9;

        timerId = schedule(step, delay);
      } else {
        schedule(finish, 240);
      }
    };

    timerId = schedule(step, 90);
    return { skip: finish };
  }

  /**
   * Generic GSAP wrapper with graceful fallback if GSAP CDN is unavailable
   */
  function animateTo(targets, props) {
    const hasGsap = typeof window.gsap !== 'undefined';
    const dur = prefersReduced() ? 0.01 : (props.duration ?? 0.9);
    if (hasGsap) {
      return trackTween(window.gsap.to(targets, { ease: 'power3.out', ...props, duration: dur }));
    }
    const list = targets instanceof NodeList || Array.isArray(targets) ? targets : [targets];
    list.forEach((el) => {
      if (!el) return;
      if (props.opacity !== undefined) el.style.opacity = String(props.opacity);
      if (props.y !== undefined) el.style.transform = `translateY(${props.y}px)`;
      if (props.scale !== undefined) el.style.transform = `scale(${props.scale})`;
      if (props.filter !== undefined) el.style.filter = props.filter;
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
      if (props.filter !== undefined) el.style.filter = props.filter;
    });
  }

  /**
   * Cinematic Word-by-Word Blur-to-Sharp Floating Reveal
   */
  function animateWordsIn(el, options = {}) {
    if (!el) return;
    const {
      duration = 0.85,
      stagger = 0.085,
      yOffset = 18,
      blur = 6,
      shimmer = false,
      onComplete = null,
    } = options;

    el.classList.remove('text-shimmer');
    const words = splitIntoWords(el);
    setImmediate(el, { opacity: 1, y: 0 });

    if (prefersReduced() || typeof window.gsap === 'undefined') {
      setImmediate(words, { opacity: 1, y: 0, filter: 'blur(0px)' });
      if (shimmer) el.classList.add('text-shimmer');
      if (onComplete) onComplete();
      return;
    }

    window.gsap.set(words, {
      opacity: 0,
      y: yOffset,
      filter: `blur(${blur}px)`,
    });

    trackTween(window.gsap.to(words, {
      opacity: 1,
      y: 0,
      filter: 'blur(0px)',
      duration,
      stagger,
      ease: 'power3.out',
      onComplete: () => {
        if (shimmer) el.classList.add('text-shimmer');
        if (onComplete) onComplete();
      },
    }));
  }

  /**
   * Cinematic Character-by-Character Luminous Reveal (Ideal for Hero Titles & "HELLO 2027!")
   */
  function animateCharsIn(el, options = {}) {
    if (!el) return;
    const {
      duration = 0.72,
      stagger = 0.042,
      yOffset = 22,
      scaleFrom = 0.82,
      blur = 8,
      shimmer = true,
      onComplete = null,
    } = options;

    el.classList.remove('text-shimmer');
    const chars = splitIntoChars(el);
    setImmediate(el, { opacity: 1, y: 0, scale: 1 });

    if (prefersReduced() || typeof window.gsap === 'undefined') {
      setImmediate(chars, { opacity: 1, y: 0, scale: 1, filter: 'blur(0px)' });
      if (shimmer) el.classList.add('text-shimmer');
      if (onComplete) onComplete();
      return;
    }

    window.gsap.set(chars, {
      opacity: 0,
      y: yOffset,
      scale: scaleFrom,
      filter: `blur(${blur}px)`,
    });

    trackTween(window.gsap.to(chars, {
      opacity: 1,
      y: 0,
      scale: 1,
      filter: 'blur(0px)',
      duration,
      stagger,
      ease: 'power3.out',
      onComplete: () => {
        if (shimmer) el.classList.add('text-shimmer');
        if (onComplete) onComplete();
      },
    }));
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
        duration: 0.78,
        ease: 'power2.out',
        onComplete: () => {
          if (typeof onEntered === 'function') onEntered();
        },
      });
    };

    if (fromEl && fromEl !== toEl) {
      animateTo(fromEl, {
        opacity: 0,
        duration: 0.5,
        ease: 'power2.in',
        onComplete: showTarget,
      });
    } else {
      showTarget();
    }
  }

  /* ------------------------------------------------------------------------
     Per-Scene Cinematic Choreography (All 7 Scenes with Rich Text Motion)
     ------------------------------------------------------------------------ */

  // SCENE 01 — MYSTERIOUS INTRO
  function playScene01(config) {
    const loader = document.getElementById('intro-loader');
    const line1 = document.getElementById('intro-line-1');
    const line2 = document.getElementById('intro-line-2');
    const title = document.getElementById('intro-title');
    const btn = document.getElementById('open-surprise-btn');

    // Ensure original title text is cached cleanly
    getOriginalText(title);

    line1.textContent = '';
    line2.textContent = '';
    btn.classList.remove('is-ready');
    setImmediate([title, btn], { opacity: 0, y: 18 });
    setImmediate(loader, { opacity: 1, scale: 1 });

    schedule(() => {
      animateTo(loader, { opacity: 0, scale: 0.9, duration: 0.55 });
      typeWriter(line1, config.intro.line1, 58, () => {
        schedule(() => {
          typeWriter(line2, config.intro.line2, 42, () => {
            schedule(() => {
              // Character-by-character luminous title reveal!
              animateCharsIn(title, {
                duration: 0.72,
                stagger: 0.038,
                yOffset: 18,
                scaleFrom: 0.88,
                blur: 6,
                shimmer: true,
                onComplete: () => {
                  btn.classList.add('is-ready');
                  animateTo(btn, { opacity: 1, y: 0, duration: 0.85, ease: 'power3.out' });
                },
              });
            }, prefersReduced() ? 20 : 380);
          });
        }, prefersReduced() ? 20 : 320);
      });
    }, prefersReduced() ? 40 : 750);
  }

  // SCENE 02 — CINEMATIC HEART REVEAL
  function playScene02() {
    const scene = document.getElementById('scene-02');
    const line1 = document.getElementById('heart-line-1');
    const line2 = document.getElementById('heart-line-2');
    const btn = document.getElementById('scene-02-next');

    getOriginalText(line1);
    getOriginalText(line2);

    scene.classList.remove('is-zooming');
    btn.classList.remove('is-ready');
    setImmediate([line1, line2, btn], { opacity: 0, y: 16 });

    requestAnimationFrame(() => scene.classList.add('is-zooming'));

    schedule(() => {
      // Poetic word-by-word blur-to-sharp reveal for Line 1
      animateWordsIn(line1, {
        duration: 0.9,
        stagger: 0.13,
        yOffset: 16,
        blur: 7,
        onComplete: () => {
          schedule(() => {
            // Dramatic luminous word-by-word reveal for Line 2
            animateWordsIn(line2, {
              duration: 0.95,
              stagger: 0.11,
              yOffset: 22,
              blur: 8,
              shimmer: true,
              onComplete: () => {
                schedule(() => {
                  btn.classList.add('is-ready');
                  animateTo(btn, { opacity: 1, y: 0, duration: 0.8 });
                }, prefersReduced() ? 20 : 350);
              },
            });
          }, prefersReduced() ? 20 : 360);
        },
      });
    }, prefersReduced() ? 20 : 750);
  }

  // SCENE 03 — FIRST PHOTO REVEAL
  function playScene03() {
    const frame = document.getElementById('photo-frame-1');
    const caption = document.getElementById('photo-caption-1');
    const btn = document.getElementById('scene-03-next');

    const captionText = getOriginalText(caption);

    btn.classList.remove('is-ready');
    setImmediate(frame, { opacity: 0, scale: 0.94, y: 18 });
    setImmediate([caption, btn], { opacity: 0, y: 14 });
    caption.textContent = '';

    animateTo(frame, { opacity: 1, scale: 1, y: 0, duration: 1.15 });

    schedule(() => {
      setImmediate(caption, { opacity: 1, y: 0 });
      // Smooth poetic typewriter for caption
      typeWriter(caption, captionText, 54, () => {
        schedule(() => {
          btn.classList.add('is-ready');
          animateTo(btn, { opacity: 1, y: 0, duration: 0.8 });
        }, prefersReduced() ? 20 : 280);
      });
    }, prefersReduced() ? 20 : 650);
  }

  // SCENE 04 — PERSONAL LOVE LETTER
  function playScene04(config) {
    const panel = document.getElementById('letter-panel');
    const labelEl = document.getElementById('letter-label');
    const textEl = document.getElementById('letter-text');
    const skipBtn = document.getElementById('letter-skip-btn');
    const nextBtn = document.getElementById('scene-04-next');

    getOriginalText(labelEl);

    nextBtn.classList.remove('is-ready');
    textEl.textContent = '';
    setImmediate(panel, { opacity: 0, y: 24 });
    setImmediate([labelEl, nextBtn], { opacity: 0, y: 12 });
    skipBtn.hidden = prefersReduced();

    let writerHandle = null;

    const revealContinue = () => {
      skipBtn.hidden = true;
      nextBtn.classList.add('is-ready');
      animateTo(nextBtn, { opacity: 1, y: 0, duration: 0.85 });
    };

    skipBtn.onclick = () => {
      if (writerHandle) writerHandle.skip();
    };

    animateTo(panel, { opacity: 1, y: 0, duration: 0.95 });

    schedule(() => {
      animateCharsIn(labelEl, {
        duration: 0.55,
        stagger: 0.032,
        yOffset: 8,
        scaleFrom: 0.92,
        blur: 4,
        shimmer: false,
      });
    }, prefersReduced() ? 10 : 260);

    schedule(() => {
      writerHandle = typeWriter(textEl, config.letter.content, 27, revealContinue, true);
    }, prefersReduced() ? 20 : 560);
  }

  // SCENE 05 — SECOND PHOTO REVEAL
  function playScene05() {
    const frame = document.getElementById('photo-frame-2');
    const plateLine = frame ? frame.querySelector('.gallery-plate-line') : null;
    const caption = document.getElementById('photo-caption-2');
    const btn = document.getElementById('scene-05-next');

    getOriginalText(caption);

    btn.classList.remove('is-ready');
    setImmediate(frame, { opacity: 0, scale: 0.95, y: 22 });
    setImmediate([caption, btn], { opacity: 0, y: 12 });
    if (plateLine) setImmediate(plateLine, { scaleX: 0, opacity: 0 });

    animateTo(frame, { opacity: 1, scale: 1, y: 0, duration: 1.15 });

    schedule(() => {
      if (plateLine) {
        animateTo(plateLine, { scaleX: 1, opacity: 1, duration: 0.75 });
      }
      // Silky word-by-word floating reveal for the second photo caption
      animateWordsIn(caption, {
        duration: 0.85,
        stagger: 0.095,
        yOffset: 14,
        blur: 5,
        onComplete: () => {
          schedule(() => {
            btn.classList.add('is-ready');
            animateTo(btn, { opacity: 1, y: 0, duration: 0.8 });
          }, prefersReduced() ? 20 : 300);
        },
      });
    }, prefersReduced() ? 20 : 580);
  }

  // SCENE 06 — NEW YEAR COUNTDOWN & CELEBRATION (2026 -> 2027)
  function playScene06() {
    const goodbye = document.getElementById('ny-goodbye');
    const hello = document.getElementById('ny-hello');
    const cdBox = document.getElementById('countdown-box');
    const hint = document.getElementById('ny-tap-hint');
    const btn = document.getElementById('scene-06-next');

    const goodbyeText = getOriginalText(goodbye);
    getOriginalText(hello);
    getOriginalText(hint);

    btn.classList.remove('is-ready');
    goodbye.textContent = '';
    setImmediate([goodbye, hello, cdBox, hint, btn], { opacity: 0, y: 14 });

    // 1. Typewriter "Goodbye 2026..."
    setImmediate(goodbye, { opacity: 1, y: 0 });
    typeWriter(goodbye, goodbyeText, 55, () => {
      schedule(() => {
        // 2. Dramatic golden character-by-character burst for "HELLO 2027!"
        animateCharsIn(hello, {
          duration: 0.78,
          stagger: 0.055,
          yOffset: 28,
          scaleFrom: 0.65,
          blur: 10,
          shimmer: true,
          onComplete: () => {
            // 3. Reveal live countdown box + animated hint + continue CTA
            animateTo(cdBox, { opacity: 1, y: 0, duration: 0.85 });
            schedule(() => {
              animateWordsIn(hint, { duration: 0.7, stagger: 0.07, yOffset: 10, blur: 4 });
              schedule(() => {
                btn.classList.add('is-ready');
                animateTo(btn, { opacity: 1, y: 0, duration: 0.8 });
              }, prefersReduced() ? 20 : 380);
            }, prefersReduced() ? 20 : 320);
          },
        });
      }, prefersReduced() ? 20 : 320);
    });
  }

  // SCENE 07 — FINAL ROMANTIC MESSAGE
  function playScene07() {
    const heading = document.getElementById('finale-heading');
    const lines = Array.from(document.querySelectorAll('#finale-lines .finale-line'));
    const divider = document.getElementById('finale-divider');
    const heart = document.getElementById('finale-heart-wrap');
    const footer = document.getElementById('finale-footer-note');
    const replay = document.getElementById('replay-btn');

    getOriginalText(heading);
    lines.forEach((l) => getOriginalText(l));
    const footerText = getOriginalText(footer);

    setImmediate([heading, ...lines, divider, heart, footer, replay], { opacity: 0, y: 16 });
    if (divider) setImmediate(divider, { scaleX: 0, opacity: 0 });
    footer.textContent = '';

    // 1. Luminous character-by-character reveal for "Happy New Year, Gihansa ❤️"
    animateCharsIn(heading, {
      duration: 0.72,
      stagger: 0.036,
      yOffset: 20,
      scaleFrom: 0.85,
      blur: 7,
      shimmer: true,
      onComplete: () => {
        // 2. Sequential word-by-word lyrical reveal for each romantic paragraph
        let chainDelay = prefersReduced() ? 20 : 220;
        lines.forEach((line, idx) => {
          const isLast = idx === lines.length - 1;
          schedule(() => {
            animateWordsIn(line, {
              duration: 0.78,
              stagger: isLast ? 0.095 : 0.065,
              yOffset: 15,
              blur: 5,
              shimmer: isLast,
            });
          }, chainDelay);
          const wordCount = getOriginalText(line).split(/\s+/).length;
          chainDelay += prefersReduced() ? 20 : Math.min(1350, 420 + wordCount * 75);
        });

        // 3. Divider expands, glowing heart blooms, typewriter footer note & Watch Again CTA
        schedule(() => {
          if (divider) animateTo(divider, { scaleX: 1, opacity: 1, duration: 0.85 });
          animateTo(heart, { opacity: 1, y: 0, duration: 0.9 });
          setImmediate(footer, { opacity: 1, y: 0 });
          typeWriter(footer, footerText, 44, () => {
            schedule(() => {
              animateTo(replay, { opacity: 1, y: 0, duration: 0.8 });
            }, prefersReduced() ? 20 : 260);
          });
        }, chainDelay + (prefersReduced() ? 20 : 200));
      },
    });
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
