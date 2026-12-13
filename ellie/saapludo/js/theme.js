/**
 * Bengali Storybook x Kawaii theme contract for Ellie's Saap Ludo (সাপ লুডো).
 * Cohesive warm cocoa outlines (#6B4539), soft Bengali pastel quilt tiles,
 * and pre-attentive high-contrast 1P & 2P character pairs.
 */

export const KAWAII_BENGAL = {
  id: 'saapludo',
  title: 'Saap Ludo',
  boardInset: '12.0%',
  boardClipRadius: 62,
  assets: {
    bg: './assets/bg.webp',
    board: './assets/board.webp',
    tiger: './assets/tiger.png',
    elephant: './assets/elephant.png',
    elephantBot: './assets/elephant-bot.png',
    redpanda: './assets/redpanda.png',
    owl: './assets/owl.png',
    icon192: './assets/icons/icon-192.png',
    icon512: './assets/icons/icon-512.png',
  },
  colors: {
    bg: '#FFF6EE',
    cream: '#FFFDF6',
    gridLine: 'rgba(107, 69, 57, 0.20)',
    outline: '#6B4539',
    accent: '#E86D88',
    accentSoft: 'rgba(232, 109, 136, 0.18)',
    glass: 'rgba(255, 252, 246, 0.78)',
    glassBorder: 'rgba(107, 69, 57, 0.14)',
    ink: '#6B4539',
    tilePalette: ['#FFFDF6', '#FFF2EA', '#FFF8E0', '#F3F9F4'],
    ladderWood: '#E9B664',
    ladderHighlight: '#FCE4A6',
    ladderOutline: '#6B4539',
    snakeColors: [
      { fill: '#7ED6A7', belly: '#E6FAEC', stripe: '#53B783', cheek: '#FF9BB2' },
      { fill: '#7ACCEB', belly: '#E7F7FE', stripe: '#4BAAD1', cheek: '#FF9EB5' },
      { fill: '#FF9D8A', belly: '#FFF0EA', stripe: '#E8735E', cheek: '#FF7EA1' },
      { fill: '#B59CEB', belly: '#F3EEFD', stripe: '#8F72CF', cheek: '#FFA3BE' },
    ],
  },
  pairs: {
    bot: {
      p1: {
        id: 'tiger',
        src: './assets/tiger.png',
        label: 'Bengal Tiger',
        color: '#F58220',
        soft: 'rgba(245, 130, 32, 0.28)',
      },
      p2: {
        id: 'elephant',
        src: './assets/elephant.png',
        botSrc: './assets/elephant-bot.png',
        label: 'Baby Elephant',
        color: '#38B6E8',
        soft: 'rgba(56, 182, 232, 0.28)',
      },
    },
    human: {
      p1: {
        id: 'redpanda',
        src: './assets/redpanda.png',
        label: 'Red Panda',
        color: '#EE5D96',
        soft: 'rgba(238, 93, 150, 0.28)',
      },
      p2: {
        id: 'owl',
        src: './assets/owl.png',
        label: 'Bengal Owl',
        color: '#8C73D9',
        soft: 'rgba(140, 115, 217, 0.28)',
      },
    },
  },
};

export default KAWAII_BENGAL;
