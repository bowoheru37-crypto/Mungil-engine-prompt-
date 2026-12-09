/**
 * GitHubIssueService (Mungil Engine V7 — GitHub Integration Module).
 * Fetches, classifies, and tracks active bugs and feature requests for the
 * currently active GitHub repository via /api/github/issues (server-held OAuth token
 * + strict validation), with curated offline fallback when rate-limited or offline.
 */

import { CURATED_GITHUB_PLUGINS } from './githubConnectors';
import { hashPromptSeed } from './proceduralPipeline';
import type {
  GitHubIssueFetchResult,
  GitHubIssueItem,
  GitHubIssueKind,
  GitHubIssueLabel,
  GitHubIssueTriageStatus,
} from './types';

function isStrictRepoSlug(repo: string): boolean {
  if (!repo || repo.includes('..')) return false;
  const parts = repo.split('/');
  if (parts.length !== 2) return false;
  return parts.every((part) => /^[A-Za-z0-9](?:[A-Za-z0-9_.-]{0,98}[A-Za-z0-9])?$/.test(part));
}

export function sanitizeGitHubIssueUrl(rawUrl: string, fallbackRepo: string): string {
  const trimmed = (rawUrl || '').trim();
  if (trimmed.startsWith('https://github.com/')) {
    return trimmed;
  }
  const safeRepo = isStrictRepoSlug(fallbackRepo) ? fallbackRepo : 'VAST-AI-Research/TripoSR';
  return `https://github.com/${safeRepo}/issues`;
}

export function classifyIssueKind(labels: GitHubIssueLabel[], title: string): GitHubIssueKind {
  const labelText = labels.map((l) => l.name.toLowerCase()).join(' ');
  const combined = `${labelText} ${title.toLowerCase()}`;
  if (/(^|\b)(bug|crash|fix|defect|error|regression|oom|npe|leak|broken)(\b|$)/.test(combined)) {
    return 'bug';
  }
  if (/(^|\b)(enhancement|feature|request|proposal|roadmap|support|add)(\b|$)/.test(combined)) {
    return 'feature';
  }
  return 'other';
}

export function resolveActiveGitHubRepoSlug(
  activeGitHubRepoId: string,
  adoptedBundleRepo?: string | null,
  customRepoSlug?: string | null
): string {
  const custom = (customRepoSlug ?? '').trim();
  if (isStrictRepoSlug(custom) && activeGitHubRepoId.startsWith('custom_')) {
    return custom;
  }
  if (adoptedBundleRepo && isStrictRepoSlug(adoptedBundleRepo.trim())) {
    const matchedById = CURATED_GITHUB_PLUGINS.find((p) => p.id === activeGitHubRepoId);
    if (!matchedById || matchedById.repo.toLowerCase() === adoptedBundleRepo.trim().toLowerCase()) {
      return adoptedBundleRepo.trim();
    }
  }
  const plugin = CURATED_GITHUB_PLUGINS.find(
    (p) => p.id === activeGitHubRepoId || p.repo.toLowerCase() === activeGitHubRepoId.toLowerCase()
  );
  if (plugin) return plugin.repo;
  if (isStrictRepoSlug(activeGitHubRepoId.trim())) {
    return activeGitHubRepoId.trim();
  }
  return CURATED_GITHUB_PLUGINS[0]?.repo ?? 'VAST-AI-Research/TripoSR';
}

function summarizeIssueCounts(issues: GitHubIssueItem[]): GitHubIssueFetchResult['counts'] {
  let bugs = 0;
  let features = 0;
  let other = 0;
  for (const issue of issues) {
    if (issue.kind === 'bug') bugs++;
    else if (issue.kind === 'feature') features++;
    else other++;
  }
  return {
    total: issues.length,
    bugs,
    features,
    other,
  };
}

function buildCuratedFallbackIssues(repo: string): GitHubIssueItem[] {
  const seed = hashPromptSeed(repo);
  const shortName = repo.split('/')[1] || repo;
  const baseUrl = `https://github.com/${repo}/issues`;

  return [
    {
      id: seed + 101,
      number: (seed % 400) + 12,
      title: `[Bug] Clamp ${shortName} vertex buffer allocation <= 800 tris on 2GB RAM Android`,
      state: 'open',
      kind: 'bug',
      labels: [
        { name: 'bug', color: 'd73a4a' },
        { name: 'mobile-a70', color: 'f59e0b' },
      ],
      author: 'a70-profiler',
      comments: 4,
      updatedAt: '2026-11-20T09:15:00Z',
      htmlUrl: baseUrl,
      bodyPreview:
        'High-poly import can exceed 35 draw calls on Mali-G57 when LOD1/LOD2 fallback is skipped; auto-decimation enforces <= 800 runtime tris.',
    },
    {
      id: seed + 202,
      number: (seed % 400) + 19,
      title: `[Feature] Export ${shortName} shader preset to GLSL ES 1.00 + ASTC 6x6 atlas`,
      state: 'open',
      kind: 'feature',
      labels: [
        { name: 'enhancement', color: '0ea5e9' },
        { name: 'shader', color: '10b981' },
      ],
      author: 'mungil-studio',
      comments: 2,
      updatedAt: '2026-11-22T14:40:00Z',
      htmlUrl: baseUrl,
      bodyPreview:
        'Add one-click GLSL ES 1.00 precision mediump float adaptation and single-atlas material packing inside Studio Workspace.',
    },
    {
      id: seed + 303,
      number: (seed % 400) + 27,
      title: `[Bug] Prevent texture mipmap OOM spike during rapid ${shortName} scene reload`,
      state: 'open',
      kind: 'bug',
      labels: [{ name: 'bug', color: 'd73a4a' }],
      author: 'zero-gc-bot',
      comments: 3,
      updatedAt: '2026-11-23T18:05:00Z',
      htmlUrl: baseUrl,
      bodyPreview:
        'Unloading unpinned biome textures prior to allocating next level keeps heap memory flat under 24 MB.',
    },
    {
      id: seed + 404,
      number: (seed % 400) + 34,
      title: `[Feature] Support direct ${shortName} batch heuristic rescan from Assets tab`,
      state: 'open',
      kind: 'feature',
      labels: [{ name: 'feature-request', color: '8b5cf6' }],
      author: 'studio-dev',
      comments: 1,
      updatedAt: '2026-11-24T06:20:00Z',
      htmlUrl: baseUrl,
      bodyPreview:
        'Allow developers to inspect synced repository assets directly in the Studio Batch Processor queue.',
    },
  ];
}

export class GitHubIssueService {
  private readonly triageMap = new Map<string, GitHubIssueTriageStatus>();

  private triageKey(repo: string, issueNumber: number): string {
    return `${repo.toLowerCase()}#${issueNumber}`;
  }

  getIssueTriageStatus(repo: string, issueNumber: number): GitHubIssueTriageStatus {
    return this.triageMap.get(this.triageKey(repo, issueNumber)) ?? 'open';
  }

  setIssueTriageStatus(repo: string, issueNumber: number, status: GitHubIssueTriageStatus): GitHubIssueTriageStatus {
    this.triageMap.set(this.triageKey(repo, issueNumber), status);
    return status;
  }

  cycleIssueTriageStatus(repo: string, issueNumber: number): GitHubIssueTriageStatus {
    const current = this.getIssueTriageStatus(repo, issueNumber);
    const next: GitHubIssueTriageStatus =
      current === 'open' ? 'in_progress' : current === 'in_progress' ? 'resolved' : 'open';
    return this.setIssueTriageStatus(repo, issueNumber, next);
  }

  filterIssues(
    issues: GitHubIssueItem[],
    kindFilter: 'all' | GitHubIssueKind = 'all',
    query = ''
  ): GitHubIssueItem[] {
    const q = query.trim().toLowerCase();
    return issues.filter((issue) => {
      if (kindFilter !== 'all' && issue.kind !== kindFilter) return false;
      if (!q) return true;
      return (
        issue.title.toLowerCase().includes(q) ||
        issue.bodyPreview.toLowerCase().includes(q) ||
        `#${issue.number}`.includes(q) ||
        issue.labels.some((l) => l.name.toLowerCase().includes(q))
      );
    });
  }

  async fetchActiveIssues(
    repoOrId: string,
    opts?: {
      state?: 'open' | 'closed' | 'all';
      kind?: 'all' | GitHubIssueKind;
      query?: string;
    }
  ): Promise<GitHubIssueFetchResult> {
    const resolvedRepo = resolveActiveGitHubRepoSlug(repoOrId);
    const state = opts?.state ?? 'open';

    if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(resolvedRepo)) {
      const fallback = buildCuratedFallbackIssues('VAST-AI-Research/TripoSR');
      const filtered = this.filterIssues(fallback, opts?.kind ?? 'all', opts?.query ?? '');
      return {
        ok: false,
        repo: resolvedRepo,
        source: 'curated-offline',
        authenticated: false,
        issues: filtered,
        counts: summarizeIssueCounts(fallback),
        note: 'Invalid repository slug; showing offline issue tracker queue.',
      };
    }

    if (typeof fetch === 'function' && (typeof navigator === 'undefined' || navigator.onLine !== false)) {
      try {
        const resp = await fetch('/api/github/issues', {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'MungilEngineV7' },
          body: JSON.stringify({ repo: resolvedRepo, state }),
        });
        if (resp.ok) {
          const data = (await resp.json()) as {
            ok?: boolean;
            authenticated?: boolean;
            issues?: GitHubIssueItem[];
          };
          if (data.ok && Array.isArray(data.issues)) {
            const sanitized: GitHubIssueItem[] = data.issues.map((raw) => {
              const labels: GitHubIssueLabel[] = Array.isArray(raw.labels)
                ? raw.labels.slice(0, 6).map((l) => ({
                    name: String(l.name ?? 'label').slice(0, 32),
                    color: /^[0-9a-fA-F]{6}$/.test(String(l.color ?? '')) ? String(l.color) : '64748b',
                  }))
                : [];
              const title = String(raw.title ?? 'Untitled issue').slice(0, 180);
              return {
                id: Number(raw.id) || hashPromptSeed(title),
                number: Number(raw.number) || 1,
                title,
                state: raw.state === 'closed' ? 'closed' : 'open',
                kind: raw.kind ?? classifyIssueKind(labels, title),
                labels,
                author: String(raw.author ?? 'contributor').slice(0, 48),
                comments: Number(raw.comments) || 0,
                updatedAt: String(raw.updatedAt ?? ''),
                htmlUrl: sanitizeGitHubIssueUrl(String(raw.htmlUrl ?? ''), resolvedRepo),
                bodyPreview: String(raw.bodyPreview ?? '').slice(0, 220),
              };
            });
            const filtered = this.filterIssues(sanitized, opts?.kind ?? 'all', opts?.query ?? '');
            return {
              ok: true,
              repo: resolvedRepo,
              source: 'live-github',
              authenticated: Boolean(data.authenticated),
              issues: filtered,
              counts: summarizeIssueCounts(sanitized),
              note:
                sanitized.length > 0
                  ? `Loaded ${sanitized.length} active ${state} issues from github.com/${resolvedRepo}.`
                  : `No active ${state} issues found on github.com/${resolvedRepo}.`,
            };
          }
        }
      } catch {
        // Fall through cleanly to offline issue tracker fallback
      }
    }

    const fallback = buildCuratedFallbackIssues(resolvedRepo);
    const filtered = this.filterIssues(fallback, opts?.kind ?? 'all', opts?.query ?? '');
    return {
      ok: true,
      repo: resolvedRepo,
      source: 'curated-offline',
      authenticated: false,
      issues: filtered,
      counts: summarizeIssueCounts(fallback),
      note: `Offline / rate-limit safe tracker (${fallback.length} curated issues) for ${resolvedRepo}.`,
    };
  }
}

export const githubIssueService = new GitHubIssueService();
