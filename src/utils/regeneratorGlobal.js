// The Label Studio bundle that ships in ui/pages/container/Label-Studio/lsf-build bundles an old
// regenerator-runtime whose last line is
//     try { regeneratorRuntime = runtime } catch (e) { Function("r", "regeneratorRuntime = r")(runtime) }
// The bundle is compiled as an ES module here, so it runs in strict mode: assigning to a global that does not
// exist throws, and the fallback calls Function(), which a Content-Security-Policy without 'unsafe-eval'
// blocks (the EvalError then aborts the whole annotation screen). Declaring the global first makes the
// first assignment succeed and the fallback is never reached. The bundle overwrites the value with its own
// runtime straight away, exactly as it did before.
export const installRegeneratorGlobal = () => {
  if (typeof window.regeneratorRuntime === "undefined") {
    window.regeneratorRuntime = {};
  }
};

// Runs on import. package.json lists "sideEffects" for this app, so index.js also calls the function (an
// import that nothing uses would be dropped from the build).
installRegeneratorGlobal();
