# Translation Style Guide — ExpatDrive question bank

This is the standard every question, option, explanation and vocabulary entry in
`content/countries/*/*/questions.json` and `vocabulary.json` must meet. The content
tests in `src/lib/__tests__/content-quality.test.ts` enforce the mechanical parts.

The learner is an English-speaking expat who will sit the exam **in Spanish**. Every
English line exists to help them recognize and understand the Spanish they will see on
test day — never to replace it, and never to hint at the answer.

---

## The fields

| Field | What it is | Rules |
| --- | --- | --- |
| `question_original` | The question exactly as the official bank prints it (ALL CAPS). | Verbatim. Only fix PDF-extraction damage and missing accents. Never reword. |
| `question_es` | The same Spanish in sentence case, for reading. | Identical words to `question_original`. Sentence case, full accents (Á É Í Ó Ú Ñ Ü work in caps too), proper nouns capitalized (Jalisco, Ley de Movilidad…), `km/h` lowercase. |
| `options[].text_original` | Official option text. | Verbatim, except extraction damage and missing accents. |
| `question_translated` / `options[].text_translated` | **Clear English** — the primary learning aid. | See "Clear English" below. |
| `question_official_en` / `options[].text_official_en` | **Literal English** — word-for-word, shown under the "Literal" toggle so learners can map Spanish structure onto English. Not a government translation; never call it one. | See "Literal English" below. |
| `explanation_en` | Why the answer is right. | See "Explanations". |
| `explanation_es` | The same explanation in Mexican Professional Spanish (es-MX). | Full accents and ñ. Mirrors `explanation_en`. |
| `vocabulary[]` | 2–5 key terms from this question. | `es` exactly as it appears in the question (lowercase unless a proper noun, full accents); `en` = the glossary rendering. |

---

## Clear English (`*_translated`)

1. **Faithful, not creative.** Say what the Spanish says, in natural US English. Add no facts, examples, or qualifiers that are not in the Spanish.
2. **Mirror the form.** A Spanish question becomes an English question. A Spanish stem ending in `:` becomes an English stem ending in `:`, and each option must complete that stem grammatically.
3. **No answer hints — ever.**
   - Never put sign names, image descriptions, or `[IMAGE: …]` tags in a question. "What does this sign mean?" is the whole question.
   - No parentheses, dashes, or extra explanation on any option. The correct option gets exactly the same treatment as the distractors.
   - Keep each option's length proportional to its Spanish. If the Spanish correct answer is short, the English one is short.
   - Don't add emphasis (no caps, no "AND", no "only") unless the Spanish has it.
4. **Person.** Generic "nosotros" (debemos, podemos) → "you". Usted → "you". An option that answers a direct "¿Está usted…?" in first person ("Sí, estoy obligado…") stays first person ("Yes, I must…"). Be consistent within a question.
5. **Plain and short.** Prefer the shortest correct wording: "must" not "is obligated to"; "drive" not "circulate"; "slow down" not "diminish your speed".
6. **Numbers and units:** `20 km/h`, `50%`, `6,000 days of minimum wage`, `2 to 5 seconds`.
7. **True/False:** "Cierto" → "True", "Falso" → "False".

## Literal English (`*_official_en`)

1. Follow the Spanish word order and vocabulary as closely as English grammar allows, so a learner can line the two up word by word.
2. Keep real cognates where they are genuine English with the same meaning (infraction, circulation, preference of passage → "right of way" is acceptable when the cognate would be nonsense).
3. It must still be grammatical English. Literal does not mean broken.
4. Same no-hint rules as Clear English.

## Explanations

- **Lead with the rule.** Sentence one states the correct answer as a rule a driver can remember.
- **Then why**, in 1–2 sentences. Say why the tempting wrong option is wrong when that helps.
- **2–4 sentences total.** No filler ("It is important to note that…"), no double hyphens, no markdown.
- **No legal claims beyond the official answer key.** Where the law has changed since the bank was written, the change goes in the question's `current_law` field (`en`, `es`, `citation`, `source_url` pointing to the official text on congresoweb.congresojal.gob.mx), never in the explanation. It renders as a separate "Current law" callout that tells the user to choose the official answer on the exam. Every figure must be checked against the official law text; agents never invent one.
- `explanation_es` mirrors `explanation_en` sentence for sentence in Mexican Professional Spanish.

## Mexican Professional Spanish (es-MX)

- Every accent and ñ, always: vía, vías, circulación, señal, daños, años, niños, línea, tránsito, semáforo, vehículo, póliza, mínimo, cinturón, prohíbe, prelación, batería, ámbar, través, también, más (more), sólo is written `solo` (RAE 2010).
- Interrogatives carry accents only when interrogative or exclamative (qué, cuál, quién, cómo, dónde, cuándo).
- Mexican vocabulary: carro/auto/vehículo (not coche), manejar/conducir, estacionarse (not aparcar), llanta (not neumático), banqueta (not acera — but keep "acera" when the official text uses it), celular (not móvil), licencia de manejo / de conducir (not carné/carnet), placas (not matrícula), cajuela (not maletero), volante, claxon.
- **Never** "coger". Usted register in explanations.

---

## Glossary — one rendering per term

Use the Clear English column everywhere. Literal may use the cognate in parentheses.

| Spanish | Clear English | Literal (if different) |
| --- | --- | --- |
| agente vial, agente de vialidad, agente de tránsito | traffic officer | road agent / traffic agent |
| conductor | driver | |
| peatón, peatones | pedestrian(s) | |
| ciclista | cyclist | |
| motociclista | motorcyclist | |
| vehículo | vehicle | |
| vehículo automotor | motor vehicle | |
| circular | drive / travel | circulate |
| circulación (traffic) | traffic | circulation |
| retirar de la circulación | take off the road | remove from circulation |
| vía, vía pública, vialidad | road, public road | way / public way |
| crucero, cruce, intersección | intersection | crossing |
| semáforo | traffic light | traffic signal |
| luz roja / ámbar / verde | red / yellow / green light | red / amber / green light |
| siga / alto | go / stop | |
| preferencia de paso, prelación de paso, derecho de paso | right of way | preference of passage / priority of passage |
| ceder el paso | yield | give way |
| rebasar | pass | overtake |
| carril | lane | |
| acotamiento | shoulder | |
| banqueta, acera | sidewalk | |
| camellón | median | |
| glorieta | roundabout | traffic circle |
| sentido (de circulación) | direction of traffic | direction |
| calle de un solo sentido | one-way street | street of one direction |
| estacionarse en cordón | parallel park | park in a line |
| estacionarse en batería | angle park | park in battery |
| infracción | traffic violation | infraction |
| multa | fine | |
| sanción | penalty | sanction |
| grúa | tow truck | |
| depósito, corralón | impound lot | deposit |
| licencia de automovilista | standard driver's license | motorist license |
| licencia de chofer | chauffeur (commercial) license | chauffeur license |
| tarjeta de circulación | vehicle registration card | circulation card |
| placas | license plates | plates |
| placas sobrepuestas | overlaid (fake) plates | superimposed plates |
| estado de ebriedad | drunk / intoxicated | state of drunkenness |
| aliento alcohólico | alcohol on the breath | alcoholic breath |
| arresto administrativo | administrative detention | administrative arrest |
| salario mínimo | minimum wage | |
| días de salario mínimo | days of minimum wage | |
| UMA (Unidad de Medida y Actualización) | UMA (Mexico's indexed unit for fines) | |
| Ley de Movilidad (y Transporte) | Mobility Law | Law of Mobility |
| Ley de Vialidad | Traffic Law | Law of Roads |
| Reglamento | the regulations | the Regulation |
| señal restrictiva | regulatory sign | restrictive sign |
| señal preventiva | warning sign | preventive sign |
| señal informativa | informational sign | |
| señalamiento | signage / road sign | |
| direccionales | turn signals | directionals |
| luces intermitentes, luces de emergencia | hazard lights | intermittent lights |
| luces altas / bajas | high / low beams | high / low lights |
| claxon | horn | |
| cinturón de seguridad | seat belt | security belt |
| llanta | tire | |
| frenos | brakes | |
| zona escolar | school zone | |
| patrulla escolar | school crossing guard | school patrol |
| paso peatonal, cruce peatonal | crosswalk | pedestrian crossing |
| paso a nivel | railroad crossing | level crossing |
| distancia de seguimiento | following distance | |
| manejo defensivo | defensive driving | |
| punto ciego | blind spot | |
| espejo retrovisor | rearview mirror | |
| tablero | dashboard | |
| testigo (luz testigo) | warning light | witness light |
| acelerar / frenar | speed up / brake | accelerate / brake |
| disminuir la velocidad | slow down | reduce speed |
