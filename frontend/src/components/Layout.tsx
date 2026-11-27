import { useEffect, useState } from 'react';
import { Database, FolderKanban, GitBranch, Images, LayoutDashboard } from 'lucide-react';
import { NavLink, Outlet } from 'react-router-dom';
import { api } from '../api';

const navItems = [
  { to: '/', label: '总览', icon: LayoutDashboard, end: true },
  { to: '/projects', label: '项目', icon: FolderKanban },
  { to: '/ui-library', label: 'UI 库', icon: Images },
  { to: '/workflows', label: '工作流', icon: GitBranch },
];

export default function Layout() {
  const [databaseStatus, setDatabaseStatus] = useState<
    'checking' | 'connected' | 'disconnected'
  >('checking');

  useEffect(() => {
    let active = true;
    const checkDatabase = async () => {
      try {
        const health = await api.health();
        if (active) {
          setDatabaseStatus(
            health.database ?? (health.status === 'ok' ? 'connected' : 'disconnected')
          );
        }
      } catch {
        if (active) setDatabaseStatus('disconnected');
      }
    };

    void checkDatabase();
    const interval = window.setInterval(checkDatabase, 30_000);
    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, []);

  const statusLabel =
    databaseStatus === 'connected'
      ? '本地数据库已连接'
      : databaseStatus === 'disconnected'
        ? '本地数据库未连接'
        : '正在检查数据库';

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark" aria-hidden="true">AF</div>
          <div>
            <div className="brand-name">App Factory</div>
            <div className="brand-sub">应用工作台</div>
          </div>
        </div>

        <nav className="nav" aria-label="主导航">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) => `nav-item${isActive ? ' active' : ''}`}
              >
                <Icon size={17} />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>

        <div className="sidebar-foot">
          <p>项目、参考素材与工作流</p>
        </div>
      </aside>

      <section className="window-shell" aria-label="App Factory 工作区">
        <header className="window-titlebar">
          <div className="window-appname">
            <span className="window-mark" aria-hidden="true">AF</span>
            <span>App Factory</span>
          </div>
          <span className="window-caption">工作区</span>
          <span className="window-local">本机</span>
        </header>
        <main className="main">
          <Outlet />
        </main>
      </section>

      <footer className="desktop-taskbar" role="status" aria-live="polite">
        <span className="taskbar-mark" aria-hidden="true">AF</span>
        <span className="taskbar-label">App Factory</span>
        <span className="taskbar-divider" aria-hidden="true" />
        <Database size={15} aria-hidden="true" />
        <span
          className={`taskbar-status-dot${databaseStatus === 'connected' ? ' online' : ''}`}
          aria-hidden="true"
        />
        <span className="taskbar-status">{statusLabel}</span>
      </footer>
    </div>
  );
}
