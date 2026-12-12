/**
 * Theme palettes, asset manifest, opponents, modes, and EN/FR localization
 * for Ellie's Storybook Tic-Tac-Toe Toybox.
 */

export const ELLIE_AVATAR = './assets/characters/ellie-unicorn.png';

export const APP_ICONS = {
  192: './assets/icons/icon-192.png',
  512: './assets/icons/icon-512.png',
};

export const THEMES = [
  {
    id: 'garden',
    name: {
      en: 'Magical Garden',
      fr: 'Jardin Magique',
    },
    emoji: '🌸',
    bgImage: './assets/boards/garden-bg.webp',
    boardImage: './assets/boards/garden-board.webp',
    colors: {
      bg: '#F8F2E7',
      surface: 'rgba(255, 250, 244, 0.88)',
      gridLine: 'rgba(138, 114, 92, 0.36)',
      accent: '#E86CA0',
      accentSoft: '#FDE2EE',
      p1: '#F06AA8',
      p2: '#4CA98C',
      winLine: '#FF6BA9',
      shimmer: 'rgba(255, 206, 102, 0.56)',
      text: '#4A3540',
      ink: '#382630',
    },
    p1Token: {
      src: './assets/tokens/garden-p1.png',
      alt: {
        en: 'Cotton-Candy Unicorn',
        fr: 'Licorne Barbe à Papa',
      },
    },
    p2Token: {
      src: './assets/tokens/garden-p2.png',
      alt: {
        en: 'Gentle Garden Bunny',
        fr: 'Petit Lapin du Jardin',
      },
    },
    particleStyle: 'petals',
  },
  {
    id: 'teaparty',
    name: {
      en: 'Unicorn Tea Party',
      fr: 'Goûter Licorne',
    },
    emoji: '🦄',
    bgImage: './assets/boards/teaparty-bg.webp',
    boardImage: './assets/boards/teaparty-board.webp',
    colors: {
      bg: '#FBF0F8',
      surface: 'rgba(255, 248, 253, 0.88)',
      gridLine: 'rgba(176, 134, 178, 0.36)',
      accent: '#D46BC8',
      accentSoft: '#F7E3FA',
      p1: '#EC6BB8',
      p2: '#E5A83B',
      winLine: '#F5B63B',
      shimmer: 'rgba(247, 198, 92, 0.56)',
      text: '#4B3052',
      ink: '#3A2242',
    },
    p1Token: {
      src: './assets/tokens/teaparty-p1.png',
      alt: {
        en: 'Pastel Cupcake Unicorn',
        fr: 'Licorne Cupcake',
      },
    },
    p2Token: {
      src: './assets/tokens/teaparty-p2.png',
      alt: {
        en: 'Golden Star Teacup',
        fr: 'Tasse Étoile Dorée',
      },
    },
    particleStyle: 'stars',
  },
  {
    id: 'coloring',
    name: {
      en: 'Coloring Book',
      fr: 'Cahier de Coloriage',
    },
    emoji: '🎨',
    bgImage: './assets/boards/coloring-bg.webp',
    boardImage: './assets/boards/coloring-board.webp',
    colors: {
      bg: '#FAF5EA',
      surface: 'rgba(255, 252, 245, 0.92)',
      gridLine: 'rgba(72, 62, 56, 0.34)',
      accent: '#E85C8A',
      accentSoft: '#FCE4ED',
      p1: '#EC6398',
      p2: '#3F98D9',
      winLine: '#FF7EB3',
      shimmer: 'rgba(255, 194, 88, 0.52)',
      text: '#332C28',
      ink: '#241F1C',
    },
    p1Token: {
      src: './assets/tokens/coloring-p1-color.png',
      lineSrc: './assets/tokens/coloring-p1-line.png',
      alt: {
        en: 'Watercolor Unicorn',
        fr: 'Licorne Aquarelle',
      },
    },
    p2Token: {
      src: './assets/tokens/coloring-p2-color.png',
      lineSrc: './assets/tokens/coloring-p2-line.png',
      alt: {
        en: 'Watercolor Butterfly',
        fr: 'Papillon Aquarelle',
      },
    },
    particleStyle: 'watercolor',
  },
  {
    id: 'patisserie',
    name: {
      en: 'Parisian Patisserie',
      fr: 'Pâtisserie Parisienne',
    },
    emoji: '🥐',
    bgImage: './assets/boards/patisserie-bg.webp',
    boardImage: './assets/boards/patisserie-board.webp',
    colors: {
      bg: '#FCF2EC',
      surface: 'rgba(255, 250, 247, 0.90)',
      gridLine: 'rgba(168, 124, 112, 0.36)',
      accent: '#E06482',
      accentSoft: '#FDE5EB',
      p1: '#E66286',
      p2: '#D48B32',
      winLine: '#E86488',
      shimmer: 'rgba(245, 193, 102, 0.54)',
      text: '#4A2E2B',
      ink: '#361F1D',
    },
    p1Token: {
      src: './assets/tokens/patisserie-p1.png',
      alt: {
        en: 'Rose French Macaron',
        fr: 'Macaron à la Rose',
      },
    },
    p2Token: {
      src: './assets/tokens/patisserie-p2.png',
      alt: {
        en: 'Golden Croissant',
        fr: 'Croissant Doré',
      },
    },
    particleStyle: 'sprinkles',
  },
];

export const OPPONENTS = [
  {
    id: 'bunny',
    name: {
      en: 'Sleepy Bunny',
      fr: 'Lapin Rêveur',
    },
    portrait: './assets/characters/bunny.png',
    badge: '🐰',
    isHuman: false,
    blurb: {
      en: 'Gentle & cozy',
      fr: 'Tout doux',
    },
  },
  {
    id: 'cat',
    name: {
      en: 'Clever Cat',
      fr: 'Chat Malin',
    },
    portrait: './assets/characters/cat.png',
    badge: '🐱',
    isHuman: false,
    blurb: {
      en: 'Playful & curious',
      fr: 'Joueur et futé',
    },
  },
  {
    id: 'owl',
    name: {
      en: 'Grandmaster Owl',
      fr: 'Hibou Sage',
    },
    portrait: './assets/characters/owl.png',
    badge: '🦉',
    isHuman: false,
    blurb: {
      en: 'Wise & super sharp',
      fr: 'Très malin',
    },
  },
  {
    id: 'human',
    name: {
      en: '2 Players',
      fr: '2 Joueurs',
    },
    portrait: null,
    badge: '👥',
    isHuman: true,
    blurb: {
      en: 'Play together!',
      fr: 'Jouer à deux !',
    },
  },
];

export const MODES = [
  {
    id: 'classic',
    name: {
      en: 'Classic',
      fr: 'Classique',
    },
    icon: '3×3',
  },
  {
    id: 'infinity',
    name: {
      en: 'Infinity',
      fr: 'Infini',
    },
    icon: '∞',
  },
  {
    id: 'nesting',
    name: {
      en: 'Nesting',
      fr: 'Gigogne',
    },
    icon: '◎',
  },
];

export const I18N = {
  en: {
    title: "Ellie's Tic-Tac-Toe",
    ellieName: 'Ellie',
    ellieWin: 'Yay! You won! ✨',
    opponentWin: 'Good game! 💛',
    p1Win: 'Player 1 wins! ✨',
    p2Win: 'Player 2 wins! ✨',
    draw: 'Tie! Both stars! 🌟',
    playAgain: 'Play Again',
    yourTurn: 'Your turn!',
    thinking: 'Thinking...',
    p1Turn: "Player 1's turn",
    p2Turn: "Player 2's turn",
    twoPlayer: '2 Players',
    themeLabel: 'Theme',
    modeLabel: 'Game Mode',
    opponentLabel: 'Friend',
    languageLabel: 'Language',
    sizes: {
      1: 'Small',
      2: 'Medium',
      3: 'Big',
    },
  },
  fr: {
    title: 'Morpion d’Ellie',
    ellieName: 'Ellie',
    ellieWin: 'Bravo ! Tu as gagné ! ✨',
    opponentWin: 'Bien joué ! 💛',
    p1Win: 'Joueur 1 gagne ! ✨',
    p2Win: 'Joueur 2 gagne ! ✨',
    draw: 'Égalité ! Bravo ! 🌟',
    playAgain: 'Rejouer',
    yourTurn: 'À toi !',
    thinking: 'Réfléchit...',
    p1Turn: 'Tour Joueur 1',
    p2Turn: 'Tour Joueur 2',
    twoPlayer: '2 Joueurs',
    themeLabel: 'Thème',
    modeLabel: 'Mode de jeu',
    opponentLabel: 'Ami',
    languageLabel: 'Langue',
    sizes: {
      1: 'Petit',
      2: 'Moyen',
      3: 'Grand',
    },
  },
};

export function getThemeById(id) {
  return THEMES.find((t) => t.id === id) || THEMES[0];
}

export function getOpponentById(id) {
  return OPPONENTS.find((o) => o.id === id) || OPPONENTS[0];
}
