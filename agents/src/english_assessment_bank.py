from __future__ import annotations

from dataclasses import dataclass
from random import Random


@dataclass(frozen=True, slots=True)
class EnglishAssessmentQuestionTemplate:
    key: str
    section: str
    difficulty: str
    prompt: str
    support_prompt: str
    assessment_focus: str
    dimension_keywords: tuple[str, ...]


QUESTION_BUCKET_ORDER: tuple[str, ...] = (
    "foundation_intro",
    "foundation_experience",
    "standard_workplace",
    "standard_reasoning",
    "stretch_workplace",
    "stretch_opinion",
)


QUESTION_BUCKETS: dict[str, list[EnglishAssessmentQuestionTemplate]] = {
    "foundation_intro": [
        EnglishAssessmentQuestionTemplate(
            key="foundation_intro_course",
            section="warm_up",
            difficulty="foundation",
            prompt="Please introduce yourself and tell me what you are studying in your final year.",
            support_prompt=(
                "They can mention their course, specialization, and one thing they are focusing on this year."
            ),
            assessment_focus="Comfort, basic fluency, simple sentence control, and self-introduction.",
            dimension_keywords=("fluency", "grammar", "interaction", "communication"),
        ),
        EnglishAssessmentQuestionTemplate(
            key="foundation_intro_schedule",
            section="warm_up",
            difficulty="foundation",
            prompt="Tell me about a typical day in your final year, from morning until evening.",
            support_prompt=(
                "They can describe classes, project work, placement preparation, and what they usually do after college."
            ),
            assessment_focus="Everyday narration, sequencing, and familiar vocabulary.",
            dimension_keywords=("fluency", "grammar", "development", "communication"),
        ),
        EnglishAssessmentQuestionTemplate(
            key="foundation_intro_interest",
            section="warm_up",
            difficulty="foundation",
            prompt="Tell me about one activity, hobby, or responsibility that is important in your life right now.",
            support_prompt=(
                "They can choose something from college, home, clubs, sports, or placement preparation and say why it matters."
            ),
            assessment_focus="Familiar-topic speech, confidence, and basic idea development.",
            dimension_keywords=("fluency", "interaction", "idea", "development"),
        ),
        EnglishAssessmentQuestionTemplate(
            key="foundation_intro_future_role",
            section="warm_up",
            difficulty="foundation",
            prompt="What kind of role are you hoping to get after graduation, and what attracts you to it?",
            support_prompt=(
                "They can name one target role, one reason they like it, and one skill they want to use."
            ),
            assessment_focus="Career-focused self-expression in simple, clear English.",
            dimension_keywords=("fluency", "communication", "motivation", "idea"),
        ),
    ],
    "foundation_experience": [
        EnglishAssessmentQuestionTemplate(
            key="foundation_experience_recent_task",
            section="descriptive_speaking",
            difficulty="foundation",
            prompt="Describe a project, assignment, presentation, or event you handled recently and explain what you did.",
            support_prompt=(
                "They can choose any recent college or internship task and explain the work step by step."
            ),
            assessment_focus="Past-tense control, sequencing, and sustained speech on a familiar experience.",
            dimension_keywords=("vocabulary", "idea", "development", "fluency"),
        ),
        EnglishAssessmentQuestionTemplate(
            key="foundation_experience_learning",
            section="descriptive_speaking",
            difficulty="foundation",
            prompt="Tell me about something new you learned in the last few months and how you learned it.",
            support_prompt=(
                "They can mention a tool, concept, skill, or communication habit and explain the learning process."
            ),
            assessment_focus="Explaining process, simple reflection, and connected speech.",
            dimension_keywords=("vocabulary", "development", "idea", "fluency"),
        ),
        EnglishAssessmentQuestionTemplate(
            key="foundation_experience_team_help",
            section="descriptive_speaking",
            difficulty="foundation",
            prompt="Tell me about a time you helped a classmate or teammate understand a task or solve a small problem.",
            support_prompt=(
                "They can explain the situation, what the other person needed, and how they helped."
            ),
            assessment_focus="Narration with interaction and basic workplace-style communication.",
            dimension_keywords=("interaction", "fluency", "grammar", "development"),
        ),
        EnglishAssessmentQuestionTemplate(
            key="foundation_experience_success",
            section="descriptive_speaking",
            difficulty="foundation",
            prompt="Describe one recent activity that went well for you and explain why you think it was successful.",
            support_prompt=(
                "They can talk about a project, event, interview round, competition, or class task and why it worked."
            ),
            assessment_focus="Cause-and-effect explanation and simple reflective language.",
            dimension_keywords=("idea", "development", "vocabulary", "fluency"),
        ),
    ],
    "standard_workplace": [
        EnglishAssessmentQuestionTemplate(
            key="standard_workplace_deadline",
            section="workplace_scenario",
            difficulty="standard",
            prompt="Imagine you may need more time to finish an assigned task. How would you explain the situation to your supervisor or faculty mentor?",
            support_prompt=(
                "They can mention the issue briefly, propose a plan, and ask for an updated timeline politely."
            ),
            assessment_focus="Polite professional communication and clear problem framing.",
            dimension_keywords=("interaction", "grammar", "fluency", "communication"),
        ),
        EnglishAssessmentQuestionTemplate(
            key="standard_workplace_clarify",
            section="workplace_scenario",
            difficulty="standard",
            prompt="If a teammate misunderstands part of a project, what would you say to clarify it without sounding rude?",
            support_prompt=(
                "They can explain the misunderstanding, correct it politely, and suggest the next step."
            ),
            assessment_focus="Workplace clarity, tone control, and explanation skills.",
            dimension_keywords=("interaction", "grammar", "fluency", "communication"),
        ),
        EnglishAssessmentQuestionTemplate(
            key="standard_workplace_error",
            section="workplace_scenario",
            difficulty="standard",
            prompt="Suppose you notice an important mistake shortly before a submission or presentation. What would you do first, and what would you say to the team?",
            support_prompt=(
                "They can explain the immediate action, who they would inform, and how they would keep the message calm and clear."
            ),
            assessment_focus="Structured response under mild pressure and workplace language.",
            dimension_keywords=("interaction", "fluency", "reasoning", "grammar"),
        ),
        EnglishAssessmentQuestionTemplate(
            key="standard_workplace_explain_project",
            section="workplace_scenario",
            difficulty="standard",
            prompt="If a recruiter asked you to explain one of your projects very clearly in one minute, how would you do it?",
            support_prompt=(
                "They can mention the problem, their role, the solution, and the result in a simple order."
            ),
            assessment_focus="Concise explanation, organization, and placement-facing communication.",
            dimension_keywords=("communication", "clarity", "fluency", "development"),
        ),
    ],
    "standard_reasoning": [
        EnglishAssessmentQuestionTemplate(
            key="standard_reasoning_feedback",
            section="opinion_task",
            difficulty="standard",
            prompt="Do you improve faster through feedback from other people or through repeated practice on your own? Explain with one example.",
            support_prompt=(
                "They can choose one side, explain why, and describe one real example from study, work, or interview preparation."
            ),
            assessment_focus="Opinion, justification, and example-based reasoning.",
            dimension_keywords=("idea", "development", "vocabulary", "reasoning"),
        ),
        EnglishAssessmentQuestionTemplate(
            key="standard_reasoning_placement_skill",
            section="opinion_task",
            difficulty="standard",
            prompt="Before placements, should students spend more time improving communication or improving technical skills? Explain your view.",
            support_prompt=(
                "They can choose one side, mention the trade-off, and explain why it matters for interviews."
            ),
            assessment_focus="Balanced reasoning on a placement-relevant topic.",
            dimension_keywords=("idea", "development", "vocabulary", "communication"),
        ),
        EnglishAssessmentQuestionTemplate(
            key="standard_reasoning_confidence",
            section="opinion_task",
            difficulty="standard",
            prompt="In an interview, what makes a candidate sound confident without sounding overconfident?",
            support_prompt=(
                "They can talk about clarity, body language, honesty, examples, and tone."
            ),
            assessment_focus="Abstract explanation using placement-oriented vocabulary.",
            dimension_keywords=("idea", "development", "vocabulary", "communication"),
        ),
        EnglishAssessmentQuestionTemplate(
            key="standard_reasoning_help",
            section="opinion_task",
            difficulty="standard",
            prompt="When you are stuck on a problem, is it better to ask for help quickly or first try to solve it alone? Explain your answer.",
            support_prompt=(
                "They can compare both options and explain what they think is the best balance."
            ),
            assessment_focus="Comparison, reasoning, and clear stance-taking.",
            dimension_keywords=("idea", "development", "reasoning", "fluency"),
        ),
    ],
    "stretch_workplace": [
        EnglishAssessmentQuestionTemplate(
            key="stretch_workplace_unclear_manager",
            section="stretch_workplace",
            difficulty="stretch",
            prompt="Imagine your manager gives you unclear instructions, the deadline is near, and the team is already busy. How would you handle the situation and communicate professionally?",
            support_prompt=(
                "They can say how they would confirm the goal, prioritize the work, and communicate an update."
            ),
            assessment_focus="Handling ambiguity, prioritization, and professional language under pressure.",
            dimension_keywords=("interaction", "reasoning", "fluency", "grammar"),
        ),
        EnglishAssessmentQuestionTemplate(
            key="stretch_workplace_disagreement",
            section="stretch_workplace",
            difficulty="stretch",
            prompt="If you politely disagreed with an idea in a meeting, how would you express your view and still keep the discussion constructive?",
            support_prompt=(
                "They can mention acknowledging the other view first, explaining their concern, and suggesting an alternative."
            ),
            assessment_focus="Diplomatic language, nuance, and discussion management.",
            dimension_keywords=("interaction", "vocabulary", "reasoning", "communication"),
        ),
        EnglishAssessmentQuestionTemplate(
            key="stretch_workplace_nontechnical",
            section="stretch_workplace",
            difficulty="stretch",
            prompt="How would you explain a technical project result to a non-technical recruiter or client who only wants the main idea and business value?",
            support_prompt=(
                "They can simplify the context, remove jargon, and focus on the practical outcome."
            ),
            assessment_focus="Audience awareness, simplification, and higher-level communication control.",
            dimension_keywords=("communication", "clarity", "vocabulary", "reasoning"),
        ),
        EnglishAssessmentQuestionTemplate(
            key="stretch_workplace_include_quiet_member",
            section="stretch_workplace",
            difficulty="stretch",
            prompt="Suppose a quieter teammate has a good idea but is not speaking up. What would you say or do to include them in the discussion?",
            support_prompt=(
                "They can explain how they would invite the person in respectfully and move the discussion forward."
            ),
            assessment_focus="Leadership language, interaction management, and interpersonal sensitivity.",
            dimension_keywords=("interaction", "communication", "reasoning", "fluency"),
        ),
    ],
    "stretch_opinion": [
        EnglishAssessmentQuestionTemplate(
            key="stretch_opinion_ai_communication",
            section="stretch_opinion",
            difficulty="stretch",
            prompt="Do you think AI tools are improving communication in the workplace, or are they making people less thoughtful communicators? Explain your answer.",
            support_prompt=(
                "They can choose one side or a balanced view and explain one benefit and one concern."
            ),
            assessment_focus="Abstract opinion, balanced argument, and nuanced language.",
            dimension_keywords=("idea", "development", "vocabulary", "reasoning"),
        ),
        EnglishAssessmentQuestionTemplate(
            key="stretch_opinion_technical_vs_clarity",
            section="stretch_opinion",
            difficulty="stretch",
            prompt="For entry-level hiring, should companies value clear communication as much as technical skill? Why or why not?",
            support_prompt=(
                "They can compare the two, discuss the hiring context, and give a clear conclusion."
            ),
            assessment_focus="Placement-ready abstract reasoning and persuasive structure.",
            dimension_keywords=("idea", "development", "communication", "reasoning"),
        ),
        EnglishAssessmentQuestionTemplate(
            key="stretch_opinion_remote_collaboration",
            section="stretch_opinion",
            difficulty="stretch",
            prompt="Is remote collaboration helping young professionals become better communicators, or is it making communication weaker in some ways?",
            support_prompt=(
                "They can discuss one advantage, one drawback, and their final opinion."
            ),
            assessment_focus="Cause-effect reasoning, nuance, and extended discussion.",
            dimension_keywords=("idea", "development", "vocabulary", "reasoning"),
        ),
        EnglishAssessmentQuestionTemplate(
            key="stretch_opinion_accuracy_clarity_confidence",
            section="stretch_opinion",
            difficulty="stretch",
            prompt="In placement interviews, which matters most in spoken English: accuracy, clarity, or confidence? Explain how you would balance them.",
            support_prompt=(
                "They can choose one as most important, compare the others, and explain how all three affect interviews."
            ),
            assessment_focus="Trade-off discussion and precise spoken reasoning.",
            dimension_keywords=("idea", "development", "communication", "reasoning"),
        ),
    ],
}


def build_english_assessment_session_pool(
    session_id: str,
) -> list[EnglishAssessmentQuestionTemplate]:
    rng = Random(session_id)
    return [rng.choice(QUESTION_BUCKETS[bucket]) for bucket in QUESTION_BUCKET_ORDER]
