import type { MetadataRoute } from 'next';

// "Add to Home Screen": opens full screen like an app, with the HundroRun icon.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'HundroRun',
    short_name: 'HundroRun',
    description: 'Walkthroughs written by players: 100% routes with maps and checklists.',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    background_color: '#ff5a1f',
    theme_color: '#14161a',
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
