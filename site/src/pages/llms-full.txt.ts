// /llms-full.txt: the full text of every project article in one file, for language-model crawlers
// and answer engines that read a whole site in one fetch (llmstxt.org convention).
import type { APIRoute } from 'astro';
import { getCollection } from 'astro:content';
import { site } from '../data/site';
import { projects } from '../data/projects';
import { publications } from '../data/publications';

export const GET: APIRoute = async () => {
  const abs = (p: string) => new URL(p, site.url).href;
  const posts = await getCollection('posts');
  const out: string[] = [
    `# ${site.name} — full text`,
    '',
    `> ${site.description}`,
    '',
    `Author: ${site.name} (also written ${site.alternateNames.slice(0, 2).join(', ')}). ORCID: ${site.links.orcid}. GitHub: ${site.links.github}. Website: ${site.url}`,
    'PhD in theoretical physics (TU Berlin); postdoc and JSPS fellow at Saitama University; based in Tokyo.',
    '',
    '## Publications',
    '',
    ...publications.map((p) => {
      const link = p.links?.find((l) => l.label === 'DOI' || l.label === 'arXiv');
      return `- ${p.authors}, "${p.title}", ${p.venue} (${p.year})${p.status === 'Preprint' ? ' [preprint]' : ''}${link ? `: ${link.href}` : ''}`;
    }),
    '',
  ];
  for (const p of projects) {
    const post = posts.find((x) => x.id === p.slug);
    const repos = (p.links ?? []).map((l) => `${l.label}: ${l.href}`).join(' · ');
    out.push('', '---', '', `# ${p.title}`, '', `URL: ${abs(`/projects/${p.slug}/`)}`, `Status: ${p.status} · ${p.year} · ${p.tags.join(', ')}`);
    if (repos) out.push(`Links: ${repos}`);
    out.push('', p.summary, '', ...p.description.flatMap((d) => [d, '']));
    if (p.caveats?.length) out.push('Caveats:', ...p.caveats.map((c) => `- ${c}`), '');
    if (post?.body) out.push(post.body.replace(/<figure>[\s\S]*?<\/figure>/g, '').trim(), '');
  }
  return new Response(out.join('\n'), { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
};
