export class ConflictError extends Error {
  readonly missing?: string[];
  constructor(message: string, missing?: string[]) {
    super(message);
    this.name = 'ConflictError';
    this.missing = missing;
  }
}

export class ValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ValidationError';
  }
}

export class NotFoundError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'NotFoundError';
  }
}

/** Transport-level failure with an explicit HTTP status (401, 413, 415, ...). */
export class HttpError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
  }
}
