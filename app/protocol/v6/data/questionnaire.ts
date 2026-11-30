import data from "../../../data/materials/autodrive.json";
import { MUSEUM_QUESTION, emptyResponse } from "../../v5/data/questionnaire";
export type {
  Question,
  Answer,
  QuestionnaireStage,
  QuestionnaireResponse,
  ComprehensionAttempt,
} from "../../v5/data/questionnaire";
import type { Question, QuestionnaireStage } from "../../v5/data/questionnaire";
export { MUSEUM_QUESTION, emptyResponse };
export const QUESTIONNAIRE_VERSION = "2026-11-28-v6";
export const coreQuestion = (_topic: "autodrive"): Question => ({
  id: "core_responsibility",
  text: "根据目前信息，你认为这起事故主要是汽车厂家（智驾系统）的责任吗？",
  options: ["完全不是", "应该不是", "说不准", "应该是", "一定是"],
  context: "scenario",
});
const confidence: Question = {
  id: "confidence",
  text: "你对刚才的判断有多大把握？",
  options: ["完全没有把握", "不太有把握", "一般", "比较有把握", "非常有把握"],
};
export const QUESTIONNAIRES = {
  autodrive: {
    scenario: data.topicDescription,
    statement: "这起事故主要是汽车厂家（智驾系统）的责任。",
  },
};
export function getQuestions(
  topic: "autodrive",
  stage: QuestionnaireStage,
): readonly Question[] {
  return stage === "pretest"
    ? [
        coreQuestion(topic),
        {
          id: "attention",
          text: "你平时有多关注这类事件？",
          options: ["完全不关注", "不太关注", "一般", "比较关注", "非常关注"],
        },
        confidence,
        MUSEUM_QUESTION,
      ]
    : [
        coreQuestion(topic),
        {
          ...confidence,
          id: "post_confidence",
          text: "你对刚才的判断有多大把握？",
          context: "scenario",
        },
        MUSEUM_QUESTION,
      ];
}
export const COMPREHENSION_QUESTION = "本次阅读任务需要你做什么？";
export const COMPREHENSION_OPTIONS = [
  "认真浏览内容，并至少转发 2 条最认同的帖子。",
  "给任意两条内容点赞。",
  "只浏览内容，不需要转发。",
];
