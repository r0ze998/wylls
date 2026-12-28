import { grade } from './grade.mjs';

export default async function assertGrade(output, context) {
  const result = grade(output, context?.vars ?? {});
  return { pass: result.pass, score: result.pass ? 1 : 0, reason: result.reason };
}
