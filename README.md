# A Little Surprise For You ❤️

A romantic, cinematic New Year 2027 surprise website dedicated to **Gihansa** — featuring 7 interactive scenes, GSAP choreography, lightweight Canvas particle effects (heart formation, floating rose petals, champagne-gold & heart-shaped fireworks), a live New Year 2027 countdown, and an original mastered romantic instrumental soundtrack (*"A Dream Called Gihansa"*).

## Project Structure

```text
├── index.html                        # 7-scene cinematic web experience
├── public/
│   ├── images/
│   │   ├── photo1.jpg                # Place your 1st real photograph here
│   │   └── photo2.jpg                # Place your 2nd real photograph here
│   └── audio/
│       └── background-music.mp3      # Original mastered instrumental ("A Dream Called Gihansa")
├── src/
│   ├── css/
│   │   ├── style.css                 # Deep burgundy, rose-pink & champagne-gold visual system
│   │   └── responsive.css            # Mobile-first breakpoints & prefers-reduced-motion support
│   └── js/
│       ├── config.js                 # Central editable configuration (name, letter, captions, paths)
│       ├── music.js                  # Smooth fade-in/out audio controller with session memory
│       ├── particles.js              # Device-aware Canvas engines (ambient, heart, petals, fireworks)
│       ├── animations.js             # GSAP 3 scene transitions & typewriter choreography
│       └── main.js                   # Scene orchestration, real 2027 countdown & photo fallbacks
├── audio/
│   ├── a-dream-called-gihansa.mid    # Original multi-track instrumental MIDI score
│   └── movements.json                # Composition movement metadata
└── scripts/
    └── compose_music.py              # Reproducible MIDI synthesis & studio mastering pipeline
```

## How to Run Locally

Because browsers restrict certain features over `file://`, serve the project with any lightweight local HTTP server:

```bash
# Using Python 3
python3 -m http.server 8080

# Or using Node.js
npx serve .
```

Then open `http://localhost:8080` in your browser.

## Where to Place Your Photographs

Drop your two real photographs directly into `public/images/` with these exact filenames:

- `public/images/photo1.jpg` — Displayed in **Scene 03** (*"One special moment..."*)
- `public/images/photo2.jpg` — Displayed in **Scene 05** (*"Another little memory to keep close to my heart."*)

Original aspect ratios are preserved automatically without stretching or cropping. If either photo is not placed yet, a clean temporary frame is shown automatically so the website remains completely functional.

## Background Music

An original, royalty-free romantic cinematic instrumental (*"A Dream Called Gihansa"* — piano, music box, nylon acoustic guitar, warm orchestral strings, and ambient pads, 100% instrumental) is already included at:

- `public/audio/background-music.mp3`

You can replace it anytime with another `.mp3` at the same path. Playback begins only after clicking **OPEN YOUR SURPRISE**, fades in smoothly, remembers mute/play state for the session, and gracefully degrades if the file is removed.

## How to Edit the Personal Message or Recipient Name

Open [`src/js/config.js`](src/js/config.js) and edit the `SURPRISE_CONFIG` object:

- Change `recipientName` (currently `'Gihansa'`) to update Scenes 01, 04, and 07 automatically.
- Edit `letter.content` to customize the handwritten love letter in Scene 04.
- Edit `photos.first.caption`, `photos.second.caption`, or `finale.paragraphs` as desired.