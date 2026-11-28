import { useState, type FormEvent } from 'react';
import { ArrowRight, UserRoundPlus } from 'lucide-react';
import { Link } from 'react-router-dom';
import { api, type AuthStatus } from '../api';
import AuthFrame from '../components/AuthFrame';

interface Props {
  onAuthenticated: (status: AuthStatus) => void;
}

export default function RegisterPage({ onAuthenticated }: Props) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [passwordConfirm, setPasswordConfirm] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError('');
    if (password !== passwordConfirm) {
      setError('两次输入的密码不一致');
      return;
    }

    setSubmitting(true);
    try {
      onAuthenticated(await api.auth.register(username, password));
    } catch (submitError) {
      setError((submitError as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthFrame
      icon={<UserRoundPlus size={20} />}
      title="创建账号"
      description="注册 App Factory 工作区账号，开始整理你的项目。"
      footer={
        <p className="auth-switch">
          已有账号？ <Link to="/login">返回登录</Link>
        </p>
      }
    >
      <form className="auth-form" onSubmit={submit}>
        <div className="auth-field">
          <label htmlFor="register-username">用户名</label>
          <input
            id="register-username"
            name="username"
            type="text"
            value={username}
            onChange={(event) => setUsername(event.target.value)}
            placeholder="3–32 位字母、数字或 . _ -"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            minLength={3}
            maxLength={32}
            required
            autoFocus
          />
        </div>

        <div className="auth-field">
          <label htmlFor="register-password">密码</label>
          <input
            id="register-password"
            name="new-password"
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder="至少 12 个字符"
            autoComplete="new-password"
            minLength={12}
            maxLength={128}
            required
          />
        </div>

        <div className="auth-field">
          <label htmlFor="register-password-confirm">确认密码</label>
          <input
            id="register-password-confirm"
            name="confirm-password"
            type="password"
            value={passwordConfirm}
            onChange={(event) => setPasswordConfirm(event.target.value)}
            placeholder="再次输入密码"
            autoComplete="new-password"
            minLength={12}
            maxLength={128}
            required
          />
        </div>

        {error ? <p className="auth-error" role="alert">{error}</p> : null}

        <button className="auth-submit" type="submit" disabled={submitting}>
          <span>{submitting ? '正在创建…' : '注册并进入'}</span>
          <ArrowRight size={16} />
        </button>
      </form>
    </AuthFrame>
  );
}
