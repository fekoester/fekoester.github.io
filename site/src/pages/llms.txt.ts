// /llms.txt: a plain-text map of the site for language-model crawlers and answer engines (llmstxt.org).
import type { APIRoute } from 'astro';
import { site } from '../data/site';
import { projects } from '../data/projects';
import { publications } from '../data/publications';

export const GET: APIRoute = () => {
  const abs = (p: string) => new URL(p, site.url).href;
  const lines = [
    `# ${site.name}`,
    '',
    `> ${site.description}`,
    '',
    site.intro,
    '',
    `Also written: ${site.alternateNames.slice(0, 2).join(', ')}. ORCID: ${site.links.orcid}. The full text of every article is in ${abs('/llms-full.txt')}.`,
    '',
    '## Projects',
    '',
    ...projects.map((p) => {
      const repos = (p.links ?? []).filter((l) => l.href.startsWith('https://github.com/')).map((l) => l.href);
      return `- [${p.title}](${abs(`/projects/${p.slug}/`)}): ${p.summary}${repos.length ? ` Code: ${repos.join(', ')}` : ''}`;
    }),
    '',
    '## Publications',
    '',
    ...publications.map((p) => {
      const link = p.links?.find((l) => l.label === 'DOI' || l.label === 'arXiv');
      return `- ${p.authors}, "${p.title}", ${p.venue} (${p.year})${p.status === 'Preprint' ? ' [preprint]' : ''}${link ? `: ${link.href}` : ''}`;
    }),
    '',
    '## Pages',
    '',
    `- [Research](${abs('/research/')})`,
    `- [All projects](${abs('/projects/')})`,
    `- [About](${abs('/about/')})`,
    `- [CV](${abs('/cv/')})`,
    `- [GitHub](${site.links.github})`,
    '',
  ];
  return new Response(lines.join('\n'), { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
};
