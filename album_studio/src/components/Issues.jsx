import { Fragment, useState } from 'react';

import { countIssues } from '../description.js';

const LABELS = { error: 'error', warning: 'warning', info: 'note' };

// `code` spans written between backticks
export function Text({ text }) {
  return text.split(/`([^`]+)`/).map((part, index) =>
    index % 2 ? <code key={index}>{part}</code> : <Fragment key={index}>{part}</Fragment>
  );
}

function plural(count, word) {
  return `${count} ${word}${count === 1 ? '' : 's'}`;
}

export function IssueCounts({ issues, levels = ['error', 'warning', 'info'] }) {
  const counts = countIssues(issues);

  return (
    <span className="issue-counts">
      {levels
        .filter((level) => counts[level] > 0)
        .map((level) => (
          <span key={level} className={`count count-${level}`} title={plural(counts[level], LABELS[level])}>
            {counts[level]}
          </span>
        ))}
    </span>
  );
}

export function IssueList({ issues }) {
  return (
    <ul className="issue-list">
      {issues.map((issue, index) => (
        <li key={index} className={`issue issue-${issue.level}`}>
          <span className="issue-level">{LABELS[issue.level]}</span>
          {issue.line ? <span className="issue-line">line {issue.line}</span> : null}
          <span className="issue-text">
            <Text text={issue.text} />
          </span>
        </li>
      ))}
    </ul>
  );
}

// An album's problems, folded to one line unless there is an error
export function AlbumIssues({ issues }) {
  const counts = countIssues(issues);
  const [open, setOpen] = useState(counts.error > 0);

  if (issues.length === 0) return <div className="album-issues clean">No problems found in this album’s files.</div>;

  const summary = ['error', 'warning', 'info']
    .filter((level) => counts[level] > 0)
    .map((level) => plural(counts[level], LABELS[level]))
    .join(' · ');

  return (
    <div className={`album-issues${open ? ' open' : ''}`}>
      <button className="album-issues-toggle" onClick={() => setOpen(!open)}>
        <span className="caret">{open ? '▾' : '▸'}</span> Checks: {summary}
      </button>
      {open ? <IssueList issues={issues} /> : null}
    </div>
  );
}
