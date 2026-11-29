"use client";

import { useState } from "react";
import {
  translationDirection,
  translationLanguages,
  type TranslationLanguage,
} from "@/lib/languages";

export type PreDraftEnglishRow = {
  start: number;
  end: number;
  english: string;
};

export type SavedPreDraftTranslation = {
  values: string[];
  englishSignature: string;
};

export function preDraftEnglishSignature(rows: PreDraftEnglishRow[]) {
  return JSON.stringify(
    rows.map(({ start, end, english }) => ({
      start,
      end,
      english: english.trim(),
    })),
  );
}

export function PreDraftTranslationCard({
  language,
  getEnglishRows,
  onSave,
  onDirty,
}: {
  language: TranslationLanguage;
  getEnglishRows: () => Promise<PreDraftEnglishRow[]>;
  onSave: (
    language: TranslationLanguage,
    translation: SavedPreDraftTranslation,
  ) => void;
  onDirty: (language: TranslationLanguage) => void;
}) {
  const [values, setValues] = useState<string[]>([]);
  const [signature, setSignature] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const name = translationLanguages[language];

  async function generate() {
    setMessage("");
    setBusy(true);
    try {
      const rows = await getEnglishRows();
      if (!rows.length) throw Error("Prepare the timestamped English transcript first.");
      if (
        !confirm(
          `Generate ${name} from ${rows.length} English sentences? This uses the saved translation provider and may use provider quota.`,
        )
      )
        return;
      const response = await fetch("/api/admin/translation-preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          language,
          english: rows.map((row) => row.english),
        }),
      });
      const data = (await response.json()) as {
        error?: string;
        translations?: string[];
      };
      if (!response.ok || !Array.isArray(data.translations))
        throw Error(data.error || "Translation could not be generated.");
      if (data.translations.length !== rows.length)
        throw Error("The provider returned an incomplete translation.");
      onDirty(language);
      setSaved(false);
      setValues(data.translations);
      setSignature(preDraftEnglishSignature(rows));
      setMessage(
        `${name} generated. Review every sentence, then click Save translation.`,
      );
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Translation could not be generated.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    setMessage("");
    setBusy(true);
    try {
      const rows = await getEnglishRows();
      const currentSignature = preDraftEnglishSignature(rows);
      if (!values.length || values.length !== rows.length)
        throw Error("Generate this translation before saving it.");
      if (signature !== currentSignature)
        throw Error(
          "The English transcript changed. Generate this language again before saving.",
        );
      const cleaned = values.map((value) => value.trim());
      if (cleaned.some((value) => !value))
        throw Error("Complete every translated sentence before saving.");
      onSave(language, {
        values: cleaned,
        englishSignature: currentSignature,
      });
      setValues(cleaned);
      setSaved(true);
      setMessage(`${name} saved in this draft form.`);
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Translation could not be saved.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <article className={`pre-draft-translation-card ${saved ? "saved" : ""}`}>
      <header>
        <strong>{name}</strong>
        <span>{saved ? "Saved" : values.length ? "Review needed" : "Not generated"}</span>
      </header>
      <div className="admin-actions">
        <button
          type="button"
          className="button secondary"
          disabled={busy}
          onClick={generate}
        >
          {busy ? "Working..." : "Generate translation"}
        </button>
        <button
          type="button"
          className="button secondary"
          disabled={busy || !values.length}
          onClick={save}
        >
          Save translation
        </button>
      </div>
      {values.length > 0 && (
        <div className="pre-draft-translation-sentences">
          <strong>Edit {name} translation before saving</strong>
          <p className="field-help">
            Every sentence box below is editable. Correct wording such as Turkish phrasing, then click Save translation.
          </p>
          {values.map((value, index) => (
            <label key={index}>
              Sentence {index + 1}
              <textarea
                rows={3}
                dir={translationDirection(language)}
                value={value}
                aria-label={`${name} sentence ${index + 1}`}
                onChange={(event) => {
                  const next = [...values];
                  next[index] = event.target.value;
                  setValues(next);
                  setSaved(false);
                  onDirty(language);
                }}
              />
            </label>
          ))}
        </div>
      )}
      <p role="status" className="field-help">
        {message}
      </p>
    </article>
  );
}
