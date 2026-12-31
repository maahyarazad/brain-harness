// The app's entry, in place of src/main.jsx. The studio is loaded only after the app said hello, because the texts
// (wording.js) depend on the system.
import { startBridge } from "./bridge.js";
import { startBack } from "./back.js";
import "./app.css";

startBack();
startBridge().then(() => import("../main.jsx"));
