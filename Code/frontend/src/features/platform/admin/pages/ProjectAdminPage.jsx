import ProjectsBrowser from '../components/ProjectsBrowser.jsx';

export default function ProjectAdminPage() {
  return (
    <div className="page-stack">
      <div className="page-header">
        <h1>All projects</h1>
      </div>
      <p className="muted">
        Every registered project with its stage, supervisor and team. Open a project to see its
        details.
      </p>
      <ProjectsBrowser />
    </div>
  );
}
