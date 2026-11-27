import { statusLabel } from '../constants';

interface Props {
  status: string;
  kind?: 'project' | 'workflow' | 'step';
}

export default function StatusPill({ status, kind = 'project' }: Props) {
  return (
    <span className={`status-pill s-${status}`}>
      <i />
      {statusLabel(kind, status)}
    </span>
  );
}
