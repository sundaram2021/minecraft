// Sixteen-pixel silhouettes for the pack and the extruded first-person models.
// The number of light and dark steps stays identical across material tiers.
const metals = {
  wooden: ['#fff0aa', '#efb960', '#bb703b', '#81432d'],
  stone: ['#fff2d7', '#bbc9ca', '#718293', '#49526b'],
  iron: ['#ffffff', '#daedff', '#94b3cf', '#61738d'],
  golden: ['#ffffce', '#ffe660', '#f6a332', '#ad591a'],
  diamond: ['#defffb', '#67ffe2', '#18cece', '#11698b'],
};
const heads = {
  axe: [
    4,
    1,
    [
      '    LL    ',
      '   LHHm  L',
      '  LHHHmmLH',
      ' LHHmmmdHm',
      'LHHmmGAGd ',
      'LHmmmdGd  ',
      'LHmdd     ',
      ' Hmd      ',
      '  d       ',
    ],
  ],
  pickaxe: [
    3,
    1,
    [
      '  LLLL      ',
      ' LHHHHHL  L ',
      'dmmmHHHHHLH ',
      '    dmHHAHm ',
      '      dHAHd ',
      '       dHHm ',
      '        HHm ',
      '        mHHm',
      '         HHm',
      '         mHd',
      '          d ',
    ],
  ],
  sword: [
    4,
    1,
    [
      '         LL',
      '        LHH',
      '       LHHm',
      '      LHHm ',
      '     LHHm  ',
      '    LHHm   ',
      ' G LHHm    ',
      ' GGHHm     ',
      '  GAd      ',
      '   GG      ',
      '    G      ',
    ],
  ],
  shovel: [6, 1, ['    LLLL', '   LHHHH', '  LHHHmd', ' LHHmmmd', '  Hmmmd ', '   dmd  ', '  Gd    ']],
  hoe: [4, 1, ['   LLL   ', '  LHHHH L', ' LHmmHHGH', 'Lmd  dGAd', 'd     Gd ']],
};
const sprites = {
  torch: [
    3,
    0,
    [
      '    O  ',
      '   OYG ',
      '  OYYYO',
      ' OYLLYO',
      ' OYLLY ',
      '  OYG  ',
      '  GAG  ',
      '  mm   ',
      '  HG   ',
      '  mm   ',
      '  HG   ',
      '  mm   ',
      '  HG   ',
      '  mm   ',
    ],
  ],
  bow: [
    1,
    1,
    [
      '  GHHHHm   ',
      ' HmddddHHL ',
      ' H   s   HG',
      'G     s   mH',
      '       s   mH',
      '       s   GA',
      '       s    mH',
      '       s    dH',
      '        s   dH',
      '         s  dH',
      '          s dH',
      '           sG ',
    ],
  ],
  seeds: [
    2,
    1,
    [
      '       gg  ',
      '   g  gVg  ',
      '  gVg VV  g',
      '  gVg V gVg',
      '   V  VVV  ',
      '    V V    ',
      '  GGGGGGG  ',
      '   HmHmH   ',
      '  HHHHmmH  ',
      ' LHHmmmHHm ',
      ' LHmmmHHmm ',
      '  mmmmmmd  ',
      '   ddddd   ',
    ],
  ],
};
export function fieldPattern(id) {
  const [tier, kind] = id.split('_');
  const sprite = sprites[id];
  if (!sprite && !heads[kind]) return;
  const [L, H, m, d] = metals[tier] || metals.wooden;
  const palette = {
    L,
    H,
    m,
    d,
    A: '#3ee6c8',
    G: '#ffcb4a',
    O: '#ff652c',
    Y: '#ffe15d',
    g: '#c0f550',
    V: '#4aa541',
    s: '#fff4cc',
    w: '#9e522c',
    h: '#e59245',
  };
  const grid = new Map();
  const pixel = (x, y, key) => grid.set((y << 5) + x, palette[key]);
  if (!sprite) {
    const length = kind === 'sword' ? 6 : 11;
    for (let i = 0; i < length; i++) {
      pixel(1 + i, 13 - i, 'h');
      pixel(1 + i, 14 - i, 'w');
      pixel(2 + i, 14 - i, 'd');
    }
    pixel(1, 14, 'G');
    pixel(4, 11, 'G');
    pixel(5, 11, 'A');
  }
  const [x, y, rows] = sprite || heads[kind];
  rows.forEach((row, j) =>
    [...row].forEach((c, i) => {
      if (c !== ' ') pixel(i + x, j + y, c);
    }),
  );
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 16;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#281c28';
  for (const n of grid.keys()) {
    const i = n & 31,
      j = n >> 5;
    ctx.fillRect(i - 1, j, 3, 1);
    ctx.fillRect(i, j - 1, 1, 3);
  }
  for (const [n, color] of grid) {
    ctx.fillStyle = color;
    ctx.fillRect(n & 31, n >> 5, 1, 1);
  }
  return canvas;
}
