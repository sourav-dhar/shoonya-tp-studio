describe("regeneratorGlobal", () => {
  const load = () => {
    jest.isolateModules(() => {
      require("./regeneratorGlobal");
    });
  };

  beforeEach(() => {
    delete globalThis.regeneratorRuntime;
  });
  afterEach(() => {
    delete globalThis.regeneratorRuntime;
  });

  it("makes the old regenerator-runtime bootstrap succeed in strict mode without Function()", () => {
    // What the regenerator-runtime inside the vendored Label Studio bundle does: in strict mode the plain
    // assignment throws a ReferenceError when the global does not exist, and its fallback is
    // Function("r", "regeneratorRuntime = r")(runtime), which a CSP without 'unsafe-eval' forbids.
    const bootstrap = new (class {
      run(runtime) {
        "use strict";
        regeneratorRuntime = runtime; // eslint-disable-line no-undef
      }
    })();
    expect(() => bootstrap.run({})).toThrow(ReferenceError);

    load();
    const runtime = { mark: () => {} };
    expect(() => bootstrap.run(runtime)).not.toThrow();
    expect(globalThis.regeneratorRuntime).toBe(runtime);
  });

  it("leaves an existing global alone", () => {
    const existing = { already: true };
    globalThis.regeneratorRuntime = existing;
    load();
    expect(globalThis.regeneratorRuntime).toBe(existing);
  });
});
