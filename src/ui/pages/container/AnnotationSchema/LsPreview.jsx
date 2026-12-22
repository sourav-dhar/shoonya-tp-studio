import React, { useEffect, useRef } from "react";
import PropTypes from "prop-types";
import { Box } from "@mui/material";
import LabelStudio from "@heartexlabs/label-studio";
// The styles and keys of the real annotation screen. This file is loaded only when a preview is shown.
import "../Label-Studio/lsf.css";
import keymap from "../Label-Studio/keymap";

/**
 * Label Studio binds its own keys (Enter among them) on the whole document and stops their default, so Enter would no
 * longer press a button or follow a link; `destroy` leaves them bound. They are dropped here. The keys of the form's
 * options are bound after that, when the screen is drawn. The registry is taken here, right after this package was
 * imported: the annotation screens' vendored build puts its own on `window.HtxHotkeys` later.
 */
const hotkeys = window.HtxHotkeys;
const releaseKeys = () => hotkeys?.unbindAll?.();

/**
 * Takes a screen down. Label Studio 1.4.0 builds its screen a few promise turns after `new`, and until then its
 * `destroy` does nothing, so it is called once more when those turns are over. It also keeps every instance in a set.
 */
function retire(studio) {
  studio.destroy();
  const first = studio.destroy;
  setTimeout(() => {
    if (studio.destroy !== first) studio.destroy();
    LabelStudio.instances?.delete(studio);
  }, 0);
}

/**
 * The annotator's screen for `config` and `data`, to try and not to save: the "panel" interface only, so there is no
 * submit, update or skip, and no handler that would send anything.
 */
const LsPreview = ({ config, data }) => {
  const host = useRef(null);
  const dataJson = JSON.stringify(data);

  useEffect(() => {
    // a node of its own each time: a screen that is still being built cannot draw into the next one
    const node = document.createElement("div");
    host.current.appendChild(node);
    const studio = new LabelStudio(node, {
      config,
      interfaces: ["panel"],
      keymap,
      user: { pk: 0, firstName: "Preview", lastName: "" },
      task: { id: 1, data: JSON.parse(dataJson), annotations: [], predictions: [] },
      onLabelStudioLoad: (store) => {
        releaseKeys();
        const annotation = store.annotationStore.addAnnotation({ userGenerate: true });
        store.annotationStore.selectAnnotation(annotation.id);
      },
    });
    return () => {
      // now, and not after `retire`'s turn: by then the next screen may have bound its options' keys
      releaseKeys();
      retire(studio);
      node.remove();
    };
  }, [config, dataJson]);

  return (
    <Box
      ref={host}
      data-testid="ls-preview"
      sx={{ border: 1, borderColor: "divider", borderRadius: "4px", p: 1, overflowX: "auto", bgcolor: "#fff" }}
    />
  );
};

LsPreview.propTypes = {
  config: PropTypes.string.isRequired,
  data: PropTypes.object.isRequired,
};

export default LsPreview;
