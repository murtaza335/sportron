export const WELCOME_BACKGROUNDS = {
  night: { label: 'Night', start: '#1d315c', end: '#090e1e', text: '#f8fafc', muted: '#c7d7f2' },
  court: { label: 'Court', start: '#176549', end: '#0b241e', text: '#f4fff8', muted: '#c0ead7' },
  sunrise: { label: 'Sunrise', start: '#853d41', end: '#291c38', text: '#fff8ee', muted: '#ffd6bd' },
  light: { label: 'Light', start: '#ffffff', end: '#dde8f7', text: '#10243b', muted: '#3e5772' },
  cover: { label: 'Cover photo', start: '#1d315c', end: '#090e1e', text: '#f8fafc', muted: '#e2e8f0' },
};

export type WelcomeBackground = keyof typeof WELCOME_BACKGROUNDS;

export interface WelcomeGuest {
  name: string;
  role?: string | null;
}

export interface LiveWelcomeSettings {
  enabled?: boolean;
  mode?: 'template' | 'image';
  background?: WelcomeBackground;
  kicker?: string | null;
  title?: string | null;
  subtitle?: string | null;
  guests_label?: string | null;
  guests?: WelcomeGuest[];
  logo_url?: string | null;
  image_url?: string | null;
  image_fit?: 'contain' | 'cover';
}

export interface WelcomeDefaults {
  kicker: string;
  title: string;
  subtitle: string;
  guests_label: string;
  cover_url: string | null;
}

export interface LiveWelcome extends WelcomeDefaults {
  mode: 'template' | 'image';
  background: WelcomeBackground;
  guests: WelcomeGuest[];
  logo_url?: string | null;
  image_url?: string | null;
  image_fit: 'contain' | 'cover';
}

export function resolveWelcome(settings: LiveWelcomeSettings, defaults: WelcomeDefaults): LiveWelcome {
  return {
    kicker: settings.kicker?.trim() || defaults.kicker,
    title: settings.title?.trim() || defaults.title,
    subtitle: settings.subtitle?.trim() || defaults.subtitle,
    guests_label: settings.guests_label?.trim() || defaults.guests_label,
    cover_url: defaults.cover_url,
    mode: settings.mode === 'image' && settings.image_url ? 'image' : 'template',
    background: settings.background ?? 'night',
    guests: (settings.guests ?? []).filter((guest) => guest.name.trim()),
    logo_url: settings.logo_url,
    image_url: settings.image_url,
    image_fit: settings.image_fit ?? 'contain',
  };
}
