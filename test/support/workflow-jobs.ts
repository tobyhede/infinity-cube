/*
 * Splits a GitHub Actions workflow into its jobs for the tests that guard the
 * workflows. They scan the file rather than parse it: no YAML parser is a
 * dependency, and the job headers' shape is held steady by `prettier`.
 */

export type WorkflowJob = { readonly job: string; readonly text: string };

/** A job header under `jobs:`, two spaces in, with the job's id captured. */
const JOB_HEADER = /^ {2}([a-z][a-z0-9_-]*):$/;

/** Each job of a workflow and its lines, from its header to the next job's. */
export const jobsOf = (workflow: string): readonly WorkflowJob[] => {
  const lines = workflow.split('\n');
  const jobsAt = lines.indexOf('jobs:');
  if (jobsAt === -1) return [];
  const found: { job: string; lines: string[] }[] = [];
  for (const line of lines.slice(jobsAt + 1)) {
    const header = JOB_HEADER.exec(line);
    if (header?.[1] !== undefined) found.push({ job: header[1], lines: [] });
    found.at(-1)?.lines.push(line);
  }
  return found.map(({ job, lines: jobLines }) => ({ job, text: jobLines.join('\n') }));
};
