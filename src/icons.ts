const paths: Record<string, string> = {
  flag: 'M4 22V3m0 1c6-5 10 4 16 0v11c-6 4-10-5-16 0M9 3v11m6-9v11M4 9c6-5 10 4 16 0',
  garage: 'M2 21V8l10-5 10 5v13M5 11h14M6 21v-4l1.5-3h9l1.5 3v4m-12-1h12M8 17h1m6 0h1',
  school: 'M1 9l11-5 11 5-11 5zM5 11v6q7 5 14 0v-6m3-2v8',
  trophy: 'M7 3h10v5a5 5 0 1 1-10 0V3M7 5H3v2a5 5 0 0 0 5 5m9-7h4v2a5 5 0 0 1-5 5m-4 1v5m-4 3h8m-7 0v-3h6v3',
  rank: 'M4 20v-9h5v9m1 0V4h5v16m1 0v-6h5v6M2 20h21',
  sound: 'M3 9h4l5-5v16l-5-5H3zM16 8q4 4 0 8M19 5q7 7 0 14',
  mute: 'M3 9h4l5-5v16l-5-5H3zM16 9l6 6m0-6-6 6',
  gear: 'M9 4l1-2h4l1 2 2 1 2-.2 2 3-1 2v4l1 2-2 3-2-.2-2 1-1 2h-4l-1-2-2-1-2 .2-2-3 1-2v-4L3 8l2-3 2 .2zM16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
  expand: 'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6',
  right: 'M9 5l7 7-7 7',
  left: 'M15 5l-7 7 7 7',
  go: 'M5 6l6 6-6 6m8-12 6 6-6 6',
  pin: 'M19 10c0 5-7 12-7 12S5 15 5 10a7 7 0 1 1 14 0m-4 0a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  back: 'M20 12H4m7-7-7 7 7 7',
  pause: 'M7 4v16m10-16v16',
  close: 'M5 5l14 14M19 5L5 19',
  sun: 'M2 17h20M6 17a6 6 0 0 1 12 0M12 4v3M3 7l2 2m16-2-2 2M5 20h14',
  camera: 'M3 7h4l2-3h6l2 3h4v13H3zM16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
  wheel: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M3 10h18M9 10l3 4 3-4m-3 4v8',
  lock: 'M5 10h14v11H5zM8 10V7a4 4 0 1 1 8 0v3',
}
export function icon(name: string) {
  return (
    '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"><path d="' +
    paths[name] +
    '"/></svg>'
  )
}
