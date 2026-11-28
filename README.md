# App Factory

Local workspace for managing app projects, UI references, and implementation workflows.

## UI design reference

The desktop workspace takes high-level inspiration from [Win12 Online](https://github.com/win12-online/win12). App Factory uses its own layout, colors, components, and `AF` identity; no upstream code or media is included. This project is not affiliated with Microsoft or Win12 Online. See `.agents/skills/win12-skill/SKILL.md` for the reusable design guidance.

## Image storage

Image uploads and Android screenshots use local `backend/uploads` storage by default. To use MinIO, set `IMAGE_STORAGE=minio` in `backend/.env` and configure `MINIO_ENDPOINT`, `MINIO_ACCESS_KEY`, `MINIO_SECRET_KEY`, `MINIO_BUCKET`, and `MINIO_PUBLIC_URL` (optionally `MINIO_REGION`). Create the bucket before starting the backend, and configure its read policy or `MINIO_PUBLIC_URL` proxy so browsers can display stored objects. The public URL setting is a prefix and should include the bucket name; uploaded objects are stored under `images/`.

## Login

On first launch, the login page asks you to create the initial administrator account. This setup is available only from the local machine and closes after the first account is created; there is no public self-registration. Passwords are stored as Argon2 hashes and sessions use HTTP-only cookies. Set `SESSION_COOKIE_SECURE=true` when serving over HTTPS.
