// Engines are loaded when first needed (their own chunk), once; a failed load is tried again.
import { SCRIPTS } from "./scripts";

const loading = new Map();

export function loadEngine(script) {
  if (!loading.has(script)) {
    loading.set(
      script,
      SCRIPTS[script].load().catch((error) => {
        loading.delete(script);
        throw error;
      }),
    );
  }
  return loading.get(script);
}
