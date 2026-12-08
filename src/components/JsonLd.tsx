import { ldJson } from '@/lib/seo';

/** Structured data for search engines (breadcrumbs, articles, how-tos). Server components only. */
export default function JsonLd({ data }: { data: object[] }) {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: ldJson(...data) }} />;
}
