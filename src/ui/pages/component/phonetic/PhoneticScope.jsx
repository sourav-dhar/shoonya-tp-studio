// Phonetic typing for every text field inside, whoever draws it: a React form or Label Studio. It adds no box of its
// own to the layout, and it stays mounted when the language has no script, so what is inside is never re-created.
import PropTypes from "prop-types";
import React, { useEffect, useRef } from "react";
import { attachPhonetic } from "../../../../utils/phonetic/controller";
import { loadEngine } from "../../../../utils/phonetic/engines";
import { SCRIPTS } from "../../../../utils/phonetic/scripts";
import {
  phoneticSettings,
  setLastUsed,
  setPhoneticFailed,
  togglePhonetic,
  usePhonetic,
} from "../../../../utils/phonetic/store";

const load = (script) =>
  loadEngine(script).then((engine) => {
    setPhoneticFailed(false);
    return engine;
  });

const failed = () => setPhoneticFailed(true);

const PhoneticScope = ({ language, fields, children }) => {
  const root = useRef(null);
  const current = useRef(language);
  current.current = language;
  const { available, enabled, script } = usePhonetic(language);

  useEffect(() => {
    // No script for this language: nothing listens, so nothing can be converted.
    if (!available) return undefined;
    const controller = attachPhonetic(root.current, {
      getScript: () => {
        const settings = phoneticSettings(current.current);
        return settings.enabled ? settings.script : null;
      },
      load,
      isWordChar: (name, ch) => SCRIPTS[name].isWordChar(ch),
      onToggle: () => togglePhonetic(current.current),
      onError: failed,
      onUse: setLastUsed,
      fields,
    });
    return controller.detach;
  }, [available, fields]);

  // Fetch the rules before the first key.
  useEffect(() => {
    if (enabled) load(script).catch(failed);
  }, [enabled, script]);

  return (
    <div ref={root} data-phonetic-scope="" style={{ display: "contents" }}>
      {children}
    </div>
  );
};

PhoneticScope.propTypes = {
  /** The target language: a label or a code of utils/LanguageCode.js. */
  language: PropTypes.string,
  /** "labelStudio": only Label Studio's answer boxes, not its own search boxes. */
  fields: PropTypes.oneOf(["all", "labelStudio"]),
  children: PropTypes.node,
};

export default PhoneticScope;
