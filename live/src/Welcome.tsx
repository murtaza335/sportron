import { WELCOME_BACKGROUNDS, type LiveWelcome } from '@live-engine';
import { useState, type CSSProperties } from 'react';
import { Mark } from './Mark';

export function Welcome({ content, visible }: { content: LiveWelcome; visible: boolean }) {
  const [failedPoster, setFailedPoster] = useState<string | null>(null);
  const poster = content.mode === 'image' && content.image_url !== failedPoster ? content.image_url : null;
  const palette = WELCOME_BACKGROUNDS[content.background];
  const style = {
    '--welcome-start': palette.start,
    '--welcome-end': palette.end,
    '--welcome-text': palette.text,
    '--welcome-muted': palette.muted,
  } as CSSProperties;

  return (
    <section className={`welcome${visible ? ' welcome-visible' : ''}`} aria-hidden={!visible} style={style}>
      {poster ? (
        <img className="welcome-poster" src={poster} alt={content.title} style={{ objectFit: content.image_fit }} onError={() => setFailedPoster(poster)} />
      ) : (
        <>
          {content.background === 'cover' && content.cover_url ? (
            <>
              <img className="welcome-cover" src={content.cover_url} alt="" />
              <div className="welcome-shade" />
            </>
          ) : null}
          <div className="welcome-copy">
            {content.logo_url ? <img className="welcome-logo" src={content.logo_url} alt="" /> : null}
            <p className="welcome-kicker">{content.kicker}</p>
            <h1>{content.title}</h1>
            {content.subtitle ? <p className="welcome-subtitle">{content.subtitle}</p> : null}
            {content.guests.length > 0 ? (
              <div className="welcome-guests">
                <h2>{content.guests_label}</h2>
                <ul className={content.guests.length > 3 ? 'welcome-guest-columns' : undefined}>
                  {content.guests.map((guest, i) => (
                    <li key={i}>
                      <strong>{guest.name}</strong>
                      {guest.role ? <span>{guest.role}</span> : null}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
        </>
      )}
      <Mark corner />
    </section>
  );
}
