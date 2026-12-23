// Lets the demo seed import the app's services from a plain script: outside
// Next.js there is no client bundle for "server-only" to protect.
import { registerHooks } from "node:module";

registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "server-only") return { url: "data:text/javascript,", shortCircuit: true };
    return next(specifier, context);
  },
});
