import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const configPath = path.join(__dirname, 'config.json');
const outDir = path.join(__dirname, 'data');
const outFile = path.join(outDir, 'github.json');

const PROFILE_QUERY = `
  query($login: String!) {
    user(login: $login) {
      login
      followers {
        totalCount
      }
      pullRequests {
        totalCount
      }
      issues {
        totalCount
      }
      repositories(ownerAffiliations: OWNER, isFork: false, privacy: PUBLIC) {
        totalCount
      }
      contributionsCollection {
        totalCommitContributions
        totalPullRequestContributions
        totalIssueContributions
        totalRepositoryContributions
        restrictedContributionsCount
        contributionCalendar {
          totalContributions
          weeks {
            contributionDays {
              date
              contributionCount
              contributionLevel
            }
          }
        }
      }
    }
  }
`;

const REPOS_QUERY = `
  query($login: String!, $cursor: String) {
    user(login: $login) {
      repositories(
        ownerAffiliations: OWNER
        isFork: false
        privacy: PUBLIC
        first: 100
        after: $cursor
        orderBy: { field: STARGAZERS, direction: DESC }
      ) {
        pageInfo {
          hasNextPage
          endCursor
        }
        nodes {
          nameWithOwner
          name
          stargazerCount
          languages(first: 10, orderBy: { field: SIZE, direction: DESC }) {
            edges {
              size
              node {
                name
                color
              }
            }
          }
        }
      }
    }
  }
`;

const CONTRIBUTED_REPOS_QUERY = `
  query($login: String!) {
    user(login: $login) {
      repositoriesContributedTo(
        first: 100
        contributionTypes: [COMMIT, PULL_REQUEST]
        includeUserRepositories: false
        privacy: PUBLIC
      ) {
        nodes {
          nameWithOwner
          languages(first: 10, orderBy: { field: SIZE, direction: DESC }) {
            edges {
              size
              node {
                name
                color
              }
            }
          }
        }
      }
    }
  }
`;

const SINGLE_REPO_QUERY = `
  query($owner: String!, $name: String!) {
    repository(owner: $owner, name: $name) {
      nameWithOwner
      languages(first: 10, orderBy: { field: SIZE, direction: DESC }) {
        edges {
          size
          node {
            name
            color
          }
        }
      }
    }
  }
`;

async function graphql(token, query, variables) {
  const res = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      'User-Agent': 'profile-cards-fetcher',
    },
    body: JSON.stringify({ query, variables }),
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`GitHub API HTTP ${res.status}: ${body}`);
  }

  const json = await res.json();
  if (json.errors && json.errors.length > 0) {
    throw new Error(`GitHub GraphQL error: ${JSON.stringify(json.errors)}`);
  }
  return json.data;
}

function computeStreaks(days) {
  // days is sorted chronologically ascending (YYYY-MM-DD)
  let longest = { count: 0, start: '', end: '' };
  let runCount = 0;
  let runStart = '';

  for (const day of days) {
    if (day.contributionCount > 0) {
      if (runCount === 0) runStart = day.date;
      runCount += 1;
      if (runCount >= longest.count) {
        longest = { count: runCount, start: runStart, end: day.date };
      }
    } else {
      runCount = 0;
      runStart = '';
    }
  }

  // Current streak: walk backwards from the last day; allow today to be 0 if yesterday had activity
  let current = { count: 0, start: '', end: '' };
  if (days.length > 0) {
    let idx = days.length - 1;
    if (days[idx].contributionCount === 0 && idx > 0 && days[idx - 1].contributionCount > 0) {
      idx -= 1;
    }
    if (days[idx].contributionCount > 0) {
      const end = days[idx].date;
      let start = end;
      let count = 0;
      while (idx >= 0 && days[idx].contributionCount > 0) {
        start = days[idx].date;
        count += 1;
        idx -= 1;
      }
      current = { count, start, end };
    }
  }

  return { longest, current };
}

async function main() {
  const token = process.env.GITHUB_TOKEN?.trim();
  if (!token) {
    console.log('GITHUB_TOKEN is not set — skipping live fetch. Render will use cached or sample data.');
    process.exit(0);
  }

  const configRaw = await fs.readFile(configPath, 'utf8');
  const config = JSON.parse(configRaw);
  const login = config.username;

  if (!login) {
    throw new Error(`Missing "username" in ${path.relative(rootDir, configPath)}`);
  }

  console.log(`Fetching GitHub GraphQL data for ${login}...`);
  const profileData = await graphql(token, PROFILE_QUERY, { login });
  const user = profileData?.user;
  if (!user) {
    throw new Error(`GitHub user "${login}" not found.`);
  }

  const excludedLangs = new Set(
    (config.languages?.exclude || ['Jupyter Notebook']).map((name) => name.toLowerCase().trim())
  );
  const includeRepos = Array.isArray(config.languages?.includeRepos) ? config.languages.includeRepos : [];

  let cursor = null;
  let hasNextPage = true;
  let totalStars = 0;
  const seenRepos = new Set();
  const languageMap = new Map();

  function addRepoLanguages(repo) {
    if (!repo?.nameWithOwner || seenRepos.has(repo.nameWithOwner.toLowerCase())) return;
    seenRepos.add(repo.nameWithOwner.toLowerCase());
    for (const edge of repo.languages?.edges || []) {
      const name = edge.node?.name;
      const size = edge.size || 0;
      const color = edge.node?.color || '#888888';
      if (!name || size <= 0) continue;
      if (excludedLangs.has(name.toLowerCase().trim())) continue;
      const prev = languageMap.get(name) || { name, size: 0, color };
      prev.size += size;
      if (!prev.color && color) prev.color = color;
      languageMap.set(name, prev);
    }
  }

  while (hasNextPage) {
    const repoData = await graphql(token, REPOS_QUERY, { login, cursor });
    const repoConn = repoData.user.repositories;
    for (const repo of repoConn.nodes || []) {
      totalStars += repo.stargazerCount || 0;
      addRepoLanguages(repo);
    }
    hasNextPage = Boolean(repoConn.pageInfo?.hasNextPage);
    cursor = repoConn.pageInfo?.endCursor || null;
  }

  // Also include public org/collaborator repos where the user contributed commits or PRs
  try {
    const contribData = await graphql(token, CONTRIBUTED_REPOS_QUERY, { login });
    for (const repo of contribData.user?.repositoriesContributedTo?.nodes || []) {
      addRepoLanguages(repo);
    }
  } catch (err) {
    console.warn(`Warning: could not fetch contributed repositories: ${err.message}`);
  }

  // Also include explicitly listed repos (e.g., team forks or org backends in config.languages.includeRepos)
  for (const slug of includeRepos) {
    const [owner, name] = String(slug).split('/');
    if (!owner || !name) continue;
    try {
      const extraData = await graphql(token, SINGLE_REPO_QUERY, { owner, name });
      addRepoLanguages(extraData.repository);
    } catch (err) {
      console.warn(`Warning: could not fetch included repo "${slug}": ${err.message}`);
    }
  }

  const totalLangSize = Array.from(languageMap.values()).reduce((sum, l) => sum + l.size, 0);
  const languages = Array.from(languageMap.values())
    .sort((a, b) => b.size - a.size)
    .map((l) => ({
      name: l.name,
      size: l.size,
      color: l.color,
      percent: totalLangSize > 0 ? Number(((l.size / totalLangSize) * 100).toFixed(2)) : 0,
    }));

  const weeks = user.contributionsCollection.contributionCalendar.weeks || [];
  const days = weeks.flatMap((w) => w.contributionDays || []);
  const streaks = computeStreaks(days);

  const commits =
    (user.contributionsCollection.totalCommitContributions || 0) +
    (user.contributionsCollection.restrictedContributionsCount || 0);

  const payload = {
    isSample: false,
    fetchedAt: new Date().toISOString(),
    login: user.login,
    followers: user.followers.totalCount || 0,
    stats: {
      commits,
      prs: user.pullRequests.totalCount || 0,
      issues: user.issues.totalCount || 0,
      stars: totalStars,
      repos: user.repositories.totalCount || 0,
    },
    languages,
    calendar: {
      totalContributions: user.contributionsCollection.contributionCalendar.totalContributions || 0,
      weeks: weeks.map((w) => ({
        contributionDays: (w.contributionDays || []).map((d) => ({
          date: d.date,
          contributionCount: d.contributionCount,
          level: levelToIndex(d.contributionLevel),
        })),
      })),
    },
    streaks,
  };

  await fs.mkdir(outDir, { recursive: true });
  await fs.writeFile(outFile, JSON.stringify(payload, null, 2) + '\n', 'utf8');
  console.log(`Saved GitHub data to ${path.relative(rootDir, outFile)}`);
}

function levelToIndex(level) {
  switch (level) {
    case 'FIRST_QUARTILE':
      return 1;
    case 'SECOND_QUARTILE':
      return 2;
    case 'THIRD_QUARTILE':
      return 3;
    case 'FOURTH_QUARTILE':
      return 4;
    default:
      return 0;
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
