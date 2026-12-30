ALTER TABLE app_designs
    ADD COLUMN app_name VARCHAR(60) NOT NULL DEFAULT '',
    ADD COLUMN app_id VARCHAR(120) NOT NULL DEFAULT '',
    ADD COLUMN app_version VARCHAR(30) NOT NULL DEFAULT '1.0.0+1',
    ADD COLUMN models_json TEXT NULL;

CREATE TABLE IF NOT EXISTS app_snapshots (
    id CHAR(36) NOT NULL PRIMARY KEY,
    project_id CHAR(36) NOT NULL,
    label VARCHAR(120) NOT NULL,
    page_count INT NOT NULL,
    pages_json MEDIUMTEXT NOT NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    CONSTRAINT fk_app_snapshots_project FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
    INDEX idx_app_snapshots_project (project_id, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS page_templates (
    id CHAR(36) NOT NULL PRIMARY KEY,
    name VARCHAR(120) NOT NULL,
    schema_json MEDIUMTEXT NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
