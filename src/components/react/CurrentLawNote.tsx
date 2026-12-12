import type { CurrentLawNote as Note } from "@lib/types";

interface Props {
  note: Note;
  /** Language of the note text; follows the explanation's language toggle. */
  lang?: "en" | "es";
}

/**
 * Shows where current Jalisco law differs from the official exam guide. The exam
 * still grades the official answer, so the note says so in the same breath.
 */
export default function CurrentLawNote({ note, lang = "en" }: Props) {
  const es = lang === "es";
  return (
    <aside
      lang={lang}
      className="mt-3 rounded-lg border border-warning/30 bg-warning-bg p-3 text-sm leading-relaxed"
    >
      <p className="font-semibold text-official">
        {es ? "Ley vigente: cambió desde la guía oficial" : "Current law: changed since the official guide"}
      </p>
      <p className="mt-1 text-text-primary">{es ? note.es : note.en}</p>
      <p className="mt-2 text-xs text-text-secondary">
        {es
          ? "En el examen, elija la respuesta oficial de arriba. "
          : "On the exam, choose the official answer above. "}
        <a
          href={note.source_url}
          target="_blank"
          rel="noopener noreferrer"
          className="underline underline-offset-2 hover:text-navy"
        >
          {note.citation}
        </a>
      </p>
    </aside>
  );
}
