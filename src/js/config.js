/**
 * ============================================================================
 * A LITTLE SURPRISE FOR YOU — CENTRAL CONFIGURATION
 * ============================================================================
 * Edit the recipient name, personal love letter, captions, photos, or audio
 * path right here without touching any other file.
 */
window.SURPRISE_CONFIG = (() => {
  const recipientName = 'Gihansa';

  return {
    recipientName,
    siteTitle: 'A Little Surprise For You ❤️',

    // Real New Year 2027 target date (local midnight: January 1, 2027)
    newYearTarget: '2027-01-01T00:00:00',

    // Local background music (already populated with the original instrumental)
    audio: {
      src: 'public/audio/background-music.mp3',
      maxVolume: 0.72,
      fadeInMs: 2400,
      fadeOutMs: 650,
    },

    // Place your two real photographs at these exact paths
    photos: {
      first: {
        src: 'public/images/photo1.jpg',
        alt: 'First cherished photograph',
        caption: 'One special moment...',
      },
      second: {
        src: 'public/images/photo2.jpg',
        alt: 'Second cherished photograph',
        caption: 'Another little memory to keep close to my heart.',
      },
    },

    // Scene 01 — Mysterious Intro copy
    intro: {
      line1: `Hey ${recipientName}...`,
      line2: 'I made something special for you.',
      title: 'A Little Surprise For You',
      buttonLabel: 'OPEN YOUR SURPRISE',
    },

    // Scene 02 — Cinematic Heart Reveal copy
    heartReveal: {
      line1: 'Before this new year begins...',
      line2: "There's something I want you to know.",
    },

    // Scene 04 — Editable Personal Love Letter
    letter: {
      label: 'A Letter For You',
      content: `Dear ${recipientName},

Before the year comes to an end, I just want to remind you how special you are.

Thank you for being a beautiful part of my life.

I hope this new year brings you endless happiness, beautiful moments, new opportunities, and everything your heart wishes for.

No matter what happens, I hope we continue creating memories worth remembering.

You deserve all the happiness in the world.

With love,
Someone who thinks you're special ❤️`,
    },

    // Scene 06 — New Year Celebration copy
    celebration: {
      goodbye: 'Goodbye 2026...',
      hello: 'HELLO 2027!',
      arrivedText: 'Welcome to 2027 — a brand new chapter begins.',
    },

    // Scene 07 — Final Romantic Message
    finale: {
      heading: `Happy New Year, ${recipientName}`,
      paragraphs: [
        'May this new year bring you more smiles, more happiness, and countless beautiful moments.',
        'And I hope I get to be part of some of those moments too.',
        "Here's to another year of beautiful memories.",
        'You are special. Always remember that. ❤️',
      ],
      footer: 'Made with ❤️, just for you.',
    },
  };
})();
