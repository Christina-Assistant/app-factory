import type { ReactNode } from 'react';

interface Props {
  icon: ReactNode;
  title: string;
  description: string;
  children: ReactNode;
  footer: ReactNode;
}

export default function AuthFrame({
  icon,
  title,
  description,
  children,
  footer,
}: Props) {
  return (
    <main className="auth-page">
      <div className="auth-layout">
        <section className="auth-story" aria-label="App Factory 简介">
          <div className="auth-brand">
            <span className="brand-mark" aria-hidden="true">AF</span>
            <div>
              <strong>App Factory</strong>
              <span>应用工作台</span>
            </div>
          </div>

          <div className="auth-intro">
            <p className="auth-context">项目 · 设计 · 实现</p>
            <h1>让每个应用，<br />都有清晰的建造过程。</h1>
            <p className="auth-description">
              把项目、界面参考和实施工作流放在同一处，专注把想法做成产品。
            </p>
          </div>

          <div className="auth-workflow" aria-label="工作区内容">
            <span>项目</span>
            <i aria-hidden="true" />
            <span>界面参考</span>
            <i aria-hidden="true" />
            <span>工作流</span>
          </div>

          <div className="auth-local-note">
            <span className="auth-status-dot" />
            <span>登录后进入你的工作区</span>
          </div>
        </section>

        <section className="auth-panel">
          <div className="auth-panel-icon" aria-hidden="true">{icon}</div>
          <h2>{title}</h2>
          <p className="auth-panel-copy">{description}</p>
          {children}
          <div className="auth-security-note">{footer}</div>
        </section>
      </div>
    </main>
  );
}
