const CONTROL_CHARACTERS = /[\p{Cc}\p{Cf}]+/gu;

export function cleanLine(value) {
  if (typeof value !== 'string') return value;
  return value.replace(CONTROL_CHARACTERS, ' ').replace(/\s+/g, ' ').trim();
}

export function cleanParagraph(value) {
  if (typeof value !== 'string') return value;
  const lines = value
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.replace(CONTROL_CHARACTERS, ' ').replace(/[ \t\f\v]+/g, ' ').trim());
  return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}
