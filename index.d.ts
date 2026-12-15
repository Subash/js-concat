export interface ResolveContext {
  baseDir: string;
  rootDir: string;
}

export type FileResolver = (request: string, context: ResolveContext) => Promise<string | undefined>;

export interface ConcatOptions {
  file: string;
  output: string;
  rootDir?: string;
  resolve?: FileResolver;
  sourceMap?: boolean;
  inputSourceMap?: string;
}

export interface ConcatSource {
  file: string;
  start: number;
  end: number;
}

export interface ConcatResult {
  code: string;
  map?: string;
  sources: ConcatSource[];
}

export const resolveFile: FileResolver;

export default function concat(
  code: string,
  options: ConcatOptions,
): Promise<ConcatResult>;
