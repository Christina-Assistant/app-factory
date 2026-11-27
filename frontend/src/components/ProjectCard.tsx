import { FolderGit2, Pencil } from 'lucide-react';
import { Link } from 'react-router-dom';
import { STACK_LABELS, formatDate } from '../constants';
import type { Project } from '../types';
import StatusPill from './StatusPill';

interface Props {
  project: Project;
  onEdit?: () => void;
}

export default function ProjectCard({ project, onEdit }: Props) {
  const initials = project.name.slice(0, 2).toUpperCase();

  return (
    <article className="project-card">
      <Link to={`/projects/${project.id}`} className="project-card-link">
        <div className={`project-cover${project.cover_url ? ' has-image' : ''}`}>
          {project.cover_url ? (
            <img src={project.cover_url} alt="" />
          ) : (
            <span>{initials}</span>
          )}
          <StatusPill status={project.status} />
        </div>
        <div className="project-body">
          <div className="project-title-row">
            <h3>{project.name}</h3>
            <span className="stack-badge">
              {STACK_LABELS[project.target_stack] ?? project.target_stack}
            </span>
          </div>
          <p>{project.description || '还没有描述'}</p>
          {project.repo_path ? (
            <div className="repo-line">
              <FolderGit2 size={13} />
              <span>{project.repo_path}</span>
            </div>
          ) : null}
        </div>
      </Link>
      <footer className="project-foot">
        <span>更新 {formatDate(project.updated_at)}</span>
        {onEdit ? (
          <button className="text-btn" onClick={onEdit}>
            <Pencil size={13} />
            编辑
          </button>
        ) : null}
      </footer>
    </article>
  );
}
