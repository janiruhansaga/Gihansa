/**
 * Smooth Background Music Controller
 * - Attempts true unmuted autoplay immediately on page load (returns Promise<boolean>)
 * - Prevents duplicate play() calls across touchstart/pointerdown/click (no AbortError!)
 * - Synchronous playNow() for instant iOS Safari / Android Chrome gesture unlock
 * - Smooth volume fade-in & fade-out via requestAnimationFrame
 * - Remembers manual play/pause preference during the current session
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
      this.isStarting = false;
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
        this.isStarting = false;
        this._removeUnlockListeners();
        this._syncUI();
      });

      this.audio.addEventListener('pause', () => {
        if (!this.fadeRaf) {
          this.isPlaying = false;
          this.isStarting = false;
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
      this.isStarting = false;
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
          // iOS Safari volume is read-only — safe to ignore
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
        if (this.toggleBtn && e.target && this.toggleBtn.contains(e.target)) return;
        if (this.userPaused || this.isPlaying || this.isStarting) return;
        this.play(false);
      };

      // Use click + touchend + keydown (never overlapping pointerdown+click simultaneously)
      ['click', 'touchend', 'keydown'].forEach((evt) => {
        window.addEventListener(evt, this.unlockBound, { capture: true, passive: true });
      });
    }

    _removeUnlockListeners() {
      if (!this.unlockBound) return;
      ['click', 'touchend', 'keydown'].forEach((evt) => {
        window.removeEventListener(evt, this.unlockBound, { capture: true });
      });
      this.unlockBound = null;
    }

    /**
     * Attempts immediate unmuted autoplay on page load.
     * Resolves true if audio started (or user intentionally paused earlier),
     * or false if browser autoplay policy requires a tap first.
     */
    tryAutoplay() {
      if (!this.available || this.userPaused) {
        return Promise.resolve(true);
      }
      return this.play(false);
    }

    /**
     * Called synchronously inside a user tap/click handler (sound curtain or Open button).
     */
    startOnFirstInteraction() {
      if (!this.available || this.userPaused || this.isPlaying || this.isStarting) return;
      this.play(false);
    }

    play(savePreference = true) {
      if (!this.available || !this.audio) return Promise.resolve(false);
      if (this.isPlaying) return Promise.resolve(true);
      if (this.isStarting) return Promise.resolve(false);

      this.isStarting = true;
      this._cancelFade();

      if (savePreference) {
        this.userPaused = false;
        sessionStorage.setItem(SESSION_KEY, 'playing');
      }

      const targetVol = this.config.maxVolume || 0.9;
      try {
        this.audio.muted = false;
        this.audio.volume = 0.12;
      } catch (_err) {
        // Ignore on iOS Safari
      }

      const playPromise = this.audio.play();
      if (playPromise && typeof playPromise.then === 'function') {
        return playPromise
          .then(() => {
            this.isStarting = false;
            this.isPlaying = true;
            this._removeUnlockListeners();
            this._syncUI();
            this._fadeVolume(0.12, targetVol, this.config.fadeInMs || 1400);
            return true;
          })
          .catch(() => {
            this.isStarting = false;
            this.isPlaying = false;
            this._syncUI();
            if (!this.userPaused) this._attachUnlockListeners();
            return false;
          });
      }

      this.isStarting = false;
      this.isPlaying = true;
      this._removeUnlockListeners();
      this._syncUI();
      this._fadeVolume(0.12, targetVol, this.config.fadeInMs || 1400);
      return Promise.resolve(true);
    }

    pause(savePreference = true) {
      if (!this.available || !this.audio) return;
      this._removeUnlockListeners();
      const currentVol = this.audio.volume || (this.config.maxVolume || 0.9);
      this.isPlaying = false;
      this.isStarting = false;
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
