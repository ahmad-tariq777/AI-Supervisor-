import { useState } from 'react';
import ProjectsBrowser from '../components/ProjectsBrowser.jsx';
import TeamsBrowser from '../components/TeamsBrowser.jsx';

const TABS = [
  { key: 'projects', label: 'Projects' },
  { key: 'teams', label: 'Teams' }
];

export default function OversightPage() {
  const [tab, setTab] = useState('projects');

  return (
    <div className="page-stack">
      <div className="page-header">
        <h1>Oversight</h1>
      </div>
      <p className="muted">
        Read-only inspection of every project and team on the platform. Submitted evidence,
        verification reports and certificate records are added here as those features are released.
      </p>

      <div className="tabs" role="tablist" aria-label="Oversight sections">
        {TABS.map((item) => (
          <button
            key={item.key}
            id={`oversight-tab-${item.key}`}
            className={tab === item.key ? 'tab tab-active' : 'tab'}
            type="button"
            role="tab"
            aria-selected={tab === item.key}
            aria-controls={`oversight-panel-${item.key}`}
            onClick={() => setTab(item.key)}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div
        id={`oversight-panel-${tab}`}
        role="tabpanel"
        aria-labelledby={`oversight-tab-${tab}`}
      >
        {tab === 'projects' ? <ProjectsBrowser /> : <TeamsBrowser />}
      </div>
    </div>
  );
}
