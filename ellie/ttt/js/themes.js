/**
 * Single cohesive Kawaii theme contract (asset paths, colors, board inset, French labels)
 * for Ellie's Silent Kawaii 3x3 Tic-Tac-Toe ("Morpion d'Ellie").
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
    icon192: './assets/icons/icon-192.png',
    icon512: './assets/icons/icon-512.png',
  },
  colors: {
    bg: '#FFF4F7',
    surface: 'rgba(255, 251, 248, 0.84)',
    glass: 'rgba(255, 250, 252, 0.74)',
    glassBorder: 'rgba(93, 66, 61, 0.12)',
    gridLine: 'rgba(122, 88, 82, 0.30)',
    outline: '#5D423D',
    accent: '#F47EA6',
    accentSoft: '#FFE3EE',
    p1: '#F47EA6',
    p2: '#6AC6B1',
    winLine: '#FF7AA8',
    winLineAlt: '#FFD875',
    ink: '#5D423D',
  },
  labels: {
    unicorn: 'Licorne',
    bunny: 'Lapin',
    vsBot: 'Jouer contre Lapin',
    vsHuman: 'Deux joueurs',
    restart: 'Recommencer',
    playAgain: 'Rejouer',
    board: 'Grille de morpion',
    cell: 'Case',
  },
};

export default KAWAII_THEME;
