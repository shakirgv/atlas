"use client";
import { usePageTitle } from "@/hooks/use-page-title";

/** Sets the top bar title for this page. Renders nothing. */
export function PageTitle({ title }: { title: string }) {
  usePageTitle(title);
  return null;
}
