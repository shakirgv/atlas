import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ControlsPreview } from "./controls-preview";

export const metadata: Metadata = { title: "Preview: form controls" };

/** Development-only: the app's select, date, time, suggestion, checkbox, radio and slider controls. */
export default function ControlsPreviewPage() {
  if (process.env.NODE_ENV === "production") notFound();
  return <ControlsPreview />;
}
