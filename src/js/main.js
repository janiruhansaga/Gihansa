/**
 * Main Application Orchestrator — A Little Surprise For You (2027)
 * Connects configuration, 7 scenes, photo fallbacks, real New Year 2027 countdown,
 * Canvas particle engines, GSAP choreography, and smooth background music.
 */
(() => {
  'use strict';

  const CONFIG = window.SURPRISE_CONFIG;
  const TOTAL_SCENES = 7;

  let currentScene = 0; // 1-indexed once started
  let isTransitioning = false;
  let countdownTimer = null;

  // DOM References
  const sceneEls = Array.from({ length: TOTAL_SCENES }, (_, i) =>
    document.getElementById(`scene-0${i + 1}`)
  );
  const sceneNav = document.getElementById('scene-nav');
  const sceneDots = Array.from(document.querySelectorAll('.scene-dot'));
  const openSurpriseBtn = document.getElementById('open-surprise-btn');
  const replayBtn = document.getElementById('replay-btn');

  // Particle Engines
  const ambientEngine = new window.ParticleSystem.AmbientParticles(
    document.getElementById('ambient-canvas')
  );
  const heartEngine = new window.ParticleSystem.HeartFormation(
    document.getElementById('heart-canvas')
  );
  const petalsEngine = new window.ParticleSystem.RosePetals(
    document.getElementById('petals-canvas')
  );
  const fireworksEngine = new window.ParticleSystem.FireworksShow(
    document.getElementById('fireworks-canvas')
  );

  // Music Controller
  const music = new window.MusicController(
    document.getElementById('bg-music'),
    document.getElementById('music-toggle'),
    document.getElementById('music-toggle-label'),
    CONFIG.audio
  );

  /* ------------------------------------------------------------------------
     1. Hydrate Configurable Copy & Photo Slots
     ------------------------------------------------------------------------ */
  function hydrateContent() {
    document.title = CONFIG.siteTitle;

    // Scene 01
    document.getElementById('intro-title').innerHTML =
      `${CONFIG.intro.title} <span class="heart-accent" aria-hidden="true">&#10084;&#65039;</span>`;
    document.getElementById('open-surprise-label').textContent = CONFIG.intro.buttonLabel;

    // Scene 02
    document.getElementById('heart-line-1').textContent = CONFIG.heartReveal.line1;
    document.getElementById('heart-line-2').textContent = CONFIG.heartReveal.line2;

    // Scene 03 & 05 Photos (graceful fallback if real photos aren't placed yet)
    setupPhotoSlot(
      document.getElementById('photo-img-1'),
      document.getElementById('photo-placeholder-1'),
      document.getElementById('photo-caption-1'),
      CONFIG.photos.first
    );
    setupPhotoSlot(
      document.getElementById('photo-img-2'),
      document.getElementById('photo-placeholder-2'),
      document.getElementById('photo-caption-2'),
      CONFIG.photos.second
    );

    // Scene 04
    document.getElementById('letter-label').textContent = CONFIG.letter.label;

    // Scene 06
    document.getElementById('ny-goodbye').textContent = CONFIG.celebration.goodbye;
    document.getElementById('ny-hello').textContent = CONFIG.celebration.hello;

    // Scene 07
    document.getElementById('finale-heading').innerHTML =
      `${CONFIG.finale.heading} <span class="heart-accent" aria-hidden="true">&#10084;&#65039;</span>`;

    const finaleLinesEl = document.getElementById('finale-lines');
    finaleLinesEl.innerHTML = '';
    CONFIG.finale.paragraphs.forEach((text, idx) => {
      const p = document.createElement('p');
      p.className = idx === CONFIG.finale.paragraphs.length - 1
        ? 'finale-line is-emphasis'
        : 'finale-line';
      p.textContent = text;
      finaleLinesEl.appendChild(p);
    });
    document.getElementById('finale-footer-note').textContent = CONFIG.finale.footer;
  }

  /**
   * Loads the user's real photograph if present; if missing, cleanly reveals
   * a refined temporary placeholder without generating fake couple images.
   */
  function setupPhotoSlot(imgEl, placeholderEl, captionEl, photoConfig) {
    captionEl.textContent = photoConfig.caption;
    imgEl.alt = photoConfig.alt;

    const showFallback = () => {
      imgEl.classList.add('is-missing');
      imgEl.classList.remove('is-loaded');
      placeholderEl.hidden = false;
    };

    const showRealPhoto = () => {
      if (imgEl.naturalWidth > 0) {
        imgEl.classList.remove('is-missing');
        imgEl.classList.add('is-loaded');
        placeholderEl.hidden = true;
      } else {
        showFallback();
      }
    };

    imgEl.addEventListener('load', showRealPhoto);
    imgEl.addEventListener('error', showFallback);
    imgEl.src = photoConfig.src;

    if (imgEl.complete) {
      if (imgEl.naturalWidth > 0) showRealPhoto();
      else showFallback();
    }
  }

  /* ------------------------------------------------------------------------
     2. Real-Time New Year 2027 Countdown (Accurate Target: Jan 1, 2027)
     ------------------------------------------------------------------------ */
  function startCountdown() {
    stopCountdown();
    const targetMs = new Date(CONFIG.newYearTarget).getTime();
    const cdBox = document.getElementById('countdown-box');
    const daysEl = document.getElementById('cd-days');
    const hoursEl = document.getElementById('cd-hours');
    const minsEl = document.getElementById('cd-mins');
    const secsEl = document.getElementById('cd-secs');
    const arrivedNote = document.getElementById('ny-celebrated-note');
    const gridEl = document.getElementById('cd-grid');

    const pad = (n) => String(n).padStart(2, '0');

    const update = () => {
      const diff = targetMs - Date.now();
      if (diff <= 0) {
        // Target date reached or passed — celebrate 2027 cleanly!
        gridEl.hidden = true;
        arrivedNote.hidden = false;
        arrivedNote.textContent = CONFIG.celebration.arrivedText;
        stopCountdown();
        return;
      }

      gridEl.hidden = false;
      arrivedNote.hidden = true;

      const totalSec = Math.floor(diff / 1000);
      const days = Math.floor(totalSec / 86400);
      const hours = Math.floor((totalSec % 86400) / 3600);
      const mins = Math.floor((totalSec % 3600) / 60);
      const secs = totalSec % 60;

      daysEl.textContent = pad(days);
      hoursEl.textContent = pad(hours);
      minsEl.textContent = pad(mins);
      secsEl.textContent = pad(secs);
    };

    update();
    if (cdBox) {
      countdownTimer = setInterval(update, 1000);
    }
  }

  function stopCountdown() {
    if (countdownTimer) {
      clearInterval(countdownTimer);
      countdownTimer = null;
    }
  }

  /* ------------------------------------------------------------------------
     3. Scene Lifecycle & Transitions
     ------------------------------------------------------------------------ */
  function stopSceneSpecificEffects() {
    heartEngine.stop();
    petalsEngine.stop();
    fireworksEngine.stop();
    stopCountdown();
  }

  function updateNavDots(sceneNumber) {
    sceneNav.classList.toggle('is-visible', sceneNumber > 1);
    sceneDots.forEach((dot, idx) => {
      const active = idx + 1 === sceneNumber;
      dot.classList.toggle('is-active', active);
      dot.setAttribute('aria-current', active ? 'step' : 'false');
    });
  }

  function goToScene(sceneNumber) {
    if (sceneNumber < 1 || sceneNumber > TOTAL_SCENES) return;
    if (isTransitioning || sceneNumber === currentScene) return;

    isTransitioning = true;
    const fromEl = currentScene > 0 ? sceneEls[currentScene - 1] : null;
    const toEl = sceneEls[sceneNumber - 1];

    stopSceneSpecificEffects();
    currentScene = sceneNumber;
    updateNavDots(sceneNumber);

    window.SceneAnimations.transitionScenes(fromEl, toEl, () => {
      isTransitioning = false;

      switch (sceneNumber) {
        case 1:
          window.SceneAnimations.playScene01(CONFIG);
          break;
        case 2:
          heartEngine.start();
          window.SceneAnimations.playScene02();
          break;
        case 3:
          window.SceneAnimations.playScene03();
          break;
        case 4:
          window.SceneAnimations.playScene04(CONFIG);
          break;
        case 5:
          petalsEngine.start();
          window.SceneAnimations.playScene05();
          break;
        case 6:
          startCountdown();
          fireworksEngine.start();
          window.SceneAnimations.playScene06();
          break;
        case 7:
          window.SceneAnimations.playScene07();
          break;
        default:
          break;
      }
    });
  }

  /* ------------------------------------------------------------------------
     4. Interactive Bindings
     ------------------------------------------------------------------------ */
  function bindInteractions() {
    // Scene 01 primary CTA — heart particle burst + start music fade-in + advance
    openSurpriseBtn.addEventListener('click', (e) => {
      const rect = openSurpriseBtn.getBoundingClientRect();
      const cx = e.clientX || rect.left + rect.width / 2;
      const cy = e.clientY || rect.top + rect.height / 2;
      ambientEngine.burstHearts(cx, cy);
      music.startOnFirstInteraction();
      setTimeout(() => goToScene(2), 280);
    });

    // Scene Continue Buttons (Scenes 02 -> 07)
    document.querySelectorAll('[data-next-scene]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const next = Number(btn.getAttribute('data-next-scene'));
        if (next) goToScene(next);
      });
    });

    // Scene Progress Navigation Dots
    sceneDots.forEach((dot) => {
      dot.addEventListener('click', () => {
        const target = Number(dot.getAttribute('data-scene'));
        if (target) goToScene(target);
      });
    });

    // Replay Experience Button (Scene 07)
    replayBtn.addEventListener('click', () => {
      goToScene(1);
    });

    // Scene 05 subtle parallax movement on desktop pointer hover
    const scene05 = document.getElementById('scene-05');
    const galleryFrame = document.getElementById('photo-frame-2');
    const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!reduced && scene05 && galleryFrame) {
      scene05.addEventListener('pointermove', (e) => {
        if (currentScene !== 5 || e.pointerType === 'touch') return;
        const nx = (e.clientX / window.innerWidth - 0.5) * 2;
        const ny = (e.clientY / window.innerHeight - 0.5) * 2;
        galleryFrame.style.transform =
          `rotateY(${(nx * 4.5).toFixed(2)}deg) rotateX(${(-ny * 4.5).toFixed(2)}deg) translate3d(${(nx * 6).toFixed(1)}px, ${(ny * 6).toFixed(1)}px, 0)`;
      });
      scene05.addEventListener('pointerleave', () => {
        galleryFrame.style.transform = 'rotateY(0deg) rotateX(0deg) translate3d(0, 0, 0)';
      });
    }

    // Scene 06 tap/click anywhere to launch extra celebratory firework!
    const scene06 = document.getElementById('scene-06');
    scene06.addEventListener('click', (e) => {
      if (currentScene !== 6 || e.target.closest('button')) return;
      fireworksEngine.launchAt(e.clientX, e.clientY, Math.random() > 0.45);
    });

    // Keyboard navigation convenience (after opening surprise)
    window.addEventListener('keydown', (e) => {
      if (currentScene <= 1 || isTransitioning) return;
      if (e.key === 'ArrowRight' && currentScene < TOTAL_SCENES) {
        goToScene(currentScene + 1);
      } else if (e.key === 'ArrowLeft' && currentScene > 1) {
        goToScene(currentScene - 1);
      }
    });
  }

  /* ------------------------------------------------------------------------
     5. Boot Sequence (Autoplay if allowed, else Velvet Sound Curtain -> Synced Start)
     ------------------------------------------------------------------------ */
  function showSoundCurtainAndWait() {
    const curtain = document.getElementById('sound-curtain');
    const dedication = document.getElementById('curtain-dedication');
    if (dedication) dedication.textContent = `For ${CONFIG.recipientName}`;

    if (!curtain) {
      goToScene(1);
      return;
    }

    curtain.hidden = false;
    requestAnimationFrame(() => curtain.classList.add('is-visible'));

    let dismissed = false;
    const enterExperience = (e) => {
      if (dismissed) return;
      dismissed = true;

      // Start music synchronously inside the tap/click gesture!
      music.startOnFirstInteraction();

      const cx = (e && e.clientX) || window.innerWidth / 2;
      const cy = (e && e.clientY) || window.innerHeight / 2;
      ambientEngine.burstHearts(cx, cy);

      curtain.classList.remove('is-visible');
      setTimeout(() => {
        curtain.hidden = true;
        goToScene(1);
      }, 420);
    };

    curtain.addEventListener('click', enterExperience, { once: true });
    curtain.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        enterExperience(e);
      }
    });
  }

  hydrateContent();
  bindInteractions();
  ambientEngine.start();

  music.tryAutoplay().then((started) => {
    if (started) {
      goToScene(1);
    } else {
      showSoundCurtainAndWait();
    }
  });
})();
