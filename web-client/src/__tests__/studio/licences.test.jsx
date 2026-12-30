// The website gives nobody its libraries as a program, so it has no "Licences" link.
import { render, screen } from "@testing-library/react";
import { expect, test } from "vitest";
import { installCanvasStub } from "./canvasStub.js";
import { stubReducedMotion } from "./browserStubs.js";
import { LICENCES } from "../../studio/core/wording.js";
import Root from "../../Root.jsx";

installCanvasStub();

test.each(["/studio", "/studio?view=mine"])("%s shows no licences", async (path) => {
  stubReducedMotion(true);
  window.history.replaceState(null, "", path);
  const { container } = render(<Root />);
  await screen.findByRole("heading", { name: "Visualization Playground" });
  expect(LICENCES).toBeNull();
  expect(screen.queryByText(/licen[cs]e/i)).toBeNull();
  expect(container.querySelector("footer")).toBeNull();
});
