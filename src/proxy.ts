import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';

// Public pages that have a cached copy under /cached (same page, built for a signed-out reader).
const CACHED = /^\/(?:$|guides\/[^/]+$|games\/[^/]+$)/;

const signedIn = (request: NextRequest) => request.cookies.getAll().some((c) => /^sb-.+-auth-token(?:\.\d+)?$/.test(c.name));

export async function proxy(request: NextRequest) {
  const { pathname, searchParams } = request.nextUrl;

  // the cached copies are reached only through the rewrite below; their share images stay reachable
  if (pathname === '/cached' || (pathname.startsWith('/cached/') && !pathname.endsWith('/opengraph-image'))) {
    const to = request.nextUrl.clone();
    to.pathname = pathname.slice('/cached'.length) || '/';
    return NextResponse.redirect(to, 308);
  }

  if (!signedIn(request)) {
    // Signed-out readers (most visitors, and every search engine) get the cached copy: served
    // from Vercel's cache instead of being rebuilt on every visit. A query (?q=, ?p=40 progress
    // cards, filters) changes the page, so those still render per request.
    const plain = [...searchParams.keys()].every((k) => k === '_rsc');
    if ((request.method === 'GET' || request.method === 'HEAD') && plain && CACHED.test(pathname)) {
      const to = request.nextUrl.clone();
      to.pathname = '/cached' + (pathname === '/' ? '' : pathname);
      return NextResponse.rewrite(to);
    }
    // no session cookie: nothing to refresh
    return NextResponse.next({ request });
  }

  // Keeps the Supabase session cookie fresh on every page request.
  let response = NextResponse.next({ request });
  const sb = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (list) => {
        list.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        list.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });
  await sb.auth.getUser();
  return response;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|samples/|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)'],
};
