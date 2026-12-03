/**
 * Worker message protocol — single definition shared by shells (main thread)
 * and tool workers. Typed, versioned, explicit.
 */

export interface RunRequest {
  id: string;
  type: 'run';
  /** Tool options from the UI (already merged with defaults by the shell) */
  options: Record<string, unknown>;
  /** Input file (structured-cloned to the worker) */
  file: File;
}

export interface CancelRequest {
  id: string;
  type: 'cancel';
}

export type WorkerRequest = RunRequest | CancelRequest;

export interface ProgressResponse {
  id: string;
  type: 'progress';
  /** 0..1 */
  value: number;
  /** Optional human-readable stage label (e.g., "Encoding") */
  stage?: string;
}

export interface ResultResponse {
  id: string;
  type: 'result';
  blob: Blob;
  mime: string;
  meta?: Record<string, unknown>;
}

export interface ErrorResponse {
  id: string;
  type: 'error';
  message: string;
  /** True when the error is due to cancellation, not a failure */
  cancelled?: boolean;
}

export type WorkerResponse = ProgressResponse | ResultResponse | ErrorResponse;

export function isCancelRequest(msg: WorkerRequest): msg is CancelRequest {
  return msg.type === 'cancel';
}