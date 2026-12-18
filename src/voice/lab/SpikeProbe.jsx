import PropTypes from "prop-types";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { controlNamesFromConfig, findTarget } from "../lsf/target";
import { insertAt } from "../lsf/insert";

// V0-1 spike: a small strip above Label Studio that proves the hook of design spec 3 on the real annotator screen.
// Rendered only when VOICE_LAB is on (LSF.jsx), never in a normal build. Not a user interface: it is deleted when
// the voice bar replaces it (V1-F4).

const TEST_TEXT = "পরীক্ষা ";
const OUTLINE_MS = 2000;

const describeTarget = (target) =>
  target
    ? `Found: kind=${target.kind} name=${target.name} disabled=${target.element.disabled} readOnly=${target.element.readOnly}`
    : "Not found";

export default function SpikeProbe({ rootRef, labelConfig }) {
  const [report, setReport] = useState("Not run yet");
  const names = useMemo(() => controlNamesFromConfig(labelConfig), [labelConfig]);

  const locate = useCallback(() => findTarget(rootRef.current, { names }), [rootRef, names]);

  const find = useCallback(() => {
    const target = locate();
    setReport(describeTarget(target));
    if (!target) return null;
    const { element } = target;
    const previous = element.style.outline;
    element.style.outline = "3px solid #c62828";
    setTimeout(() => {
      element.style.outline = previous;
    }, OUTLINE_MS);
    return {
      kind: target.kind,
      name: target.name,
      disabled: element.disabled,
      readOnly: element.readOnly,
      focused: element === element.ownerDocument.activeElement,
    };
  }, [locate]);

  const insert = useCallback(
    (text = TEST_TEXT, options) => {
      const target = locate();
      if (!target) {
        setReport("Not found: nothing inserted");
        return null;
      }
      const result = insertAt(target.element, text, options);
      setReport(`Inserted ${text.length} characters into kind=${target.kind}, caret ${result.caret}`);
      return result;
    },
    [locate]
  );

  useEffect(() => {
    window.__voiceProbe = { find, insert };
    return () => {
      delete window.__voiceProbe;
    };
  }, [find, insert]);

  return (
    <div
      data-testid="voice-probe"
      role="region"
      aria-label="Voice spike"
      style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8, padding: "8px 12px", border: "1px dashed #777" }}
    >
      <strong>Voice spike</strong>
      <button type="button" onClick={find}>
        Find field
      </button>
      <button type="button" onClick={() => insert()}>
        Insert test text
      </button>
      <span data-testid="voice-probe-result" aria-live="polite">
        {report}
      </span>
    </div>
  );
}

SpikeProbe.propTypes = {
  rootRef: PropTypes.shape({ current: PropTypes.any }).isRequired,
  labelConfig: PropTypes.string,
};
