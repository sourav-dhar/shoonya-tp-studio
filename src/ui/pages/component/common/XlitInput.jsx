import React, { useRef } from "react";
import { IndicTransliterate } from "@ai4bharat/indic-transliterate";
import { XLIT_API_URL } from "../../../../utils/xlit/xlitConfig";
import { getXlitLang } from "../../../../utils/xlit/xlitLanguages";
import { languages as serviceLanguages } from "../../container/Transliteration/languages";

/**
 * Every transliteration input in the app. Takes the props of the library's IndicTransliterate, with `lang` being
 * the app's own language (a code such as "trp" or a label such as "Kokborok").
 *
 *  - Languages with a model in the service get suggestions from XLIT_API_URL (utils/xlit/xlitConfig.js); the
 *    mapping, including Kokborok -> Bengali, is in utils/xlit/xlitLanguages.js.
 *  - Every other language is plain typing: the render component is given the same props, nothing is requested.
 *  - The access token is never an API key here, and the transport (utils/xlit/xlitTransport.js, installed by the
 *    privacy guard) sends bare, debounced, cancellable lookups that can fail without blocking typing.
 */

const LANGUAGE_LIST_KEY = "indic_transliterate__supported_languages";

// The library reads direction and web font from a language list it fetches from the service (and caches in
// sessionStorage). The list ships with the app (Transliteration/languages.js), so seed the cache: no extra call
// to the service on mount, and no Google Fonts link.
const seedLanguageList = () => {
  try {
    if (!sessionStorage.getItem(LANGUAGE_LIST_KEY)) {
      sessionStorage.setItem(LANGUAGE_LIST_KEY, JSON.stringify(serviceLanguages));
    }
  } catch (error) {
    // storage unavailable: the library will fetch the list itself
  }
};

// Also at load: the glossary pages ask the library for the language list before any input is drawn.
seedLanguageList();

// Props the library consumes itself; they must not reach a plain input.
const LIBRARY_ONLY_PROPS = [
  "offsetX",
  "offsetY",
  "containerClassName",
  "containerStyles",
  "activeItemStyles",
  "maxOptions",
  "hideSuggestionBoxOnMobileDevices",
  "hideSuggestionBoxBreakpoint",
  "triggerKeys",
  "insertCurrentSelectionOnBlur",
  "showCurrentWordAsLastSuggestion",
  "enabled",
  "horizontalView",
  "customApiURL",
  "apiKey",
];

const PlainInput = ({ lang, renderComponent, onChange, onChangeText, onKeyDown, onBlur, value, containerClassName, containerStyles, ...rest }) => {
  const inputRef = useRef(null);
  LIBRARY_ONLY_PROPS.forEach((name) => delete rest[name]);
  const render = renderComponent || ((props) => <input {...props} />);
  return (
    <div style={{ ...containerStyles, position: "relative" }} className={containerClassName || ""}>
      {render({
        onChange: (event) => {
          if (onChange) onChange(event);
          if (onChangeText) onChangeText(event.currentTarget.value);
        },
        onKeyDown,
        onBlur,
        ref: inputRef,
        value,
        "data-testid": "rt-input-component",
        lang,
        style: {},
        ...rest,
      })}
    </div>
  );
};

const XlitInput = ({ lang, apiKey, customApiURL, ...props }) => {
  const xlitLang = getXlitLang(lang);
  if (!xlitLang) return <PlainInput lang={lang} {...props} />;
  seedLanguageList();
  return <IndicTransliterate {...props} lang={xlitLang} customApiURL={XLIT_API_URL} apiKey="" />;
};

export default XlitInput;
