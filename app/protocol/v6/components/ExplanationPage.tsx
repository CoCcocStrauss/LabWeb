"use client";
import { ExplanationPage as Shared } from "../../../components/ExplanationPage";
import type { ComponentProps } from "react";
import { QUESTIONNAIRES } from "../data/questionnaire";
export function ExplanationPage(
  props: Omit<ComponentProps<typeof Shared>, "topic"> & { topic: "autodrive" },
) {
  return (
    <Shared
      {...props}
      topic="ai"
      reference={QUESTIONNAIRES.autodrive.statement}
    />
  );
}
