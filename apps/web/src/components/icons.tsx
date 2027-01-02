/** Line icons, drawn on a 24-unit square. Always beside a label or inside a labelled control. */
const PATHS = {
  home: 'M4 11l8-7 8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z',
  people:
    'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM3 20v-1a6 6 0 0 1 12 0v1M16 4.5a3.5 3.5 0 0 1 0 6.5M18 14.5a6 6 0 0 1 3 4.5v1',
  pages:
    'M6 3h8l4 4v13a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM14 3v4h4M8.500 12h6M8.500 16h6',
  contacts:
    'M7 3h11a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM4 8h3M4 12h3M4 16h3M12.5 11.500a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM9.500 16.500a3 3 0 0 1 6 0',
  filter: 'M4 5h16l-6 8v6l-4-2v-4z',
  settings:
    'M4 7h9M17 7h3M4 17h3M11 17h9M15 9a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM9 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
  heart:
    'M12 20s-7.5-4.6-9-9.3C2 7.3 4.2 4.5 7.3 4.500c2 0 3.7 1.1 4.7 2.8 1-1.7 2.7-2.8 4.7-2.8 3.1 0 5.3 2.8 4.3 6.200C19.5 15.4 12 20 12 20z',
  reply: 'M20 11.500a7.5 7.5 0 0 1-11 6.600L4 19.500l1.4-4.500A7.5 7.5 0 1 1 20 11.500z',
  external: 'M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5',
  refresh: 'M20 5v5h-5M4 19v-5h5M19 10a7.5 7.5 0 0 0-13.5-2.500M5 14a7.5 7.5 0 0 0 13.5 2.5',
  back: 'M19 12H5M11 6l-6 6 6 6',
  play: 'M8 5v14l11-7z',
  timeline: 'M4 5h16v5H4zM4 14h16v5H4z',
  grid: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  magazine: 'M4 4h16v8H4zM4 15h7v5H4zM13 15h7v5h-7z',
}

export function Icon({ name, size = 20 }: { name: keyof typeof PATHS; size?: number }) {
  return (
    <svg
      className="icon"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d={PATHS[name]} />
    </svg>
  )
}
