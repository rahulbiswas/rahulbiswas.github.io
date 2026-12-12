/**
 * Single cohesive Kawaii theme contract (asset paths, high-contrast 1P & 2P character pairs,
 * colors, board inset, pure French labels) for Ellie's Silent Kawaii 3x3 Tic-Tac-Toe ("Morpion d'Ellie").
 */

export const KAWAII_THEME = {
  id: 'kawaii',
  boardInset: '10.6%',
  title: "Morpion d'Ellie",
  shortTitle: 'Morpion',
  assets: {
    bg: './assets/bg.webp',
    board: './assets/board.webp',
    unicorn: './assets/unicorn.png',
    bunny: './assets/bunny.png',
    bunnyBot: './assets/bunny-bot.png',
    cat: './assets/cat.png',
    bear: './assets/bear.png',
    icon192: './assets/icons/icon-192.png',
    icon512: './assets/icons/icon-512.png',
  },
  pairs: {
    bot: {
      p1: {
        id: 'unicorn',
        src: './assets/unicorn.png',
        label: 'Licorne',
        color: '#F06292',
        soft: '#FFE1EC',
      },
      p2: {
        id: 'bunny',
        src: './assets/bunny.png',
        label: 'Lapin',
        color: '#38B6E8',
        soft: '#DFF4FD',
      },
    },
    human: {
      p1: {
        id: 'cat',
        src: './assets/cat.png',
        label: 'Chat',
        color: '#F59E2D',
        soft: '#FFF0D6',
      },
      p2: {
        id: 'bear',
        src: './assets/bear.png',
        label: 'Ours',
        color: '#9575CD',
        soft: '#EDE5FA',
      },
    },
  },
  colors: {
    bg: '#FFF4F7',
    surface: 'rgba(255, 251, 248, 0.84)',
    glass: 'rgba(255, 250, 252, 0.74)',
    glassBorder: 'rgba(93, 66, 61, 0.12)',
    gridLine: 'rgba(122, 88, 82, 0.30)',
    outline: '#5D423D',
    accent: '#F06292',
    accentSoft: '#FFE1EC',
    p1: '#F06292',
    p2: '#38B6E8',
    winLine: '#F06292',
    winLineAlt: '#FFD875',
    ink: '#5D423D',
  },
  labels: {
    unicorn: 'Licorne',
    bunny: 'Lapin',
    cat: 'Chat',
    bear: 'Ours',
    vsBot: 'Jouer contre Lapin',
    vsHuman: 'Deux joueurs',
    restart: 'Recommencer',
    playAgain: 'Rejouer',
    board: 'Grille de morpion',
    cell: 'Case',
  },
};

export default KAWAII_THEME;
