import { appendFile } from 'node:fs/promises';
export function issueLines(issues) {
  // A fenced, indented block keeps scraped titles and error text out of Markdown markup.
  return issues.slice(0, 100).map(
    (issue) =>
      '    ' +
      [issue.title, issue.episode == null ? '' : 'episode ' + issue.episode, issue.error || issue.reason]
        .filter(Boolean)
        .join(' — ')
        .replace(/[\r\n]/g, ' '),
  );
}

export async function summary(lines) {
  if (process.env.GITHUB_STEP_SUMMARY)
    await appendFile(process.env.GITHUB_STEP_SUMMARY, lines.join('\n\n') + '\n\n');
}

// Per-title failures are recoverable. Never hide a stopped worker or a run
// where nothing could be collected or verified.
export function syncStatus(issues, progress) {
  if (!issues.length) return 'success';
  if (!progress || issues.some(i => i.fatal || (i.catalogId == null && !i.optional))) return 'failed';
  return 'partial';
}

// Store only public reason codes, never server responses, URLs or tokens.
export function publicIssues(issues) {
  return issues.slice(0, 100).map(({episode, error}) => {
    const code = /HTTP 403|Access challenge/.test(error) ? 'denied'
      : /unsupported external|No supported|Unsupported Anime Slayer/.test(error) ? 'unsupported'
      : /timeout|timed out|player not ready|deadline/i.test(error) ? 'timeout'
      : /active episode/.test(error) ? 'mismatch'
      : /Missing GitHub Release/.test(error) ? 'missing_file'
      : episode == null ? 'source' : 'video';
    return {episode: Number(episode) || null, code};
  });
}
