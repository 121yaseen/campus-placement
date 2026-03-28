INSERT INTO placement.users (id, primary_email, full_name)
VALUES
    ('7c08ba6d-988e-4b3d-9f00-9cfffb74fb9a', 'platform-admin@hinoun.dev', 'Hinoun Platform Admin'),
    ('4fdc7708-05e8-4f91-b3dc-d7aa90bf34ad', 'admin@lakeside.edu', 'Lakeside Placement Admin'),
    ('2a634701-c362-4e54-8066-19b4d58fd76b', 'student1@lakeside.edu', 'Ananya Rao'),
    ('7ba85468-78a9-4156-b4f0-e54ded856e07', 'student2@lakeside.edu', 'Karthik Menon')
ON CONFLICT (id) DO NOTHING;

INSERT INTO placement.user_auth_identities (user_id, provider, external_user_id)
VALUES
    ('7c08ba6d-988e-4b3d-9f00-9cfffb74fb9a', 'clerk', 'user_platform_admin_dev'),
    ('4fdc7708-05e8-4f91-b3dc-d7aa90bf34ad', 'clerk', 'user_college_admin_dev'),
    ('2a634701-c362-4e54-8066-19b4d58fd76b', 'clerk', 'user_student_ananya_dev'),
    ('7ba85468-78a9-4156-b4f0-e54ded856e07', 'clerk', 'user_student_karthik_dev')
ON CONFLICT (provider, external_user_id) DO NOTHING;

INSERT INTO placement.platform_admins (user_id)
VALUES ('7c08ba6d-988e-4b3d-9f00-9cfffb74fb9a')
ON CONFLICT (user_id) DO NOTHING;

INSERT INTO placement.tenants (id, name, slug, settings)
VALUES
    (
        '6f112552-df21-4d7f-86df-d2f779496a0d',
        'Lakeside Institute of Technology',
        'lakeside-institute',
        '{"allowStudentRoleSelfSelection":true,"practiceLibraryEnabled":true}'::jsonb
    )
ON CONFLICT (slug) DO NOTHING;

INSERT INTO placement.departments (id, tenant_id, name, code)
VALUES
    ('d488f973-e00a-4f33-8ad5-16a206c90fc0', '6f112552-df21-4d7f-86df-d2f779496a0d', 'Computer Science', 'CSE'),
    ('a54d2f0f-72db-421c-b174-ea8e7d78d6f4', '6f112552-df21-4d7f-86df-d2f779496a0d', 'Information Technology', 'IT')
ON CONFLICT (tenant_id, code) DO NOTHING;

INSERT INTO placement.batches (id, tenant_id, department_id, name, graduation_year)
VALUES
    ('f7d20320-2f18-46b4-ba4c-7c431f7d5d2b', '6f112552-df21-4d7f-86df-d2f779496a0d', 'd488f973-e00a-4f33-8ad5-16a206c90fc0', '2026 CSE', 2026),
    ('f0a74acd-10ad-4238-8169-e94b617126f9', '6f112552-df21-4d7f-86df-d2f779496a0d', 'a54d2f0f-72db-421c-b174-ea8e7d78d6f4', '2026 IT', 2026)
ON CONFLICT (tenant_id, name) DO NOTHING;

INSERT INTO placement.tenant_memberships (id, tenant_id, user_id, role, status, department_id, batch_id)
VALUES
    ('2752a807-4e35-4c8f-a4fc-7e6395ce1137', '6f112552-df21-4d7f-86df-d2f779496a0d', '4fdc7708-05e8-4f91-b3dc-d7aa90bf34ad', 'college_admin', 'active', 'd488f973-e00a-4f33-8ad5-16a206c90fc0', 'f7d20320-2f18-46b4-ba4c-7c431f7d5d2b'),
    ('e3b5c84f-d4ea-4045-9352-fb193e3fb14f', '6f112552-df21-4d7f-86df-d2f779496a0d', '2a634701-c362-4e54-8066-19b4d58fd76b', 'student', 'active', 'd488f973-e00a-4f33-8ad5-16a206c90fc0', 'f7d20320-2f18-46b4-ba4c-7c431f7d5d2b'),
    ('5d2567ce-39c2-4b7e-b45a-d76f75d04078', '6f112552-df21-4d7f-86df-d2f779496a0d', '7ba85468-78a9-4156-b4f0-e54ded856e07', 'student', 'active', 'a54d2f0f-72db-421c-b174-ea8e7d78d6f4', 'f0a74acd-10ad-4238-8169-e94b617126f9')
ON CONFLICT (tenant_id, user_id) DO NOTHING;

INSERT INTO placement.student_profiles (
    id, tenant_id, user_id, membership_id, department_id, batch_id, roll_number, program_name
)
VALUES
    ('638f90a5-f433-46a7-84a9-b8b9722bfd38', '6f112552-df21-4d7f-86df-d2f779496a0d', '2a634701-c362-4e54-8066-19b4d58fd76b', 'e3b5c84f-d4ea-4045-9352-fb193e3fb14f', 'd488f973-e00a-4f33-8ad5-16a206c90fc0', 'f7d20320-2f18-46b4-ba4c-7c431f7d5d2b', 'CSE-2026-014', 'B.Tech Computer Science'),
    ('b1d1ab38-0eb7-46ce-87f4-e7d93747b067', '6f112552-df21-4d7f-86df-d2f779496a0d', '7ba85468-78a9-4156-b4f0-e54ded856e07', '5d2567ce-39c2-4b7e-b45a-d76f75d04078', 'a54d2f0f-72db-421c-b174-ea8e7d78d6f4', 'f0a74acd-10ad-4238-8169-e94b617126f9', 'IT-2026-021', 'B.Tech Information Technology')
ON CONFLICT (membership_id) DO NOTHING;

INSERT INTO placement.tenant_interview_role_settings (tenant_id, role_id, is_enabled)
SELECT
    '6f112552-df21-4d7f-86df-d2f779496a0d',
    id,
    true
FROM placement.interview_roles
ON CONFLICT (tenant_id, role_id) DO NOTHING;

INSERT INTO placement.aptitude_test_assignments (
    id, tenant_id, test_id, assigned_by, assignment_scope, batch_id, is_required, due_at
)
VALUES
    (
        '5071025f-a144-4258-bcf2-7a7c5d0cb57e',
        '6f112552-df21-4d7f-86df-d2f779496a0d',
        '1d1f8fca-60d5-4a54-b31d-c903ddfb669e',
        '4fdc7708-05e8-4f91-b3dc-d7aa90bf34ad',
        'batch',
        'f7d20320-2f18-46b4-ba4c-7c431f7d5d2b',
        true,
        NOW() + INTERVAL '7 days'
    ),
    (
        '5cca15ff-5980-42d1-b47e-af0018e4db98',
        '6f112552-df21-4d7f-86df-d2f779496a0d',
        '7b728b95-5c47-4f9e-8bf4-fd53718a8bf1',
        '4fdc7708-05e8-4f91-b3dc-d7aa90bf34ad',
        'student',
        NULL,
        true,
        NOW() + INTERVAL '10 days'
    )
ON CONFLICT (id) DO NOTHING;

UPDATE placement.aptitude_test_assignments
SET student_user_id = '7ba85468-78a9-4156-b4f0-e54ded856e07'
WHERE id = '5cca15ff-5980-42d1-b47e-af0018e4db98';

INSERT INTO placement.aptitude_attempts (
    id, tenant_id, test_id, student_user_id, assignment_id, status, started_at, submitted_at, expires_at, score_percent, correct_count, total_questions, weak_area_tags
)
VALUES
    (
        '4ee75b94-49b7-48b7-a699-0ce43db2d0e8',
        '6f112552-df21-4d7f-86df-d2f779496a0d',
        '1d1f8fca-60d5-4a54-b31d-c903ddfb669e',
        '2a634701-c362-4e54-8066-19b4d58fd76b',
        '5071025f-a144-4258-bcf2-7a7c5d0cb57e',
        'submitted',
        NOW() - INTERVAL '2 days',
        NOW() - INTERVAL '2 days' + INTERVAL '15 minutes',
        NOW() - INTERVAL '2 days' + INTERVAL '18 minutes',
        66.67,
        4,
        6,
        ARRAY['percentages', 'verbal']
    )
ON CONFLICT (id) DO NOTHING;

INSERT INTO placement.aptitude_attempt_answers (attempt_id, question_id, question_order, selected_option, is_correct, answered_at, time_spent_seconds)
VALUES
    ('4ee75b94-49b7-48b7-a699-0ce43db2d0e8', '3f0dd9bd-44b6-4ca6-a8b4-cf5389df71d1', 1, 'C', true, NOW() - INTERVAL '2 days' + INTERVAL '2 minutes', 42),
    ('4ee75b94-49b7-48b7-a699-0ce43db2d0e8', '7993f0ee-c73b-4f78-94c9-57e19f6e1d5b', 2, 'B', false, NOW() - INTERVAL '2 days' + INTERVAL '4 minutes', 54),
    ('4ee75b94-49b7-48b7-a699-0ce43db2d0e8', 'd42ab8ef-427d-4280-8db8-a801e4bf6b74', 3, 'B', true, NOW() - INTERVAL '2 days' + INTERVAL '6 minutes', 38),
    ('4ee75b94-49b7-48b7-a699-0ce43db2d0e8', 'b4c2253b-f5f7-4a7e-9cf8-cba174f718eb', 4, 'D', false, NOW() - INTERVAL '2 days' + INTERVAL '9 minutes', 61),
    ('4ee75b94-49b7-48b7-a699-0ce43db2d0e8', 'ce4f5373-65af-42eb-b1a5-6c56289ef0bf', 5, 'C', true, NOW() - INTERVAL '2 days' + INTERVAL '11 minutes', 49),
    ('4ee75b94-49b7-48b7-a699-0ce43db2d0e8', '0d634501-75eb-405b-ad1d-39f58837007b', 6, 'C', true, NOW() - INTERVAL '2 days' + INTERVAL '13 minutes', 33)
ON CONFLICT DO NOTHING;

INSERT INTO placement.interview_sessions (
    id, tenant_id, student_user_id, role_id, rubric_id, livekit_room_name, status, analysis_status, transcript_status, session_config, started_at, ended_at
)
VALUES
    (
        '5eaaaf8d-3b16-4a66-862d-4ce9cbb18ce3',
        '6f112552-df21-4d7f-86df-d2f779496a0d',
        '2a634701-c362-4e54-8066-19b4d58fd76b',
        'b2f181e2-2d3d-46bb-a8ee-cf0d46054984',
        '90736f8d-4997-4d4e-a17a-52eb5d4a79e7',
        'campus-interview-5eaaaf8d-3b16-4a66-862d-4ce9cbb18ce3',
        'completed',
        'completed',
        'completed',
        '{"roleCode":"software_engineer","voiceName":"alloy"}'::jsonb,
        NOW() - INTERVAL '1 day',
        NOW() - INTERVAL '1 day' + INTERVAL '22 minutes'
    )
ON CONFLICT (livekit_room_name) DO NOTHING;

INSERT INTO placement.interview_reports (
    id, tenant_id, session_id, student_user_id, role_id, rubric_id, summary, overall_score, dimension_scores, strengths, weaknesses, recommendations, transcript_excerpt, report_json
)
VALUES
    (
        '148126e2-25a0-4fda-8400-b0fb1dc29477',
        '6f112552-df21-4d7f-86df-d2f779496a0d',
        '5eaaaf8d-3b16-4a66-862d-4ce9cbb18ce3',
        '2a634701-c362-4e54-8066-19b4d58fd76b',
        'b2f181e2-2d3d-46bb-a8ee-cf0d46054984',
        '90736f8d-4997-4d4e-a17a-52eb5d4a79e7',
        'Strong project ownership and calm delivery. Needs more precise debugging tradeoff explanations when pushed beyond prepared examples.',
        78.00,
        '{"communication":82,"problem_solving":80,"technical_depth":72,"ownership":84,"adaptability":72}'::jsonb,
        '["Good project storytelling","Calm under follow-up pressure","Clear ownership framing"]'::jsonb,
        '["Needs sharper debugging narration","Technical tradeoffs can be more concrete"]'::jsonb,
        '["Practice one systems-debugging story with measurable impact.","Use a 3-step structure when answering technical follow-ups."]'::jsonb,
        'Candidate described a distributed attendance system and handled a failure-scenario follow-up with partial but incomplete detail.',
        '{"source":"dev_seed"}'::jsonb
    )
ON CONFLICT (session_id) DO NOTHING;

INSERT INTO placement.interview_turns (session_id, speaker, turn_order, text)
VALUES
    ('5eaaaf8d-3b16-4a66-862d-4ce9cbb18ce3', 'agent', 1, 'Tell me about a project where you owned the outcome end to end.'),
    ('5eaaaf8d-3b16-4a66-862d-4ce9cbb18ce3', 'student', 2, 'I built an attendance platform for my department and handled the backend integration with RFID-based scanners.'),
    ('5eaaaf8d-3b16-4a66-862d-4ce9cbb18ce3', 'agent', 3, 'What broke in production and how did you debug it?'),
    ('5eaaaf8d-3b16-4a66-862d-4ce9cbb18ce3', 'student', 4, 'We saw duplicate scans during peak hours, and I traced it to a race condition in our ingestion worker.')
ON CONFLICT DO NOTHING;

INSERT INTO placement.readiness_snapshots (
    tenant_id, student_user_id, source_type, source_id, readiness_score, aptitude_score, interview_score, summary
)
VALUES
    (
        '6f112552-df21-4d7f-86df-d2f779496a0d',
        '2a634701-c362-4e54-8066-19b4d58fd76b',
        'aptitude_attempt',
        '4ee75b94-49b7-48b7-a699-0ce43db2d0e8',
        68.00,
        66.67,
        NULL,
        '{"label":"Aptitude completed"}'::jsonb
    ),
    (
        '6f112552-df21-4d7f-86df-d2f779496a0d',
        '2a634701-c362-4e54-8066-19b4d58fd76b',
        'interview_report',
        '148126e2-25a0-4fda-8400-b0fb1dc29477',
        74.50,
        66.67,
        78.00,
        '{"label":"Interview completed"}'::jsonb
    )
ON CONFLICT DO NOTHING;

INSERT INTO placement.usage_events (tenant_id, user_id, event_name, event_properties, occurred_at)
VALUES
    ('6f112552-df21-4d7f-86df-d2f779496a0d', '2a634701-c362-4e54-8066-19b4d58fd76b', 'aptitude_test_completed', '{"testSlug":"service-foundation-mcq"}'::jsonb, NOW() - INTERVAL '2 days'),
    ('6f112552-df21-4d7f-86df-d2f779496a0d', '2a634701-c362-4e54-8066-19b4d58fd76b', 'interview_completed', '{"roleCode":"software_engineer"}'::jsonb, NOW() - INTERVAL '1 day'),
    ('6f112552-df21-4d7f-86df-d2f779496a0d', '4fdc7708-05e8-4f91-b3dc-d7aa90bf34ad', 'admin_dashboard_viewed', '{"source":"seed"}'::jsonb, NOW() - INTERVAL '12 hours')
ON CONFLICT DO NOTHING;
