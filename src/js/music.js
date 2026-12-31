/**
 * Smooth Background Music Controller
 * - Attempts autoplay immediately on page load (unless paused earlier in session)
 * - If browser autoplay policy blocks initial audio, unlocks synchronously on the
 *   VERY FIRST tap, click, or keypress anywhere on the screen (iOS & Android safe!)
 * - Smooth volume fade-in & fade-out via requestAnimationFrame
 * - Remembers user's manual play/pause toggle during the current session
 * - Gracefully handles missing audio files without breaking the website
 */
window.MusicController = (() => {
  const SESSION_KEY = 'surprise_2027_music_pref';

  class Controller {
    constructor(audioEl, toggleBtn, labelEl, config) {
      this.audio = audioEl;
      this.toggleBtn = toggleBtn;
      this.labelEl = labelEl;
      this.config = config;

      this.available = true;
      this.isPlaying = false;
      this.userPaused = sessionStorage.getItem(SESSION_KEY) === 'paused';
      this.fadeRaf = null;
      this.unlockBound = null;

      this._init();
    }

    _init() {
      if (!this.audio) {
        this._markUnavailable();
        return;
      }

      if (!this.audio.getAttribute('src') && this.config.src) {
        this.audio.src = this.config.src;
      }
      this.audio.loop = true;
      this.audio.preload = 'auto';

      this.audio.addEventListener('error', () => {
        const err = this.audio.error;
        if (err && (err.code === MediaError.MEDIA_ERR_SRC_NOT_SUPPORTED || err.code === MediaError.MEDIA_ERR_NETWORK)) {
          this._markUnavailable();
        }
      });

      this.audio.addEventListener('canplay', () => {
        this.available = true;
        if (this.toggleBtn) this.toggleBtn.classList.remove('is-unavailable');
      });

      this.audio.addEventListener('playing', () => {
        this.isPlaying = true;
        this._removeUnlockListeners();
        this._syncUI();
      });

      this.audio.addEventListener('pause', () => {
        if (!this.fadeRaf) {
          this.isPlaying = false;
          this._syncUI();
        }
      });

      if (this.toggleBtn) {
        this.toggleBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          if (!this.available) return;
          if (this.isPlaying) {
            this.pause(true);
          } else {
            this.play(true);
          }
        });
      }

      this._syncUI();
    }

    _markUnavailable() {
      this.available = false;
      this.isPlaying = false;
      this._removeUnlockListeners();
      if (this.toggleBtn) {
        this.toggleBtn.classList.remove('is-playing');
        this.toggleBtn.classList.add('is-unavailable');
        this.toggleBtn.setAttribute('aria-pressed', 'false');
        this.toggleBtn.title = 'Add public/audio/background-music.mp3 to enable music';
      }
      if (this.labelEl) {
        this.labelEl.textContent = 'No Audio';
      }
    }

    _cancelFade() {
      if (this.fadeRaf) {
        cancelAnimationFrame(this.fadeRaf);
        this.fadeRaf = null;
      }
    }

    _fadeVolume(from, to, durationMs, onComplete) {
      this._cancelFade();
      const start = performance.now();
      const dur = Math.max(120, durationMs);

      const step = (now) => {
        const progress = Math.min(1, (now - start) / dur);
        const eased = 1 - Math.pow(1 - progress, 3);
        try {
          this.audio.volume = Math.max(0, Math.min(1, from + (to - from) * eased));
        } catch (_err) {
          // Read-only volume on iOS Safari — safe to ignore
        }

        if (progress < 1) {
          this.fadeRaf = requestAnimationFrame(step);
        } else {
          this.fadeRaf = null;
          if (typeof onComplete === 'function') onComplete();
        }
      };

      this.fadeRaf = requestAnimationFrame(step);
    }

    _syncUI() {
      if (!this.toggleBtn || !this.available) return;
      this.toggleBtn.classList.toggle('is-playing', this.isPlaying);
      this.toggleBtn.setAttribute('aria-pressed', String(this.isPlaying));
      if (this.labelEl) {
        this.labelEl.textContent = this.isPlaying ? 'Music On' : 'Music Off';
      }
    }

    _attachUnlockListeners() {
      if (this.unlockBound || this.userPaused || !this.available) return;
      this.unlockBound = (e) => {
        // Ignore clicks directly on the music toggle button (handled separately)
        if (this.toggleBtn && e.target && this.toggleBtn.contains(e.target)) return;
        if (this.userPaused || this.isPlaying) {
          this._removeUnlockListeners();
          return;
        }
        // Call play() synchronously inside the user gesture for iOS Safari / Chrome
        this.play(false);
      };

      ['pointerdown', 'touchstart', 'click', 'keydown'].forEach((evt) => {
        window.addEventListener(evt, this.unlockBound, { capture: true, passive: true });
      });
    }

    _removeUnlockListeners() {
      if (!this.unlockBound) return;
      ['pointerdown', 'touchstart', 'click', 'keydown'].forEach((evt) => {
        window.removeEventListener(evt, this.unlockBound, { capture: true });
      });
      this.unlockBound = null;
    }

    /**
     * Attempts immediate autoplay on load; if the browser requires a user gesture,
     * attaches instant first-touch/click unlock listeners automatically.
     */
    tryAutoplay() {
      if (!this.available || this.userPaused) return;
      this._attachUnlockListeners();
      this.play(false);
    }

    /**
     * Called synchronously on clicking "OPEN YOUR SURPRISE".
     */
    startOnFirstInteraction() {
      if (!this.available || this.userPaused || this.isPlaying) return;
      this.play(false);
    }

    play(savePreference = true) {
      if (!this.available || !this.audio) return;
      this._cancelFade();

      if (savePreference) {
        this.userPaused = false;
        sessionStorage.setItem(SESSION_KEY, 'playing');
      }

      const targetVol = this.config.maxVolume || 0.9;
      try {
        this.audio.muted = false;
        // Start slightly above 0 so audio is immediately heard and fades smoothly up
        this.audio.volume = 0.08;
      } catch (_err) {
        // Ignore on iOS Safari
      }

      const playPromise = this.audio.play();
      if (playPromise && typeof playPromise.then === 'function') {
        playPromise
          .then(() => {
            this.isPlaying = true;
            this._removeUnlockListeners();
            this._syncUI();
            this._fadeVolume(0.08, targetVol, this.config.fadeInMs || 1400);
          })
          .catch(() => {
            // Browser blocked autoplay until first user gesture
            this.isPlaying = false;
            this._syncUI();
            if (!this.userPaused) this._attachUnlockListeners();
          });
      } else {
        this.isPlaying = true;
        this._removeUnlockListeners();
        this._syncUI();
        this._fadeVolume(0.08, targetVol, this.config.fadeInMs || 1400);
      }
    }

    pause(savePreference = true) {
      if (!this.available || !this.audio) return;
      this._removeUnlockListeners();
      const currentVol = this.audio.volume || (this.config.maxVolume || 0.9);
      this.isPlaying = false;
      if (savePreference) {
        this.userPaused = true;
        sessionStorage.setItem(SESSION_KEY, 'paused');
      }
      this._syncUI();

      this._fadeVolume(currentVol, 0, this.config.fadeOutMs || 550, () => {
        this.audio.pause();
      });
    }
  }

  return Controller;
})();
