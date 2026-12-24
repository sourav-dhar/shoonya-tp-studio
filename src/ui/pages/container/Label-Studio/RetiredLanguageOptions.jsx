import PropTypes from "prop-types";
import React from "react";

// No longer offered, but a task may already hold one. A <select multiple> reports only the options it has, so without
// one for the stored value, picking another language would silently drop it.
const RETIRED_LANGUAGES = ["Mymensingh", "Dhakaiya"];

export default function RetiredLanguageOptions({ selected }) {
  return RETIRED_LANGUAGES.filter((name) => selected.includes(name)).map((name) => (
    <option key={name} value={name}>
      {name}
    </option>
  ));
}

RetiredLanguageOptions.propTypes = {
  selected: PropTypes.arrayOf(PropTypes.string).isRequired,
};
