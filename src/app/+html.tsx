import { ScrollViewStyleReset } from 'expo-router/html';
import type { PropsWithChildren } from 'react';

/** Root HTML document for the web build (static export). Runs only at build time, never on device. */
export default function Root({ children }: PropsWithChildren) {
  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta httpEquiv="X-UA-Compatible" content="IE=edge" />
        <meta name="viewport" content="width=device-width, initial-scale=1, shrink-to-fit=no, viewport-fit=cover" />

        <title>Sportron</title>
        <meta name="description" content="Organise pick-up sports, track matches and join tournaments with your communities." />

        <link rel="manifest" href="/manifest.json" />
        <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
        <meta name="theme-color" content="#FFFFFF" media="(prefers-color-scheme: light)" />
        <meta name="theme-color" content="#000000" media="(prefers-color-scheme: dark)" />
        <meta name="mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
        <meta name="apple-mobile-web-app-title" content="Sportron" />

        <meta property="og:type" content="website" />
        <meta property="og:site_name" content="Sportron" />
        <meta property="og:title" content="Sportron" />
        <meta property="og:description" content="Organise pick-up sports, track matches and join tournaments with your communities." />
        <meta property="og:image" content="https://sportron.app/og-image.png" />
        <meta property="og:image:width" content="1200" />
        <meta property="og:image:height" content="630" />
        <meta name="twitter:card" content="summary_large_image" />
        <meta name="twitter:image" content="https://sportron.app/og-image.png" />

        {/* beforeinstallprompt fires before React mounts: stash it for <InstallPrompt /> */}
        <script
          dangerouslySetInnerHTML={{
            __html:
              "window.addEventListener('beforeinstallprompt',function(e){e.preventDefault();window.__bip=e;window.dispatchEvent(new Event('bip-ready'));});",
          }}
        />

        {/* The marketing landing page owns "/" (see landing/index.html + scripts/build-web.sh).
            Remember that this browser uses the web app so "/" sends it straight back here, and when the
            shell is served from /app show the router "/" so the Communities home loads. */}
        <script
          dangerouslySetInnerHTML={{
            __html:
              "try{document.cookie='sportron_app=1;path=/;max-age=31536000;samesite=lax';if(location.pathname==='/app'){history.replaceState(null,'','/'+location.search+location.hash);}}catch(e){}",
          }}
        />

        <ScrollViewStyleReset />
        {/* Stop the phone browser's pull-down gesture from reloading the whole app */}
        <style dangerouslySetInnerHTML={{ __html: 'html,body{overscroll-behavior-y:contain}' }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
