import { useCallback, useEffect, useState } from 'react';
import { History, Save } from 'lucide-react';
import { api } from '../api';
import { formatDateTime } from '../constants';
import type { Snapshot } from '../types';
import Modal from './Modal';
import { useToast } from './Toast';

interface Props {
  projectId: string;
  busy: boolean;
  onClose: () => void;
  onRestore: (snapshotId: string) => void;
  /** 保存当前版本前先把未保存的改动写掉。 */
  onBeforeSave: () => Promise<void>;
}

export default function SnapshotsModal({ projectId, busy, onClose, onRestore, onBeforeSave }: Props) {
  const toast = useToast();
  const [snapshots, setSnapshots] = useState<Snapshot[] | null>(null);

  const load = useCallback(async () => {
    try {
      setSnapshots(await api.design.snapshots(projectId));
    } catch (error) {
      toast((error as Error).message, 'error');
      setSnapshots([]);
    }
  }, [projectId, toast]);

  useEffect(() => {
    void load();
  }, [load]);

  const save = async () => {
    try {
      await onBeforeSave();
      setSnapshots(await api.design.createSnapshot(projectId, '手动保存'));
    } catch (error) {
      toast((error as Error).message, 'error');
    }
  };

  return (
    <Modal title="历史版本" subtitle="删除页面、整批替换和恢复之前都会自动存一份，最多保留 20 份" onClose={onClose}>
      <button type="button" className="btn small" onClick={() => void save()}>
        <Save size={13} />
        保存当前版本
      </button>
      {snapshots === null ? (
        <p className="code-tip">读取中…</p>
      ) : !snapshots.length ? (
        <p className="code-tip">还没有历史版本。</p>
      ) : (
        <ul className="snapshot-list">
          {snapshots.map((snapshot) => (
            <li key={snapshot.id}>
              <div>
                <strong>{snapshot.label}</strong>
                <span>
                  {formatDateTime(snapshot.created_at)} · {snapshot.page_count} 个页面
                </span>
              </div>
              <button
                type="button"
                className="btn small"
                disabled={busy}
                onClick={() => {
                  if (window.confirm('恢复到这个版本？当前内容会先自动保存一份。')) onRestore(snapshot.id);
                }}
              >
                <History size={13} />
                恢复
              </button>
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
}
