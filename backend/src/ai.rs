use std::time::Duration;

use reqwest::Client;
use serde::de::DeserializeOwned;
use serde::Deserialize;
use serde_json::json;

use crate::error::AppError;

#[derive(Clone)]
pub struct AiClient {
    base_url: String,
    api_key: Option<String>,
    model: String,
    http: Client,
}

#[derive(Deserialize)]
struct CompletionResponse {
    choices: Vec<CompletionChoice>,
}

#[derive(Deserialize)]
struct CompletionChoice {
    message: CompletionMessage,
}

#[derive(Deserialize)]
struct CompletionMessage {
    content: Option<String>,
}

impl AiClient {
    pub fn new(
        base_url: String,
        api_key: Option<String>,
        model: String,
    ) -> Result<Self, reqwest::Error> {
        let http = Client::builder().timeout(Duration::from_secs(90)).build()?;
        Ok(Self {
            base_url,
            api_key,
            model,
            http,
        })
    }

    pub async fn complete_json(
        &self,
        system_prompt: &str,
        user_prompt: &str,
    ) -> Result<String, AppError> {
        let api_key = self
            .api_key
            .as_deref()
            .filter(|value| !value.trim().is_empty())
            .ok_or_else(|| {
                AppError::unavailable(
                    "AI 尚未配置，请在 backend/.env 设置 AI_API_KEY、AI_BASE_URL 和 AI_MODEL",
                )
            })?;
        let endpoint = format!("{}/chat/completions", self.base_url.trim_end_matches('/'));
        let response = self
            .http
            .post(endpoint)
            .bearer_auth(api_key)
            .json(&json!({
                "model": self.model,
                "temperature": 0.3,
                "messages": [
                    { "role": "system", "content": system_prompt },
                    { "role": "user", "content": user_prompt }
                ]
            }))
            .send()
            .await
            .map_err(|error| {
                tracing::error!(error = %error, "AI provider request failed");
                AppError::unavailable("无法连接 AI 服务，请检查 AI_BASE_URL 和网络连接")
            })?;

        let status = response.status();
        if !status.is_success() {
            tracing::warn!(status = %status, "AI provider returned an error");
            return Err(AppError::unavailable(format!(
                "AI 服务返回错误（HTTP {}），请检查服务配置",
                status.as_u16()
            )));
        }

        let result = response
            .json::<CompletionResponse>()
            .await
            .map_err(|error| {
                tracing::error!(error = %error, "invalid AI provider response");
                AppError::unavailable("AI 服务返回了无法识别的响应")
            })?;

        result
            .choices
            .into_iter()
            .next()
            .and_then(|choice| choice.message.content)
            .filter(|content| !content.trim().is_empty())
            .ok_or_else(|| AppError::unavailable("AI 服务没有返回内容"))
    }
}

pub fn parse_json<T: DeserializeOwned>(content: &str) -> Result<T, AppError> {
    let trimmed = content.trim();
    if let Ok(value) = serde_json::from_str(trimmed) {
        return Ok(value);
    }

    let start = trimmed.find('{');
    let end = trimmed.rfind('}');
    match (start, end) {
        (Some(start), Some(end)) if start < end => serde_json::from_str(&trimmed[start..=end])
            .map_err(|_| AppError::unavailable("AI 返回内容格式异常，请重试")),
        _ => Err(AppError::unavailable("AI 返回内容格式异常，请重试")),
    }
}

#[cfg(test)]
mod tests {
    use super::parse_json;
    use serde::Deserialize;

    #[derive(Debug, Deserialize, PartialEq)]
    struct ResultValue {
        value: String,
    }

    #[test]
    fn parses_json_from_markdown_fence() {
        let result: ResultValue =
            parse_json("```json\n{\"value\":\"ready\"}\n```").expect("valid JSON");
        assert_eq!(
            result,
            ResultValue {
                value: "ready".into()
            }
        );
    }
}
