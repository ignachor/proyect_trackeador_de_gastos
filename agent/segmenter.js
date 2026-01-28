const normalize = (t) =>
  t.toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9 .]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

function segmentMessage(text) {
  const t = normalize(text);

  // separadores comunes en español coloquial
  const separators = [
    ' y ',
    ' despues ',
    ' luego ',
    ' tambien ',
    ','
  ];

  let segments = [t];

  for (const sep of separators) {
    segments = segments.flatMap(s => s.split(sep));
  }

  return segments
    .map(s => s.trim())
    .filter(s => s.length > 3);
}

module.exports = { segmentMessage };
