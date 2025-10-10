/**
 * @file  [pkg.d.ts]
 * @description This is a packaging helper file
 * @author Quest-Global
 */
declare namespace NodeJS {
  interface Process {
    // Present when the app is packaged with `pkg`
    pkg?: {
      defaultEntrypoint?: string;
      entrypoint?: string;
      path?: string;
    };
  }
}
