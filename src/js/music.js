/**
 * Smooth Background Music Controller
 * - Never forces autoplay before user interaction
 * - Smooth volume fade-in & fade-out via requestAnimationFrame
 * - Remembers mute/play preference in sessionStorage
 * - Gracefully handles missing audio files without breaking the experience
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
      this.fadeRaf = null;

      this._init();
    }

    _init() {
      if (!this.audio) {
        this._markUnavailable();
        return;
      }

      this.audio.src = this.config.src;
      this.audio.loop = true;
      this.audio.volume = 0;

      this.audio.addEventListener('error', () => {
        this._markUnavailable();
      });

      this.audio.addEventListener('canplay', () => {
        this.available = true;
        if (this.toggleBtn) {
          this.toggleBtn.classList.remove('is-unavailable');
        }
      });

      if (this.toggleBtn) {
        this.toggleBtn.addEventListener('click', () => {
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
        // Smooth ease-out curve
        const eased = 1 - Math.pow(1 - progress, 3);
        this.audio.volume = Math.max(0, Math.min(1, from + (to - from) * eased));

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

    /**
     * Triggered once when visitor clicks "OPEN YOUR SURPRISE"
     * Respects session preference if user explicitly paused earlier.
     */
    startOnFirstInteraction() {
      if (!this.available) return;
      const savedPref = sessionStorage.getItem(SESSION_KEY);
      if (savedPref === 'paused') return;
      this.play(false);
    }

    async play(savePreference = true) {
      if (!this.available || !this.audio) return;
      this._cancelFade();
      this.audio.volume = 0;

      try {
        await this.audio.play();
        this.isPlaying = true;
        if (savePreference) sessionStorage.setItem(SESSION_KEY, 'playing');
        this._syncUI();
        this._fadeVolume(0, this.config.maxVolume || 0.72, this.config.fadeInMs || 2400);
      } catch (_err) {
        // Browser blocked or audio missing — remain graceful & functional
        this.isPlaying = false;
        this._syncUI();
      }
    }

    pause(savePreference = true) {
      if (!this.available || !this.audio) return;
      const currentVol = this.audio.volume;
      this.isPlaying = false;
      if (savePreference) sessionStorage.setItem(SESSION_KEY, 'paused');
      this._syncUI();

      this._fadeVolume(currentVol, 0, this.config.fadeOutMs || 600, () => {
        this.audio.pause();
      });
    }
  }

  return Controller;
})();
