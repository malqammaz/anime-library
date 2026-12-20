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
