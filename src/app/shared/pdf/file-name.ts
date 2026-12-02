/**
 * A name as part of the name of a downloaded file: lower case, without accents, words joined by
 * hyphens (`Crociata d'Oro` → `crociata-d-oro`).
 */
export function fileNamePart(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}
