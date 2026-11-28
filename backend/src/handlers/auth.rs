use argon2::{
    password_hash::{rand_core::OsRng, PasswordHash, PasswordHasher, PasswordVerifier, SaltString},
    Argon2,
};
use axum::{
    body::Body,
    extract::{ConnectInfo, State},
    http::{
        header::{COOKIE, SET_COOKIE},
        HeaderMap, HeaderValue, Request, StatusCode,
    },
    middleware::Next,
    response::{IntoResponse, Response},
    Json,
};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use sqlx::FromRow;
use std::net::SocketAddr;
use uuid::Uuid;

use crate::{
    error::AppError,
    handlers::{ensure_local_request, AppState},
};

const SESSION_COOKIE: &str = "app_factory_session";
const SESSION_MAX_AGE: u64 = 7 * 24 * 60 * 60;

#[derive(Debug, Deserialize)]
pub struct Credentials {
    username: String,
    password: String,
}

#[derive(Debug, Clone, Serialize, FromRow)]
pub struct AuthUser {
    pub id: String,
    pub username: String,
}

#[derive(Debug, Serialize)]
pub struct AuthStatus {
    pub setup_required: bool,
    pub user: Option<AuthUser>,
}

#[derive(FromRow)]
struct StoredUser {
    id: String,
    username: String,
    password_hash: String,
}

pub async fn status(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> Result<Json<AuthStatus>, AppError> {
    let setup_completed: bool =
        sqlx::query_scalar("SELECT setup_completed FROM auth_state WHERE id = 1")
            .fetch_one(&state.pool)
            .await?;
    let user = match session_token(&headers) {
        Some(token) => find_session_user(&state, &token).await?,
        None => None,
    };

    Ok(Json(AuthStatus {
        setup_required: !setup_completed,
        user,
    }))
}

pub async fn setup(
    ConnectInfo(peer): ConnectInfo<SocketAddr>,
    headers: HeaderMap,
    State(state): State<AppState>,
    Json(credentials): Json<Credentials>,
) -> Result<Response, AppError> {
    ensure_local_request(peer, &headers)?;
    let (username, password) = validate_credentials(credentials)?;
    let password_hash = hash_password(password).await?;
    let user_id = Uuid::new_v4().to_string();
    let token = new_session_token();
    let hashed_token = hash_token(&token);

    let mut transaction = state.pool.begin().await?;
    let setup_completed: bool =
        sqlx::query_scalar("SELECT setup_completed FROM auth_state WHERE id = 1 FOR UPDATE")
            .fetch_one(&mut *transaction)
            .await?;
    if setup_completed {
        return Err(AppError::conflict("管理员账号已初始化，请登录"));
    }

    sqlx::query("INSERT INTO users (id, username, password_hash) VALUES (?, ?, ?)")
        .bind(&user_id)
        .bind(&username)
        .bind(&password_hash)
        .execute(&mut *transaction)
        .await
        .map_err(map_username_error)?;
    sqlx::query(
        "INSERT INTO auth_sessions (token_hash, user_id, expires_at)
         VALUES (?, ?, DATE_ADD(UTC_TIMESTAMP(), INTERVAL 7 DAY))",
    )
    .bind(&hashed_token)
    .bind(&user_id)
    .execute(&mut *transaction)
    .await?;
    sqlx::query("UPDATE auth_state SET setup_completed = TRUE WHERE id = 1")
        .execute(&mut *transaction)
        .await?;
    transaction.commit().await?;

    respond_with_session(
        StatusCode::CREATED,
        AuthStatus {
            setup_required: false,
            user: Some(AuthUser {
                id: user_id,
                username,
            }),
        },
        &token,
        state.session_cookie_secure,
    )
}

pub async fn register(
    State(state): State<AppState>,
    Json(credentials): Json<Credentials>,
) -> Result<Response, AppError> {
    let (username, password) = validate_credentials(credentials)?;
    let password_hash = hash_password(password).await?;
    let user_id = Uuid::new_v4().to_string();
    let token = new_session_token();
    let hashed_token = hash_token(&token);

    let mut transaction = state.pool.begin().await?;
    let _: bool =
        sqlx::query_scalar("SELECT setup_completed FROM auth_state WHERE id = 1 FOR UPDATE")
            .fetch_one(&mut *transaction)
            .await?;
    sqlx::query("INSERT INTO users (id, username, password_hash) VALUES (?, ?, ?)")
        .bind(&user_id)
        .bind(&username)
        .bind(&password_hash)
        .execute(&mut *transaction)
        .await
        .map_err(map_username_error)?;
    sqlx::query("UPDATE auth_state SET setup_completed = TRUE WHERE id = 1")
        .execute(&mut *transaction)
        .await?;
    sqlx::query(
        "INSERT INTO auth_sessions (token_hash, user_id, expires_at)
         VALUES (?, ?, DATE_ADD(UTC_TIMESTAMP(), INTERVAL 7 DAY))",
    )
    .bind(&hashed_token)
    .bind(&user_id)
    .execute(&mut *transaction)
    .await?;
    transaction.commit().await?;

    respond_with_session(
        StatusCode::CREATED,
        AuthStatus {
            setup_required: false,
            user: Some(AuthUser {
                id: user_id,
                username,
            }),
        },
        &token,
        state.session_cookie_secure,
    )
}

pub async fn login(
    State(state): State<AppState>,
    Json(credentials): Json<Credentials>,
) -> Result<Response, AppError> {
    let username = credentials.username.trim();
    if username.is_empty() || credentials.password.is_empty() {
        return Err(AppError::unauthorized("用户名或密码不正确"));
    }

    let user = sqlx::query_as::<_, StoredUser>(
        "SELECT id, username, password_hash FROM users WHERE username = ?",
    )
    .bind(username)
    .fetch_optional(&state.pool)
    .await?
    .ok_or_else(|| AppError::unauthorized("用户名或密码不正确"))?;

    if !verify_password(credentials.password, user.password_hash.clone()).await? {
        return Err(AppError::unauthorized("用户名或密码不正确"));
    }

    let token = new_session_token();
    let hashed_token = hash_token(&token);
    sqlx::query("DELETE FROM auth_sessions WHERE expires_at <= UTC_TIMESTAMP()")
        .execute(&state.pool)
        .await?;
    sqlx::query(
        "INSERT INTO auth_sessions (token_hash, user_id, expires_at)
         VALUES (?, ?, DATE_ADD(UTC_TIMESTAMP(), INTERVAL 7 DAY))",
    )
    .bind(&hashed_token)
    .bind(&user.id)
    .execute(&state.pool)
    .await?;

    respond_with_session(
        StatusCode::OK,
        AuthStatus {
            setup_required: false,
            user: Some(AuthUser {
                id: user.id,
                username: user.username,
            }),
        },
        &token,
        state.session_cookie_secure,
    )
}

pub async fn logout(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> Result<Response, AppError> {
    if let Some(token) = session_token(&headers) {
        sqlx::query("DELETE FROM auth_sessions WHERE token_hash = ?")
            .bind(hash_token(&token))
            .execute(&state.pool)
            .await?;
    }

    let mut response = StatusCode::NO_CONTENT.into_response();
    response.headers_mut().insert(
        SET_COOKIE,
        cookie_header("", 0, state.session_cookie_secure)?,
    );
    Ok(response)
}

pub async fn require_auth(
    State(state): State<AppState>,
    request: Request<Body>,
    next: Next,
) -> Result<Response, AppError> {
    let token =
        session_token(request.headers()).ok_or_else(|| AppError::unauthorized("请先登录"))?;
    let token_hash = hash_token(&token);
    let valid: bool = sqlx::query_scalar(
        "SELECT EXISTS(
            SELECT 1 FROM auth_sessions
            WHERE token_hash = ? AND expires_at > UTC_TIMESTAMP()
        )",
    )
    .bind(token_hash)
    .fetch_one(&state.pool)
    .await?;
    if !valid {
        return Err(AppError::unauthorized("登录已过期，请重新登录"));
    }

    Ok(next.run(request).await)
}

async fn find_session_user(state: &AppState, token: &str) -> Result<Option<AuthUser>, AppError> {
    Ok(sqlx::query_as::<_, AuthUser>(
        "SELECT u.id, u.username
         FROM auth_sessions s
         JOIN users u ON u.id = s.user_id
         WHERE s.token_hash = ? AND s.expires_at > UTC_TIMESTAMP()",
    )
    .bind(hash_token(token))
    .fetch_optional(&state.pool)
    .await?)
}

fn validate_credentials(credentials: Credentials) -> Result<(String, String), AppError> {
    let username = credentials.username.trim();
    if !(3..=32).contains(&username.len())
        || !username
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'_' | b'-' | b'.'))
    {
        return Err(AppError::bad_request(
            "用户名需为 3–32 位，只能使用字母、数字、点、横线和下划线",
        ));
    }
    if !(12..=128).contains(&credentials.password.chars().count()) {
        return Err(AppError::bad_request("密码长度需为 12–128 个字符"));
    }

    Ok((username.to_string(), credentials.password))
}

fn map_username_error(error: sqlx::Error) -> AppError {
    if matches!(&error, sqlx::Error::Database(database_error) if database_error.is_unique_violation())
    {
        AppError::conflict("该用户名已被注册")
    } else {
        AppError::from(error)
    }
}

async fn hash_password(password: String) -> Result<String, AppError> {
    tokio::task::spawn_blocking(move || {
        let salt = SaltString::generate(&mut OsRng);
        Argon2::default()
            .hash_password(password.as_bytes(), &salt)
            .map(|hash| hash.to_string())
            .map_err(|_| AppError::internal("密码加密失败"))
    })
    .await
    .map_err(|error| AppError::internal(format!("密码加密任务失败：{error}")))?
}

async fn verify_password(password: String, password_hash: String) -> Result<bool, AppError> {
    tokio::task::spawn_blocking(move || {
        let parsed = PasswordHash::new(&password_hash)
            .map_err(|_| AppError::internal("账号密码数据无效"))?;
        Ok(Argon2::default()
            .verify_password(password.as_bytes(), &parsed)
            .is_ok())
    })
    .await
    .map_err(|error| AppError::internal(format!("密码校验任务失败：{error}")))?
}

fn new_session_token() -> String {
    Uuid::new_v4().simple().to_string()
}

fn hash_token(token: &str) -> String {
    hex::encode(Sha256::digest(token.as_bytes()))
}

fn session_token(headers: &HeaderMap) -> Option<String> {
    headers
        .get(COOKIE)?
        .to_str()
        .ok()?
        .split(';')
        .filter_map(|cookie| cookie.trim().split_once('='))
        .find_map(|(name, value)| (name == SESSION_COOKIE).then(|| value.to_string()))
}

fn respond_with_session(
    status: StatusCode,
    body: AuthStatus,
    token: &str,
    secure: bool,
) -> Result<Response, AppError> {
    let mut response = (status, Json(body)).into_response();
    response
        .headers_mut()
        .insert(SET_COOKIE, cookie_header(token, SESSION_MAX_AGE, secure)?);
    Ok(response)
}

fn cookie_header(token: &str, max_age: u64, secure: bool) -> Result<HeaderValue, AppError> {
    let secure = if secure { "; Secure" } else { "" };
    HeaderValue::from_str(&format!(
        "{SESSION_COOKIE}={token}; Path=/api; HttpOnly; SameSite=Lax; Max-Age={max_age}{secure}"
    ))
    .map_err(|_| AppError::internal("无法设置登录 Cookie"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn credentials_enforce_username_and_password_policy() {
        let credentials = Credentials {
            username: "app.admin_1".into(),
            password: "a secure passphrase".into(),
        };
        assert!(validate_credentials(credentials).is_ok());

        let weak_password = Credentials {
            username: "admin".into(),
            password: "short".into(),
        };
        assert!(validate_credentials(weak_password).is_err());
    }

    #[test]
    fn parses_only_the_app_session_cookie() {
        let mut headers = HeaderMap::new();
        headers.insert(
            COOKIE,
            HeaderValue::from_static("theme=dark; app_factory_session=opaque-token"),
        );
        assert_eq!(session_token(&headers).as_deref(), Some("opaque-token"));
    }

    #[tokio::test]
    async fn passwords_are_stored_as_hashes_and_verified() {
        let password = "a secure passphrase".to_string();
        let password_hash = hash_password(password.clone()).await.unwrap();
        assert!(!password_hash.contains(&password));
        assert!(verify_password(password, password_hash.clone())
            .await
            .unwrap());
        assert!(!verify_password("wrong password".into(), password_hash)
            .await
            .unwrap());
    }
}
