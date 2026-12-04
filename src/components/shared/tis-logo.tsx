import { GraduationCap } from 'lucide-react';
import { useBranding } from '@/hooks/use-branding';

// Kept under the old file/export name so existing pages keep working.
// Shows the logo and name configured by the admin in Settings.
export function TISLogo({ size = 'md', showText = false }: { size?: 'sm' | 'md' | 'lg'; showText?: boolean }) {
  const branding = useBranding();
  const sizeClasses = { sm: 'w-8 h-8', md: 'w-12 h-12', lg: 'w-16 h-16' };
  return (
    <div className="flex items-center gap-3">
      {branding.logoUrl ? (
        <img src={branding.logoUrl} alt={branding.school_name} className={`${sizeClasses[size]} rounded-lg object-contain bg-white`} />
      ) : (
        <div className={`${sizeClasses[size]} rounded-lg bg-gradient-to-br from-navy-700 to-navy-900 flex items-center justify-center text-white shadow-lg`}>
          <GraduationCap className="w-1/2 h-1/2" />
        </div>
      )}
      {showText && <span className="font-heading font-bold">{branding.school_name}</span>}
    </div>
  );
}
export { TISLogo as SchoolLogo };
