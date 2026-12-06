import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/lib/supabaseClient';

export type Branding = {
  school_name: string;
  short_name: string;
  motto: string | null;
  logoUrl: string | null;
  backgroundUrl: string | null;
  primaryColor: string | null;
  address: string | null;
  phone: string | null;
  email: string | null;
  website: string | null;
};

const FALLBACK: Branding = { school_name: 'School Portal', short_name: 'School', motto: null, logoUrl: null, backgroundUrl: null, primaryColor: null, address: null, phone: null, email: null, website: null };

export function brandingUrl(path?: string | null): string | null {
  if (!path) return null;
  return supabase.storage.from('branding').getPublicUrl(path).data.publicUrl;
}

// Public (works before login): name, motto, logo, login background
export function useBranding(): Branding {
  const { data } = useQuery({
    queryKey: ['branding'],
    staleTime: 5 * 60 * 1000,
    queryFn: async (): Promise<Branding> => {
      const { data, error } = await supabase.rpc('get_public_branding');
      if (error || !data) return FALLBACK;
      return {
        school_name: data.school_name || FALLBACK.school_name,
        short_name: data.short_name || FALLBACK.short_name,
        motto: data.motto ?? null,
        logoUrl: brandingUrl(data.logo_path),
        backgroundUrl: brandingUrl(data.login_background_path),
        primaryColor: data.primary_color ?? null,
        address: data.address ?? null, phone: data.phone ?? null, email: data.email ?? null, website: data.website ?? null,
      };
    },
  });
  return data ?? FALLBACK;
}
