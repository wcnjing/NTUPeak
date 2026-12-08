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
