export const BOOK_COLORS = [
  ['Cream', '#FAF8F5'],
  ['Cream deep', '#F0EBE3'],
  ['Ink', '#2C2416'],
  ['Moss', '#3F5C45'],
  ['Moss deep', '#2A3D30'],
  ['Sage', '#A8B5A0'],
  ['Leaf', '#5B8A62'],
  ['Blue', '#2F5D8C'],
  ['Orange', '#B4532A'],
  ['Surface', '#FFFCF8'],
] as const;

export function readableForeground(color: string): '#000000' | '#FFFFFF' {
  const hex = color.replace('#', '');
  if (!/^[0-9a-f]{6}$/i.test(hex)) return '#000000';

  const luminance = relativeLuminance(hex);
  const contrast = (foreground: string): number => {
    const foregroundLuminance = relativeLuminance(foreground.slice(1));
    const lighter = Math.max(luminance, foregroundLuminance);
    const darker = Math.min(luminance, foregroundLuminance);
    return (lighter + 0.05) / (darker + 0.05);
  };

  return contrast('#000000') >= contrast('#FFFFFF') ? '#000000' : '#FFFFFF';
}

function relativeLuminance(hex: string): number {
  const channels = [0, 2, 4].map(
    (offset) => Number.parseInt(hex.slice(offset, offset + 2), 16) / 255,
  );
  const linearChannels = channels.map((channel) =>
    channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4,
  );
  return 0.2126 * linearChannels[0] + 0.7152 * linearChannels[1] + 0.0722 * linearChannels[2];
}
