import { auth } from "@clerk/nextjs/server";
import { AccessToken, type AccessTokenOptions, type VideoGrant } from "livekit-server-sdk";
import { NextResponse } from "next/server";
import { getLiveKitServerEnv } from "@/lib/env/server";
import { createInterviewSessionRecord, getInterviewSessionForStudent } from "@/server/queries/student";
import { resolveRequestContext } from "@/server/services/request-context";

async function createParticipantToken(
  userInfo: AccessTokenOptions,
  roomName: string,
  ttl = "30m",
) {
  const liveKitEnv = getLiveKitServerEnv();
  const token = new AccessToken(liveKitEnv.LIVEKIT_API_KEY, liveKitEnv.LIVEKIT_API_SECRET, {
    ...userInfo,
    ttl,
  });

  const grant: VideoGrant = {
    room: roomName,
    roomJoin: true,
    canPublish: true,
    canPublishData: true,
    canSubscribe: true,
  };

  token.addGrant(grant);
  return token.toJwt();
}

export async function POST(request: Request) {
  const liveKitEnv = getLiveKitServerEnv();
  const context = await resolveRequestContext();
  const { userId: clerkUserId } = await auth();
  if (!context?.activeMembership || context.activeMembership.role !== "student" || !clerkUserId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = (await request.json()) as { roleId?: string; sessionId?: string };

  try {
    const sessionResult =
      body.sessionId
        ? await getInterviewSessionForStudent(
            context.activeMembership.tenantId,
            context.userId,
            body.sessionId,
          )
        : body.roleId
          ? await createInterviewSessionRecord({
              tenantId: context.activeMembership.tenantId,
              userId: context.userId,
              roleId: body.roleId,
            })
          : null;

    if (!sessionResult) {
      return NextResponse.json(
        { error: "Interview session not found" },
        { status: 404 },
      );
    }

    const normalizedSession = "id" in sessionResult
        ? {
            sessionId: sessionResult.id,
            roomName: sessionResult.roomName,
            roleCode: sessionResult.roleCode,
            roleTitle: sessionResult.roleTitle,
            rubricId: sessionResult.rubricId,
            engineVersion: sessionResult.engineVersion,
            speechLocale: sessionResult.speechLocale,
            supportsReviewFlags: sessionResult.supportsReviewFlags,
          }
      : {
          sessionId: sessionResult.sessionId,
          roomName: sessionResult.roomName,
          roleCode: sessionResult.roleCode,
          roleTitle: sessionResult.roleTitle,
          rubricId: sessionResult.rubricId,
          engineVersion: sessionResult.engineVersion,
          speechLocale: sessionResult.speechLocale,
          supportsReviewFlags: sessionResult.supportsReviewFlags,
        };

    const participantToken = await createParticipantToken(
      {
        identity: context.email ?? context.userId,
        name: context.fullName ?? "Placement candidate",
        metadata: JSON.stringify({
          userEmail: context.email,
          sessionType: "campus_interview",
          sessionConfig: {
            sessionId: normalizedSession.sessionId,
            tenantId: context.activeMembership.tenantId,
            studentId: context.userId,
            studentUserId: context.userId,
            roleCode: normalizedSession.roleCode,
            roleTitle: normalizedSession.roleTitle,
            rubricId: normalizedSession.rubricId,
          },
        }),
      },
      normalizedSession.roomName,
      normalizedSession.roleCode === "english_assessment" ? "60m" : "30m",
    );

    return NextResponse.json({
      sessionId: normalizedSession.sessionId,
      roomName: normalizedSession.roomName,
      serverUrl: liveKitEnv.LIVEKIT_URL,
      participantToken,
      roleTitle: normalizedSession.roleTitle,
      roleCode: normalizedSession.roleCode,
      engineVersion: normalizedSession.engineVersion,
      speechLocale: normalizedSession.speechLocale,
      supportsReviewFlags: normalizedSession.supportsReviewFlags,
    });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to prepare interview connection",
      },
      { status: 400 },
    );
  }
}
