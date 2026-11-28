import { useState, type FormEvent } from 'react';
import { ArrowRight, LockKeyhole } from 'lucide-react';
import { Link } from 'react-router-dom';
import { api, type AuthStatus } from '../api';
import AuthFrame from '../components/AuthFrame';

interface Props {
  onAuthenticated: (status: AuthStatus) => void;
}

export default function LoginPage({ onAuthenticated }: Props) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      onAuthenticated(await api.auth.login(username, password));
    } catch (submitError) {
      setError((submitError as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthFrame
      icon={<LockKeyhole size={20} />}
      title="欢迎回来"
      description="登录后继续管理你的项目与工作流。"
      footer={
        <p className="auth-switch">
          还没有账号？ <Link to="/register">注册账号</Link>
        </p>
      }
    >
      <form className="auth-form" onSubmit={submit}>
        <div className="auth-field">
          <label htmlFor="auth-username">用户名</label>
          <input
            id="auth-username"
            name="username"
            type="text"
            value={username}
            onChange={(event) => setUsername(event.target.value)}
            placeholder="输入用户名"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            maxLength={32}
            required
            autoFocus
          />
        </div>

        <div className="auth-field">
          <label htmlFor="auth-password">密码</label>
          <input
            id="auth-password"
            name="password"
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder="输入密码"
            autoComplete="current-password"
            maxLength={128}
            required
          />
        </div>

        {error ? <p className="auth-error" role="alert">{error}</p> : null}

        <button className="auth-submit" type="submit" disabled={submitting}>
          <span>{submitting ? '正在登录…' : '登录工作区'}</span>
          <ArrowRight size={16} />
        </button>
      </form>
    </AuthFrame>
  );
}
