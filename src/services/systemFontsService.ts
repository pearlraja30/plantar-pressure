/**
 * System Fonts & Header Typography Service
 *
 * Discovers installed OS fonts (via Electron IPC or browser Local Font Access API)
 * merged with standard cross-platform and PDF fonts, and provides safe mapping
 * to both CSS font-family strings and jsPDF core fonts.
 */

export const HEADER_FONT_SIZES: number[] = [
  8, 9, 10, 11, 12, 13, 14, 16, 18, 20, 22, 24, 26, 28, 36, 48, 72,
];

export const DEFAULT_SYSTEM_FONTS: string[] = [
  'Arial',
  'Arial Black',
  'Arial Narrow',
  'Avenir',
  'Baskerville',
  'Book Antiqua',
  'Calibri',
  'Cambria',
  'Candara',
  'Century Gothic',
  'Comic Sans MS',
  'Consolas',
  'Copperplate',
  'Courier New',
  'Didot',
  'Franklin Gothic Medium',
  'Futura',
  'Garamond',
  'Geneva',
  'Georgia',
  'Gill Sans',
  'Helvetica',
  'Impact',
  'Inter',
  'Lato',
  'Lucida Console',
  'Lucida Grande',
  'Lucida Sans Unicode',
  'Menlo',
  'Monaco',
  'Montserrat',
  'Open Sans',
  'Optima',
  'Palatino',
  'Poppins',
  'Roboto',
  'Segoe UI',
  'Source Sans Pro',
  'Tahoma',
  'Times New Roman',
  'Trebuchet MS',
  'Verdana',
];

let cachedFonts: string[] | null = null;

/**
 * Returns a sorted, deduplicated list of system fonts available on the device.
 */
export async function getInstalledSystemFonts(): Promise<string[]> {
  if (cachedFonts && cachedFonts.length > 0) return cachedFonts;

  const collected = new Map<string, string>();
  const addFont = (name: string) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    const key = trimmed.toLowerCase();
    if (!collected.has(key)) collected.set(key, trimmed);
  };

  DEFAULT_SYSTEM_FONTS.forEach(addFont);

  try {
    const electronApi = (window as unknown as { electronAPI?: { getSystemFonts?: () => Promise<string[]> } })
      .electronAPI;
    if (electronApi?.getSystemFonts) {
      const osFonts = await electronApi.getSystemFonts();
      if (Array.isArray(osFonts)) {
        osFonts.forEach(addFont);
      }
    }
  } catch {
    // Non-fatal: fallback to standard fonts
  }

  try {
    const queryLocalFonts = (window as unknown as { queryLocalFonts?: () => Promise<Array<{ family: string }>> })
      .queryLocalFonts;
    if (typeof queryLocalFonts === 'function') {
      const localFonts = await queryLocalFonts();
      if (Array.isArray(localFonts)) {
        localFonts.forEach((f) => {
          if (f?.family) addFont(f.family);
        });
      }
    }
  } catch {
    // Browser permission denied or unsupported
  }

  cachedFonts = Array.from(collected.values()).sort((a, b) => a.localeCompare(b));
  return cachedFonts;
}

/**
 * Maps any selected system font name to the nearest jsPDF core font.
 */
export function resolvePdfFont(fontName?: string): 'helvetica' | 'times' | 'courier' {
  const f = (fontName || 'helvetica').toLowerCase();
  if (
    f === 'times' ||
    f.includes('times') ||
    f.includes('serif') && !f.includes('sans') ||
    f.includes('georgia') ||
    f.includes('garamond') ||
    f.includes('palatino') ||
    f.includes('cambria') ||
    f.includes('baskerville') ||
    f.includes('didot') ||
    f.includes('book antiqua')
  ) {
    return 'times';
  }
  if (
    f === 'courier' ||
    f.includes('courier') ||
    f.includes('consolas') ||
    f.includes('monaco') ||
    f.includes('menlo') ||
    f.includes('mono') ||
    f.includes('lucida console')
  ) {
    return 'courier';
  }
  return 'helvetica';
}

/**
 * Maps any selected system font name (or legacy key) to a CSS font-family string.
 */
export function resolveCssFontFamily(fontName?: string): string {
  const raw = (fontName || 'helvetica').trim();
  const lower = raw.toLowerCase();
  if (lower === 'helvetica') return 'Helvetica, Arial, system-ui, -apple-system, sans-serif';
  if (lower === 'times') return '"Times New Roman", Georgia, serif';
  if (lower === 'courier') return '"Courier New", Consolas, monospace';
  return `"${raw}", system-ui, -apple-system, sans-serif`;
}
