import { fileNamePart } from './file-name';

describe('fileNamePart', () => {
  it('keeps letters and digits, lower case, joined by hyphens', () => {
    expect(fileNamePart('Crociata Nera')).toBe('crociata-nera');
    expect(fileNamePart("Crociata d'Oro")).toBe('crociata-d-oro');
    expect(fileNamePart('  Àrmata  Città 2! ')).toBe('armata-citta-2');
  });
});
