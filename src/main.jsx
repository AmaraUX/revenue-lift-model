import React from "react";
import { createRoot } from "react-dom/client";
import RevenueLiftCalculator from "./RevenueLiftCalculator.jsx";

createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <RevenueLiftCalculator />
  </React.StrictMode>
);
