declare module 'diff-match-patch' {
  export const DIFF_EQUAL: 0;
  export const DIFF_INSERT: 1;
  export const DIFF_DELETE: -1;

  export type DiffType = 0 | 1 | -1;

  export type DiffTuple = [DiffType, string];

  export class diff_match_patch {
    diff_main(text1: string, text2: string): DiffTuple[];
    diff_cleanupSemantic(diffs: DiffTuple[]): void;
  }
}
