const paths: Record<string, string> = {
  compare: 'M8 3v18M16 3v18M3 8h5M16 16h5M5 6 3 8l2 2M19 14l2 2-2 2',
  book: 'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14',
  moon: 'M20 15A9 9 0 0 1 9 3a9 9 0 1 0 11 12Z',
  play: 'M6 4v16l13-8Z',
  stop: 'M5 5h14v14H5Z',
  settings:
    'M3 7h3m5 0h10M3 17h10m5 0h3M11 7a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0m7 10a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0',
  globe: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M3 12h18M12 3q-8 9 0 18 8-9 0-18',
  route:
    'M7 6a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0h10a3 3 0 0 1 0 6H7a3 3 0 0 0 0 6h10m5 0a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0',
  clock: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 7v5l4 2',
  download: 'M4 16v4h16v-4M12 3v12m-5-5 5 5 5-5',
  shield: 'M12 2l8 3v6q0 7-8 11-8-4-8-11V5Z M8 12l3 3 5-6',
  dns: 'M3 4h18v6H3ZM3 14h18v6H3ZM7 7h.2M7 17h.2',
  https: 'M5 10h14v11H5ZM8 10V7a4 4 0 1 1 8 0v3M12 14v3',
  stun: 'M12 11a1 1 0 1 0 .1 0M8 8q-4 4 0 8M16 8q4 4 0 8M5 5q-7 7 0 14M19 5q7 7 0 14',
  turn: 'M3 8h17l-5-5M21 16H4l5 5',
  ice: 'M10 14a5 5 0 0 1 0-7l3-3a5 5 0 0 1 7 7l-2 2M14 10a5 5 0 0 1 0 7l-3 3a5 5 0 0 1-7-7l2-2',
  audio: 'M3 10v4M7.5 6v12M12 3v18M16.5 7v10M21 10v4',
  video: 'M3 6h12v12H3ZM15 10l6-3v10l-6-3',
  x: 'M6 6l12 12M6 18 18 6',
  chevron: 'M6 9l6 6 6-6',
};
export function icon(name: string) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(svg.namespaceURI, 'path');
  path.setAttribute('d', paths[name]);
  svg.append(path);
  return svg;
}

export function drawWave(svg: SVGSVGElement) {
  for (let layer = 0; layer < 35; layer++) {
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    const t = layer / 34;
    const points = [];
    for (let x = 0; x <= 500; x += 2) {
      const scale = Math.exp(-(((x - 285 + 60 * t) / 134) ** 2));
      const y =
        90 +
        scale * (68 * Math.sin(x / 37 + t * 2.7) + 17 * Math.sin(x / 19 - t * 2)) +
        (t - 0.5) * 8;
      points.push(x + ',' + y.toFixed(2));
    }
    path.setAttribute('d', 'M' + points.join(' '));
    path.setAttribute('opacity', String(0.35 + t * 0.5));
    svg.append(path);
  }
}
