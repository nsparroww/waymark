// A writer's bio and links: on their page, and in the "About the writer" box under each guide.
import Link from "next/link";
import { linkSite } from "@/lib/links";

export function LinkChips({ links }: { links: string[] }) {
  if (!links.length) return null;
  return (
    <p className="alinks">
      {links.map((l) => (
        // rel="me": these are the writer's own pages (and the Person's sameAs for search engines)
        <a
          key={l}
          href={l}
          target="_blank"
          rel="me nofollow noopener noreferrer"
        >
          {linkSite(l)} ↗
        </a>
      ))}
    </p>
  );
}

/** Under a guide: who wrote it, what they say about themselves, where to follow them. Nothing when they've written no bio or links. */
export function AuthorBox({
  name,
  bio,
  links,
  guides,
}: {
  name: string;
  bio: string | null;
  links: string[];
  guides?: number;
}) {
  if (!bio && !links.length) return null;
  return (
    <div className="wrap">
      <aside className="abox" aria-label="About the writer">
        <span className="avatar" aria-hidden="true">
          {name.slice(0, 2).toUpperCase()}
        </span>
        <div>
          <b className="small mute">About the writer</b>
          <h2>
            <Link href={`/u/${encodeURIComponent(name)}`}>{name}</Link>
          </h2>
          {bio ? <p>{bio}</p> : null}
          <LinkChips links={links} />
          <Link className="small" href={`/u/${encodeURIComponent(name)}`}>
            {guides && guides > 1
              ? `All ${guides} guides by ${name}`
              : `More from ${name}`}{" "}
            →
          </Link>
        </div>
      </aside>
    </div>
  );
}
