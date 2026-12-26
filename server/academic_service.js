// Live Academic Literature & Citation Service (DOI, arXiv & CrossRef)
// Uses Node.js built-in fetch - zero external dependencies.

function buildCiteKey(authorStr, year, titleStr) {
  const firstAuthor = String(authorStr || 'author')
    .split(/and|,/i)[0]
    .trim()
    .split(/\s+/)
    .pop()
    .replace(/[^a-zA-Z]/g, '')
    .toLowerCase() || 'ref';
  const firstWord = String(titleStr || 'paper')
    .replace(/[^a-zA-Z\s]/g, ' ')
    .trim()
    .split(/\s+/)
    .find(w => w.length > 3) || 'work';
  const yr = String(year || '').replace(/[^0-9]/g, '').slice(0, 4) || '2025';
  return `${firstAuthor}${yr}${firstWord.toLowerCase()}`;
}

function decodeXmlEntities(str) {
  return String(str || '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function extractDoi(input) {
  const cleaned = String(input || '').trim()
    .replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, '')
    .replace(/^doi:\s*/i, '');
  return /^10\.\d{4,9}\/[-._;()/:A-Za-z0-9]+$/i.test(cleaned) ? cleaned : null;
}

function extractArxivId(input) {
  const raw = String(input || '').trim();
  const urlMatch = raw.match(/arxiv\.org\/(?:abs|pdf)\/([0-9]{4}\.[0-9]{4,5}(?:v\d+)?|[a-z-]+(?:\.[A-Z]{2})?\/[0-9]{7}(?:v\d+)?)/i);
  if (urlMatch) return urlMatch[1];
  const prefixMatch = raw.match(/^(?:arXiv:)?([0-9]{4}\.[0-9]{4,5}(?:v\d+)?|[a-z-]+(?:\.[A-Z]{2})?\/[0-9]{7}(?:v\d+)?)$/i);
  return prefixMatch ? prefixMatch[1] : null;
}

function parseBibtexFields(bibtex) {
  const keyMatch = bibtex.match(/^@\w+\s*\{\s*([^,]+),/m);
  const titleMatch = bibtex.match(/\btitle\s*=\s*[\{\"]([\s\S]*?)[\}\"](?:,|\s*\n)/i);
  const authorMatch = bibtex.match(/\bauthor\s*=\s*[\{\"]([\s\S]*?)[\}\"](?:,|\s*\n)/i);
  const yearMatch = bibtex.match(/\byear\s*=\s*[\{\"]?(\d{4})[\}\"]?/i);
  const venueMatch = bibtex.match(/\b(?:journal|booktitle|publisher)\s*=\s*[\{\"]([\s\S]*?)[\}\"](?:,|\s*\n)/i);

  return {
    key: keyMatch ? keyMatch[1].trim() : 'citation1',
    title: titleMatch ? titleMatch[1].replace(/[{}]/g, '').replace(/\s+/g, ' ').trim() : 'Untitled Work',
    author: authorMatch ? authorMatch[1].replace(/[{}]/g, '').replace(/\s+/g, ' ').trim() : 'Unknown Author',
    year: yearMatch ? yearMatch[1] : '',
    venue: venueMatch ? venueMatch[1].replace(/[{}]/g, '').replace(/\s+/g, ' ').trim() : '',
    bibtex: bibtex.trim()
  };
}

export async function fetchCitationByQuery(query) {
  const q = String(query || '').trim();
  if (!q) return { success: false, message: 'Enter a DOI, arXiv ID, or paper title.' };

  // 1. Direct DOI resolution (preserve slash between prefix and suffix)
  const doi = extractDoi(q);
  if (doi) {
    const encodedDoi = doi.split('/').map(encodeURIComponent).join('/');
    const resp = await fetch(`https://doi.org/${encodedDoi}`, {
      headers: { Accept: 'application/x-bibtex' },
      signal: AbortSignal.timeout(8000)
    });
    if (!resp.ok) {
      return { success: false, message: `DOI lookup failed (${resp.status}). Check the DOI and try again.` };
    }
    const rawBib = await resp.text();
    const parsed = parseBibtexFields(rawBib);
    return {
      success: true,
      source: 'doi.org',
      results: [{ ...parsed, doi }]
    };
  }

  // 2. Direct arXiv ID resolution
  const arxivId = extractArxivId(q);
  if (arxivId) {
    const resp = await fetch(`https://export.arxiv.org/api/query?id_list=${encodeURIComponent(arxivId)}`, {
      signal: AbortSignal.timeout(8000)
    });
    if (!resp.ok) {
      return { success: false, message: `arXiv lookup failed (${resp.status}).` };
    }
    const xml = await resp.text();
    const entryMatch = xml.match(/<entry>([\s\S]*?)<\/entry>/);
    if (!entryMatch) {
      return { success: false, message: `arXiv paper "${arxivId}" not found.` };
    }
    const entryXml = entryMatch[1];
    const title = decodeXmlEntities((entryXml.match(/<title>([\s\S]*?)<\/title>/) || [])[1] || '');
    const published = (entryXml.match(/<published>(\d{4})/) || [])[1] || '2025';
    const authors = [...entryXml.matchAll(/<author>\s*<name>([\s\S]*?)<\/name>/g)]
      .map(m => decodeXmlEntities(m[1]))
      .filter(Boolean);

    if (!title || authors.length === 0) {
      return { success: false, message: `arXiv ID "${arxivId}" did not return valid metadata.` };
    }

    const authorBib = authors.join(' and ');
    const key = buildCiteKey(authors[0], published, title);
    const bibtex = `@article{${key},\n  author  = {${authorBib}},\n  title   = {${title}},\n  journal = {arXiv preprint arXiv:${arxivId}},\n  year    = {${published}},\n  eprint  = {${arxivId}},\n  archivePrefix = {arXiv}\n}`;

    return {
      success: true,
      source: 'arXiv',
      results: [{ key, title, author: authors.join(', '), year: published, venue: `arXiv:${arxivId}`, bibtex }]
    };
  }

  // 3. CrossRef Keyword / Title Search
  const crUrl = `https://api.crossref.org/works?query=${encodeURIComponent(q)}&rows=5&select=DOI,title,author,published,container-title,volume,page,type`;
  const resp = await fetch(crUrl, {
    headers: { 'User-Agent': 'LatexleafStudio/1.0 (mailto:support@latexleaf.local)' },
    signal: AbortSignal.timeout(9000)
  });
  if (!resp.ok) {
    return { success: false, message: `CrossRef search failed (${resp.status}).` };
  }
  const data = await resp.json();
  const items = data?.message?.items || [];
  if (items.length === 0) {
    return { success: false, message: 'No matching academic publications found.' };
  }

  const results = items.map(item => {
    const title = decodeXmlEntities((item.title && item.title[0]) || 'Untitled');
    const year = String(item.published?.['date-parts']?.[0]?.[0] || '');
    const venue = decodeXmlEntities((item['container-title'] && item['container-title'][0]) || 'Academic Publication');
    const authorsList = (item.author || []).map(a => [a.family, a.given].filter(Boolean).join(', ')).filter(Boolean);
    const authorBib = authorsList.join(' and ') || 'Unknown Author';
    const key = buildCiteKey(authorsList[0] || 'author', year, title);
    const isConf = String(item.type || '').includes('proceedings');
    const entryType = isConf ? 'inproceedings' : 'article';
    const venueField = isConf ? 'booktitle' : 'journal';

    const lines = [
      `@${entryType}{${key},`,
      `  author  = {${authorBib}},`,
      `  title   = {${title}},`,
      `  ${venueField} = {${venue}},`
    ];
    if (year) lines.push(`  year    = {${year}},`);
    if (item.volume) lines.push(`  volume  = {${item.volume}},`);
    if (item.page) lines.push(`  pages   = {${item.page}},`);
    if (item.DOI) lines.push(`  doi     = {${item.DOI}},`);
    lines[lines.length - 1] = lines[lines.length - 1].replace(/,$/, '');
    lines.push('}');

    return {
      key,
      title,
      author: authorsList.slice(0, 3).join(', ') + (authorsList.length > 3 ? ' et al.' : ''),
      year,
      venue,
      doi: item.DOI || '',
      bibtex: lines.join('\n')
    };
  });

  return { success: true, source: 'CrossRef', results };
}
