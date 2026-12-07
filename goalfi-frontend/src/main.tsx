// Must stay first: Sentry installs its global error handlers here, and anything
// imported above it could throw before they exist.
import "./instrument";

import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import "./index.css";

createRoot(document.getElementById("root")!).render(<App />);
