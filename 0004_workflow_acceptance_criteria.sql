ALTER TABLE workflow_steps
    ADD COLUMN acceptance_criteria TEXT NULL AFTER output;

UPDATE workflow_steps
SET acceptance_criteria = ''
WHERE acceptance_criteria IS NULL;

ALTER TABLE workflow_steps
    MODIFY COLUMN acceptance_criteria TEXT NOT NULL;
