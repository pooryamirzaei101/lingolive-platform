"use client";
import {MediaSectionPicker} from '@/components/media-section-picker';
import {ManualSubtitleInput} from '@/components/manual-subtitle-input';
import {
  PreDraftTranslationCard,
  preDraftEnglishSignature,
  type PreDraftEnglishRow,
  type SavedPreDraftTranslation,
} from "@/components/pre-draft-translations";
import {YouTubeChannelPicker} from '@/components/youtube-channel-picker';
import {savedMediaSections} from '@/lib/media-sections';
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  DEFAULT_CATEGORIES,
  parseTranscript,
  type ContentSection,
  type VideoCategory,
} from "@/lib/video";
import {
  discardAdminMedia,
  prepareAdminMedia,
  uploadAdminMedia,
} from "@/lib/admin-upload-client";

import { generateThumbnailForLesson } from "@/lib/generate-thumbnail-client";
import { ThumbnailEditor } from "@/components/thumbnail-editor";
import { TranscriptEditor } from "@/components/transcript-editor";
import {
  translationLanguages,
  type TranslationLanguage,
} from "@/lib/languages";
import { parseSrt } from "@/lib/transcript-import";
const categoryLabel = (category: VideoCategory, categories: VideoCategory[]) =>
  `${category.parentId ? `${categories.find((c) => c.id === category.parentId)?.name || "Folder"} / ` : ""}${category.name}`;
export function VideoUpload({
  categories,
  initialSection = "video",
  lockedSection = false,
  studioLabel,
}: {
  categories: VideoCategory[];
  initialSection?: "video" | "speaking" | "youtube" | "podcast";
  lockedSection?: boolean;
  studioLabel?: "video" | "podcast" | "news" | "youtube";
}) {
  const router = useRouter(),
    formRef = useRef<HTMLFormElement>(null),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false),
    [section, setSection] = useState<"video" | "speaking" | "youtube" | "podcast">(
      initialSection,
    ),
    [formVersion,setFormVersion]=useState(0),
    [format, setFormat] = useState("landscape"),
    [mode, setMode] = useState(initialSection === "youtube" ? "srt" : "manual"),
    [lang] = useState<TranslationLanguage>("fa"),
    [title, setTitle] = useState(""),
    [description, setDescription] = useState(""),
    [sourceUrl, setSourceUrl] = useState(""),
    [videoSource, setVideoSource] = useState<"host" | "youtube">(initialSection === "youtube" ? "youtube" : "host"),
    [savedPreDraftTranslations, setSavedPreDraftTranslations] = useState<
      Partial<Record<TranslationLanguage, SavedPreDraftTranslation>>
    >({}),
    [preparedEnglishRows, setPreparedEnglishRows] = useState<PreDraftEnglishRow[]>([]),
    [preDraftSourceKey, setPreDraftSourceKey] = useState<string | null>(null),
    [preDraftSourceSignature, setPreDraftSourceSignature] = useState(""),
    [englishBusy, setEnglishBusy] = useState(false),
    [createdDraft, setCreatedDraft] = useState<string | null>(null);
  const studioSourceChoice = lockedSection && (initialSection === "video" || initialSection === "podcast" || initialSection === "youtube");
  const workflowLabel = studioLabel || (section === "podcast" ? "podcast" : section === "youtube" ? "youtube" : "video");
  const youtubeSource = studioSourceChoice ? videoSource === "youtube" : section === "youtube";
  useEffect(() => {
    fetch("/api/admin/media-integrations")
      .then((r) => r.json() as Promise<any>)
      .then((c) => {
        if (section === "youtube" && c.youtubeConnected) setMode("captions");
        else if (section !== "youtube" && c.enabled && (c.transcriptionConnected??c.assemblyConnected))
          setMode("api");
      })
      .catch(() => {});
  }, []);
  function currentSourceFile() {
    const name = youtubeSource ? "transcriptionFile" : "video";
    return formRef.current?.querySelector<HTMLInputElement>(
      `input[name="${name}"]`,
    )?.files?.[0];
  }
  function sourceSignature(file?: File) {
    return file ? `${file.name}:${file.size}:${file.lastModified}` : "";
  }
  async function getPreDraftEnglishRows(): Promise<PreDraftEnglishRow[]> {
    if (preparedEnglishRows.length) return preparedEnglishRows;
    const form = formRef.current;
    if (!form) throw Error("The lesson form is unavailable.");
    if (mode === "manual") {
      const raw = form.querySelector<HTMLInputElement>(
        'input[name="transcriptRows"]',
      )?.value;
      const rows = parseTranscript(raw || "[]");
      if (!rows.length)
        throw Error("Import the timestamped English transcript in step 7 first.");
      return rows.map(({ start, end, english }) => ({ start, end, english }));
    }
    if (mode === "srt") {
      const file = form.querySelector<HTMLInputElement>(
        'input[name="englishSrt"]',
      )?.files?.[0];
      if (!file) throw Error("Choose the English SRT file in step 7 first.");
      return parseSrt(await file.text()).map(({ start, end, text }) => ({
        start,
        end,
        english: text,
      }));
    }
    throw Error("Generate and review English in step 7 before translating it.");
  }
  function savePreDraftTranslation(
    language: TranslationLanguage,
    translation: SavedPreDraftTranslation,
  ) {
    setSavedPreDraftTranslations((current) => ({
      ...current,
      [language]: translation,
    }));
  }
  function dirtyPreDraftTranslation(language: TranslationLanguage) {
    setSavedPreDraftTranslations((current) => {
      const next = { ...current };
      delete next[language];
      return next;
    });
  }
  function chooseTranscriptMode(next: string) {
    if (preDraftSourceKey) void discardAdminMedia(preDraftSourceKey);
    setPreDraftSourceKey(null);
    setPreDraftSourceSignature("");
    setMode(next);
    setPreparedEnglishRows([]);
    setSavedPreDraftTranslations({});
  }
  async function generateEnglishBeforeDraft() {
    setEnglishBusy(true);
    setMessage("");
    try {
      let result: {
        error?: string;
        state?: string;
        providerId?: string;
        rows?: PreDraftEnglishRow[];
      };
      if (mode === "captions") {
        if (!sourceUrl.trim()) throw Error("Add the YouTube URL in step 1 first.");
        const response = await fetch("/api/admin/transcription-preview", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "captions", sourceUrl }),
        });
        result = await response.json();
        if (!response.ok) throw Error(result.error || "Captions could not be imported.");
      } else {
        const file = currentSourceFile();
        if (!file) throw Error("Choose the matching host media before generating English.");
        if (
          youtubeSource &&
          !new FormData(formRef.current!).get("rightsConfirmed")
        )
          throw Error("Confirm that you own the matching media or have permission to transcribe it.");
        const signature = sourceSignature(file);
        let uploadKey = preDraftSourceKey;
        if (!uploadKey || signature !== preDraftSourceSignature) {
          if (uploadKey) await discardAdminMedia(uploadKey);
          const kind = file.type.startsWith("audio/") ? "audio" : "video";
          uploadKey = await uploadAdminMedia(file, kind, setMessage);
          setPreDraftSourceKey(uploadKey);
          setPreDraftSourceSignature(signature);
        }
        const kind = file.type.startsWith("audio/") ? "audio" : "video";
        const started = await fetch("/api/admin/transcription-preview", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "start", uploadKey, kind }),
        });
        result = await started.json();
        if (!started.ok) throw Error(result.error || "English generation could not start.");
        for (let attempt = 0; result.state === "transcribing" && attempt < 400; attempt++) {
          setMessage("Generating timestamped English before the draft...");
          await new Promise((resolve) => setTimeout(resolve, 3000));
          const polled = await fetch("/api/admin/transcription-preview", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              action: "poll",
              providerId: result.providerId,
            }),
          });
          result = await polled.json();
          if (!polled.ok) throw Error(result.error || "English generation failed.");
        }
      }
      if (!Array.isArray(result.rows) || !result.rows.length)
        throw Error("The provider did not return timestamped English sentences.");
      const normalizedRows = result.rows.map((row: any) => ({
        ...row,
        translations:
          row?.translations && typeof row.translations === "object"
            ? row.translations
            : {},
      }));
      const rows = parseTranscript(JSON.stringify(normalizedRows)).map(
        ({ start, end, english }) => ({ start, end, english }),
      );
      if (!rows.length) throw Error("No valid English sentences were returned.");
      setPreparedEnglishRows(rows);
      setSavedPreDraftTranslations({});
      setMessage(`${rows.length} English sentence boxes generated. Review them, then generate translations in steps 8 and 9.`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "English generation failed.");
    } finally {
      setEnglishBusy(false);
    }
  }
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget,
      transcriptionSource = form.querySelector<HTMLInputElement>(
        'input[name="transcriptionFile"]',
      )?.files?.[0],
      hasTranscriptionSource = !!transcriptionSource?.size,
      rightsConfirmed = new FormData(form).get("rightsConfirmed") === "on";
    setBusy(true);
    setCreatedDraft(null);
    setMessage("Preparing uploadÃ¢â‚¬Â¦");
    let key: string | null = null;
    let saved = false;
    try {
      const savedTranslationPayload: Record<string, string[]> = {};
      const savedEntries = Object.entries(savedPreDraftTranslations);
      if (savedEntries.length) {
        const englishRows = await getPreDraftEnglishRows();
        const signature = preDraftEnglishSignature(englishRows);
        for (const [language, translation] of savedEntries) {
          if (!translation) continue;
          if (translation.englishSignature !== signature)
            throw Error(`${translationLanguages[language as TranslationLanguage]} must be generated again because the English transcript changed.`);
          savedTranslationPayload[language] = translation.values;
        }
      }
      if (
        mode === "captions" &&
        !confirm(
          "Import English captions using your connected YouTube account and API quota?",
        )
      ) {
        setBusy(false);
        return;
      }
      if (mode === "assembly" && hasTranscriptionSource && !rightsConfirmed)
        throw Error(
          "Confirm that you own the uploaded file or have permission to transcribe it.",
        );
      if (
        (mode === "api" || (mode === "assembly" && hasTranscriptionSource)) &&
        !confirm(
          "Send your original media to the selected transcription provider for English transcription? Provider charges may apply.",
        )
      ) {
        setBusy(false);
        return;
      }
      const sourceFile = currentSourceFile();
      const reusePreparedSource =
        !!preDraftSourceKey &&
        !!sourceFile &&
        sourceSignature(sourceFile) === preDraftSourceSignature;
      let prepared: { body: FormData; key: string | null };
      if (youtubeSource) {
        prepared = { body: new FormData(form), key: null };
      } else if (reusePreparedSource) {
        prepared = { body: new FormData(form), key: preDraftSourceKey };
        prepared.body.set("uploadKey", preDraftSourceKey!);
        prepared.body.delete("video");
        if (section === "podcast")
          prepared.body.set(
            "mediaKind",
            sourceFile!.type.startsWith("audio/") ? "audio" : "video",
          );
      } else if (section === "podcast") {
        const file = new FormData(form).get("video");
        if (!(file instanceof File) || !file.size)
          throw Error("Choose a podcast audio or video file.");
        const uploadKey = await uploadAdminMedia(
          file,
          file.type.startsWith("audio/") ? "audio" : "video",
          setMessage,
        );
        prepared = { body: new FormData(form), key: uploadKey };
        prepared.body.set("uploadKey", uploadKey);
        prepared.body.set(
          "mediaKind",
          file.type.startsWith("audio/") ? "audio" : "video",
        );
        prepared.body.delete("video");
      } else {
        prepared = await prepareAdminMedia(form, "video", setMessage);
      }
      key = prepared.key;
      prepared.body.delete("thumbnail");
      prepared.body.delete("transcriptionFile");
      prepared.body.delete("rightsConfirmed");
      prepared.body.set("sourceType", youtubeSource ? "youtube" : "host");
      prepared.body.set(
        "preparedTranslations",
        JSON.stringify(savedTranslationPayload),
      );
      if (preparedEnglishRows.length) {
        prepared.body.set("transcriptMode", "manual");
        prepared.body.set(
          "transcriptRows",
          JSON.stringify(
            preparedEnglishRows.map((row) => ({ ...row, translations: {} })),
          ),
        );
      } else if (mode === "assembly") prepared.body.set("transcriptMode", "api");
      const response = await fetch("/api/admin/video-lessons", {
          method: "POST",
          body: prepared.body,
        }),
        data = (await response.json()) as { error?: string; id?: string };
      if (!response.ok || !data.id) throw new Error(data.error || "The draft was not created. Please try again.");
      saved = true;
      if (reusePreparedSource && !youtubeSource) {
        setPreDraftSourceKey(null);
        setPreDraftSourceSignature("");
      }
      setCreatedDraft(data.id);
      const cover = form.querySelector<HTMLInputElement>(
        'input[name="thumbnail"]',
      )?.files?.[0];
      form.reset();
      setTitle(""); setDescription(""); setSourceUrl("");
      setPreparedEnglishRows([]);
      setSavedPreDraftTranslations({});
      setFormVersion(v=>v+1);
      router.refresh();
      if (data.id && cover) {
        const body = new FormData();
        body.set("image", cover);
        setMessage("Draft saved. Uploading thumbnailÃ¢â‚¬Â¦");
        const coverResponse = await fetch(
          `/api/admin/video-lessons/${data.id}/thumbnail`,
          { method: "POST", body },
        );
        if (!coverResponse.ok) {
          const coverError = (await coverResponse.json()) as { error?: string };
          throw Error(
            `Draft saved. ${coverError.error || "Thumbnail upload failed."}`,
          );
        }
        router.refresh();
      } else if (!youtubeSource && section !== "podcast" && data.id) {
        setMessage("Draft saved. Generating a cover from the videoÃ¢â‚¬Â¦");
        await generateThumbnailForLesson(data.id).catch(() => {});
        router.refresh();
      }
      if (
        youtubeSource &&
        mode === "assembly" &&
        data.id &&
        transcriptionSource
      ) {
        const source = transcriptionSource;
        const kind = source.type.startsWith("video/") ? "video" : "audio";
        setMessage(
          "Draft saved. Uploading your original transcription sourceÃ¢â‚¬Â¦",
        );
        let sourceKey: string | null = preDraftSourceKey;
        try {
          if (!sourceKey)
            sourceKey = await uploadAdminMedia(source, kind, setMessage);
          const linked = await fetch(
            `/api/admin/video-lessons/${data.id}/transcription-source`,
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                uploadKey: sourceKey,
                kind,
                rightsConfirmed,
              }),
            },
          );
          const linkedData = (await linked.json()) as { error?: string };
          if (!linked.ok)
            throw Error(
              linkedData.error || "Could not save transcription source.",
            );
          sourceKey = null;
          setPreDraftSourceKey(null);
          setPreDraftSourceSignature("");
        } catch (error) {
          if (sourceKey) await discardAdminMedia(sourceKey);
          throw error;
        }
      }
      if (
        !preparedEnglishRows.length &&
        ((mode === "api" && !youtubeSource) ||
          mode === "captions" ||
          (mode === "assembly" && hasTranscriptionSource))
      ) {
        setMessage(
          mode === "captions"
            ? "YouTube draft saved. Importing English captionsÃ¢â‚¬Â¦"
            : "Video draft saved. Starting English transcriptionÃ¢â‚¬Â¦",
        );
        const processing = await fetch(
          `/api/admin/video-lessons/${data.id}/processing`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              action: mode === "captions" ? "captions" : "start",
              languages: [],
            }),
          },
        );
        const result = (await processing.json()) as any;
        if (!processing.ok) throw Error(`Video draft saved. ${result.error}`);
        setMessage(
          mode === "captions"
            ? "English captions imported. Open the draft below to review and save, then generate the translation."
            : "English transcription started. Open the draft below to review and save its timestamps, then generate the translation.",
        );
        router.refresh();
      } else if (mode === "assembly")
        setMessage(
          "YouTube draft saved without an original media file. Open the draft to upload one later for the selected transcription provider, or import SRT/VTT, captions, or text instead.",
        );
      else
        setMessage(
          "Draft saved. Open the lesson below to review and adjust sentence timings before publishing.",
        );
    } catch (error) {
      if (key && !saved) await discardAdminMedia(key);
      setMessage(error instanceof Error ? error.message : "Upload failed");
    } finally {
      setBusy(false);
    }
  }
  return (
    <form ref={formRef} onSubmit={submit} className="admin-form video-create-workflow">
      {studioSourceChoice && <fieldset className="studio-step source-choice"><legend><span>1</span> Choose {workflowLabel === "news" ? "news video" : workflowLabel === "youtube" ? "lesson video" : workflowLabel} source</legend><div className="source-choice-grid">
        <label className={videoSource === "host" ? "selected" : ""}><input type="radio" checked={videoSource === "host"} onChange={() => { setVideoSource("host"); chooseTranscriptMode("manual"); }} /><span><strong>Upload on host</strong><small>{section === "podcast" ? "Upload audio, MP4, or WebM to LingoLive." : "Upload MP4 or WebM to LingoLive."}</small></span></label>
        <label className={videoSource === "youtube" ? "selected" : ""}><input type="radio" checked={videoSource === "youtube"} onChange={() => { setVideoSource("youtube"); chooseTranscriptMode("srt"); }} /><span><strong>Add from YouTube</strong><small>Paste a YouTube video or Shorts link.</small></span></label>
      </div>{youtubeSource&&<div className="youtube-source-panel"><div><strong>YouTube video source</strong><p>Paste a public YouTube video or Shorts URL below. The link is saved with the draft.</p></div><YouTubeChannelPicker onSelect={(video) => { setSourceUrl(`https://www.youtube.com/watch?v=${video.id}`); if (!title.trim()) setTitle(video.title); if (!description.trim()) setDescription(video.description); }} /><label>YouTube video or Shorts URL<input name="sourceUrl" type="url" inputMode="url" autoComplete="url" placeholder="https://www.youtube.com/watch?v=..." value={sourceUrl} onChange={(e) => setSourceUrl(e.target.value)} required autoFocus /></label></div>}<input type="hidden" name="contentKind" value={section} /></fieldset>}

      <section className="studio-step"><h3><span>{studioSourceChoice ? 2 : 1}</span> Folder and subfolder</h3><div className="admin-form-row">
        {!lockedSection && <label>Content section<select name="contentKind" value={section} onChange={(e) => setSection(e.target.value as "video" | "speaking" | "youtube" | "podcast")}><option value="video">Video lesson</option><option value="speaking">Speaking video</option><option value="youtube">YouTube video</option><option value="podcast">Podcast</option></select></label>}
        <label>Folder / subfolder<select name="category" key={section} required>{categories.filter((c) => c.section === section).map((c) => <option value={c.id} key={c.id}>{categoryLabel(c, categories)}</option>)}</select></label>
      </div><p className="field-help">Subfolders appear as Ã¢â‚¬Å“Main folder / SubfolderÃ¢â‚¬Â. Create missing folders above first.</p></section>

      <section className="studio-step"><h3><span>{studioSourceChoice ? 3 : 2}</span> Title, description, and placement</h3>
        <label>Title<input name="title" required maxLength={160} value={title} onChange={(e) => setTitle(e.target.value)} /></label>
        <label>Description<textarea name="description" rows={6} required maxLength={4000} placeholder="Describe what students will learn." value={description} onChange={(e) => setDescription(e.target.value)} /></label>
        <h4>Show this content in</h4>
        <MediaSectionPicker initial={[initialSection]} />
        <label>English level<select name="level"><option>Beginner</option><option>Intermediate</option><option>Advanced</option></select></label>
      </section>

      <section className="studio-step"><h3><span>{studioSourceChoice ? 4 : 3}</span> Thumbnail</h3><label>Thumbnail / cover image (optional: JPG, PNG, WebP, up to 8 MB)<input name="thumbnail" type="file" accept="image/jpeg,image/png,image/webp" /></label><p className="field-help">For a host video, LingoLive can generate a cover if none is uploaded.</p></section>

      <section className="studio-step"><h3><span>{studioSourceChoice ? 5 : 4}</span> {workflowLabel === "podcast" ? "Podcast format and media" : workflowLabel === "news" ? "News video format and media" : "Video format and media"}</h3>
        <label>Video format<select name="displayFormat" value={format} onChange={(e) => setFormat(e.target.value)}><option value="landscape">Standard landscape (16:9)</option><option value="vertical">Vertical / Short (9:16)</option><option value="square">Square (1:1)</option></select></label>
        {youtubeSource ? <div className="selected-source-summary"><strong>YouTube source selected</strong><span>{sourceUrl||"Add the YouTube URL in step 1 above."}</span></div> : <label>{section === "podcast" ? "Podcast audio or video (up to 100 MB)" : "Upload video on host (MP4 or WebM, up to 100 MB)"}<input name="video" type="file" accept={section === "podcast" ? "video/mp4,video/webm,audio/mpeg,audio/mp4,audio/wav,audio/ogg,audio/webm" : "video/mp4,video/webm"} required /></label>}
      </section>

      <section className="studio-step"><h3><span>{studioSourceChoice ? 6 : 5}</span> Choose how to add English transcript</h3><fieldset className="transcript-methods"><legend>English transcript method</legend>
        <label className={mode === "srt" ? "selected" : ""}><input type="radio" name="transcriptMode" value="srt" checked={mode === "srt"} onChange={() => chooseTranscriptMode("srt")} /><span><strong>Upload SRT file</strong><small>Import timed English subtitles.</small></span></label>
        {youtubeSource && <label className={mode === "captions" ? "selected" : ""}><input type="radio" name="transcriptMode" value="captions" checked={mode === "captions"} onChange={() => chooseTranscriptMode("captions")} /><span><strong>Import YouTube captions</strong><small>Use captions from your connected channel.</small></span></label>}
        <label className={(mode === "api" || mode === "assembly") ? "selected" : ""}><input type="radio" name="transcriptMode" value={youtubeSource ? "assembly" : "api"} checked={mode === "api" || mode === "assembly"} onChange={() => chooseTranscriptMode(youtubeSource ? "assembly" : "api")} /><span><strong>Generate with transcription API</strong><small>{youtubeSource ? "Provide matching original media." : "Generate from the host video."}</small></span></label>
        <label className={mode === "manual" ? "selected" : ""}><input type="radio" name="transcriptMode" value="manual" checked={mode === "manual"} onChange={() => chooseTranscriptMode("manual")} /><span><strong>Paste transcript or add line by line</strong><small>Paste timestamped English and translation, or edit separate sentence boxes.</small></span></label>
      </fieldset></section>

      <section className="studio-step"><h3><span>{studioSourceChoice ? 7 : 6}</span> English transcript input</h3>
        {mode === "srt" ? <label>English SRT file (up to 10 MB)<input name="englishSrt" type="file" accept=".srt" required /></label> : mode === "manual" ? <ManualSubtitleInput key={formVersion} language={lang} /> : <div className="admin-form">{mode === "assembly" && youtubeSource && <><label>Matching original audio or video (up to 100 MB)<input name="transcriptionFile" type="file" accept="video/mp4,video/webm,audio/mpeg,audio/mp4,audio/wav,audio/ogg,audio/webm" required /></label><label className="inline-check"><input name="rightsConfirmed" type="checkbox" /> I own this file or have permission to transcribe it.</label><p className="field-help">The file must exactly match the YouTube video.</p></>}<p className="api-note"><a href="/administration/media-apis">{mode === "captions" ? "Connect your YouTube account" : "Configure transcription API"}</a>. Generate English now, review it below, then prepare translations before creating the draft.</p><button type="button" className="button secondary" disabled={englishBusy} onClick={generateEnglishBeforeDraft}>{englishBusy ? "Generating English..." : "Generate English before draft"}</button></div>}
        {preparedEnglishRows.length > 0 && <div className="pre-draft-english-editor"><strong>{preparedEnglishRows.length} timestamped English sentence boxes</strong>{preparedEnglishRows.map((row, index) => <article className="subtitle-line-card" key={index}><strong>Sentence {index + 1}</strong><div className="admin-form-row"><label>Start (seconds)<input type="number" min="0" step="0.001" value={row.start} onChange={(event) => { const next = [...preparedEnglishRows]; next[index] = { ...row, start: Number(event.target.value) }; setPreparedEnglishRows(next); setSavedPreDraftTranslations({}); }} /></label><label>End (seconds)<input type="number" min="0" step="0.001" value={row.end} onChange={(event) => { const next = [...preparedEnglishRows]; next[index] = { ...row, end: Number(event.target.value) }; setPreparedEnglishRows(next); setSavedPreDraftTranslations({}); }} /></label></div><label>English sentence<textarea rows={3} value={row.english} onChange={(event) => { const next = [...preparedEnglishRows]; next[index] = { ...row, english: event.target.value }; setPreparedEnglishRows(next); setSavedPreDraftTranslations({}); }} /></label></article>)}</div>}
      </section>

      <section className="studio-step"><h3><span>{studioSourceChoice ? 8 : 7}</span> Persian translation</h3>
        <input type="hidden" name="translationLanguage" value={lang} />
        <p className="field-help">Generate Persian from the prepared English timestamps, review every sentence, then save it in this form before creating the draft.</p>
        <PreDraftTranslationCard key={`${formVersion}-fa`} language="fa" getEnglishRows={getPreDraftEnglishRows} onSave={savePreDraftTranslation} onDirty={dirtyPreDraftTranslation} />
        {mode === "srt" && <label>Persian SRT (optional, matching English timestamps)<input name="translationSrt" type="file" accept=".srt" /></label>}
      </section>

      <section className="studio-step"><h3><span>{studioSourceChoice ? 9 : 8}</span> Other language translations</h3>
        <p className="field-help">Every language is prepared before the draft. Generate it, edit its sentence boxes, and click Save translation. Unsaved languages are not added to the draft.</p>
        <div className="translation-language-grid" aria-label="Pre-draft language translations">
          {Object.keys(translationLanguages).filter((code) => code !== "fa").map((code) => <PreDraftTranslationCard key={`${formVersion}-${code}`} language={code as TranslationLanguage} getEnglishRows={getPreDraftEnglishRows} onSave={savePreDraftTranslation} onDirty={dirtyPreDraftTranslation} />)}
        </div>
      </section>

      <section className="studio-step draft-step"><h3><span>{studioSourceChoice ? 10 : 9}</span> Create draft, review, edit, and publish</h3><p>Create the draft, open it in the library, review English timestamps, generate the languages you need, edit every sentence box, save translations, preview the lesson, and publish only when ready.</p><button className="button primary" disabled={busy}>{busy ? "Saving..." : "Create draft"}</button><p role="status" className="form-status">{message}</p>{createdDraft&&<a className="button secondary" href={"/administration/media?tab=library#lesson-"+createdDraft}>Open draft for review and translations</a>}</section>
    </form>
  );}

export function VideoEditor({
  id,
  initial,
  status,
  category,
  categories,
  contentKind,
  title,
  description,
  level,
  displayFormat,
  sourceUrl,
  thumbnailKey,
  thumbnailSource,
  thumbnailSettings,
  sections = "[]",
  mimeType = "video/mp4",
  hasTranscriptionSource = false,
}: {
  id: string;
  initial: string;
  status: string;
  category: string;
  categories: VideoCategory[];
  contentKind: string;
  title: string;
  description: string;
  level: string;
  displayFormat: string;
  sourceUrl: string | null;
  thumbnailKey: string | null;
  thumbnailSource: string;
  thumbnailSettings: string;
  sections?: string;
  mimeType?: string;
  hasTranscriptionSource?: boolean;
}) {
  const router = useRouter(),
    [mediaVersion, setMediaVersion] = useState(0),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false);
  const hasSavedEnglish = parseTranscript(initial).length > 0;
  const isYoutube = contentKind === "youtube" || !!sourceUrl;
  async function change(body: object, method = "PATCH") {
    setBusy(true);
    setMessage("SavingÃ¢â‚¬Â¦");
    try {
      const response = await fetch(`/api/admin/video-lessons/${id}`, {
          method,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }),
        data = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(data.error || "Could not save");
      setMessage(method === "DELETE" ? "Deleted." : "Saved.");
      router.refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not save");
    } finally {
      setBusy(false);
    }
  }
  async function replaceVideo(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage("Preparing replacementÃ¢â‚¬Â¦");
    let key: string | null = null;
    try {
      const prepared = await prepareAdminMedia(
        event.currentTarget,
        "video",
        setMessage,
      );
      key = prepared.key;
      prepared.body.delete("thumbnail");
      const response = await fetch(`/api/admin/video-lessons/${id}/media`, {
          method: "POST",
          body: prepared.body,
        }),
        data = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(data.error || "Could not upload");
      setMediaVersion(Date.now());
      setMessage(
        "Video replaced. Review the transcript before publishing again.",
      );
      router.refresh();
    } catch (error) {
      if (key) await discardAdminMedia(key);
      setMessage(error instanceof Error ? error.message : "Could not upload");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="admin-editor">
      <div className="admin-actions">
        <button
          type="button"
          className="button secondary"
          disabled={
            busy ||
            (isYoutube &&
              status !== "published" &&
              !hasSavedEnglish)
          }
          onClick={() =>
            change({ status: status === "published" ? "draft" : "published" })
          }
        >
          {status === "published"
            ? "Unpublish"
            : isYoutube
              ? "Publish lesson and saved translations"
              : "Publish"}
        </button>
        <button
          type="button"
          className="button danger"
          disabled={busy}
          onClick={() => {
            if (
              confirm(
                `Permanently delete Ã¢â‚¬Å“${title}Ã¢â‚¬Â and its uploaded video, transcript, and cover image? This cannot be undone.`,
              )
            )
              change({}, "DELETE");
          }}
        >
          Delete video
        </button>
      </div>
      {isYoutube &&
        !hasSavedEnglish &&
        status !== "published" && (
          <p className="translation-pending">
            Create, review, and save the timestamped English transcript before
            publishing this YouTube lesson.
          </p>
        )}
      <p role="status">{message}</p>
      {status === "draft" && <div className="notice"><strong>Draft editing unlocked.</strong> You can edit the title, description, folder, placement sections, level, video format, source, thumbnail, English transcript, translations, timings, sentence boxes, and uploaded video before publishing again.</div>}
      <form
        className="admin-form"
        onSubmit={(event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          change({...Object.fromEntries(form.entries()),sections:form.getAll("sections")});
        }}
      >
        <MediaSectionPicker initial={savedMediaSections(sections)}/><label>
          Lesson title
          <input name="title" defaultValue={title} maxLength={160} required />
        </label>
        <label>
          Description
          <textarea
            name="description"
            defaultValue={description}
            rows={6}
            maxLength={4000}
          />
        </label>
        <div className="admin-form-row">
          <label>
            Level
            <select name="level" defaultValue={level}>
              <option>Beginner</option>
              <option>Intermediate</option>
              <option>Advanced</option>
            </select>
          </label>
          {(
            <label>
              Video format
              <select name="displayFormat" defaultValue={displayFormat}>
                <option value="landscape">Standard (landscape)</option>
                <option value="vertical">Vertical (reel style)</option>
                <option value="square">Square (1:1)</option>
              </select>
            </label>
          )}
        </div>
        {isYoutube && (
          <label>
            YouTube URL
            <input
              name="sourceUrl"
              defaultValue={sourceUrl?.replace("/embed/", "/watch?v=")}
              required
            />
          </label>
        )}
        <button className="button secondary" disabled={busy}>
          Save details
        </button>
      </form>
      <label className="admin-category-select">
        Move to folder
        <select
          value={category}
          onChange={(event) => {
            const selected = categories.find(
              (item) => item.id === event.target.value,
            );
            if (selected)
              change({ category: selected.id, contentKind: selected.section });
          }}
          disabled={busy}
        >
          {!categories.some((item) => item.id === category) && (
            <option value={category}>{category} (old folder)</option>
          )}
          {categories
            .filter(
              (item) =>
                ["video", "speaking", "youtube"].includes(item.section) &&
                (isYoutube
                  ? item.section === "youtube"
                  : item.section !== "youtube"),
            )
            .map((item) => (
              <option value={item.id} key={item.id}>
                {sectionNames[item.section]} / {categoryLabel(item, categories)}
              </option>
            ))}
        </select>
      </label>
      <ThumbnailEditor
        id={id}
        format={displayFormat}
        thumbnailKey={thumbnailKey}
        thumbnailSource={thumbnailSource}
        settings={thumbnailSettings}
        videoAvailable={!isYoutube&&!mimeType.startsWith("audio/")}
      />
      {
        <TranscriptEditor
          id={id}
          initial={initial}
          status={status}
          podcast={contentKind === "podcast"}
          podcastAudio={contentKind === "podcast"&&mimeType.startsWith("audio/")}
          youtube={isYoutube}
          sourceUrl={sourceUrl || undefined}
          mediaVersion={mediaVersion}
          hasTranscriptionSource={hasTranscriptionSource}
        />
      }
      {!isYoutube && contentKind !== "podcast" && (
        <form className="admin-form" onSubmit={replaceVideo}>
          <label>
            Replace video (MP4 or WebM, up to 100 MB)
            <input
              name="video"
              type="file"
              accept="video/mp4,video/webm"
              required
            />
          </label>
          <button className="button secondary" disabled={busy}>
            Replace video
          </button>
        </form>
      )}
      <p role="status">{message}</p>
    </div>
  );
}

const sectionNames: Record<ContentSection, string> = {
  podcast: "Podcasts",
  video: "Video Lessons",
  speaking: "Speaking Practice",
  reading: "Reading Room",
  daily: "Daily Lessons",
  youtube: "YouTube Videos",
  ielts: "IELTS Examples",
  tips: "Quick Tips",
};
const categoryHref = (section: ContentSection, id: string) =>
  section === "podcast"
    ? `/podcasts`
    : section === "reading"
      ? `/reading-room/categories/${id}`
      : section === "speaking"
        ? `/speaking-practice/categories/${id}`
        : section === "video"
          ? id === "news"
            ? "/news"
            : `/video-lessons/categories/${id}`
          : `/${{ podcast: "podcasts", daily: "daily-lessons", youtube: "youtube-videos", ielts: "ielts-examples", tips: "quick-tips" }[section]}/categories/${id}`;
export function CategoryManager({
  categories,
  section,
  rootId,
}: {
  categories: VideoCategory[];
  section: ContentSection;
  rootId?: string;
}) {
  const router = useRouter(),
    [newName, setNewName] = useState(""),
    [parentId, setParentId] = useState(rootId || ""),
    [editing, setEditing] = useState<string | null>(null),
    [name, setName] = useState(""),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false);
  async function save(
    method: "POST" | "PATCH" | "DELETE",
    body: { name?: string; id?: string; parentId?: string | null },
  ) {
    setBusy(true);
    setMessage("SavingÃ¢â‚¬Â¦");
    try {
      const response = await fetch("/api/admin/video-categories", {
          method,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...body, section }),
        }),
        data = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(data.error || "Could not save");
      setNewName("");
      setEditing(null);
      setMessage(method === "DELETE" ? "Folder deleted." : "Folder saved.");
      router.refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not save");
    } finally {
      setBusy(false);
    }
  }
  const all = categories.filter((c) => c.section === section);
  const belongsToRoot = (category: VideoCategory) => {
    let parent = category.parentId;
    for (let i = 0; i < all.length && parent; i++) {
      if (parent === rootId) return true;
      parent = all.find((item) => item.id === parent)?.parentId || null;
    }
    return false;
  };
  const underNews = (category: VideoCategory) => {
    let parent = category.parentId;
    for (let i = 0; i < all.length && parent; i++) {
      if (parent === "news") return true;
      parent = all.find((item) => item.id === parent)?.parentId || null;
    }
    return false;
  };
  const list = rootId
    ? all.filter(belongsToRoot)
    : section === "video"
      ? all.filter((c) => c.id !== "news" && !underNews(c))
      : all;
  return (
    <div className="category-manager">
      <div className="section-head">
        <div>
          <h2>{rootId ? "News" : sectionNames[section]} folders</h2>
          <p>
            Open a folder to see its lessons. Add a main folder or subcategory;
            renaming keeps its content in place.
          </p>
        </div>
      </div>
      <div className="category-admin-grid">
        {list.map((c) => (
          <div className="category-admin-row" key={c.id}>
            {editing === c.id ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  save("PATCH", { id: c.id, name });
                }}
              >
                <input
                  aria-label={`Rename ${c.name}`}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  maxLength={60}
                  required
                />
                <button disabled={busy}>Save</button>
                <button type="button" onClick={() => setEditing(null)}>
                  Cancel
                </button>
              </form>
            ) : (
              <>
                <strong>{categoryLabel(c, all)}</strong>
                <a
                  className="category-open-link"
                  href={`/administration/folders/${section}/${c.id}`}
                >
                  Open folder
                </a>
                <a
                  className="category-open-link"
                  href={
                    rootId
                      ? `/news/categories/${c.id}`
                      : categoryHref(section, c.id)
                  }
                >
                  Student view
                </a>
                <button
                  type="button"
                  onClick={() => {
                    setEditing(c.id);
                    setName(c.name);
                  }}
                >
                  Rename
                </button>
                {!DEFAULT_CATEGORIES[section].some(
                  (item) => item.id === c.id,
                ) && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      if (confirm(`Delete the empty folder "${c.name}"?`))
                        save("DELETE", { id: c.id });
                    }}
                  >
                    Delete
                  </button>
                )}
              </>
            )}
          </div>
        ))}
      </div>
      <form
        className="category-add"
        onSubmit={(e) => {
          e.preventDefault();
          save("POST", { name: newName, parentId: parentId || null });
        }}
      >
        <label>
          New folder
          <input
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            maxLength={60}
            placeholder={
              rootId
                ? "For example: World News"
                : section === "video"
                  ? "For example: Grammar Practice"
                  : section === "podcast"
                    ? `/podcasts`
                    : section === "reading"
                      ? "For example: Travel Stories"
                      : "For example: Job interviews"
            }
            required
          />
        </label>
        <label>
          Inside folder
          <select
            value={parentId}
            onChange={(e) => setParentId(e.target.value)}
          >
            {rootId ? (
              <option value={rootId}>News</option>
            ) : (
              <option value="">Main folder</option>
            )}
            {list.map((c) => (
              <option value={c.id} key={c.id}>
                {categoryLabel(c, all)}
              </option>
            ))}
          </select>
        </label>
        <button className="button secondary" disabled={busy}>
          Add folder
        </button>
      </form>
      <p role="status">{message}</p>
    </div>
  );
}

export function VideoStudio({lessons,categories}:{lessons:Array<{id:string;title:string;status:string;category:string;level:string;description:string;transcript:string;sections:string;mimeType:string;displayFormat:string;sourceUrl:string|null;thumbnailKey:string|null;thumbnailSource:string;thumbnailSettings:string;createdAt:number}>;categories:VideoCategory[]}){
 const [view,setView]=useState("drafts"),[search,setSearch]=useState(""),[category,setCategory]=useState("all"),[level,setLevel]=useState("all"),[sort,setSort]=useState("newest"),router=useRouter(),[busy,setBusy]=useState(false);
 const count=(status:string)=>lessons.filter(item=>status==="all"||item.status===status).length;
 const filtered=lessons.filter(item=>{const inView=view==="all"||item.status===(view==="drafts"?"draft":view);return inView&&(!search.trim()||item.title.toLowerCase().includes(search.trim().toLowerCase()))&&(category==="all"||item.category===category)&&(level==="all"||item.level===level)}).sort((a,b)=>sort==="newest"?b.createdAt-a.createdAt:a.createdAt-b.createdAt);
 async function status(id:string,next:"archived"|"draft"){setBusy(true);try{const r=await fetch(`/api/admin/video-lessons/${id}`,{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({status:next})});const d=await r.json();if(!r.ok)throw Error(d.error||"Could not change status");router.refresh()}catch(error){alert(error instanceof Error?error.message:"Could not change status")}finally{setBusy(false)}}
 return <><div className="reading-studio-head"><div><h2>Video lessons</h2><p>Draft, review, publish, and archive video lessons from one clean studio.</p></div><span className="reading-count">{filtered.length} lesson{filtered.length===1?"":"s"}</span></div><nav className="reading-view-tabs" aria-label="Video lesson views">{[["drafts","Drafts"],["published","Published"],["archived","Archived"],["all","All lessons"]].map(([key,label])=><button type="button" key={key} className={view===key?"active":""} onClick={()=>setView(key)}>{label}<span>{count(key)}</span></button>)}</nav><div className="reading-filters"><label>Search by title<input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search lessons…"/></label><label>Folder/category<select value={category} onChange={e=>setCategory(e.target.value)}><option value="all">All folders</option>{categories.map(c=><option value={c.id} key={c.id}>{c.name}</option>)}</select></label><label>Level<select value={level} onChange={e=>setLevel(e.target.value)}><option value="all">All levels</option><option>Beginner</option><option>Intermediate</option><option>Advanced</option></select></label><label>Sort<select value={sort} onChange={e=>setSort(e.target.value)}><option value="newest">Newest first</option><option value="oldest">Oldest first</option></select></label></div>{filtered.length?filtered.map(lesson=><article className="admin-lesson" id={`lesson-${lesson.id}`} key={lesson.id}><details open={lesson.status==="draft"}><summary><strong>{lesson.title}</strong><span className={`news-status-badge ${lesson.status}`}>{lesson.status}</span></summary><a href={`/video-lessons/${lesson.id}`}>Preview lesson</a>{lesson.status==="published"&&<div className="admin-actions"><button type="button" className="button secondary" disabled={busy} onClick={()=>status(lesson.id,"draft")}>Unpublish</button><button type="button" className="button secondary" disabled={busy} onClick={()=>status(lesson.id,"archived")}>Archive</button></div>}{lesson.status==="archived"&&<div className="admin-actions"><button type="button" className="button secondary" disabled={busy} onClick={()=>status(lesson.id,"draft")}>Restore to drafts</button></div>}<VideoEditor sections={lesson.sections} mimeType={lesson.mimeType} id={lesson.id} initial={lesson.transcript} status={lesson.status} category={lesson.category} categories={categories} contentKind="video" title={lesson.title} description={lesson.description} level={lesson.level} displayFormat={lesson.displayFormat} sourceUrl={lesson.sourceUrl} thumbnailKey={lesson.thumbnailKey} thumbnailSource={lesson.thumbnailSource} thumbnailSettings={lesson.thumbnailSettings}/></details></article>):<p className="notice">No lessons match this view and filter.</p>}</>
}