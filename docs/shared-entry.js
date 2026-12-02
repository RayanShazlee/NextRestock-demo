// ES module linking fails before a legacy local-only app.js can run any side effects.
export { openSharedCounter } from "./app.js";
