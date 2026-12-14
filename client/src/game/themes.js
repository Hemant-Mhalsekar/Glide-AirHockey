// Table themes: colours and a texture for the canvas table.
// Player colours stay cyan (Player 1) and pink (Player 2) in every theme so players
// always know which paddle is theirs; Classic uses deeper shades for its light table.

export const THEMES = {
  neon: {
    label: 'Neon',
    description: 'Glowing lines on midnight blue',
    background: '#070b18',
    table: '#0c1430',
    line: 'rgba(148, 163, 255, 0.28)',
    rail: '#7c8cff',
    glow: 1, // 0 = flat, 1 = full neon glow
    puck: '#f8fafc',
    trail: '248, 250, 252',
    text: '#f8fafc',
    players: ['#22d3ee', '#f472b6'],
    texture: null,
  },
  ice: {
    label: 'Ice',
    description: 'Frosted rink, scratched by skates',
    background: '#04131c',
    table: '#0f3346',
    line: 'rgba(200, 240, 255, 0.38)',
    rail: '#bfe9ff',
    glow: 0.6,
    puck: '#eafaff',
    trail: '220, 245, 255',
    text: '#eafaff',
    players: ['#22d3ee', '#f472b6'],
    texture: 'frost',
  },
  retro: {
    label: 'Retro',
    description: 'Green arcade screen with scanlines',
    background: '#000300',
    table: '#031007',
    line: 'rgba(43, 255, 136, 0.35)',
    rail: '#2bff88',
    glow: 1,
    puck: '#d9ffe6',
    trail: '43, 255, 136',
    text: '#7dffb5',
    players: ['#22d3ee', '#f472b6'],
    texture: 'scanlines',
  },
  classic: {
    label: 'Classic',
    description: 'Bright arcade table with air holes',
    background: '#1b2330',
    table: '#e9eef3',
    line: 'rgba(220, 38, 38, 0.55)',
    rail: '#94a3b8',
    glow: 0,
    puck: '#b91c1c',
    trail: '185, 28, 28',
    text: '#0f172a',
    players: ['#0891b2', '#db2777'],
    texture: 'holes',
  },
};

export const THEME_IDS = Object.keys(THEMES);

export function getTheme(id) {
  return THEMES[id] ?? THEMES.neon;
}
