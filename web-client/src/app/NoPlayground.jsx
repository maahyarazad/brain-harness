// In place of App.jsx: the chat needs the server, so the app has no playground. Its address leads to the studio.
import { useEffect } from "react";
import { useNav } from "../Root.jsx";

export default function NoPlayground() {
  const { navigate } = useNav();
  useEffect(() => navigate("/studio", { replace: true }), [navigate]);
  return null;
}
