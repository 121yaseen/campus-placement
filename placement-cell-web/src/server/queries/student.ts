import "server-only";

import { calculateAptitudeOutcome } from "@/lib/aptitude/scoring";
import { query, queryWithClient, withTransaction } from "@/server/db/pool";
import { recordUsageEvent } from "@/server/services/analytics";
import { recordAptitudeAttemptCompletionEffects } from "@/server/services/aptitude-effects";

type StudentProfileRow = {
  departmentId: string | null;
  departmentName: string | null;
  batchId: string | null;
  batchName: string | null;
  rollNumber: string | null;
  programName: string | null;
};

type StudentLeaderboardRow = {
  studentId: string;
  fullName: string | null;
  rollNumber: string | null;
  departmentName: string | null;
  batchName: string | null;
  readinessScore: number;
  bestAptitudeScore: number | null;
  latestInterviewScore: number | null;
  rank: number;
};

type VisibleTestRow = {
  id: string;
  slug: string;
  title: string;
  summary: string | null;
  durationMinutes: number;
  questionCount: number;
  companyTypes: string[];
  skillTypes: string[];
  assignmentId: string | null;
  dueAt: string | null;
  isRequired: boolean | null;
  assignmentScope: string | null;
  bestScore: number | null;
  lastSubmittedAt: string | null;
  completed: boolean;
  attemptCount: number;
};

type AttemptQuestionRow = {
  questionId: string;
  questionOrder: number;
  prompt: string;
  choices: string[];
  explanation: string | null;
  answerKey: { correctOption: string };
  skillTypes: string[];
  weaknessTags: string[];
  selectedOption: string | null;
  isCorrect: boolean | null;
};

const studentLeaderboardBaseCte = `
  WITH active_students AS (
    SELECT
      users.id AS "studentId",
      users.full_name AS "fullName",
      profiles.roll_number AS "rollNumber",
      departments.name AS "departmentName",
      batches.name AS "batchName"
    FROM placement.tenant_memberships memberships
    JOIN placement.users users ON users.id = memberships.user_id
    LEFT JOIN placement.student_profiles profiles
      ON profiles.membership_id = memberships.id
    LEFT JOIN placement.departments departments ON departments.id = profiles.department_id
    LEFT JOIN placement.batches batches ON batches.id = profiles.batch_id
    WHERE memberships.tenant_id = $1
      AND memberships.role = 'student'
      AND memberships.status = 'active'
  ),
  latest_readiness AS (
    SELECT DISTINCT ON (student_user_id)
      student_user_id AS "studentId",
      readiness_score AS "readinessScore"
    FROM placement.readiness_snapshots
    WHERE tenant_id = $1
    ORDER BY student_user_id, created_at DESC
  ),
  aptitude_scores AS (
    SELECT
      student_user_id AS "studentId",
      MAX(score_percent) AS "bestAptitudeScore"
    FROM placement.aptitude_attempts
    WHERE tenant_id = $1
      AND status = 'submitted'
    GROUP BY student_user_id
  ),
  latest_interview AS (
    SELECT DISTINCT ON (student_user_id)
      student_user_id AS "studentId",
      overall_score AS "latestInterviewScore"
    FROM placement.interview_reports
    WHERE tenant_id = $1
    ORDER BY student_user_id, created_at DESC
  ),
  ranked AS (
    SELECT
      active_students."studentId",
      active_students."fullName",
      active_students."rollNumber",
      active_students."departmentName",
      active_students."batchName",
      latest_readiness."readinessScore",
      aptitude_scores."bestAptitudeScore",
      latest_interview."latestInterviewScore",
      ROW_NUMBER() OVER (
        ORDER BY
          latest_readiness."readinessScore" DESC,
          aptitude_scores."bestAptitudeScore" DESC NULLS LAST,
          latest_interview."latestInterviewScore" DESC NULLS LAST,
          active_students."fullName" ASC NULLS LAST,
          active_students."studentId" ASC
      )::int AS rank
    FROM active_students
    JOIN latest_readiness ON latest_readiness."studentId" = active_students."studentId"
    LEFT JOIN aptitude_scores ON aptitude_scores."studentId" = active_students."studentId"
    LEFT JOIN latest_interview ON latest_interview."studentId" = active_students."studentId"
  )
`;

export async function getStudentProfile(tenantId: string, userId: string) {
  const result = await query<StudentProfileRow>(
    `
      SELECT
        profiles.department_id AS "departmentId",
        departments.name AS "departmentName",
        profiles.batch_id AS "batchId",
        batches.name AS "batchName",
        profiles.roll_number AS "rollNumber",
        profiles.program_name AS "programName"
      FROM placement.student_profiles profiles
      LEFT JOIN placement.departments departments ON departments.id = profiles.department_id
      LEFT JOIN placement.batches batches ON batches.id = profiles.batch_id
      WHERE profiles.tenant_id = $1
        AND profiles.user_id = $2
      LIMIT 1
    `,
    [tenantId, userId],
  );

  return result.rows[0] ?? null;
}

export async function getStudentLeaderboard(
  tenantId: string,
  userId: string,
  limit = 20,
) {
  const [summary, entries] = await Promise.all([
    query<{
      totalStudents: number;
      rankedStudents: number;
    }>(
      `
        ${studentLeaderboardBaseCte}
        SELECT
          (SELECT COUNT(*) FROM active_students)::int AS "totalStudents",
          (SELECT COUNT(*) FROM ranked)::int AS "rankedStudents"
      `,
      [tenantId],
    ),
    query<StudentLeaderboardRow>(
      `
        ${studentLeaderboardBaseCte}
        SELECT
          "studentId",
          "fullName",
          "rollNumber",
          "departmentName",
          "batchName",
          "readinessScore",
          "bestAptitudeScore",
          "latestInterviewScore",
          rank
        FROM ranked
        WHERE rank <= $3
           OR "studentId" = $2
        ORDER BY rank ASC
      `,
      [tenantId, userId, limit],
    ),
  ]);

  const summaryRow = summary.rows[0] ?? {
    totalStudents: 0,
    rankedStudents: 0,
  };

  return {
    entries: entries.rows,
    currentStudent:
      entries.rows.find((entry) => entry.studentId === userId) ?? null,
    totalStudents: summaryRow.totalStudents,
    rankedStudents: summaryRow.rankedStudents,
  };
}

export async function listVisibleAptitudeTests(tenantId: string, userId: string) {
  const result = await query<VisibleTestRow>(
    `
      WITH profile AS (
        SELECT department_id, batch_id
        FROM placement.student_profiles
        WHERE tenant_id = $1
          AND user_id = $2
        LIMIT 1
      ),
      matching_assignments AS (
        SELECT DISTINCT ON (assignments.test_id)
          assignments.id AS "assignmentId",
          assignments.test_id AS "testId",
          assignments.due_at AS "dueAt",
          assignments.is_required AS "isRequired",
          assignments.assignment_scope AS "assignmentScope"
        FROM placement.aptitude_test_assignments assignments
        CROSS JOIN profile
        WHERE assignments.tenant_id = $1
          AND (
            assignments.assignment_scope = 'tenant' OR
            (assignments.assignment_scope = 'department' AND assignments.department_id = profile.department_id) OR
            (assignments.assignment_scope = 'batch' AND assignments.batch_id = profile.batch_id) OR
            (assignments.assignment_scope = 'student' AND assignments.student_user_id = $2)
          )
        ORDER BY assignments.test_id, assignments.due_at NULLS LAST, assignments.assigned_at DESC
      ),
      attempts AS (
        SELECT
          test_id AS "testId",
          MAX(score_percent) AS "bestScore",
          MAX(submitted_at) AS "lastSubmittedAt",
          BOOL_OR(status = 'submitted') AS completed,
          COUNT(*) FILTER (WHERE status = 'submitted')::int AS "attemptCount"
        FROM placement.aptitude_attempts
        WHERE tenant_id = $1
          AND student_user_id = $2
        GROUP BY test_id
      )
      SELECT
        tests.id,
        tests.slug,
        tests.title,
        tests.summary,
        tests.duration_minutes AS "durationMinutes",
        tests.question_count AS "questionCount",
        tests.company_types AS "companyTypes",
        tests.skill_types AS "skillTypes",
        matching_assignments."assignmentId",
        matching_assignments."dueAt",
        matching_assignments."isRequired",
        matching_assignments."assignmentScope",
        attempts."bestScore",
        attempts."lastSubmittedAt",
        COALESCE(attempts.completed, false) AS completed,
        COALESCE(attempts."attemptCount", 0) AS "attemptCount"
      FROM placement.aptitude_tests tests
      LEFT JOIN matching_assignments ON matching_assignments."testId" = tests.id
      LEFT JOIN attempts ON attempts."testId" = tests.id
      WHERE tests.is_published = true
        AND (
          tests.scope = 'built_in' OR
          tests.tenant_id = $1 OR
          matching_assignments."assignmentId" IS NOT NULL
        )
      ORDER BY matching_assignments."dueAt" NULLS LAST, tests.title ASC
    `,
    [tenantId, userId],
  );

  return result.rows;
}

export async function getStudentDashboardData(tenantId: string, userId: string) {
  const [profile, tests, readiness, attempts, reports, leaderboard] = await Promise.all([
    getStudentProfile(tenantId, userId),
    listVisibleAptitudeTests(tenantId, userId),
    query<{
      readinessScore: number;
      aptitudeScore: number | null;
      interviewScore: number | null;
      createdAt: string;
    }>(
      `
        SELECT
          readiness_score AS "readinessScore",
          aptitude_score AS "aptitudeScore",
          interview_score AS "interviewScore",
          created_at AS "createdAt"
        FROM placement.readiness_snapshots
        WHERE tenant_id = $1
          AND student_user_id = $2
        ORDER BY created_at DESC
        LIMIT 6
      `,
      [tenantId, userId],
    ),
    query<{
      attemptId: string;
      testTitle: string;
      scorePercent: number;
      submittedAt: string;
    }>(
      `
        SELECT
          attempts.id AS "attemptId",
          tests.title AS "testTitle",
          attempts.score_percent AS "scorePercent",
          attempts.submitted_at AS "submittedAt"
        FROM placement.aptitude_attempts attempts
        JOIN placement.aptitude_tests tests ON tests.id = attempts.test_id
        WHERE attempts.tenant_id = $1
          AND attempts.student_user_id = $2
          AND attempts.status = 'submitted'
        ORDER BY attempts.submitted_at DESC
        LIMIT 4
      `,
      [tenantId, userId],
    ),
    query<{
      reportId: string;
      roleTitle: string;
      overallScore: number;
      createdAt: string;
    }>(
      `
        SELECT
          reports.id AS "reportId",
          roles.title AS "roleTitle",
          reports.overall_score AS "overallScore",
          reports.created_at AS "createdAt"
        FROM placement.interview_reports reports
        JOIN placement.interview_roles roles ON roles.id = reports.role_id
        WHERE reports.tenant_id = $1
          AND reports.student_user_id = $2
        ORDER BY reports.created_at DESC
        LIMIT 4
      `,
      [tenantId, userId],
    ),
    getStudentLeaderboard(tenantId, userId, 5),
  ]);

  return {
    profile,
    readiness: readiness.rows.reverse(),
    latestReadiness: readiness.rows[0] ?? null,
    assignedTests: tests.filter((test) => Boolean(test.assignmentId)).slice(0, 4),
    recentAttempts: attempts.rows,
    recentReports: reports.rows,
    leaderboardPreview: leaderboard.entries.filter((entry) => entry.rank <= 5),
    leaderboardPosition: leaderboard.currentStudent,
    leaderboardSummary: {
      totalStudents: leaderboard.totalStudents,
      rankedStudents: leaderboard.rankedStudents,
    },
  };
}

export async function getAptitudeTestForStudent(
  tenantId: string,
  userId: string,
  testId: string,
) {
  const tests = await listVisibleAptitudeTests(tenantId, userId);
  const visible = tests.find((test) => test.id === testId);
  if (!visible) {
    return null;
  }

  const attempts = await query<{
    attemptId: string;
    scorePercent: number;
    submittedAt: string;
  }>(
    `
      SELECT
        id AS "attemptId",
        score_percent AS "scorePercent",
        submitted_at AS "submittedAt"
      FROM placement.aptitude_attempts
      WHERE tenant_id = $1
        AND student_user_id = $2
        AND test_id = $3
        AND status = 'submitted'
      ORDER BY submitted_at DESC
    `,
    [tenantId, userId, testId],
  );

  return { ...visible, attempts: attempts.rows };
}

export async function createAptitudeAttempt(
  tenantId: string,
  userId: string,
  testId: string,
) {
  const visibleTest = await getAptitudeTestForStudent(tenantId, userId, testId);
  if (!visibleTest) {
    throw new Error("Test not available for this student");
  }

  const existing = await query<{ id: string }>(
    `
      SELECT id
      FROM placement.aptitude_attempts
      WHERE tenant_id = $1
        AND student_user_id = $2
        AND test_id = $3
        AND status = 'in_progress'
      ORDER BY created_at DESC
      LIMIT 1
    `,
    [tenantId, userId, testId],
  );

  if (existing.rows[0]?.id) {
    return existing.rows[0].id;
  }

  const result = await query<{ id: string }>(
    `
      INSERT INTO placement.aptitude_attempts (
        tenant_id,
        test_id,
        student_user_id,
        assignment_id,
        status,
        expires_at,
        total_questions
      )
      VALUES (
        $1,
        $2,
        $3,
        $4,
        'in_progress',
        NOW() + MAKE_INTERVAL(mins => $5),
        $6
      )
      RETURNING id
    `,
    [
      tenantId,
      testId,
      userId,
      visibleTest.assignmentId,
      visibleTest.durationMinutes,
      visibleTest.questionCount,
    ],
  );

  await recordUsageEvent({
    tenantId,
    userId,
    eventName: "aptitude_test_started",
    eventProperties: { testId },
  });

  return result.rows[0].id;
}

export async function getAttemptDetailsForStudent(
  tenantId: string,
  userId: string,
  attemptId: string,
) {
  const attemptResult = await query<{
    attemptId: string;
    testId: string;
    title: string;
    summary: string | null;
    durationMinutes: number;
    status: "in_progress" | "submitted" | "expired";
    expiresAt: string | null;
    scorePercent: number | null;
    correctCount: number;
    totalQuestions: number;
    weakAreaTags: string[];
  }>(
    `
      SELECT
        attempts.id AS "attemptId",
        tests.id AS "testId",
        tests.title,
        tests.summary,
        tests.duration_minutes AS "durationMinutes",
        attempts.status,
        attempts.expires_at AS "expiresAt",
        attempts.score_percent AS "scorePercent",
        attempts.correct_count AS "correctCount",
        attempts.total_questions AS "totalQuestions",
        attempts.weak_area_tags AS "weakAreaTags"
      FROM placement.aptitude_attempts attempts
      JOIN placement.aptitude_tests tests ON tests.id = attempts.test_id
      WHERE attempts.id = $1
        AND attempts.tenant_id = $2
        AND attempts.student_user_id = $3
      LIMIT 1
    `,
    [attemptId, tenantId, userId],
  );

  const attempt = attemptResult.rows[0];
  if (!attempt) {
    return null;
  }

  const questionsResult = await query<AttemptQuestionRow>(
    `
      SELECT
        questions.id AS "questionId",
        test_questions.question_order AS "questionOrder",
        questions.prompt,
        questions.choices,
        questions.explanation,
        questions.answer_key AS "answerKey",
        questions.skill_types AS "skillTypes",
        questions.weakness_tags AS "weaknessTags",
        answers.selected_option AS "selectedOption",
        answers.is_correct AS "isCorrect"
      FROM placement.aptitude_test_questions test_questions
      JOIN placement.questions questions ON questions.id = test_questions.question_id
      LEFT JOIN placement.aptitude_attempt_answers answers
        ON answers.attempt_id = $1
       AND answers.question_id = questions.id
      WHERE test_questions.test_id = $2
      ORDER BY test_questions.question_order ASC
    `,
    [attemptId, attempt.testId],
  );

  return {
    ...attempt,
    questions: questionsResult.rows,
  };
}

export async function saveAttemptAnswer(input: {
  tenantId: string;
  userId: string;
  attemptId: string;
  questionId: string;
  questionOrder: number;
  selectedOption: string;
}) {
  const verification = await getAttemptDetailsForStudent(
    input.tenantId,
    input.userId,
    input.attemptId,
  );

  if (!verification || verification.status !== "in_progress") {
    throw new Error("Attempt is not editable");
  }

  const question = verification.questions.find(
    (item) => item.questionId === input.questionId,
  );

  if (!question) {
    throw new Error("Question not found in attempt");
  }

  const isCorrect = question.answerKey.correctOption === input.selectedOption;

  await query(
    `
      INSERT INTO placement.aptitude_attempt_answers (
        attempt_id,
        question_id,
        question_order,
        selected_option,
        is_correct,
        answered_at
      )
      VALUES ($1, $2, $3, $4, $5, NOW())
      ON CONFLICT (attempt_id, question_id)
      DO UPDATE SET
        selected_option = EXCLUDED.selected_option,
        is_correct = EXCLUDED.is_correct,
        answered_at = NOW()
    `,
    [
      input.attemptId,
      input.questionId,
      input.questionOrder,
      input.selectedOption,
      isCorrect,
    ],
  );

  await recordUsageEvent({
    tenantId: input.tenantId,
    userId: input.userId,
    eventName: "aptitude_question_answered",
    eventProperties: {
      attemptId: input.attemptId,
      questionId: input.questionId,
    },
  });
}

export async function submitAptitudeAttempt(
  tenantId: string,
  userId: string,
  attemptId: string,
) {
  const attempt = await getAttemptDetailsForStudent(tenantId, userId, attemptId);
  if (!attempt || attempt.status !== "in_progress") {
    throw new Error("Attempt cannot be submitted");
  }

  const { correctCount, totalQuestions, scorePercent, weakAreaTags } =
    calculateAptitudeOutcome(attempt.questions);

  await withTransaction(
    async (client) => {
      await queryWithClient(
        client,
        `
          UPDATE placement.aptitude_attempts
          SET
            status = 'submitted',
            submitted_at = NOW(),
            score_percent = $2,
            correct_count = $3,
            total_questions = $4,
            weak_area_tags = $5
          WHERE id = $1
        `,
        [attemptId, scorePercent, correctCount, totalQuestions, weakAreaTags],
      );
    },
    {
      rlsContext: {
        userId,
        tenantId,
        role: "student",
      },
    },
  );

  await recordAptitudeAttemptCompletionEffects({
    tenantId,
    userId,
    attemptId,
    testId: attempt.testId,
    title: attempt.title,
    outcome: {
      scorePercent,
      correctCount,
      totalQuestions,
      weakAreaTags,
    },
  });

  return {
    scorePercent,
    correctCount,
    totalQuestions,
    weakAreaTags,
  };
}

export async function listStudentReports(tenantId: string, userId: string) {
  const [aptitude, interviews] = await Promise.all([
    query<{
      attemptId: string;
      title: string;
      scorePercent: number;
      submittedAt: string;
      weakAreaTags: string[];
    }>(
      `
        SELECT
          attempts.id AS "attemptId",
          tests.title,
          attempts.score_percent AS "scorePercent",
          attempts.submitted_at AS "submittedAt",
          attempts.weak_area_tags AS "weakAreaTags"
        FROM placement.aptitude_attempts attempts
        JOIN placement.aptitude_tests tests ON tests.id = attempts.test_id
        WHERE attempts.tenant_id = $1
          AND attempts.student_user_id = $2
          AND attempts.status = 'submitted'
        ORDER BY attempts.submitted_at DESC
      `,
      [tenantId, userId],
    ),
    query<{
      reportId: string;
      roleTitle: string;
      overallScore: number;
      createdAt: string;
      summary: string;
    }>(
      `
        SELECT
          reports.id AS "reportId",
          roles.title AS "roleTitle",
          reports.overall_score AS "overallScore",
          reports.created_at AS "createdAt",
          reports.summary
        FROM placement.interview_reports reports
        JOIN placement.interview_roles roles ON roles.id = reports.role_id
        WHERE reports.tenant_id = $1
          AND reports.student_user_id = $2
        ORDER BY reports.created_at DESC
      `,
      [tenantId, userId],
    ),
  ]);

  return {
    aptitudeReports: aptitude.rows,
    interviewReports: interviews.rows,
  };
}

export async function listInterviewRolesAndSessions(
  tenantId: string,
  userId: string,
) {
  const [roles, sessions] = await Promise.all([
    query<{
      id: string;
      code: string;
      title: string;
      description: string | null;
      rubricSummary: string | null;
      engineVersion: string;
      speechLocale: string;
    }>(
      `
        SELECT
          roles.id,
          roles.code,
          roles.title,
          roles.description,
          roles.rubric_summary AS "rubricSummary",
          settings.engine_version AS "engineVersion",
          settings.speech_locale AS "speechLocale"
        FROM placement.tenant_interview_role_settings settings
        JOIN placement.interview_roles roles ON roles.id = settings.role_id
        WHERE settings.tenant_id = $1
          AND settings.is_enabled = true
        ORDER BY roles.sort_order ASC, roles.title ASC
      `,
      [tenantId],
    ),
    query<{
      sessionId: string;
      roleCode: string;
      roleTitle: string;
      status: string;
      analysisStatus: string;
      scoringStatus: string;
      reviewStatus: string | null;
      reviewReason: string | null;
      engineVersion: string | null;
      speechLocale: string | null;
      createdAt: string;
      reportId: string | null;
      overallScore: number | null;
    }>(
      `
        SELECT
          sessions.id AS "sessionId",
          roles.code AS "roleCode",
          roles.title AS "roleTitle",
          sessions.status,
          sessions.analysis_status AS "analysisStatus",
          sessions.scoring_status AS "scoringStatus",
          sessions.review_status AS "reviewStatus",
          sessions.review_reason AS "reviewReason",
          sessions.engine_version AS "engineVersion",
          sessions.speech_locale AS "speechLocale",
          sessions.created_at AS "createdAt",
          reports.id AS "reportId",
          reports.overall_score AS "overallScore"
        FROM placement.interview_sessions sessions
        JOIN placement.interview_roles roles ON roles.id = sessions.role_id
        LEFT JOIN placement.interview_reports reports ON reports.session_id = sessions.id
        WHERE sessions.tenant_id = $1
          AND sessions.student_user_id = $2
        ORDER BY sessions.created_at DESC
      `,
      [tenantId, userId],
    ),
  ]);

  return {
    roles: roles.rows,
    sessions: sessions.rows,
  };
}

export async function getEnglishAssessmentOverview(
  tenantId: string,
  userId: string,
) {
  const data = await listInterviewRolesAndSessions(tenantId, userId);

  return {
    role: data.roles.find((role) => role.code === "english_assessment") ?? null,
    sessions: data.sessions.filter(
      (session) => session.roleCode === "english_assessment",
    ),
  };
}

export async function createInterviewSessionRecord(input: {
  tenantId: string;
  userId: string;
  roleId: string;
}) {
  const rubric = await query<{
    roleId: string;
    roleCode: string;
    roleTitle: string;
    rubricId: string;
    engineVersion: string;
    speechLocale: string;
  }>(
    `
      SELECT
        roles.id AS "roleId",
        roles.code AS "roleCode",
        roles.title AS "roleTitle",
        rubrics.id AS "rubricId",
        settings.engine_version AS "engineVersion",
        settings.speech_locale AS "speechLocale"
      FROM placement.tenant_interview_role_settings settings
      JOIN placement.interview_roles roles ON roles.id = settings.role_id
      JOIN placement.interview_rubrics rubrics ON rubrics.role_id = roles.id AND rubrics.is_active = true
      WHERE settings.tenant_id = $1
        AND settings.role_id = $2
        AND settings.is_enabled = true
      LIMIT 1
    `,
    [input.tenantId, input.roleId],
  );

  const role = rubric.rows[0];
  if (!role) {
    throw new Error("Interview role not enabled for this tenant");
  }
  const roomPrefix =
    role.roleCode === "english_assessment"
      ? "english-assessment-"
      : "campus-interview-";

  const session = await query<{
    id: string;
    roomName: string;
    roleCode: string;
    roleTitle: string;
    rubricId: string;
    engineVersion: string;
    speechLocale: string;
    supportsReviewFlags: boolean;
  }>(
    `
      WITH inserted AS (
        INSERT INTO placement.interview_sessions (
          tenant_id,
          student_user_id,
          role_id,
          rubric_id,
          livekit_room_name,
          engine_version,
          speech_locale,
          runtime_version,
          status,
          analysis_status,
          scoring_status,
          transcript_status,
          review_status,
          started_at
        )
        VALUES (
          $1,
          $2,
          $3,
          $4,
          $7 || gen_random_uuid()::text,
          $8,
          $9,
          $8,
          'live',
          'pending',
          'pending',
          'pending',
          'pending',
          NOW()
        )
        RETURNING id, livekit_room_name, engine_version, speech_locale
      )
      SELECT
        inserted.id,
        inserted.livekit_room_name AS "roomName",
        $5 AS "roleCode",
        $6 AS "roleTitle",
        $4 AS "rubricId",
        inserted.engine_version AS "engineVersion",
        inserted.speech_locale AS "speechLocale",
        inserted.engine_version = 'azure_interview_v1' AS "supportsReviewFlags"
      FROM inserted
    `,
    [
      input.tenantId,
      input.userId,
      role.roleId,
      role.rubricId,
      role.roleCode,
      role.roleTitle,
      roomPrefix,
      role.engineVersion,
      role.speechLocale,
    ],
  );

  await recordUsageEvent({
    tenantId: input.tenantId,
    userId: input.userId,
    eventName: "interview_started",
    eventProperties: {
      roleCode: role.roleCode,
      sessionId: session.rows[0].id,
    },
  });

  return session.rows[0];
}

export async function getInterviewSessionForStudent(
  tenantId: string,
  userId: string,
  sessionId: string,
) {
  const result = await query<{
    sessionId: string;
    rubricId: string;
    roleTitle: string;
    roleCode: string;
    roomName: string;
    status: string;
    analysisStatus: string;
    transcriptStatus: string;
    scoringStatus: string;
    reviewStatus: string | null;
    reviewReason: string | null;
    engineVersion: string | null;
    speechLocale: string | null;
    supportsReviewFlags: boolean;
    reportId: string | null;
    overallScore: number | null;
    createdAt: string;
  }>(
    `
      SELECT
        sessions.id AS "sessionId",
        sessions.rubric_id AS "rubricId",
        roles.title AS "roleTitle",
        roles.code AS "roleCode",
        sessions.livekit_room_name AS "roomName",
        sessions.status,
        sessions.analysis_status AS "analysisStatus",
        sessions.transcript_status AS "transcriptStatus",
        sessions.scoring_status AS "scoringStatus",
        sessions.review_status AS "reviewStatus",
        sessions.review_reason AS "reviewReason",
        sessions.engine_version AS "engineVersion",
        sessions.speech_locale AS "speechLocale",
        sessions.engine_version = 'azure_interview_v1' AS "supportsReviewFlags",
        reports.id AS "reportId",
        reports.overall_score AS "overallScore",
        sessions.created_at AS "createdAt"
      FROM placement.interview_sessions sessions
      JOIN placement.interview_roles roles ON roles.id = sessions.role_id
      LEFT JOIN placement.interview_reports reports ON reports.session_id = sessions.id
      WHERE sessions.id = $1
        AND sessions.tenant_id = $2
        AND sessions.student_user_id = $3
      LIMIT 1
    `,
    [sessionId, tenantId, userId],
  );

  return result.rows[0] ?? null;
}

export async function getInterviewReportForUser(
  tenantId: string,
  userId: string,
  reportId: string,
) {
  const report = await query<{
    reportId: string;
    sessionId: string;
    roleCode: string;
    roleTitle: string;
    summary: string;
    overallScore: number;
    dimensionScores: Record<string, number>;
    strengths: string[];
    weaknesses: string[];
    recommendations: string[];
    transcriptExcerpt: string | null;
    reportJson: Record<string, unknown>;
    createdAt: string;
    reviewStatus: string | null;
    reviewReason: string | null;
    reportProvenance: Record<string, unknown>;
    scoreRunId: string | null;
    engineVersion: string | null;
    speechLocale: string | null;
  }>(
    `
      SELECT
        reports.id AS "reportId",
        reports.session_id AS "sessionId",
        roles.code AS "roleCode",
        roles.title AS "roleTitle",
        reports.summary,
        reports.overall_score AS "overallScore",
        reports.dimension_scores AS "dimensionScores",
        reports.strengths,
        reports.weaknesses,
        reports.recommendations,
        reports.transcript_excerpt AS "transcriptExcerpt",
        reports.report_json AS "reportJson",
        reports.created_at AS "createdAt",
        reports.review_status AS "reviewStatus",
        reports.review_reason AS "reviewReason",
        reports.report_provenance AS "reportProvenance",
        reports.score_run_id AS "scoreRunId",
        sessions.engine_version AS "engineVersion",
        sessions.speech_locale AS "speechLocale"
      FROM placement.interview_reports reports
      JOIN placement.interview_sessions sessions ON sessions.id = reports.session_id
      JOIN placement.interview_roles roles ON roles.id = reports.role_id
      WHERE reports.id = $1
        AND reports.tenant_id = $2
        AND reports.student_user_id = $3
      LIMIT 1
    `,
    [reportId, tenantId, userId],
  );

  const data = report.rows[0];
  if (!data) {
    return null;
  }

  const [turns, transcriptSegments, scoreRun, scoreEvidence, safetyEvents] =
    await Promise.all([
      query<{
        speaker: "agent" | "student" | "system";
        turnOrder: number;
        text: string;
      }>(
        `
          SELECT
            speaker,
            turn_order AS "turnOrder",
            text
          FROM placement.interview_turns
          WHERE session_id = $1
          ORDER BY turn_order ASC
        `,
        [data.sessionId],
      ),
      query<{
        segmentId: string;
        turnOrder: number;
        speaker: "agent" | "student" | "system";
        segmentIndex: number;
        lexicalText: string;
        displayText: string;
        confidence: number | null;
        isLowConfidence: boolean;
        startOffsetSeconds: number | null;
        endOffsetSeconds: number | null;
      }>(
        `
          SELECT
            id AS "segmentId",
            turn_order AS "turnOrder",
            speaker,
            segment_index AS "segmentIndex",
            lexical_text AS "lexicalText",
            display_text AS "displayText",
            confidence::double precision AS confidence,
            is_low_confidence AS "isLowConfidence",
            start_offset_seconds::double precision AS "startOffsetSeconds",
            end_offset_seconds::double precision AS "endOffsetSeconds"
          FROM placement.interview_transcript_segments
          WHERE session_id = $1
          ORDER BY turn_order ASC, segment_index ASC
        `,
        [data.sessionId],
      ),
      data.scoreRunId
        ? query<{
            scoreRunId: string;
            status: string;
            primaryModel: string | null;
            secondaryModel: string | null;
            promptVersion: string | null;
            disagreementScore: number | null;
            needsReview: boolean;
            retrievedExemplarIds: string[];
            scorePayload: Record<string, unknown>;
          }>(
            `
              SELECT
                id AS "scoreRunId",
                status,
                primary_model AS "primaryModel",
                secondary_model AS "secondaryModel",
                prompt_version AS "promptVersion",
                disagreement_score::double precision AS "disagreementScore",
                needs_review AS "needsReview",
                retrieved_exemplar_ids AS "retrievedExemplarIds",
                score_payload AS "scorePayload"
              FROM placement.interview_score_runs
              WHERE id = $1
              LIMIT 1
            `,
            [data.scoreRunId],
          )
        : Promise.resolve({ rows: [] }),
      data.scoreRunId
        ? query<{
            evidenceId: string;
            criterionKey: string;
            segmentId: string | null;
            excerptText: string;
            startOffsetSeconds: number | null;
            endOffsetSeconds: number | null;
            evidenceType: string;
          }>(
            `
              SELECT
                id AS "evidenceId",
                criterion_key AS "criterionKey",
                segment_id AS "segmentId",
                excerpt_text AS "excerptText",
                start_offset_seconds::double precision AS "startOffsetSeconds",
                end_offset_seconds::double precision AS "endOffsetSeconds",
                evidence_type AS "evidenceType"
              FROM placement.interview_score_evidence
              WHERE score_run_id = $1
              ORDER BY criterion_key ASC, created_at ASC
            `,
            [data.scoreRunId],
          )
        : Promise.resolve({ rows: [] }),
      query<{
        safetyEventId: string;
        source: string;
        category: string;
        severity: string;
        resolutionAction: string | null;
      }>(
        `
          SELECT
            id AS "safetyEventId",
            source,
            category,
            severity,
            resolution_action AS "resolutionAction"
          FROM placement.interview_safety_events
          WHERE session_id = $1
          ORDER BY created_at ASC
        `,
        [data.sessionId],
      ),
    ]);

  return {
    ...data,
    turns: turns.rows,
    transcriptSegments: transcriptSegments.rows,
    scoreRun: scoreRun.rows[0] ?? null,
    scoreEvidence: scoreEvidence.rows,
    safetyEvents: safetyEvents.rows,
  };
}
