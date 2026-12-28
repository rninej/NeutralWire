import { Star } from 'lucide-react'

export const GITHUB_REPO_URL = 'https://github.com/rninej/NeutralWire'

/**
 * Quiet link to the GitHub repository. No star count is shown, so it can
 * never go stale. Inline by default; pass className to match a page's style.
 */
export function StarOnGitHub({ className = '' }: { className?: string }) {
  return (
    <a
      href={GITHUB_REPO_URL}
      target="_blank"
      rel="noopener noreferrer"
      className={className || 'inline-flex items-center gap-1 hover:underline'}
    >
      <Star className="h-3.5 w-3.5" aria-hidden />
      Star on GitHub
    </a>
  )
}
