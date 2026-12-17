import { convertNetflixHistory, isNetflixHistory, matchEpisode } from '../netflix';
import { buildRowKey } from '../../utils/rowKey';

test('detects Netflix downloads without claiming generic CSVs', () => {
  expect(isNetflixHistory('folder/NetflixViewingHistory (1).csv')).toBe(true);
  expect(isNetflixHistory('movies.csv')).toBe(false);
});

test('maps US dates, series, rewatches and films with subtitles', () => {
  const [tv, movies] = convertNetflixHistory([
    'Title,Date',
    '"Space: Beyond: Season 2: Hello, World: Part 1","7/13/26"',
    '"Space: Beyond: Season 2: Hello, World: Part 1","7/12/26"',
    'Short: Limited Series: Episode 3,1/2/2024',
    'Film: The Return,11/12/23',
  ].join('\n'));
  expect(tv.rows).toHaveLength(3);
  expect(tv.rows[0]).toMatchObject({ season: '2', netflixEpisode: 'Hello, World: Part 1', date: '2026-07-13' });
  expect(buildRowKey(tv.rows[0], tv.mapping)?.key).toBe('Space: Beyond::tv');
  expect(tv.rows[2]).toMatchObject({ season: '1', episode: '3', date: '2024-01-02' });
  expect(buildRowKey(movies.rows[0], movies.mapping)?.key).toBe('Film: The Return::movie');
  expect(movies.rows[0].date).toBe('2023-11-12');
});

test('matches only unique normalized episode names', () => {
  const episode = { name: 'Hello, World!', episode_number: 8 };
  expect(matchEpisode('hello world', [episode])).toBe(8);
  expect(matchEpisode('hello world', [episode, episode])).toBeUndefined();
  expect(matchEpisode('other', [episode])).toBeUndefined();
});

test('rejects invalid dates', () => {
  expect(() => convertNetflixHistory('Title,Date\nFilm,2/30/25')).toThrow(/date/);
});

test('infers unlabeled episodes and preserves the longest recurring prefix', () => {
  const [tv] = convertNetflixHistory([
    'Title,Date', 'Show: Pilot: Part 1,1/1/26', 'Show: Next,1/2/26',
    'Other: Episode 1,1/3/26',
    ...['A', 'B', 'C', 'D'].map(name => 'Series: Subtitle: ' + name + ',1/4/26'),
  ].join('\n'));
  expect(tv.rows[1]).toMatchObject({ title: 'Show', season: '1', netflixEpisode: 'Next' });
  expect(tv.rows[2]).toMatchObject({ title: 'Other', episode: '1' });
  expect(tv.rows[3].title).toBe('Series: Subtitle');
});
