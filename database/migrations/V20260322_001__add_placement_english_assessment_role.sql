INSERT INTO placement.interview_roles (
    id,
    code,
    title,
    description,
    rubric_summary,
    sort_order
)
VALUES (
    '7b9e2b89-4335-4f6c-b1cb-090f75e79f2d',
    'english_assessment',
    'English Level Assessment',
    'Structured spoken English assessment with moderated prompts, follow-ups, and rubric-based proficiency analysis.',
    'Evaluates fluency, grammar control, vocabulary range, pronunciation, interaction quality, and idea development.',
    0
)
ON CONFLICT (code) DO UPDATE SET
    title = EXCLUDED.title,
    description = EXCLUDED.description,
    rubric_summary = EXCLUDED.rubric_summary,
    sort_order = EXCLUDED.sort_order;

INSERT INTO placement.interview_rubrics (
    id,
    role_id,
    version,
    is_active,
    dimensions,
    scoring_guide
)
VALUES (
    '3a6cc9e0-9697-47d3-a9af-9d07db24690f',
    '7b9e2b89-4335-4f6c-b1cb-090f75e79f2d',
    1,
    true,
    '[
      {"key":"fluency_coherence","label":"Fluency and coherence","weight":22},
      {"key":"grammar_control","label":"Grammar control","weight":18},
      {"key":"vocabulary_range","label":"Vocabulary range","weight":18},
      {"key":"pronunciation","label":"Pronunciation","weight":16},
      {"key":"listening_interaction","label":"Listening and interaction","weight":14},
      {"key":"reasoning_development","label":"Reasoning and idea development","weight":12}
    ]'::jsonb,
    '{
      "excellent":"Sustains natural answers, handles follow-ups, and uses varied language with clear control.",
      "watchouts":[
        "Short unsupported answers",
        "Heavy repetition",
        "Frequent grammar breakdowns",
        "Pronunciation issues that reduce clarity"
      ],
      "score_bands":{
        "90":"Advanced workplace-ready spoken English",
        "75":"Strong independent speaker with moderate polish needed",
        "60":"Functional speaker with visible gaps under pressure",
        "45":"Needs structured English support before interview-heavy rounds"
      }
    }'::jsonb
)
ON CONFLICT (role_id, version) DO UPDATE SET
    is_active = EXCLUDED.is_active,
    dimensions = EXCLUDED.dimensions,
    scoring_guide = EXCLUDED.scoring_guide;

UPDATE placement.interview_rubrics
SET is_active = CASE
    WHEN id = '3a6cc9e0-9697-47d3-a9af-9d07db24690f' THEN true
    ELSE false
END
WHERE role_id = '7b9e2b89-4335-4f6c-b1cb-090f75e79f2d';

INSERT INTO placement.tenant_interview_role_settings (
    tenant_id,
    role_id,
    is_enabled,
    default_voice
)
SELECT
    tenants.id,
    '7b9e2b89-4335-4f6c-b1cb-090f75e79f2d',
    true,
    'coral'
FROM placement.tenants tenants
ON CONFLICT (tenant_id, role_id) DO UPDATE SET
    is_enabled = EXCLUDED.is_enabled,
    default_voice = COALESCE(
        placement.tenant_interview_role_settings.default_voice,
        EXCLUDED.default_voice
    );
