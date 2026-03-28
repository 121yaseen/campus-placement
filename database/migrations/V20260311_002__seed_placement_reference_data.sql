INSERT INTO placement.question_banks (id, scope, name, slug, description, company_types, skill_types, source_label)
VALUES
    (
        '8ab0e4bb-b41d-4a35-a209-a6aa2fb70111',
        'built_in',
        'Core Placement Aptitude Bank',
        'core-placement-aptitude-bank',
        'Built-in aptitude question bank for general placement preparation across service and product company patterns.',
        ARRAY['service', 'product', 'analytics'],
        ARRAY['quantitative', 'logical_reasoning', 'verbal'],
        'hinoun_mvp'
    )
ON CONFLICT (slug) DO NOTHING;

INSERT INTO placement.questions (
    id, bank_id, scope, prompt, choices, answer_key, explanation, difficulty, company_types, skill_types, weakness_tags
)
VALUES
    (
        '3f0dd9bd-44b6-4ca6-a8b4-cf5389df71d1',
        '8ab0e4bb-b41d-4a35-a209-a6aa2fb70111',
        'built_in',
        'A train covers 180 km in 3 hours. What is its average speed?',
        '["40 km/h","50 km/h","60 km/h","70 km/h"]'::jsonb,
        '{"correctOption":"C"}'::jsonb,
        'Average speed = distance / time = 180 / 3 = 60 km/h.',
        'easy',
        ARRAY['service', 'product'],
        ARRAY['quantitative'],
        ARRAY['speed_distance_time', 'arithmetic']
    ),
    (
        '7993f0ee-c73b-4f78-94c9-57e19f6e1d5b',
        '8ab0e4bb-b41d-4a35-a209-a6aa2fb70111',
        'built_in',
        'If 15% of a number is 45, what is the number?',
        '["225","250","300","350"]'::jsonb,
        '{"correctOption":"C"}'::jsonb,
        'Let the number be x. 0.15x = 45, so x = 300.',
        'medium',
        ARRAY['service', 'product', 'analytics'],
        ARRAY['quantitative'],
        ARRAY['percentages', 'arithmetic']
    ),
    (
        '0a37f1ff-6cfe-4bb1-b3f0-eddf5adc6b8a',
        '8ab0e4bb-b41d-4a35-a209-a6aa2fb70111',
        'built_in',
        'Which number should replace the question mark in the series 2, 6, 12, 20, ?',
        '["28","30","32","36"]'::jsonb,
        '{"correctOption":"B"}'::jsonb,
        'Differences are 4, 6, 8, so the next difference is 10. 20 + 10 = 30.',
        'medium',
        ARRAY['service', 'product', 'analytics'],
        ARRAY['logical_reasoning'],
        ARRAY['series', 'pattern_recognition']
    ),
    (
        'd42ab8ef-427d-4280-8db8-a801e4bf6b74',
        '8ab0e4bb-b41d-4a35-a209-a6aa2fb70111',
        'built_in',
        'A is taller than B. B is taller than C. Which statement is definitely true?',
        '["C is taller than A","A is taller than C","B is shorter than C","None of the above"]'::jsonb,
        '{"correctOption":"B"}'::jsonb,
        'If A > B and B > C, then A > C.',
        'easy',
        ARRAY['service', 'product'],
        ARRAY['logical_reasoning'],
        ARRAY['deduction', 'comparisons']
    ),
    (
        'b4c2253b-f5f7-4a7e-9cf8-cba174f718eb',
        '8ab0e4bb-b41d-4a35-a209-a6aa2fb70111',
        'built_in',
        'Choose the word that best completes the sentence: “The manager asked the team to submit the report ____ Friday.”',
        '["at","for","by","since"]'::jsonb,
        '{"correctOption":"C"}'::jsonb,
        '“By Friday” indicates the deadline.',
        'easy',
        ARRAY['service', 'product', 'analytics'],
        ARRAY['verbal'],
        ARRAY['grammar', 'prepositions']
    ),
    (
        'b1f08ec7-436e-47f0-a15a-b7c00384f5fe',
        '8ab0e4bb-b41d-4a35-a209-a6aa2fb70111',
        'built_in',
        'Find the synonym of “mitigate”.',
        '["intensify","reduce","ignore","delay"]'::jsonb,
        '{"correctOption":"B"}'::jsonb,
        'Mitigate means reduce or make less severe.',
        'medium',
        ARRAY['product', 'analytics'],
        ARRAY['verbal'],
        ARRAY['vocabulary']
    ),
    (
        'ce4f5373-65af-42eb-b1a5-6c56289ef0bf',
        '8ab0e4bb-b41d-4a35-a209-a6aa2fb70111',
        'built_in',
        'A company''s profits rise from 20 lakh to 25 lakh. What is the percentage increase?',
        '["20%","22%","25%","30%"]'::jsonb,
        '{"correctOption":"C"}'::jsonb,
        'Increase is 5 on a base of 20, so 5/20 = 25%.',
        'medium',
        ARRAY['service', 'analytics'],
        ARRAY['quantitative'],
        ARRAY['percentages', 'business_math']
    ),
    (
        '0d634501-75eb-405b-ad1d-39f58837007b',
        '8ab0e4bb-b41d-4a35-a209-a6aa2fb70111',
        'built_in',
        'Which option is the odd one out?',
        '["Triangle","Square","Circle","Rectangle"]'::jsonb,
        '{"correctOption":"C"}'::jsonb,
        'Circle has no straight sides; the others are polygons.',
        'easy',
        ARRAY['service', 'product'],
        ARRAY['logical_reasoning'],
        ARRAY['classification']
    )
ON CONFLICT (id) DO NOTHING;

INSERT INTO placement.aptitude_tests (
    id, scope, bank_id, slug, title, summary, duration_minutes, question_count, company_types, skill_types, difficulty, instructions
)
VALUES
    (
        '1d1f8fca-60d5-4a54-b31d-c903ddfb669e',
        'built_in',
        '8ab0e4bb-b41d-4a35-a209-a6aa2fb70111',
        'service-foundation-mcq',
        'Service Company Readiness Sprint',
        'Timed mixed-skill practice for service-company style aptitude rounds.',
        18,
        6,
        ARRAY['service'],
        ARRAY['quantitative', 'logical_reasoning', 'verbal'],
        'medium',
        '["Attempt all questions in one sitting.","No negative marking in MVP.","Use the review to focus on weak areas."]'::jsonb
    ),
    (
        '7b728b95-5c47-4f9e-8bf4-fd53718a8bf1',
        'built_in',
        '8ab0e4bb-b41d-4a35-a209-a6aa2fb70111',
        'analytics-readiness-mcq',
        'Analyst Track Drill',
        'Short aptitude drill with a heavier focus on quant and reasoning patterns used in analyst screening.',
        20,
        6,
        ARRAY['analytics', 'product'],
        ARRAY['quantitative', 'logical_reasoning', 'verbal'],
        'medium',
        '["Keep rough work offline.","Prioritize accuracy over speed until the last five minutes.","Review verbal explanations after submission."]'::jsonb
    )
ON CONFLICT (slug) DO NOTHING;

INSERT INTO placement.aptitude_test_questions (id, test_id, question_id, question_order, points)
VALUES
    ('a1c6a1ae-1adc-4259-bdd4-1da155eeec3a', '1d1f8fca-60d5-4a54-b31d-c903ddfb669e', '3f0dd9bd-44b6-4ca6-a8b4-cf5389df71d1', 1, 1),
    ('2f1cb15d-c75d-4eb4-8b1d-19210978fbe6', '1d1f8fca-60d5-4a54-b31d-c903ddfb669e', '7993f0ee-c73b-4f78-94c9-57e19f6e1d5b', 2, 1),
    ('f3e39f7c-ae67-4ec2-aabb-5200939014dc', '1d1f8fca-60d5-4a54-b31d-c903ddfb669e', 'd42ab8ef-427d-4280-8db8-a801e4bf6b74', 3, 1),
    ('449c2cd2-ac16-4972-8ec5-ae86bfece8d4', '1d1f8fca-60d5-4a54-b31d-c903ddfb669e', 'b4c2253b-f5f7-4a7e-9cf8-cba174f718eb', 4, 1),
    ('89458c34-67fe-44f1-bc53-a8ec84e82ff8', '1d1f8fca-60d5-4a54-b31d-c903ddfb669e', 'ce4f5373-65af-42eb-b1a5-6c56289ef0bf', 5, 1),
    ('5a767060-0b52-46b0-8f30-4e70f63dd82d', '1d1f8fca-60d5-4a54-b31d-c903ddfb669e', '0d634501-75eb-405b-ad1d-39f58837007b', 6, 1),
    ('f1032524-22a9-4604-a4fb-86342b0dd31a', '7b728b95-5c47-4f9e-8bf4-fd53718a8bf1', '7993f0ee-c73b-4f78-94c9-57e19f6e1d5b', 1, 1),
    ('f59fd6f0-f41c-4130-95c5-d725e8f87928', '7b728b95-5c47-4f9e-8bf4-fd53718a8bf1', '0a37f1ff-6cfe-4bb1-b3f0-eddf5adc6b8a', 2, 1),
    ('c73722eb-63a1-4d0e-a5fb-2e9dfc8f8ae8', '7b728b95-5c47-4f9e-8bf4-fd53718a8bf1', 'd42ab8ef-427d-4280-8db8-a801e4bf6b74', 3, 1),
    ('0b1c24ed-631b-4f7a-a56d-474e078b31d3', '7b728b95-5c47-4f9e-8bf4-fd53718a8bf1', 'b1f08ec7-436e-47f0-a15a-b7c00384f5fe', 4, 1),
    ('3df8b6ff-f51a-4a33-882a-11d26ef3597b', '7b728b95-5c47-4f9e-8bf4-fd53718a8bf1', 'ce4f5373-65af-42eb-b1a5-6c56289ef0bf', 5, 1),
    ('4a42be97-f1e2-488a-a27b-81b1579da7f4', '7b728b95-5c47-4f9e-8bf4-fd53718a8bf1', 'b4c2253b-f5f7-4a7e-9cf8-cba174f718eb', 6, 1)
ON CONFLICT DO NOTHING;

INSERT INTO placement.interview_roles (id, code, title, description, rubric_summary, sort_order)
VALUES
    (
        'b2f181e2-2d3d-46bb-a8ee-cf0d46054984',
        'software_engineer',
        'Software Engineer',
        'General campus engineering interview with fundamentals, project depth, and problem-structuring focus.',
        'Evaluates clarity, technical fundamentals, problem solving, delivery, and ownership.',
        1
    ),
    (
        '2fa37d64-316c-464f-bce0-16802a3a5031',
        'business_analyst',
        'Business Analyst',
        'Assesses structured thinking, communication, and business reasoning.',
        'Evaluates clarity, analysis, stakeholder reasoning, ownership, and adaptability.',
        2
    ),
    (
        'f697d61b-99f0-4ebb-a140-40b36969d3b2',
        'support_associate',
        'Support Associate',
        'Assesses empathy, composure, and issue-resolution communication.',
        'Evaluates empathy, clarity, process discipline, judgment, and resilience.',
        3
    ),
    (
        '12268e7d-5fd8-4e50-805b-6979c69985b4',
        'sales_associate',
        'Sales Associate',
        'Assesses persuasion, objection handling, and confidence for campus sales roles.',
        'Evaluates confidence, articulation, objection handling, listening, and drive.',
        4
    )
ON CONFLICT (code) DO NOTHING;

INSERT INTO placement.interview_rubrics (id, role_id, version, is_active, dimensions, scoring_guide)
VALUES
    (
        '90736f8d-4997-4d4e-a17a-52eb5d4a79e7',
        'b2f181e2-2d3d-46bb-a8ee-cf0d46054984',
        1,
        true,
        '[
          {"key":"communication","label":"Communication clarity","weight":20},
          {"key":"problem_solving","label":"Problem solving","weight":25},
          {"key":"technical_depth","label":"Technical depth","weight":25},
          {"key":"ownership","label":"Ownership and impact","weight":15},
          {"key":"adaptability","label":"Adaptability","weight":15}
        ]'::jsonb,
        '{"excellent":"Gives structured answers with concrete technical tradeoffs.","watchouts":["Rambling","Unclear project ownership","Weak debugging steps"]}'::jsonb
    ),
    (
        '94c59c7b-f933-44b2-ba54-f05f8d94076d',
        '2fa37d64-316c-464f-bce0-16802a3a5031',
        1,
        true,
        '[
          {"key":"communication","label":"Communication clarity","weight":20},
          {"key":"structured_thinking","label":"Structured thinking","weight":25},
          {"key":"business_reasoning","label":"Business reasoning","weight":25},
          {"key":"stakeholder_awareness","label":"Stakeholder awareness","weight":15},
          {"key":"adaptability","label":"Adaptability","weight":15}
        ]'::jsonb,
        '{"excellent":"Frames problems, uses assumptions explicitly, and quantifies tradeoffs.","watchouts":["Jumping to solution","Weak prioritization","No metric awareness"]}'::jsonb
    ),
    (
        'c2359d92-53cf-4f99-9218-e4d76122033d',
        'f697d61b-99f0-4ebb-a140-40b36969d3b2',
        1,
        true,
        '[
          {"key":"communication","label":"Communication clarity","weight":20},
          {"key":"empathy","label":"Empathy","weight":25},
          {"key":"process_discipline","label":"Process discipline","weight":20},
          {"key":"judgment","label":"Judgment","weight":20},
          {"key":"resilience","label":"Resilience","weight":15}
        ]'::jsonb,
        '{"excellent":"Balances empathy with procedure and maintains calm under pressure.","watchouts":["Rigid scripts","Defensive tone","No escalation judgment"]}'::jsonb
    ),
    (
        '78cf2237-248f-4535-a373-8945c0c571e8',
        '12268e7d-5fd8-4e50-805b-6979c69985b4',
        1,
        true,
        '[
          {"key":"communication","label":"Communication clarity","weight":20},
          {"key":"confidence","label":"Confidence and presence","weight":20},
          {"key":"listening","label":"Listening and discovery","weight":20},
          {"key":"objection_handling","label":"Objection handling","weight":25},
          {"key":"drive","label":"Drive and follow-through","weight":15}
        ]'::jsonb,
        '{"excellent":"Explores needs before pitching and responds crisply to objections.","watchouts":["Pitch-first behavior","Weak listening","Inconsistent close"]}'::jsonb
    )
ON CONFLICT (role_id, version) DO NOTHING;
