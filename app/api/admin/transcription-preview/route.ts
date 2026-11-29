import { assemblyTimedSegments } from "@/lib/assembly-transcript";
import { stagedMedia } from "@/lib/admin-media";
import { isAdmin } from "@/lib/admin";
import { sameRequestOrigin } from "@/lib/request-origin";
import {
  MediaApiError,
  mediaErrorResponse,
  mediaJson,
} from "@/lib/media-api-errors";
import {
  assemblyRequest,
  integrationConfig,
} from "@/lib/media-integrations";
import { getMediaBucket } from "@/db";
import { importYoutubeEnglish } from "@/lib/youtube-captions";

export async function POST(request: Request) {
  if (!(await isAdmin()))
    return Response.json({ error: "Not authorized" }, { status: 403 });
  if (request.headers.get("origin") && !sameRequestOrigin(request))
    return Response.json({ error: "Invalid origin" }, { status: 403 });

  try {
    const data = await mediaJson(request);
    if (data.action === "captions") {
      const captionConfig = await integrationConfig({
        youtube: true,
        translation: false,
      });
      if (!captionConfig.enabled)
        throw new MediaApiError(
          "GENERATION_DISABLED",
          "enabled",
          "validation",
          "Enable API generation in Media API connections first.",
        );
      const rows = await importYoutubeEnglish(String(data.sourceUrl || ""));
      return Response.json(
        { state: "review", rows },
        { headers: { "Cache-Control": "no-store" } },
      );
    }

    const config = await integrationConfig({
      assembly: true,
      translation: false,
    });
    if (!config.enabled)
      throw new MediaApiError(
        "GENERATION_DISABLED",
        "enabled",
        "validation",
        "Enable API generation in Media API connections first.",
      );

    if (data.action === "poll") {
      const providerId = String(data.providerId || "");
      if (!/^[a-zA-Z0-9_-]{8,200}$/.test(providerId))
        throw new MediaApiError(
          "INVALID_PROVIDER_JOB",
          "providerId",
          "validation",
          "The transcription job identifier is invalid.",
        );
      if (!config.assemblyKey)
        throw new MediaApiError(
          "MISSING_CREDENTIAL",
          "assemblyKey",
          "credentials",
          "Save the selected English transcription API credentials first.",
        );
      const result = await assemblyRequest(
        `transcript/${providerId}`,
        config.assemblyKey,
      );
      if (result.status === "error")
        throw Error(
          typeof result.error === "string"
            ? result.error
            : "The transcription provider could not process this media.",
        );
      if (result.status !== "completed")
        return Response.json(
          { state: "transcribing", providerId },
          { headers: { "Cache-Control": "no-store" } },
        );
      let sentences: unknown = [];
      try {
        const detail = await assemblyRequest(
          `transcript/${providerId}/sentences`,
          config.assemblyKey,
        );
        sentences = detail.sentences;
      } catch {
        // Completed results include word timings when sentence retrieval fails.
      }
      const rows = assemblyTimedSegments(sentences, result);
      if (!rows.length) throw Error("No English speech was detected.");
      return Response.json(
        { state: "review", rows },
        { headers: { "Cache-Control": "no-store" } },
      );
    }

    if (data.action !== "start")
      throw new MediaApiError(
        "INVALID_ACTION",
        "action",
        "validation",
        "Choose a valid English generation action.",
      );
    const kind = data.kind === "audio" ? "audio" : "video";
    const uploaded = await stagedMedia(String(data.uploadKey || ""), kind);
    if (!uploaded)
      throw new MediaApiError(
        "MISSING_TRANSCRIPTION_SOURCE",
        "uploadKey",
        "validation",
        "Upload the matching media before generating English.",
      );
    const file = await getMediaBucket().get(uploaded.key);
    if (!file)
      throw Error("The uploaded media is unavailable.");

    if (config.transcriptionProvider && config.transcriptionProvider !== "assembly") {
      if (!config.transcriptionConnection?.key)
        throw new MediaApiError(
          "MISSING_CREDENTIAL",
          "transcriptionProvider",
          "credentials",
          "Save the selected English transcription API credentials first.",
        );
      const { configurableTranscription } = await import(
        "@/lib/configurable-providers"
      );
      const rows = await configurableTranscription(
        file,
        config.transcriptionConnection,
        config.transcriptionProvider,
      );
      return Response.json(
        { state: "review", rows },
        { headers: { "Cache-Control": "no-store" } },
      );
    }

    if (!config.assemblyKey)
      throw new MediaApiError(
        "MISSING_CREDENTIAL",
        "assemblyKey",
        "credentials",
        "Save the selected English transcription API credentials first.",
      );
    const upload = await assemblyRequest("upload", config.assemblyKey, {
      method: "POST",
      headers: { "Content-Type": "application/octet-stream" },
      body: file.body,
    });
    const transcript = await assemblyRequest("transcript", config.assemblyKey, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        audio_url: upload.upload_url,
        language_code: "en",
        speech_models: ["universal-3-pro", "universal-2"],
      }),
    });
    return Response.json(
      { state: "transcribing", providerId: transcript.id },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return mediaErrorResponse(error, "pre-draft-transcription");
  }
}
