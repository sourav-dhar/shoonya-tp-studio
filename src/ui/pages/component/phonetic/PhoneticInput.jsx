// A text field with phonetic typing. It takes the props of the library it replaces (@ai4bharat/indic-transliterate's
// IndicTransliterate, which asked a server for suggestions): `lang` is the target language, `renderComponent` draws
// the field, `onChange(event)` and `onChangeText(value)` report it.
import PropTypes from "prop-types";
import React, { useRef } from "react";
import PhoneticScope from "./PhoneticScope";

const LIBRARY_ONLY = ["enabled", "enableSuggestion", "suggestionLimit", "suggestionPosition"];

const PhoneticInput = ({
  lang,
  renderComponent,
  onChange,
  onChangeText,
  onKeyDown,
  onBlur,
  value,
  containerStyles,
  containerClassName,
  ...rest
}) => {
  const field = useRef(null);
  LIBRARY_ONLY.forEach((name) => delete rest[name]);
  const render = renderComponent || ((props) => <input {...props} />);
  const handleChange = (event) => {
    const next = event.currentTarget.value;
    onChange?.(event);
    onChangeText?.(next);
  };
  return (
    <PhoneticScope language={lang}>
      <div style={{ ...containerStyles, position: "relative" }} className={containerClassName}>
        {render({
          onChange: handleChange,
          // Only when given: the field's own handlers must not be replaced by nothing.
          ...(onKeyDown && { onKeyDown }),
          ...(onBlur && { onBlur }),
          ref: field,
          value,
          "data-testid": "rt-input-component",
          ...rest,
        })}
      </div>
    </PhoneticScope>
  );
};

PhoneticInput.propTypes = {
  lang: PropTypes.string,
  renderComponent: PropTypes.func,
  onChange: PropTypes.func,
  onChangeText: PropTypes.func,
  onKeyDown: PropTypes.func,
  onBlur: PropTypes.func,
  value: PropTypes.string,
  containerStyles: PropTypes.object,
  containerClassName: PropTypes.string,
};

export default PhoneticInput;
