/**
 * Bengali Storybook x Kawaii theme contract for Ellie's Ludo (লুডো).
 * Twin sibling to Saap Ludo: warm cocoa outlines (#6B4539), warm cream board
 * interior (#FFFDF7), and four pre-attentive high-contrast Bengali kawaii players.
 *
 * Note: `boardClipRadius` is in the 1500x1500 Ludo board SVG coordinate space.
 */

export const LUDO_THEME = {
  id: 'ludo',
  title: 'Ludo',
  boardInset: '11.7%',
  boardClipRadius: 94,
  assets: {
    bg: './assets/bg.webp',
    board: './assets/board.webp',
    redpanda: './assets/redpanda.png',
    parrot: './assets/parrot.png',
    tiger: './assets/tiger.png',
    elephant: './assets/elephant.png',
    elephantBot: './assets/elephant-bot.png',
    icon192: './assets/icons/icon-192.png',
    icon512: './assets/icons/icon-512.png',
  },
  colors: {
    bg: '#FFF6EE',
    cream: '#FFFDF7',
    gridLine: 'rgba(107, 69, 57, 0.22)',
    outline: '#6B4539',
    starGold: '#F5B82E',
    glass: 'rgba(255, 252, 246, 0.80)',
    glassBorder: 'rgba(107, 69, 57, 0.14)',
    ink: '#6B4539',
  },
  players: {
    red: {
      id: 'red',
      corner: 'bl',
      charId: 'redpanda',
      src: './assets/redpanda.png',
      label: 'Red Panda',
      color: '#EE5275',
      light: '#FFE4EC',
      soft: 'rgba(238, 82, 117, 0.28)',
      dark: '#B92C4E',
    },
    green: {
      id: 'green',
      corner: 'tl',
      charId: 'parrot',
      src: './assets/parrot.png',
      label: 'Bengal Parakeet',
      color: '#2EB872',
      light: '#DCF7E8',
      soft: 'rgba(46, 184, 114, 0.28)',
      dark: '#1B7D4B',
    },
    blue: {
      id: 'blue',
      corner: 'tr',
      charId: 'elephant',
      src: './assets/elephant.png',
      botSrc: './assets/elephant-bot.png',
      label: 'Baby Elephant',
      color: '#35A7E8',
      light: '#DDF2FD',
      soft: 'rgba(53, 167, 232, 0.28)',
      dark: '#1A6FA3',
    },
    yellow: {
      id: 'yellow',
      corner: 'br',
      charId: 'tiger',
      src: './assets/tiger.png',
      label: 'Bengal Tiger',
      color: '#F59E22',
      light: '#FFF2D6',
      soft: 'rgba(245, 158, 34, 0.28)',
      dark: '#B86A08',
    },
  },
};

export default LUDO_THEME;
