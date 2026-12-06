import { useEffect } from 'react';
import { useBranding } from '@/hooks/use-branding';
import { foregroundFor, hexToHslTriple, isHex } from '@/lib/brand';

/** Applies the school's brand colour (set in Admin > Settings) to the whole portal. Renders nothing. */
export function BrandTheme() {
  const { primaryColor, school_name } = useBranding();
  useEffect(() => {
    const root = document.documentElement;
    if (isHex(primaryColor)) {
      const hsl = hexToHslTriple(primaryColor);
      root.style.setProperty('--primary', hsl);
      root.style.setProperty('--ring', hsl);
      root.style.setProperty('--primary-foreground', foregroundFor(primaryColor));
    } else {
      ['--primary', '--ring', '--primary-foreground'].forEach((p) => root.style.removeProperty(p));
    }
  }, [primaryColor]);
  // browser tab title and phone address-bar colour follow the school
  useEffect(() => {
    if (school_name) document.title = school_name;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', isHex(primaryColor) ? primaryColor : '#1e3a8a');
  }, [school_name, primaryColor]);
  return null;
}
