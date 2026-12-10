// Scripts the layout inlines in <head>, run before the first paint. A plain module, not a client
// component: a string exported from a 'use client' file reaches the server as a function stub.

export const THEME_KEY = 'wm:theme';

/** Applies the saved Light/Dark choice (see ThemeSwitch). */
export const THEME_BOOT = `try{var t=localStorage.getItem('${THEME_KEY}');if(t==='light'||t==='dark')document.documentElement.dataset.theme=t}catch(e){}`;

/** Marks the page when a session cookie is present, so CSS hides "Sign in" for signed-in readers (see HeaderUser). */
export const AUTH_BOOT = `try{if(/(?:^|;\\s*)sb-[^=]*-auth-token(?:\\.0)?=/.test(document.cookie))document.documentElement.setAttribute('data-auth','1')}catch(e){}`;
