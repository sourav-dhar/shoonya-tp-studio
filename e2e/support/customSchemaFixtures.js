// SPIKE (pipeline card P0-1): hand-written label configs in the exact style the server-side generator will emit
// (design spec B.4), and task data builders, used to prove how the vendored Label Studio 1.4.0 renders them.
// The strings are the same ones the backend policy check was run against (docs/pipeline/p0-1-lsf-findings.md).

const STYLE = "<Style>.ant-input { font-size: large; }</Style>";

const scale = (name, title, labels = {}) => `  <View>
    <Header value="${title}" size="4"/>
    <Choices name="${name}" toName="f_text" choice="single-radio" showInline="true">
${[1, 2, 3, 4, 5]
  .map((n) => `      <Choice value="${labels[n] ? `${n} - ${labels[n]}` : n}" alias="${n}"/>`)
  .join("\n")}
    </Choices>
  </View>`;

const KEEP_DROP_XML = `<View>
  ${STYLE}
  <View>
    <Header value="Document" size="4"/>
    <Text name="f_text" value="$f_text"/>
    <Header value="Source address: $f_url" size="6"/>
  </View>
  <View>
    <Header value="Keep this document?" size="4"/>
    <Choices name="q_decision" toName="f_text" choice="single-radio" showInline="true" required="true" requiredMessage="Please answer: Keep this document?">
      <Choice value="Keep" alias="keep" hotkey="k"/>
      <Choice value="Drop" alias="drop" hotkey="d"/>
    </Choices>
  </View>
  <View visibleWhen="choice-selected" whenTagName="q_decision" whenChoiceValue="drop">
    <Header value="Why drop it?" size="4"/>
    <Choices name="q_drop_reasons" toName="f_text" choice="multiple" required="true" requiredMessage="Please answer: Why drop it?">
      <Choice value="Spam or advertising" alias="spam_ads"/>
      <Choice value="Menus, cookie notices, boilerplate" alias="boilerplate"/>
      <Choice value="Machine-generated or machine-translated" alias="machine_generated"/>
      <Choice value="Wrong language" alias="wrong_language"/>
    </Choices>
  </View>
${scale("q_quality", "Content quality", { 1: "Very poor", 3: "Acceptable", 5: "Excellent" })}
  <View>
    <Header value="Comment (optional)" size="4"/>
    <TextArea name="q_note" toName="f_text" rows="2" maxSubmissions="1" editable="true" transcription="true"/>
  </View>
</View>`;

const TRANSLATION_XML = `<View>
  ${STYLE}
  <View>
    <Header value="Source sentence" size="4"/>
    <Text name="f_source" value="$f_source"/>
    <Header value="Translation" size="4"/>
    <Text name="f_translation" value="$f_translation"/>
    <Header value="Target language: $f_target_language" size="6"/>
  </View>
  <View>
    <Header value="Is the translation correct?" size="4"/>
    <Choices name="q_is_correct" toName="f_translation" choice="single-radio" required="true" requiredMessage="Please answer: Is the translation correct?">
      <Choice value="Correct" alias="correct" hotkey="c"/>
      <Choice value="Has errors" alias="has_errors" hotkey="e"/>
      <Choice value="Wrong" alias="wrong" hotkey="w"/>
    </Choices>
  </View>
  <View>
    <Header value="Adequacy" size="4"/>
    <Choices name="q_adequacy" toName="f_translation" choice="single-radio" showInline="true">
${[1, 2, 3, 4, 5].map((n) => `      <Choice value="${n}" alias="${n}"/>`).join("\n")}
    </Choices>
  </View>
  <View>
    <Header value="Fluency" size="4"/>
    <Rating name="q_fluency" toName="f_translation" maxRating="5" icon="star" size="medium"/>
  </View>
  <View visibleWhen="choice-selected" whenTagName="q_is_correct" whenChoiceValue="has_errors,wrong">
    <Header value="Corrected translation" size="4"/>
    <TextArea name="q_corrected" toName="f_translation" value="$f_translation" rows="4" transcription="true" showSubmitButton="true" maxSubmissions="1" editable="false" required="true" requiredMessage="Please answer: Corrected translation"/>
  </View>
  <View visibleWhen="choice-selected" whenTagName="q_is_correct" whenChoiceValue="has_errors,wrong">
    <Header value="Error types" size="4"/>
    <Choices name="q_error_types" toName="f_translation" choice="multiple">
      <Choice value="Mistranslation" alias="mistranslation"/>
      <Choice value="Omission" alias="omission"/>
      <Choice value="Grammar" alias="grammar"/>
    </Choices>
  </View>
</View>`;

const SPANS_XML = `<View>
  ${STYLE}
  <View>
    <Header value="Document" size="4"/>
    <Text name="f_text" value="$f_text"/>
  </View>
  <View>
    <Header value="Mark names" size="4"/>
    <Labels name="q_entities" toName="f_text">
      <Label value="Person" alias="person" background="#1b7f3b" hotkey="p" hint="A named person"/>
      <Label value="Place" alias="place" background="#a8232b" hotkey="l" hint="A named place"/>
      <Label value="Organisation" alias="org" background="#1f5fa8" hotkey="o"/>
    </Labels>
  </View>
  <View>
    <Header value="How many names?" size="4"/>
    <Number name="q_count" toName="f_text" min="0" max="100"/>
  </View>
</View>`;


// Probes for the traps in spec B.3: `$name` inside option values, an option whose displayed value is "true", no
// maximum length on a TextArea, and a condition that names the option's label instead of its code.
const PROBE_XML = `<View>
  <Text name="f_text" value="$f_text"/>
  <Header value="Dollar and booleans" size="4"/>
  <Choices name="q_probe" toName="f_text" choice="single-radio" showInline="true">
    <Choice value="Pay $f_url now" alias="dollar"/>
    <Choice value="true" alias="plain_true"/>
  </Choices>
  <Choices name="q_gate" toName="f_text" choice="single-radio" showInline="true">
    <Choice value="Show by code" alias="by_code"/>
    <Choice value="Show by label" alias="by_label_alias"/>
  </Choices>
  <View visibleWhen="choice-selected" whenTagName="q_gate" whenChoiceValue="by_code">
    <Header value="Visible when the code matches" size="5"/>
  </View>
  <View visibleWhen="choice-selected" whenTagName="q_gate" whenChoiceValue="Show by label">
    <Header value="Visible when the label matches" size="5"/>
  </View>
  <TextArea name="q_limited" toName="f_text" rows="2" maxlength="5" maxLength="5" maxSubmissions="1" editable="true" transcription="true"/>
</View>`;

// What the spec forbids: an option code (alias) that is exactly `true` or `false`. LS turns the attribute into a boolean.
const BOOLEAN_ALIAS_XML = (alias) => `<View>
  <Text name="f_text" value="$f_text"/>
  <Choices name="q_probe" toName="f_text" choice="single-radio">
    <Choice value="Yes" alias="${alias}"/>
    <Choice value="No" alias="no"/>
  </Choices>
</View>`;

// ---------------------------------------------------------------------------------------------------------------------
// Task data builders. Task data of a custom project is {record_id, language, f_<name>: value} (spec B.6).

const keepDropData = (text, url = "https://example.invalid/page") => ({
  record_id: 812,
  language: "Bengali",
  f_text: text,
  f_url: url,
});

const translationData = (source, translation, target = "Bengali") => ({
  record_id: 813,
  language: target,
  f_source: source,
  f_translation: translation,
  f_target_language: target,
});

const spansData = (text) => ({ record_id: 814, language: "English", f_text: text });

// A Bengali sentence with a ZWJ conjunct (U+200D between RA and the virama) and a Latin-script Kokborok-style line.
const BENGALI_ZWJ = "আমি র‍্যাব দেখেছি।";
const KOKBOROK_LATIN = "Bwisagu kothoma tongo, nwng bai kwtal?";
// Emoji before the target word: 😀 is U+1F600, one code point and TWO UTF-16 code units; the family emoji is a
// ZWJ sequence of five code points. The target word "world" starts after both.
const EMOJI_TEXT = "\u{1F600} \u{1F468}‍\u{1F469}‍\u{1F467} hello world again";

const HOSTILE_LITERALS = [
  'hi" /><HyperText name="pwn" value="&lt;img src=x onerror=&quot;window.__pwned=1&quot;&gt;" /><Text name="z" value="',
  "<img src=x onerror=window.__pwned=1>",
  '<a href="javascript:window.__pwned=1">link</a>',
  "<script>window.__pwned=1</script>",
  "the literal text $f_url must stay literal",
  "bidi override ‮evil.txt",
];

/** A FineWeb-like document: the hostile strings, then filler up to `size` characters. */
const hostileDocument = (size = 50000) => {
  const head = HOSTILE_LITERALS.join("\n") + "\n";
  const filler = "The quick brown fox jumps over the lazy dog. ";
  let body = head;
  while (body.length < size) body += filler;
  return body.slice(0, size);
};

// The form the server generates for the preset "web_text_keep_drop" (backend `pipeline_render_preset`, golden file
// shoonya_backend/tests/golden/pipeline/web_text_keep_drop.xml as of backend commit 0029873a: a key on every choice).
const KEEP_DROP_GOLDEN_XML = `<View>
  <Style>.ant-input { font-size: large; }</Style>
  <View>
    <Header value="Document" size="4"/>
    <Text name="f_text" value="$f_text"/>
    <Header value="Source address - $f_url" size="6"/>
    <Header value="Language score - $f_language_score" size="6"/>
  </View>
  <View>
    <Header value="Keep this document?" size="4"/>
    <Choices name="q_decision" toName="f_text" choice="single-radio" showInline="true" required="true" requiredMessage="Please answer: Keep this document?">
      <Choice value="Keep" alias="keep" hotkey="k"/>
      <Choice value="Drop" alias="drop" hotkey="d"/>
    </Choices>
    <Header value="Keep - Readable text in the stated language" size="6"/>
  </View>
  <View visibleWhen="choice-selected" whenTagName="q_decision" whenChoiceValue="drop">
    <Header value="Why drop it?" size="4"/>
    <Choices name="q_drop_reasons" toName="f_text" choice="multiple" required="true" requiredMessage="Please answer: Why drop it?">
      <Choice value="Spam or advertising" alias="spam_ads" hotkey="6"/>
      <Choice value="Menus, cookie notices, boilerplate" alias="boilerplate" hotkey="7"/>
      <Choice value="Machine-generated or machine-translated" alias="machine_generated" hotkey="8"/>
      <Choice value="Wrong language" alias="wrong_language" hotkey="9"/>
      <Choice value="Mixed languages" alias="mixed_language" hotkey="0"/>
      <Choice value="Adult content" alias="adult" hotkey="q"/>
      <Choice value="Hateful or toxic" alias="hate_or_toxic" hotkey="w"/>
      <Choice value="Personal data" alias="personal_data" hotkey="e"/>
      <Choice value="Garbled or truncated" alias="garbled" hotkey="t"/>
      <Choice value="Other" alias="other" hotkey="a"/>
    </Choices>
  </View>
  <View>
    <Header value="Content quality" size="4"/>
    <Choices name="q_quality" toName="f_text" choice="single-radio" showInline="true">
      <Choice value="1 - Very poor" alias="1" hotkey="1"/>
      <Choice value="2" alias="2" hotkey="2"/>
      <Choice value="3 - Acceptable" alias="3" hotkey="3"/>
      <Choice value="4" alias="4" hotkey="4"/>
      <Choice value="5 - Excellent" alias="5" hotkey="5"/>
    </Choices>
  </View>
  <View>
    <Header value="Comment (optional)" size="4"/>
    <TextArea name="q_note" toName="f_text" rows="2" maxSubmissions="1" editable="true" transcription="true"/>
  </View>
</View>
`;

module.exports = {
  KEEP_DROP_GOLDEN_XML,
  KEEP_DROP_XML,
  TRANSLATION_XML,
  SPANS_XML,
  PROBE_XML,
  BOOLEAN_ALIAS_XML,
  keepDropData,
  translationData,
  spansData,
  BENGALI_ZWJ,
  KOKBOROK_LATIN,
  EMOJI_TEXT,
  HOSTILE_LITERALS,
  hostileDocument,
};
