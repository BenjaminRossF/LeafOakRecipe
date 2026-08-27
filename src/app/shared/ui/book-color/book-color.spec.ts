import { BOOK_COLORS, readableForeground } from './book-color';

describe('BOOK_COLORS', () => {
  it('contains the shared ten-color palette in order', () => {
    expect(BOOK_COLORS).toEqual([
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
    ]);
  });
});

describe('readableForeground', () => {
  it.each([
    ['#FAF8F5', '#000000'],
    ['#F0EBE3', '#000000'],
    ['#2C2416', '#FFFFFF'],
    ['#3F5C45', '#FFFFFF'],
    ['#2A3D30', '#FFFFFF'],
    ['#A8B5A0', '#000000'],
    ['#5B8A62', '#000000'],
    ['#2F5D8C', '#FFFFFF'],
    ['#B4532A', '#FFFFFF'],
    ['#FFFCF8', '#000000'],
    ['#EEEEEE', '#000000'],
    ['#111111', '#FFFFFF'],
    ['#abcdef', '#000000'],
  ])('chooses the higher-contrast foreground for %s', (color, foreground) => {
    expect(readableForeground(color)).toBe(foreground);
  });

  it.each(['', '#fff', '#12345', '#1234567', '123456', 'not-a-color'])(
    'returns black for invalid color %s',
    (color) => {
      expect(readableForeground(color)).toBe('#000000');
    },
  );
});
