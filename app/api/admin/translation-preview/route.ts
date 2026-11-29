import { isAdmin } from "@/lib/admin";
import { sameRequestOrigin } from "@/lib/request-origin";
import {
  MediaApiError,
  mediaErrorResponse,
  mediaJson,
} from "@/lib/media-api-errors";
import {
  integrationConfig,
  translateTexts,
  translationConnected,
} from "@/lib/media-integrations";
import {
  isTranslationProvider,
  translationProviders,
} from "@/lib/translation-providers";
import { isTranslationLanguage } from "@/lib/languages";

export async function POST(request: Request) {
  if (!(await isAdmin()))
    return Response.json({ error: "Not authorized" }, { status: 403 });
  if (request.headers.get("origin") && !sameRequestOrigin(request))
    return Response.json({ error: "Invalid origin" }, { status: 403 });

  try {
    const data = await mediaJson(request);
    if (!isTranslationLanguage(data.language))
      throw new MediaApiError(
        "INVALID_LANGUAGE",
        "language",
        "validation",
        "Choose a supported translation language.",
      );
    if (
      !Array.isArray(data.english) ||
      !data.english.length ||
      data.english.length > 5000 ||
      data.english.some(
        (text: unknown) =>
          typeof text !== "string" || !text.trim() || text.length > 12000,
      )
    )
      throw new MediaApiError(
        "INVALID_TRANSCRIPT",
        "english",
        "validation",
        "Prepare valid English sentence boxes before generating a translation.",
      );

    const config = await integrationConfig({ translation: true });
    if (!config.enabled)
      throw new MediaApiError(
        "GENERATION_DISABLED",
        "enabled",
        "validation",
        "Enable API generation in Media API connections first.",
      );
    if (
      !isTranslationProvider(config.translationProvider) ||
      !translationConnected(config)
    )
      throw new MediaApiError(
        "MISSING_CREDENTIAL",
        "translationProvider",
        "credentials",
        isTranslationProvider(config.translationProvider)
          ? `Save ${translationProviders[config.translationProvider]} credentials in Media API connections first.`
          : "Choose and save a translation provider first.",
      );

    const translations = await translateTexts(
      data.english.map((text: string) => text.trim()),
      data.language,
    );
    return Response.json(
      { translations },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return mediaErrorResponse(error, "pre-draft-translation");
  }
}
