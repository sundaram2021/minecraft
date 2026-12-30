// Pixel glyphs use stepped silhouettes, shared by the title, field pack and HUD.
const sprites = {
  play: ['M3 1h2v1h2v1h2v2h2v1h2v1h2v2h-2v1h-2v1H9v2H7v1H5v1H3Z', 'M4 2h1v1h2v1h2v1h2v1H7V5H5v7H4Z'],
  book: [
    'M1 3h2V2h4v1h2V2h4v1h2v11H9v1H7v-1H1Z',
    'M2 3h5v1h1v9H7v-1H2Zm7 1h1V3h4v9h-4v1H9Z',
    'M3 5h3v1H3zm0 3h4v1H3zm7-3h3v1h-3zm0 3h3v1h-3z',
  ],
  gear: [
    'M6 1h4v2h2V2h1v1h1v1h-1v2h2v4h-2v2h1v1h-1v1h-1v-1h-2v2H6v-2H4v1H3v-1H2v-1h1v-2H1V6h2V4H2V3h1V2h1v1h2Z',
    'M6 4h4v1h1v1h1v4h-1v1h-1v1H6v-1H5v-1H4V6h1V5h1Z',
    'M7 6h2v1h1v2H9v1H7V9H6V7h1Z',
  ],
  sun: [
    'M7 0h2v3H7zM7 13h2v3H7zM0 7h3v2H0zm13 0h3v2h-3zM2 2h2v2H2zm10 0h2v2h-2zM2 12h2v2H2zm10 0h2v2h-2zM6 4h4v1h1v1h1v4h-1v1h-1v1H6v-1H5v-1H4V6h1V5h1Z',
    'M6 5h4v1h1v3H9v1H6V9H5V6h1Z',
  ],
  moon: [
    'M6 1h3v2H7v5h1v1h1v1h5v-1h1v3h-2v1h-2v1H5v-1H3v-2H2V5h1V3h2V2h1Z',
    'M12 1h1v2h2v1h-2v2h-1V4h-2V3h2Z',
  ],
  heart: [
    'M2 2h4v1h1v1h2V3h1V2h4v1h1v1h1v4h-1v1h-1v1h-1v1h-1v1h-1v1h-1v1H9v1H7v-1H6v-1H5v-1H4v-1H3v-1H2V9H1V8H0V4h1V3h1Z',
    'M2 3h4v1h1v1h2V4h1V3h3v1h1v4h-1v1h-2v1H9v1H6v-1H4V9H2Z',
    'M3 4h3v1H4v2H3Z',
  ],
  haunch: [
    'M3 15v-2H1v-2h3l2-2V5h1V3h2V2h4v1h1v1h1v5h-1v1h-2v1H7l-2 2v2Z',
    'M6 6h1V4h1V3h2V2h3v1h1v4h-1v1h-2v1H7V8H6Z',
    'M9 4h3v1h-2v1H8V5h1ZM1 11h3l2-2 1 1-2 2v3H3v-2H1Z',
  ],
  air: [
    'M5 2h6v1h2v2h1v6h-1v2h-2v1H5v-1H3v-2H2V5h1V3h2Z',
    'M5 3h6v1h1v2h1v4h-2v1H5v-1H3V6h1V4h1Z',
    'M6 4h3v1H6v2H5V5h1Z',
  ],
  beacon: [
    'M7 0h2v3h2v2h2v2h3v2h-3v2h-2v2H9v3H7v-3H5v-2H3V9H0V7h3V5h2V3h2Z',
    'M7 3h2v3h2v1h2v2h-2v1H9v3H7v-3H5V9H3V7h2V6h2Z',
    'M7 6h2v1h1v2H9v1H7V9H6V7h1Z',
  ],
  pack: ['M5 1h6v2h2v2h1v3h1v6H1V8h1V5h1V3h2Z', 'M4 4h8v4H4zM4 9h8v4H4z', 'M7 8h2v3H7zM6 2h4v1H6Z'],
  link: ['M2 4h2V2h4v2H5v2H3v4h3v2H2v-1H1V5h1ZM8 12h3v-2h2V6h-3V4h4v1h1v6h-1v1h-2v2H8ZM5 7h6v2H5Z'],
  block: [
    'M7 1h2v1h2v1h2v1h2v8h-2v1h-2v1H9v1H7v-1H5v-1H3v-1H1V4h2V3h2V2h2Z',
    'M7 1h2v1h2v1h2v1h2v1h-2v1h-2v1H9v1H7V7H5V6H3V5H1V4h2V3h2V2h2Z',
    'M1 5h2v1h2v1h2v7H5v-1H3v-1H1Z',
  ],
};
const colors = {
  play: ['#462617', '#733819'],
  gear: ['#c08b48', '#ffda87', '#412923'],
  book: ['#a65e3b', '#ffe4a0', '#aa6635'],
  heart: ['#be3440', '#ff5951', '#fff4cd'],
  haunch: ['#ad4a29', '#ffa53e', '#fff3cd'],
  air: ['#2983ca', '#7ef2ff', '#fff'],
  beacon: ['#f69527', '#ffe181', '#ffffe4'],
  pack: ['#9c5327', '#ec9943', '#fff2a9'],
  block: ['#45927a', '#97ed91', '#76c25a'],
};
export function Rune({ name, size = 20 }) {
  const palette = colors[name] || ['#ffc453', '#fff0a7', '#fff'];
  return (
    <svg
      className="rune"
      width={size}
      height={size}
      viewBox="0 0 16 16"
      shapeRendering="crispEdges"
      aria-hidden="true"
    >
      {name !== 'play' && <path d={sprites[name][0]} fill="none" stroke="#301b23" strokeWidth="1.75" />}
      {sprites[name].map((path, i) => (
        <path key={i} d={path} fill={palette[i]} />
      ))}
    </svg>
  );
}
