import { parseCSV } from '../utils/parsers';
import { defaultFieldMapping } from '../utils/storage';
import { ImportedDataset } from './tvtime';

export function isNetflixHistory(name: string) {
  return /(?:^|[\\/])NetflixViewingHistory(?: \(\d+\))?\.csv$/i.test(name);
}

function viewingDate(input: string) {
  const match = /^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/.exec(input);
  if (!match) return '';
  const [, month, day, year] = match;
  const iso = (year.length === 2 ? '20' : '') + year + '-' + month.padStart(2, '0') + '-' + day.padStart(2, '0');
  const time = Date.parse(iso);
  return Number.isFinite(time) && new Date(time).toISOString().startsWith(iso) ? iso : '';
}

const seasonPattern = /^(.+?): (?:(?:Season|Book|Part) (\d+)|Limited Series|Miniseries): (.+)$/i;

export function convertNetflixHistory(text: string, prefix = 'Netflix'): ImportedDataset[] {
  const { headers, rows } = parseCSV(text);
  if (!headers.includes('Title') || !headers.includes('Date')) {
    throw new Error('Netflix viewing history requires Title and Date columns.');
  }

  // Some shows omit the season label. Prefer the longest recurring series prefix.
  const prefixes = new Map<string, Set<string>>();
  const known = new Set<string>();
  for (const { Title: title } of rows) {
    const match = title.match(seasonPattern);
    if (match) {
      known.add(match[1]);
      continue;
    }
    const standalone = /^(.+?): (?:Episode \d+$|Pilot(?:$|: Part \d+$)|Chapter (?:One|\d+): )/i.exec(title);
    if (standalone) known.add(standalone[1]);
    for (let i = title.indexOf(': '); i > 0; i = title.indexOf(': ', i + 2)) {
      const prefix = title.slice(0, i);
      if (!prefixes.has(prefix)) prefixes.set(prefix, new Set());
      prefixes.get(prefix)!.add(title.slice(i + 2));
    }
  }

  const movies: Record<string, string>[] = [];
  const episodes: Record<string, string>[] = [];
  for (const { Title: title, Date: input } of rows) {
    if (!title) continue;
    const date = viewingDate(input);
    if (!date) throw new Error('Invalid Netflix date "' + input + '". Expected M/D/YY or M/D/YYYY.');
    const match = title.match(seasonPattern);
    let series = match?.[1];
    if (!series) {
      for (let i = title.lastIndexOf(': '); i > 0; i = title.lastIndexOf(': ', i - 1)) {
        const prefix = title.slice(0, i);
        if (known.has(prefix) || (prefixes.get(prefix)?.size ?? 0) >= 4) {
          series = prefix;
          break;
        }
      }
    }
    if (!series) {
      movies.push({ title, date });
      continue;
    }
    const netflixEpisode = match?.[3] || title.slice(series.length + 2);
    const episode = /^Episode (\d+)$/i.exec(netflixEpisode)?.[1] || '';
    episodes.push({ title: series, season: match?.[2] || '1', episode, netflixEpisode, date });
  }

  return [episodes, movies].filter(group => group.length).map(group => {
    const tv = group === episodes;
    return {
      fileName: prefix + (tv ? '/seen-episodes' : '/seen-movies'),
      category: 'seen', headers: Object.keys(group[0]), rows: group,
      mapping: {
        ...defaultFieldMapping, title: 'title', date: 'date', category: 'seen',
        hasSeries: tv, hasMovies: !tv, season: tv ? 'season' : '', episode: tv ? 'episode' : '',
        savedAt: new Date().toISOString(),
      },
    };
  });
}

export interface SeasonEpisode { name: string; episode_number: number }

const punctuation = new RegExp('[^\\p{L}\\p{N}]+', 'gu');

export function matchEpisode(title: string, episodes: SeasonEpisode[]) {
  const normalize = (s: string) => s.toLowerCase().replace(punctuation, '');
  const key = normalize(title);
  const matches = episodes.filter(e => key && normalize(e.name || '') === key);
  return matches.length === 1 ? matches[0].episode_number : undefined;
}

