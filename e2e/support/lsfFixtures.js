// Fixtures for the Label Studio task screens (annotator, review, super checker, all tasks).
// Kept small: only the fields the screens read.

const PAYLOAD =
  'hi" /><HyperText name="pwn" value="&lt;img src=x onerror=&quot;window.__pwned=1&quot;&gt;" /><Text name="z" value="';

const ME = { id: 1, email: "test@example.com", first_name: "Test", last_name: "User", role: 5, organization: { id: 1, title: "Test" } };

const projectOf = (project_type, extra = {}) => ({
  id: 1,
  title: "Fixture project",
  description: "",
  project_type,
  project_mode: "Annotation",
  project_stage: 1,
  label_config: "<View><Text name='t' value='$text'/><TextArea name='out' toName='t'/></View>",
  workspace_id: 1,
  tgt_language: "bn",
  src_language: "en",
  datasets: [{ instance_id: 1 }],
  annotators: [ME],
  annotation_reviewers: [ME],
  review_supercheckers: [ME],
  is_archived: false,
  is_published: true,
  required_annotators_per_task: 1,
  ...extra,
});

const taskOf = (data, extra = {}) => ({
  id: 5,
  data,
  task_status: "incomplete",
  annotation_users: [1],
  review_user: 1,
  super_check_user: 1,
  input_data: 1,
  correct_annotation: null,
  ...extra,
});

const conversationData = (bad = "A sentence.") => ({
  conversation_json: [
    { speaker_id: 1, sentences: [bad, "Second sentence."] },
    { speaker_id: 2, sentences: ["Reply."] },
  ],
  speakers_json: [
    { speaker_id: 1, name: "Asha", gender: "F" },
    { speaker_id: 2, name: "Bob", gender: "M" },
  ],
  machine_translated_conversation_json: null,
  domain: "travel",
});

const annotationOf = (id, extra = {}) => ({
  id,
  task: 5,
  result: [],
  completed_by: 2,
  annotation_type: 1,
  annotation_status: "labeled",
  parent_annotation: null,
  annotation_notes: "",
  review_notes: "",
  lead_time: 1,
  ...extra,
});

// One annotator annotation (user 2), the reviewer's (user 1) on top of it, and the super checker's (user 1).
const reviewChain = [
  annotationOf(11),
  annotationOf(12, { completed_by: 1, annotation_type: 2, annotation_status: "unreviewed", parent_annotation: 11 }),
  annotationOf(13, { completed_by: 1, annotation_type: 3, annotation_status: "unvalidated", parent_annotation: 12 }),
];

// ---- Translation projects (voice typing) -------------------------------------------------------------------
// The three label configs below are copies of backend/projects/label_studio_jsx_files/translation/*.jsx
// (the ones with a TextArea). They are what the backend serves as `project.label_config` for these types.
const TRANSLATION_CONFIGS = {
  MonolingualTranslation: `<View>
  <Style>.ant-input { font-size: large; }</Style>
  <View style="font-size: large; display: grid; grid-template: auto/1fr 1fr; column-gap: 1em">
    <Header size="3" value="Source sentence"/>
    <Header size="3" value="$output_language translation"/>
    <Text name="input_text" value="$input_text"/>
    <TextArea name="output_text" toName="input_text" rows="5" transcription="true" showSubmitButton="true" maxSubmissions="1" editable="false" required="true"/>
  </View>
</View>`,
  TranslationEditing: `<View>
  <Style>.ant-input { font-size: large; }</Style>
  <View style="font-size: large; display: grid; grid-template: auto/1fr 1fr 1fr; column-gap: 1em">
    <Header size="3" value="Source sentence"/>
    <Header size="3" value="$output_language translation"/>
    <Header size="3" value="Machine translation"/>
    <Text name="input_text" value="$input_text"/>
    <TextArea name="output_text" toName="input_text" value="$machine_translation" rows="5" transcription="true" showSubmitButton="true" maxSubmissions="1" editable="false" required="true"/>
    <Text name="machine_translation" value="$machine_translation"/>
  </View>
</View>`,
  ContextualTranslationEditing: `<View>
  <Style>.ant-input { font-size: large; }</Style>
  <View style="font-size: large; display: grid; grid-template: auto/1fr 1fr 1fr; column-gap: 1em">
    <Header size="3" value="Source sentence"/>
    <Header size="3" value="$output_language translation"/>
    <Header size="3" value="Machine translation"/>
    <Text name="input_text" value="$input_text"/>
    <TextArea name="output_text" toName="input_text" value="$machine_translation" rows="5" transcription="true" showSubmitButton="true" maxSubmissions="1" editable="false" required="true"/>
    <Text name="machine_translation" value="$machine_translation"/>
  </View>
  <View style="font-size: large; display: grid; grid-template: auto; column-gap: 1em">
    <Header size="3" value="Context"/>
    <Text name="context" value="$context"/>
  </View>
</View>`,
};

module.exports = {
  PAYLOAD,
  ME,
  TRANSLATION_CONFIGS,
  projectOf,
  taskOf,
  conversationData,
  annotationOf,
  reviewChain,
};
