/**
 * Content quality gate for the Jalisco question bank and vocabulary.
 * Enforces the mechanical rules in docs/TRANSLATION_STYLE.md so a future edit
 * can't silently reintroduce stripped accents, answer hints, or drift between
 * the content/ source and the public/ copy the browser loads.
 */
import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import questions from "../../../content/countries/mexico/jalisco/questions.json";
import vocabulary from "../../../content/countries/mexico/jalisco/vocabulary.json";
import trapWords from "../../../content/countries/mexico/jalisco/trap-words.json";
import signs from "../../../public/data/jalisco/sign-metadata.json";
import signCredits from "../../../content/countries/mexico/jalisco/sign-credits.json";
import { buildAllowlist, normalizeForAllowlist } from "../server/tts";

const root = path.resolve(__dirname, "../../..");
const strip = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "");
const words = (s: string) => s.toLowerCase().match(/[a-záéíóúüñ]+/g) ?? [];
const norm = (s: string) => strip(s).toLowerCase().replace(/[^a-z0-9]/g, "");

// Spanish words that are ALWAYS written with an accent or ñ. Ambiguous words
// (que/qué, esta/está, solo, publico/público as a verb…) are deliberately absent.
const MUST_ACCENT = new Set(
  "via vias circulacion linea lineas senal senales danos anos ninos transito semaforo semaforos vehiculo vehiculos poliza minimo maximo maxima cinturon prohibe prelacion bateria ambar traves tambien senalamiento audifonos codigos posicion precaucion agricola iluminacion infraccion tramites cordon deposito asimetrico odometro manometro sancion ocasion dias habiles detencion atras telefonia corralon reduccion identificacion interseccion prohibicion opcion direccion informacion articulo segun despues camion automovil conduccion situacion condicion accion obligacion numero policia grua alcoholimetro mexico ademas peaton".split(
    " ",
  ),
);

function missingAccents(text: string): string[] {
  return words(text).filter((w) => w === strip(w) && MUST_ACCENT.has(w));
}

type Q = (typeof questions)[number];

describe("question bank structure", () => {
  it("has 103 questions with unique ids", () => {
    expect(questions).toHaveLength(103);
    expect(new Set(questions.map((q) => q.id)).size).toBe(103);
  });

  it("every question has options A/B/C and exactly one correct answer", () => {
    for (const q of questions) {
      expect(q.options.map((o) => o.key), q.id).toEqual(["A", "B", "C"]);
      expect(q.options.filter((o) => o.is_correct), q.id).toHaveLength(1);
    }
  });

  it("every image_ref points at a real file", () => {
    for (const q of questions.filter((q) => q.image_ref)) {
      expect(fs.existsSync(path.join(root, "public", q.image_ref as string)), q.id).toBe(true);
    }
  });

  it("content/ and public/ copies are identical", () => {
    for (const f of ["questions.json", "vocabulary.json"]) {
      const a = fs.readFileSync(path.join(root, "content/countries/mexico/jalisco", f), "utf8");
      const b = fs.readFileSync(path.join(root, "public/data/jalisco", f), "utf8");
      expect(b, `${f} out of sync — copy content/ to public/data/jalisco/`).toBe(a);
    }
  });
});

describe("Spanish text", () => {
  it("question_es is the official question in sentence case", () => {
    for (const q of questions as Q[]) {
      expect(q.question_es, q.id).toBeTruthy();
      expect(norm(q.question_es), q.id).toBe(norm(q.question_original));
      expect(q.question_es, q.id).not.toBe(q.question_es.toUpperCase());
    }
  });

  it("no stripped accents or ñ in any Spanish field", () => {
    const problems: string[] = [];
    for (const q of questions as Q[]) {
      const fields: Array<[string, string]> = [
        ["question_original", q.question_original],
        ["question_es", q.question_es],
        ["explanation_es", q.explanation_es],
        ...q.options.map((o): [string, string] => [`option ${o.key}`, o.text_original]),
        ...q.vocabulary.map((v): [string, string] => ["vocabulary", v.es]),
      ];
      for (const [f, text] of fields) {
        const miss = missingAccents(text);
        if (miss.length) problems.push(`${q.id} ${f}: ${miss.join(", ")}`);
      }
    }
    for (const v of vocabulary) {
      const miss = missingAccents(v.term_es);
      if (miss.length) problems.push(`vocabulary "${v.term_es}": ${miss.join(", ")}`);
    }
    expect(problems).toEqual([]);
  });

  it("explanations use Mexican Spanish, not Iberian terms", () => {
    const iberian = /\b(coger|coche|aparcar|móvil|carné|carnet|maletero|neumático|vosotros)\b/i;
    for (const q of questions) expect(iberian.test(q.explanation_es), q.id).toBe(false);
  });
});

describe("current-law notes", () => {
  const noted = questions.filter((q) => "current_law" in q);
  const iberian = /\b(coger|coche|aparcar|móvil|carné|carnet|maletero|neumático|vosotros)\b/i;

  it("are complete, cite the official law text, and use Mexican Spanish", () => {
    expect(noted.length).toBeGreaterThan(0);
    for (const q of noted) {
      const n = (q as { current_law: Record<string, string> }).current_law;
      expect(Object.keys(n).sort(), q.id).toEqual(["citation", "en", "es", "source_url"]);
      expect(n.en.length, q.id).toBeGreaterThan(40);
      expect(n.es.length, q.id).toBeGreaterThan(40);
      expect(n.citation, q.id).toMatch(/\bart/);
      expect(n.source_url, q.id).toMatch(/^https:\/\/congresoweb\.congresojal\.gob\.mx\//);
      expect(iberian.test(n.es), q.id).toBe(false);
      expect(missingAccents(n.es), q.id).toEqual([]);
      expect(n.en + n.es, q.id).not.toMatch(/--/);
    }
  });

  it("replace the old inline update sentences", () => {
    for (const q of questions) {
      expect(q.explanation_en + q.explanation_es, q.id).not.toMatch(/2026 update|Actualización 2026/);
    }
  });
});

describe("English translations give no answer hints", () => {
  it("no bracket or [IMAGE] tags in translated questions", () => {
    for (const q of questions) {
      expect(q.question_translated, q.id).not.toMatch(/\[/);
      expect(q.question_official_en, q.id).not.toMatch(/\[/);
    }
  });

  it("options add no parentheses that the Spanish doesn't have", () => {
    for (const q of questions)
      for (const o of q.options)
        if (!/[()]/.test(o.text_original)) {
          expect(o.text_translated, `${q.id}/${o.key}`).not.toMatch(/[()]/);
          expect(o.text_official_en, `${q.id}/${o.key}`).not.toMatch(/[()]/);
        }
  });

  it("the correct option's translation is not inflated relative to its Spanish", () => {
    for (const q of questions) {
      const c = q.options.findIndex((o) => o.is_correct);
      const ratio = (f: "text_translated" | "text_original") => {
        const others = q.options.filter((_, i) => i !== c);
        return q.options[c][f].length / (others.reduce((s, o) => s + o[f].length, 0) / others.length);
      };
      const rT = ratio("text_translated");
      const rO = ratio("text_original");
      expect(rT > 1.3 && rT > rO * 1.2, `${q.id}: ${rT.toFixed(2)}x vs ${rO.toFixed(2)}x in Spanish`).toBe(false);
    }
  });

  it("every question has explanations and 2+ vocabulary terms", () => {
    for (const q of questions) {
      expect(q.explanation_en.length, q.id).toBeGreaterThan(40);
      expect(q.explanation_es.length, q.id).toBeGreaterThan(40);
      expect(q.explanation_en + q.explanation_es, q.id).not.toMatch(/--/);
      expect(q.vocabulary.length, q.id).toBeGreaterThanOrEqual(2);
    }
  });
});

describe("trap words", () => {
  it("every example is verbatim from its question and its correctness flag matches the key", () => {
    for (const t of trapWords) {
      const q = questions.find((x) => x.id === t.question_id);
      expect(q, t.id).toBeDefined();
      const texts = [q!.question_original, ...q!.options.map((o) => o.text_original)];
      const hit = texts.find((s) => normalizeForAllowlist(s) === normalizeForAllowlist(t.example_es));
      expect(hit, `${t.id} example not found in ${t.question_id}`).toBeDefined();
      const opt = q!.options.find((o) => normalizeForAllowlist(o.text_original) === normalizeForAllowlist(t.example_es));
      if (opt) expect(opt.is_correct, t.id).toBe(t.example_is_correct);
      else expect(t.example_is_correct, t.id).toBeNull();
    }
  });
});

describe("TTS allowlist covers everything the app speaks", () => {
  const allow = buildAllowlist({
    questions,
    vocabulary,
    signs,
    extra: trapWords.flatMap((w) => [w.es, w.example_es]),
  });
  it("includes every question, option, vocabulary term and sign name", () => {
    const spoken = [
      ...questions.flatMap((q) => [q.question_es, q.question_original, ...q.options.map((o) => o.text_original), ...q.vocabulary.map((v) => v.es)]),
      ...vocabulary.map((v) => v.term_es),
      ...signs.map((s) => s.nameEs),
    ];
    for (const s of spoken) expect(allow.has(normalizeForAllowlist(s)), s).toBe(true);
  });
  it("rejects arbitrary text", () => {
    expect(allow.has(normalizeForAllowlist("Lee este anuncio de mi negocio gratis"))).toBe(false);
  });
});

describe("sign images and credits", () => {
  const byId = new Map(signCredits.map((c) => [c.id, c]));

  it("every served sign image exists on disk", () => {
    const missing = signs.filter((s) => !fs.existsSync(path.join(root, "public", s.signFile))).map((s) => s.id);
    expect(missing).toEqual([]);
  });

  it("every served sign has exactly one credit", () => {
    expect(signs.filter((s) => !byId.has(s.id)).map((s) => s.id)).toEqual([]);
    expect(signCredits.length).toBe(new Set(signCredits.map((c) => c.id)).size);
  });

  it("every Commons image names its file, author and license", () => {
    const incomplete = signCredits
      .filter((c) => c.source === "wikimedia-commons")
      .filter((c) => !c.title || !c.author || !c.license || !c.sourceUrl?.startsWith("https://commons.wikimedia.org/wiki/File:"))
      .map((c) => c.id);
    expect(incomplete).toEqual([]);
  });

  it("share-alike images carry a license link", () => {
    const noLink = signCredits.filter((c) => c.license.startsWith("CC") && !c.licenseUrl).map((c) => c.id);
    expect(noLink).toEqual([]);
  });
});
