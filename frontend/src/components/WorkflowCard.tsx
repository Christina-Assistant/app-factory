import { ChevronRight, GitBranch } from 'lucide-react';
import { Link } from 'react-router-dom';
import { formatDate } from '../constants';
import type { WorkflowSummary } from '../types';
import StatusPill from './StatusPill';

export default function WorkflowCard({ workflow }: { workflow: WorkflowSummary }) {
  return (
    <Link to={`/workflows/${workflow.id}`} className="workflow-card">
      <div className="workflow-card-top">
        <StatusPill status={workflow.status} kind="workflow" />
        <span className="workflow-date">{formatDate(workflow.updated_at)}</span>
      </div>
      <h3>{workflow.name}</h3>
      <div className="workflow-project">
        <GitBranch size={13} />
        {workflow.project_name}
      </div>
      <span className="workflow-go">
        <ChevronRight size={15} />
      </span>
    </Link>
  );
}
